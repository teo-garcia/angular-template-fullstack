import { join } from 'node:path'

import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node'
import express, { type Response } from 'express'

import { createHealthyHealthResponse } from './lib/health'
import { securityHeaders } from './lib/security-headers'
import { setupTelemetry, startTracing } from './lib/telemetry'
import {
  isForwardedHostAllowed,
  parseTrustProxyHeaders,
} from './lib/trust-proxy-headers'

const browserDistFolder = join(import.meta.dirname, '../browser')

await startTracing()

export function createApp(
  angularApp = new AngularNodeAppEngine({
    trustProxyHeaders: parseTrustProxyHeaders(
      process.env['NG_TRUST_PROXY_HEADERS']
    ),
  })
) {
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
   * Example Express Rest API endpoints can be defined here.
   * Uncomment and define endpoints as necessary.
   *
   * Example:
   * ```ts
   * app.get('/api/{*splat}', (req, res) => {
   *   // Handle API request
   * });
   * ```
   */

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
    const forwardedHost = req.get('x-forwarded-host')
    if (
      forwardedHost &&
      !isForwardedHostAllowed(forwardedHost, process.env['NG_ALLOWED_HOSTS'])
    ) {
      res.sendStatus(400)
      return
    }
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
