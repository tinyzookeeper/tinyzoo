<script setup lang="ts">
import type { HostAction, HostBuild, HostDetail, PlacedSite } from '#keeper/types/hosts'
import { hostListText } from '#keeper/hostList'
import type { Fact } from '../../../../../../components/FactList.vue'

// One enclosure: what it carries, the sites in it, its builds, what was changed and its host list.
const route = useRoute()
const slug = computed(() => String(route.params.host))
const toast = useToast()
const now = useNow()
const { link, workspace } = useScope()

const { data: host, error, refresh } = await useFetch<HostDetail>(() => `/api/hosts/${slug.value}`, { key: `host-${slug.value}` })
if (error.value?.statusCode === 404) throw createError({ statusCode: 404, statusMessage: 'Enclosure not found', fatal: true })
// An enclosure of another workspace: open it where it lives.
if (host.value && host.value.workspace.slug !== workspace.value?.slug) await navigateTo(`/w/${host.value.workspace.slug}/t/all/map/${host.value.slug}`, { replace: true })
useHead({ title: () => `${host.value?.name ?? 'Enclosure'} · Keeper` })

// A plain string, so $fetch does not try to match it against every route.
const send = $fetch as unknown as (url: string, options: { method: 'POST' | 'PATCH' | 'DELETE'; body?: object }) => Promise<unknown>
const hostUrl = (rest = ''): string => `/api/hosts/${slug.value}${rest}`
const canManage = computed(() => !!host.value?.canManage)
const who = (name: string | null) => name ?? 'Someone'

// ── Facts ────────────────────────────────────────────────────────────────────────────────
const facts = computed<Fact[]>(() => {
  const h = host.value!
  const lb = h.liveBuild
  return [
    { label: 'tinyzoo on the list', value: h.tinyzoo, mono: true },
    { label: 'tinyzoo live', value: h.liveTinyzoo ?? (lb ? h.tinyzoo : '—'), mono: true, tone: h.liveTinyzoo ? 'warning' : lb ? 'default' : 'muted' },
    { label: 'Designs', value: h.designs.length },
    { label: 'Sites', value: h.sites.total ? `${h.sites.total}${h.sites.down ? `, ${h.sites.down} down` : ''}` : 'none yet', tone: h.sites.down ? 'warning' : h.sites.total ? 'default' : 'muted' },
    { label: 'Live build', value: lb ? `Build ${lb.number}, ${timeAgo(lb.deployedAt ?? lb.finishedAt, now.value)}` : 'none recorded', tone: lb ? 'default' : 'muted' },
    { label: 'List last changed', value: h.listUpdatedAt ? `${timeAgo(h.listUpdatedAt, now.value)}${h.listUpdatedBy ? ` by ${h.listUpdatedBy}` : ''}` : '—', tone: 'muted' },
  ]
})

// ── Sites ────────────────────────────────────────────────────────────────────────────────
const visible = computed(() => (host.value?.placed ?? []).filter((p) => !!p.address))
const hiddenCount = computed(() => (host.value?.placed ?? []).length - visible.value.length)
const howKnown = (p: PlacedSite) => (p.by.length === 2 ? 'Says so itself, and on the list' : p.by[0] === 'status' ? 'Says so itself' : 'On the list')
function problemText(p: PlacedSite): { text: string; add?: boolean }[] {
  return p.problems.map((k) => {
    if (k === 'elsewhere') return { text: `The site names another enclosure: “${p.reportedHost}”.` }
    if (k === 'design-differs') return { text: 'The site names another design than the list.' }
    if (k === 'design-missing') return { text: 'Its design is not on the host list.' }
    return { text: 'Keeper does not watch this address.', add: true }
  })
}

// ── Builds and activity ──────────────────────────────────────────────────────────────────
const buildLook = (b: HostBuild) => ({
  built: { color: 'success' as const, label: 'Built' },
  failed: { color: 'error' as const, label: 'Failed' },
  queued: { color: 'neutral' as const, label: 'Queued' },
  building: { color: 'info' as const, label: 'Building' },
  cancelled: { color: 'neutral' as const, label: 'Cancelled' },
})[b.state]

type Change = { from: string; to: string }
const list = (v: unknown) => (Array.isArray(v) ? v.map(String).join(', ') : '')
function actionText(a: HostAction): string {
  const d = a.detail as Record<string, any>
  const name = who(a.who)
  if (a.outcome === 'refused') return `A change by ${name} was refused`
  const failed = a.outcome === 'failed' ? ' (it failed)' : ''
  switch (a.action) {
    case 'create': return `${name} added the enclosure${list(d.designs) ? ` with ${list(d.designs)}` : ''}${failed}`
    case 'rename': {
      const parts: string[] = []
      if (d.name) parts.push(`the name “${(d.name as Change).from}” → “${(d.name as Change).to}”`)
      if (d.notes) parts.push('the notes')
      return `${name} changed ${parts.join(' and ') || 'the details'}${failed}`
    }
    case 'list': {
      const parts: string[] = []
      for (const c of (d.changed as { id: string; from: string; to: string }[] | undefined) ?? []) parts.push(`${c.id} ${c.from} → ${c.to}`)
      if (d.added) parts.push(`added ${list(d.added)}`)
      if (d.removed) parts.push(`removed ${list(d.removed)}`)
      if (d.tinyzoo) parts.push(`tinyzoo ${(d.tinyzoo as Change).from} → ${(d.tinyzoo as Change).to}`)
      if (d.registries) parts.push('registries')
      return `${name} changed the host list${parts.length ? `: ${parts.join(', ')}` : ''}${failed}`
    }
    case 'place': return `${name} added ${d.address} (${d.design})${failed}`
    case 'unplace': return `${name} removed ${d.address} from the list${failed}`
    case 'record-build': return `${name} recorded build ${d.number}${d.state === 'failed' ? ', failed' : d.live ? ', live' : ''}${failed}`
    case 'mark-live': return `${name} marked build ${d.number} live${failed}`
    case 'delete': return `${name} deleted the enclosure${failed}`
    default: return `${name} changed the enclosure${failed}`
  }
}

// ── Changes ──────────────────────────────────────────────────────────────────────────────
const busy = ref(false)
async function change(run: () => Promise<unknown>, done: string, failedTitle: string): Promise<boolean> {
  busy.value = true
  try {
    await run()
    await refresh()
    toast.add({ title: done, color: 'success', icon: 'i-lucide-check' })
    return true
  }
  catch (err) {
    toast.add({ title: failedTitle, description: errorMessage(err), color: 'error' })
    return false
  }
  finally {
    busy.value = false
  }
}

// Edit the list.
const editingList = ref(false)
// The database does not keep the order of keys: show the list the way people write it.
const KEY_ORDER = ['format', 'version', 'id', 'tinyzoo', 'designs', 'registries']
const listText = computed(() => {
  if (!host.value) return ''
  const l = host.value.list as unknown as Record<string, unknown>
  const keys = [...KEY_ORDER.filter((k) => k in l), ...Object.keys(l).filter((k) => !KEY_ORDER.includes(k))]
  const ordered = Object.fromEntries(keys.map((k) => [k, k === 'designs' ? (l.designs as Record<string, unknown>[]).map((d) => Object.fromEntries(['id', 'package', 'version', ...Object.keys(d)].filter((x, i, a) => x in d && a.indexOf(x) === i).map((x) => [x, d[x]]))) : l[k]]))
  return hostListText(ordered as unknown as HostDetail['list'])
})
async function listSaved() {
  await refresh()
  toast.add({ title: 'Host list saved', color: 'success', icon: 'i-lucide-check' })
}
const copied = ref(false)
async function copyList() {
  try {
    await navigator.clipboard.writeText(listText.value)
    copied.value = true
    setTimeout(() => { copied.value = false }, 2000)
  }
  catch {
    toast.add({ title: 'Could not copy: select the list and copy it by hand.', color: 'warning' })
  }
}

// Details.
const editingDetails = ref(false)
const details = reactive({ name: '', notes: '' })
function openDetails() {
  details.name = host.value!.name
  details.notes = host.value!.notes
  editingDetails.value = true
}
async function saveDetails() {
  const ok = await change(() => send(hostUrl(), { method: 'PATCH', body: { name: details.name.trim(), notes: details.notes.trim() } }), 'Details saved', 'Could not save the details')
  if (ok) editingDetails.value = false
}

// An address.
const addingAddress = ref(false)
const address = reactive({ value: '', design: '' })
function openAddress() {
  address.value = ''
  address.design = host.value!.list.designs[0]?.id ?? ''
  addingAddress.value = true
}
async function saveAddress() {
  const ok = await change(() => send(hostUrl('/placements'), { method: 'POST', body: { address: address.value.trim(), design: address.design } }), 'Address added', 'Could not add the address')
  if (ok) addingAddress.value = false
}
const removing = ref<PlacedSite | null>(null)
const removeOpen = computed({ get: () => !!removing.value, set: (v: boolean) => { if (!v) removing.value = null } })
async function removeAddress() {
  const p = removing.value
  if (!p?.placementId) return
  const ok = await change(() => send(hostUrl(`/placements/${p.placementId}`), { method: 'DELETE' }), 'Removed from the list', 'Could not remove it')
  if (ok) removing.value = null
}

// A build live.
const marking = ref<HostBuild | null>(null)
const markOpen = computed({ get: () => !!marking.value, set: (v: boolean) => { if (!v) marking.value = null } })
async function markLive() {
  const b = marking.value
  if (!b) return
  const ok = await change(() => send(hostUrl(`/builds/${b.id}/live`), { method: 'POST' }), `Build ${b.number} is live`, 'Could not mark it live')
  if (ok) marking.value = null
}

// Delete.
const deleting = ref(false)
const confirmName = ref('')
async function deleteHost() {
  busy.value = true
  try {
    await send(hostUrl(), { method: 'DELETE', body: { confirm: host.value!.name } })
    toast.add({ title: 'Enclosure deleted', color: 'success', icon: 'i-lucide-check' })
    await navigateTo(link('/map'))
  }
  catch (err) {
    toast.add({ title: 'Could not delete it', description: errorMessage(err), color: 'error' })
  }
  finally {
    busy.value = false
  }
}
watch(deleting, (v) => { if (v) confirmName.value = '' })
</script>

<template>
  <AppPage :title="host?.name ?? 'Enclosure'" :trail="[{ label: 'Map', to: link('/map') }]" :heading="false">
    <template #actions>
      <UButton v-if="host && canManage" icon="i-lucide-pencil" label="Edit details" color="neutral" variant="ghost" class="hidden sm:inline-flex" @click="openDetails" />
      <UButton v-if="host && canManage" icon="i-lucide-pencil" aria-label="Edit details" color="neutral" variant="ghost" square class="sm:hidden" @click="openDetails" />
    </template>

    <div v-if="host" class="flex flex-col gap-8">
      <section class="k-moment p-5 sm:px-8 sm:py-7">
        <p class="text-xs text-(--k-moment-text)"><span class="font-mono">{{ host.slug }}</span> · {{ host.workspace.name }}</p>
        <h1 class="k-display mt-1 text-[1.75rem] leading-tight text-highlighted">{{ host.name }}</h1>
        <p v-if="host.notes" class="mt-2 max-w-prose text-[0.9375rem] text-pretty whitespace-pre-line text-(--k-moment-text)">{{ host.notes }}</p>
        <p v-if="host.problems" class="mt-3 text-sm font-medium text-warning">{{ host.problems }} {{ host.problems === 1 ? 'thing needs' : 'things need' }} a look.</p>
      </section>

      <InfoCard title="At a glance">
        <FactList :facts="facts" />
      </InfoCard>

      <!-- Sites -->
      <InfoCard title="Sites" :padded="false">
        <template #aside>
          <UButton v-if="canManage" label="Add an address" icon="i-lucide-plus" color="neutral" variant="ghost" size="sm" @click="openAddress" />
        </template>
        <p v-if="!host.placed.length" class="p-4 text-sm text-muted sm:p-5">No sites yet. A site joins when it names this enclosure in its status{{ canManage ? ', or when you add its address' : '' }}.</p>
        <ul v-else class="divide-y divide-(--ui-border-muted)">
          <li v-for="p in visible" :key="`${p.address}-${p.placementId}`" class="flex flex-col gap-2 px-4 py-3 sm:px-5">
            <div class="flex items-center gap-3">
              <SiteAnimal v-if="p.siteId" :id="p.siteId" :state="p.state ?? undefined" :logo="p.logo" size="sm" />
              <span v-else class="k-tile size-9"><UIcon name="i-lucide-globe" class="size-4 text-muted" /></span>
              <div class="min-w-0 flex-1">
                <p class="text-sm font-medium break-words text-highlighted">
                  <NuxtLink v-if="p.siteId && p.name && p.workspace" :to="`/w/${p.workspace.slug}/t/${p.team?.slug ?? 'all'}/sites/${p.siteId}`" class="hover:underline">{{ p.name }}</NuxtLink>
                  <template v-else>{{ p.name ?? p.address }}</template>
                </p>
                <p v-if="p.name" class="font-mono text-xs [overflow-wrap:anywhere] text-muted">{{ p.address }}</p>
              </div>
              <UButton v-if="canManage && p.placementId" label="Remove" color="neutral" variant="ghost" size="xs" class="shrink-0" :aria-label="`Remove ${p.address} from the list`" @click="() => { removing = p }" />
            </div>
            <div class="flex flex-col gap-1 pl-12 text-xs text-muted">
              <p class="flex flex-wrap items-center gap-x-2 gap-y-1">
                <UBadge v-if="p.design" color="neutral" variant="subtle" size="sm" class="font-mono">{{ p.design }}</UBadge>
                <span v-if="p.version" class="whitespace-nowrap">tinyzoo <span class="font-mono">{{ p.version }}</span></span>
                <span>{{ howKnown(p) }}</span>
              </p>
              <p v-for="n in problemText(p)" :key="n.text" class="text-warning">
                {{ n.text }}
                <template v-if="n.add">
                  <NuxtLink v-if="workspace" :to="link('/sites/new')" class="underline">Add the site to see it here.</NuxtLink>
                </template>
              </p>
            </div>
          </li>
          <li v-if="hiddenCount" class="px-4 py-3 text-sm text-muted sm:px-5">and {{ hiddenCount }} {{ hiddenCount === 1 ? 'site' : 'sites' }} you do not see</li>
        </ul>
      </InfoCard>

      <!-- Designs -->
      <InfoCard title="Designs" :padded="false">
        <ul class="divide-y divide-(--ui-border-muted)">
          <li v-for="d in host.designs" :key="d.id" class="flex items-center gap-3 px-4 py-3 sm:px-5">
            <div class="min-w-0 flex-1">
              <p class="truncate font-mono text-sm font-medium text-highlighted">{{ d.id }}</p>
              <p class="truncate font-mono text-xs text-muted">{{ d.package }}</p>
            </div>
            <div class="flex shrink-0 flex-col items-end gap-0.5 text-xs">
              <span v-if="d.version" class="font-mono text-highlighted">{{ d.version }}</span>
              <span v-if="d.liveVersion" class="font-mono text-warning">live: {{ d.liveVersion }}</span>
              <span class="text-muted">{{ d.sites }} {{ d.sites === 1 ? 'site' : 'sites' }}</span>
            </div>
          </li>
        </ul>
      </InfoCard>

      <!-- Builds -->
      <InfoCard title="Builds" :padded="false">
        <p v-if="!host.builds.length" class="p-4 text-sm text-muted sm:p-5">No build recorded yet. Whoever builds the enclosure records it with a write token (see the README).</p>
        <ul v-else class="divide-y divide-(--ui-border-muted)">
          <li v-for="b in host.builds" :key="b.id" class="flex flex-col gap-1.5 px-4 py-3 sm:px-5">
            <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
              <span class="text-sm font-medium text-highlighted">Build {{ b.number }}</span>
              <UBadge :color="buildLook(b).color" variant="soft" size="sm">{{ buildLook(b).label }}</UBadge>
              <UBadge v-if="b.live" color="success" variant="outline" size="sm" icon="i-lucide-radio">Live</UBadge>
              <span class="text-xs text-muted">{{ b.finishedAt ? timeAgo(b.finishedAt, now) : '' }}<template v-if="b.by"> · {{ b.by }}</template> · tinyzoo <span class="font-mono">{{ b.tinyzoo }}</span></span>
              <UButton v-if="canManage && b.state === 'built' && !b.live" label="Mark as live" color="neutral" variant="ghost" size="xs" class="ml-auto" @click="() => { marking = b }" />
            </div>
            <p v-if="b.error" class="text-xs text-pretty text-muted">{{ b.error }}</p>
          </li>
        </ul>
      </InfoCard>

      <!-- Activity -->
      <InfoCard title="Activity" :padded="false">
        <p v-if="!host.actions.length" class="p-4 text-sm text-muted sm:p-5">Nothing changed yet.</p>
        <ul v-else class="divide-y divide-(--ui-border-muted)">
          <li v-for="a in host.actions" :key="a.id" class="px-4 py-2.5 sm:px-5">
            <p class="text-sm text-pretty" :class="a.outcome === 'ok' ? 'text-highlighted' : 'text-muted'">{{ actionText(a) }}</p>
            <p class="text-xs text-muted">{{ timeAgo(a.at, now) }}<template v-if="a.via === 'token'"> · with an access token</template></p>
          </li>
        </ul>
      </InfoCard>

      <!-- Host list -->
      <InfoCard title="Host list">
        <template #aside>
          <div class="flex items-center gap-1">
            <UButton :icon="copied ? 'i-lucide-check' : 'i-lucide-copy'" :label="copied ? 'Copied' : 'Copy'" color="neutral" variant="ghost" size="sm" @click="copyList" />
            <UButton v-if="canManage" label="Edit" icon="i-lucide-pencil" color="neutral" variant="ghost" size="sm" @click="() => { editingList = true }" />
          </div>
        </template>
        <pre class="max-w-full overflow-x-auto rounded-lg bg-elevated p-3 font-mono text-xs leading-relaxed text-highlighted"><code>{{ listText }}</code></pre>
      </InfoCard>

      <!-- Danger zone -->
      <section v-if="canManage" class="flex flex-col gap-2 border-t border-default pt-6">
        <h2 class="k-label">Delete this enclosure</h2>
        <p class="max-w-prose text-sm text-pretty text-muted">Keeper forgets the enclosure, its list, its addresses and its builds. The sites in it stay in Keeper. The action log keeps the line.</p>
        <div><UButton label="Delete this enclosure" color="error" variant="subtle" size="sm" @click="() => { deleting = true }" /></div>
      </section>
    </div>

    <HostListModal v-if="host" v-model:open="editingList" :host="{ slug: host.slug, list: listText }" :workspaces="[]" @saved="listSaved" />

    <UModal v-model:open="editingDetails" title="Edit details" description="The name and notes are only for people. The id stays.">
      <template #body>
        <form id="host-details" class="flex flex-col gap-4" @submit.prevent="saveDetails">
          <UFormField label="Name" name="name"><UInput v-model="details.name" required maxlength="80" class="w-full" /></UFormField>
          <UFormField label="Notes" name="notes"><UTextarea v-model="details.notes" :rows="4" maxlength="2000" class="w-full" /></UFormField>
        </form>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton label="Cancel" color="neutral" variant="ghost" @click="() => { editingDetails = false }" />
          <UButton type="submit" form="host-details" label="Save" :loading="busy" :disabled="!details.name.trim()" />
        </div>
      </template>
    </UModal>

    <UModal v-model:open="addingAddress" title="Add an address" description="A site that does not say which enclosure it is in yet. Keeper matches the address with a site it watches.">
      <template #body>
        <form id="host-address" class="flex flex-col gap-4" @submit.prevent="saveAddress">
          <UFormField label="Address" name="address"><UInput v-model="address.value" required placeholder="alpha.example.com" class="w-full" :ui="{ base: 'font-mono' }" /></UFormField>
          <UFormField label="Design" name="design"><USelect v-model="address.design" :items="(host?.list.designs ?? []).map((d) => ({ label: d.id, value: d.id }))" class="w-full" /></UFormField>
        </form>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton label="Cancel" color="neutral" variant="ghost" @click="() => { addingAddress = false }" />
          <UButton type="submit" form="host-address" label="Add" :loading="busy" :disabled="!address.value.trim() || !address.design" />
        </div>
      </template>
    </UModal>

    <UModal v-model:open="removeOpen" :title="`Remove ${removing?.address ?? 'it'} from the list?`" description="The site stays in Keeper. If it names this enclosure itself, it stays here.">
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton label="Cancel" color="neutral" variant="ghost" @click="() => { removing = null }" />
          <UButton label="Remove" color="error" :loading="busy" @click="removeAddress" />
        </div>
      </template>
    </UModal>

    <UModal v-model:open="markOpen" :title="`Mark build ${marking?.number ?? ''} as live?`" description="Say this build is the one the enclosure serves now. Keeper does not deploy anything.">
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton label="Cancel" color="neutral" variant="ghost" @click="() => { marking = null }" />
          <UButton label="Mark as live" :loading="busy" @click="markLive" />
        </div>
      </template>
    </UModal>

    <UModal v-model:open="deleting" :title="`Delete ${host?.name ?? 'this enclosure'}?`" description="This cannot be undone. Type its name to confirm.">
      <template #body>
        <UInput v-model="confirmName" :placeholder="host?.name" class="w-full" aria-label="The enclosure's name" />
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton label="Cancel" color="neutral" variant="ghost" @click="() => { deleting = false }" />
          <UButton label="Delete" color="error" :loading="busy" :disabled="confirmName !== host?.name" @click="deleteHost" />
        </div>
      </template>
    </UModal>
  </AppPage>
</template>
