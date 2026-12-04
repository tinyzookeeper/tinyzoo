<script setup lang="ts">
const { lang } = useLang()
// <html lang> follows the page's language (cs, en, de). unhead merges every entry's htmlAttrs
// in priority order and the LAST one merged wins: that is the entry with the lowest priority,
// not the newest. nuxt-seo-utils sets `lang` from the site's default locale ("cs") at priority
// "low" (102), so every page said "cs" whatever the pages' own useHead said. Ours goes after it.
useHead({ htmlAttrs: { lang } }, { tagPriority: 110 })
</script>

<template>
  <UApp>
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
    <!-- The cookie banner, in the page's language; its texts are in the admin under Settings → Cookie banner. -->
    <CmsConsent :locale="lang" />
  </UApp>
</template>
