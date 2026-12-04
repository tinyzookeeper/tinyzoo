/**
 * The visitor's address behind proxies: the entry of X-Forwarded-For that the last trusted
 * proxy added, counted from the right. The leftmost entries are whatever the client sent and
 * prove nothing (a limit keyed on them is bypassed by sending a new one each time). The same
 * rule as tinyzoo's sites (packages/cms/server/utils/cmsRateLimit.ts pickClientIp).
 */
export function pickClientIp(xff: string | undefined, socketIp: string | undefined, trustedHops: number): string {
  if (trustedHops <= 0 || !xff) return socketIp || 'unknown'
  const chain = xff.split(',').map((s) => s.trim()).filter(Boolean)
  const ip = chain[chain.length - trustedHops]
  return (ip || chain[0] || socketIp || 'unknown').slice(0, 64)
}
