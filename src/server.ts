import { join } from 'node:path'

import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node'
import express, { type Response } from 'express'

import { apiProxyHandler } from './lib/api/proxy'
import { createHealthyHealthResponse } from './lib/health'
import { securityHeaders } from './lib/security-headers'
import { setupTelemetry, startTracing } from './lib/telemetry'

const browserDistFolder = join(import.meta.dirname, '../browser')

await startTracing()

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

  return app
}

const app = createApp()

/**
 * Start the server if this module is the main entry point, or it is ran via PM2.
 * The server listens on the port defined by the `PORT` environment variable, or defaults to 3000.
 */
if (isMainModule(import.meta.url) || process.env['pm_id']) {
  if (
    process.env['NODE_ENV'] === 'production' &&
    !process.env['NG_ALLOWED_HOSTS']?.trim()
  ) {
    console.warn(
      'NG_ALLOWED_HOSTS is empty; configure production and internal hostnames for server rendering.'
    )
  }
  const port = Number(process.env['PORT'] ?? 3000)
  app.listen(port, '0.0.0.0', (error) => {
    if (error) {
      throw error
    }

    console.log(`Node Express server listening on http://localhost:${port}`)
  })
}

/**
 * Request handler used by the Angular CLI (for dev-server and during build) or Firebase Cloud Functions.
 */
export const reqHandler = createNodeRequestHandler(app)
