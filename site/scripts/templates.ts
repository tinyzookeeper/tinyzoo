// The template gallery's data (the "templates" block): the hosted tinyzoo's templates as the
// account service lists them (cloud/shared/templates.ts), with one picture each.
//
//   pnpm templates
//
// Writes app/lib/hosted-templates.json and copies each template's first look's card picture
// (cloud/public/templates/<id>/<look>-card.webp, 800 × 500) to public/templates/<id>.webp.
// The account service has Czech and English; the German texts are this site's own: they are
// kept from the JSON when the run writes it again, and a template without them is named at
// the end (write them into the JSON by hand). Run it after templates are added or renamed.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { FIELDS, TEMPLATES } from '../../cloud/shared/templates'

const site = join(dirname(fileURLToPath(import.meta.url)), '..')
const cloud = join(site, '../cloud')
const out = join(site, 'app/lib/hosted-templates.json')
const pictures = join(site, 'public/templates')

type L3 = { cs: string; en: string; de: string }
const before = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : { fields: {}, templates: [] }
const oldDe = new Map<string, any>(before.templates.map((t: any) => [t.id, t]))
const missing: string[] = []
const de = (have: string | undefined, what: string) => {
  if (!have) missing.push(what)
  return have ?? ''
}

mkdirSync(pictures, { recursive: true })
// The Basic website runs in an app of its own, not in the hosted pilot's shared app: left out.
const ready = TEMPLATES.filter((t) => t.ready && t.id !== 'basic')
const templates = ready.map((t) => {
  const look = t.looks[0]?.id ?? t.id
  const src = join(cloud, 'public/templates', t.id, `${look}-card.webp`)
  if (!existsSync(src)) throw new Error(`No card picture for ${t.id}: ${src}`)
  copyFileSync(src, join(pictures, `${t.id}.webp`))
  const old = oldDe.get(t.id)
  return {
    id: t.id,
    field: t.field,
    name: { cs: t.name.cs, en: t.name.en, de: de(old?.name?.de, `${t.id}.name`) } satisfies L3,
    description: { cs: t.description.cs, en: t.description.en, de: de(old?.description?.de, `${t.id}.description`) } satisfies L3,
    looks: t.looks.length,
  }
})
const fields = Object.fromEntries(Object.entries(FIELDS)
  .filter(([id]) => ready.some((t) => t.field === id))
  .map(([id, l]) => [id, { cs: l.cs, en: l.en, de: de(before.fields[id]?.de, `fields.${id}`) } satisfies L3]))

writeFileSync(out, `${JSON.stringify({ fields, templates }, null, 2)}\n`)
console.log(`✓ ${templates.length} templates → app/lib/hosted-templates.json, pictures → public/templates/`)
if (missing.length) console.log(`! German missing (write it into the JSON): ${missing.join(', ')}`)
