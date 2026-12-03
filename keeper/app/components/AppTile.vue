<script setup lang="ts">
import type { SiteState } from '#keeper/types/keeper'

// A shared app (several sites in one running app): a neutral tile of stacked layers, never one of its
// sites' logos, with the app's state as a dot in the corner. Sized like SiteAnimal.
withDefaults(defineProps<{ state?: SiteState; size?: 'sm' | 'md' }>(), { size: 'sm' })
</script>

<template>
  <span class="relative inline-flex" aria-hidden="true">
    <span class="k-tile" :class="{ 'size-9': size === 'sm', 'size-11': size === 'md' }">
      <UIcon name="i-lucide-layers" class="text-muted" :class="{ 'size-5': size === 'sm', 'size-6': size === 'md' }" />
    </span>
    <StateDot
      v-if="state"
      :state="state"
      size="sm"
      class="absolute -right-0.5 -bottom-0.5 ring-2 ring-(--k-surface) rounded-full"
    />
  </span>
</template>
