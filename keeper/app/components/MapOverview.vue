<script setup lang="ts">
import type { MapResponse, HostSummary } from '#keeper/types/hosts'

// The Map: one card per enclosure, then the sites that run alone. Used by a workspace's Map and
// the one across every workspace (`home`). `hostLink` opens an enclosure.
const props = defineProps<{
  map: MapResponse
  pending?: boolean
  /** The Every workspace page: names the workspace on each card, and adds to any workspace of mine. */
  home?: boolean
  description: string
  trail?: { label: string; to: string }[]
  hostLink: (h: HostSummary) => string
}>()
const me = useMe()
const route = useRoute()
const toast = useToast()

// Who may add: owners and admins of the workspace; on the home page, of any workspace.
const targets = computed(() => (me.value?.workspaces ?? [])
  .filter((w) => (w.role === 'owner' || w.role === 'admin') && (props.home || w.slug === route.params.ws))
  .map((w) => ({ slug: w.slug, name: w.name })))
const canAdd = computed(() => targets.value.length > 0)
const adding = ref(false)

async function saved(r: { slug: string; workspace: string }) {
  toast.add({ title: 'Enclosure added', color: 'success', icon: 'i-lucide-check' })
  await navigateTo(`/w/${r.workspace}/t/all/map/${r.slug}`)
}

const behind = (v: string | null) => !!v && !!props.map.latest && compareVersions(v, props.map.latest) < 0
const showAll = ref(false)
const alone = computed(() => (showAll.value ? props.map.alone : props.map.alone.slice(0, 6)))
const now = useNow()
// The running app: its memory (against its limit) and when it started, as its sites report it.
function appLine(app: NonNullable<HostSummary['app']>): string {
  const m = app.memory!
  const mem = m.limit ? `Memory ${formatBytes(Math.max(m.rss, m.peak ?? 0))} of ${formatBytes(m.limit)} (${m.percent} %)` : `Memory ${formatBytes(m.rss)}`
  return app.startedAt ? `${mem} · started ${timeAgo(app.startedAt, now.value)}` : mem
}
const sitesLine = (h: HostSummary) => {
  const s = h.sites
  const seen = s.total - s.hidden
  if (!s.total) return 'No sites yet'
  const text = [`${seen} ${seen === 1 ? 'site' : 'sites'}`]
  if (s.down) text.push(`${s.down} down`)
  return text.join(', ') + (s.hidden ? ` and ${s.hidden} you do not see` : '')
}
const dots = (h: HostSummary) => {
  const s = h.sites
  const list: ('up' | 'down' | 'unknown')[] = []
  const known = s.total - s.hidden
  for (let i = 0; i < Math.min(known, 16); i++) list.push(i < s.down ? 'down' : i < s.down + s.up ? 'up' : 'unknown')
  return list
}
</script>

<template>
  <AppPage title="Map" :trail="trail" :description="description">
    <template #actions>
      <UButton v-if="canAdd && map.hosts.length" label="Add an enclosure" icon="i-lucide-plus" color="neutral" variant="outline" size="sm" @click="() => { adding = true }" />
    </template>
  <div class="flex flex-col gap-10">
    <div v-if="pending && !map.hosts.length" class="grid gap-4 lg:grid-cols-2">
      <USkeleton class="h-44 w-full" />
      <USkeleton class="h-44 w-full" />
    </div>

    <div v-else-if="!map.hosts.length" class="k-card">
      <KEmpty animal="owl" title="No enclosures yet" description="An enclosure is one running app that carries the designs of several sites. Add one and the Map shows its designs, versions and sites.">
        <UButton v-if="canAdd" label="Add an enclosure" icon="i-lucide-plus" @click="() => { adding = true }" />
      </KEmpty>
    </div>

    <ul v-else class="grid gap-4 lg:grid-cols-2">
      <li v-for="h in map.hosts" :key="h.id" class="k-card relative flex min-w-0 flex-col gap-4 p-4 transition-colors hover:bg-elevated/40 sm:p-5">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <NuxtLink :to="hostLink(h)" class="k-display block truncate text-lg text-highlighted after:absolute after:inset-0">{{ h.name }}</NuxtLink>
            <p class="mt-0.5 truncate text-xs text-muted"><span class="font-mono">{{ h.slug }}</span><template v-if="home"> · {{ h.workspace.name }}</template></p>
          </div>
          <div class="flex shrink-0 items-center gap-1.5">
            <UBadge :color="behind(h.tinyzoo) ? 'warning' : 'neutral'" :variant="behind(h.tinyzoo) ? 'soft' : 'outline'" class="font-mono tabular" :icon="behind(h.tinyzoo) ? 'i-lucide-arrow-up-circle' : undefined">{{ h.tinyzoo }}</UBadge>
          </div>
        </div>

        <p v-if="h.liveTinyzoo" class="-mt-2 text-xs text-muted">
          <span class="font-mono">{{ h.liveTinyzoo }}</span> live, <span class="font-mono">{{ h.tinyzoo }}</span> on the list
        </p>

        <ul class="flex flex-wrap gap-1.5" aria-label="Designs">
          <li v-for="d in h.designs" :key="d.id">
            <UBadge color="neutral" variant="subtle" size="sm" class="font-mono">{{ d.id }}<span class="ml-1 font-sans text-muted">{{ d.sites }}</span></UBadge>
          </li>
        </ul>

        <div class="flex items-center gap-2.5 text-sm">
          <span v-if="dots(h).length" class="flex flex-wrap items-center gap-1" aria-hidden="true">
            <StateDot v-for="(st, i) in dots(h)" :key="i" :state="st" size="sm" />
          </span>
          <span class="text-muted">{{ sitesLine(h) }}</span>
        </div>

        <div class="mt-auto flex flex-col gap-0.5 text-xs text-muted">
          <p v-if="h.liveBuild">Build {{ h.liveBuild.number }} live since {{ formatDate(h.liveBuild.deployedAt ?? h.liveBuild.finishedAt) }}</p>
          <p v-else>No build recorded yet</p>
          <p v-if="h.app?.memory" :class="(h.app.memory.percent ?? 0) >= 80 ? 'font-medium text-warning' : ''">{{ appLine(h.app) }}</p>
          <p v-if="h.problems > 0" class="font-medium text-warning">{{ h.problems }} {{ h.problems === 1 ? 'thing needs' : 'things need' }} a look</p>
        </div>
      </li>
    </ul>

    <section v-if="map.alone.length">
      <header class="mb-2 flex items-center gap-2">
        <h2 class="k-label">Running alone</h2>
        <span class="k-count">{{ map.alone.length }}</span>
      </header>
      <ul class="k-card divide-y divide-(--ui-border-muted)">
        <li v-for="s in alone" :key="s.id" class="relative flex items-center gap-3 px-4 py-3 transition-colors hover:bg-elevated/40">
          <StateDot :state="s.state" />
          <div class="min-w-0 flex-1">
            <NuxtLink :to="`/w/${s.workspace.slug}/t/all/sites/${s.id}`" class="block truncate text-sm font-medium text-highlighted after:absolute after:inset-0">{{ s.name }}</NuxtLink>
            <p class="text-xs text-muted">
              <span class="font-mono">{{ hostOf(s.url) }}</span><template v-if="home"> · {{ s.workspace.name }}</template>
              <template v-if="s.reportedHost"> · names “{{ s.reportedHost }}”, which Keeper does not know</template>
            </p>
          </div>
        </li>
      </ul>
      <UButton v-if="map.alone.length > 6 && !showAll" :label="`Show all ${map.alone.length}`" color="neutral" variant="ghost" size="sm" class="mt-2" @click="() => { showAll = true }" />
    </section>

    <HostListModal v-model:open="adding" :workspaces="targets" @saved="saved" />
  </div>
  </AppPage>
</template>
