// The admin's preview of a page (a frame with ?preview): every GET of the content API the page makes
// asks for the editor's preview (`?preview`), so what is typed in the admin shows in it, however the site
// loads its content. Installed by plugins/cmsLivePreview.client.ts before the site's own code runs: a
// client made in a component's setup that keeps the `fetch` it found then (a generated content client
// does) still gets this one. Nothing of this runs on the live site or outside the admin's preview.
//
// While the editor in the preview is on, builder/sources.ts hears every answer (`cmsPreviewFetch.hear`).
import { cmsContentRequest, cmsContentWithPreview } from '../../shared/builder-sources'

export const cmsPreviewFetch: {
  /** The window's own fetch, before it was wrapped (for the page's own requests that must not be heard twice). */
  original: typeof window.fetch | null
  /** Called with each answer of the content API (a clone), while the editor in the preview is on. */
  hear: ((request: { entity: string; global: boolean }, res: Response) => void) | null
} = { original: null, hear: null }

export function installPreviewFetch() {
  if (cmsPreviewFetch.original || typeof window === 'undefined') return
  const original = window.fetch
  cmsPreviewFetch.original = original
  const origin = location.origin
  window.fetch = function (this: unknown, input: RequestInfo | URL, init?: RequestInit) {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const method = (init?.method ?? (typeof input === 'object' && 'method' in input ? input.method : 'GET')).toUpperCase()
    const request = method === 'GET' ? cmsContentRequest(url, origin) : null
    if (!request) return original.call(this, input, init)
    const asked = cmsContentWithPreview(url, origin)
    const next = typeof input === 'string' ? asked : input instanceof URL ? new URL(asked, origin) : new Request(new URL(asked, origin), input)
    return original.call(this, next, init).then((res) => {
      if (res.ok && cmsPreviewFetch.hear) cmsPreviewFetch.hear(request, res.clone())
      return res
    })
  } as typeof window.fetch
}
