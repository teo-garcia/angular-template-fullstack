import { provideHttpClient, withFetch } from '@angular/common/http'
import {
  ApplicationConfig,
  provideBrowserGlobalErrorListeners,
} from '@angular/core'
import {
  provideClientHydration,
  withEventReplay,
} from '@angular/platform-browser'
import { provideRouter } from '@angular/router'
import {
  defaultShouldDehydrateQuery,
  provideTanStackQuery,
  QueryClient,
} from '@tanstack/angular-query'
import { withDevtools } from '@tanstack/angular-query-devtools'

import { routes } from './app.routes'

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    provideClientHydration(withEventReplay()),
    provideHttpClient(withFetch()),
    provideTanStackQuery(
      // The factory gives each SSR request its own cache.
      () =>
        new QueryClient({
          defaultOptions: {
            dehydrate: {
              // Health is read live after hydration, even when SSR resolved it.
              shouldDehydrateQuery: (query) =>
                query.meta?.['transferCache'] !== false &&
                defaultShouldDehydrateQuery(query),
            },
            queries: {
              retry: 1,
              staleTime: 30_000,
            },
          },
        }),
      withDevtools(() => ({
        buttonPosition: 'bottom-left',
      }))
    ),
  ],
}
