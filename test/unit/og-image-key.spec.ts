import { hkdfSync } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { cmsOgImageKey, CMS_OG_IMAGE_SECRET_PURPOSE } from '../../packages/cms/server/utils/cmsOgImageKey'

// A site's share-image addresses are signed with a key made from its own NUXT_APP_SECRET, so one made
// before a move into (or out of) a shared app stays valid. The key must equal what Nuxt's deriveSecret
// gives a site running alone (HKDF-SHA256, salt "nuxt"); node's hkdf is the independent check.

const alone = (secret: string) => Buffer.from(hkdfSync('sha256', secret, 'nuxt', CMS_OG_IMAGE_SECRET_PURPOSE, 32)).toString('hex')

describe('cmsOgImageKey', () => {
  const secret = 'a-site-secret-of-at-least-thirty-two-characters'

  it('is what a site running alone derives from its NUXT_APP_SECRET', async () => {
    expect(await cmsOgImageKey(secret)).toBe(alone(secret))
  })

  it('is the same every time and differs per site', async () => {
    const other = 'another-site-secret-of-at-least-thirty-two-chars'
    expect(await cmsOgImageKey(secret)).toBe(await cmsOgImageKey(secret))
    expect(await cmsOgImageKey(other)).not.toBe(await cmsOgImageKey(secret))
  })
})
