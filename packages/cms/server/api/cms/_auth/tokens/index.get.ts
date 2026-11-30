import { and, desc, eq, isNull } from 'tinyzoo'

// GET /api/cms/_auth/tokens — your own working access tokens (never the tokens themselves),
// and what your role lets a token do, for the form that makes one: publishing, files, and the
// collections and globals you can open. Also the MCP server's address (the one its OAuth documents
// name, so a client given it signs in against the same resource) and your role in words, for the
// account page's "Connect an AI assistant".
export default defineEventHandler(async (event) => {
  const user = requireTokenOwner(event)
  const { db, reg } = useCms()
  const t = reg.cmsAccessTokens
  const rows = await db.select({ token: t, client: reg.cmsOauthClients.name }).from(t)
    .leftJoin(reg.cmsOauthClients, eq(reg.cmsOauthClients.id, t.clientId))
    .where(and(eq(t.userId, user.id), isNull(t.revokedAt))).orderBy(desc(t.createdAt))
  const role = roleOf(user)!
  const now = Date.now()
  return {
    // Gone: a token past its end, and a connection whose refresh token ran out.
    tokens: rows
      .filter(({ token: r }: any) => (!r.expiresAt || r.expiresAt.getTime() > now) && (!r.refreshExpiresAt || r.refreshExpiresAt.getTime() > now))
      .map((r: any) => accessTokenView(r.token, r.client)),
    // `transfer`: copying the site (tinyzoo pull / push), an administrator's to give.
    can: { publish: role.publish, media: role.media !== 'none', transfer: !!role.manage },
    areas: reg.graph
      .map((g) => reg.byName.get(g.name))
      .filter((e): e is NonNullable<typeof e> => !!e && accessWhere(e, 'read', user).allowed)
      .map((e) => ({ name: e.name, label: e.label, kind: e.singleton ? 'global' : 'collection' })),
    max: MAX_TOKENS_PER_PERSON,
    mcpUrl: cmsMcpResourceUrl(event),
    role: roleChoice(String(user.role)),
  }
})
