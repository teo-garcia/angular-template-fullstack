// @vitest-environment node
import { once } from 'node:events'
import type { Server } from 'node:http'

import { afterEach, describe, expect, it, vi } from 'vitest'

const { handle } = vi.hoisted(() => ({ handle: vi.fn() }))
vi.mock('@angular/ssr/node', () => ({
  AngularNodeAppEngine: class {
    handle = handle
  },
  createNodeRequestHandler: (app: unknown) => app,
  isMainModule: () => false,
  writeResponseToNodeResponse: async (
    response: globalThis.Response,
    res: import('node:http').ServerResponse
  ) => {
    res.statusCode = response.status
    res.end(await response.text())
  },
}))

import { createApp } from './server'

describe('Express server telemetry', () => {
  let server: Server
  afterEach(async () => {
    server.close()
    await once(server, 'close')
    handle.mockReset()
  })

  it('labels home, redirects, malformed paths, and unknown pages', async () => {
    handle.mockImplementation((req: { path: string }) => {
      if (req.path === '/') return Promise.resolve(new Response('home'))
      if (req.path === '/moved')
        return Promise.resolve(
          new Response(null, { status: 302, headers: { location: '/' } })
        )
      return Promise.resolve(new Response('not found', { status: 404 }))
    })
    const app = createApp()
    server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    if (!address || typeof address === 'string')
      throw new Error('No TCP address')
    const url = `http://127.0.0.1:${address.port}`
    expect((await fetch(`${url}/`)).status).toBe(200)
    expect((await fetch(`${url}/moved`, { redirect: 'manual' })).status).toBe(
      302
    )
    expect((await fetch(`${url}/%E0%A4%A`)).status).toBe(400)
    expect((await fetch(`${url}/missing`)).status).toBe(404)
    const metricsResponse = await fetch(`${url}/api/metrics`)
    expect(metricsResponse.headers.get('x-content-type-options')).toBe(
      'nosniff'
    )
    const metrics = await metricsResponse.text()
    expect(metrics).toContain('route="/",status="200"')
    expect(metrics).toContain('route="redirect",status="302"')
    expect(metrics).toContain('route="unmatched",status="400"')
    expect(metrics).toContain('route="unmatched",status="404"')
  })
})
