import { randomUUID } from 'node:crypto'

import {
  context,
  propagation,
  SpanKind,
  SpanStatusCode,
  trace,
} from '@opentelemetry/api'
import type { Express, Request, Response } from 'express'
import {
  collectDefaultMetrics,
  Counter,
  Histogram,
  Registry,
} from 'prom-client'

import { logFailure, logRequest } from './logger'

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
    let recorded = false
    const record = () => {
      if (recorded) return
      recorded = true
      const route = routePattern(req, res)
      const seconds = Number(process.hrtime.bigint() - start) / 1e9
      const statusCode = res.writableFinished ? res.statusCode : 499
      const status = String(statusCode)
      if (!/^\/api\/metrics\/?$/i.test(req.path)) {
        requests.inc({ method, route, status })
        duration.observe({ method, route, status }, seconds)
      }
      span.updateName(`${method} ${route}`)
      span.setAttributes({
        'http.request.method': method,
        'http.route': route,
        'http.response.status_code': statusCode,
      })
      if (statusCode >= 500) span.setStatus({ code: SpanStatusCode.ERROR })
      span.end()
      logRequest({
        method,
        route,
        status: statusCode,
        durationMs: Math.round(seconds * 10000) / 10,
        id: requestId,
      })
    }
    res.once('finish', record)
    res.once('close', record)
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
  if (res.statusCode === 304 && res.locals['telemetryRoute'] === '/*')
    return '/*'
  if (res.statusCode >= 300 && res.statusCode < 400) return 'redirect'
  const path: unknown = req.route?.path
  if (typeof path === 'string') return path
  const handledRoute: unknown = res.locals['telemetryRoute']
  return typeof handledRoute === 'string' ? handledRoute : 'unmatched'
}

const tracingKey = Symbol.for('angular-template-fullstack.tracing')
type TracingState = { start: Promise<void> }

export async function startTracing(): Promise<void> {
  if (process.env['OTEL_ENABLED'] !== 'true') return
  const globalState = globalThis as typeof globalThis & {
    [tracingKey]?: TracingState
  }
  if (!globalState[tracingKey]) {
    const start = (async () => {
      const [{ NodeSDK }, { OTLPTraceExporter }] = await Promise.all([
        import('@opentelemetry/sdk-node'),
        import('@opentelemetry/exporter-trace-otlp-http'),
      ])
      const sdk = new NodeSDK({
        serviceName:
          process.env['OTEL_SERVICE_NAME'] || 'angular-template-fullstack',
        traceExporter: new OTLPTraceExporter(),
      })
      sdk.start()
      process.once('SIGTERM', () => {
        void sdk
          .shutdown()
          .catch(() => logFailure('telemetry_shutdown_failed'))
          .finally(() => process.kill(process.pid, 'SIGTERM'))
      })
    })()
    globalState[tracingKey] = { start }
  }
  await globalState[tracingKey].start
}
