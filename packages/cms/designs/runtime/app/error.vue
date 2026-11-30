<script setup lang="ts">
// The error page: the page's design's own error.vue, or Nuxt's.
import { defineAsyncComponent } from 'vue'
import type { NuxtError } from '#app'
import NuxtErrorPage from '#app/components/nuxt-error-page.vue'
import { currentDesign } from './state'

const props = defineProps<{ error: NuxtError }>()
const design = currentDesign()
const Page = design?.error ? defineAsyncComponent(design.error as any) : NuxtErrorPage
</script>

<template>
  <component :is="Page" :error="props.error" />
</template>
