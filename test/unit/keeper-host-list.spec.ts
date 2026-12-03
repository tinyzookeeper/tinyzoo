import { describe, expect, it } from 'vitest'
import { HOST_ID_RE, hostListText, packageKind, parseHostList } from '../../keeper/shared/hostList'

// The host list of an enclosure (keeper/shared/hostList.ts).

const good = () => ({
  format: 'tinyzoo-host',
  version: 1,
  id: 'clients',
  tinyzoo: '1.18.0',
  designs: [
    { id: 'alpha', package: '@acme/alpha-web', version: '1.4.0' },
    { id: 'beta', package: 'file:../packs/beta-web-2.1.0.tgz' },
  ],
  registries: { '@acme': 'https://gitlab.example.com/api/v4/packages/npm/' },
})

const errorsOf = (input: unknown) => {
  const r = parseHostList(input)
  return r.ok ? [] : r.errors
}
const warningsOf = (input: unknown) => parseHostList(input).warnings

describe('parseHostList', () => {
  it('accepts the plan\'s example, as an object and as text', () => {
    const r = parseHostList(good())
    expect(r.ok).toBe(true)
    expect(r.warnings).toEqual([])
    expect(parseHostList(JSON.stringify(good())).ok).toBe(true)
  })

  it('keeps the input as given, unknown keys too', () => {
    const input = { ...good(), note: 'x' }
    const r = parseHostList(input)
    expect(r.ok && r.list).toEqual(input)
    expect(r.warnings).toEqual([{ path: 'note', message: 'Keeper does not know `note`; it is kept and ignored.' }])
  })

  it('refuses text that is not JSON, too large, or not an object', () => {
    expect(errorsOf('{nope')).toEqual([{ path: '', message: 'The host list is not valid JSON.' }])
    expect(errorsOf('x'.repeat(64 * 1024 + 1))[0]).toMatchObject({ path: '' })
    expect(errorsOf('[]')[0]).toMatchObject({ path: '' })
    expect(errorsOf(null)[0]).toMatchObject({ path: '' })
  })

  it('checks the format and the version', () => {
    expect(errorsOf({ ...good(), format: 'other' })).toEqual([expect.objectContaining({ path: 'format' })])
    expect(errorsOf({ ...good(), version: 2 })).toEqual([
      { path: 'version', message: 'This Keeper reads version 1 host lists; this one is version 2.' },
    ])
    expect(errorsOf({ ...good(), version: '1' })).toEqual([expect.objectContaining({ path: 'version' })])
  })

  it('checks ids', () => {
    for (const id of ['Clients', '1a', 'a-', '', 'a_b', 'a'.repeat(41)]) {
      expect(errorsOf({ ...good(), id }), id).toEqual([expect.objectContaining({ path: 'id' })])
    }
    expect(HOST_ID_RE.test('a'.repeat(40))).toBe(true)
    expect(errorsOf({ ...good(), designs: [{ id: 'Bad', package: 'x-web', version: '1.0.0' }] })).toEqual([
      expect.objectContaining({ path: 'designs[0].id' }),
    ])
  })

  it('wants an exact tinyzoo version', () => {
    expect(errorsOf({ ...good(), tinyzoo: '^1.18.0' })).toEqual([expect.objectContaining({ path: 'tinyzoo' })])
    expect(errorsOf({ ...good(), tinyzoo: undefined })).toEqual([expect.objectContaining({ path: 'tinyzoo' })])
    expect(parseHostList({ ...good(), tinyzoo: '1.18.0-beta.2' }).ok).toBe(true)
  })

  it('wants 1 to 200 designs', () => {
    expect(errorsOf({ ...good(), designs: [] })).toEqual([expect.objectContaining({ path: 'designs' })])
    expect(errorsOf({ ...good(), designs: 'x' })).toEqual([expect.objectContaining({ path: 'designs' })])
    const many = Array.from({ length: 201 }, (_, i) => ({ id: `d${i}`, package: `p${i}`, version: '1.0.0' }))
    expect(errorsOf({ ...good(), designs: many })).toEqual([expect.objectContaining({ path: 'designs' })])
    expect(errorsOf({ ...good(), designs: [1] })).toEqual([expect.objectContaining({ path: 'designs[0]' })])
  })

  it('refuses a duplicate design id and a duplicate package, on the second', () => {
    const designs = [
      { id: 'alpha', package: 'alpha-web', version: '1.0.0' },
      { id: 'alpha', package: 'alpha-web', version: '1.0.0' },
    ]
    expect(errorsOf({ ...good(), designs, registries: undefined })).toEqual([
      expect.objectContaining({ path: 'designs[1].id' }),
      expect.objectContaining({ path: 'designs[1].package' }),
    ])
  })

  it('wants a version for a registry package, exact or a range', () => {
    const one = (design: object) => ({ ...good(), designs: [design], registries: undefined })
    expect(errorsOf(one({ id: 'alpha', package: 'alpha-web' }))).toEqual([expect.objectContaining({ path: 'designs[0].version' })])
    expect(errorsOf(one({ id: 'alpha', package: 'alpha-web', version: 'latest' }))).toEqual([
      expect.objectContaining({ path: 'designs[0].version' }),
    ])
    expect(parseHostList(one({ id: 'alpha', package: 'alpha-web', version: '1.0.0' })).warnings).toEqual([])
  })

  it('warns about a range', () => {
    for (const version of ['^1.4.0', '~1.4.0']) {
      const r = parseHostList({ ...good(), designs: [{ id: 'alpha', package: '@acme/alpha-web', version }] })
      expect(r.ok).toBe(true)
      expect(r.warnings).toEqual([
        {
          path: 'designs[0].version',
          message: 'A range moves by itself: pin an exact version so two builds of the same list carry the same code.',
        },
      ])
    }
  })

  it('accepts file: and https tarballs without a version, and refuses bad ones', () => {
    const one = (pkg: string, extra: object = {}) => ({ ...good(), designs: [{ id: 'alpha', package: pkg, ...extra }], registries: undefined })
    expect(parseHostList(one('file:./alpha.tar.gz')).ok).toBe(true)
    expect(parseHostList(one('https://example.com/alpha-1.0.0.tgz')).ok).toBe(true)
    expect(parseHostList(one('http://localhost:4873/alpha.tgz', { version: '1.0.0' })).ok).toBe(true)
    expect(errorsOf(one('file:./alpha'))).toEqual([expect.objectContaining({ path: 'designs[0].package' })])
    expect(errorsOf(one('http://example.com/alpha.tgz'))).toEqual([expect.objectContaining({ path: 'designs[0].package' })])
    expect(errorsOf(one('https://user:pw@example.com/alpha.tgz'))).toEqual([expect.objectContaining({ path: 'designs[0].package' })])
    expect(errorsOf(one('https://example.com/alpha.zip'))).toEqual([expect.objectContaining({ path: 'designs[0].package' })])
    expect(errorsOf(one('Alpha Web', { version: '1.0.0' }))).toEqual([expect.objectContaining({ path: 'designs[0].package' })])
  })

  it('keeps tokens out of registries', () => {
    const regs = (registries: object) => ({ ...good(), registries })
    for (const url of ['https://user:pw@gitlab.example.com/npm/', 'https://gitlab.example.com/npm/?token=abc']) {
      expect(errorsOf(regs({ '@acme': url }))).toEqual([
        { path: 'registries.@acme', message: 'Registry tokens never go in the list: they come from the environment of whoever builds.' },
      ])
    }
    expect(errorsOf(regs({ acme: 'https://gitlab.example.com/' }))).toEqual([expect.objectContaining({ path: 'registries.acme' })])
    expect(errorsOf(regs({ '@acme': 'ftp://gitlab.example.com/' }))).toEqual([expect.objectContaining({ path: 'registries.@acme' })])
    expect(errorsOf({ ...good(), registries: [] })).toEqual([expect.objectContaining({ path: 'registries' })])
  })

  it('warns about a registry address without a slash and about a scope no design uses', () => {
    expect(warningsOf({ ...good(), registries: { '@acme': 'https://gitlab.example.com/npm' } })).toEqual([
      expect.objectContaining({ path: 'registries.@acme' }),
    ])
    const r = parseHostList({ ...good(), registries: { '@acme': 'https://gitlab.example.com/npm/', '@other': 'https://example.com/' } })
    expect(r.ok).toBe(true)
    expect(r.warnings).toEqual([expect.objectContaining({ path: 'registries.@other', message: expect.stringContaining('@other') })])
  })

  it('refuses token-like keys anywhere', () => {
    const msg = 'Registry tokens never go in the list: they come from the environment of whoever builds.'
    expect(errorsOf({ ...good(), npmToken: 'x' })).toEqual([{ path: 'npmToken', message: msg }])
    const designs = [{ id: 'alpha', package: '@acme/alpha-web', version: '1.4.0', Password: 'x' }]
    expect(errorsOf({ ...good(), designs })).toEqual([{ path: 'designs[0].Password', message: msg }])
    expect(errorsOf({ ...good(), registries: { '@acme': 'https://gitlab.example.com/', secret: 'x' } })).toEqual([
      { path: 'registries.secret', message: msg },
    ])
    expect(errorsOf({ ...good(), authKey: 'x' })).toEqual([expect.objectContaining({ path: 'authKey' })])
  })

  it('warns about unknown keys in a design', () => {
    const r = parseHostList({ ...good(), designs: [{ id: 'alpha', package: '@acme/alpha-web', version: '1.4.0', color: 'red' }] })
    expect(r.ok).toBe(true)
    expect(r.warnings).toEqual([{ path: 'designs[0].color', message: 'Keeper does not know `color`; it is kept and ignored.' }])
  })

  it('collects several errors at once, with their paths', () => {
    const errors = errorsOf({
      format: 'x',
      version: 3,
      id: 'Bad',
      tinyzoo: '^1',
      designs: [{ id: 'alpha', package: 'alpha-web' }, { id: 'alpha', package: 'beta-web', version: '1.0.0' }],
    })
    expect(errors.map((e) => e.path)).toEqual(['format', 'version', 'id', 'tinyzoo', 'designs[0].version', 'designs[1].id'])
  })
})

describe('packageKind and hostListText', () => {
  it('tells where a package comes from', () => {
    expect(packageKind('@acme/alpha-web')).toBe('registry')
    expect(packageKind('alpha-web')).toBe('registry')
    expect(packageKind('file:./a.tgz')).toBe('file')
    expect(packageKind('https://example.com/a.tgz')).toBe('url')
  })

  it('writes the list as two-space JSON with a final newline', () => {
    const text = hostListText(good() as never)
    expect(text.endsWith('}\n')).toBe(true)
    expect(text).toContain('\n  "id": "clients"')
    expect(JSON.parse(text)).toEqual(good())
  })
})
