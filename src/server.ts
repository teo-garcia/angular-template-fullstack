import { join } from 'node:path'

import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node'
import express, { type ErrorRequestHandler, type Response } from 'express'

import { apiProxyHandler } from './lib/api/proxy'
import { createHealthyHealthResponse } from './lib/health'
import { logFailure, logStarted } from './lib/logger'
import { securityHeaders } from './lib/security-headers'
import { setupTelemetry, startTracing } from './lib/telemetry'

const browserDistFolder = join(import.meta.dirname, '../browser')

export function createApp(angularApp = new AngularNodeAppEngine()) {
  const app = express()

  app.use((_req, res, next) => {
    for (const header of securityHeaders) {
      res.setHeader(header.key, header.value)
    }

    next()
  })

  setupTelemetry(app)

  app.get('/api/health', (_req, res) => {
    res.status(200).json(createHealthyHealthResponse())
  })

  /**
   * Same-origin /api/v1/* is forwarded at runtime to API_BASE_URL. Listed after
   * /api/health and /api/metrics, so it never shadows them.
   */
  for (const method of ['get', 'post', 'put', 'patch', 'delete'] as const) {
    app[method]('/api/v1/{*path}', apiProxyHandler)
  }
  app.all('/api/v1/{*path}', (_req, res) => {
    res.setHeader('Allow', 'GET, POST, PUT, PATCH, DELETE')
    res.status(405).json({
      success: false,
      statusCode: 405,
      message: 'Method not allowed',
      error: 'Method Not Allowed',
      meta: { requestId: String(res.getHeader('x-request-id') ?? '') },
    })
  })

  /**
   * Serve static files from /browser
   */
  app.use(
    express.static(browserDistFolder, {
      maxAge: '1y',
      index: false,
      redirect: false,
      setHeaders: (res) => {
        ;(res as Response).locals['telemetryRoute'] = '/*'
      },
    })
  )

  /**
   * Handle all other requests by rendering the Angular application.
   */
  app.use((req, res, next) => {
    try {
      decodeURIComponent(req.path)
    } catch {
      res.sendStatus(400)
      return
    }

    angularApp
      .handle(req)
      .then((response) => {
        if (!response) return next()
        if (response.status < 300 && req.path === '/') {
          res.locals['telemetryRoute'] = '/'
        }
        return writeResponseToNodeResponse(response, res)
      })
      .catch(next)
  })

  // Express's default error handler prints the exception after responding.
  // Let telemetry report the status once, without the error or request data.
  const handleError: ErrorRequestHandler = (
    error: unknown,
    _req,
    res,
    next
  ) => {
    // Express identifies error middleware by its four arguments.
    void next
    if (res.headersSent) {
      res.destroy()
      return
    }
    let status: unknown
    if (error && typeof error === 'object') {
      if ('status' in error) status = error.status
      else if ('statusCode' in error) status = error.statusCode
    }
    res.sendStatus(
      typeof status === 'number' &&
        Number.isInteger(status) &&
        status >= 400 &&
        status < 600
        ? status
        : 500
    )
  }
  app.use(handleError)

  return app
}

const standalone =
  isMainModule(import.meta.url) || Boolean(process.env['pm_id'])

function startupFailed(): never {
  if (!standalone) throw new Error('startup_failed')
  logFailure('startup_failed')
  process.exit(1)
}

async function startServer() {
  if (standalone) {
    const { env } = process
    env['NODE_ENV'] ??= 'production'
  }
  await startTracing()
  const app = createApp()
  if (standalone) {
    const port = Number(process.env['PORT'] ?? 3000)
    app.listen(port, '0.0.0.0', (error) => {
      if (error) startupFailed()
      logStarted(port)
    })
  }
  return app
}

const app = await startServer().catch(startupFailed)

/**
 * Request handler used by the Angular CLI (for dev-server and during build) or Firebase Cloud Functions.
 */
export const reqHandler = createNodeRequestHandler(app)
