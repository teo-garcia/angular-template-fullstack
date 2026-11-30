const allowedHeaders = new Set([
  'x-forwarded-host',
  'x-forwarded-proto',
  'x-forwarded-port',
  'x-forwarded-prefix',
])

export function parseTrustProxyHeaders(value: string | undefined): string[] {
  const trusted: string[] = []
  for (const entry of value?.split(',') ?? []) {
    const header = entry.trim().toLowerCase()
    if (!header) continue
    if (allowedHeaders.has(header)) {
      if (!trusted.includes(header)) trusted.push(header)
    } else {
      console.warn(
        `Ignoring unsupported NG_TRUST_PROXY_HEADERS entry: ${header}`
      )
    }
  }
  return trusted
}
