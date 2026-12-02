// Which addresses ask for a file, not a page: a missing one answers a plain 404 at once instead of
// the site's "not found" page (server/plugins/cms-0-files.ts). Drawing that page costs as much as
// any page; a scanner asking for a thousand `/wp-login.php` or old `/_nuxt/…` files would
// otherwise keep the whole process (every site of a shared app) busy drawing it.
//
// Only addresses that no server route took reach the check (the page renderer is the last
// handler): `/sitemap.xml`, `/robots.txt`, share images and media are answered before it.
// Pages keep their nice "not found": an address without one of these endings is a page.

/** Endings of files a website serves or a scanner probes for; never of a page. */
const FILE_ENDING = /\.(?:m?js|cjs|css|map|png|jpe?g|gif|webp|avif|svg|ico|bmp|tiff?|woff2?|ttf|otf|eot|mp[34]|webm|mov|ogg|wav|pdf|zip|gz|tgz|rar|7z|php\d?|aspx?|jsp|cgi|env|ini|bak|old|sql|ya?ml|log|git|DS_Store)$/i

/** Does `pathname` (no query) ask for a file? Nuxt's payloads (`…/_payload.json`, `…/_payload.js`) are pages' data, not files. */
export function cmsAsksForFile(pathname: string): boolean {
  const path = String(pathname || '').split(/[?#]/)[0]!
  const last = path.slice(path.lastIndexOf('/') + 1)
  if (!last || last.startsWith('_payload.')) return false
  // Nitro's renderer answers a missing favicon with a blank image: browsers ask for it on every site.
  if (path === '/favicon.ico') return false
  let name = last
  try { name = decodeURIComponent(last) }
  catch { /* a broken escape: as it is */ }
  return FILE_ENDING.test(name)
}

/** The 404 a missing file gets: short, plain, the same on every site. A browser must not read it as anything but text. */
export const CMS_MISSING_FILE = { status: 404, text: 'Not found', type: 'text/plain; charset=utf-8', headers: { 'content-type': 'text/plain; charset=utf-8', 'x-content-type-options': 'nosniff' } } as const
