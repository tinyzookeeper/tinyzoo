<script setup lang="ts">
// The enclosure's root: the page's design's own app.vue, or the plain layout and page.
import { currentDesignApp } from './state'

const DesignApp = currentDesignApp()
</script>

<template>
  <component :is="DesignApp" v-if="DesignApp" />
  <NuxtLayout v-else>
    <NuxtPage />
  </NuxtLayout>
</template>
