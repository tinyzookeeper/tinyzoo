<script setup lang="ts">
import type { MapResponse } from '#keeper/types/hosts'

// The Map of one workspace: its enclosures (the team in the address does not filter them) and
// the sites that run alone.
const { workspace, wsSlug, link } = useScope()
useHead({ title: 'Map · Keeper' })
const { data, status } = await useFetch<MapResponse>('/api/hosts', {
  key: `map-${wsSlug.value}`,
  query: { workspace: wsSlug },
  default: () => ({ hosts: [], alone: [], latest: null }),
})
</script>

<template>
  <MapOverview
    :map="data"
    :pending="status === 'pending'"
    :description="`Every enclosure of ${workspace?.name ?? 'yours'}: the designs it carries, at which versions, and the sites in it.`"
    :host-link="(h) => link(`/map/${h.slug}`)"
  />
</template>
