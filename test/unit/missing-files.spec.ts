import { describe, expect, it } from 'vitest'
import { CMS_MISSING_FILE, cmsAsksForFile } from '../../packages/cms/shared/missing-files'

// A missing file answers a plain 404 at once; a missing page keeps the site's "not found" page
// (packages/cms/server/plugins/cms-0-files.ts). Only addresses no server route took are asked.
describe('which addresses ask for a file, not a page', () => {
  it('files a site serves or a scanner probes for', () => {
    for (const path of ['/_nuxt/entry.abc123.js', '/old-logo.png', '/wp-login.php', '/.env', '/backup.sql',
      '/assets/site.css', '/fonts/inter.woff2', '/x.JPG', '/a/b/c.map', '/admin/config.yml', '/%77p-login.php']) {
      expect(cmsAsksForFile(path), path).toBe(true)
    }
  })

  it('pages, including ones whose last part has a dot, and Nuxt payloads', () => {
    for (const path of ['/', '/about', '/blog/release-1.2', '/news/2026.12', '/contact/', '/page.html', '/cs/o-nas',
      '/blog/_payload.json', '/_payload.js', '/favicon.ico', '/feed.xml', '/llms.txt', '/data.json']) {
      expect(cmsAsksForFile(path), path).toBe(false)
    }
  })

  it('/favicon.ico is left to Nitro, whose renderer answers a missing one with a blank image', () => {
    expect(cmsAsksForFile('/favicon.ico')).toBe(false)
    expect(cmsAsksForFile('/sub/favicon.ico')).toBe(true)
  })

  it('the query and the hash do not count', () => {
    expect(cmsAsksForFile('/about?x=a.png')).toBe(false)
    expect(cmsAsksForFile('/logo.png?v=2')).toBe(true)
  })
})

describe('the plain 404 of a missing file', () => {
  it('is plain text a browser must not sniff as anything else', () => {
    expect(CMS_MISSING_FILE.headers).toEqual({ 'content-type': CMS_MISSING_FILE.type, 'x-content-type-options': 'nosniff' })
  })
})
