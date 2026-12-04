import { describe, expect, it } from 'vitest'
import { COPY_SKIP, DESIGNS_SCRIPT, DOCKERIGNORE, renderDockerfile, templateCopies, tokenVariable } from '../../packages/cms/cli/host'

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

  it('makes designs/ again from the install, before the rest of the context is copied', () => {
    expect(build).toContain(`COPY ${DESIGNS_SCRIPT} ./`)
    expect(build).toContain(`RUN node ${DESIGNS_SCRIPT}`)
    expect(build.indexOf('pnpm install')).toBeLessThan(build.indexOf(`RUN node ${DESIGNS_SCRIPT}`))
    expect(build.indexOf(`RUN node ${DESIGNS_SCRIPT}`)).toBeLessThan(build.indexOf('COPY . .'))
    expect(build.indexOf('COPY . .')).toBeLessThan(build.indexOf('nuxt build'))
  })

  it('uses npm ci with an npm lockfile', () => {
    const npm = renderDockerfile('npm', undefined)
    expect(npm).toContain('COPY package.json package-lock.json .npmrc ./')
    expect(npm).toContain('RUN npm ci')
    expect(npm).not.toContain('corepack')
  })
})

describe('what stays out of the build context', () => {
  it('the .dockerignore matches secrets and folders at any depth (a template folder\'s .env too)', () => {
    const lines = DOCKERIGNORE.split('\n')
    for (const name of ['.env*', '.git', '.data', 'node_modules']) expect(lines, name).toContain(`**/${name}`)
  })

  it('leaves the root designs/ out (made again in the image) but not a folder of that name deeper down', () => {
    const lines = DOCKERIGNORE.split('\n')
    expect(lines).toContain('designs')
    expect(lines).not.toContain('**/designs')
  })

  it('the template copy leaves out .env files and .git folders', () => {
    for (const path of ['.env', '.env.local', 'sub/.env.production', '.git/config', 'a/.git']) expect(COPY_SKIP.test(path), path).toBe(true)
    expect(COPY_SKIP.test('app/environment.ts')).toBe(false)
    expect(COPY_SKIP.test('looks.ts')).toBe(false)
  })
})

describe('what a host build copies of a template', () => {
  it('leaves out the seed folder (demo content the account app uploads, never read by the app)', () => {
    for (const path of ['seed', 'seed/index.ts', 'seed/media/hero.jpg', 'seed\\media\\hero.jpg']) expect(templateCopies(path), path).toBe(false)
    for (const path of ['app/seeded.ts', 'looks.ts', 'public/seed/a.jpg', 'seeds.ts']) expect(templateCopies(path), path).toBe(true)
  })

  it('keeps the other skips: its tsconfig and the folders COPY_SKIP names', () => {
    for (const path of ['tsconfig.json', 'node_modules/a', '.nuxt/b', '.env']) expect(templateCopies(path), path).toBe(false)
    expect(templateCopies('app/tsconfig.json')).toBe(true)
  })
})
