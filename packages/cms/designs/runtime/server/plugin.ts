// The server's half of tinyzoo's designs module (experimental): each request knows its design,
// and reads its site's settings and its design's app.config; the site config of nuxt-site-config
// gets the design's `site` values (its name, description, language), below the site's address.
import { cmsSetModelAppConfig, defineNitroPlugin, useAppConfig, useRuntimeConfig, currentCmsSite } from '#imports'
import type { H3Event } from 'h3'
import type { NitroApp } from 'nitropack/types'
import { designs } from '#tz-enclosure/server'
import { designOver, replaceInPlace } from '../merge'
import { siteRuntimeConfig } from './config'
import { enclosureDesignOf } from './state'

export default defineNitroPlugin((nitroApp: NitroApp) => {
  // tinyzoo's own server code (the admin's name and logo in e-mails) reads the site's design's app.config.
  for (const [id, d] of Object.entries(designs)) cmsSetModelAppConfig(id, d.appConfig)
  nitroApp.hooks.hook('request', (event: H3Event) => {
    const id = enclosureDesignOf(event)
    const site = currentCmsSite()
    if (!id || !site) return
    const config = useRuntimeConfig(event) as Record<string, any>
    const mine = siteRuntimeConfig(config, site as any)
    config.public = mine.public
    const app = useAppConfig(event) as Record<string, any>
    replaceInPlace(app, designOver(designs[id]!.appConfig, app))
  })
  nitroApp.hooks.hook('site-config:init' as any, ({ event, siteConfig }: { event: any; siteConfig: { push: (c: Record<string, unknown>) => void } }) => {
    const id = enclosureDesignOf(event)
    const own = id ? designs[id]!.site : null
    // Below tinyzoo's own entry (the site's address, -3.5) and the environment's.
    if (own && Object.keys(own).length) siteConfig.push({ _context: `tinyzoo:design:${id}`, _priority: -4, ...own })
  })
})
