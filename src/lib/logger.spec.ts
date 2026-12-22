// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest'

import { logFailure, logger, logStarted } from './logger'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

it('warns about missing allowed hosts without printing configured hostnames', () => {
  vi.stubEnv('NODE_ENV', 'production')
  vi.stubEnv('NG_ALLOWED_HOSTS', ' ')
  const info = vi.spyOn(logger, 'info').mockImplementation(() => {})
  const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {})
  logStarted(3000)
  vi.stubEnv('NG_ALLOWED_HOSTS', 'private-marker')
  logStarted(3000)
  expect(warn).toHaveBeenCalledTimes(1)
  expect(JSON.parse(String(warn.mock.calls[0]?.[0]))).toMatchObject({
    level: 'warn',
    msg: expect.stringContaining('NG_ALLOWED_HOSTS'),
  })
  expect(info.mock.calls.map(([line]) => JSON.parse(String(line)))).toEqual(
    Array.from({ length: 2 }, () => ({
      timestamp: expect.any(String),
      level: 'info',
      msg: 'server_started',
      port: 3000,
    }))
  )
})

it('reports a safe startup failure in production', () => {
  vi.stubEnv('NODE_ENV', 'production')
  const error = vi.spyOn(logger, 'error').mockImplementation(() => {})
  logFailure('startup_failed')
  expect(JSON.parse(String(error.mock.calls[0]?.[0]))).toEqual({
    timestamp: expect.any(String),
    level: 'error',
    msg: 'startup_failed',
  })
})
