// Fill the website with its content through the admin API (the same way an editor
// would): pages, updates, plans, menus, settings and the videos.
//
//   SEED_URL=http://localhost:3000 SEED_EMAIL=… SEED_PASSWORD=… pnpm seed
//
// On an empty site it creates the first administrator with these details. Run it
// once on a fresh database; it does not delete anything. Of the plans (seed/plans.mjs)
// it adds the ones the site is missing; `pnpm seed:plans` adds just those.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { seedPlans } from '../seed/plans.mjs'
import news from '../seed/news.mjs'

const base = (process.env.SEED_URL ?? 'http://localhost:3000').replace(/\/+$/, '')
const email = process.env.SEED_EMAIL ?? 'admin@example.com'
const password = process.env.SEED_PASSWORD
if (!password) { console.error('Set SEED_PASSWORD (and SEED_EMAIL) for the administrator.'); process.exit(2) }
const MEDIA = join(dirname(fileURLToPath(import.meta.url)), '../seed/media')

let cookie = ''
async function req(method, path, body) {
  const headers = { accept: 'application/json', origin: base }
  if (cookie) headers.cookie = cookie
  let payload
  if (body instanceof FormData) payload = body
  else if (body !== undefined) { headers['content-type'] = 'application/json'; payload = JSON.stringify(body) }
  let res = await fetch(base + path, { method, headers, body: payload, redirect: 'manual' })
  // The admin API allows a site's account so many uploads a minute (cms.storage.uploadRatePerMin):
  // a full seed has more than that, so wait the time it names and send the same request again.
  for (let tries = 0; res.status === 429 && tries < 5; tries++) {
    const wait = Math.min(65, Number(res.headers.get('retry-after')) || 20)
    console.log(`… the upload limit: waiting ${wait} s`)
    await new Promise((r) => setTimeout(r, wait * 1000))
    res = await fetch(base + path, { method, headers, body: payload, redirect: 'manual' })
  }
  const set = res.headers.getSetCookie(); if (set.length) cookie = set.map((c) => c.split(';')[0]).join('; ')
  const text = await res.text(); let json = text; try { json = JSON.parse(text) } catch {}
  if (res.status >= 300) throw new Error(`${method} ${path} → ${res.status} ${JSON.stringify(json).slice(0, 400)}`)
  return json
}
const id = () => Math.random().toString(36).slice(2, 10)
const item = (fields) => ({ id: id(), type: 'item', ...fields })
const p = (...parts) => ({ type: 'paragraph', content: parts.map((t) => (typeof t === 'string' ? { type: 'text', text: t } : t)) })
const h2 = (text) => ({ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text }] })
const ul = (...items) => ({ type: 'bulletList', content: items.map((t) => ({ type: 'listItem', content: [p(t)] })) })
const doc = (...content) => ({ type: 'doc', content })
// A link inside a paragraph: p('See ', a('the guide', '/en/docs/editors'), '.')
const a = (text, href) => ({ type: 'text', text, marks: [{ type: 'link', attrs: { href } }] })

// ── sign in (or set up the first administrator) ──
for (let i = 0; i < 60; i++) { try { if ((await fetch(`${base}/admin/login`)).ok) break } catch {} await new Promise((r) => setTimeout(r, 500)) }
const status = await req('GET', '/api/cms/_auth/status').catch(() => null)
// A production site asks for its setup code (NUXT_CMS_AUTH_SETUP_TOKEN) before the first account.
if (status?.needsSetup) await req('POST', '/api/cms/_auth/setup', { name: 'tinyzoo', email, password, token: process.env.SEED_SETUP_TOKEN || undefined })
else await req('POST', '/api/cms/_auth/login', { email, password })

async function upload(file, mime) {
  const fd = new FormData()
  fd.append('file', new Blob([readFileSync(join(MEDIA, file))], { type: mime }), file)
  fd.append('library', '1')
  return req('POST', '/api/cms/_media', fd)
}
const video = {}
for (const v of ['link', 'form', 'duplicate', 'menu', 'roles', 'translate']) video[v] = (await upload(`${v}.mp4`, 'video/mp4')).id
// The same clips recorded in the English and German admin (<clip>.<lang>.mp4), for those pages.
const videoIn = { cs: video }
for (const lang of ['en', 'de']) {
  videoIn[lang] = {}
  for (const v of Object.keys(video)) {
    videoIn[lang][v] = existsSync(join(MEDIA, `${v}.${lang}.mp4`)) ? (await upload(`${v}.${lang}.mp4`, 'video/mp4')).id : video[v]
  }
}
// Illustrations (generated for tinyzoo, no client data): covers, pictures in text, sharing.
const img = {}
for (const i of ['blocks', 'forms', 'links', 'testing', 'collab', 'preview', 'schedule', 'desk', 'search', 'roles', 'languages', 'create', 'assistant', 'robots', 'custom-types', 'on-page', 'emails', 'templates']) img[i] = await upload(`${i}.jpg`, 'image/jpeg')
// Screenshots of the admin in the news posts, one per language where it differs (<name>.<lang>.jpg,
// Czech without the suffix; a language without its own file shows the Czech one). Uploaded once each.
const shotCache = new Map()
const shot = async (name, lang) => {
  const file = lang !== 'cs' && existsSync(join(MEDIA, `${name}.${lang}.jpg`)) ? `${name}.${lang}.jpg` : `${name}.jpg`
  if (!existsSync(join(MEDIA, file))) return null
  if (!shotCache.has(file)) shotCache.set(file, await upload(file, 'image/jpeg'))
  return shotCache.get(file)
}
const picture = (m, alt) => ({ type: 'image', attrs: { src: m.url, mediaId: m.id, alt } })

// ── pages ──
// Created entries by their Czech address, so the translations below can find them.
const created = { page: {}, news: {} }
const page = async (title, slug, sections, extra = {}) => {
  const res = await req('POST', '/api/cms/page', { title, slug, status: 'published', sections, ...extra })
  created.page[slug] = (res.row ?? res).id
}

await page('Úvod', 'home', [
  {
    id: id(), type: 'hero', eyebrow: null,
    // Další možnosti: „Váš web. Úpravy v klidu.“ / „Místo, kde se staráte o svůj web.“ / „Pište, skládejte, zveřejňujte.“
    heading: 'Ať se vám web dobře upravuje.',
    text: 'Vyberte si šablonu a za pár minut máte vlastní web s administrací. Texty i fotky měníte přímo na stránce – tak, jak je uvidí návštěvníci.\nPotřebujete web na míru? Postavíme ho s vámi a tinyzoo k němu dostanete také.',
    primaryLabel: 'Vybrat šablonu', primaryUrl: '/sablony',
    secondaryLabel: 'Vyzkoušet administraci', secondaryUrl: '/demo',
    video: video.link, image: null,
  },
  {
    id: id(), type: 'features', eyebrow: null,
    heading: 'Všechno potřebné máte po ruce.',
    text: 'Upravte stránku, napište novinku nebo se podívejte, kdo váš web čte. Administrace je česky, anglicky i německy a dobře se v ní pracuje i na telefonu.',
    items: [
      item({ title: 'Úpravy přímo na stránce', text: 'Klikněte na nadpis, ceník nebo otevírací dobu a pište rovnou na stránce. Části přesunete, zkopírujete nebo smažete na místě a krok zpět je vždy po ruce.', animal: 'elephant' }),
      item({ title: 'Vlastní typy obsahu', text: 'Kurzy, pobočky nebo reference si v administraci založíte sami. Vyberete pole, která potřebujete, a obsah hned ukážete na stránce.', animal: 'turtle' }),
      item({ title: 'Kdo web čte', text: 'Návštěvnost uvidíte přímo v administraci, bez cookies a bez dalšího nástroje. Přehled v pár větách ukáže lidi i to, kolik stránek otevřeli asistenti AI.', animal: 'owl' }),
      item({ title: 'Texty, obrázky a odkazy', text: 'Pište s nadpisy i seznamy. K obrázku doplňte popis a určete, co má zůstat vidět při ořezu. Odkaz najdete podle názvu stránky.', animal: 'bunny' }),
      item({ title: 'Stránka podle vašich potřeb', text: 'Vyberte hotové části stránky – třeba karty, otázky a odpovědi nebo video. Náhled vidíte vedle, i v zobrazení pro telefon.', animal: 'bird' }),
      item({ title: 'Společně v jednom článku', text: 'Pište ve stejném článku s kolegou. Vidíte, kde druhý právě píše, a vaše změny se navzájem nepřepíšou.', animal: 'octopus' }),
      item({ title: 'Zveřejníte, až budete připraveni', text: 'Článek můžete zveřejnit hned nebo vybrat den a čas. Historie verzí vám dovolí vrátit se ke starší podobě.', animal: 'frog' }),
      item({ title: 'Zprávy z webu pohromadě', text: 'Formuláře mají ochranu proti spamu a zprávy zůstávají v administraci. Upozornění přijde e-mailem s vaším logem a barvami a na zprávu odpovíte jedním kliknutím.', animal: 'fox' }),
      item({ title: 'Váš asistent AI pomůže', text: 'Připojte k webu Claude, ChatGPT nebo jiného asistenta – třeba na přípravu novinky nebo kontrolu textů. Přihlásí se vaším účtem a smí jen to, co mu dovolíte.', animal: 'whale' }),
    ],
  },
  {
    id: id(), type: 'templates', eyebrow: 'Šablony',
    heading: 'Web ze šablony, s administrací od prvního dne.',
    text: 'Pro kavárnu, kadeřnictví, řemeslníka, ordinaci, fotografa i sportovní klub. Každá šablona má ukázkový obsah, který přepíšete svým, a většina i dva nebo tři vzhledy na výběr.',
    buttonLabel: 'Chci pozvánku', buttonUrl: '/sablony#pozvanka',
  },
  {
    id: id(), type: 'showcase', eyebrow: null,
    heading: 'Čtyři drobné úkoly z běžného dne.',
    text: 'Krátká videa ukazují práci přímo v administraci. Stejné úpravy si pak můžete vyzkoušet sami.',
    items: [
      item({ title: 'Vložte odkaz podle názvu stránky', text: 'Označíte slova v textu a vyhledáte cílovou stránku. Její adresu nemusíte kopírovat.', video: video.link }),
      item({ title: 'Přečtěte si zprávu z webu', text: 'Návštěvník vyplní formulář a zpráva se objeví v administraci. E-mail vás upozorní, že přišla.', video: video.form }),
      item({ title: 'Upravte článek nebo začněte kopií', text: 'Projděte si seznam článků, otevřete jeden z nich a upravte ho. Nový článek můžete založit i jako kopii stávajícího.', video: video.duplicate }),
      item({ title: 'Přidejte druhou úroveň menu', text: 'Zařadíte stránku pod jinou položku. Na webu ji pak návštěvníci najdou v rozbalovacím menu.', video: video.menu }),
    ],
  },
  {
    id: id(), type: 'steps', eyebrow: null,
    heading: 'Web na míru: od společného zadání k vašemu článku.',
    items: [
      item({ title: 'Společně připravíme web', text: 'Projdeme si, co má váš web umět a jaký obsah na něm budete měnit. Podle toho ho pro vás postavíme.' }),
      item({ title: 'Dostanete svou administraci', text: 'V tinyzoo najdete stránky, články i knihovnu obrázků. Tady se budete o obsah svého webu starat.' }),
      item({ title: 'Píšete a sledujete náhled', text: 'Doplňte text a obrázky nebo poskládejte stránku z hotových částí. V náhledu si ji prohlédnete ještě před zveřejněním.' }),
      item({ title: 'Zveřejníte ve svůj čas', text: 'Doplňte případné chybějící údaje a zveřejněte hotový obsah. Nebo zvolte den a čas, kdy se má na webu objevit.' }),
    ],
  },
  {
    id: id(), type: 'cta', heading: 'Zkuste si upravit vlastní článek.',
    text: 'V ukázkové administraci můžete zkoušet bez obav – každou noc ji obnovujeme. Chcete rovnou vlastní web ze šablony? Řekněte si o pozvánku.',
    primaryLabel: 'Otevřít ukázku', primaryUrl: '/demo', secondaryLabel: 'Chci pozvánku', secondaryUrl: '/sablony#pozvanka', animal: 'fox',
  },
  {
    id: id(), type: 'faq', heading: 'Než se pustíte do úprav',
    text: 'Pár odpovědí na to, co vás možná napadlo.',
    items: [
      item({ question: 'Potřebuji nejdřív školení?', answer: 'Ukázku si můžete otevřít a zkusit první článek rovnou. Na stránce s ukázkou najdete pár konkrétních úkolů. Pokud se někde ztratíte, napište nám.' }),
      item({ question: 'Můžu při zkoušení něco pokazit?', answer: 'Ukázková administrace je tu na zkoušení. Každou noc ji vrátíme do výchozího stavu, takže nic nemůžete trvale pokazit. Ani vaše úpravy v ní nezůstanou. Na vlastním webu si rozepsaný obsah můžete nejdřív prohlédnout v náhledu.' }),
      item({ question: 'Co když stejný článek upravujeme dva?', answer: 'Můžete v něm psát současně. Každý vidí, kde právě píše druhý, a změny se navzájem nepřepíšou.' }),
      item({ question: 'Můžu se vrátit ke starší verzi?', answer: 'Ano. V historii verzí se kdykoli vrátíte k dřívější podobě obsahu. Při úpravách přímo na stránce máte navíc krok zpět a vpřed.' }),
      item({ question: 'Jak rychle najdu starší článek?', answer: 'Stiskněte ⌘K (ve Windows Ctrl+K) nebo klikněte na Hledat a napište kterékoli slovo z článku. Vyhledávání najde i koncepty a poradí si s překlepem.' }),
      item({ question: 'Funguje administrace na telefonu?', answer: 'Ano. Texty a stránky upravíte i přímo na telefonu – náhled otevřete jedním klepnutím vedle tlačítka Uložit a změny na něm rovnou uložíte.' }),
      item({ question: 'Je tinyzoo hotové? Můžu ho už zkusit?', answer: 'Ano. Ukázka je otevřená všem a každou noc se obnovuje. tinyzoo už spravuje weby našich klientů a má přes 4 000 automatických testů. Web ze šablony si můžete vyzkoušet v pilotu, do kterého zveme postupně.' }),
      item({ question: 'Co když potřebuji něco navíc?', answer: 'Hodně si přidáte sami – vlastní typy obsahu, jako jsou kurzy, ceníky nebo reference, založíte přímo v administraci a ukážete je na stránce. Co šablona neumí, s vámi probereme a postavíme na míru.' }),
      item({ question: 'Jak se dostanu k webu ze šablony?', answer: 'Na stránce Šablony vyplňte krátký formulář. Pozvánky posíláme postupně e-mailem. S pozvánkou si vyberete šablonu, pojmenujete web a dostanete adresu jako vase-jmeno.tinyzoo.site.' }),
      item({ question: 'Potřebuji kvůli návštěvnosti lištu s cookies?', answer: 'Ne. Návštěvnost ve výchozím nastavení počítáme bez cookies, takže jen kvůli ní lištu nepotřebujete. Pokud web lištu s cookies používá, statistiky se volbě návštěvníka přizpůsobí.' }),
    ],
  },
], { metaDescription: 'tinyzoo je administrace pro váš web. Upravujte texty přímo na stránce, pište novinky a sledujte návštěvnost. Vyberte si šablonu, nebo vám web postavíme.' })

await page('Plány', 'plany', [
  {
    id: id(), type: 'roadmap', eyebrow: null,
    heading: 'Co je hotové a co chystáme.',
    text: 'Vaše zkušenosti s ukázkou i s úpravami webu nám pomáhají určit, co přijde na řadu.',
    note: 'Napište nám, co vám při správě webu zabírá nejvíc času.',
  },
  {
    id: id(), type: 'cta', heading: 'Co by pomohlo vám?',
    text: 'Zkuste si ukázku tinyzoo nebo nám napište, co při úpravách webu potřebujete. Vaše zkušenost nám pomůže vybrat další kroky.',
    primaryLabel: 'Vyzkoušet ukázku', primaryUrl: '/demo', secondaryLabel: 'Napsat nám', secondaryUrl: '/zpetna-vazba', animal: 'fox',
  },
], { metaDescription: 'Co tinyzoo umí, na čem právě pracujeme a co přijde dál.' })

// The plans the roadmap block lists (the Plan collection), in all three languages.
await seedPlans(req)

await page('Vyzkoušejte administraci', 'demo', [{
  id: id(), type: 'demo', heading: 'Zkuste si upravit web.',
  text: 'Ukázka je otevřená všem. Přihlaste se pomocí údajů na této stránce a pusťte se do úprav. Každou noc ji obnovujeme, takže nic nemůžete trvale pokazit. Vaše práce tu ale nezůstane. Tady je pár úkolů na začátek.',
  tips: [
    item({ text: 'Napište krátkou novinku s nadpisem a seznamem. Přidejte obrázek, jeho popis a vyberte část, která má zůstat vidět při ořezu.' }),
    item({ text: 'Označte několik slov a vložte odkaz. Cílovou stránku vyhledejte podle jejího názvu.' }),
    item({ text: 'Přidejte na stránku hotovou část a přesuňte ji přetažením. Prohlédněte si náhled i v zobrazení pro telefon.' }),
    item({ text: 'Připravte článek a naplánujte jeho zveřejnění na zítřejší ráno.' }),
    item({ text: 'Otevřete stejný článek ve dvou oknech. Pište střídavě v obou a sledujte, kde se změny objevují.' }),
    item({ text: 'Najděte zprávy z webového formuláře a stáhněte si je jako tabulku pro Excel.' }),
    item({ text: 'Otevřete úvodní stránku a klikněte do nadpisu přímo v náhledu. Přepište ho, přesuňte jednu část níž a vraťte to krokem zpět.' }),
    item({ text: 'Podívejte se na Návštěvnost a přepněte mezi jednoduchým a podrobným přehledem.' }),
  ],
}], { metaDescription: 'Vyzkoušejte českou administraci tinyzoo. Napište novinku, upravte stránku a prohlédněte si náhled. Ukázku každou noc obnovujeme.' })

await page('Zpětná vazba', 'zpetna-vazba', [{
  id: id(), type: 'feedback', heading: 'Jak se vám v tinyzoo pracovalo?',
  text: 'Napište nám, co vám šlo snadno, kde jste se zarazili nebo co vám chybělo. Pomůže i drobný postřeh z jednoho úkolu. Podle vašich zkušeností vybíráme, co zlepšit dál.',
}], { metaDescription: 'Zkusili jste tinyzoo? Napište nám, co se vám při úpravách webu dařilo a kde jste se zarazili.' })

// ── for developers: the same product from the code side ──
const configCode = `import { defineEntity, f } from 'tinyzoo'

// Pole pro editora, typovaný obsah pro web.
export const News = defineEntity('news', {
  label: { cs: 'Aktuality', en: 'News' },
  titleField: 'title',
  fields: {
    title: f.text({ required: true }).localized(),
    slug: f.slug({ from: 'title', unique: true }),
    cover: f.media({ accept: 'image/*' }),
    body: f.richtext(),
  },
  content: { public: true, path: '/aktuality/:slug' },
})`
const pageCode = `<script setup lang="ts">
import { createClient } from '~/lib/cms-content'

const cms = createClient({ baseUrl: useRequestURL().origin })
const slug = String(useRoute().params.slug)
// news má typ News, odvozený z cms.config.ts
const { data: news } = await useAsyncData(\`news:\${slug}\`, () => cms.news.get(slug))
</script>

<template>
  <h1>{{ news?.title }}</h1>
  <CmsImage :media="news?.cover" />
  <CmsContent :doc="news?.body" />
</template>`

await page('Pro vývojáře', 'pro-vyvojare', [
  {
    id: id(), type: 'hero', eyebrow: null,
    // Další možnosti: „Ať se v Nuxtu dobře pracuje i s obsahem.“ / „Web v Nuxtu, včetně správy obsahu.“ / „Od modelu obsahu k české administraci.“
    heading: 'Správa obsahu přímo v Nuxtu.',
    text: 'Klientské weby stavíme v Nuxtu. K webu patří i místo, kde se klient stará o obsah. Proto vyvíjíme tinyzoo: CMS s modelem v TypeScriptu a českou administrací.\nWeb i správa obsahu běží v jedné aplikaci. Jeden projekt, jeden deploy.',
    primaryLabel: 'Vyzkoušet administraci', primaryUrl: '/demo',
    secondaryLabel: 'Co chystáme', secondaryUrl: '/plany',
    video: video.duplicate, image: null,
  },
  {
    id: id(), type: 'code', eyebrow: null,
    heading: 'Začněte obsahem, který web potřebuje.',
    text: 'V cms.config.ts popíšete články, bloky stránek i formuláře. Z modelu vznikne administrace. Přes generovaný klientský soubor se typy dostanou až do Vue šablon. tinyzoo je Nuxt layer a modul, který běží přímo ve vaší aplikaci.',
    files: [item({ name: 'cms.config.ts', code: configCode }), item({ name: 'pages/aktuality/[slug].vue', code: pageCode })],
    chips: 'defineEntity(), defineBlock(), definePages(), defineForm(), f.list()',
  },
  {
    id: id(), type: 'steps', eyebrow: null,
    heading: 'Od prvního příkazu ke správě obsahu.',
    items: [
      item({ title: 'Založte projekt', text: 'Příkaz pnpm create tinyzoo se zeptá na jazyky, části webu a ukázkový obsah a připraví základ projektu. Dál stavíte web v Nuxtu.', command: 'pnpm create tinyzoo' }),
      item({ title: 'Popište obsah', text: 'Do cms.config.ts zapište, jaký obsah bude klient upravovat. Z modelu se vygeneruje jeho administrace.', command: 'pnpm db:generate' }),
      item({ title: 'Nasaďte aplikaci', text: 'tinyzoo používá Node a Postgres. My nasazujeme přes Pushbase. Web i administraci nasadíte společně.', command: 'pnpm build' }),
      item({ title: 'Projděte web s klientem', text: 'Společně si vyzkoušejte úpravy obsahu, živý náhled a plánování zveřejnění. Je to příležitost zjistit, jak se klientovi s připraveným obsahem pracuje.' }),
    ],
  },
  {
    id: id(), type: 'faq', heading: 'Otázky vývojářů',
    items: [
      item({ question: 'Co už je součástí tinyzoo?', answer: 'Stránky z bloků, seznamy uvnitř bloků a formuláře s ochranou proti spamu. Dále menu s podpoložkami, přesměrování, SEO pole, sitemapu, lištu s cookies a překlady. Knihovna médií připraví menší velikosti obrázků hned po nahrání. Při úpravách je k dispozici úprava přímo v náhledu, společné psaní v reálném čase, plánování zveřejnění a historie verzí. Návštěvníci webu i editoři mohou obsah prohledávat a vyhledávání si poradí i s překlepy. Obsah běžícího webu stáhnete příkazem tinyzoo pull, nový web naplníte přes tinyzoo push a celý web zazálohujete příkazem tinyzoo backup. Každá stránka má kopii v Markdownu pro nástroje AI a web má llms.txt.' }),
      item({ question: 'Co když potřebujeme něco navíc?', answer: 'Jednodušší seznamy si klient založí sám jako vlastní typy obsahu a příkaz tinyzoo model je uloží i do kódu. Větší funkce píšeme jako moduly. Řekněte nám, co váš web potřebuje.' }),
      item({ question: 'Jak se dostaneme k obsahu?', answer: 'Obsah je uložený v běžných tabulkách Postgresu. K dispozici je také obsahové API popsané v OpenAPI. Ve Vue šablonách pracujete s typy z generovaného klientského souboru. Každý web má i server MCP – asistent AI se k němu přihlásí přes OAuth s právy člověka, který ho připojil.' }),
      item({ question: 'Kdo se stará o údržbu?', answer: 'Vývoj i opravy zajišťujeme sami. Napříč weby aktualizujeme jeden balíček a všechny weby hlídá Keeper – každou minutu ověří, že běží, a ukáže jejich verzi tinyzoo. tinyzoo má přes 4 000 automatických testů a už spravuje weby našich klientů.' }),
    ],
  },
  {
    id: id(), type: 'cta', heading: 'Podívejte se na web očima editora.',
    text: 'Zkuste si upravit článek a prohlédnout náhled. Pak nám napište, jak se vám pracovalo a co byste pro svůj web potřebovali.',
    primaryLabel: 'Vyzkoušet administraci', primaryUrl: '/demo', secondaryLabel: 'Napsat nám postřehy', secondaryUrl: '/zpetna-vazba', animal: 'frog',
  },
], { metaDescription: 'tinyzoo pro weby v Nuxtu: model obsahu v TypeScriptu, česká administrace a typy až do Vue šablon. Poznejte model obsahu a práci s API.' })

// ── the Templates page (the hosted pilot): gallery, invitation form ──
// The Salon template's first screen (cloud/public/templates/salon/zrcadlo-top.webp, copied here:
// the image that resets the demo ships only scripts/ and seed/).
const salonImage = await upload('sablona-salon.webp', 'image/webp')
await req('PATCH', `/api/cms/_media/${salonImage.id}`, { alt: 'Šablona Salon a kadeřnictví: úvodní stránka webu', altLocales: { en: 'The Hair and beauty salon template: the website’s home page', de: 'Die Vorlage Friseur- und Kosmetiksalon: die Startseite der Website' } })
await page('Šablony', 'sablony', [
  {
    id: id(), type: 'hero', eyebrow: 'Pilot na pozvánky',
    heading: 'Vlastní web ze šablony. Upravený přímo na stránce.',
    text: 'Vyberete šablonu a vzhled, web pojmenujete a za pár minut běží na vlastní adrese. Ukázkové texty a fotky pak přepíšete svými – tak, jak je uvidí návštěvníci.',
    primaryLabel: 'Chci pozvánku', primaryUrl: '#pozvanka',
    secondaryLabel: 'Vyzkoušet administraci', secondaryUrl: '/demo',
    video: null, image: salonImage.id,
  },
  {
    id: id(), type: 'steps', eyebrow: 'Jak to funguje',
    heading: 'Tři kroky k vlastnímu webu.',
    items: [
      item({ title: 'Vyberte šablonu', text: 'Projděte šablony podle oboru a vyberte vzhled, který vám sedí. Barvy i vzhled kdykoli změníte v nastavení a obsah vám zůstane.', command: null }),
      item({ title: 'Pojmenujte web', text: 'Z názvu vám navrhneme adresu, třeba kavarna-u-mostu.tinyzoo.site. Můžete ji upravit podle sebe.', command: null }),
      item({ title: 'Upravujte', text: 'Web má hned ukázkový obsah. Otevřete administraci svým účtem tinyzoo bez druhého hesla a přepište ho svým.', command: null }),
    ],
  },
  {
    id: id(), type: 'templates', eyebrow: 'Šablony',
    heading: 'Vyberte si, s čím začnete.',
    text: 'Každá šablona má vlastní stránky, seznamy a ukázkový obsah pro svůj obor – od kaváren a salonů po řemeslníky, fotografy a spolky. Většina má dva nebo tři vzhledy.',
    buttonLabel: 'Chci pozvánku', buttonUrl: '#pozvanka',
  },
  {
    id: id(), type: 'features', eyebrow: 'Co dostanete',
    heading: 'Web, o který se postaráte sami.', text: null,
    items: [
      item({ title: 'Úpravy přímo na stránce', text: 'Klikněte na nadpis, cenu nebo otevírací dobu a pište. Části stránky přidáte, přesunete nebo smažete na místě, i na telefonu.', animal: 'elephant' }),
      item({ title: 'Obsah podle vás', text: 'Chybí vám v šabloně třeba ceník kurzů nebo reference? Založte si vlastní typ obsahu, navrhněte kartu v náhledu a ukažte ji na stránce.', animal: 'turtle' }),
      item({ title: 'Váš vzhled, barvy i e-maily', text: 'Vzhled i barvy přepnete v nastavení webu a obsah zůstane. E-maily z webu – včetně zpráv z formulářů a pozvánek – nesou vaše logo a barvy.', animal: 'bunny' }),
      item({ title: 'Formuláře bez spamu', text: 'Zprávy a poptávky od návštěvníků mají ochranu proti spamu, ukládají se v administraci a upozornění přijde e-mailem s tlačítkem pro přímou odpověď.', animal: 'fox' }),
      item({ title: 'Návštěvnost bez cookies', text: 'Kolik lidí web čte a odkud přišli, uvidíte přímo v administraci. Návštěvy se počítají i bez cookies a bez dalšího nástroje.', animal: 'owl' }),
      item({ title: 'Čitelné pro vyhledávače i asistenty AI', text: 'Web má automatickou mapu stránek a textovou podobu každé stránky pro asistenty AI. V nastavení určíte, kterým robotům web otevřete.', animal: 'bird' }),
    ],
  },
  {
    id: id(), type: 'faq', heading: 'Otázky k pilotu', text: null,
    items: [
      item({ question: 'Proč na pozvánku?', answer: 'Hostované tinyzoo začíná v menším. Chceme každému, koho pozveme, pomoct s prvními kroky.' }),
      item({ question: 'Mám už účet. Kde se přihlásím?', answer: 'Na account.tinyzoo.dev. Tam najdete své weby a z každého otevřete administraci bez dalšího hesla.' }),
      item({ question: 'Potřebuji programátora?', answer: 'Ne. Šablonu vyberete, pojmenujete a upravujete sami. Když budete chtít web na míru, postavíme ho s vámi.' }),
      item({ question: 'Můžu si to nejdřív vyzkoušet?', answer: 'Ano. Administrace je otevřená v ukázce, bez pozvánky a bez registrace.' }),
      item({ question: 'Můžu do administrace přizvat kolegy?', answer: 'Ano. Pozvete je e-mailem a u každého vyberete roli podle toho, co smí upravovat a zveřejňovat.' }),
      item({ question: 'Jak je to se zálohami?', answer: 'Obsah má historii verzí, takže se kdykoli vrátíte ke starší podobě stránky. Databázi hostovaného webu navíc pravidelně zálohujeme.' }),
      item({ question: 'Mám web jinde. Přenesete ho?', answer: 'Napište to do formuláře i s adresou webu. Ozveme se e-mailem a domluvíme se.' }),
    ],
  },
  {
    id: id(), type: 'invitation', eyebrow: 'Pilot na pozvánky',
    heading: 'Řekněte si o pozvánku.',
    text: 'Napište nám pár slov o svém webu. Žádost nám přijde e-mailem a pozvánky posíláme postupně.',
    points: [
      item({ text: 'Web na adrese vase-jmeno.tinyzoo.site' }),
      item({ text: 'Šablona s ukázkovým obsahem pro váš obor' }),
      item({ text: 'Administrace česky, anglicky i německy' }),
      item({ text: 'Jeden účet pro všechny vaše weby' }),
    ],
  },
], { metaTitle: 'Web ze šablony · tinyzoo', metaDescription: 'Vyberte si z 20 šablon, pojmenujte web a upravujte ho přímo na stránce. Hostované tinyzoo teď běží v pilotu na pozvánky.' })

// ── what's new ──
// The texts are in seed/news.mjs (cs, en, de). Here: when each post came out, its kind and cover.
const days = (n) => new Date(Date.now() - n * 86400000).toISOString()
const covers = {
  'role-na-miru': 'roles', 'jazyky-zvlast': 'languages', 'pnpm-create-tinyzoo': 'create', 'seznamy-v-blocich': 'blocks', 'formulare': 'forms', 'odkazy-vyberem-stranky': 'links', 'opravy-z-testu': 'testing', 'spolecne-psani': 'collab', 'nahled-vedle-editoru': 'preview', 'planovani': 'schedule', 'vyhledavani': 'search',
  'pripojte-asistenta': 'assistant', 'kdo-dalsi-cte-web': 'robots', 'vlastni-typy-obsahu': 'custom-types', 'upravy-na-strance': 'on-page', 'emaily-s-vasim-logem': 'emails', 'web-ze-sablony': 'templates', 'pilot-na-klientskem-webu': 'desk',
}
const clips = { 'role-na-miru': 'roles', 'jazyky-zvlast': 'translate' }
// A body in seed/news.mjs's short Markdown → the editor's document, with the pictures of that language.
const nb = (lang, s) => lang !== 'cs' ? s
  : s.replace(/(^|[\s(„–])([ksvzouaiKSVZOUAI]) /g, '$1$2 ').replace(/(^|[\s(„–])([ksvzouaiKSVZOUAI]) /g, '$1$2 ')
const inline = (lang, s) => {
  const out = []; let last = 0
  for (const m of s.matchAll(/\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*/g)) {
    if (m.index > last) out.push({ type: 'text', text: nb(lang, s.slice(last, m.index)) })
    out.push(m[1] ? { type: 'text', text: nb(lang, m[1]), marks: [{ type: 'link', attrs: { href: m[2] } }] } : { type: 'text', text: nb(lang, m[3]), marks: [{ type: 'bold' }] })
    last = m.index + m[0].length
  }
  if (last < s.length) out.push({ type: 'text', text: nb(lang, s.slice(last)) })
  return out
}
const newsDoc = async (lang, md) => {
  const content = []
  for (const b of md.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean)) {
    const m = b.match(/^\[\[SHOT (\S+) \| (.+)\]\]$/)
    if (m) {
      const media = await shot(m[1], lang)
      // No file for it (yet): leave it out with its lead-in sentence, the paragraph ending in a colon.
      if (!media) { if (content.at(-1)?.type === 'paragraph' && content.at(-1).content.map((c) => c.text).join('').trim().endsWith(':')) content.pop(); continue }
      content.push(picture(media, m[2]))
    } else if (b.startsWith('## ')) content.push({ type: 'heading', attrs: { level: 2 }, content: inline(lang, b.slice(3)) })
    else if (b.startsWith('- ')) content.push({ type: 'bulletList', content: b.split('\n').map((li) => ({ type: 'listItem', content: [{ type: 'paragraph', content: inline(lang, li.replace(/^- /, '')) }] })) })
    else content.push({ type: 'paragraph', content: inline(lang, b.replace(/\n/g, ' ')) })
  }
  return doc(...content)
}
const newsFields = async (slug, lang) => {
  const t = news[slug][lang]
  const fields = { title: nb(lang, t.title), slug: t.slug, perex: nb(lang, t.perex), body: await newsDoc(lang, t.body) }
  if (clips[slug] && t.caption) fields.clip = { video: videoIn[lang][clips[slug]], caption: nb(lang, t.caption) }
  return fields
}
const update = async (slug, kind, ago, extra = {}) => {
  const res = await req('POST', '/api/cms/news', { ...(await newsFields(slug, 'cs')), kind, status: 'published', publishedAt: days(ago), ...extra, cover: img[covers[slug]]?.id ?? null })
  created.news[slug] = (res.row ?? res).id
  for (const lang of ['en', 'de']) await req('PATCH', `/api/cms/news/${created.news[slug]}?locale=${lang}`, await newsFields(slug, lang))
}
// 0.6, called in this order so that the roles come first on the website (the same day, the newest last).
await update('pnpm-create-tinyzoo', 'feature', 0)
await update('jazyky-zvlast', 'feature', 0)
await update('role-na-miru', 'feature', 0)
// The six posts of the website's new texts: the newest on top of the website, so the last one called
// gets the latest time (a strictly rising millisecond stamp, so they sort after the 0.6 posts above).
let stampAt = Date.now()
const stamp = () => new Date((stampAt = Math.max(Date.now(), stampAt + 1))).toISOString()
for (const slug of ['pripojte-asistenta', 'kdo-dalsi-cte-web', 'vlastni-typy-obsahu', 'upravy-na-strance', 'emaily-s-vasim-logem', 'web-ze-sablony']) await update(slug, 'feature', 0, { publishedAt: stamp() })
await update('seznamy-v-blocich', 'feature', 1)
await update('vyhledavani', 'feature', 1)
await update('formulare', 'feature', 2)
await update('odkazy-vyberem-stranky', 'feature', 3)
await update('opravy-z-testu', 'fix', 4)
await update('spolecne-psani', 'feature', 6)
await update('nahled-vedle-editoru', 'improvement', 8)
await update('planovani', 'feature', 10)
// One planned for later and one draft: the admin shows every state of an entry.
await update('pilot-na-klientskem-webu', 'feature', -3)
await update('co-chystame-dal', 'improvement', 0, { status: 'draft', publishedAt: null })

// ── menus and settings ──
const link = (label, url, sub = false) => ({ id: id(), type: 'link', label, url, newTab: false, sub })
await req('PUT', '/api/cms/_singleton/navigation', {
  main: [link('Šablony', '/sablony'), link('Plány', '/plany'), link('Novinky', '/novinky'), link('Pro vývojáře', '/pro-vyvojare'), link('Napište nám', '/zpetna-vazba')],
  footer: [link('Úvod', '/'), link('Šablony', '/sablony'), link('Plány', '/plany'), link('Vyzkoušet administraci', '/demo'), link('Novinky', '/novinky'), link('Pro vývojáře', '/pro-vyvojare'), link('Napište nám', '/zpetna-vazba'), link('Design systém', '/design-system'), link('Upravit tento web', '/admin')],
})
await req('PUT', '/api/cms/_singleton/siteSettings', {
  siteName: 'tinyzoo', ogImage: img.desk.id, tagline: 'Ať se vám web dobře upravuje.',
  footerNote: 'Web ze šablony teď spouštíme v pilotu na pozvánky. Administraci si vyzkoušíte hned v ukázce.',
  metaDescription: 'tinyzoo je administrace pro váš web. Upravujte texty přímo na stránce, pište novinky a sledujte návštěvnost. Vyberte si šablonu, nebo vám web postavíme.',
})

// ── translations: English and German (seed/translations/<lang>.mjs) ──
// Each file exports a function that gets the same helpers and media as above and
// returns its texts, keyed by the Czech address of the page or update it translates.
const helpers = { salonImage: salonImage.id, id, item, p, a, h2, ul, doc, link, picture, video, img, code: { configCode, pageCode } }
for (const lang of ['en', 'de']) {
  const file = join(dirname(fileURLToPath(import.meta.url)), `../seed/translations/${lang}.mjs`)
  if (!existsSync(file)) { console.log(`· no ${lang} translation yet`); continue }
  const tr = (await import(pathToFileURL(file).href)).default({ ...helpers, video: videoIn[lang] })
  for (const [key, fields] of Object.entries(tr.pages ?? {})) {
    if (!created.page[key]) throw new Error(`${lang}: no page with the address ${key}`)
    await req('PATCH', `/api/cms/page/${created.page[key]}?locale=${lang}`, fields)
  }
  if (tr.navigation) await req('PUT', `/api/cms/_singleton/navigation?locale=${lang}`, tr.navigation)
  if (tr.settings) await req('PUT', `/api/cms/_singleton/siteSettings?locale=${lang}`, tr.settings)
  console.log(`✓ ${lang}`)
}
console.log('✓ seeded', base)
