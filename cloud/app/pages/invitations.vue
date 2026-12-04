<script setup lang="ts">
import type { InvitationCreated, InvitationView } from '#shared/invitations'

// Invitations, for the person who runs the service (an account in NUXT_OPERATOR_EMAILS): make a
// link for one person, copy it (it is shown once), and take back the ones not used yet.
const t = useT()
const errorText = useErrorText()
const { locale } = useLocale()
const { account } = useAccount()
const toast = useToast()
useHead({ title: () => t('invitations.title') })
if (!account.value.isOperator) await navigateTo('/sites', { replace: true })

const { data, refresh } = await useFetch<{ invitations: InvitationView[] }>('/api/invitations', { key: 'invitations' })
const list = computed(() => data.value?.invitations ?? [])

const form = reactive({ email: '', note: '', days: 14 })
const busy = ref(false)
const error = ref('')
const made = ref<InvitationCreated | null>(null)
const copied = ref(false)

async function create() {
  busy.value = true
  error.value = ''
  copied.value = false
  try {
    made.value = await $fetch<InvitationCreated>('/api/invitations', {
      method: 'POST',
      body: { email: form.email.trim() || null, note: form.note.trim() || null, days: Number(form.days) || 14 },
    })
    form.email = ''
    form.note = ''
    await refresh()
  }
  catch (err) { error.value = errorText(err, 'invitations.createFailed') }
  finally { busy.value = false }
}

async function copy() {
  if (!made.value) return
  try {
    await navigator.clipboard.writeText(made.value.url)
    copied.value = true
  }
  catch { /* the link is selectable in its field */ }
}

async function revoke(item: InvitationView) {
  try {
    await $fetch(`/api/invitations/${item.id}/revoke`, { method: 'POST' })
    await refresh()
  }
  catch (err) { toast.add({ title: errorText(err), color: 'error' }) }
}

const STATE = { open: 'invitations.stateOpen', used: 'invitations.stateUsed', expired: 'invitations.stateExpired', revoked: 'invitations.stateRevoked' } as const
const date = (iso: string) => new Date(iso).toLocaleDateString(locale.value === 'en' ? 'en-GB' : 'cs-CZ')
</script>

<template>
  <div class="mx-auto w-full max-w-3xl px-4 pt-6 pb-16 sm:px-6 sm:pt-10">
    <h1 class="z-display text-[1.75rem] leading-tight text-highlighted sm:text-4xl">{{ t('invitations.title') }}</h1>
    <p class="mt-1.5 text-[0.9375rem] text-muted">{{ t('invitations.lead') }}</p>

    <div class="mt-8 flex flex-col gap-8">
      <InfoCard :title="t('invitations.newTitle')">
        <form method="post" class="flex flex-col gap-4" @submit.prevent="create">
          <UFormField :label="t('invitations.email')" name="email" :help="t('invitations.emailHelp')">
            <UInput v-model="form.email" type="email" size="lg" maxlength="254" class="w-full" data-field-email />
          </UFormField>
          <div class="grid gap-4 sm:grid-cols-[1fr_8rem]">
            <UFormField :label="t('invitations.note')" name="note">
              <UInput v-model="form.note" size="lg" maxlength="200" class="w-full" data-field-note />
            </UFormField>
            <UFormField :label="t('invitations.days')" name="days">
              <UInput v-model="form.days" type="number" min="1" max="60" size="lg" class="w-full" data-field-days />
            </UFormField>
          </div>
          <UAlert v-if="error" color="error" variant="soft" icon="i-lucide-circle-alert" :description="error" />
          <div class="flex justify-end">
            <UButton type="submit" :label="t('invitations.create')" size="lg" :loading="busy" data-submit />
          </div>
        </form>

        <!-- The link, once: it is not kept anywhere, only its hash. -->
        <div v-if="made" class="mt-5 border-t border-default pt-5" data-invite-link>
          <p class="text-sm font-medium text-highlighted">{{ t('invitations.linkTitle') }}</p>
          <p class="text-sm text-muted">{{ t('invitations.linkText') }}</p>
          <div class="mt-3 flex gap-2">
            <UInput :model-value="made.url" readonly size="lg" class="min-w-0 flex-1" :ui="{ base: 'font-mono text-[0.8125rem]' }" @focus="($event.target as HTMLInputElement).select()" />
            <UButton :label="copied ? t('invitations.copied') : t('invitations.copy')" :icon="copied ? 'i-lucide-check' : 'i-lucide-copy'" color="neutral" variant="outline" size="lg" data-copy @click="copy" />
          </div>
        </div>
      </InfoCard>

      <InfoCard :title="t('invitations.listTitle')" :padded="false">
        <p v-if="!list.length" class="p-4 text-sm text-muted sm:p-5">{{ t('invitations.none') }}</p>
        <ul v-else class="divide-y divide-(--ui-border)">
          <li v-for="item in list" :key="item.id" class="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-5" :data-invitation="item.state">
            <div class="min-w-0 flex-1">
              <p class="truncate text-sm font-medium text-highlighted">{{ item.email || t('invitations.anybody') }}<span v-if="item.note" class="font-normal text-muted"> · {{ item.note }}</span></p>
              <p class="truncate text-sm text-muted">
                {{ t(STATE[item.state]) }}
                <template v-if="item.state === 'open'"> · {{ t('invitations.until', { date: date(item.expiresAt) }) }}</template>
                <template v-else-if="item.state === 'used' && item.usedByEmail"> · {{ t('invitations.usedBy', { email: item.usedByEmail }) }}</template>
              </p>
            </div>
            <UButton v-if="item.state === 'open'" :label="t('invitations.revoke')" color="neutral" variant="ghost" size="sm" data-revoke @click="revoke(item)" />
          </li>
        </ul>
      </InfoCard>
    </div>
  </div>
</template>
