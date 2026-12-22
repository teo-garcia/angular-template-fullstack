// @vitest-environment node
import { once } from 'node:events'
import { createServer, type Server } from 'node:http'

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

import { logger } from './lib/logger'
import { createApp } from './server'

describe('Express server telemetry', () => {
  let server: Server
  afterEach(async () => {
    server.close()
    await once(server, 'close')
    handle.mockReset()
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
  })

  it('records a single safe event for a rendering failure', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    const output = vi.spyOn(logger, 'error').mockImplementation(() => {})
    handle.mockRejectedValue(new Error('private-marker'))
    server = createApp().listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    if (!address || typeof address === 'string')
      throw new Error('No TCP address')
    const response = await fetch(
      `http://127.0.0.1:${address.port}/private-marker?secret=private-marker`,
      { headers: { 'x-request-id': 'bad id', authorization: 'private-marker' } }
    )
    expect(response.status).toBe(500)
    expect(await response.text()).not.toContain('private-marker')
    const id = response.headers.get('x-request-id')
    expect(id).toMatch(/^[a-f0-9-]{36}$/)
    expect(output).toHaveBeenCalledTimes(1)
    expect(JSON.parse(String(output.mock.calls[0]?.[0]))).toEqual({
      level: 'error',
      msg: 'request',
      timestamp: expect.any(String),
      method: 'GET',
      route: 'unmatched',
      status: 500,
      duration_ms: expect.any(Number),
      request_id: id,
    })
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

  it('forwards /api/v1 to API_BASE_URL under one route, keeping health and security headers', async () => {
    const backend = createServer((req, res) => {
      res.setHeader('content-type', 'application/json')
      res.setHeader('content-security-policy', 'default-src *')
      res.setHeader('set-cookie', 'a=b')
      res.statusCode = req.method === 'POST' ? 201 : 200
      res.end(JSON.stringify({ success: true, data: { url: req.url } }))
    })
    backend.listen(0, '127.0.0.1')
    await once(backend, 'listening')
    const backendAddress = backend.address()
    if (!backendAddress || typeof backendAddress === 'string')
      throw new Error('No TCP address')
    const app = createApp()
    server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    if (!address || typeof address === 'string')
      throw new Error('No TCP address')
    const url = `http://127.0.0.1:${address.port}`

    try {
      vi.stubEnv('API_BASE_URL', '')
      const unset = await fetch(`${url}/api/v1/tasks`)
      expect(unset.status).toBe(503)
      expect(await unset.json()).toMatchObject({ statusCode: 503 })

      vi.stubEnv('API_BASE_URL', `http://127.0.0.1:${backendAddress.port}`)
      const list = await fetch(`${url}/api/v1/tasks?page=2`)
      expect(list.status).toBe(200)
      expect(await list.json()).toEqual({
        success: true,
        data: { url: '/api/v1/tasks?page=2' },
      })
      expect(list.headers.get('set-cookie')).toBeNull()
      expect(list.headers.get('content-security-policy')).toContain(
        "default-src 'self'"
      )
      const created = await fetch(`${url}/api/v1/tasks`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{"title":"a"}',
      })
      expect(created.status).toBe(201)
      expect((await fetch(`${url}/api/v1/..%2Fx`)).status).toBe(400)
      expect(
        (await fetch(`${url}/api/v1/tasks`, { method: 'OPTIONS' })).status
      ).toBe(405)

      expect((await fetch(`${url}/api/health`)).status).toBe(200)
      const metrics = await (await fetch(`${url}/api/metrics`)).text()
      expect(metrics).toContain('route="/api/v1/{*path}"')
      expect(metrics).not.toContain('route="/api/v1/tasks"')
    } finally {
      backend.close()
      await once(backend, 'close')
    }
  })
})
