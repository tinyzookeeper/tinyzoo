<script setup lang="ts">
import type { MeWorkspace, OverviewResponse, SiteSummary } from '#keeper/types/keeper'
import { appLabel, appMemory, appSitesLine, groupByApp, namesLine } from '#keeper/sharedApp'

// Every workspace: each site of every workspace I work in, grouped by workspace, trouble first.
// Workspaces with nothing to say fold into one line. The landing page for anyone in several
// workspaces (guests never see it: a workspace where they are a guest is left out).
useHead({ title: 'Every workspace · Keeper' })
const toast = useToast()
const { me: user } = useKeeperUser()
const me = useMe()
const now = useNow()
const { data, status, refresh, error } = await useFetch<OverviewResponse>('/api/sites', {
  key: 'overview-everywhere',
  default: () => ({ sites: [], latest: null }),
})
watch(error, (e) => { if (e) toast.add({ title: 'Could not load the sites', description: errorMessage(e), color: 'error' }) })

// Fresh numbers while the page is open (the checks run every minute).
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => { timer = setInterval(() => { refresh(); refreshMe() }, 60_000) })
onBeforeUnmount(() => clearInterval(timer))

const workspaces = computed(() => workingWorkspaces(me.value))
const sites = computed(() => data.value.sites.filter((s) => workspaces.value.some((w) => w.id === s.workspace.id)))
const CERT_WARN_DAYS = 21

/** What makes a site worth a look: down, its certificate, an unreadable status, a drop in visitors, errors, restarts or memory near the limit, an old tinyzoo. */
function troubles(s: SiteSummary): string[] {
  const out: string[] = []
  if (s.state === 'down') out.push(`down for ${duration(s.stateSince ?? s.lastCheckAt ?? '', null, now.value)}`)
  const days = daysLeft(s.certExpiresAt, now.value)
  if (days != null && days < CERT_WARN_DAYS) out.push(days < 0 ? 'certificate expired' : `certificate expires in ${days} days`)
  if (s.statusError) out.push('status unreadable')
  if (s.traffic?.drop) out.push('visitors dropped')
  if (s.errors24h > 0) out.push(`${s.errors24h} server error${s.errors24h === 1 ? '' : 's'}`)
  // A site in a shared app: its restarts and memory are the app's, said once above the list.
  if (!s.app) {
    if (s.restarts24h > 0) out.push(`restarted without a deploy${s.restarts24h > 1 ? ` (${s.restarts24h}×)` : ''}`)
    else if (s.memory?.percent != null && s.memory.percent >= 80) out.push(`memory at ${s.memory.percent} %`)
  }
  if (s.outdated) out.push(`runs tinyzoo ${s.version}`)
  return out
}

interface Group { ws: MeWorkspace; sites: SiteSummary[]; down: number; behind: number; needs: number }
const ORDER = { down: 0, unknown: 1, up: 2 } as const
const groups = computed<Group[]>(() => workspaces.value
  .map((ws) => {
    const own = sites.value.filter((s) => s.workspace.id === ws.id)
      .sort((a, b) => ORDER[a.state] - ORDER[b.state] || troubles(b).length - troubles(a).length || a.name.localeCompare(b.name))
    return {
      ws,
      sites: own,
      down: own.filter((s) => s.state === 'down').length,
      behind: own.filter((s) => s.outdated).length,
      needs: own.filter((s) => troubles(s).length).length,
    }
  })
  .sort((a, b) => b.down - a.down || b.needs - a.needs || a.ws.name.localeCompare(b.ws.name)))
const loud = computed(() => groups.value.filter((g) => g.needs))
const quiet = computed(() => groups.value.filter((g) => !g.needs))
// Quiet workspaces fold away while others need you; with nothing to say, all show.
const showQuiet = ref(false)
const quietOpen = computed(() => showQuiet.value || !loud.value.length)

// ── the greeting ──
const greeting = computed(() => {
  const h = new Date(now.value).getHours()
  const part = h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
  const first = (user.value?.name || '').split(' ')[0]
  return first ? `${part}, ${first}` : part
})
const down = computed(() => sites.value.filter((s) => s.state === 'down'))

// ── what needs someone: one list for every workspace. A shared app's outage, restart, memory and
// version are one row for the app, naming its sites; everything else is a row per site. ──
const cap = (t: string) => `${t[0]!.toUpperCase()}${t.slice(1)}`
type Tone = 'error' | 'warning' | 'neutral'
interface Need { key: string; app?: string; site: SiteSummary; title: string; detail: string; tone: Tone }
const needs = computed<Need[]>(() => {
  const out: Need[] = []
  const appSites = (list: SiteSummary[]) => `${appSitesLine(list.length, list[0]!.app?.sites ?? null)}: ${namesLine(list.map((x) => x.name))}`
  const since = (s: SiteSummary) => `For ${duration(s.stateSince ?? s.lastCheckAt ?? '', null, now.value)}`
  const site = (s: SiteSummary, kind: string, tone: Tone, title: string, detail: string) =>
    out.push({ key: `${s.id}-${kind}`, site: s, tone, title, detail: detail ? `${detail} · ${s.workspace.name}` : s.workspace.name })
  const app = (id: string, s: SiteSummary, kind: string, tone: Tone, title: string, detail: string) =>
    out.push({ key: `${id}-${kind}`, app: id, site: s, tone, title, detail })

  // Down: several sites of one app down together are the app; any other site down is its own.
  for (const g of groupByApp(sites.value.filter((s) => s.state === 'down'), (s) => s.app?.id)) {
    const s = g.items[0]!
    if (g.app) app(g.app, s, 'down', 'error', `${cap(appLabel(g.app))} is down`, `${since(s)} · ${appSites(g.items)}`)
    else site(s, 'down', 'error', `${s.name} is down`, since(s))
  }
  // A shared app's restarts and memory are the app's: one row.
  const restarted = new Set<string>()
  for (const g of groupByApp(sites.value.filter((s) => s.app && s.restarts24h > 0), (s) => s.app?.id, 1)) {
    const s = g.items[0]!
    restarted.add(g.app!)
    const n = Math.max(...g.items.map((x) => x.restarts24h))
    app(g.app!, s, 'restart', 'warning', `${cap(appLabel(g.app!))} restarted ${n === 1 ? 'once' : `${n} times`} without a deploy`, `In the last 24 hours${s.lastRestart?.hint ? `; before the last one, its ${s.lastRestart.hint}` : ''} · ${appSites(g.items)}`)
  }
  for (const g of groupByApp(sites.value.filter((s) => s.app && !restarted.has(s.app.id)), (s) => s.app?.id, 1)) {
    const m = appMemory(g.items.map((x) => x.memory))
    if (m?.percent == null || m.percent < 80) continue
    const s = g.items.find((x) => x.memory === m) ?? g.items[0]!
    app(g.app!, s, 'memory', 'neutral', `${cap(appLabel(g.app!))}: memory at ${m.percent} % of its limit`, `The host stops the app, with all its sites, when it goes over · ${appSites(g.items)}`)
  }
  // An older tinyzoo: the app's sites run the same one.
  for (const g of groupByApp(sites.value.filter((s) => s.app && s.outdated), (s) => s.app?.id, 1)) {
    const s = g.items[0]!
    app(g.app!, s, 'version', 'neutral', `${cap(appLabel(g.app!))} runs tinyzoo ${s.version}`, `${data.value.latest ? `Newest is ${data.value.latest} · ` : ''}${appSites(g.items)}`)
  }
  // Each site's own.
  for (const s of sites.value) {
    const days = daysLeft(s.certExpiresAt, now.value)
    if (days != null && days < CERT_WARN_DAYS) site(s, 'cert', 'warning', days < 0 ? `${s.name}: certificate expired` : `${s.name}: certificate expires in ${days} days`, hostOf(s.url))
    if (s.statusError) site(s, 'status', 'warning', `${s.name}: status unreadable`, s.statusError)
    if (s.traffic?.drop) {
      const d = s.traffic.drop
      const fell = d.baselinePerDay ? Math.round((1 - d.perDay / d.baselinePerDay) * 100) : 0
      site(s, 'traffic', 'warning', `${s.name}: visitors down by ${fell} %`, `${d.perDay} a day over the last 7 days, usually ${d.baselinePerDay}`)
    }
    if (s.errors24h > 0) site(s, 'errors', 'neutral', `${s.name}: ${s.errors24h} server error${s.errors24h === 1 ? '' : 's'}`, 'In the last 24 hours')
    if (s.app) continue
    if (s.restarts24h > 0) site(s, 'restart', 'warning', `${s.name} restarted ${s.restarts24h === 1 ? 'once' : `${s.restarts24h} times`} without a deploy`, s.lastRestart?.hint ? `In the last 24 hours; before the last one, its ${s.lastRestart.hint}` : 'In the last 24 hours')
    else if (s.memory?.percent != null && s.memory.percent >= 80) site(s, 'memory', 'neutral', `${s.name}: memory at ${s.memory.percent} % of its limit`, 'The host stops a site that goes over it')
    if (s.outdated) site(s, 'version', 'neutral', `${s.name} runs tinyzoo ${s.version}`, data.value.latest ? `Newest is ${data.value.latest}` : '')
  }
  const rank = { error: 0, warning: 1, neutral: 2 }
  return out.sort((a, b) => rank[a.tone] - rank[b.tone])
})
// Every site that is down runs in one shared app: the app is down, not each site.
const downApp = computed(() => {
  const app = down.value[0]?.app?.id
  return down.value.length > 1 && app && down.value.every((s) => s.app?.id === app) ? app : null
})
const summary = computed(() => {
  const n = sites.value.length
  const w = workspaces.value.length
  if (!n) return `None of your ${w} workspaces has a site yet.`
  const parts: string[] = []
  const inWs = `in ${w} workspaces`
  if (down.value.length === 1) parts.push(`${down.value[0]!.name} (${down.value[0]!.workspace.name}) is down.`)
  else if (down.value.length) parts.push(`${down.value.length} sites are down.`)
  else if (sites.value.every((s) => s.state === 'up')) parts.push(n === 1 ? `Your one site ${inWs} is up.` : `All ${n} sites ${inWs} are up.`)
  else parts.push(`${n} sites ${inWs}, ${sites.value.filter((s) => s.state === 'up').length} of them up.`)
  const behindWs = groups.value.filter((g) => g.behind)
  if (behindWs.length === 1) parts.push(`${behindWs[0]!.ws.name} runs an older tinyzoo.`)
  else if (behindWs.length) parts.push(`${behindWs.length} workspaces run an older tinyzoo.`)
  return parts.join(' ')
})
const downBanner = computed(() => {
  const d = down.value
  if (!d.length) return null
  const first = d[0]!
  if (downApp.value) {
    return {
      title: `${cap(appLabel(downApp.value))} is down`,
      text: `${namesLine(d.map((s) => s.name))} run in it and none of them answers, for ${duration(first.stateSince ?? first.lastCheckAt ?? '', null, now.value)}. Keeper checks them every minute.`,
      seed: first.id,
      to: siteLink(first),
    }
  }
  if (d.length === 1) {
    return {
      title: `${first.name} is down`,
      text: `For ${duration(first.stateSince ?? first.lastCheckAt ?? '', null, now.value)} · ${first.workspace.name}. Keeper checks it every minute and shows it here as soon as it answers again.`,
      seed: first.id,
      to: siteLink(first),
    }
  }
  const names = d.slice(0, 3).map((s) => s.name)
  const rest = d.length - names.length
  return { title: `${d.length} sites are down`, text: `${names.join(', ')}${rest ? ` and ${rest} more` : ''}. Keeper checks them every minute.`, seed: first.id, to: `/w/${first.workspace.slug}/t/all` }
})

const siteLink = (s: SiteSummary) => `/w/${s.workspace.slug}/t/${s.team.slug}/sites/${s.id}`
const teamsOf = (ws: MeWorkspace) => ws.teams.length
// A site's row only says up or down: what needs a look is in Needs you above.
function stateLine(s: SiteSummary): string {
  if (s.state === 'down') return `Down for ${duration(s.stateSince ?? s.lastCheckAt ?? '', null, now.value)}`
  if (s.state === 'unknown') return 'Not checked yet'
  return s.stateSince ? `Up for ${duration(s.stateSince, null, now.value)}` : 'Up'
}
const initial = (name: string) => name.trim().charAt(0).toUpperCase()
</script>

<template>
  <AppPage title="Every workspace" :heading="false">
    <KBanner v-if="downBanner" as="h1" :title="downBanner.title" :text="downBanner.text" :seed="downBanner.seed">
      <template #actions>
        <UButton :to="downBanner.to" label="Look" icon="i-lucide-arrow-right" trailing />
      </template>
    </KBanner>

    <section v-else class="k-moment relative flex items-center justify-between gap-6 overflow-hidden p-5 sm:px-8 sm:py-7">
      <div class="min-w-0 pr-16 sm:pr-0">
        <h1 class="k-display text-2xl leading-tight text-highlighted sm:text-[1.75rem]">{{ greeting }}</h1>
        <p class="k-moment__muted mt-1 text-sm text-pretty sm:text-[0.9375rem]">
          <USkeleton v-if="status === 'pending' && !sites.length" class="h-4 w-56" />
          <template v-else>{{ summary }}</template>
        </p>
        <div class="mt-4 flex flex-wrap gap-2">
          <UButton to="/home/versions" icon="i-lucide-git-branch" label="Versions" color="neutral" variant="outline" class="k-on-moment" />
        </div>
      </div>
      <KAnimal name="elephant" class="absolute top-5 right-4 h-10 w-auto shrink-0 sm:static sm:h-24" />
    </section>

    <div v-if="status === 'pending' && !sites.length" class="mt-8 flex flex-col gap-3">
      <USkeleton class="h-24 w-full" />
      <USkeleton class="h-24 w-full" />
    </div>

    <div v-else class="mt-8 flex flex-col gap-4">
      <!-- What needs someone, in every workspace: one list. -->
      <section v-if="needs.length" aria-labelledby="needs">
        <h2 id="needs" class="k-label mb-2 flex items-center gap-2">Needs you <span class="k-count">{{ needs.length }}</span></h2>
        <ul class="k-card divide-y divide-(--ui-border-muted)">
          <li v-for="n in needs" :key="n.key" class="relative flex items-center gap-3 px-4 py-3">
            <AppTile v-if="n.app" :state="n.tone === 'error' ? 'down' : 'up'" />
            <SiteAnimal v-else :id="n.site.id" :state="n.site.state" :logo="n.site.logo" size="sm" />
            <div class="min-w-0 flex-1">
              <NuxtLink :to="siteLink(n.site)" class="block truncate text-sm font-medium after:absolute after:inset-0" :class="n.tone === 'error' ? 'text-error' : 'text-highlighted'">{{ n.title }}</NuxtLink>
              <p class="truncate text-xs text-muted">{{ n.detail }}</p>
            </div>
            <UButton :to="siteLink(n.site)" label="Look" color="neutral" variant="outline" size="sm" class="relative shrink-0 max-sm:hidden" />
          </li>
        </ul>
      </section>

      <template v-for="g in [...loud, ...(quietOpen ? quiet : [])]" :key="g.ws.id">
        <section class="k-card overflow-hidden">
          <NuxtLink :to="`/w/${g.ws.slug}/t/all`" class="flex items-center gap-3 border-b border-(--ui-border-muted) bg-(--ui-bg-muted) px-4 py-2.5 hover:bg-elevated">
            <KLogo :logo="g.ws.logo" class="size-6 rounded-md">
              <span class="inline-flex size-6 shrink-0 items-center justify-center rounded-md bg-(--k-moment-strong) text-[11px] font-semibold text-highlighted">{{ initial(g.ws.name) }}</span>
            </KLogo>
            <span class="min-w-0 flex-1 truncate text-sm font-semibold text-highlighted">{{ g.ws.name }}</span>
            <UBadge v-if="g.down" :label="`${g.down} down`" color="error" variant="soft" size="sm" class="shrink-0" />
            <UBadge v-if="g.behind" :label="`${g.behind} behind`" color="warning" variant="soft" size="sm" class="shrink-0" />
            <span class="hidden shrink-0 text-xs text-muted sm:inline">
              <template v-if="teamsOf(g.ws) > 1">{{ teamsOf(g.ws) }} teams · </template>{{ g.sites.length === 1 ? '1 site' : `${g.sites.length} sites` }}
            </span>
          </NuxtLink>
          <ul v-if="g.sites.length" class="divide-y divide-(--ui-border-muted)">
            <li v-for="s in g.sites" :key="s.id" class="relative flex items-center gap-3 px-4 py-3 transition-colors hover:bg-elevated/40 sm:gap-4">
              <SiteAnimal :id="s.id" :state="s.state" :logo="s.logo" size="sm" />
              <div class="min-w-0 flex-1">
                <div class="flex min-w-0 items-center gap-2">
                  <NuxtLink :to="siteLink(s)" class="truncate text-sm font-medium text-highlighted after:absolute after:inset-0">{{ s.name }}</NuxtLink>
                  <UBadge v-if="s.environment === 'staging'" label="staging" color="neutral" variant="subtle" size="sm" class="shrink-0" />
                </div>
                <p class="truncate text-xs text-muted">
                  <span :class="s.state === 'down' ? 'font-medium text-error' : ''">{{ stateLine(s) }}</span>
                  <template v-if="teamsOf(g.ws) > 1"> · {{ s.team.name }}</template>
                  <template v-if="s.app && !s.app.id.startsWith('process:')"> · in <span class="font-mono">{{ s.app.id }}</span></template>
                  · <span class="font-mono">{{ hostOf(s.url) }}</span>
                </p>
              </div>
              <dl class="hidden shrink-0 items-center gap-6 text-right md:flex">
                <div class="w-16">
                  <dt class="text-[11px] text-dimmed">Uptime</dt>
                  <dd class="text-sm tabular text-toned">{{ formatUptime(s.uptime30d) }}</dd>
                </div>
                <div class="w-16">
                  <dt class="text-[11px] text-dimmed">Answers</dt>
                  <dd class="text-sm tabular text-toned">{{ s.responseMs != null ? `${s.responseMs} ms` : '—' }}</dd>
                </div>
                <div class="w-20">
                  <dt class="text-[11px] text-dimmed">Visitors, 7 d</dt>
                  <dd class="text-sm tabular text-toned">{{ s.traffic ? s.traffic.week.toLocaleString('en-GB') : '—' }}</dd>
                </div>
              </dl>
              <div class="relative z-10 shrink-0">
                <VersionBadge v-if="s.version" :version="s.version" :outdated="s.outdated" :latest="data.latest" />
              </div>
            </li>
          </ul>
          <p v-else class="px-4 py-3 text-sm text-muted">No sites yet.</p>
        </section>
      </template>

      <button
        v-if="loud.length && quiet.length"
        type="button"
        class="k-card flex items-center gap-3 px-4 py-3 text-left text-sm hover:bg-elevated/40"
        :aria-expanded="showQuiet"
        @click="() => { showQuiet = !showQuiet }"
      >
        <span class="min-w-0 flex-1 text-muted">
          <template v-if="showQuiet">Fold the quiet workspaces</template>
          <template v-else>{{ quiet.length === 1 ? '1 more workspace' : `${quiet.length} more workspaces` }}, all up and on the newest tinyzoo</template>
        </span>
        <span class="font-medium text-highlighted">{{ showQuiet ? 'Hide' : 'Show' }}</span>
      </button>

      <p v-if="data.latest" class="text-right text-xs text-muted">Newest tinyzoo: <span class="font-mono">{{ data.latest }}</span></p>
    </div>
  </AppPage>
</template>
