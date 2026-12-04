<script setup lang="ts">
// The hosted tinyzoo's templates: a picture of each one's first screen, its name, one line and
// how many looks it has. The list and pictures are code (app/lib/hosted-templates.json and
// public/templates, from `pnpm templates`); editors write the heading, text and button.
// The first six show; a field narrows the list, "Show all" opens the rest.
import data from '~/lib/hosted-templates.json'
import type { Lang } from '~/lib/site-i18n'

type L3 = Record<Lang, string>
const props = defineProps<{ block: { eyebrow?: string | null; heading: string; text?: string | null; buttonLabel?: string | null; buttonUrl?: string | null } }>()
const { lang, t } = useLang()
const FIRST = 6
const fields = data.fields as Record<string, L3>
const all = data.templates as { id: string; field: string; name: L3; description: L3; looks: number }[]
const field = ref<string | null>(null)
const open = ref(false)
const shown = computed(() => {
  const list = field.value ? all.filter((tpl) => tpl.field === field.value) : all
  return open.value || field.value ? list : list.slice(0, FIRST)
})
function looks(n: number) {
  if (n === 1) return t('templatesLooksOne')
  const key = lang.value === 'cs' && n >= 2 && n <= 4 ? 'templatesLooksFew' : 'templatesLooks'
  return t(key).replace('{n}', String(n))
}
</script>

<template>
  <section class="section">
    <div class="wrap">
      <div class="flex flex-wrap items-end justify-between gap-6">
        <div class="max-w-2xl">
          <p v-if="block.eyebrow" class="eyebrow">{{ block.eyebrow }}</p>
          <h2 class="title mt-4 text-4xl sm:text-5xl">{{ block.heading }}</h2>
          <p v-if="block.text" class="lede mt-5 whitespace-pre-line">{{ block.text }}</p>
        </div>
        <NuxtLink v-if="props.block.buttonLabel && props.block.buttonUrl" :to="props.block.buttonUrl" class="btn btn-dark">
          {{ block.buttonLabel }} <UIcon name="i-lucide-arrow-right" class="size-4" />
        </NuxtLink>
      </div>

      <div class="tpl-fields mt-10" role="group" :aria-label="t('templatesFilter')">
        <button type="button" class="tpl-field" :aria-pressed="field === null" @click="field = null">{{ t('templatesFilterAll') }}</button>
        <button v-for="(name, id) in fields" :key="id" type="button" class="tpl-field" :aria-pressed="field === id" @click="field = id">{{ name[lang] }}</button>
      </div>

      <ul class="mt-8 grid gap-x-5 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
        <li v-for="tpl in shown" :key="tpl.id" class="tpl">
          <div class="tpl-picture">
            <img :src="`/templates/${tpl.id}.webp`" :alt="t('templatesPicture').replace('{name}', tpl.name[lang])" width="800" height="500" loading="lazy" decoding="async">
          </div>
          <div class="px-1 pt-4">
            <h3 class="text-lg font-extrabold tracking-[-0.02em]">{{ tpl.name[lang] }}</h3>
            <p class="mt-1.5 leading-relaxed text-mute">{{ tpl.description[lang] }}</p>
            <p v-if="tpl.looks > 1" class="mt-2 text-sm font-semibold text-ink/70">{{ looks(tpl.looks) }}</p>
          </div>
        </li>
      </ul>

      <div v-if="!open && !field && all.length > FIRST" class="mt-10 flex justify-center">
        <button type="button" class="btn btn-light" @click="open = true">{{ t('templatesShowAll').replace('{n}', String(all.length)) }}</button>
      </div>
    </div>
  </section>
</template>

<style>
.tpl-fields { display: flex; flex-wrap: wrap; gap: 0.5rem; }
.tpl-field { min-height: 2.75rem; padding: 0 1rem; border-radius: 999px; font-weight: 600; font-size: 0.9375rem; color: rgb(19 19 19 / 0.75); box-shadow: inset 0 0 0 1.5px rgb(19 19 19 / 0.12); transition: color .15s ease, background-color .15s ease, box-shadow .15s ease; }
.tpl-field:hover { color: var(--color-ink); box-shadow: inset 0 0 0 1.5px rgb(19 19 19 / 0.35); }
.tpl-field[aria-pressed="true"] { background: var(--color-charcoal); color: var(--color-cream); box-shadow: none; }
.tpl-picture { aspect-ratio: 8 / 5; overflow: hidden; border-radius: 1.25rem; background: var(--color-cream); box-shadow: 0 0 0 1px rgb(19 19 19 / 0.08), 0 18px 40px -28px rgb(19 19 19 / 0.45); }
.tpl-picture img { display: block; width: 100%; height: 100%; object-fit: cover; object-position: top; transition: transform .35s ease; }
.tpl:hover .tpl-picture img { transform: scale(1.02); }
@media (prefers-reduced-motion: reduce) { .tpl:hover .tpl-picture img { transform: none; } }
</style>
