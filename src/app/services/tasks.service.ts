import { isPlatformServer } from '@angular/common'
import { inject, Injectable, PendingTasks, PLATFORM_ID } from '@angular/core'
import {
  injectMutation,
  injectQuery,
  QueryClient,
} from '@tanstack/angular-query-experimental'

import { ApiError, createTask, listTasks } from '../../lib/api/client'
import type { CreateTaskInput, ListTasksParams } from '../../lib/api/types'
import { getApiBaseUrl } from '../../lib/env'

export const tasksKey = ['tasks'] as const

/**
 * Tasks from the connected backend. In the browser the calls go to the
 * same-origin /api/v1 proxy. During server rendering a relative URL does not
 * resolve, and the incoming Host header must not choose where the server
 * calls, so the server calls API_BASE_URL directly (the proxy is skipped).
 */
@Injectable({ providedIn: 'root' })
export class TasksService {
  private readonly queryClient = inject(QueryClient)
  private readonly pendingTasks = inject(PendingTasks)
  private readonly isServer = isPlatformServer(inject(PLATFORM_ID))

  /** '' in the browser; API_BASE_URL (with any base path) on the server. */
  private baseUrl(): string {
    if (!this.isServer) return ''
    let base: URL | undefined
    try {
      base = getApiBaseUrl()
    } catch {
      base = undefined
    }
    if (!base) {
      throw new ApiError({
        status: 503,
        message: 'API_BASE_URL is not configured',
      })
    }
    return base.href.replace(/\/+$/, '')
  }

  private fetchTasks(params: ListTasksParams, signal?: AbortSignal) {
    return listTasks(params, {
      signal:
        this.isServer && signal
          ? AbortSignal.any([signal, AbortSignal.timeout(10_000)])
          : this.isServer
            ? AbortSignal.timeout(10_000)
            : signal,
      baseUrl: this.baseUrl(),
    })
  }

  /** Call inside an injection context, like injectQuery itself. */
  tasksQuery(params: () => ListTasksParams = () => ({})) {
    if (this.isServer) {
      // Query effects start after the first render, too late for server
      // rendering. Fetch now and hold rendering until it is done, so the HTML
      // contains the tasks instead of an empty list.
      const done = this.pendingTasks.add()
      void this.queryClient
        .prefetchQuery({
          queryKey: [...tasksKey, params()],
          queryFn: async ({ signal }) => this.fetchTasks(params(), signal),
        })
        .finally(done)
    }
    return injectQuery(() => ({
      queryFn: async ({ signal }) => this.fetchTasks(params(), signal),
      queryKey: [...tasksKey, params()],
    }))
  }

  /** Call inside an injection context, like injectMutation itself. */
  createTaskMutation() {
    return injectMutation(() => ({
      mutationFn: async (input: CreateTaskInput) =>
        createTask(input, { baseUrl: this.baseUrl() }),
      onSuccess: () =>
        this.queryClient.invalidateQueries({ queryKey: tasksKey }),
    }))
  }
}
