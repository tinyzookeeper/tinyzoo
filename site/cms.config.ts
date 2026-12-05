import {
  defineBlock, defineEntity, defineLocales, defineNavigation,
  definePages, defineRedirects, defineSingleton, eq, f, seo,
} from 'tinyzoo'
import { analyticsPlugin } from 'tinyzoo/analytics'
import { consentPlugin } from 'tinyzoo/consent'
import { defineForm, defineFormSettings, formsPlugin } from 'tinyzoo/forms'

// The tinyzoo website: what it is, where it is heading, and the way into the demo.
// Built with tinyzoo itself, from the starter. Change the model here, then
// `pnpm db:generate` (review the SQL) and `pnpm db:migrate`.

// Czech is the default (no prefix); English and German live under /en and /de.
export const locales = defineLocales({ default: 'cs', locales: ['cs', 'en', 'de'] })

// The brand animals a block can show (assets/animals). Bright first: they lead.
const ANIMALS = ['bunny', 'bird', 'fox', 'frog', 'octopus', 'elephant', 'owl', 'whale', 'turtle', 'hedgehog', 'koala', 'penguin'] as const
const animalLabels = {
  bunny: { cs: 'Zajíc', en: 'Bunny', de: 'Hase' }, bird: { cs: 'Pták', en: 'Bird', de: 'Vogel' }, fox: { cs: 'Liška', en: 'Fox', de: 'Fuchs' },
  frog: { cs: 'Žába', en: 'Frog', de: 'Frosch' }, octopus: { cs: 'Chobotnice', en: 'Octopus', de: 'Oktopus' }, elephant: { cs: 'Slon', en: 'Elephant', de: 'Elefant' },
  owl: { cs: 'Sova', en: 'Owl', de: 'Eule' }, whale: { cs: 'Velryba', en: 'Whale', de: 'Wal' }, turtle: { cs: 'Želva', en: 'Turtle', de: 'Schildkröte' },
  hedgehog: { cs: 'Ježek', en: 'Hedgehog', de: 'Igel' }, koala: { cs: 'Koala', en: 'Koala', de: 'Koala' }, penguin: { cs: 'Tučňák', en: 'Penguin', de: 'Pinguin' },
}
const animal = () => f.select({ options: ANIMALS, labels: animalLabels }).label({ cs: 'Zvíře', en: 'Animal', de: 'Tier' })
const eyebrow = () => f.text({ max: 60 }).label({ cs: 'Nadtitulek', en: 'Eyebrow', de: 'Dachzeile' })

// ── the whole site ──
export const SiteSettings = defineSingleton('siteSettings', {
  label: { en: 'Site settings', cs: 'Nastavení webu', de: 'Website-Einstellungen' },
  description: { en: 'Name and contacts shown across the website.', cs: 'Název a kontakty, které se ukazují na celém webu.', de: 'Name und Kontaktdaten, die auf der gesamten Website angezeigt werden.' },
  icon: 'i-lucide-settings-2',
  titleField: 'siteName',
  fields: {
    siteName: f.text({ required: true }).label({ en: 'Site name', cs: 'Název webu', de: 'Name der Website' }),
    tagline: f.text().optional().localized().label({ en: 'Tagline', cs: 'Slogan', de: 'Slogan' }),
    footerNote: f.text({ multiline: true }).optional().localized().label({ en: 'Footer note', cs: 'Poznámka v patičce', de: 'Hinweis in der Fußzeile' }),
    email: f.text({ format: 'email' }).optional().label({ en: 'Email', cs: 'E-mail', de: 'E-Mail' }),
    ...seo({ localized: true }),
  },
  content: { public: true, populate: ['ogImage'] },
})

// ── page blocks: each is drawn by components/global/Block<Type>.vue ──
const hero = defineBlock({
  label: { cs: 'Úvod', en: 'Hero', de: 'Einstiegsbereich' },
  description: { cs: 'Velký nadpis, dvě tlačítka a ukázka (video nebo obrázek).', en: 'A big heading, two buttons and a showcase.', de: 'Eine große Überschrift, zwei Schaltflächen und ein Video oder Bild.' },
  icon: 'i-lucide-panel-top',
  fields: {
    eyebrow: eyebrow(),
    heading: f.text({ required: true }).label({ cs: 'Nadpis', en: 'Heading', de: 'Überschrift' }),
    text: f.text({ multiline: true }).label({ cs: 'Text', en: 'Text', de: 'Text' }),
    primaryLabel: f.text().label({ cs: 'Hlavní tlačítko', en: 'Main button', de: 'Hauptschaltfläche' }),
    primaryUrl: f.text({ format: 'link' }).label({ cs: 'Hlavní tlačítko vede na', en: 'Main button goes to', de: 'Linkziel der Hauptschaltfläche' }),
    secondaryLabel: f.text().label({ cs: 'Druhé tlačítko', en: 'Second button', de: 'Zweite Schaltfläche' }),
    secondaryUrl: f.text({ format: 'link' }).label({ cs: 'Druhé tlačítko vede na', en: 'Second button goes to', de: 'Linkziel der zweiten Schaltfläche' }),
    video: f.media({ accept: 'video/*' }).label({ cs: 'Video (smyčka bez zvuku)', en: 'Video (silent loop)', de: 'Video (Endlosschleife ohne Ton)' }),
    image: f.media({ accept: 'image/*' }).label({ cs: 'Obrázek (když není video)', en: 'Picture (without a video)', de: 'Bild (wenn kein Video vorhanden ist)' }),
  },
})

const features = defineBlock({
  label: { cs: 'Výhody', en: 'Features', de: 'Funktionen' },
  description: { cs: 'Karty se zvířátky: co umíme a proč na tom záleží.', en: 'Cards with animals: what it does and why it matters.', de: 'Karten mit Tieren: Funktionen und ihr Nutzen.' },
  icon: 'i-lucide-layout-grid',
  fields: {
    eyebrow: eyebrow(),
    heading: f.text({ required: true }).label({ cs: 'Nadpis', en: 'Heading', de: 'Überschrift' }),
    text: f.text({ multiline: true }).label({ cs: 'Text', en: 'Text', de: 'Text' }),
    items: f.list({
      fields: {
        title: f.text({ required: true }).label({ cs: 'Nadpis', en: 'Title', de: 'Titel' }),
        text: f.text({ multiline: true }).label({ cs: 'Text', en: 'Text', de: 'Text' }),
        animal: animal(),
      },
      max: 9,
      itemLabel: { cs: 'Karta', en: 'Card', de: 'Karte' },
    }).label({ cs: 'Karty', en: 'Cards', de: 'Karten' }),
  },
})

const showcase = defineBlock({
  label: { cs: 'Videoukázky', en: 'Video tour', de: 'Videorundgang' },
  description: { cs: 'Krátká videa vlevo vybraná, vpravo přehraná.', en: 'Short videos: picked on the left, played on the right.', de: 'Kurze Videos: links auswählen, rechts ansehen.' },
  icon: 'i-lucide-clapperboard',
  fields: {
    eyebrow: eyebrow(),
    heading: f.text({ required: true }).label({ cs: 'Nadpis', en: 'Heading', de: 'Überschrift' }),
    text: f.text({ multiline: true }).label({ cs: 'Text', en: 'Text', de: 'Text' }),
    items: f.list({
      fields: {
        title: f.text({ required: true }).label({ cs: 'Nadpis', en: 'Title', de: 'Titel' }),
        text: f.text({ multiline: true }).label({ cs: 'Text', en: 'Text', de: 'Text' }),
        video: f.media({ accept: 'video/*' }).label({ cs: 'Video', en: 'Video', de: 'Video' }),
      },
      max: 8,
      itemLabel: { cs: 'Ukázka', en: 'Clip', de: 'Video' },
    }).label({ cs: 'Ukázky', en: 'Clips', de: 'Videos' }),
  },
})

const code = defineBlock({
  label: { cs: 'Ukázka kódu', en: 'Code', de: 'Code' },
  description: { cs: 'Tmavý pruh s okny kódu, pro vývojáře.', en: 'A dark band with code windows, for developers.', de: 'Ein dunkler Abschnitt mit Codefenstern für Entwickler.' },
  icon: 'i-lucide-code-xml',
  fields: {
    eyebrow: eyebrow(),
    heading: f.text({ required: true }).label({ cs: 'Nadpis', en: 'Heading', de: 'Überschrift' }),
    text: f.text({ multiline: true }).label({ cs: 'Text', en: 'Text', de: 'Text' }),
    files: f.list({
      fields: {
        name: f.text({ required: true }).label({ cs: 'Název souboru', en: 'File name', de: 'Dateiname' }),
        code: f.text({ multiline: true, required: true, max: 4000 }).label({ cs: 'Kód', en: 'Code', de: 'Code' }),
      },
      max: 3,
      itemLabel: { cs: 'Soubor', en: 'File', de: 'Datei' },
    }).label({ cs: 'Soubory', en: 'Files', de: 'Dateien' }),
    chips: f.text().label({ cs: 'Štítky kolem (oddělené čárkou)', en: 'Floating chips (comma-separated)', de: 'Schwebende Schlagwörter (durch Kommas getrennt)' }),
  },
})

const steps = defineBlock({
  label: { cs: 'Kroky', en: 'Steps', de: 'Schritte' },
  description: { cs: 'Očíslované kroky, volitelně s příkazem.', en: 'Numbered steps, optionally with a command.', de: 'Nummerierte Schritte, optional mit einem Befehl.' },
  icon: 'i-lucide-list-ordered',
  fields: {
    eyebrow: eyebrow(),
    heading: f.text({ required: true }).label({ cs: 'Nadpis', en: 'Heading', de: 'Überschrift' }),
    items: f.list({
      fields: {
        title: f.text({ required: true }).label({ cs: 'Nadpis', en: 'Title', de: 'Titel' }),
        text: f.text({ multiline: true }).label({ cs: 'Text', en: 'Text', de: 'Text' }),
        command: f.text().label({ cs: 'Příkaz', en: 'Command', de: 'Befehl' }),
      },
      max: 6,
      itemLabel: { cs: 'Krok', en: 'Step', de: 'Schritt' },
    }).label({ cs: 'Kroky', en: 'Steps', de: 'Schritte' }),
  },
})

// Where tinyzoo is heading: the heading, text and note of the "Plány" page. The plans
// themselves are the Plan collection below, which the block lists grouped by stage
// (BlockRoadmap.vue). Version 1 kept its own fixed `items`; version 2 drops them on
// read and on the next save, so stored pages keep working.
const roadmap = defineBlock({
  label: { cs: 'Plány', en: 'Roadmap', de: 'Roadmap' },
  description: { cs: 'Nadpis a text nad plány. Plány samotné upravíte v sekci Plány.', en: 'The heading and text above the plans. The plans themselves are edited under Roadmap.', de: 'Überschrift und Text über den Vorhaben. Die Vorhaben selbst bearbeiten Sie unter Roadmap.' },
  icon: 'i-lucide-map',
  version: 2,
  upgrade: ({ items: _items, ...rest }) => rest,
  fields: {
    eyebrow: eyebrow(),
    heading: f.text({ required: true }).label({ cs: 'Nadpis', en: 'Heading', de: 'Überschrift' }),
    text: f.text({ multiline: true }).label({ cs: 'Text', en: 'Text', de: 'Text' }),
    note: f.text({ multiline: true }).label({ cs: 'Poznámka pod plány', en: 'Note under the plans', de: 'Hinweis unter den Vorhaben' }),
  },
})

const faq = defineBlock({
  label: { cs: 'Otázky a odpovědi', en: 'FAQ', de: 'Fragen und Antworten' },
  description: { cs: 'Rozbalovací otázky.', en: 'Questions that open.', de: 'Fragen mit aufklappbaren Antworten.' },
  icon: 'i-lucide-messages-square',
  fields: {
    heading: f.text({ required: true }).label({ cs: 'Nadpis', en: 'Heading', de: 'Überschrift' }),
    text: f.text({ multiline: true }).label({ cs: 'Text', en: 'Text', de: 'Text' }),
    items: f.list({
      fields: {
        question: f.text({ required: true }).label({ cs: 'Otázka', en: 'Question', de: 'Frage' }),
        answer: f.text({ multiline: true, required: true }).label({ cs: 'Odpověď', en: 'Answer', de: 'Antwort' }),
      },
      max: 20,
      itemLabel: { cs: 'Otázka', en: 'Question', de: 'Frage' },
    }).label({ cs: 'Otázky', en: 'Questions', de: 'Fragen' }),
  },
})

const cta = defineBlock({
  label: { cs: 'Výzva', en: 'Call to action', de: 'Handlungsaufruf' },
  description: { cs: 'Tmavá karta se zvířátkem a tlačítky.', en: 'A dark card with an animal and buttons.', de: 'Eine dunkle Karte mit einem Tier und Schaltflächen.' },
  icon: 'i-lucide-megaphone',
  fields: {
    heading: f.text({ required: true }).label({ cs: 'Nadpis', en: 'Heading', de: 'Überschrift' }),
    text: f.text({ multiline: true }).label({ cs: 'Text', en: 'Text', de: 'Text' }),
    primaryLabel: f.text().label({ cs: 'Hlavní tlačítko', en: 'Main button', de: 'Hauptschaltfläche' }),
    primaryUrl: f.text({ format: 'link' }).label({ cs: 'Hlavní tlačítko vede na', en: 'Main button goes to', de: 'Linkziel der Hauptschaltfläche' }),
    secondaryLabel: f.text().label({ cs: 'Druhé tlačítko', en: 'Second button', de: 'Zweite Schaltfläche' }),
    secondaryUrl: f.text({ format: 'link' }).label({ cs: 'Druhé tlačítko vede na', en: 'Second button goes to', de: 'Linkziel der zweiten Schaltfläche' }),
    animal: animal(),
  },
})

const text = defineBlock({
  label: { cs: 'Text', en: 'Text', de: 'Text' },
  description: { cs: 'Nadpis a odstavce.', en: 'A heading and paragraphs.', de: 'Eine Überschrift und Textabsätze.' },
  icon: 'i-lucide-text',
  fields: {
    heading: f.text().label({ cs: 'Nadpis', en: 'Heading', de: 'Überschrift' }),
    body: f.richtext().label({ cs: 'Text', en: 'Text', de: 'Text' }),
  },
})

const demo = defineBlock({
  label: { cs: 'Vstup do ukázky', en: 'Demo login', de: 'Demo-Zugang' },
  description: { cs: 'Přihlašovací údaje do ukázkové administrace a co si zkusit.', en: 'The demo admin login and what to try.', de: 'Zugangsdaten zur Demo-Verwaltung und Aufgaben zum Ausprobieren.' },
  icon: 'i-lucide-key-round',
  fields: {
    heading: f.text({ required: true }).label({ cs: 'Nadpis', en: 'Heading', de: 'Überschrift' }),
    text: f.text({ multiline: true }).label({ cs: 'Text', en: 'Text', de: 'Text' }),
    tips: f.list({
      fields: { text: f.text({ required: true }).label({ cs: 'Tip', en: 'Tip', de: 'Tipp' }) },
      max: 10,
      itemLabel: { cs: 'Tip', en: 'Tip', de: 'Tipp' },
    }).label({ cs: 'Co si zkusit', en: 'What to try', de: 'Zum Ausprobieren' }),
  },
})

const feedback = defineBlock({
  label: { cs: 'Formulář zpětné vazby', en: 'Feedback form', de: 'Feedbackformular' },
  description: { cs: 'Formulář pro připomínky a dotazy, s nadpisem.', en: 'The feedback form, with a heading.', de: 'Das Feedbackformular mit einer Überschrift.' },
  icon: 'i-lucide-mail',
  fields: {
    heading: f.text().label({ cs: 'Nadpis', en: 'Heading', de: 'Überschrift' }),
    text: f.text({ multiline: true }).label({ cs: 'Text', en: 'Text', de: 'Text' }),
  },
})

// The hosted tinyzoo's templates (BlockTemplates.vue): the gallery itself is code, from the
// account service's list (`pnpm templates`); editors write what stands above it.
const templates = defineBlock({
  label: { cs: 'Šablony', en: 'Templates', de: 'Vorlagen' },
  description: { cs: 'Galerie šablon hostovaného tinyzoo s obrázky. Šablony samotné doplňuje vývojář.', en: 'The gallery of the hosted tinyzoo’s templates, with pictures. The templates themselves come from the developers.', de: 'Die Galerie der Vorlagen des gehosteten tinyzoo, mit Bildern. Die Vorlagen selbst pflegen die Entwickler.' },
  icon: 'i-lucide-layout-template',
  fields: {
    eyebrow: eyebrow(),
    heading: f.text({ required: true }).label({ cs: 'Nadpis', en: 'Heading', de: 'Überschrift' }),
    text: f.text({ multiline: true }).label({ cs: 'Text', en: 'Text', de: 'Text' }),
    buttonLabel: f.text().label({ cs: 'Tlačítko', en: 'Button', de: 'Schaltfläche' }),
    buttonUrl: f.text({ format: 'link' }).label({ cs: 'Tlačítko vede na', en: 'Button goes to', de: 'Linkziel der Schaltfläche' })
      .help({ cs: 'Na formulář pro pozvánku na téže stránce vede #pozvanka (anglicky #invitation, německy #einladung).', en: 'The invitation form on the same page is #invitation (#pozvanka in Czech, #einladung in German).', de: 'Zum Einladungsformular auf derselben Seite führt #einladung (tschechisch #pozvanka, englisch #invitation).' }),
  },
})

const invitation = defineBlock({
  label: { cs: 'Žádost o pozvánku', en: 'Invitation request', de: 'Einladungsanfrage' },
  description: { cs: 'Formulář, kterým si lidé řeknou o pozvánku do hostovaného tinyzoo, s nadpisem a body.', en: 'The form people use to ask for an invitation to the hosted tinyzoo, with a heading and points.', de: 'Das Formular, mit dem man eine Einladung zum gehosteten tinyzoo anfragt, mit Überschrift und Punkten.' },
  icon: 'i-lucide-ticket',
  fields: {
    eyebrow: eyebrow(),
    heading: f.text().label({ cs: 'Nadpis', en: 'Heading', de: 'Überschrift' }),
    text: f.text({ multiline: true }).label({ cs: 'Text', en: 'Text', de: 'Text' }),
    points: f.list({
      fields: { text: f.text({ required: true, max: 200 }).label({ cs: 'Bod', en: 'Point', de: 'Punkt' }) },
      max: 6,
      itemLabel: { cs: 'Bod', en: 'Point', de: 'Punkt' },
    }).label({ cs: 'Body u formuláře', en: 'Points beside the form', de: 'Punkte neben dem Formular' }),
  },
})

export const Page = definePages({ blocks: { hero, features, showcase, code, steps, roadmap, faq, cta, text, demo, feedback, templates, invitation }, localized: true })

// ── what's new: tinyzoo's changelog ──
// Its address in each language (the site's pages/[...slug].vue knows the same segments).
const NEWS_PATH = { cs: '/novinky/:slug', en: '/news/:slug', de: '/neuigkeiten/:slug' }
export const News = defineEntity('news', {
  label: { en: "What's new", cs: 'Novinky', de: 'Neuigkeiten' },
  labelSingular: { en: 'Update', cs: 'Novinka', de: 'Neuigkeit' },
  description: { en: 'What changed in tinyzoo, newest first.', cs: 'Co se v tinyzoo změnilo, od nejnovějšího.', de: 'Was sich in tinyzoo geändert hat, das Neueste zuerst.' },
  icon: 'i-lucide-sparkles',
  titleField: 'title',
  admin: { list: { columns: ['title', 'kind', 'status', 'publishedAt'] } },
  fields: {
    title: f.text({ required: true }).localized().label({ en: 'Title', cs: 'Název', de: 'Titel' }),
    slug: f.slug({ from: 'title', unique: true }).localized().label({ en: 'URL address', cs: 'Adresa (URL)', de: 'Adresse (URL)' }),
    status: f.select({
      options: ['draft', 'published'] as const, default: 'draft',
      labels: { draft: { en: 'Draft', cs: 'Koncept', de: 'Entwurf' }, published: { en: 'Published', cs: 'Zveřejněno', de: 'Veröffentlicht' } },
    }).label({ en: 'Status', cs: 'Stav', de: 'Status' }),
    kind: f.select({
      options: ['feature', 'improvement', 'fix'] as const, default: 'feature',
      labels: { feature: { en: 'New', cs: 'Novinka', de: 'Neu' }, improvement: { en: 'Better', cs: 'Vylepšení', de: 'Verbesserung' }, fix: { en: 'Fix', cs: 'Oprava', de: 'Fehlerbehebung' } },
    }).label({ en: 'Kind', cs: 'Druh', de: 'Art' }),
    publishedAt: f.datetime().optional().label({ en: 'Publish date', cs: 'Datum zveřejnění', de: 'Veröffentlichungsdatum' }),
    cover: f.media({ accept: 'image/*' }).optional().label({ en: 'Cover picture', cs: 'Úvodní obrázek', de: 'Titelbild' }),
    perex: f.text({ multiline: true, max: 300 }).optional().localized().label({ en: 'Summary', cs: 'Perex', de: 'Kurzbeschreibung' }),
    // A media field cannot be localized, a group can: each language gets its own clip (recorded
    // in that language's admin) and, when a language has none, shows the default language's.
    clip: f.group({
      fields: {
        video: f.media({ accept: 'video/*' }).label({ en: 'Video (silent loop)', cs: 'Video (smyčka bez zvuku)', de: 'Video (Endlosschleife ohne Ton)' }),
        caption: f.text({ max: 120 }).label({ en: 'What the clip shows', cs: 'Co video ukazuje', de: 'Was das Video zeigt' }),
      },
    }).optional().localized().label({ en: 'Short clip', cs: 'Krátké video', de: 'Kurzes Video' })
      .help({ en: 'Shown above the text, in this language only. The caption is the clip’s label for screen readers and its play button.', cs: 'Ukáže se nad textem, jen v tomto jazyce. Popisek je název videa pro čtečky obrazovky a pro tlačítko přehrání.', de: 'Wird über dem Text angezeigt, nur in dieser Sprache. Die Beschriftung ist der Name des Videos für Screenreader und die Wiedergabetaste.' }),
    body: f.richtext().localized().label({ en: 'Text', cs: 'Text', de: 'Text' }),
    ...seo({ localized: true }),
  },
  publish: { field: 'status', publishedValue: 'published', draftValue: 'draft', dateField: 'publishedAt', preview: NEWS_PATH },
  content: {
    public: true,
    published: (table) => eq(table.status, 'published'),
    slug: 'slug',
    path: NEWS_PATH,
    populate: ['cover', 'ogImage'],
  },
})

// ── the roadmap: what is done, what we work on now, what comes next and later ──
// Listed by the roadmap block (the "Plány" page), grouped by stage. Editors arrange the
// order by dragging; within a stage the block keeps that order. No drafts: a saved plan
// is on the website at once.
const STAGE_LABELS = {
  done: { cs: 'Hotovo', en: 'Done', de: 'Erledigt' },
  now: { cs: 'Právě teď', en: 'Now', de: 'Jetzt' },
  next: { cs: 'Brzy', en: 'Next', de: 'Als Nächstes' },
  later: { cs: 'Později', en: 'Later', de: 'Später' },
}
export const Plan = defineEntity('plan', {
  label: { cs: 'Plány', en: 'Roadmap', de: 'Roadmap' },
  labelSingular: { cs: 'Plán', en: 'Plan', de: 'Vorhaben' },
  description: { cs: 'Co je hotové, na čem pracujeme a co přijde. Ukazuje se na stránce Plány.', en: 'What is done, what we are working on and what comes next. Shown on the Roadmap page.', de: 'Was erledigt ist, woran wir arbeiten und was als Nächstes kommt. Erscheint auf der Roadmap-Seite.' },
  icon: 'i-lucide-map',
  titleField: 'title',
  live: true,
  admin: { list: { columns: ['title', 'stage', 'version'], orderField: 'position' } },
  fields: {
    title: f.text({ required: true, max: 120 }).localized().label({ cs: 'Nadpis', en: 'Title', de: 'Titel' }),
    text: f.text({ multiline: true, max: 600 }).optional().localized().label({ cs: 'Text', en: 'Text', de: 'Text' }),
    stage: f.select({ options: ['done', 'now', 'next', 'later'] as const, default: 'next', labels: STAGE_LABELS })
      .label({ cs: 'Kdy', en: 'When', de: 'Wann' }),
    version: f.text({ max: 20 }).optional().label({ cs: 'Verze', en: 'Version', de: 'Version' })
      .help({ cs: 'Třeba 0.6 nebo 1.1. U hotových plánů se ukáže na webu.', en: 'For example 0.6 or 1.1. Shown on the website for done plans.', de: 'Zum Beispiel 0.6 oder 1.1. Bei erledigten Vorhaben auf der Website sichtbar.' }),
    // A plan can also show Keeper's mark, for Keeper's own entries.
    animal: f.select({ options: [...ANIMALS, 'keeper'] as const, labels: { ...animalLabels, keeper: { cs: 'Keeper', en: 'Keeper', de: 'Keeper' } } })
      .optional().label({ cs: 'Zvíře', en: 'Animal', de: 'Tier' }),
    position: f.number().optional().label({ cs: 'Pořadí', en: 'Order', de: 'Reihenfolge' }),
  },
  // Public: the page reads it from the browser too, when a visitor comes from another page.
  // Not in the website search: a plan has no page of its own.
  content: { public: true, search: false },
})

// ── menus, redirects, the forms (feedback, invitation requests) ──
export const Navigation = defineNavigation({ localized: true })
export const Redirect = defineRedirects()

// Plugins add features with their own admin pages, routes and tables: Forms, the cookie banner
// and Analytics. The banner asks only about statistics (the site has no ads or pixels), and the
// analytics follow the choice: everyone is counted without a cookie, a yes adds the consent id.
export const plugins = [formsPlugin(), consentPlugin({ localized: true, categories: ['analytics'] }), analyticsPlugin()]

export const Feedback = defineForm('feedback', {
  label: { en: 'Feedback', cs: 'Zpětná vazba', de: 'Feedback' },
  labelSingular: { en: 'Message', cs: 'Zpráva', de: 'Nachricht' },
  fields: {
    name: f.text({ required: true, max: 200 }).label({ en: 'Your name', cs: 'Vaše jméno', de: 'Ihr Name' }),
    email: f.text({ required: true, format: 'email' }).label({ en: 'Email', cs: 'E-mail', de: 'E-Mail' }),
    role: f.select({
      options: ['developer', 'project', 'sales', 'other'] as const,
      labels: { developer: { en: 'Developer', cs: 'Vývojář', de: 'Entwickler' }, project: { en: 'Project manager', cs: 'Projekťák', de: 'Projektleitung' }, sales: { en: 'Sales', cs: 'Obchod', de: 'Vertrieb' }, other: { en: 'Something else', cs: 'Něco jiného', de: 'Etwas anderes' } },
    }).optional().label({ en: 'I am', cs: 'Jsem', de: 'Ich bin' }),
    message: f.text({ required: true, multiline: true, max: 5000 }).label({ en: 'Message', cs: 'Zpráva', de: 'Nachricht' }),
  },
  successMessage: { en: 'Thank you! We read every message.', cs: 'Díky! Čteme každou zprávu.', de: 'Vielen Dank! Wir lesen jede Nachricht.' },
})
// The hosted tinyzoo starts as an invite-only pilot: people ask for an invitation here, and the
// requests land in the admin (Žádosti o pozvánku); who gets an email about them is set under Forms.
const SITE_KIND_LABELS = {
  personal: { cs: 'Osobní a tvůrčí', en: 'Personal and creative', de: 'Persönlich und kreativ' },
  services: { cs: 'Služby a řemesla', en: 'Services and trades', de: 'Dienstleistungen und Handwerk' },
  hospitality: { cs: 'Jídlo a ubytování', en: 'Food and accommodation', de: 'Gastronomie und Unterkunft' },
  community: { cs: 'Sport a komunita', en: 'Sport and community', de: 'Sport und Gemeinschaft' },
  property: { cs: 'Reality a stavby', en: 'Property and construction', de: 'Immobilien und Bau' },
  business: { cs: 'Obchod a produkty', en: 'Shops and products', de: 'Handel und Produkte' },
  other: { cs: 'Něco jiného', en: 'Something else', de: 'Etwas anderes' },
}
export const Invitation = defineForm('invitation', {
  label: { cs: 'Žádosti o pozvánku', en: 'Invitation requests', de: 'Einladungsanfragen' },
  labelSingular: { cs: 'Žádost', en: 'Request', de: 'Anfrage' },
  description: { cs: 'Kdo si na webu řekl o pozvánku do hostovaného tinyzoo.', en: 'Who asked on the website for an invitation to the hosted tinyzoo.', de: 'Wer auf der Website eine Einladung zum gehosteten tinyzoo angefragt hat.' },
  fields: {
    name: f.text({ required: true, max: 200 }).label({ cs: 'Vaše jméno', en: 'Your name', de: 'Ihr Name' }),
    email: f.text({ required: true, format: 'email' }).label({ cs: 'E-mail', en: 'Email', de: 'E-Mail' }),
    kind: f.select({ options: ['personal', 'services', 'hospitality', 'community', 'property', 'business', 'other'] as const, labels: SITE_KIND_LABELS })
      .optional().label({ cs: 'Jaký web chystáte', en: 'What kind of website', de: 'Welche Art von Website' }),
    about: f.text({ required: true, multiline: true, max: 2000 }).label({ cs: 'Pro koho bude web a co na něm má být', en: 'Who the website is for, and what it should have', de: 'Für wen die Website ist und was sie enthalten soll' }),
    currentSite: f.text({ max: 300 }).optional().label({ cs: 'Současný web, máte-li ho', en: 'Your current website, if you have one', de: 'Ihre bisherige Website, falls vorhanden' }),
  },
  submitLabel: { cs: 'Chci pozvánku', en: 'Request an invitation', de: 'Einladung anfordern' },
  successMessage: { cs: 'Díky, vaši žádost máme. Ozveme se vám e-mailem.', en: 'Thank you, we have your request. We will get back to you by email.', de: 'Vielen Dank, wir haben Ihre Anfrage. Wir melden uns per E-Mail bei Ihnen.' },
})
export const FormSettings = defineFormSettings()
