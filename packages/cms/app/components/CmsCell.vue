<script setup lang="ts">
// List-cell dispatcher. Same precedence as CmsField but for the `cell` slot:
//   app.config `cms.fields[type].cell` → a plugin's renderer for the type → field.ui.cell → CmsCellText
import { fieldsOn } from '../../shared/plugin-sites'

const props = defineProps<{ field: any; row: any; entity: string }>()

const appConfig = useAppConfig()
const pluginFields = fieldsOn((useRuntimeConfig().public.cmsPlugins as any)?.fields as Record<string, { cell?: string; plugin: string }> | undefined, useCmsPluginsOn().value)
const component = computed(() => {
  const override = (appConfig.cms as any)?.fields?.[props.field.type]?.cell ?? pluginFields?.[props.field.type]?.cell
  return resolveComponent(override || props.field.ui?.cell || 'CmsCellText')
})
</script>

<template>
  <component :is="component" :field="field" :row="row" :entity="entity" />
</template>
