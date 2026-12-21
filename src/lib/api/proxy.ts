import { randomUUID } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { ReadableStream as NodeReadableStream } from 'node:stream/web'

import type {
  Request as ExpressRequest,
  RequestHandler,
  Response as ExpressResponse,
} from 'express'

import { getApiBaseUrl } from '../env'
import { securityHeaders } from '../security-headers'

const TIMEOUT_MS = 10_000
const MAX_BODY_BYTES = 1024 * 1024
const REQUEST_ID = /^[A-Za-z0-9._-]{1,128}$/

// Never copied from the upstream response: hop-by-hop, plus headers that no
// longer describe the body after fetch() decoded it, plus cookies.
const DROPPED_RESPONSE_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'content-encoding',
  'content-length',
  'set-cookie',
])

/** The parts of an incoming request the proxy needs. */
export type ProxyRequest = {
  method: string
  /** Query string including the leading "?", or "". */
  search: string
  header: (name: string) => string | undefined
  /** The raw request body. */
  body: AsyncIterable<Uint8Array>
}

const errorResponse = (
  statusCode: number,
  error: string,
  message: string,
  requestId: string
) =>
  Response.json(
    { success: false, statusCode, message, error, meta: { requestId } },
    { status: statusCode, headers: { 'x-request-id': requestId } }
  )

/** Returns the safe path segments, or undefined if any could escape /api/v1. */
const safeSegments = (segments: string[]): string[] | undefined => {
  if (segments.length === 0) return undefined
  for (const segment of segments) {
    if (
      segment === '' ||
      segment === '.' ||
      segment === '..' ||
      /[/\\%]/.test(segment) ||
      [...segment].some(
        (char) => char.charCodeAt(0) < 0x20 || char.charCodeAt(0) === 0x7f
      )
    ) {
      return undefined
    }
  }
  return segments
}

/** Reads the body, or returns undefined once it passes the size cap. */
const readBody = async (
  body: AsyncIterable<Uint8Array>
): Promise<Buffer | undefined> => {
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of body) {
    size += chunk.byteLength
    if (size > MAX_BODY_BYTES) return undefined
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

export const forwardToBackend = async (
  request: ProxyRequest,
  segments: string[]
): Promise<Response> => {
  const incomingId = request.header('x-request-id') ?? ''
  const requestId = REQUEST_ID.test(incomingId) ? incomingId : randomUUID()

  let base: URL | undefined
  try {
    base = getApiBaseUrl()
  } catch {
    base = undefined
  }
  if (!base) {
    return errorResponse(
      503,
      'Service Unavailable',
      'API_BASE_URL is not configured',
      requestId
    )
  }

  const safe = safeSegments(segments)
  if (!safe) {
    return errorResponse(400, 'Bad Request', 'Invalid path', requestId)
  }

  const target = new URL(base)
  target.pathname = `${base.pathname.replace(/\/+$/, '')}/api/v1/${safe
    .map(encodeURIComponent)
    .join('/')}`
  target.search = request.search
  target.hash = ''
  if (target.origin !== base.origin) {
    return errorResponse(400, 'Bad Request', 'Invalid path', requestId)
  }

  const headers = new Headers({ 'x-request-id': requestId })
  for (const name of ['content-type', 'accept']) {
    const value = request.header(name)
    if (value) headers.set(name, value)
  }
  // Passed through as received: the proxy in front of this app appends the real
  // client address. x-real-ip is not used because a client can send it.
  const forwardedFor = request.header('x-forwarded-for')
  if (forwardedFor) headers.set('x-forwarded-for', forwardedFor)

  let body: Buffer | undefined
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    const tooLarge = () =>
      errorResponse(
        413,
        'Payload Too Large',
        'Request body too large',
        requestId
      )
    if (Number(request.header('content-length')) > MAX_BODY_BYTES) {
      return tooLarge()
    }
    body = await readBody(request.body)
    if (!body) return tooLarge()
  }

  let upstream: Response
  try {
    upstream = await fetch(target, {
      method: request.method,
      headers,
      body: body && body.byteLength > 0 ? new Uint8Array(body) : undefined,
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') {
      return errorResponse(
        504,
        'Gateway Timeout',
        'Backend timed out',
        requestId
      )
    }
    return errorResponse(502, 'Bad Gateway', 'Backend unreachable', requestId)
  }

  if (upstream.status >= 300 && upstream.status < 400) {
    return errorResponse(
      502,
      'Bad Gateway',
      'Backend returned a redirect',
      requestId
    )
  }

  const responseHeaders = new Headers()
  upstream.headers.forEach((value, name) => {
    if (!DROPPED_RESPONSE_HEADERS.has(name.toLowerCase())) {
      responseHeaders.set(name, value)
    }
  })
  if (!responseHeaders.has('x-request-id')) {
    responseHeaders.set('x-request-id', requestId)
  }

  return new Response(upstream.body, {
    status: upstream.status,
    headers: responseHeaders,
  })
}

const asProxyRequest = (
  req: ExpressRequest,
  res: ExpressResponse
): ProxyRequest => {
  const queryStart = req.originalUrl.indexOf('?')
  return {
    method: req.method,
    search: queryStart === -1 ? '' : req.originalUrl.slice(queryStart),
    // The telemetry middleware already validated or replaced x-request-id.
    header: (name) =>
      name === 'x-request-id'
        ? (res.getHeader(name)?.toString() ?? req.get(name))
        : req.get(name),
    body: req as IncomingMessage,
  }
}

/**
 * Express handler for /api/v1/{*path}: forwards to API_BASE_URL (see above).
 * Mount it with a route, not app.use, so telemetry labels one bounded route.
 */
export const apiProxyHandler: RequestHandler = async (req, res, next) => {
  try {
    const path: unknown = req.params['path']
    const segments = Array.isArray(path) ? path.map(String) : []
    const response = await forwardToBackend(asProxyRequest(req, res), segments)

    res.status(response.status)
    response.headers.forEach((value, name) => res.setHeader(name, value))
    // The proxied backend must not weaken the security headers of this app.
    for (const header of securityHeaders) {
      res.setHeader(header.key, header.value)
    }
    if (response.body) {
      await pipeline(Readable.fromWeb(response.body as NodeReadableStream), res)
    } else {
      res.end()
    }
  } catch (error) {
    next(error)
  }
}
