// @vitest-environment node
import { Readable } from 'node:stream'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { forwardToBackend, type ProxyRequest } from './proxy'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

const req = (
  init: {
    method?: string
    search?: string
    body?: string | Uint8Array[]
    headers?: Record<string, string>
  } = {}
): ProxyRequest => {
  const headers = new Map(
    Object.entries(init.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v])
  )
  const chunks =
    typeof init.body === 'string'
      ? [new TextEncoder().encode(init.body)]
      : (init.body ?? [])
  return {
    method: init.method ?? 'GET',
    search: init.search ?? '',
    header: (name) => headers.get(name.toLowerCase()),
    body: Readable.from(chunks),
  }
}

describe('forwardToBackend', () => {
  it('answers 503 with the error envelope when API_BASE_URL is missing', async () => {
    vi.stubEnv('API_BASE_URL', '')
    const res = await forwardToBackend(req(), ['tasks'])
    expect(res.status).toBe(503)
    expect(await res.json()).toMatchObject({
      success: false,
      statusCode: 503,
      meta: { requestId: expect.any(String) },
    })
  })

  it('rejects traversal segments', async () => {
    vi.stubEnv('API_BASE_URL', 'http://backend.test')
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    for (const bad of [
      ['..', 'x'],
      ['a', '%2e'],
      ['a/b'],
      ['a\\b'],
      [''],
      [],
    ]) {
      expect((await forwardToBackend(req(), bad)).status).toBe(400)
    }
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('forwards method, query, body and allowed headers only', async () => {
    vi.stubEnv('API_BASE_URL', 'http://backend.test:3001/')
    const fetchMock = vi.fn(async () =>
      Response.json({ success: true }, { headers: { 'set-cookie': 'a=b' } })
    )
    vi.stubGlobal('fetch', fetchMock)

    const res = await forwardToBackend(
      req({
        method: 'POST',
        search: '?page=2',
        body: '{"title":"a"}',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          cookie: 'session=secret',
          authorization: 'Bearer x',
          'x-request-id': 'abc-1',
          'x-forwarded-for': '1.1.1.1',
          'x-real-ip': '2.2.2.2',
        },
      }),
      ['tasks']
    )

    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      URL,
      RequestInit & { body: Uint8Array },
    ]
    expect(url.href).toBe('http://backend.test:3001/api/v1/tasks?page=2')
    expect(init.method).toBe('POST')
    expect(new TextDecoder().decode(init.body)).toBe('{"title":"a"}')
    const sent = init.headers as Headers
    expect(sent.get('cookie')).toBeNull()
    expect(sent.get('authorization')).toBeNull()
    expect(sent.get('x-request-id')).toBe('abc-1')
    expect(sent.get('x-forwarded-for')).toBe('1.1.1.1')
    expect(sent.get('x-real-ip')).toBeNull()
    expect(res.headers.get('set-cookie')).toBeNull()
    expect(res.headers.get('x-request-id')).toBe('abc-1')
  })

  it('replaces an invalid request id', async () => {
    vi.stubEnv('API_BASE_URL', 'http://backend.test')
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({}))
    )
    const res = await forwardToBackend(
      req({ headers: { 'x-request-id': 'bad id!' } }),
      ['tasks']
    )
    expect(res.headers.get('x-request-id')).toMatch(/^[0-9a-f-]{36}$/)
  })

  it('rejects bodies over 1 MiB, declared or streamed', async () => {
    vi.stubEnv('API_BASE_URL', 'http://backend.test')
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const declared = await forwardToBackend(
      req({
        method: 'POST',
        body: 'x',
        headers: { 'content-length': String(1024 * 1024 + 1) },
      }),
      ['tasks']
    )
    expect(declared.status).toBe(413)
    const streamed = await forwardToBackend(
      req({
        method: 'POST',
        body: [new Uint8Array(1024 * 1024), new Uint8Array(1)],
      }),
      ['tasks']
    )
    expect(streamed.status).toBe(413)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('maps backend failures to 502, redirects to 502 and timeouts to 504', async () => {
    vi.stubEnv('API_BASE_URL', 'http://backend.test')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('refused')))
    expect((await forwardToBackend(req(), ['tasks'])).status).toBe(502)

    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new DOMException('t', 'TimeoutError'))
    )
    expect((await forwardToBackend(req(), ['tasks'])).status).toBe(504)

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 302 }))
    )
    expect((await forwardToBackend(req(), ['tasks'])).status).toBe(502)
  })
})
