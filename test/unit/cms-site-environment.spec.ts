import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'

// A multi-tenant process with no site directory: its one site is made from the process's own
// environment (packages/cms/server/utils/cmsSite.ts, `cmsEnvironmentSite`), and answers under every host.
type SiteModule = typeof import('../../packages/cms/server/utils/cmsSite')
const FILE = join(import.meta.dirname, '../../packages/cms/server/utils/cmsSite.ts')
const SECRET = 'an-app-secret-of-at-least-32-characters'
const DB = 'postgres://u:pw@db:5432/site'

const dir = mkdtempSync(join(tmpdir(), 'cms-site-env-unit-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })

let n = 0
async function load(env: Record<string, string>, cms: Record<string, unknown> = {}, mode: 'multi' | 'single' = 'multi'): Promise<SiteModule> {
  vi.stubEnv('NUXT_CMS_TENANCY_MODE', mode === 'multi' ? 'multi' : '')
  for (const key of ['NUXT_CMS_TENANCY_FILE', 'NUXT_CMS_TENANCY_DATABASE_URL']) vi.stubEnv(key, '')
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value)
  vi.stubGlobal('useRuntimeConfig', () => ({ cms }))
  return await import(/* @vite-ignore */ `${FILE}?fresh=${++n}`) as SiteModule
}

describe('the site made from the environment', () => {
  it('takes its database, secret, address and settings as the site alone reads them', async () => {
    const m = await load({})
    const site = m.cmsEnvironmentSite({
      DATABASE_URL: DB, NUXT_CMS_DATABASE_URL: 'postgres://own@db/own', NUXT_APP_SECRET: SECRET, NUXT_CMS_PUBLIC_URL: 'https://example.test/',
      NUXT_CMS_STATUS_TOKEN: 'tok', NUXT_CMS_STORAGE_MAX_SIZE_MB: '12', NUXT_PUBLIC_SITE_NAME: 'Mine', NUXT_CMS_AUTH_ACCOUNT_CLIENT_ID: 'cid',
    }, {}, null)
    expect(site).toMatchObject({ id: 'default', hosts: [], alsoHosts: [], state: 'active', model: 'default', publicUrl: 'https://example.test', databaseUrl: 'postgres://own@db/own', secret: SECRET })
    expect(site.config).toMatchObject({ status: { token: 'tok' }, storage: { maxSizeMb: 12 }, auth: { account: { clientId: 'cid' } } })
    expect(site.public).toEqual({ siteName: 'Mine' })
  })

  it('takes its old addresses from NUXT_CMS_REDIRECT_HOSTS, or from the runtime config', async () => {
    const m = await load({})
    const env = { DATABASE_URL: DB, NUXT_APP_SECRET: SECRET }
    expect(m.cmsEnvironmentSite({ ...env, NUXT_CMS_REDIRECT_HOSTS: 'old.example,older.example' }, {}, null).config.redirectHosts).toBe('old.example,older.example')
    expect(m.cmsEnvironmentSite(env, { redirectHosts: ['old.example'] }, null).config.redirectHosts).toEqual(['old.example'])
  })

  it('reads the settings from the runtime config first (what a nuxt.config `cms` option gives a site alone), the environment for the rest', async () => {
    const m = await load({})
    const site = m.cmsEnvironmentSite({ DATABASE_URL: DB, NUXT_APP_SECRET: SECRET, NUXT_CMS_CONTENT_TOKEN: 'from-env' }, { status: { token: 'from-config' }, content: { token: '' }, forms: { notifyTo: 'a@b.test' } })
    expect(site.config).toMatchObject({ status: { token: 'from-config' }, content: { token: 'from-env' }, forms: { notifyTo: 'a@b.test' } })
  })

  it('keeps files in .cms-uploads of the working directory, as alone; a relative folder is resolved against it', async () => {
    const m = await load({})
    const env = { DATABASE_URL: DB, NUXT_APP_SECRET: SECRET }
    expect(m.cmsEnvironmentSite(env, {}, null).config.storage.local.dir).toBe(resolve(process.cwd(), '.cms-uploads'))
    expect(m.cmsEnvironmentSite({ ...env, NUXT_CMS_STORAGE_LOCAL_DIR: 'media' }, {}, null).config.storage.local.dir).toBe(resolve(process.cwd(), 'media'))
    expect(m.cmsEnvironmentSite({ ...env, NUXT_CMS_STORAGE_LOCAL_DIR: '/data/media' }, {}, null).config.storage.local.dir).toBe('/data/media')
    // A bucket needs no folder.
    expect(m.cmsEnvironmentSite({ ...env, NUXT_CMS_STORAGE_DRIVER: 's3' }, {}, null).config.storage.local).toBeUndefined()
  })

  it('lives without an address, as alone', async () => {
    const m = await load({})
    expect(m.cmsEnvironmentSite({ DATABASE_URL: DB, NUXT_APP_SECRET: SECRET }, {}, null).publicUrl).toBe('')
    expect(() => m.cmsEnvironmentSite({ DATABASE_URL: DB, NUXT_APP_SECRET: SECRET, NUXT_CMS_PUBLIC_URL: 'example.test' }, {}, null)).toThrow(/NUXT_CMS_PUBLIC_URL/)
  })

  it('uses the build\'s default model, else its only one, else asks for a directory', async () => {
    const m = await load({})
    const env = { DATABASE_URL: DB, NUXT_APP_SECRET: SECRET }
    expect(m.cmsEnvironmentSite(env, {}, ['default', 'shop']).model).toBe('default')
    expect(m.cmsEnvironmentSite(env, {}, ['shop']).model).toBe('shop')
    expect(() => m.cmsEnvironmentSite(env, {}, ['shop', 'blog'])).toThrow(/NUXT_CMS_TENANCY_FILE/)
  })

  it('names both choices when the database or the secret is missing', async () => {
    const m = await load({})
    for (const env of [{ NUXT_APP_SECRET: SECRET }, { DATABASE_URL: 'mysql://x' , NUXT_APP_SECRET: SECRET }, { DATABASE_URL: DB }, { DATABASE_URL: DB, NUXT_APP_SECRET: 'short' }]) {
      expect(() => m.cmsEnvironmentSite(env, {}, null)).toThrow(/DATABASE_URL.*for one site, or NUXT_CMS_TENANCY_FILE \/ NUXT_CMS_TENANCY_DATABASE_URL for a directory/)
    }
  })
})

describe('its hosts', () => {
  const env = { DATABASE_URL: DB, NUXT_APP_SECRET: SECRET, NUXT_CMS_PUBLIC_URL: 'https://example.test' }

  it('answers under every host name, an IP, localhost and no host at all', async () => {
    const m = await load(env)
    m.cmsKnowSiteModels(['default'])
    await m.cmsDirectoryReady()
    expect(m.cmsDirectoryLoaded()).toBe(true)
    expect(m.cmsAllSites().map((s) => s.id)).toEqual(['default'])
    const site = m.cmsAllSites()[0]!
    for (const host of ['example.test', 'other.example', '127.0.0.1:3000', '[::1]', 'localhost', '', undefined]) {
      expect(m.cmsSiteForHost(host)).toEqual({ site, main: true, served: true })
      expect(m.cmsSiteOwnsHost(site, host)).toBe(true)
    }
    expect(m.cmsSiteMayUseRequestOrigin()).toBe(true)
    expect(m.cmsSiteById('default')).toBe(site)
  })

  it('fails the start of a process that has no database address', async () => {
    const m = await load({ NUXT_APP_SECRET: SECRET })
    expect(() => m.cmsDirectoryReady()).toThrow(/NUXT_CMS_TENANCY_FILE/)
  })

  it('is not the directory of a process with a file: its hosts are its own', async () => {
    const file = join(dir, 'sites.json')
    writeFileSync(file, JSON.stringify({ sites: [{ id: 'a', hosts: ['a.example'], publicUrl: 'https://a.example', databaseUrl: DB, secret: SECRET }] }))
    const m = await load({ ...env, NUXT_CMS_TENANCY_FILE: file })
    await m.cmsDirectoryReady()
    const site = m.cmsAllSites()[0]!
    expect(m.cmsSiteForHost('a.example')?.site.id).toBe('a')
    expect(m.cmsSiteForHost('other.example')).toBeNull()
    expect(m.cmsSiteForHost('')).toBeNull()
    expect(m.cmsSiteOwnsHost(site, 'other.example')).toBe(false)
    expect(m.cmsSiteAnswersAnyHost()).toBe(false)
    expect(m.cmsSiteMayUseRequestOrigin()).toBe(false)
  })

  it('leaves single mode alone', async () => {
    const m = await load(env, {}, 'single')
    expect(m.cmsSiteAnswersAnyHost()).toBe(false)
    expect(m.cmsSiteMayUseRequestOrigin()).toBe(true)
  })
})
