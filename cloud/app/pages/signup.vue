<script setup lang="ts">
// An account without a website: for somebody who was invited to another person's website and
// came here from its sign-in. A website links a person by a CONFIRMED e-mail only, so after the
// account is made the page waits for the confirmation before it goes back to the website.
definePageMeta({ layout: 'bare' })
const t = useT()
const errorText = useErrorText()
const { locale } = useLocale()
const { account, user, refresh } = useAccount()
const route = useRoute()
// Where sign-up is by invitation (NUXT_SIGNUP=invite) the link of the invitation is the way in:
// its secret is checked here, and sent along with the form. A new person goes on to the templates.
const inviteToken = computed(() => (typeof route.query.invite === 'string' ? route.query.invite.slice(0, 200) : ''))
const byInvite = computed(() => account.value.signupMode === 'invite')
const { fromSite, go, site, loadSite, withNext } = useReturn(byInvite.value && inviteToken.value ? '/new' : '/sites')
useHead({ title: () => t('signup.title') })
await loadSite()

type InviteState = 'none' | 'ok' | 'invalid' | 'used' | 'expired'
const invite = reactive<{ state: InviteState; email: string | null }>({ state: 'none', email: null })
if (byInvite.value && inviteToken.value && !user.value) {
  const fetcher = import.meta.server ? useRequestFetch() : $fetch
  try {
    const res = await fetcher<{ ok: true; email: string | null }>('/api/invitations/check', { query: { token: inviteToken.value } })
    invite.state = 'ok'
    invite.email = res.email
  }
  catch (err: any) {
    const code = String(err?.data?.data?.code ?? '')
    invite.state = code === 'invite.used' ? 'used' : code === 'invite.expired' ? 'expired' : 'invalid'
  }
}
const INVITE_WORDS = { none: 'signup.inviteMissing', ok: 'signup.inviteMissing', invalid: 'signup.inviteInvalid', used: 'signup.inviteUsed', expired: 'signup.inviteExpired' } as const

const form = reactive({ name: '', email: invite.email ?? '', password: '' })
const busy = ref(false)
const error = ref('')
// Signed in and not confirmed yet (just made, or the page was opened again): the waiting step.
const waiting = computed(() => !!user.value && !user.value.emailVerified)
const notYet = ref(false)

async function submit() {
  busy.value = true
  error.value = ''
  try {
    await $fetch('/api/auth/signup', { method: 'POST', body: { name: form.name.trim(), email: form.email.trim(), password: form.password, locale: locale.value, ...(byInvite.value && inviteToken.value ? { invite: inviteToken.value } : {}) } })
    await refresh()
    // Nowhere to go back to: the account's own pages work without the confirmation.
    if (!fromSite.value) await go()
  }
  catch (err) {
    error.value = errorText(err, 'signup.failed')
  }
  finally {
    busy.value = false
  }
}

async function proceed() {
  busy.value = true
  try {
    await refresh()
    notYet.value = !user.value?.emailVerified
    if (!notYet.value) await go()
  }
  finally {
    busy.value = false
  }
}

// The link is usually opened in another tab: go on by itself once the address is confirmed.
let timer: ReturnType<typeof setInterval> | null = null
onMounted(() => {
  timer = setInterval(async () => {
    if (!waiting.value || busy.value) return
    await refresh()
    if (user.value?.emailVerified) await go()
  }, 3000)
})
onBeforeUnmount(() => { if (timer) clearInterval(timer) })
</script>

<template>
  <div>
    <template v-if="waiting && user">
      <div class="text-center" data-signup-confirm>
        <ZAnimal name="bird" class="mx-auto mb-5 h-20 w-auto" />
        <h1 class="z-display text-[1.75rem] leading-tight text-highlighted">{{ t('signup.confirmTitle') }}</h1>
        <p class="z-moment-text mt-1 text-[0.9375rem] text-pretty">{{ t('signup.confirmText', { email: user.email }) }}</p>
      </div>
      <DevMailNote class="mt-6 bg-(--z-surface)!" :url="account.devVerifyUrl" :label="t('verify.open')" />
      <UAlert v-if="notYet" class="mt-4" color="neutral" variant="soft" icon="i-lucide-mail" :description="t('signup.notYet')" />
      <UButton :label="t('signup.continue')" block size="lg" class="mt-6" :loading="busy" trailing-icon="i-lucide-arrow-right" data-continue @click="proceed" />
    </template>

    <!-- By invitation, and this visit has none that works. -->
    <template v-else-if="byInvite && invite.state !== 'ok'">
      <div class="text-center" data-signup-invite-only :data-invite-state="invite.state">
        <ZAnimal name="chick" class="mx-auto mb-5 h-20 w-auto" />
        <h1 class="z-display text-[1.75rem] leading-tight text-highlighted">{{ t('signup.inviteOnlyTitle') }}</h1>
        <p class="z-moment-text mt-1 text-[0.9375rem] text-pretty">{{ t(INVITE_WORDS[invite.state]) }}</p>
      </div>
      <UButton :to="withNext('/login')" :label="t('nav.signIn')" block size="lg" variant="outline" color="neutral" class="mt-8" />
    </template>

    <template v-else-if="account.signupMode === 'closed'">
      <div class="text-center" data-signup-closed>
        <ZAnimal name="chick" class="mx-auto mb-5 h-20 w-auto" />
        <h1 class="z-display text-[1.75rem] leading-tight text-highlighted">{{ t('signup.closedTitle') }}</h1>
        <p class="z-moment-text mt-1 text-[0.9375rem] text-pretty">{{ t('signup.closedText') }}</p>
      </div>
      <UButton :to="withNext('/login')" :label="t('nav.signIn')" block size="lg" variant="outline" color="neutral" class="mt-8" />
    </template>

    <template v-else>
      <div class="mb-8 text-center">
        <ZAnimal name="chick" class="mx-auto mb-5 h-20 w-auto" />
        <h1 class="z-display text-[1.75rem] leading-tight text-highlighted">{{ t('signup.title') }}</h1>
        <p class="z-moment-text mt-1 text-[0.9375rem] text-pretty">{{ site ? t('signup.leadSite', { name: site.name }) : byInvite ? t('signup.leadInvite') : t('signup.lead') }}</p>
      </div>
      <form method="post" class="flex flex-col gap-4" @submit.prevent="submit">
        <UFormField :label="t('auth.name')" name="name">
          <UInput v-model="form.name" size="lg" autocomplete="name" maxlength="100" required autofocus class="w-full" data-field-name />
        </UFormField>
        <UFormField :label="t('auth.email')" name="email">
          <UInput v-model="form.email" type="email" size="lg" autocomplete="username" required :readonly="!!invite.email" class="w-full" data-field-email />
          <template v-if="invite.email" #help>{{ t('signup.inviteEmail') }}</template>
        </UFormField>
        <UFormField :label="t('auth.password')" name="password" :help="t('auth.passwordHelp')">
          <UInput v-model="form.password" type="password" size="lg" autocomplete="new-password" minlength="10" maxlength="200" required class="w-full" data-field-password />
        </UFormField>
        <UAlert v-if="error" color="error" variant="soft" icon="i-lucide-circle-alert" :description="error" />
        <UButton type="submit" :label="t('signup.submit')" block size="lg" :loading="busy" data-submit />
      </form>
      <p class="z-moment-text mt-6 text-center text-sm">
        {{ t('signup.haveAccount') }}
        <NuxtLink :to="withNext('/login')" class="font-medium text-highlighted underline decoration-(--ui-border-accented) underline-offset-4">{{ t('nav.signIn') }}</NuxtLink>
      </p>
    </template>
  </div>
</template>
