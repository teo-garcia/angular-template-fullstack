import { bootstrapApplication } from '@angular/platform-browser'

import { App } from './app/app'
import { appConfig } from './app/app.config'

bootstrapApplication(App, appConfig).catch(async () => {
  try {
    const { logFailure } = await import('./lib/logger')
    logFailure('browser_bootstrap_failed')
  } catch {
    // A missing diagnostics chunk must not create a second bootstrap error.
  }
})
