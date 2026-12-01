// The design this template draws a site in: its words, its looks and their parts, for the kit's
// pages, layout and components (useDesign()). The same in the template's own build and in an
// enclosure, where it runs on this template's sites only.
import { defineTemplateDesign } from 'tinyzoo-template-kit/design'
import { looks } from '../../looks'
import { DEFAULT_LANGUAGE, ENTRY_PAGES, wordsOf } from '../utils/site'

export default defineTemplateDesign({
  id: 'accommodation',
  site: { DEFAULT_LANGUAGE, ENTRY_PAGES, wordsOf },
  looks,
  parts: import.meta.glob(['../components/*/*.vue', '!../components/global/*.vue']),
  entry: import.meta.glob('../components/LookEntry.vue'),
})
