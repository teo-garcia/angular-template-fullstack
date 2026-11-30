// @vitest-environment node
import { once } from 'node:events'
import type { Server } from 'node:http'
import { join } from 'node:path'

import express, { type Response } from 'express'
import { afterEach, describe, expect, it } from 'vitest'

import { setupTelemetry } from './telemetry'

describe('server telemetry', () => {
  let server: Server | undefined

  afterEach(async () => {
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
    server = app.listen(43126, '127.0.0.1')
    await once(server, 'listening')
    return 'http://127.0.0.1:43126'
  }

  it('labels requests with the route pattern and excludes metrics requests', async () => {
    const url = await start()
    await fetch(`${url}/tasks/123?secret=value`)
    await fetch(`${url}/robots.txt`)
    await fetch(`${url}/missing`)
    await fetch(`${url}/api/metrics`)
    const metrics = await (await fetch(`${url}/api/metrics`)).text()
    expect(metrics).toMatch(
      /http_requests_total\{method="GET",route="\/tasks\/:id",status="200"\} 1/
    )
    expect(metrics).toContain('route="/*",status="200"')
    expect(metrics).toContain('route="unmatched",status="404"')
    expect(metrics).not.toContain('route="/api/metrics"')
    expect(metrics).not.toContain('route="/tasks/123"')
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
