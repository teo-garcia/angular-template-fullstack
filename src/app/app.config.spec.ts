import { TestBed } from '@angular/core/testing'
import { QueryClient } from '@tanstack/angular-query-experimental'

import { appConfig } from './app.config'

describe('appConfig', () => {
  it('gives every application instance its own query cache', () => {
    const createClient = () => {
      TestBed.resetTestingModule()
      TestBed.configureTestingModule({ providers: appConfig.providers })
      return TestBed.inject(QueryClient)
    }

    expect(createClient()).not.toBe(createClient())
  })
})
