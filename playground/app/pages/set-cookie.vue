<script setup lang="ts">
// A page whose server render sets a cookie (test/api/tenants-page-cache.spec.ts: such a page is never kept by the page cache).
const seen = useCookie('pg_seen', { default: () => 'first-visit', sameSite: 'lax', path: '/' })
</script>

<template>
  <p>seen: {{ seen }}</p>
</template>
