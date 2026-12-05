<script setup lang="ts">
const { t } = useCmsI18n()
// Slug field. Auto-derives from its source field (`from`, set in cms.config) until
// the editor types in it manually — and never clobbers a slug that already exists
// on a record being edited. The home page's (`field.homeAddress`, set by the editor) is
// fixed: its address is shown, '/', with a note, and cannot be changed (the server refuses it too).
const props = defineProps<{ field: any; entity?: string; readOnly?: boolean }>()
const model = defineModel<any>()

const form = inject<{ state: Record<string, any>, isNew: { value: boolean } } | null>('cmsForm', null)
const from = props.field.meta?.from as string | undefined
const injected = inject<Ref<'outline' | 'ghost'> | null>('cmsFieldVariant', null)
const variant = computed(() => injected?.value ?? 'outline')
// Translating: the default language's address, greyed in the empty field.
const fallback = inject<Ref<unknown> | null>('cmsFieldFallback', null)
const placeholder = computed(() => (typeof fallback?.value === 'string' && fallback.value ? fallback.value : t('fields.slugPlaceholder')))

function slugify(s: unknown): string {
  return String(s ?? '')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '') // strip diacritics
    .toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

const touched = ref(false)
let lastAuto: string | undefined

const homeAddress = computed(() => (typeof props.field.homeAddress === 'string' ? props.field.homeAddress : null))

if (form && from && !props.field.homeAddress) {
  watch(() => form.state[from], (val) => {
    if (touched.value) return
    // Fill only an empty slug or one we filled ourselves: a saved slug (an existing
    // entry, a saved translation) is kept. A new translation of an existing entry
    // starts empty, so it auto-fills like a new entry does.
    if (model.value && model.value !== lastAuto) return
    lastAuto = slugify(val)
    model.value = lastAuto
  })
  // Any value the user (not our auto-fill) puts in disables further auto-generation.
  watch(model, (val) => { if (val && val !== lastAuto) touched.value = true })
}
</script>

<template>
  <!-- the home page: its address, not the name the website finds it by, and why it cannot change -->
  <div v-if="homeAddress" class="space-y-1.5">
    <UInput
      :model-value="homeAddress" :variant="variant" class="w-full" readonly disabled
      :ui="{ base: 'font-mono text-[0.8125rem]' }" :aria-describedby="`${field.key}-home-note`"
    />
    <p :id="`${field.key}-home-note`" class="text-sm text-muted text-pretty">{{ t('fields.homeAddress', { path: homeAddress }) }}</p>
  </div>
  <!-- an address can be long: it wraps instead of being cut off -->
  <UTextarea
    v-else
    v-model="model" :variant="variant" :placeholder="placeholder" class="w-full" :rows="1" autoresize :maxrows="5"
    :ui="{ base: 'font-mono text-[0.8125rem] resize-none [overflow-wrap:anywhere]' }" @keydown.enter.prevent
  />
</template>
