// The key nuxt-og-image signs share-image addresses (`/_og/d/…,s_<signature>.png`) with. Alone, a site
// derives it from its own `NUXT_APP_SECRET`: HKDF-SHA256 (salt "nuxt", the purpose below), hex, which is
// what Nuxt's `deriveSecret` does with the runtime config's `appSecret`. A shared app's `appSecret` is
// the app's own, so without this it would sign with another key and refuse an address made by the site
// alone (a preview kept by a social network). This makes the same key from the site's own secret.
import { cmsProcessWide } from './cmsSite'

export const CMS_OG_IMAGE_SECRET_PURPOSE = 'nuxt-og-image:url-signing'

const made = cmsProcessWide(new Map<string, string>(), 'a key made from a site secret is the same for every site that has that secret: only a cache')

/** The share-image signing key of a site whose secret is `secret`; the same one the site makes alone. */
export async function cmsOgImageKey(secret: string): Promise<string> {
  const known = made.get(secret)
  if (known) return known
  const encoder = new TextEncoder()
  const key = await globalThis.crypto.subtle.importKey('raw', encoder.encode(secret), 'HKDF', false, ['deriveBits'])
  const bits = await globalThis.crypto.subtle.deriveBits({
    name: 'HKDF',
    hash: 'SHA-256',
    salt: encoder.encode('nuxt'),
    info: encoder.encode(CMS_OG_IMAGE_SECRET_PURPOSE),
  }, key, 256)
  const hex = [...new Uint8Array(bits)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  // a site per entry, and a directory holds a few hundred at most
  if (made.size >= 1000) made.clear()
  made.set(secret, hex)
  return hex
}
