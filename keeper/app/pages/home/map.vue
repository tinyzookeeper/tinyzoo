<script setup lang="ts">
import type { MapResponse } from '#keeper/types/hosts'

// The Map across every workspace I work in.
useHead({ title: 'Map · Every workspace · Keeper' })
const { data, status } = await useFetch<MapResponse>('/api/hosts', {
  key: 'map-everywhere',
  default: () => ({ hosts: [], alone: [], latest: null }),
})
</script>

<template>
  <MapOverview
    home
    :map="data"
    :pending="status === 'pending'"
    :trail="[{ label: 'Every workspace', to: '/home' }]"
    description="Every enclosure of every workspace you work in: the designs each carries, at which versions, and the sites in it."
    :host-link="(h) => `/w/${h.workspace.slug}/t/all/map/${h.slug}`"
  />
</template>
