<script setup lang="ts">
import type { CmsRoleChoice } from '../utils/cmsRoles'

// "Connect an AI assistant" on the account page: the site's MCP address, what signing in from an
// assistant means (you as yourself, never more than your role, revoked under Access tokens), and
// how each common client adds it: a link where the client documents one (Cursor, VS Code), else
// its steps or a command to copy (app/utils/cmsMcpClients.ts).
const props = defineProps<{
  /** The MCP server's address, as its OAuth documents name it. */
  address: string
  /** The person's role (null: a role the site no longer has). */
  role: CmsRoleChoice | null
  /** The collections and globals the person can open, in the admin's order. */
  areas: { name: string; label: unknown; kind: string }[]
}>()

const { t, tl, locale, entityLabel } = useCmsI18n()
const { productName } = useCmsAdminBrand()
const toast = useToast()

const name = computed(() => cmsMcpServerName(props.address))
const setup = computed(() => cmsMcpClientSetup(props.address, name.value))
const reachable = computed(() => cmsMcpReachableFromCloud(props.address))
const host = computed(() => {
  try {
    return new URL(props.address).host
  }
  catch {
    return props.address
  }
})

// What the role lets an assistant do at most, in the Team page's words (cmsRoles.ts). People and the
// team are never a token's, so "Manages people" is left out and said once after.
const BUILT_IN = ['admin', 'editor', 'author'] as const
const roleName = computed(() => {
  const r = props.role
  if (!r) return ''
  return (BUILT_IN as readonly string[]).includes(r.name) ? t(`roles.${r.name as typeof BUILT_IN[number]}.name`) : tl(r.label as any, r.name)
})
const roleSummary = computed(() => {
  const r = props.role
  if (!r) return ''
  const label = (area: string) => {
    const a = props.areas.find((x) => x.name === area)
    return a ? entityLabel(a as any) : area
  }
  return cmsRoleSentence({ ...r, manage: false }, props.areas.map((a) => a.name), { t: t as any, locale: locale.value, label, max: 3 })
})

interface Snippet { id: string; label?: string; code: string; after?: string }
interface Client {
  value: string
  label: string
  hint: string
  steps: string[]
  link?: { label: string; href: string }
  snippets: Snippet[]
  notes: string[]
  /** Connects from the vendor's cloud: needs a site on the public internet. */
  cloud?: boolean
}
const clients = computed<Client[]>(() => [
  {
    value: 'claude', label: 'Claude', hint: t('account.assistant.claude.hint'), cloud: true,
    steps: [t('account.assistant.claude.step1'), t('account.assistant.claude.step2'), t('account.assistant.claude.step3')],
    snippets: [], notes: [t('account.assistant.claude.team')],
  },
  {
    value: 'claude-code', label: 'Claude Code', hint: t('account.assistant.claudeCode.hint'),
    steps: [t('account.assistant.claudeCode.step1')],
    snippets: [
      { id: 'claude-code-command', code: setup.value.claudeCodeCommand, after: t('account.assistant.claudeCode.step2', { name: name.value }) },
      { id: 'claude-code-json', label: t('account.assistant.claudeCode.jsonLabel'), code: setup.value.claudeCodeJson },
    ],
    notes: [],
  },
  {
    value: 'chatgpt', label: 'ChatGPT', hint: t('account.assistant.chatgpt.hint'), cloud: true,
    steps: [t('account.assistant.chatgpt.step1'), t('account.assistant.chatgpt.step2'), t('account.assistant.chatgpt.step3')],
    snippets: [], notes: [t('account.assistant.chatgpt.plans')],
  },
  {
    value: 'cursor', label: 'Cursor', hint: t('account.assistant.oneClick'),
    link: { label: t('account.assistant.cursor.button'), href: setup.value.cursorLink },
    steps: [t('account.assistant.cursor.step')],
    snippets: [{ id: 'cursor-json', label: t('account.assistant.cursor.jsonLabel'), code: setup.value.cursorJson }],
    notes: [],
  },
  {
    value: 'vscode', label: 'VS Code', hint: t('account.assistant.oneClick'),
    link: { label: t('account.assistant.vscode.button'), href: setup.value.vscodeLink },
    steps: [t('account.assistant.vscode.step')],
    snippets: [{ id: 'vscode-json', label: t('account.assistant.vscode.jsonLabel'), code: setup.value.vscodeJson }],
    notes: [],
  },
  {
    value: 'other', label: t('account.assistant.other.label'), hint: t('account.assistant.other.hint'),
    steps: [t('account.assistant.other.body')],
    snippets: [], notes: [t('account.assistant.other.token')],
  },
])
const items = computed(() => clients.value.map((c) => ({ value: c.value, label: c.label, client: c })))

/** A message with `code` in backticks (a command, a file), as text and code parts. */
const inline = (text: string) => text.split(/`([^`]+)`/).map((part, i) => ({ part, code: i % 2 === 1 })).filter((x) => x.part)

const copied = ref<string | null>(null)
let copiedTimer: ReturnType<typeof setTimeout> | undefined
async function copy(id: string, value: string) {
  try {
    await navigator.clipboard.writeText(value)
    copied.value = id
    clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => { copied.value = null }, 2000)
  }
  catch {
    toast.add({ title: t('account.tokens.copyFailed'), color: 'warning', icon: 'i-lucide-clipboard-x' })
  }
}
onBeforeUnmount(() => clearTimeout(copiedTimer))
</script>

<template>
  <section class="cms-section" aria-labelledby="account-assistant" data-cms-assistant>
    <header class="cms-section__head">
      <span class="cms-section__tile"><UIcon name="i-lucide-sparkles" class="size-4" /></span>
      <div class="min-w-0 flex-1">
        <h2 id="account-assistant" class="cms-section__title">{{ t('account.assistant.title') }}</h2>
        <p class="text-sm text-muted text-pretty">{{ t('account.assistant.description', { site: productName }) }}</p>
      </div>
    </header>
    <div class="cms-section__fields">
      <UFormField :label="t('account.assistant.address')" name="mcpAddress">
        <UInput :model-value="address" readonly class="w-full font-mono" :ui="{ trailing: 'pe-1' }" data-cms-mcp-address>
          <template #trailing>
            <UButton
              color="neutral" variant="link" size="sm" :icon="copied === 'address' ? 'i-lucide-check' : 'i-lucide-copy'"
              :aria-label="t('account.assistant.copyAddress')" @click="copy('address', address)"
            />
          </template>
        </UInput>
      </UFormField>

      <!-- what signing in from an assistant means: you, at most your role, revoked below -->
      <ul class="space-y-2.5 text-sm text-toned">
        <li class="flex items-start gap-2.5">
          <UIcon name="i-lucide-log-in" class="mt-0.5 size-4 shrink-0 text-muted" aria-hidden="true" />
          <span class="text-pretty">{{ t('account.assistant.signIn') }}</span>
        </li>
        <li v-if="role" class="flex items-start gap-2.5" data-cms-assistant-role>
          <UIcon name="i-lucide-shield-check" class="mt-0.5 size-4 shrink-0 text-muted" aria-hidden="true" />
          <span class="text-pretty">{{ t('account.assistant.roleLimit', { role: roleName, summary: roleSummary }) }} {{ t('account.assistant.adminOnly') }}</span>
        </li>
        <li class="flex items-start gap-2.5">
          <UIcon name="i-lucide-unplug" class="mt-0.5 size-4 shrink-0 text-muted" aria-hidden="true" />
          <span class="text-pretty">{{ t('account.assistant.revoke') }}</span>
        </li>
      </ul>

      <div>
        <h3 class="mb-2 text-sm font-medium text-highlighted">{{ t('account.assistant.pick') }}</h3>
        <UAccordion
          :items="items" type="single" collapsible
          :ui="{ root: 'rounded-lg border border-default', item: 'border-default px-3', trigger: 'py-3 gap-2.5', label: 'font-medium', body: 'pb-4 pt-0 text-sm' }"
        >
          <template #trailing="{ item, open }">
            <span class="ms-auto truncate text-xs font-normal text-muted">{{ item.client.hint }}</span>
            <UIcon name="i-lucide-chevron-down" class="size-4 shrink-0 text-dimmed transition-transform duration-200" :class="open ? 'rotate-180' : ''" aria-hidden="true" />
          </template>
          <template #body="{ item }">
            <div class="space-y-3" :data-cms-assistant-client="item.client.value">
              <UAlert
                v-if="item.client.cloud && !reachable" color="warning" variant="subtle" icon="i-lucide-cloud-off"
                :description="t('account.assistant.notReachable', { host })" data-cms-assistant-unreachable
              />
              <div v-if="item.client.link">
                <UButton :to="item.client.link.href" external icon="i-lucide-external-link" :data-cms-assistant-link="item.client.value">{{ item.client.link.label }}</UButton>
              </div>
              <ol v-if="item.client.steps.length > 1" class="list-decimal space-y-1.5 ps-5 text-toned marker:text-muted">
                <li v-for="step in item.client.steps" :key="step" class="text-pretty">{{ step }}</li>
              </ol>
              <p v-else-if="item.client.steps.length" class="text-toned text-pretty">{{ item.client.steps[0] }}</p>
              <div v-if="item.client.cloud">
                <UButton
                  color="neutral" variant="outline" size="sm" :icon="copied === `${item.client.value}-address` ? 'i-lucide-check' : 'i-lucide-copy'"
                  @click="copy(`${item.client.value}-address`, address)"
                >{{ copied === `${item.client.value}-address` ? t('account.assistant.copied') : t('account.assistant.copyAddress') }}</UButton>
              </div>
              <div v-for="s in item.client.snippets" :key="s.id" class="space-y-1.5">
                <p v-if="s.label" class="text-toned text-pretty"><template v-for="(x, i) in inline(s.label)" :key="i"><code v-if="x.code" class="rounded bg-elevated px-1 py-px font-mono text-[0.85em] text-highlighted [overflow-wrap:anywhere]">{{ x.part }}</code><template v-else>{{ x.part }}</template></template></p>
                <div class="relative rounded-lg bg-elevated">
                  <pre class="whitespace-pre-wrap p-3 pe-12 font-mono text-xs leading-relaxed text-highlighted [overflow-wrap:anywhere]" :data-cms-assistant-snippet="s.id"><code>{{ s.code }}</code></pre>
                  <UButton
                    class="absolute end-1.5 top-1.5" color="neutral" variant="ghost" size="sm"
                    :icon="copied === s.id ? 'i-lucide-check' : 'i-lucide-copy'" :aria-label="copied === s.id ? t('account.assistant.copied') : t('account.assistant.copy')"
                    @click="copy(s.id, s.code)"
                  />
                </div>
                <p v-if="s.after" class="pt-1.5 text-toned text-pretty"><template v-for="(x, i) in inline(s.after)" :key="i"><code v-if="x.code" class="rounded bg-elevated px-1 py-px font-mono text-[0.85em] text-highlighted [overflow-wrap:anywhere]">{{ x.part }}</code><template v-else>{{ x.part }}</template></template></p>
              </div>
              <p v-for="note in item.client.notes" :key="note" class="text-muted text-pretty">{{ note }}</p>
            </div>
          </template>
        </UAccordion>
      </div>
    </div>
  </section>
</template>

