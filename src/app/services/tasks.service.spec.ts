import { PLATFORM_ID } from '@angular/core'
import { TestBed } from '@angular/core/testing'
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { TasksService } from './tasks.service'

const envelope = {
  success: true,
  data: { data: [], meta: { total: 0, page: 1, pageSize: 20 } },
  meta: { requestId: 'r' },
}

describe('TasksService', () => {
  const fetchMock = vi.fn()
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    fetchMock.mockReset()
    fetchMock.mockImplementation(async () => Response.json(envelope))
    globalThis.fetch = fetchMock as unknown as typeof fetch
  })
  afterEach(() => {
    globalThis.fetch = originalFetch
    vi.unstubAllEnvs()
  })

  const setup = (platform: 'browser' | 'server') => {
    TestBed.configureTestingModule({
      providers: [
        provideTanStackQuery(
          () =>
            new QueryClient({
              defaultOptions: { queries: { gcTime: 0, retry: false } },
            })
        ),
        { provide: PLATFORM_ID, useValue: platform },
      ],
    })
    return TestBed.inject(TasksService)
  }

  it('calls a relative URL in the browser', async () => {
    vi.stubEnv('API_BASE_URL', 'http://backend.test')
    const service = setup('browser')
    const query = TestBed.runInInjectionContext(() => service.tasksQuery())

    await vi.waitFor(() => expect(query.isSuccess()).toBe(true))
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/v1/tasks')
  })

  it('calls API_BASE_URL directly on the server, keeping its base path', async () => {
    vi.stubEnv('API_BASE_URL', 'http://backend.test:3001/prefix/')
    const service = setup('server')
    const query = TestBed.runInInjectionContext(() =>
      service.tasksQuery(() => ({ page: 2 }))
    )

    await vi.waitFor(() => expect(query.isSuccess()).toBe(true))
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://backend.test:3001/prefix/api/v1/tasks?page=2'
    )
  })

  it('fails with a 503 ApiError on the server when API_BASE_URL is unset', async () => {
    vi.stubEnv('API_BASE_URL', '')
    const service = setup('server')
    const query = TestBed.runInInjectionContext(() => service.tasksQuery())

    await vi.waitFor(() => expect(query.isError()).toBe(true))
    expect(query.error()).toMatchObject({ name: 'ApiError', status: 503 })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
