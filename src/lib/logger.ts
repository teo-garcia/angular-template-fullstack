import loglevel from 'loglevel'

export const logger = loglevel.getLogger('app')
logger.setLevel('info', false)

function production() {
  if (typeof process === 'undefined') return true
  // Read the server setting at runtime, even in Angular's test bundle.
  const { NODE_ENV } = process.env
  return NODE_ENV === 'production'
}

export function logFailure(
  msg:
    'startup_failed' | 'telemetry_shutdown_failed' | 'browser_bootstrap_failed'
) {
  logger.error(
    production()
      ? JSON.stringify({
          timestamp: new Date().toISOString(),
          level: 'error',
          msg,
        })
      : msg
  )
}

export function logStarted(port: number) {
  if (production() && !process.env['NG_ALLOWED_HOSTS']?.trim()) {
    logger.warn(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        level: 'warn',
        msg: 'NG_ALLOWED_HOSTS is empty. Configure production and internal hostnames for server rendering.',
      })
    )
  }
  logger.info(
    production()
      ? JSON.stringify({
          timestamp: new Date().toISOString(),
          level: 'info',
          msg: 'server_started',
          port,
        })
      : `Node Express server listening on http://localhost:${port}`
  )
}

export function logRequest({
  method,
  route,
  status,
  durationMs,
  id,
}: {
  method: string
  route: string
  status: number
  durationMs: number
  id: string
}) {
  const level = status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info'
  logger[level](
    production()
      ? JSON.stringify({
          timestamp: new Date().toISOString(),
          level,
          msg: 'request',
          method,
          route,
          status,
          duration_ms: durationMs,
          request_id: id,
        })
      : `${level} request ${method} ${route} ${status} ${durationMs}ms id=${id}`
  )
}
