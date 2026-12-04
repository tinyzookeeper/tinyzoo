<script setup lang="ts">
// The hosted tinyzoo's invitation request (defineForm 'invitation' in cms.config.ts): a heading,
// a few points about what an invitation brings, and the form. The section's id (#pozvanka,
// #invitation, #einladung) lets a button anywhere on the page lead straight to it.
defineProps<{ block: { eyebrow?: string | null; heading?: string | null; text?: string | null; points?: { id: string; text: string }[] | null } }>()
const { lang, t } = useLang()
</script>

<template>
  <section :id="t('invitationAnchor')" class="section invitation">
    <div class="wrap grid gap-12 lg:grid-cols-[0.9fr_1.1fr]">
      <div>
        <p v-if="block.eyebrow" class="eyebrow">{{ block.eyebrow }}</p>
        <h2 v-if="block.heading" class="title mt-4 text-4xl sm:text-5xl">{{ block.heading }}</h2>
        <p v-if="block.text" class="lede mt-5 whitespace-pre-line">{{ block.text }}</p>
        <ul v-if="block.points?.length" class="mt-8 grid gap-3">
          <li v-for="p in block.points" :key="p.id" class="flex gap-3 text-lg leading-relaxed">
            <span class="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-frog/30" aria-hidden="true"><UIcon name="i-lucide-check" class="size-4 text-ink" /></span>
            <span>{{ p.text }}</span>
          </li>
        </ul>
        <img src="/animals/bunny.svg" alt="" class="mt-10 hidden h-20 w-auto lg:block" aria-hidden="true">
      </div>
      <div class="feedback rounded-[1.75rem] bg-cream p-6 sm:p-10">
        <CmsForm name="invitation" :locale="lang" />
      </div>
    </div>
  </section>
</template>

<style>
/* A button's #pozvanka lands below the sticky header, not under it. */
.invitation { scroll-margin-top: 4.5rem; }
</style>
