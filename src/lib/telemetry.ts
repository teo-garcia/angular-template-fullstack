import { randomUUID } from 'node:crypto'

import {
  context,
  propagation,
  SpanKind,
  SpanStatusCode,
  trace,
} from '@opentelemetry/api'
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http'
import { NodeSDK } from '@opentelemetry/sdk-node'
import type { Express, Request, Response } from 'express'
import {
  collectDefaultMetrics,
  Counter,
  Histogram,
  Registry,
} from 'prom-client'

const methods = new Set([
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'HEAD',
  'OPTIONS',
  'CONNECT',
  'TRACE',
])

export function setupTelemetry(app: Express): void {
  const registry = new Registry()
  collectDefaultMetrics({ register: registry })
  const labels = ['method', 'route', 'status'] as const
  const requests = new Counter({
    name: 'http_requests_total',
    help: 'HTTP requests',
    labelNames: labels,
    registers: [registry],
  })
  const duration = new Histogram({
    name: 'http_request_duration_seconds',
    help: 'HTTP request duration in seconds',
    labelNames: labels,
    registers: [registry],
  })

  if (process.env['OTEL_ENABLED'] === 'true') {
    const sdk = new NodeSDK({
      serviceName:
        process.env['OTEL_SERVICE_NAME'] || 'angular-template-fullstack',
      traceExporter: new OTLPTraceExporter(),
    })
    sdk.start()
  }

  app.use((req, res, next) => {
    const suppliedId = req.header('x-request-id')
    const requestId =
      suppliedId && /^[A-Za-z0-9._-]{1,128}$/.test(suppliedId)
        ? suppliedId
        : randomUUID()
    res.setHeader('x-request-id', requestId)
    const start = process.hrtime.bigint()
    const method = methods.has(req.method) ? req.method : 'OTHER'
    const parent = propagation.extract(context.active(), req.headers)
    const span = trace
      .getTracer('angular-template-fullstack')
      .startSpan('HTTP request', { kind: SpanKind.SERVER }, parent)
    res.on('finish', () => {
      const route = routePattern(req, res)
      const seconds = Number(process.hrtime.bigint() - start) / 1e9
      const status = String(res.statusCode)
      if (!/^\/api\/metrics\/?$/i.test(req.path)) {
        requests.inc({ method, route, status })
        duration.observe({ method, route, status }, seconds)
      }
      span.updateName(`${method} ${route}`)
      span.setAttributes({
        'http.request.method': method,
        'http.route': route,
        'http.response.status_code': res.statusCode,
      })
      if (res.statusCode >= 500) span.setStatus({ code: SpanStatusCode.ERROR })
      span.end()
      if (process.env['NODE_ENV'] === 'production') {
        console.log(
          JSON.stringify({
            timestamp: new Date().toISOString(),
            level: 'info',
            msg: 'request',
            method,
            route,
            status: res.statusCode,
            duration_ms: seconds * 1000,
            request_id: requestId,
          })
        )
      }
    })
    context.with(trace.setSpan(parent, span), next)
  })

  app.get('/api/metrics', async (_req: Request, res: Response, next) => {
    if (process.env['METRICS_ENABLED'] === 'false') {
      res.sendStatus(404)
      return
    }
    try {
      res.setHeader('Content-Type', registry.contentType)
      res.end(await registry.metrics())
    } catch (error) {
      next(error)
    }
  })
}

function routePattern(req: Request, res: Response): string {
  const path: unknown = req.route?.path
  if (typeof path === 'string') return path
  const handledRoute: unknown = res.locals['telemetryRoute']
  return typeof handledRoute === 'string' ? handledRoute : 'unmatched'
}
