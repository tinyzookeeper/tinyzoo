<script setup lang="ts">
import { parseHostList } from '#keeper/hostList'

// Add an enclosure, or edit the host list of one: the list as JSON, checked while typing.
// Saving sends it to Keeper, which checks it again; the new enclosure's id comes back for a link.
const props = defineProps<{
  /** Set: edit this enclosure's list (its id stays). Not set: add one. */
  host?: { slug: string; list: string } | null
  /** Workspaces to choose from (the Every workspace page); one entry is not asked. */
  workspaces: { slug: string; name: string }[]
}>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ saved: [result: { slug: string; created: boolean; workspace: string }] }>()
const toast = useToast()

const SKELETON = `{
  "format": "tinyzoo-host",
  "version": 1,
  "id": "my-sites",
  "tinyzoo": "1.18.0",
  "designs": [
    { "id": "first", "package": "@example/first-web", "version": "1.0.0" },
    { "id": "second", "package": "file:../packs/second-web-1.0.0.tgz" }
  ],
  "registries": { "@example": "https://registry.example.com/npm/" }
}
`
const name = ref('')
const workspace = ref('')
const text = ref('')
const busy = ref(false)

watch(open, (v) => {
  if (!v) return
  name.value = ''
  workspace.value = props.workspaces[0]?.slug ?? ''
  text.value = props.host ? props.host.list : SKELETON
})

const result = computed(() => parseHostList(text.value))
const errors = computed(() => (result.value.ok ? [] : result.value.errors))
const warnings = computed(() => result.value.warnings)
const listId = computed(() => (result.value.ok ? result.value.list.id : null))
const idChanged = computed(() => !!props.host && !!listId.value && listId.value !== props.host.slug)
const canSave = computed(() => result.value.ok && !idChanged.value && !busy.value && (!!props.host || !!workspace.value))

async function save() {
  if (!canSave.value || !result.value.ok) return
  busy.value = true
  try {
    if (props.host) {
      await $fetch(`/api/hosts/${props.host.slug}`, { method: 'PATCH', body: { list: result.value.list } })
      emit('saved', { slug: props.host.slug, created: false, workspace: '' })
    }
    else {
      const made = await $fetch<{ slug: string }>('/api/hosts', { method: 'POST', body: { workspace: workspace.value, name: name.value.trim() || undefined, list: result.value.list } })
      emit('saved', { slug: made.slug, created: true, workspace: workspace.value })
    }
    open.value = false
  }
  catch (err) {
    toast.add({ title: props.host ? 'Could not save the list' : 'Could not add the enclosure', description: errorMessage(err), color: 'error' })
  }
  finally {
    busy.value = false
  }
}
</script>

<template>
  <UModal v-model:open="open" :title="host ? 'Edit the host list' : 'Add an enclosure'" :description="host ? 'The list says which designs the enclosure carries, at which versions.' : 'Paste its host list: the designs it carries, at which versions.'" :ui="{ content: 'sm:max-w-2xl' }">
    <template #body>
      <form id="host-list" class="flex flex-col gap-4" @submit.prevent="save">
        <template v-if="!host">
          <UFormField label="Name" name="name" description="Optional. Without one, the id is used.">
            <UInput v-model="name" maxlength="80" placeholder="Client sites" class="w-full" />
          </UFormField>
          <UFormField v-if="workspaces.length > 1" label="Workspace" name="workspace">
            <USelect v-model="workspace" :items="workspaces.map((w) => ({ label: w.name, value: w.slug }))" class="w-full" />
          </UFormField>
        </template>
        <UFormField label="Host list" name="list">
          <UTextarea v-model="text" :rows="14" autoresize :maxrows="22" spellcheck="false" class="w-full" :ui="{ base: 'font-mono text-xs leading-relaxed' }" />
        </UFormField>

        <p v-if="idChanged" class="text-sm text-warning">An enclosure’s id never changes (sites name it): keep <span class="font-mono">{{ host?.slug }}</span>.</p>
        <ul v-if="errors.length" class="flex flex-col gap-1.5 text-sm" aria-live="polite">
          <li v-for="(e, i) in errors" :key="`e${i}`" class="flex flex-wrap items-baseline gap-x-2 text-error">
            <code v-if="e.path" class="font-mono text-xs">{{ e.path }}</code>
            <span>{{ e.message }}</span>
          </li>
        </ul>
        <ul v-if="warnings.length" class="flex flex-col gap-1.5 text-sm">
          <li v-for="(w, i) in warnings" :key="`w${i}`" class="flex flex-wrap items-baseline gap-x-2 text-muted">
            <code v-if="w.path" class="font-mono text-xs">{{ w.path }}</code>
            <span>{{ w.message }}</span>
          </li>
        </ul>
        <p v-if="result.ok && !warnings.length && !idChanged" class="flex items-center gap-1.5 text-sm text-success"><UIcon name="i-lucide-check" class="size-4" /> The list reads well.</p>
      </form>
    </template>
    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton label="Cancel" color="neutral" variant="ghost" @click="() => { open = false }" />
        <UButton type="submit" form="host-list" :label="host ? 'Save the list' : 'Add the enclosure'" :disabled="!canSave" :loading="busy" />
      </div>
    </template>
  </UModal>
</template>
