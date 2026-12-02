import { describe, expect, it } from 'vitest'
import { renderDockerfile, tokenVariable } from '../../packages/cms/cli/host'

describe('renderDockerfile', () => {
  const pnpm = renderDockerfile('pnpm', { '@acme': 'https://gitlab.example.com/api/v4/packages/npm/' })
  const [build = '', run = ''] = pnpm.split('\nFROM node:24-slim\n')

  it('builds from the folder alone: the tarballs of the list are in packs/', () => {
    expect(build).toContain('COPY package.json pnpm-lock.yaml .npmrc ./')
    expect(build).toContain('COPY packs ./packs')
    expect(build.indexOf('COPY packs ./packs')).toBeLessThan(build.indexOf('pnpm install --frozen-lockfile'))
    expect(build.indexOf('pnpm install')).toBeLessThan(build.indexOf('COPY . .'))
  })

  it('keeps registry tokens in the build stage', () => {
    expect(build).toContain(`ARG ${tokenVariable('@acme')}`)
    expect(build.indexOf('ARG ')).toBeLessThan(build.indexOf('pnpm install'))
    expect(run).not.toContain('ARG ')
  })

  it('runs as Pushbase does: multi-tenant, an unprivileged user, the health check asked by IP', () => {
    expect(run).toContain('NUXT_CMS_TENANCY_MODE=multi')
    expect(run).toContain('NUXT_SESSION_NAME=__Host-tinyzoo')
    expect(run).toContain('USER 65532:65532')
    expect(run).toContain('/api/health/ready')
    expect(run).toContain('COPY --from=build /app/host-build.json ./host-build.json')
    expect(run).toContain('CMD ["node", ".output/server/index.mjs"]')
  })

  it('uses npm ci with an npm lockfile', () => {
    const npm = renderDockerfile('npm', undefined)
    expect(npm).toContain('COPY package.json package-lock.json .npmrc ./')
    expect(npm).toContain('RUN npm ci')
    expect(npm).not.toContain('corepack')
  })
})
