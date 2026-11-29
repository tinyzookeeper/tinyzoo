<script setup lang="ts">
// Search engines and AI: what the website tells AI robots in its robots.txt (everyone, everyone
// but AI training, no AI). Search engines may always read it. Saved as soon as it is chosen;
// administrators only, and the server checks it (server/api/cms/_robots.*).
definePageMeta({ layout: 'admin' })
const { t } = useCmsI18n()
const toast = useToast()
const { user: me } = useUserSession()
useHead({ title: () => t('robots.title') })
const isAdmin = computed(() => me.value?.role === 'admin')

type Choice = 'all' | 'training' | 'none'
interface Robots { on: boolean; why: string | null; choice: Choice; robots: { training: string[]; none: string[] } }
const { data, error } = await useFetch<Robots>('/api/cms/_robots', { key: 'cms-robots', immediate: isAdmin.value })

const choice = ref<Choice>('all')
watch(data, (d) => { if (d) choice.value = d.choice }, { immediate: true })
const saving = ref(false)

const items = computed(() => (['all', 'training', 'none'] as const).map((value) => ({
  value,
  label: t(`robots.choice.${value}`),
  description: t(`robots.choice.${value}Help`),
})))
// The robots the choice asks to stay away (none for "everyone").
const affected = computed(() => (choice.value === 'all' || !data.value ? [] : data.value.robots[choice.value]))

async function save(next: Choice) {
  const before = data.value?.choice ?? 'all'
  if (next === before) return
  saving.value = true
  try {
    await $fetch('/api/cms/_robots', { method: 'PUT', body: { choice: next } })
    if (data.value) data.value = { ...data.value, choice: next }
    toast.add({ title: t('robots.saved'), color: 'success', icon: 'i-lucide-check' })
  }
  catch (err: any) {
    choice.value = before
    toast.add({ title: err?.data?.statusMessage || t('errors.server'), color: 'error', icon: 'i-lucide-circle-alert' })
  }
  finally {
    saving.value = false
  }
}
</script>

<template>
  <CmsPage narrow :title="t('robots.title')" :description="t('robots.description')" :breadcrumbs="[{ label: t('nav.home'), to: '/admin' }, { label: t('robots.title') }]">
    <div v-if="!isAdmin" class="cms-card overflow-hidden">
      <CmsEmptyState plain icon="i-lucide-lock" :title="t('robots.adminsOnly')" />
    </div>

    <div v-else-if="error" class="cms-card overflow-hidden">
      <CmsEmptyState plain icon="i-lucide-circle-alert" :title="t('errors.server')" />
    </div>

    <div v-else-if="data && !data.on" class="cms-card overflow-hidden">
      <CmsEmptyState plain icon="i-lucide-file-code" :title="t('robots.off')" />
    </div>

    <template v-else-if="data">
      <section class="cms-card p-4" aria-labelledby="cms-robots-q">
        <h2 id="cms-robots-q" class="cms-label mb-3">{{ t('robots.question') }}</h2>
        <URadioGroup
          v-model="choice" :items="items" variant="card" :disabled="saving" aria-labelledby="cms-robots-q"
          :ui="{ item: 'has-data-[state=checked]:bg-(--cms-moment-bg) has-data-[state=checked]:border-(--cms-moment-line)' }"
          @update:model-value="(v: any) => save(v)"
        />
        <details v-if="affected.length" class="mt-4 text-sm">
          <summary class="cursor-pointer text-muted pointer-coarse:py-2">{{ t('robots.robots', { count: affected.length }) }}</summary>
          <p class="mt-2 text-muted text-pretty">{{ t('robots.whichRobots', { names: affected.join(', ') }) }}</p>
        </details>
      </section>

      <p class="mt-4 text-xs text-muted text-pretty">{{ t('robots.note') }}</p>
      <div class="mt-3">
        <UButton to="/robots.txt" target="_blank" external color="neutral" variant="ghost" size="sm" icon="i-lucide-external-link">{{ t('robots.open') }}</UButton>
      </div>
    </template>
  </CmsPage>
</template>
