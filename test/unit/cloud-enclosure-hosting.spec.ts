import { describe, expect, it } from 'vitest'
import { cmsDecryptDirectorySecret } from '../../packages/cms/server/utils/cmsSite'
import { decryptSiteRow, encryptSiteRow, isDirectorySecret } from '../../cloud/shared/directorySecret'
import {
  enclosureDatabaseName, enclosureId, enclosurePattern, enclosureS3, enclosureS3Prefix, enclosureServes, enclosureSiteRow, enclosureSiteUrl,
  enclosureStorageKind, enclosureTemplateIds, type EnclosureStorage,
} from '../../cloud/shared/enclosureHosting'
import { keyOfEnclosure, enclosureDirectoryKey } from '../../cloud/shared/enclosures'
import { sharedReaderRole } from '../../cloud/shared/sharedHosting'
import { TEMPLATES, templateById } from '../../cloud/shared/templates'

// The enclosure hosting driver's pure parts: the settings, the names, and a pilot site's row in
// the directory of a shared app that runs elsewhere.
const ID = '7f3a2c1e-0b4d-4e6f-8a9b-0c1d2e3f4a5b'
const KEY = 'directory-key-of-the-cloud-0123456789abcdef'
const ENV = {
  NUXT_APP_SECRET: 'an-app-secret-of-at-least-32-characters',
  NUXT_CMS_AUTH_SETUP_TOKEN: 'setup-code',
  NUXT_CMS_STATUS_TOKEN: 'status-token',
  NUXT_CMS_AUTH_ACCOUNT_ISSUER: 'https://tinyzoo.example',
  NUXT_CMS_AUTH_ACCOUNT_CLIENT_ID: '99999999-8888-4777-8666-555555555555',
  NUXT_CMS_AUTH_ACCOUNT_CLIENT_SECRET: 'a-client-secret',
  NUXT_CMS_MAIL_TRANSPORT: 'log',
}
const S3 = { endpoint: 'https://s3.example/', bucket: 'pilot', region: 'eu-1', accessKeyId: 'AKIDEXAMPLE', secretAccessKey: 'a-secret-access-key', forcePathStyle: 'true' }
const s3Storage = (): EnclosureStorage => ({ kind: 's3', settings: enclosureS3(S3)!, prefix: enclosureS3Prefix(ID) })
const input = (storage: EnclosureStorage = s3Storage()) => ({
  siteId: ID, slug: 'pekarna', publicUrl: 'https://pekarna.tinyzoo.site', databaseUrl: `postgres://tzh_x:a%2Fpass@db.internal:5432/tzh_x`, env: ENV, storage,
  limits: { maxSizeMb: 5, maxBytes: 1_000_000 }, model: 'bakery', notifyTo: 'owner@example.test',
})

describe('the enclosure\'s settings', () => {
  it('take the app\'s id from the setting, templates by default, and refuse an id that is not safe', () => {
    expect(enclosureId('')).toBe('templates')
    expect(enclosureId(' pilot-app ')).toBe('pilot-app')
    expect(() => enclosureId('../x')).toThrow()
  })

  it('read the address pattern strictly: unset or unusable is null, never the local default', () => {
    expect(enclosurePattern('https://{slug}.tinyzoo.site/')).toBe('https://{slug}.tinyzoo.site')
    expect(enclosurePattern('http://{slug}.localhost:4590')).toBe('http://{slug}.localhost:4590')
    expect(enclosurePattern('')).toBeNull()
    expect(enclosurePattern('https://tinyzoo.site')).toBeNull()
    expect(enclosurePattern('ftp://{slug}.tinyzoo.site')).toBeNull()
    expect(enclosureSiteUrl('https://{slug}.tinyzoo.site', 'pekarna')).toBe('https://pekarna.tinyzoo.site')
    expect(enclosureSiteUrl('http://{slug}.localhost:4590', 'pekarna')).toBe('http://pekarna.localhost:4590')
  })

  it('take a bucket whole or not at all, and choose the storage from it', () => {
    expect(enclosureS3({})).toBeNull()
    expect(() => enclosureS3({ endpoint: 'https://s3.example' })).toThrow(/needs all of/)
    const s3 = enclosureS3(S3)!
    expect(s3.endpoint).toBe('https://s3.example')
    expect(s3.forcePathStyle).toBe(true)
    expect(enclosureStorageKind('', s3)).toBe('s3')
    expect(enclosureStorageKind('', null)).toBe('local')
    expect(enclosureStorageKind('local', s3)).toBe('local')
    expect(() => enclosureStorageKind('s3', null)).toThrow()
    expect(() => enclosureStorageKind('ftp', null)).toThrow()
  })

  it('name a site\'s database from its id and the reader\'s role from the enclosure', () => {
    expect(enclosureDatabaseName(ID, 'tzh')).toBe('tzh_7f3a2c1e_0b4d_4e6f_8a9b_0c1d2e3f4a5b')
    expect(sharedReaderRole('templates', 'tzh')).toBe('tzh_reader_templates')
    expect(enclosureS3Prefix(ID)).toBe(`${ID}/`)
  })
})

describe('which templates an enclosure serves', () => {
  it('are the ready templates of the app with the enclosure\'s id, and none of the Basic website\'s', () => {
    const served = enclosureTemplateIds('templates')
    expect(served.length).toBeGreaterThan(5)
    expect(served).not.toContain('basic')
    expect(served.every((id) => templateById(id)!.ready)).toBe(true)
    expect(enclosureServes(templateById('basic'), 'templates')).toBe(false)
    expect(enclosureServes(templateById('basic'), 'basic')).toBe(true)
    expect(enclosureServes(null, 'templates')).toBe(false)
    expect(enclosureTemplateIds('nothing')).toEqual([])
    // A planned template is never served.
    const planned = TEMPLATES.find((t) => !t.ready)
    if (planned) expect(enclosureServes(planned, 'templates')).toBe(false)
  })
})

describe('a pilot site\'s row', () => {
  it('for a bucket: its host and address from the pattern, its own prefix and keys, the owner\'s mail for forms', () => {
    const row = enclosureSiteRow(input())
    expect(row.hosts).toEqual(['pekarna.tinyzoo.site'])
    expect(row.alsoHosts).toBeUndefined()
    expect(row.publicUrl).toBe('https://pekarna.tinyzoo.site')
    expect(row.model).toBe('bakery')
    expect(row.config.auth).toEqual({ setupToken: 'setup-code', account: { issuer: 'https://tinyzoo.example', clientId: '99999999-8888-4777-8666-555555555555', clientSecret: 'a-client-secret' } })
    expect(row.config.status).toEqual({ token: 'status-token' })
    expect(row.config.storage).toEqual({
      driver: 's3',
      s3: { endpoint: 'https://s3.example', region: 'eu-1', bucket: 'pilot', accessKeyId: 'AKIDEXAMPLE', secretAccessKey: 'a-secret-access-key', prefix: `${ID}/`, delivery: 'proxy' },
      maxSizeMb: 5, maxBytes: 1_000_000,
    })
    expect(row.config.forms).toEqual({ notifyTo: 'owner@example.test' })
    expect(row.state).toBeUndefined()
  })

  it('for local files: a folder of the site, and no form mail without an owner', () => {
    const row = enclosureSiteRow({ ...input({ kind: 'local', dir: `/data/${ID}/uploads` }), notifyTo: null, publicUrl: 'http://pekarna.localhost:4590' })
    expect(row.hosts).toEqual(['pekarna.localhost'])
    expect(row.publicUrl).toBe('http://pekarna.localhost:4590')
    expect(row.config.storage).toEqual({ driver: 'local', local: { dir: `/data/${ID}/uploads` }, maxSizeMb: 5, maxBytes: 1_000_000 })
    expect(row.config.forms).toBeUndefined()
  })

  it('carries a state, a moved site\'s address and the limits of its own content types', () => {
    expect(enclosureSiteRow({ ...input(), state: 'paused' }).state).toBe('paused')
    const moved = enclosureSiteRow({ ...input(), state: 'moved', movedTo: 'https://new.example/' })
    expect(moved.state).toBe('moved')
    expect(moved.movedTo).toBe('https://new.example')
    expect(() => enclosureSiteRow({ ...input(), state: 'moved' })).toThrow()
    expect(enclosureSiteRow({ ...input(), customTypes: { types: 3, fields: 20 } }).config.customTypes).toEqual({ types: 3, fields: 20 })
    expect(enclosureSiteRow(input()).config.customTypes).toBeUndefined()
  })

  it('has every secret encrypted, the bucket\'s keys included, and the shared app\'s own reader opens it', () => {
    const plain = enclosureSiteRow(input())
    const key = keyOfEnclosure(KEY, 'templates')
    const sealed = encryptSiteRow(plain, key)
    const s3 = (sealed.config.storage as any).s3
    for (const secret of [sealed.databaseUrl, sealed.secret, sealed.config.auth.setupToken, sealed.config.auth.account!.clientSecret, sealed.config.status.token, s3.accessKeyId, s3.secretAccessKey]) {
      expect(isDirectorySecret(secret)).toBe(true)
    }
    // What is no secret stays readable: the place in the bucket, the host names.
    expect(s3.prefix).toBe(`${ID}/`)
    expect(s3.bucket).toBe('pilot')
    expect(sealed.hosts).toEqual(plain.hosts)
    expect(JSON.stringify(sealed)).not.toContain('a-secret-access-key')
    expect(JSON.stringify(sealed)).not.toContain('AKIDEXAMPLE')
    expect(decryptSiteRow(sealed, key)).toEqual(plain)
    expect(() => decryptSiteRow(sealed, keyOfEnclosure(KEY, 'other'))).toThrow()
    // tinyzoo decrypts any text inside the config with the same key.
    expect(cmsDecryptDirectorySecret(s3.secretAccessKey, key)).toBe('a-secret-access-key')
  })

  it('leaves a local row as the text it was: nothing extra is sealed', () => {
    const plain = enclosureSiteRow(input({ kind: 'local', dir: '/d/uploads' }))
    const sealed = encryptSiteRow(plain, keyOfEnclosure(KEY, 'templates'))
    expect(Object.keys(sealed.config.storage)).toEqual(Object.keys(plain.config.storage))
    expect((sealed.config.storage as any).local.dir).toBe('/d/uploads')
  })
})

describe('the enclosure\'s key', () => {
  it('is the move-in enclosures\' key for any id they accept, and also works for the one app', () => {
    expect(keyOfEnclosure(KEY, 'pilot-app')).toBe(enclosureDirectoryKey(KEY, 'pilot-app'))
    expect(keyOfEnclosure(KEY, 'templates')).toMatch(/^tze1-/)
    expect(() => enclosureDirectoryKey(KEY, 'templates')).toThrow()
    expect(() => keyOfEnclosure('short', 'templates')).toThrow()
  })
})
