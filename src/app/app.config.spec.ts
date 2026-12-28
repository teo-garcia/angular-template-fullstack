import { PLATFORM_ID } from '@angular/core'
import { TestBed } from '@angular/core/testing'
import { dehydrate, QueryClient } from '@tanstack/angular-query'

import { appConfig } from './app.config'
import { HealthService } from './services/health.service'
import { tasksKey } from './services/tasks.service'

describe('server query cache', () => {
  const createClient = () => {
    TestBed.resetTestingModule()
    TestBed.configureTestingModule({
      providers: [
        ...appConfig.providers,
        { provide: PLATFORM_ID, useValue: 'server' },
      ],
    })
    return TestBed.inject(QueryClient)
  }

  it('gives every application instance its own query cache', () => {
    expect(createClient()).not.toBe(createClient())
  })

  it('transfers successful tasks while keeping the health response live', async () => {
    const client = createClient()
    const { healthQuery } = TestBed.inject(HealthService)
    const taskListKey = [...tasksKey, {}]
    client.setQueryData(taskListKey, {
      data: [],
      meta: { total: 0, page: 1, pageSize: 20 },
    })

    await vi.waitFor(() => expect(healthQuery.isSuccess()).toBe(true))
    expect(dehydrate(client).queries.map((query) => query.queryKey)).toEqual([
      taskListKey,
    ])
  })
})
