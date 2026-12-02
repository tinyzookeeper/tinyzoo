// The headers a proxy in front of the app sets to say which host the visitor asked for. Anyone can
// send them too, and some code (Nitro modules that cache by the request's origin) trusts them
// without asking us. So unless the deployment says its proxy sets them (NUXT_CMS_TENANCY_FORWARDED_HOST=true),
// they are removed from the request before any other code can read them.
const UNTRUSTED = ['x-forwarded-host', 'forwarded'] as const

/**
 * Removes the forwarded-host headers from `headers` (a Node request's header object) unless
 * `trusted`. Returns what X-Forwarded-Host said (first value), so the one place that may use a
 * sender-chosen name (a redirect that only sends the sender itself on) still can.
 */
export function stripForwardedHost(headers: Record<string, unknown>, trusted: boolean): string {
  const said = headers['x-forwarded-host']
  const first = String(Array.isArray(said) ? said[0] ?? '' : said ?? '').split(',')[0]!.trim()
  if (!trusted) for (const name of UNTRUSTED) delete headers[name]
  return first
}
