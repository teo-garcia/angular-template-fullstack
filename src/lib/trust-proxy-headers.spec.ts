import { describe, expect, it, vi } from 'vitest'

import {
  isForwardedHostAllowed,
  parseTrustProxyHeaders,
} from './trust-proxy-headers'

describe('parseTrustProxyHeaders', () => {
  it('accepts only supported headers, normalizes them, and warns on others', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      expect(parseTrustProxyHeaders(undefined)).toEqual([])
      expect(
        parseTrustProxyHeaders(
          ' X-Forwarded-Host, x-forwarded-proto, x-forwarded-port, x-forwarded-prefix, Forwarded, x-forwarded-host, , evil '
        )
      ).toEqual([
        'x-forwarded-host',
        'x-forwarded-proto',
        'x-forwarded-port',
        'x-forwarded-prefix',
      ])
      expect(warn).toHaveBeenCalledTimes(2)
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('forwarded'))
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('evil'))
    } finally {
      warn.mockRestore()
    }
  })

  it('validates forwarded hostnames without trusting them for URL construction', () => {
    expect(isForwardedHostAllowed('localhost:43126', undefined)).toBe(true)
    expect(isForwardedHostAllowed('evil.example.net', undefined)).toBe(false)
    expect(isForwardedHostAllowed('app.example.com', '*.example.com')).toBe(
      true
    )
    expect(isForwardedHostAllowed('example.com', '*.example.com')).toBe(false)
    expect(
      isForwardedHostAllowed('localhost@evil.example.net', undefined)
    ).toBe(false)
  })
})
