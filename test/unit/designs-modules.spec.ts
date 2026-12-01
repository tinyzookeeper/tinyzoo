import { describe, expect, it } from 'vitest'
import { designsOnlyNitroPluginCode, designsOnlyPluginCode, packageOfFile, scopedPackages } from '../../packages/cms/designs/modules'

describe('scopedPackages', () => {
  it('names the designs that bring the SEO module\'s page output, when not every design does', () => {
    const out = scopedPackages([
      { id: 'a', modules: ['@nuxt/ui', '@nuxtjs/seo'] },
      { id: 'b', modules: ['nuxt-schema-org'] },
      { id: 't', modules: ['@nuxt/ui', 'nuxt-auth-utils'] },
    ])
    expect(out.get('nuxt-schema-org')).toEqual(['a', 'b'])
    expect(out.get('nuxt-seo-utils')).toEqual(['a'])
  })

  it('scopes nothing when every design brings it, and takes a design without a list to have every module', () => {
    expect(scopedPackages([{ id: 'a', modules: ['@nuxtjs/seo'] }, { id: 'b', modules: ['@nuxtjs/seo'] }]).size).toBe(0)
    expect(scopedPackages([{ id: 'a', modules: ['@nuxtjs/seo'] }, { id: 'b' }]).size).toBe(0)
    expect(scopedPackages([{ id: 'a', modules: [] }, { id: 'b' }]).get('nuxt-schema-org')).toEqual(['b'])
  })
})

describe('packageOfFile', () => {
  it('is the innermost package a file is in', () => {
    expect(packageOfFile('/app/node_modules/.pnpm/nuxt-seo-utils@9.0.2_x/node_modules/nuxt-seo-utils/dist/runtime/app/plugins/titles.js')).toBe('nuxt-seo-utils')
    expect(packageOfFile('/app/node_modules/@nuxtjs/seo/dist/x.js')).toBe('@nuxtjs/seo')
    expect(packageOfFile('/app/designs/a/app/plugins/x.ts')).toBeUndefined()
  })
})

describe('designsOnlyPluginCode', () => {
  it('sends the default export through the designs\' guard', () => {
    const code = designsOnlyPluginCode('import { defineNuxtPlugin } from "nuxt/app";\nexport default defineNuxtPlugin({ name: "x", setup() {} });\n', 'nuxt-schema-org', '/rt', '/p.js')
    expect(code).toContain('const __tzDesignPlugin = defineNuxtPlugin({ name: "x"')
    expect(code).toContain('import { designsOnly as __tzDesignsOnly } from "/rt/app/modules"')
    // The package's name, never a design's: the code goes to the browser.
    expect(code).toContain('export default __tzDesignsOnly(__tzDesignPlugin, "nuxt-schema-org")')
    expect(code.match(/export default/g)).toHaveLength(1)
  })

  it('refuses a plugin without one default export, so it never runs everywhere unnoticed', () => {
    expect(() => designsOnlyPluginCode('export const x = 1', 'p', '/rt', '/p.js')).toThrow(/does not have one `export default`/)
    expect(() => designsOnlyPluginCode('export default 1;\nexport default 2', 'p', '/rt', '/p.js')).toThrow()
  })

  it('wraps a Nitro plugin for the designs\' sites', () => {
    const code = designsOnlyNitroPluginCode('/m/plugin.js', ['a', 'b'], '/rt')
    expect(code).toContain('designsNitroApp(nitroApp, ["a","b"])')
    expect(code).toContain('import plugin from "/m/plugin.js"')
  })
})
