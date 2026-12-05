// The plans the website starts with (the Plan collection, shown on the "Plány" page),
// in Czech, English and German. Editors change them in the admin afterwards, so
// seedPlans only adds what is missing and never changes or deletes a plan: a plan is
// matched by its Czech title, a missing one is added at the end of the list, and a
// matched one that has no English or German text yet gets it. So a run that stopped
// halfway (5 of 16 added) can be run again and finishes the set. A plan an editor
// deleted, or whose Czech title they changed, counts as missing and comes back: run
// it to fill a new or half-filled site, not on a site whose editors keep the plans.
// Used by scripts/seed.mjs and, on its own, by scripts/seed-plans.mjs.
//
// After a release changes the plans, `seedPlans(req, { update: true })` (`pnpm seed:plans
// --update`) also brings the plans the site has up to this file: stage, version, animal and
// the texts in all three languages. A plan whose Czech title changed names its old titles
// in `was`, so it is updated instead of added twice. Only the plans listed here are touched,
// and their order is kept; a plan an editor added stays as it is.
//
// In this order: the page groups them by stage, and the admin's "Arrange" list then
// reads stage by stage too (now, next, later, done; done newest first).
export const PLANS = [
  // ── now ──
  {
    stage: 'now', animal: 'bunny',
    cs: { title: 'Hostované tinyzoo v pilotu', text: 'Vyberete šablonu, pojmenujete web a za pár minut ho upravujete. Zatím zveme postupně.' },
    en: { title: 'The hosted tinyzoo, in pilot', text: 'Choose a template, name your website and start editing a few minutes later. For now, we invite people gradually.' },
    de: { title: 'Das gehostete tinyzoo im Pilotprojekt', text: 'Vorlage wählen, Website benennen und wenige Minuten später bearbeiten. Vorerst laden wir schrittweise ein.' },
  },
  // ── next ──
  {
    stage: 'next', animal: 'bird',
    cs: { title: 'Překlady ke kontrole', text: 'Překladatel předá hotový překlad ke kontrole. Editor dostane upozornění v administraci a na přání i e-mailem.' },
    en: { title: 'Translations for review', text: 'Translators mark finished translations for review. Editors get a notification in the admin area and can choose to get it by email too.' },
    de: { title: 'Übersetzungen zur Prüfung', text: 'Übersetzer geben fertige Übersetzungen zur Prüfung weiter. Redakteure erhalten eine Benachrichtigung in der Verwaltung und auf Wunsch auch per E-Mail.' },
  },
  {
    stage: 'next', animal: 'fox',
    cs: { title: 'Nastavení vzhledu administrace', text: 'Na nové stránce „Vzhled“ nastaví administrátor barvu i loga bez pomoci vývojáře.' },
    en: { title: 'Customise the admin area', text: 'The new ‘Look’ page lets administrators set the colour and logos without a developer.' },
    de: { title: 'Die Verwaltung selbst gestalten', text: 'Auf der neuen Seite „Aussehen“ legen Administratoren Farbe und Logos ohne Hilfe eines Entwicklers fest.' },
  },
  // ── later ──
  {
    stage: 'later', animal: 'frog',
    cs: { title: 'Nahrávání obsahu z tabulek', text: 'Seznam produktů, akcí nebo kontaktů nahrajete rovnou z tabulky, třeba z Excelu.' },
    en: { title: 'Import from spreadsheets', text: 'Add lists of products, events or contacts straight from a spreadsheet, such as an Excel file.' },
    de: { title: 'Inhalte aus Tabellen übernehmen', text: 'Übernehmen Sie Listen mit Produkten, Veranstaltungen oder Kontakten direkt aus einer Tabelle, etwa aus Excel.' },
  },
  {
    stage: 'later', animal: 'bird',
    cs: { title: 'Vlastní úvodní stránka administrace', text: 'Sami si vyberete, co se zobrazí na úvodní stránce administrace. Po ruce tak budete mít třeba nové zprávy z webu nebo obsah, který čeká na zveřejnění.' },
    en: { title: 'Your admin home page', text: 'Choose what appears on the admin home page, such as new messages from your website or content waiting to go live.' },
    de: { title: 'Ihre Startseite in der Verwaltung', text: 'Sie wählen, was auf der Startseite Ihrer Verwaltung erscheint. So haben Sie etwa neue Nachrichten von Ihrer Website oder anstehende Veröffentlichungen im Blick.' },
  },
  {
    stage: 'later', animal: 'octopus',
    cs: { title: 'Mobilní aplikace pro editory', text: 'V aplikaci napíšete novinku a přidáte fotky přímo z telefonu. Zveřejníte ji odkudkoli.' },
    en: { title: 'Mobile app for editors', text: 'Write a news post in the app and add photos from your phone. Publish it wherever you are.' },
    de: { title: 'Eine App für die Redaktion', text: 'In der App schreiben Sie einen Beitrag und fügen Fotos direkt vom Smartphone hinzu. Veröffentlichen können Sie ihn von überall.' },
  },
  {
    stage: 'later', animal: 'bunny',
    cs: { title: 'Přenos obsahu do tinyzoo', text: 'Texty a obrázky ze svého webu přenesete do tinyzoo bez ručního kopírování.' },
    en: { title: 'Bring your content to tinyzoo', text: 'Move text and images from your existing website to tinyzoo without copying them by hand.' },
    de: { title: 'Website-Inhalte übernehmen', text: 'Übertragen Sie Texte und Bilder Ihrer bisherigen Website in tinyzoo, ohne sie von Hand zu kopieren.' },
  },
  // ── done, newest first ──
  {
    stage: 'done', version: '1.21', animal: 'koala',
    cs: { title: 'E-maily s vaším logem a barvami', text: 'Všechny e-maily z webu – zprávy z formulářů, pozvánky i obnova hesla – nesou vaše logo a barvy, v češtině, angličtině i němčině.' },
    en: { title: 'Emails with your logo and colours', text: 'Every email your website sends – form messages, invitations and password resets – carries your logo and colours, in Czech, English and German.' },
    de: { title: 'E-Mails mit Ihrem Logo und Ihren Farben', text: 'Alle E-Mails Ihrer Website – Formularnachrichten, Einladungen und Passwort-E-Mails – tragen Ihr Logo und Ihre Farben, auf Deutsch, Englisch und Tschechisch.' },
  },
  {
    stage: 'done', version: '1.20', animal: 'elephant',
    cs: { title: 'Úpravy přímo na stránce', text: 'Na stránce kliknete do nadpisu, ceníku nebo otevírací doby a píšete rovnou tam. Části přesunete, zkopírujete nebo smažete na místě, s krokem zpět i na telefonu.' },
    en: { title: 'Edit right on the page', text: 'Click a heading, price list or opening hours and type straight on the page. Move, copy or delete parts where they are, with undo, on your phone too.' },
    de: { title: 'Direkt auf der Seite bearbeiten', text: 'Auf eine Überschrift, Preisliste oder Öffnungszeiten klicken und direkt schreiben. Teile an Ort und Stelle verschieben, kopieren oder löschen, mit Rückgängig, auch auf dem Smartphone.' },
  },
  {
    stage: 'done', version: '1.17', animal: 'whale',
    cs: { title: 'Asistent AI s vaším přihlášením', text: 'Claude, ChatGPT a další asistenty připojíte k webu bez kopírování tokenů. Přihlásí se vaším účtem a nesmí víc než vy.' },
    en: { title: 'An AI assistant with your sign-in', text: 'Connect Claude, ChatGPT and other assistants without copying tokens. They sign in with your account and can never do more than you.' },
    de: { title: 'Ein KI-Assistent mit Ihrer Anmeldung', text: 'Claude, ChatGPT und andere Assistenten ohne Kopieren von Tokens verbinden. Sie melden sich mit Ihrem Konto an und dürfen nie mehr als Sie.' },
  },
  {
    stage: 'done', version: '1.17', animal: 'owl',
    cs: { title: 'Kdo další čte váš web', text: 'Návštěvnost ukazuje i vyhledávače a asistenty AI, kteří stránku otevřeli pro člověka. Každá stránka má textovou kopii a v nastavení určíte, komu web otevřete.' },
    en: { title: 'Who else reads your website', text: 'Visitor numbers also show search engines and AI assistants that opened a page for a person. Every page has a text copy, and in the settings you choose who may read it.' },
    de: { title: 'Wer Ihre Website noch liest', text: 'Die Besucherzahlen zeigen auch Suchmaschinen und KI-Assistenten, die eine Seite für einen Menschen geöffnet haben. Jede Seite hat eine Textkopie, und in den Einstellungen legen Sie fest, wer lesen darf.' },
  },
  {
    stage: 'done', version: '1.17', animal: 'octopus',
    cs: { title: 'Obsah webu u vývojáře na počítači', text: 'Vývojář si jedním příkazem stáhne obsah běžícího webu i s obrázky na svůj počítač a prázdný nový web jedním příkazem naplní.' },
    en: { title: 'Website content on the developer’s computer', text: 'With one command a developer copies a live website’s content and pictures locally, and with another fills a fresh website going live.' },
    de: { title: 'Website-Inhalte auf dem Rechner der Entwickler', text: 'Mit einem Befehl holen Entwickler die Inhalte einer laufenden Website samt Bildern auf ihren Rechner und füllen mit einem weiteren eine neue Website.' },
  },
  {
    stage: 'done', version: '1.15', animal: 'turtle',
    cs: { title: 'Vlastní typy obsahu', text: 'Kurzy, pobočky nebo reference založíte v administraci sami a blokem je ukážete na stránce.' },
    en: { title: 'Your own content types', text: 'Set up courses, branches or testimonials yourself in the admin area and show them on a page with a block.' },
    de: { title: 'Eigene Inhaltstypen', text: 'Kurse, Filialen oder Referenzen legen Sie selbst in der Verwaltung an und zeigen sie mit einem Block auf einer Seite.' },
  },
  {
    stage: 'done', version: '1.12', animal: 'elephant', was: ['Správa více webů'],
    cs: { title: 'Jeden účet pro všechny weby', text: 'Přihlásíte se jednou a mezi svými weby přepínáte přímo v administraci.' },
    en: { title: 'One account for all your websites', text: 'Sign in once and switch between your websites right in the admin area.' },
    de: { title: 'Ein Konto für alle Websites', text: 'Einmal anmelden und direkt in der Verwaltung zwischen Ihren Websites wechseln.' },
  },
  {
    stage: 'done', version: '1.11', animal: 'penguin',
    cs: { title: 'Návštěvnost podle souhlasu s cookies', text: 'Kdo cookies povolí, toho poznáme i při další návštěvě. Ostatní počítáme bez cookies.' },
    en: { title: 'Visitor numbers that follow cookie consent', text: 'Visitors who allow cookies are recognised on their next visit. Everyone else is counted without cookies.' },
    de: { title: 'Besucherzahlen nach Cookie-Zustimmung', text: 'Wer Cookies erlaubt, wird beim nächsten Besuch wiedererkannt. Alle anderen zählen wir ohne Cookies.' },
  },
  {
    stage: 'done', version: '1.10', animal: 'bird',
    cs: { title: 'Obrázky bez čekání', text: 'Menší velikosti obrázků vzniknou hned po nahrání. Stránka plná fotek se načte rychle.' },
    en: { title: 'Pictures without the wait', text: 'Smaller sizes of a picture are made right after upload. A page full of photos loads quickly.' },
    de: { title: 'Bilder ohne Warten', text: 'Kleinere Bildgrößen entstehen gleich nach dem Hochladen. Eine Seite voller Fotos lädt schnell.' },
  },
  {
    stage: 'done', version: '1.8', animal: 'hedgehog',
    cs: { title: 'Kratší menu administrace', text: 'Menu má jeden sloupec a přehledné pořadí. Zprávy z webu jsou hned vedle úvodu.' },
    en: { title: 'A shorter admin menu', text: 'The menu has one column and a clear order. Website messages sit right next to Home.' },
    de: { title: 'Ein kürzeres Menü', text: 'Das Menü hat eine Spalte und eine klare Reihenfolge. Nachrichten von der Website stehen gleich neben der Startseite.' },
  },
  {
    stage: 'done', version: '1.7', animal: 'frog',
    cs: { title: 'Návštěvnost srozumitelně', text: 'Jednoduchý přehled řekne v pár větách, jak se webu daří. Podrobný ukáže všechna čísla.' },
    en: { title: 'Visitor numbers in plain words', text: 'The simple view says in a few sentences how your website is doing. The detailed view shows every number.' },
    de: { title: 'Besucherzahlen verständlich', text: 'Die einfache Ansicht sagt in wenigen Sätzen, wie es Ihrer Website geht. Die ausführliche zeigt alle Zahlen.' },
  },
  {
    stage: 'done', version: '1.4', animal: 'owl',
    cs: { title: 'Návštěvnost od prvního dne', text: 'Každý nový web počítá návštěvy hned od spuštění, bez cookies. Vypnout počítání jde jen v nastavení a až po potvrzení.' },
    en: { title: 'Visits from day one', text: 'Every new website counts its visits from launch, without cookies. Counting can only be switched off in the settings, after you confirm.' },
    de: { title: 'Besucherzahlen ab dem ersten Tag', text: 'Jede neue Website zählt ihre Besuche ab dem Start, ohne Cookies. Ausschalten lässt sich das Zählen nur in den Einstellungen und erst nach einer Bestätigung.' },
  },
  {
    stage: 'done', version: '1.3', animal: 'frog',
    cs: { title: 'Návštěvnost webu v administraci', text: 'Kolik lidí váš web navštívilo, odkud přišli a které stránky čtou, uvidíte přímo v administraci. Žádný další nástroj k tomu nepotřebujete.' },
    en: { title: 'Website visits in the admin area', text: 'See how many people visit your website, where they come from and which pages they read, right in the admin area. You need no other tool for it.' },
    de: { title: 'Besucherzahlen in der Verwaltung', text: 'Wie viele Menschen Ihre Website besuchen, woher sie kommen und welche Seiten sie lesen, sehen Sie direkt in der Verwaltung. Ein weiteres Tool brauchen Sie dafür nicht.' },
  },
  {
    stage: 'done', version: '1.3', animal: 'penguin',
    cs: { title: 'Souhlas s cookies', text: 'Návštěvníci si vyberou, které cookies váš web smí používat. Texty lišty upravíte v administraci a vývojář jí dá vzhled vašeho webu.' },
    en: { title: 'Cookie consent', text: 'Visitors choose which cookies your website may use. You edit the banner’s texts in the admin area, and your developer gives it your website’s look.' },
    de: { title: 'Einwilligung zu Cookies', text: 'Besucher wählen, welche Cookies Ihre Website verwenden darf. Die Texte des Hinweises bearbeiten Sie in der Verwaltung, das Aussehen passt Ihr Entwickler an Ihre Website an.' },
  },
  {
    stage: 'done', version: '1.2', animal: 'octopus',
    cs: { title: 'Napojení dalších aplikací', text: 'Obsah webu můžete číst a upravovat i z jiných aplikací, které podporují standard MCP. U každé určíte, co smí.' },
    en: { title: 'Connect other apps', text: 'Read and edit your website’s content from other apps that support the MCP standard. You decide what each one may do.' },
    de: { title: 'Andere Apps anbinden', text: 'Lesen und bearbeiten Sie die Inhalte Ihrer Website auch aus anderen Apps, die den MCP-Standard unterstützen. Sie legen fest, was jede darf.' },
  },
  {
    // Keeper reads the site status that came in 1.1.
    stage: 'done', version: '1.1', animal: 'keeper',
    cs: { title: 'Keeper: přehled všech webů', text: 'Nový nástroj z rodiny tinyzoo hlídá všechny naše weby. Každou minutu ověří, že běží, a když některý spadne, pošle e-mail. Ukáže také verzi tinyzoo, návštěvnost a platnost certifikátu.' },
    en: { title: 'Keeper: every website in one overview', text: 'A new tool from the tinyzoo family watches all our websites. It checks every minute that they are up and sends an email when one goes down. It also shows each website’s tinyzoo version, visits and certificate expiry.' },
    de: { title: 'Keeper: alle Websites im Blick', text: 'Ein neues Werkzeug aus der tinyzoo-Familie behält alle unsere Websites im Blick. Es prüft jede Minute, ob sie erreichbar sind, und schickt eine E-Mail, wenn eine ausfällt. Außerdem zeigt es für jede Website die tinyzoo-Version, die Besuche und die Gültigkeit des Zertifikats.' },
  },
  {
    stage: 'done', version: '1.0', animal: 'bunny', was: ['Co znamená tinyzoo 1.0'],
    cs: { title: 'Co znamená verze 1', text: 'Po aktualizaci v rámci verze 1 bude váš web dál fungovat bez úprav. Příručku pro editory i dokumentaci pro vývojáře najdete na tomto webu.' },
    en: { title: 'What version 1 means', text: 'Your website keeps working after updates within version 1, with no rework needed. You’ll find the guide for editors and the developer documentation on this site.' },
    de: { title: 'Was Version 1 bedeutet', text: 'Bei Updates innerhalb der Version 1 läuft Ihre Website ohne Anpassungen weiter. Das Handbuch für Redakteure und die Dokumentation für Entwickler finden Sie auf dieser Website.' },
  },
  {
    stage: 'done', version: '0.7', animal: 'koala',
    cs: { title: 'Firemní logo a barva', text: 'Logo a barvu vaší firmy uvidíte v administraci i v e-mailech, třeba v pozvánkách nebo ve zprávách pro obnovu hesla.' },
    en: { title: 'Your logo and brand colour', text: 'Your company’s logo and colour appear in the admin area and in emails such as invitations and password resets.' },
    de: { title: 'Ihr Logo und Ihre Markenfarbe', text: 'Das Logo und die Farbe Ihres Unternehmens erscheinen in der Verwaltung und in E-Mails, etwa in Einladungen oder Nachrichten zum Zurücksetzen des Passworts.' },
  },
  {
    stage: 'done', version: '0.6', animal: 'owl',
    cs: { title: 'Přehled chybějících překladů', text: 'Na úvodní stránce administrace překladatelé vidí, které texty čekají na překlad. Jedním kliknutím si je otevřou v příslušném jazyce.' },
    en: { title: 'Find missing translations', text: 'Translators can see what needs translating on the admin home page. A single click opens the entry in the right language.' },
    de: { title: 'Fehlende Übersetzungen finden', text: 'Auf der Startseite der Verwaltung sehen Übersetzer, welche Texte noch auf eine Übersetzung warten. Mit einem Klick öffnen sie den Eintrag in der passenden Sprache.' },
  },
  {
    stage: 'done', version: '0.6', animal: 'whale',
    cs: { title: 'Samostatné zveřejňování překladů', text: 'Překlad zveřejníte, až bude hotový. Do té doby zůstává na webu původní jazyková verze.' },
    en: { title: 'Publish translations separately', text: 'Publish each translation when it’s ready. In the meantime, visitors can read the original.' },
    de: { title: 'Übersetzungen einzeln veröffentlichen', text: 'Sie können jede Übersetzung einzeln veröffentlichen, sobald sie fertig ist. Bis dahin bleibt die ursprüngliche Sprachfassung auf der Website verfügbar.' },
  },
  {
    stage: 'done', version: '0.6', animal: 'hedgehog',
    cs: { title: 'Vlastní role v týmu', text: 'K rolím administrátora, editora a autora můžete přidat vlastní, třeba překladatele. U každého pole určíte, kdo ho smí upravovat.' },
    en: { title: 'Custom roles for your team', text: 'Add roles such as translator alongside administrator, editor and author. Set who can edit each field.' },
    de: { title: 'Eigene Rollen für Ihr Team', text: 'Ergänzen Sie die Rollen für Administratoren, Redakteure und Autoren um eigene Rollen, etwa für Übersetzer. Für jedes Feld legen Sie fest, wer es bearbeiten darf.' },
  },
  {
    stage: 'done', version: '0.6', animal: 'turtle',
    cs: { title: 'Rychlejší založení webu', text: 'Vývojář založí web jedním příkazem a rovnou vybere jeho jazyky i části. Obsah můžete upravovat od prvního dne.' },
    en: { title: 'Set up a website faster', text: 'Your developer sets up the website with one command and chooses its languages and sections. You can edit content from day one.' },
    de: { title: 'Schneller zur eigenen Website', text: 'Ihr Entwickler richtet die Website mit einem Befehl ein und wählt dabei Sprachen und Bereiche aus. Sie können die Inhalte vom ersten Tag an bearbeiten.' },
  },
  {
    stage: 'done', version: '0.2', animal: 'penguin',
    cs: { title: 'Rozšíření webu', text: 'Web můžete rozšířit o funkce, které mají vlastní místo v administraci. První doplněk přidává formuláře i přehled zpráv od návštěvníků.' },
    en: { title: 'Extend your website', text: 'Add features with their own section in the admin area. The first add-on gives you forms and a place to read messages from visitors.' },
    de: { title: 'Ihre Website erweitern', text: 'Neue Funktionen erhalten einen eigenen Bereich in der Verwaltung. Die erste Erweiterung bringt Formulare und eine Übersicht der eingegangenen Nachrichten.' },
  },
  {
    stage: 'done', version: '0.2', animal: 'elephant',
    cs: { title: 'Od návrhu ke zveřejnění', text: 'Stránky skládáte z hotových částí a hned vidíte náhled. Články můžete zveřejnit hned nebo v naplánovaný čas a starší verzi kdykoli obnovit.' },
    en: { title: 'From draft to publication', text: 'Build pages from ready-made sections and preview them as you go. Publish articles straight away or schedule them, and restore earlier versions at any time.' },
    de: { title: 'Vom Entwurf zur Veröffentlichung', text: 'Sie bauen Seiten aus fertigen Bausteinen und sehen sofort eine Vorschau. Beiträge veröffentlichen Sie sofort oder zum gewählten Termin und können jederzeit eine frühere Fassung wiederherstellen.' },
  },
]

/**
 * Add the plans the site does not have yet (by Czech title), and the English or German
 * text of a seeded plan that lacks it. `req(method, path, body)` is the caller's signed-in
 * admin API request (it throws on an error status). Returns how many plans it added.
 */
export async function seedPlans(req, { update = false } = {}) {
  // Every plan the site has (the admin API gives at most 100 a page).
  const existing = []
  for (let page = 1; ; page++) {
    const res = await req('GET', `/api/cms/plan?limit=100&page=${page}`)
    const rows = res?.rows ?? []
    existing.push(...rows)
    if (!rows.length || existing.length >= (res?.total ?? 0)) break
  }
  const byTitle = new Map(existing.map((row) => [String(row.title ?? '').trim(), row]))
  let position = Math.max(0, ...existing.map((row) => Number(row.position) || 0))
  let added = 0
  let translated = 0
  let updated = 0
  for (const plan of PLANS) {
    const { cs, en, de, was = [], ...shared } = plan
    const found = [cs.title, ...was].map((t) => byTitle.get(t)).find(Boolean)
    if (found && update) {
      // Bring it up to this file: the shared fields and the Czech text, then each translation.
      await req('PATCH', `/api/cms/plan/${found.id}`, { ...cs, version: null, animal: null, ...shared })
      await req('PATCH', `/api/cms/plan/${found.id}?locale=en`, en)
      await req('PATCH', `/api/cms/plan/${found.id}?locale=de`, de)
      updated++
      continue
    }
    if (found) {
      // Seeded before: add a translation only where there is none (a run that stopped after the Czech).
      const { row } = await req('GET', `/api/cms/plan/${found.id}`)
      const have = new Set(row?.__locales ?? [])
      for (const [locale, text] of [['en', en], ['de', de]]) {
        if (have.has(locale)) continue
        await req('PATCH', `/api/cms/plan/${found.id}?locale=${locale}`, text)
        translated++
      }
      continue
    }
    const res = await req('POST', '/api/cms/plan', { ...cs, version: null, ...shared, position: ++position })
    const id = (res.row ?? res).id
    await req('PATCH', `/api/cms/plan/${id}?locale=en`, en)
    await req('PATCH', `/api/cms/plan/${id}?locale=de`, de)
    added++
  }
  const kept = existing.length ? `, ${existing.length} the site had left as they were` : ''
  const filled = translated ? `, ${translated} missing translation${translated === 1 ? '' : 's'} added` : ''
  if (update) console.log(`✓ plans: ${updated} brought up to date, ${added} added (cs, en, de)`)
  else console.log(added || translated ? `✓ plans: ${added} added (cs, en, de)${filled}${kept}` : `· plans: the site has all ${PLANS.length}, left alone`)
  return added
}
