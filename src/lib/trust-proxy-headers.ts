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

export function isForwardedHostAllowed(
  value: string,
  extraHosts: string | undefined
): boolean {
  const host = value.split(',')[0]?.trim()
  if (!host || !URL.canParse(`http://${host}`)) return false
  const url = new URL(`http://${host}`)
  if (
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    url.username ||
    url.password
  )
    return false
  const allowed = [
    'localhost',
    '127.0.0.1',
    '[::1]',
    ...(extraHosts?.split(',') ?? []),
  ]
  return allowed.some((entry) => {
    const pattern = entry.trim().toLowerCase()
    return (
      pattern === url.hostname ||
      (pattern.startsWith('*.') && url.hostname.endsWith(pattern.slice(1)))
    )
  })
}
