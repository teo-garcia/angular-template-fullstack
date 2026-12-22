// @vitest-environment node
import { once } from 'node:events'
import { get, type Server } from 'node:http'
import { join } from 'node:path'

import express, { type Response } from 'express'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { logger } from './logger'
import { setupTelemetry } from './telemetry'

describe('server telemetry', () => {
  let server: Server | undefined

  afterEach(async () => {
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
    delete process.env['METRICS_ENABLED']
    if (server) {
      server.close()
      await once(server, 'close')
      server = undefined
    }
  })

  async function start() {
    const app = express()
    setupTelemetry(app)
    app.use(
      express.static(join(process.cwd(), 'public'), {
        setHeaders: (res) => {
          ;(res as Response).locals['telemetryRoute'] = '/*'
        },
      })
    )
    app.get('/tasks/:id', (_req, res) => res.sendStatus(200))
    app.get('/redirect', (_req, res) => res.redirect('/'))
    server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    if (!address || typeof address === 'string')
      throw new Error('No TCP address')
    return `http://127.0.0.1:${address.port}`
  }

  it('labels requests with the route pattern and excludes metrics requests', async () => {
    const url = await start()
    await fetch(`${url}/tasks/123?secret=value`)
    await fetch(`${url}/redirect`, { redirect: 'manual' })
    await fetch(`${url}/robots.txt`)
    await fetch(`${url}/missing`)
    await fetch(`${url}/api/metrics`)
    const metrics = await (await fetch(`${url}/api/metrics`)).text()
    expect(metrics).toMatch(
      /http_requests_total\{method="GET",route="\/tasks\/:id",status="200"\} 1/
    )
    expect(metrics).toContain('route="/*",status="200"')
    expect(metrics).toContain('route="redirect",status="302"')
    expect(metrics).toContain('route="unmatched",status="404"')
    expect(metrics).not.toContain('route="/api/metrics"')
    expect(metrics).not.toContain('route="/tasks/123"')
  })

  it('keeps the static route for revalidated files', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    const output = vi.spyOn(logger, 'info').mockImplementation(() => {})
    const url = `${await start()}/robots.txt`
    const etag = (await fetch(url)).headers.get('etag')
    if (!etag) throw new Error('Missing ETag')
    const status = await new Promise<number | undefined>((resolve, reject) => {
      get(url, { headers: { 'If-None-Match': etag } }, (response) => {
        response.resume()
        response.on('end', () => resolve(response.statusCode))
      }).on('error', reject)
    })
    expect(status).toBe(304)
    expect(JSON.parse(String(output.mock.calls[1]?.[0]))).toMatchObject({
      status: 304,
      route: '/*',
    })
  })

  it('uses a concise route pattern in development', async () => {
    vi.stubEnv('NODE_ENV', 'development')
    const output = vi.spyOn(logger, 'info').mockImplementation(() => {})
    const url = await start()
    await fetch(`${url}/tasks/private-marker?q=private-marker`, {
      headers: { 'x-request-id': 'probe' },
    })
    expect(output).toHaveBeenCalledWith(
      expect.stringMatching(
        /^info request GET \/tasks\/:id 200 [0-9.]+ms id=probe$/
      )
    )
  })

  it('records aborted requests once', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    const output = vi.spyOn(logger, 'warn').mockImplementation(() => {})
    const app = express()
    setupTelemetry(app)
    app.get('/slow', (_req, res) => {
      res.write('started')
    })
    server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    if (!address || typeof address === 'string')
      throw new Error('No TCP address')
    const url = `http://127.0.0.1:${address.port}`
    await new Promise<void>((resolve, reject) => {
      const request = get(
        `${url}/slow`,
        { headers: { 'x-request-id': 'abort-probe' } },
        (response) => {
          response.once('data', () => {
            response.destroy()
            resolve()
          })
        }
      )
      request.on('error', reject)
    })
    await vi.waitFor(async () => {
      const metrics = await (await fetch(`${url}/api/metrics`)).text()
      expect(metrics).toContain('route="/slow",status="499"} 1')
    })
    expect(output).toHaveBeenCalledTimes(1)
    expect(JSON.parse(String(output.mock.calls[0]?.[0]))).toMatchObject({
      level: 'warn',
      msg: 'request',
      route: '/slow',
      status: 499,
      request_id: 'abort-probe',
    })
  })

  it('returns 404 when metrics are disabled', async () => {
    process.env['METRICS_ENABLED'] = 'false'
    const url = await start()
    expect((await fetch(`${url}/api/metrics`)).status).toBe(404)
  })

  it('echoes valid request IDs and generates IDs for missing or invalid ones', async () => {
    const url = await start()
    expect(
      (
        await fetch(`${url}/tasks/1`, {
          headers: { 'x-request-id': 'probe-1' },
        })
      ).headers.get('x-request-id')
    ).toBe('probe-1')
    for (const headers of [
      new Headers(),
      new Headers({ 'x-request-id': 'invalid id' }),
    ]) {
      const id = (await fetch(`${url}/tasks/1`, { headers })).headers.get(
        'x-request-id'
      )
      expect(id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
      )
    }
  })
})
