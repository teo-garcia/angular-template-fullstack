import { RenderMode } from '@angular/ssr'

import { serverRoutes } from './app.routes.server'

describe('server routes', () => {
  it('prerenders the home page and serves unknown routes with a 404', () => {
    expect(serverRoutes.find((route) => route.path === '')).toMatchObject({
      renderMode: RenderMode.Prerender,
    })
    expect(serverRoutes.find((route) => route.path === '**')).toMatchObject({
      renderMode: RenderMode.Server,
      status: 404,
    })
  })
})
