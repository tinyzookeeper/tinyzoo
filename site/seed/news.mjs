// The news posts in Czech, English and German, keyed by the Czech address.
// Bodies are short Markdown: paragraphs, "## " headings, "- " lists, [text](href), **bold**
// and [[SHOT <name> | <alt>]] for a picture from seed/media (<name>.<lang>.jpg, else <name>.jpg);
// a picture whose file is missing is left out together with its lead-in sentence.
export default {
  "pripojte-asistenta": {
    "cs": {
      "title": "Připojte k webu svého AI asistenta",
      "slug": "pripojte-asistenta",
      "perex": "Claude, ChatGPT, Cursor nebo VS Code se k webu přihlásí vaším účtem. Žádný token nemusíte ručně vytvářet ani kopírovat.",
      "body": "Pokud při psaní textů používáte AI asistenta, nemusíte už hotové články nebo nové ceny přepisovat tam a zpět. Claude, ChatGPT, Claude Code, Cursor, VS Code i další programy s podporou MCP se teď připojí přímo k obsahu vašeho webu.\n\nNa stránce **Váš účet** najdete novou sekci **Připojit AI asistenta**. Je v ní adresa vašeho webu s tlačítkem pro zkopírování i přesný postup pro jednotlivé programy. Pro Cursor a VS Code stačí jediné kliknutí na **Přidat do Cursoru** nebo **Přidat do VS Code**.\n\nTakhle vypadá sekce Připojit AI asistenta na stránce Váš účet:\n\n[[SHOT connect-assistant | Stránka Váš účet s otevřenou sekcí Připojit AI asistenta: adresa MCP ke zkopírování a postup připojení pro vybraný program]]\n\nPřihlášení proběhne přímo v administraci vašeho webu. Vyberete, co asistent smí – třeba jen číst, připravovat koncepty, nebo i zveřejňovat a nahrávat soubory – a ke kterým sekcím se dostane. Nikdy nedostane víc práv, než má vaše role, a správa účtů i týmu zůstává vždy v administraci.\n\nKaždou úpravu od asistenta uvidíte v historii změn pod vaším jménem. Připojený program najdete dole v části **Přístupové tokeny** a tlačítkem **Zrušit** ho kdykoli hned odpojíte. Pro skripty a programy, které se neumí přihlásit samy, tam dál můžete vytvořit klasický token.\n\nPodrobný popis připojení a přehled oprávnění najdete v kapitole [The MCP server](/en/docs/developers/mcp) v dokumentaci (v angličtině)."
    },
    "en": {
      "title": "Connect your AI assistant to your website",
      "slug": "connect-your-assistant",
      "perex": "Claude, ChatGPT, Cursor or VS Code sign in to your website with your account. No token to create or copy by hand.",
      "body": "If you use an AI assistant when writing copy or updating prices, you no longer have to copy everything back and forth. Claude, ChatGPT, Claude Code, Cursor, VS Code and other MCP clients can now connect straight to your website’s content.\n\nOn **Your account**, you will find a new **Connect an AI assistant** section. It shows your website’s MCP address with a copy button and the exact steps for each program. For Cursor and VS Code, one click on **Add to Cursor** or **Add to VS Code** sets everything up.\n\nThis is what the Connect an AI assistant section looks like on your account page:\n\n[[SHOT connect-assistant | Your account page with the Connect an AI assistant section open: the MCP address to copy and the setup steps for a chosen program]]\n\nSigning in happens right inside your website’s admin area. You choose what the assistant may do – read only, prepare drafts, publish or upload files – and which sections it can reach. It never gets more rights than your role allows, and accounts and team settings always stay in the admin area.\n\nEvery change the assistant makes appears in entry history under your name. Each connected program is listed under **Access tokens**, where one click on **Revoke** cuts its access straight away. Scripts and tools that cannot sign in on their own can still use a manual access token made there.\n\nFull setup notes and the list of permissions are in [The MCP server](/en/docs/developers/mcp) in the documentation."
    },
    "de": {
      "title": "Verbinden Sie Ihren KI-Assistenten mit Ihrer Website",
      "slug": "assistent-verbinden",
      "perex": "Claude, ChatGPT, Cursor oder VS Code melden sich mit Ihrem Konto bei Ihrer Website an. Kein Token zum Erstellen oder Kopieren.",
      "body": "Wenn Sie beim Schreiben von Texten oder Pflegen neuer Preise einen KI-Assistenten nutzen, müssen Sie nichts mehr hin- und herkopieren. Claude, ChatGPT, Claude Code, Cursor, VS Code und weitere MCP-Programme verbinden sich jetzt direkt mit den Inhalten Ihrer Website.\n\nAuf der Seite **Ihr Konto** finden Sie den neuen Abschnitt **KI-Assistenten verbinden**. Dort stehen die MCP-Adresse Ihrer Website zum Kopieren und die genauen Schritte für jedes Programm. Für Cursor und VS Code genügt ein Klick auf **Zu Cursor hinzufügen** oder **Zu VS Code hinzufügen**.\n\nSo sieht der Abschnitt KI-Assistenten verbinden auf Ihrer Kontoseite aus:\n\n[[SHOT connect-assistant | Die Seite Ihr Konto mit geöffnetem Abschnitt KI-Assistenten verbinden: die MCP-Adresse zum Kopieren und die Schritte für ein gewähltes Programm]]\n\nDie Anmeldung findet direkt in der Verwaltung Ihrer Website statt. Sie wählen aus, was der Assistent darf – etwa nur lesen, Entwürfe anlegen, veröffentlichen oder Dateien hochladen – und auf welche Bereiche er zugreifen kann. Er erhält nie mehr Rechte als Ihre eigene Rolle, und Konten sowie Team-Einstellungen bleiben immer in der Verwaltung.\n\nJede Änderung des Assistenten erscheint unter Ihrem Namen im Änderungsverlauf. Jede Verbindung steht unten unter **Zugriffstokens**, und ein Klick auf **Widerrufen** beendet sie sofort. Für Skripte und Programme, die sich nicht selbst anmelden können, erstellen Sie dort weiterhin ein klassisches Token.\n\nAlle Einzelheiten zu Verbindung und Rechten stehen im Leitfaden [The MCP server](/en/docs/developers/mcp) in der Dokumentation (auf Englisch)."
    }
  },
  "kdo-dalsi-cte-web": {
    "cs": {
      "title": "Kdo další čte váš web: vyhledávače a AI asistenti",
      "slug": "kdo-dalsi-cte-web",
      "perex": "Návštěvnost nově ukazuje i roboty, odděleně od skutečných lidí. A v nastavení určíte, kterým z nich web otevřete.",
      "body": "Na váš web nechodí jen zákazníci. Čtou ho také vyhledávače, aby ho ukázaly ve výsledcích, i AI asistenti, když se jich někdo zeptá na vaši otevírací dobu nebo služby. V číslech o lidských návštěvnících se roboti nikdy neukazují – teď mají vlastní přehled.\n\nNa stránce **Návštěvnost** přibyla karta **Kdo další čte váš web?**. Rozděluje načtené stránky do čtyř skupin: **AI asistenti** (například ChatGPT, Claude nebo Perplexity, když otevřou stránku na dotaz uživatele), **Vyhledávače**, **AI roboti** a **Ostatní roboti** (náhledy odkazů v aplikacích, kontrolní nástroje a podobně). V zobrazení **Jednoduše** uvidíte souhrn lidskou řečí, v zobrazení **Podrobně** i každého robota podle jména. Ukládá se jen jméno robota a den, nic víc.\n\nTakhle vypadá karta s přehledem robotů na stránce Návštěvnost:\n\n[[SHOT robots-card | Stránka Návštěvnost s kartou Kdo další čte váš web?: souhrn o AI asistentech a čtyři skupiny robotů s počtem načtených stránek]]\n\nV **Nastavení › Vyhledávače a AI** pak administrátor určí, co má web robotům AI vzkazovat v souboru robots.txt:\n\n- **Všichni** – AI asistenti mohou odpovídat podle vašeho webu a AI firmy se z něj mohou i učit.\n- **Všichni kromě trénování AI** – roboty sbírající texty pro trénování požádáte, ať web nečtou, ale asistenti vaše stránky dál otevřou, když se jich někdo zeptá.\n- **Žádná AI** – požádáte všechny roboty AI, včetně asistentů, ať web nečtou.\n\nTakhle vypadá výběr v Nastavení › Vyhledávače a AI:\n\n[[SHOT robots-settings | Nastavení › Vyhledávače a AI se třemi volbami přístupu pro roboty AI: Všichni, Všichni kromě trénování AI a Žádná AI]]\n\nVyhledávačů jako Google nebo Seznam se tato volba netýká – ty smějí web číst vždy. Každá veřejná stránka má navíc automaticky přehlednou kopii v Markdownu (a seznam stránek v llms.txt), aby si AI nástroje přečetly váš text přesně a bez zbytečného balastu.\n\nJak počítání robotů funguje do detailu, popisuje kapitola [Analytics](/en/docs/developers/analytics) v dokumentaci (v angličtině)."
    },
    "en": {
      "title": "Who else reads your website: search engines and AI assistants",
      "slug": "who-else-reads-your-website",
      "perex": "The Visitors page now shows robots too, kept separate from human visitors. And in the settings you choose which AI robots may read your website.",
      "body": "Customers are not the only ones reading your website. Search engines read it to list your pages, and AI assistants open it when someone asks about your opening hours or services. Robots never mix into your human visitor numbers – now they have a quiet overview of their own.\n\nOn the **Visitors** page, a new card called **Who else reads your website?** groups loaded pages into four buckets: **AI assistants** (such as ChatGPT, Claude or Perplexity opening a page because someone asked them), **Search engines**, **AI crawlers** and **Other robots** (link previews, monitors and similar tools). The **Simple** view sums it up in plain words; switch to **Detailed** to see every robot by name. Only the robot’s name and the day are kept.\n\nThis is what the robots card looks like on the Visitors page:\n\n[[SHOT robots-card | The Visitors page with the Who else reads your website? card: a plain-language summary of AI assistants and the four robot groups with page counts]]\n\nUnder **Settings › Search engines and AI**, an administrator chooses what your website’s robots.txt tells AI robots:\n\n- **Everyone** – AI assistants can answer using your website, and AI companies may also learn from it.\n- **Everyone except AI training** – crawlers that collect text for training are asked to stay away, while AI assistants still open your pages when someone asks them.\n- **No AI at all** – every AI robot, assistants included, is asked to stay away.\n\nThis is what the choice looks like under Settings › Search engines and AI:\n\n[[SHOT robots-settings | Settings › Search engines and AI showing the three choices for AI robots: Everyone, Everyone except AI training, and No AI at all]]\n\nSearch engines such as Google and Bing are never affected and may always read your website. Every public page also has an automatic Markdown copy (alongside an llms.txt index), so AI tools read your actual words cleanly and accurately.\n\nHow robot counting works in detail is explained in the [Analytics](/en/docs/developers/analytics) chapter of the documentation."
    },
    "de": {
      "title": "Wer Ihre Website noch liest: Suchmaschinen und KI-Assistenten",
      "slug": "wer-ihre-website-noch-liest",
      "perex": "Die Seite Besucher zeigt jetzt auch Roboter, getrennt von echten Menschen. Und in den Einstellungen legen Sie fest, welche KI-Roboter Ihre Website lesen dürfen.",
      "body": "Nicht nur Kundinnen und Kunden lesen Ihre Website. Auch Suchmaschinen rufen sie auf, um sie in den Ergebnissen zu zeigen, und KI-Assistenten öffnen sie, wenn jemand nach Ihren Öffnungszeiten oder Leistungen fragt. In den menschlichen Besucherzahlen tauchen Roboter nie auf – dafür haben sie jetzt eine eigene Übersicht.\n\nAuf der Seite **Besucher** gibt es die neue Karte **Wer liest Ihre Website noch?**. Sie teilt die geladenen Seiten in vier Gruppen ein: **KI-Assistenten** (etwa ChatGPT, Claude oder Perplexity, wenn jemand sie fragt), **Suchmaschinen**, **KI-Crawler** und **Andere Roboter** (Link-Vorschauen, Prüfwerkzeuge und Ähnliches). In der Ansicht **Einfach** sehen Sie eine kurze Zusammenfassung, in **Ausführlich** jeden Roboter mit Namen. Gespeichert werden nur der Name des Roboters und der Tag.\n\nSo sieht die Karte mit den Robotern auf der Seite Besucher aus:\n\n[[SHOT robots-card | Die Seite Besucher mit der Karte Wer liest Ihre Website noch?: kurze Zusammenfassung zu KI-Assistenten und die vier Robotergruppen mit Seitenzahlen]]\n\nUnter **Einstellungen › Suchmaschinen und KI** legt ein Administrator fest, was die Datei robots.txt den KI-Robotern mitteilt:\n\n- **Alle** – KI-Assistenten können mit Ihrer Website antworten, und KI-Firmen dürfen auch daraus lernen.\n- **Alle außer KI-Training** – Crawler, die Texte fürs Training sammeln, werden gebeten fernzubleiben, während KI-Assistenten Ihre Seiten auf Anfrage weiter öffnen.\n- **Gar keine KI** – alle KI-Roboter, einschließlich Assistenten, werden gebeten fernzubleiben.\n\nSo sieht die Auswahl unter Einstellungen › Suchmaschinen und KI aus:\n\n[[SHOT robots-settings | Einstellungen › Suchmaschinen und KI mit den drei Optionen für KI-Roboter: Alle, Alle außer KI-Training und Gar keine KI]]\n\nSuchmaschinen wie Google oder Bing betrifft diese Wahl nicht – sie dürfen Ihre Website immer lesen. Jede öffentliche Seite hat außerdem automatisch eine übersichtliche Markdown-Kopie (samt Übersicht unter llms.txt), damit KI-Werkzeuge Ihre Texte sauber und genau erfassen.\n\nWie das Zählen von Robotern im Einzelnen funktioniert, beschreibt das Kapitel [Analytics](/en/docs/developers/analytics) in der Dokumentation (auf Englisch)."
    }
  },
  "vlastni-typy-obsahu": {
    "cs": {
      "title": "Kurzy, pobočky, reference: vlastní typy obsahu",
      "slug": "vlastni-typy-obsahu",
      "perex": "Novou sekci webu si administrátor založí sám v nastavení, vybere její pole a její kartu navrhne přímo v náhledu stránky.",
      "body": "Podnikání se mění. Kavárna začne pořádat degustace, studio otevře nové kurzy, řemeslník chce přidat katalog hotových realizací nebo reference. Teď kvůli tomu nemusíte pokaždé upravovat kód webu.\n\nV **Nastavení › Typy obsahu** (nebo přímo přes **Nový typ obsahu…** v menu pod **Obsah**) si administrátor založí vlastní typ – třeba **Kurzy**. Vybere pro něj pole, která potřebuje: název, termín, cenu, fotku, výběr z možností, soubor ke stažení nebo propojení na záznam jiného typu, například lektora. Určí také, jestli záznamy začínají jako koncepty a jestli má každý vlastní stránku.\n\nTakhle vypadá založený typ obsahu s vlastními poli:\n\n[[SHOT custom-type | Nastavení › Typy obsahu: vlastní typ Kurzy s poli pro název, termín, cenu a fotku]]\n\nNový typ se hned chová stejně jako ostatní části administrace. Má vlastní seznam, přehledný formulář, koncepty i zveřejňování. Pokud mají záznamy vlastní stránky, každý zveřejněný záznam se sám zařadí do vyhledávání na webu i do mapy webu.\n\nNa jakoukoli stránku pak kurzy dostanete jako sekci a vzhled karty poskládáte rovnou v náhledu – vyberete, která pole se mají zobrazit, změníte jejich pořadí a okamžitě vidíte výsledek na všech kartách najednou.\n\nTakhle se přímo v náhledu skládá karta pro vlastní typ obsahu:\n\n[[SHOT custom-type-card | Úprava vzhledu karty Kurzy přímo v náhledu stránky: výběr polí a uspořádání prvků na kartě]]\n\nKdyž typ obsahu nebo pole později odeberete, nic se neztratí. Schová se i s obsahem v části **Odebrané** a kdykoli ho vrátíte tlačítkem **Obnovit**. Natrvalo ho odstraní jen administrátor volbou **Smazat natrvalo**.\n\nTechnické podrobnosti a napojení na vlastní kód popisuje návod [Content types made in the admin](/en/docs/developers/custom-types) v dokumentaci (v angličtině)."
    },
    "en": {
      "title": "Courses, branches, testimonials: your own content types",
      "slug": "your-own-content-types",
      "perex": "An administrator can add a new section to the website right in the settings, pick its fields and shape its card straight in the page preview.",
      "body": "A small business evolves. A café starts running tastings, a studio opens new courses, a craftsperson wants to list finished jobs or client testimonials. You no longer need a developer to change the code every time you want a new kind of list on your website.\n\nUnder **Settings › Content types** (or via **New content type…** in the **Content** menu), an administrator creates a type of their own – **Courses**, for example. You choose the fields it needs: name, date, price, photo, a choice list, a downloadable file or a link to an entry of another type, such as the instructor. You also decide whether entries start as drafts and whether each one gets its own page.\n\nThis is what a custom content type with its fields looks like:\n\n[[SHOT custom-type | Settings › Content types: a custom type called Courses with fields for name, date, price and photo]]\n\nThe new type behaves just like every other section in the admin area. It has its own list, form, drafts and publishing. When entries have their own pages, every published entry joins the website search and sitemap automatically.\n\nTo show those entries on any page, add a section for the type and shape its card straight in the preview – pick which fields appear, arrange them in the order you want and watch every card update at once.\n\nThis is how you shape a custom type’s card right in the preview:\n\n[[SHOT custom-type-card | Designing the Courses card directly in the page preview: choosing which fields to show and arranging the card’s layout]]\n\nIf you later remove a content type or a field, nothing is lost. It moves to **Removed** along with its content, ready to bring back any time with **Restore**. Only an administrator can erase it with **Delete for good**.\n\nTechnical details and developer tooling are covered in [Content types made in the admin](/en/docs/developers/custom-types) in the documentation."
    },
    "de": {
      "title": "Kurse, Filialen, Referenzen: eigene Inhaltstypen",
      "slug": "eigene-inhaltstypen",
      "perex": "Administratoren legen neue Bereiche direkt in den Einstellungen an, wählen die Felder und gestalten die Karte direkt in der Seitenvorschau.",
      "body": "Ein kleiner Betrieb entwickelt sich weiter. Ein Café bietet plötzlich Verkostungen an, ein Studio startet neue Kurse, ein Handwerksbetrieb möchte Referenzen oder abgeschlossene Projekte zeigen. Dafür muss nicht jedes Mal der Code der Website geändert werden.\n\nUnter **Einstellungen › Inhaltstypen** (oder direkt über **Neuer Inhaltstyp …** im Menü unter **Inhalte**) legt ein Administrator einen eigenen Typ an – zum Beispiel **Kurse**. Sie wählen die Felder, die Sie brauchen: Name, Termin, Preis, Foto, eine Auswahl, eine Datei zum Herunterladen oder eine Verknüpfung zu einem anderen Typ, etwa der Kursleitung. Außerdem legen Sie fest, ob Einträge als Entwurf starten und ob jeder Eintrag eine eigene Seite bekommt.\n\nSo sieht ein eigener Inhaltstyp mit seinen Feldern aus:\n\n[[SHOT custom-type | Einstellungen › Inhaltstypen: ein eigener Typ Kurse mit Feldern für Name, Termin, Preis und Foto]]\n\nDer neue Typ verhält sich sofort wie jeder andere Bereich der Verwaltung. Er hat eine eigene Liste, ein Formular, Entwürfe und Veröffentlichung. Wenn der Typ eigene Seiten hat, erscheint jeder veröffentlichte Eintrag von selbst in der Website-Suche und in der Sitemap.\n\nAuf jeder beliebigen Seite zeigen Sie die Einträge als eigenen Abschnitt und gestalten die Karte direkt in der Vorschau – Sie wählen die angezeigten Felder, ordnen sie an und sehen das Ergebnis sofort auf allen Karten zugleich.\n\nSo gestalten Sie die Karte eines eigenen Inhaltstyps direkt in der Vorschau:\n\n[[SHOT custom-type-card | Gestaltung der Karte für Kurse direkt in der Seitenvorschau: Felder auswählen und Aufbau der Karte festlegen]]\n\nWenn Sie einen Inhaltstyp oder ein Feld später entfernen, geht nichts verloren. Beides landet samt Inhalten unter **Entfernt** und lässt sich jederzeit mit **Wiederherstellen** zurückholen. Nur ein Administrator löscht beides dauerhaft über **Endgültig löschen**.\n\nTechnische Details und Werkzeuge für Entwickler beschreibt die Anleitung [Content types made in the admin](/en/docs/developers/custom-types) in der Dokumentation (auf Englisch)."
    }
  },
  "upravy-na-strance": {
    "cs": {
      "title": "Stránku upravíte přímo na stránce",
      "slug": "upravy-na-strance",
      "perex": "Klikněte v náhledu na nadpis, cenu nebo otevírací dobu a rovnou pište. Části stránky přesunete, zkopírujete nebo smažete tam, kde je vidíte.",
      "body": "Náhled vedle formuláře už neslouží jen k prohlížení. Teď v něm stránku přímo upravujete, takže přesně vidíte, co měníte a jak bude výsledek vypadat pro návštěvníky.\n\nKliknutím v náhledu vyberete jednu část stránky a formulář vedle se zúží jen na ni – nemusíte hledat správné políčko v dlouhém seznamu. Zpátky na celou stránku se kdykoli vrátíte přes **Všechny sekce**. Nadpis nebo jiný text přepíšete rovnou na stránce. Funguje to i pro ceny, otevírací dobu, položky jídelního lístku nebo oznámení uložená v jiné části administrace. Všechny úpravy – stránku i změněné záznamy – pak uložíte jedním kliknutím na **Uložit**.\n\nTakhle vypadá úprava textu přímo v náhledu stránky:\n\n[[SHOT on-page-edit | Náhled stránky s vybranou sekcí a textem, který se přepisuje přímo na stránce, zatímco panel vedle ukazuje jen tuto sekci]]\n\nČásti stránky můžete v náhledu také přesouvat přetažením nebo šipkami, zkopírovat je, smazat, nebo mezi dvě stávající vložit novou sekci. Nad náhledem máte po ruce tlačítka **Zpět** a **Znovu**, takže se nebojíte experimentovat. A když kliknete na text, který patří k pevnému designu webu, administrace vám to rovnou napíše.\n\nMysleli jsme i na rychlé úpravy z mobilu – třeba když potřebujete z kavárny upravit dnešní otevírací dobu. Na telefonu otevřete náhled klepnutím na tlačítko **Náhled** hned vedle **Uložit**. Náhled vyplní obrazovku a nastavení vybrané části se vysune zespodu. Jedním klepnutím sekci vyberete, dvojím klepnutím začnete psát a změny uložíte rovnou z lišty náhledu.\n\nTakhle vypadají úpravy stránky na telefonu:\n\n[[SHOT on-page-phone | Úprava stránky na telefonu: náhled přes celou obrazovku a nastavení vybrané sekce vysunuté zespodu]]\n\nJak funguje živý náhled, koncepty a zveřejňování, popisuje kapitola [Zveřejnění, naplánování, náhled](/dokumentace/pro-editory/zverejneni-a-nahled) v příručce pro editory."
    },
    "en": {
      "title": "Edit a page right on the page",
      "slug": "edit-on-the-page",
      "perex": "Click a heading, price or opening hours in the preview and start typing. Move, copy or delete parts of the page right where you see them.",
      "body": "The preview beside the form is no longer just for looking. You can now edit straight inside it, so you always see what you are changing and how visitors will read it.\n\nClick any section in the preview to select it, and the panel beside it focuses on that section alone – no scrolling through a long form to find the right field. **All sections** takes you back whenever you need the full page. Rewrite a heading or line of text right where it sits. That works even for prices, opening hours, menu items or notices stored elsewhere in the admin area. When you click **Save**, one button stores the page together with every entry or setting you touched.\n\nThis is what editing text right on the page looks like:\n\n[[SHOT on-page-edit | The page preview with one section selected and its text being edited directly on the page, while the panel beside it shows only that section]]\n\nYou can also drag sections into a new order, move them with the arrows, duplicate or delete them, or insert a new section between two existing ones. **Undo** and **Redo** sit right above the preview, so trying a layout change is effortless. And if you click text that is part of the website’s fixed design, the admin area tells you plainly.\n\nQuick edits on a phone work just as smoothly – handy when you need to change today’s hours from the counter. Tap **Preview** right beside **Save** in the top bar. The preview fills the screen and the selected section’s panel slides up from the bottom. Tap once to select a section, double-tap a text to start typing, and save straight from the preview bar.\n\nThis is what editing a page looks like on a phone:\n\n[[SHOT on-page-phone | Editing a page on a phone: the preview filling the screen with the selected section’s settings slid up from the bottom]]\n\nHow the live preview, drafts and publishing work is covered in the [Publishing, scheduling, preview](/en/docs/editors/publishing-and-preview) chapter of the editors’ guide."
    },
    "de": {
      "title": "Seiten direkt auf der Seite bearbeiten",
      "slug": "auf-der-seite-bearbeiten",
      "perex": "Klicken Sie in der Vorschau auf eine Überschrift, einen Preis oder Öffnungszeiten und schreiben Sie los. Teile der Seite verschieben, kopieren oder löschen Sie direkt dort, wo Sie sie sehen.",
      "body": "Die Vorschau neben dem Formular ist nicht mehr nur zum Ansehen da. Sie bearbeiten Ihre Seite jetzt direkt darin und sehen sofort, was Sie ändern und wie es für Besucher wirkt.\n\nEin Klick in der Vorschau wählt einen Abschnitt aus, und das Formular daneben zeigt nur diesen einen Teil – langes Suchen entfällt. Über **Alle Abschnitte** kehren Sie jederzeit zur ganzen Seite zurück. Überschriften und Texte schreiben Sie direkt auf der Seite um. Das klappt sogar bei Preisen, Öffnungszeiten, Gerichten oder Hinweisen, die an anderer Stelle in der Verwaltung liegen. Ein Klick auf **Speichern** sichert die Seite gemeinsam mit allen geänderten Einträgen.\n\nSo sieht das Bearbeiten von Text direkt in der Seitenvorschau aus:\n\n[[SHOT on-page-edit | Die Seitenvorschau mit einem gewählten Abschnitt und Text, der direkt auf der Seite bearbeitet wird, während das Formular daneben nur diesen Abschnitt zeigt]]\n\nAbschnitte lassen sich in der Vorschau auch ziehen oder per Pfeil verschieben, duplizieren, löschen oder zwischen zwei bestehenden neu einfügen. Über der Vorschau stehen **Rückgängig** und **Wiederholen** bereit, sodass Sie Änderungen in Ruhe ausprobieren können. Klicken Sie auf einen Text, der fest zum Design der Website gehört, weist die Verwaltung Sie klar darauf hin.\n\nAuch schnelle Änderungen unterwegs am Smartphone gehen leicht von der Hand – etwa wenn Sie kurzfristig die Öffnungszeiten anpassen. Tippen Sie in der oberen Leiste auf **Vorschau** neben **Speichern**. Die Vorschau füllt den Bildschirm, und die Einstellungen des gewählten Abschnitts schieben sich von unten hoch. Einmal tippen wählt den Abschnitt, zweimal tippen startet das Schreiben, und gespeichert wird direkt aus der Vorschauleiste.\n\nSo sieht das Bearbeiten einer Seite auf dem Smartphone aus:\n\n[[SHOT on-page-phone | Seitenbearbeitung auf dem Smartphone: die Vorschau im Vollbild und die Einstellungen des gewählten Abschnitts von unten hochgeschoben]]\n\nWie Live-Vorschau, Entwürfe und Veröffentlichung zusammenspielen, erklärt das Kapitel [Veröffentlichen, Planen, Vorschau](/de/dokumentation/redaktion/veroeffentlichen-und-vorschau) im Handbuch für die Redaktion."
    }
  },
  "emaily-s-vasim-logem": {
    "cs": {
      "title": "E-maily s logem a barvami vašeho webu",
      "slug": "emaily-s-vasim-logem",
      "perex": "Zprávy z kontaktních formulářů, pozvánky do týmu i obnova hesla nově nesou logo a barvy vašeho webu. V češtině, angličtině i němčině.",
      "body": "Když vám přijde poptávka z webu nebo pozvete kolegu do administrace, e-mail by měl na první pohled patřit k vaší firmě. Každý e-mail, který váš web odešle, má proto nový vzhled i jasnější texty v češtině, angličtině a němčině.\n\nNahoře stojí vaše logo (nebo výrazný název webu, pokud logo nenahrajete), tlačítka a rámečky nesou barvu vašeho webu a v patičce najdete jeho název i adresu. Týká se to zpráv z formulářů, pozvánek do týmu, obnovy hesla i upozornění na změnu přihlašovacího e-mailu. Všechny e-maily se dobře čtou na telefonu i v tmavém režimu poštovních aplikací.\n\nTakhle vypadá zpráva z kontaktního formuláře s logem a barvou webu:\n\n[[SHOT email-form | E-mail se zprávou z kontaktního formuláře: nahoře logo a barva webu, text zprávy ve vlastním rámečku a pod ním tlačítka Odpovědět a Otevřít v administraci]]\n\nU zpráv z kontaktního formuláře je v předmětu vždy název webu. Pokud vám do jedné schránky chodí poptávky z více webů, hned poznáte, odkud zpráva přišla. Samotný text návštěvníka má vlastní rámeček a pod ním jsou přehledně ostatní vyplněná pole.\n\nPod zprávou najdete dvě tlačítka: **Odpovědět** rovnou otevře odpověď na adresu návštěvníka, a **Otevřít v administraci** vás vezme přímo na uloženou zprávu, kde si ji můžete označit jako vyřízenou.\n\nKdo zprávy z formulářů dostává a jak s nimi v administraci pracovat, popisuje kapitola [Zprávy z formulářů](/dokumentace/pro-editory/zpravy-z-formularu) v příručce pro editory."
    },
    "en": {
      "title": "Emails with your website’s logo and colours",
      "slug": "emails-with-your-logo",
      "perex": "Contact-form messages, team invitations and password resets now carry your website’s logo and colours, in Czech, English and German.",
      "body": "When an enquiry arrives from your website or you invite a colleague to the admin area, the email should look like it belongs to your business straight away. Every email your website sends now has a clean new design and clearer wording in Czech, English and German.\n\nEach email opens with your logo (or your website’s name in bold if no logo is set), uses your brand colour for buttons and tinted boxes, and finishes with your website’s name and address at the bottom. This covers contact-form messages, team invitations, password resets and sign-in email notices. Every email reads cleanly on phones and in dark-mode mail apps.\n\nThis is what a contact-form email looks like with a website’s logo and colour:\n\n[[SHOT email-form | A contact-form email carrying a website’s own logo and colour, with the visitor’s message in its own box and the Reply and Open in the admin buttons below]]\n\nContact-form emails now always include your website’s name in the subject line. If one inbox hears from several websites, you can tell them apart at a glance. The visitor’s message stands out in its own box, with the rest of the filled-in fields laid out underneath.\n\nBelow the message sit two buttons: **Reply** starts an email straight back to the visitor, and **Open in the admin** takes you directly to the saved message so you can mark it handled.\n\nWho receives form emails and how to manage messages in the admin area is explained in the [Form messages](/en/docs/editors/form-messages) chapter of the editors’ guide."
    },
    "de": {
      "title": "E-Mails mit Logo und Farben Ihrer Website",
      "slug": "e-mails-mit-ihrem-logo",
      "perex": "Nachrichten aus Kontaktformularen, Teameinladungen und Passwort-E-Mails tragen jetzt Logo und Farben Ihrer Website – auf Deutsch, Englisch und Tschechisch.",
      "body": "Wenn eine Anfrage über Ihre Website eingeht oder Sie eine Kollegin in die Verwaltung einladen, sollte die E-Mail auf den ersten Blick zu Ihrem Betrieb passen. Jede E-Mail, die Ihre Website verschickt, hat deshalb ein neues Erscheinungsbild und klarere Texte auf Deutsch, Englisch und Tschechisch.\n\nOben steht Ihr Logo (oder der Name Ihrer Website in Fettschrift, falls kein Logo hinterlegt ist), Schaltflächen und Felder tragen Ihre Markenfarbe, und unten stehen Name und Adresse Ihrer Website. Das gilt für Formularnachrichten, Teameinladungen, Passwort-E-Mails und Hinweise bei einer Änderung der Anmelde-E-Mail. Alle E-Mails lassen sich auf dem Smartphone und im Dunkelmodus gut lesen.\n\nSo sieht eine Nachricht aus dem Kontaktformular mit Logo und Farbe einer Website aus:\n\n[[SHOT email-form | E-Mail zu einer Kontaktformular-Nachricht mit Logo und Farbe der Website, dem Nachrichtentext im eigenen Feld und den Schaltflächen Antworten und In der Verwaltung öffnen]]\n\nNachrichten aus dem Kontaktformular nennen im Betreff immer den Namen Ihrer Website. Wenn ein Postfach Anfragen von mehreren Websites erhält, erkennen Sie sofort, woher die Nachricht stammt. Der eigentliche Text steht in einem eigenen Feld, darunter übersichtlich die übrigen Angaben.\n\nDarunter sitzen zwei Schaltflächen: **Antworten** öffnet direkt eine Antwort an die Besucherin oder den Besucher, und **In der Verwaltung öffnen** führt Sie ohne Umweg zur gespeicherten Nachricht.\n\nWer Formular-E-Mails erhält und wie Sie die Nachrichten in der Verwaltung bearbeiten, steht im Kapitel [Formularnachrichten](/de/dokumentation/redaktion/formularnachrichten) im Handbuch für die Redaktion."
    }
  },
  "web-ze-sablony": {
    "cs": {
      "title": "Web ze šablony, v pilotu na pozvánky",
      "slug": "web-ze-sablony",
      "perex": "Vyberte si z 20 šablon podle oboru, pojmenujte web a za pár minut ho upravujete. Hostované tinyzoo startuje pilotem na pozvánky.",
      "body": "Ne každý potřebuje web stavěný od nuly na míru. Pro kavárny, salony, řemeslníky, ordinace, fotografy, kluby, svatby, reality nebo kamenné obchody jsme připravili 20 hotových šablon – a spouštíme hostované tinyzoo v pilotu na pozvánky.\n\nKaždá šablona je navržená pro konkrétní obor a přichází s realistickým ukázkovým obsahem, jako je ceník, otevírací doba, galerie nebo kontaktní formulář. Většina šablon nabízí dva nebo tři různé vzhledy. Vzhled i barvy si kdykoli přepnete v administraci a váš text i fotky zůstanou na svém místě.\n\nTakhle vypadá výběr šablony s filtrem podle oboru:\n\n[[SHOT templates-gallery | Galerie 20 šablon tinyzoo s filtrem podle oborů a náhledy jednotlivých šablon]]\n\nPři zakládání webu mu dáte jméno a vyberete adresu ve tvaru vase-jmeno.tinyzoo.site. Za pár minut web běží a můžete přepisovat ukázkové texty i fotky přímo na stránce.\n\nDo administrace se přihlašujete svým účtem tinyzoo bez dalšího hesla. Stejný účet vám otevře i další weby, o které se staráte – všechny přehledně pohromadě v sekci **Moje weby**.\n\nPokud chcete web ze šablony vyzkoušet mezi prvními, řekněte si o pozvánku na stránce [Šablony](/sablony#pozvanka)."
    },
    "en": {
      "title": "A website from a template, in an invite-only pilot",
      "slug": "website-from-a-template",
      "perex": "Choose from 20 templates by field, name your website and start editing a few minutes later. Hosted tinyzoo is launching as an invite-only pilot.",
      "body": "Not every small business needs a custom website built from scratch. For cafés, salons, trades, medical practices, photographers, clubs, weddings, property and local shops, we have prepared 20 ready-made templates – and hosted tinyzoo is now starting as an invite-only pilot.\n\nEach template is tailored to a specific line of work and arrives with realistic sample content, such as prices, opening hours, a gallery or a contact form. Most templates offer two or three looks. You can switch the look and colours any time in the admin area, and all your text and photos stay untouched.\n\nThis is what choosing a template with the field filter looks like:\n\n[[SHOT templates-gallery | The gallery of 20 tinyzoo templates with field filters and previews of each template]]\n\nWhen setting up your website, you give it a name and pick an address such as your-name.tinyzoo.site. A few minutes later the website is running, ready for you to replace the sample text and photos straight on the page.\n\nYou open its admin area with your tinyzoo account, with no second password to remember. The same account opens any other tinyzoo websites you look after, all listed neatly under **My websites**.\n\nTo try a website from a template among the first participants, ask for an invitation on the [Templates](/en/templates#invitation) page."
    },
    "de": {
      "title": "Website aus einer Vorlage, im Pilotprojekt auf Einladung",
      "slug": "website-aus-einer-vorlage",
      "perex": "Wählen Sie aus 20 Vorlagen nach Branche, benennen Sie Ihre Website und bearbeiten Sie sie wenige Minuten später. Das gehostete tinyzoo startet als Pilotprojekt auf Einladung.",
      "body": "Nicht jeder kleine Betrieb braucht eine von Grund auf maßgeschneiderte Website. Für Cafés, Salons, Handwerksbetriebe, Arztpraxen, Fotografie, Vereine, Hochzeiten, Immobilien oder Läden vor Ort haben wir 20 fertige Vorlagen vorbereitet – und das gehostete tinyzoo startet jetzt als Pilotprojekt auf Einladung.\n\nJede Vorlage ist auf eine konkrete Branche zugeschnitten und bringt realistische Beispielinhalte mit, etwa Preislisten, Öffnungszeiten, Galerien oder ein Kontaktformular. Die meisten Vorlagen bieten zwei oder drei Designs. Design und Farben wechseln Sie jederzeit in der Verwaltung, während Ihre Texte und Fotos erhalten bleiben.\n\nSo sieht die Auswahl einer Vorlage mit dem Branchenfilter aus:\n\n[[SHOT templates-gallery | Die Galerie der 20 tinyzoo-Vorlagen mit Branchenfiltern und Vorschaubildern]]\n\nBeim Einrichten geben Sie Ihrer Website einen Namen und wählen eine Adresse wie ihr-name.tinyzoo.site. Wenige Minuten später läuft die Website, und Sie ersetzen die Beispieltexte und Fotos direkt auf der Seite.\n\nDie Verwaltung öffnen Sie mit Ihrem tinyzoo-Konto ohne zweites Passwort. Mit demselben Konto verwalten Sie auch alle weiteren tinyzoo-Websites, die Sie betreuen, übersichtlich an einem Ort.\n\nWenn Sie eine Website aus einer Vorlage ausprobieren möchten, fordern Sie eine Einladung auf der Seite [Vorlagen](/de/vorlagen#einladung) an."
    }
  },
  "co-chystame-dal": {
    "cs": {
      "title": "Postřehy pro další úpravy",
      "slug": "co-chystame-dal",
      "perex": "Shromažďujeme zkušenosti z ukázky i z prvních pilotních webů pro další vylepšení.",
      "body": "Zapisujeme si, co lidem při každodenních úpravách webu pomáhá a kde ještě potřebují jasnější vysvětlení. Tento článek je zatím v přípravě."
    },
    "en": {
      "title": "Notes for the next improvements",
      "slug": "what-comes-next",
      "perex": "We are gathering what people learn from the demo and the first pilot websites for the next round of improvements.",
      "body": "We are noting down what helps people most in everyday editing and where clearer guidance makes a difference. This post is still a draft."
    },
    "de": {
      "title": "Eindrücke für die nächsten Verbesserungen",
      "slug": "wie-es-weitergeht",
      "perex": "Wir sammeln Erfahrungen aus der Demo und den ersten Pilot-Websites für die nächsten Verbesserungen.",
      "body": "Wir halten fest, was im Alltag beim Bearbeiten besonders hilft und wo eine klarere Erklärung weiterbringt. Dieser Beitrag ist noch ein Entwurf."
    }
  },
  "pilot-na-klientskem-webu": {
    "cs": {
      "title": "Spouštíme první pilot",
      "slug": "pilot-na-klientskem-webu",
      "perex": "Pilotní provoz hostovaného tinyzoo odstartoval na pozvánky. První majitelé webů si zkoušejí péči o svůj skutečný obsah.",
      "body": "Od příprav jsme přešli k provozu. Hostované tinyzoo běží v pilotu na pozvánky, kde si lidé vyberou šablonu, založí vlastní web a upravují ho při běžné práci.\n\nZajímá nás, jak se jim píšou texty, mění fotky nebo doplňují nové sekce bez cizí pomoci. Jejich skutečné zkušenosti nám ukazují, kde má administrace ještě ubrat kroky nebo mluvit jasněji.\n\nO pozvánku do pilotu si můžete napsat na stránce [Šablony](/sablony#pozvanka)."
    },
    "en": {
      "title": "Our first pilot is underway",
      "slug": "first-client-pilot",
      "perex": "The hosted tinyzoo pilot has started by invitation. The first website owners are trying tinyzoo while looking after their real content.",
      "body": "We have moved from preparation to live use. Hosted tinyzoo is now running in an invite-only pilot, where people pick a template, launch their own website and edit it as part of everyday work.\n\nWe want to see how smoothly they write text, swap photos and add new sections on their own. Their real-world feedback shows us where the admin area can be even clearer or simpler.\n\nYou can request an invitation to the pilot on the [Templates](/en/templates#invitation) page."
    },
    "de": {
      "title": "Unser erstes Pilotprojekt ist gestartet",
      "slug": "erster-pilot-auf-kundenwebsite",
      "perex": "Das gehostete tinyzoo läuft jetzt im Pilotbetrieb auf Einladung. Erste Website-Betreiber testen die Verwaltung mit ihren eigenen Inhalten.",
      "body": "Aus der Vorbereitung ist der laufende Betrieb geworden. Das gehostete tinyzoo läuft jetzt als Pilotprojekt auf Einladung, in dem erste Betreiber eine Vorlage wählen, ihre Website anlegen und sie im Alltag pflegen.\n\nUns interessiert, wie leicht ihnen Texte, Fotos und neue Abschnitte ohne fremde Hilfe von der Hand gehen. Ihre Rückmeldungen zeigen uns, wo die Verwaltung noch klarer und einfacher werden kann.\n\nEine Einladung zum Pilotprojekt können Sie auf der Seite [Vorlagen](/de/vorlagen#einladung) anfordern."
    }
  },
  "planovani": {
    "cs": {
      "title": "Vyberte den a čas zveřejnění",
      "slug": "planovani",
      "perex": "Novinku nebo oznámení připravíte v klidu předem. Na webu se objeví přesně ve chvíli, kterou zvolíte.",
      "body": "Při plánování zveřejnění jednoduše vyberete den a čas. Oznámení o sváteční otevírací době nebo pondělní nabídku tak napíšete už v pátek a na webu vyjdou samy, až přijde jejich čas.\n\nA když se budete potřebovat vrátit ke starší podobě textu, najdete ji kdykoli v historii verzí."
    },
    "en": {
      "title": "Choose when to publish",
      "slug": "scheduled-publishing",
      "perex": "Prepare a news post or notice ahead of time. It goes live on your website at the exact moment you pick.",
      "body": "When scheduling a post, simply pick a day and time. You can write a holiday notice or Monday’s announcement on Friday and let it appear on your website on its own when the time comes.\n\nIf you ever need an earlier version of your text, you will find it in version history."
    },
    "de": {
      "title": "Tag und Uhrzeit der Veröffentlichung wählen",
      "slug": "veroeffentlichung-planen",
      "perex": "Bereiten Sie eine Neuigkeit oder einen Hinweis in Ruhe vor. Auf der Website erscheint der Beitrag genau zum gewählten Zeitpunkt.",
      "body": "Beim Planen wählen Sie einfach Tag und Uhrzeit. So können Sie etwa geänderte Feiertags-Öffnungszeiten oder eine Ankündigung schon am Freitag fertigstellen und am Montagmorgen automatisch erscheinen lassen.\n\nUnd falls Sie zu einer früheren Textfassung zurückkehren möchten, finden Sie sie jederzeit im Versionsverlauf."
    }
  },
  "nahled-vedle-editoru": {
    "cs": {
      "title": "Při úpravách vidíte náhled stránky",
      "slug": "nahled-vedle-editoru",
      "perex": "Vedle formuláře máte živý náhled. Jedním kliknutím ho přepnete i na zobrazení pro telefon.",
      "body": "Když skládáte stránku, hned vedle vidíte, jak se změny projeví na webu. Náhled snadno přepnete na šířku telefonu, abyste měli jistotu, že se nadpisy a ceny dobře čtou i na malé obrazovce.\n\nStejně si předem prohlédnete i rozepsaný koncept, který na webu ještě nevisí."
    },
    "en": {
      "title": "See a page preview as you edit",
      "slug": "preview-beside-editor",
      "perex": "A live preview sits beside your editing form. Switch it to a phone view with a single click.",
      "body": "As you put a page together, you see how it looks right beside the form. Switch the preview to phone width to check that headings and prices read cleanly on a small screen too.\n\nYou can also preview an unfinished draft before it goes live on your website."
    },
    "de": {
      "title": "Die Seitenvorschau beim Bearbeiten im Blick",
      "slug": "vorschau-neben-dem-editor",
      "perex": "Neben dem Formular sehen Sie eine Live-Vorschau. Mit einem Klick wechseln Sie auch in die Smartphone-Ansicht.",
      "body": "Während Sie eine Seite zusammenstellen, sehen Sie direkt daneben, wie sie aussehen wird. Schalten Sie die Vorschau auf Smartphonebreite um, damit Überschriften und Preise auch auf kleinen Bildschirmen gut lesbar bleiben.\n\nAuch angefangene Entwürfe, die noch nicht online sind, können Sie vorab in Ruhe prüfen."
    }
  },
  "spolecne-psani": {
    "cs": {
      "title": "V jednom článku můžete psát společně",
      "slug": "spolecne-psani",
      "perex": "Pište s kolegou ve stejnou chvíli. Oba uvidíte, kde druhý právě píše, a nic si nepřepíšete.",
      "body": "Jeden článek může upravovat několik lidí najednou. Přímo v textu vidíte, kde ostatní píšou, a vaše úpravy se navzájem nepřepíšou.\n\n[[SHOT desk | Pracovní stůl s notebookem při společném psaní článku]]\n\nSnadno tak společně dopíšete text nebo ho s kolegou projdete a doladíte před zveřejněním."
    },
    "en": {
      "title": "Write in the same article together",
      "slug": "writing-together",
      "perex": "Write at the same time as a colleague. You both see where the other person is typing, without overwriting each other.",
      "body": "Several people can edit the same article at once. You see where others are typing in real time, and your edits never overwrite each other.\n\n[[SHOT desk | A desk with a laptop while writing an article together]]\n\nIt makes it easy to draft a text together or review and polish it with a colleague before publishing."
    },
    "de": {
      "title": "Gemeinsam im selben Beitrag schreiben",
      "slug": "gemeinsam-schreiben",
      "perex": "Schreiben Sie gleichzeitig mit einer Kollegin oder einem Kollegen. Beide sehen, wo die andere Person gerade tippt, ohne sich gegenseitig zu überschreiben.",
      "body": "Mehrere Personen können denselben Beitrag gleichzeitig bearbeiten. Sie sehen direkt im Text, wo die anderen schreiben, und Ihre Änderungen überschreiben sich nicht gegenseitig.\n\n[[SHOT desk | Schreibtisch mit einem Laptop beim gemeinsamen Schreiben eines Beitrags]]\n\nSo ergänzen Sie Texte bequem zusammen oder gehen sie vor der Veröffentlichung gemeinsam durch."
    }
  },
  "opravy-z-testu": {
    "cs": {
      "title": "Opravili jsme chyby ze zkoušky administrace",
      "slug": "opravy-z-testu",
      "perex": "Před spuštěním pilotu jsme podrobně prošli všechny běžné úkoly při správě webu. Všechny nalezené chyby jsou opravené.",
      "body": "Při důkladném zkoušení administrace jsme našli dvě závažné a přibližně dvacet menších chyb. Všechny jsme opravili. Spolehlivost navíc hlídá přes 350 automatických testů.\n\nTahle prověrka byla posledním krokem před otevřením pilotu, ve kterém administraci používají první skuteční majitelé webů při každodenní práci."
    },
    "en": {
      "title": "We fixed the issues found while testing the admin area",
      "slug": "fixes-from-testing",
      "perex": "Before launching the pilot, we walked through every everyday editing task in detail. Every issue we found has been fixed.",
      "body": "A thorough walkthrough of the admin area uncovered two serious issues and around twenty smaller ones. We fixed them all. Over 350 automated tests also keep an eye on everyday reliability.\n\nThis check was our final step before opening the pilot, where website owners now use the admin area in their daily work."
    },
    "de": {
      "title": "Fehler aus dem Verwaltungstest behoben",
      "slug": "fehlerbehebungen-aus-tests",
      "perex": "Vor dem Start des Pilotprojekts haben wir alle üblichen Aufgaben in der Verwaltung gründlich durchgespielt. Alle gefundenen Fehler sind behoben.",
      "body": "Bei einem ausführlichen Durchgang durch die Verwaltung fielen zwei schwerwiegende und rund zwanzig kleinere Fehler auf. Wir haben alle behoben. Über 350 automatisierte Tests sichern zudem die Zuverlässigkeit im Alltag ab.\n\nDiese Prüfung war der letzte Schritt vor dem Start des Pilotprojekts, in dem erste Website-Betreiber die Verwaltung jetzt im Alltag nutzen."
    }
  },
  "odkazy-vyberem-stranky": {
    "cs": {
      "title": "Odkaz vložíte podle názvu stránky",
      "slug": "odkazy-vyberem-stranky",
      "perex": "Při psaní najdete cílovou stránku jednoduše podle názvu. Adresu už nemusíte hledat ani kopírovat.",
      "body": "Označte slova, ze kterých chcete udělat odkaz, napište začátek názvu stránky a vyberte ji ze seznamu. Nemusíte otevírat další kartu prohlížeče a můžete v klidu zůstat u rozepsaného textu."
    },
    "en": {
      "title": "Add a link by the page title",
      "slug": "links-by-page-title",
      "perex": "While writing, find the page you want to link to simply by its title. No need to hunt for or copy its address.",
      "body": "Select the words you want to turn into a link, start typing the page’s title and pick it from the list. There is no need to open another tab – you can stay right with the text you are writing."
    },
    "de": {
      "title": "Links über den Seitentitel einfügen",
      "slug": "links-nach-seitentitel",
      "perex": "Finden Sie beim Schreiben die Zielseite einfach über ihren Titel. Sie müssen keine Adresse mehr heraussuchen oder kopieren.",
      "body": "Markieren Sie die Wörter, die zu einem Link werden sollen, tippen Sie den Anfang des Seitentitels ein und wählen Sie die Seite aus der Liste. So öffnen Sie keinen zusätzlichen Tab und bleiben ganz bei Ihrem Text."
    }
  },
  "formulare": {
    "cs": {
      "title": "Zprávy z formulářů v administraci",
      "slug": "formulare",
      "perex": "Všechny poptávky a zprávy z webu máte na jednom místě. Na každou novou vás upozorní e-mail.",
      "body": "Každá zpráva z formuláře na webu se uloží přímo do administrace a zároveň na ni upozorní e-mail. Nic nezapadne, ani kdyby pošta skončila ve spamu. Pro další práci si zprávy kdykoli stáhnete jako tabulku pro Excel.\n\nSoučástí formulářů je také vestavěná ochrana proti spamu."
    },
    "en": {
      "title": "Form messages in the admin area",
      "slug": "forms",
      "perex": "All enquiries and messages from your website stay together in one place. An email lets you know whenever a new one arrives.",
      "body": "Every message sent through a website form is saved straight in the admin area, and an email alerts you as soon as it arrives. Nothing slips through, even if an email lands in spam. Whenever you need to work with the list further, download it as a spreadsheet for Excel.\n\nBuilt-in spam protection comes included with every form."
    },
    "de": {
      "title": "Formularnachrichten in der Verwaltung",
      "slug": "formulare",
      "perex": "Alle Anfragen und Nachrichten von Ihrer Website liegen an einem Ort. Eine E-Mail informiert Sie über jeden neuen Eingang.",
      "body": "Jede Nachricht aus einem Formular auf Ihrer Website wird direkt in der Verwaltung gespeichert, und eine E-Mail meldet sie sofort. So geht nichts verloren, selbst wenn eine Nachricht im Spam landet. Für die weitere Arbeit laden Sie alle Einträge als Tabelle für Excel herunter.\n\nEin integrierter Spamschutz gehört bei jedem Formular dazu."
    }
  },
  "vyhledavani": {
    "cs": {
      "title": "Vyhledávání na webu i v administraci",
      "slug": "vyhledavani",
      "perex": "Návštěvníci najdou obsah vašeho webu podle kteréhokoli slova. V administraci najdete jakýkoli záznam přes ⌘K.",
      "body": "Vyhledávání prochází nadpisy, texty i obsah bloků. Nezáleží na diakritice ani na velikosti písmen a poradí si i s překlepem, takže „zimni pripava“ najde „Zimní příprava“.\n\nV administraci otevřete hledání tlačítkem v postranním panelu nebo zkratkou ⌘K (Ctrl+K). Najde i rozpracované koncepty a texty v ostatních jazycích."
    },
    "en": {
      "title": "Search on your website and in the admin area",
      "slug": "search",
      "perex": "Visitors find your content by any word in it. In the admin area, press ⌘K to jump straight to any entry.",
      "body": "Search looks through headings, body text and blocks. Accents and capital letters do not matter, and it forgives typos too: “preveiw” still finds “preview”.\n\nIn the admin area, open search with the button in the sidebar or press ⌘K (Ctrl+K). It finds drafts and text in other languages as well."
    },
    "de": {
      "title": "Suche auf der Website und in der Verwaltung",
      "slug": "suche",
      "perex": "Besucher finden Ihre Inhalte über jedes Wort darin. In der Verwaltung finden Sie jeden Eintrag sofort mit ⌘K.",
      "body": "Die Suche durchsucht Überschriften, Texte und den Inhalt von Blöcken. Akzente sowie Groß- und Kleinschreibung spielen keine Rolle, und Tippfehler verzeiht sie ebenfalls: „Vorshau“ findet „Vorschau“.\n\nIn der Verwaltung öffnen Sie die Suche über die Schaltfläche in der Seitenleiste oder mit ⌘K (Strg+K). Sie findet auch Entwürfe und Texte in anderen Sprachen."
    }
  },
  "seznamy-v-blocich": {
    "cs": {
      "title": "Karty a otázky na jedné stránce",
      "slug": "seznamy-v-blocich",
      "perex": "Do stránky snadno poskládáte karty služeb nebo časté otázky a odpovědi. Jejich pořadí změníte přetažením.",
      "body": "Stránku teď snadno sestavíte z hotových částí, jako jsou přehledné karty nebo časté otázky a odpovědi. Stačí doplnit vlastní texty a pořadí položek upravit přetažením myší.\n\nStejným způsobem jsme poskládali i tento web."
    },
    "en": {
      "title": "Cards and questions on one page",
      "slug": "lists-in-blocks",
      "perex": "Build a page with service cards or questions and answers in minutes. Drag items into the order you want.",
      "body": "You can now assemble a page from ready-made sections such as cards or questions and answers. Fill in your own text and drag the items into the order that reads best.\n\nWe put this website together in the very same way."
    },
    "de": {
      "title": "Karten und Fragen auf einer Seite",
      "slug": "listen-in-bloecken",
      "perex": "Stellen Sie eine Seite mühelos aus Karten oder Fragen und Antworten zusammen. Die Reihenfolge ändern Sie einfach durch Ziehen.",
      "body": "Sie können eine Seite aus fertigen Abschnitten aufbauen, etwa aus übersichtlichen Karten oder Fragen und Antworten. Ergänzen Sie Ihre eigenen Texte und bringen Sie die Einträge durch Ziehen in die passende Reihenfolge.\n\nAuch diese Website haben wir genau auf diese Weise zusammengestellt."
    }
  },
  "role-na-miru": {
    "cs": {
      "title": "Role na míru a pole, která smí měnit jen někdo",
      "slug": "role-na-miru",
      "perex": "Vedle administrátora, editora a autora může mít web vlastní role, třeba překladatele. U jednotlivých polí určíte, kdo je smí měnit.",
      "caption": "Přehled oprávnění rolí a pozvánka kolegy s jejich popisem",
      "body": "Vývojář webu nastaví role přesně podle toho, kdo ve firmě co dělá. Překladatel třeba upravuje jen články a nic nezveřejňuje. Správce autorů se stará o jejich profily a do knihovny médií nevidí.\n\nPole, které smí měnit jen někdo, má šedé pozadí a zámek. Hned pod ním je napsáno, kdo ho může změnit, takže víte, za kým jít.\n\nPřehled rolí najdete v části **Tým**:\n\n[[SHOT roles-overview | Okno Co která role může? v části Tým: tabulka rolí s tím, co každá upravuje, co jen čte, zda zveřejňuje a ke kterým souborům má přístup]]\n\nA takhle vypadá pozvánka, u které má každá role jasný popis jednou větou:\n\n[[SHOT invite-roles | Pozvánka kolegy: seznam rolí, u každé jedna věta o tom, co smí]]\n\nV části **Tým** máte vždy po ruce přehled **Co která role může?**. Při pozvání kolegy i při změně role je u každé z nich napsáno jednou větou, co přesně dovoluje.\n\nCo která role smí a jak postupovat u pole se zámkem, popisuje kapitola [Role a oprávnění](/dokumentace/pro-editory/role-a-opravneni) v příručce pro editory."
    },
    "en": {
      "title": "Custom roles, and fields only some people can change",
      "slug": "custom-roles",
      "perex": "Besides administrator, editor and author, your website can have roles of its own, such as a translator. For each field you decide who may change it.",
      "caption": "What each role can do, and the invitation with role descriptions",
      "body": "Your developer can set up roles to match who does what in your team. A translator might edit only articles and publish nothing. Someone who looks after author profiles manages those alone and has no access to the media library.\n\nA field that only some people can change has a grey background and a lock. Right below it, the admin area names who can edit it, so you know whom to ask.\n\nYou will find the overview in **Team**:\n\n[[SHOT roles-overview | What can each role do? in Team: a table of roles showing what each one edits, what it can only read, whether it publishes and which files it can reach]]\n\nAnd this is the invitation, with one clear sentence about each role:\n\n[[SHOT invite-roles | Inviting someone: the list of roles, each with one sentence about what it can do]]\n\nIn **Team** you always have **What can each role do?** at hand. When you invite someone or change their role, each choice comes with one sentence explaining what it allows.\n\nWhat each role can do, and what to do about a locked field, is covered in the [Roles and permissions](/en/docs/editors/roles-and-permissions) chapter of the editors’ guide."
    },
    "de": {
      "title": "Eigene Rollen und Felder, die nur bestimmte Personen ändern dürfen",
      "slug": "eigene-rollen",
      "perex": "Neben Administrator, Redakteur und Autor kann Ihre Website eigene Rollen haben, etwa für Übersetzungen. Für jedes Feld legen Sie fest, wer es ändern darf.",
      "caption": "Übersicht der Rollenrechte und die Einladung mit Rollenbeschreibungen",
      "body": "Ihr Entwickler richtet die Rollen genau danach ein, wer in Ihrem Team welche Aufgaben übernimmt. Wer übersetzt, bearbeitet zum Beispiel nur Artikel und veröffentlicht nichts. Wer sich um Autorenprofile kümmert, pflegt nur diese und hat keinen Zugriff auf die Medienbibliothek.\n\nEin Feld, das nur bestimmte Personen ändern dürfen, hat einen grauen Hintergrund und ein Schloss. Direkt darunter steht, wer es ändern darf – so wissen Sie sofort, an wen Sie sich wenden.\n\nDie Übersicht finden Sie unter **Team**:\n\n[[SHOT roles-overview | Was darf welche Rolle? unter Team: eine Tabelle der Rollen mit dem, was jede bearbeitet, nur liest, ob sie veröffentlicht und auf welche Dateien sie zugreifen kann]]\n\nUnd so sieht die Einladung aus, mit einem klaren Satz zu jeder Rolle:\n\n[[SHOT invite-roles | Eine Person einladen: die Liste der Rollen, bei jeder ein Satz dazu, was sie darf]]\n\nUnter **Team** finden Sie jederzeit die Übersicht **Was darf welche Rolle?**. Beim Einladen und beim Ändern einer Rolle erklärt ein kurzer Satz genau, was jede Rolle darf.\n\nWas jede Rolle darf und wie Sie bei einem gesperrten Feld vorgehen, steht im Kapitel [Rollen und Berechtigungen](/de/dokumentation/redaktion/rollen-und-berechtigungen) des Handbuchs für die Redaktion."
    }
  },
  "jazyky-zvlast": {
    "cs": {
      "title": "Každý jazyk se zveřejňuje zvlášť, s originálem po ruce",
      "slug": "jazyky-zvlast",
      "perex": "Anglickou verzi článku v klidu dopíšete a zveřejníte, až bude hotová. Při překládání máte český text pořád na očích.",
      "caption": "Překlad článku s českým originálem hned vedle",
      "body": "Každý jazyk má vlastní stav: koncept, naplánováno, nebo na webu. Překlad jde na web vždy až společně s výchozí českou verzí, takže se k návštěvníkům nikdy nedostane nehotový originál. Vývojář tohle nastavení zapne tam, kde dává smysl, třeba u článků.\n\nV ještě nepřeloženém poli vidíte šedě český text – přesně ten by návštěvník uviděl, dokud pole nepřeložíte. Delší text si otevřete vedle originálu a překládáte v klidu odstavec po odstavci.\n\nTakhle vypadá nepřeložené pole s českým textem:\n\n[[SHOT translate-empty | Anglická verze článku s ještě nepřeloženými poli, ve kterých je šedě český text]]\n\nA takhle se překládá hned vedle originálu:\n\n[[SHOT translating | Překlad článku do angličtiny: vlevo český originál, vpravo anglický text, který se právě píše]]\n\nV seznamu článků poznáte stav každého jazyka podle malé značky. Na telefonu přepnete jazyk klepnutím na jeho název nahoře.\n\nJak překládat a zveřejnit jednotlivé jazyky, popisuje kapitola [Překlady](/dokumentace/pro-editory/preklady) v příručce pro editory."
    },
    "en": {
      "title": "Each language is published on its own, with the original at hand",
      "slug": "languages-on-their-own",
      "perex": "Finish the English version of an article at your own pace and publish it when it is ready. While you translate, the original text stays right beside you.",
      "caption": "Translating an article with the original beside it",
      "body": "Each language has its own state: draft, scheduled or on the website. A translation goes live only together with the main language, so nothing from an unfinished original ever reaches your visitors. Your developer switches this on where it helps most, for articles for example.\n\nAny field you have not translated yet shows the original text in grey – exactly what visitors would see until you translate it. Longer texts can sit side by side with the original, so you translate calmly paragraph by paragraph.\n\nThis is what translating with the original beside it looks like:\n\n[[SHOT translating | Translating an article: the original text on the left, the translation being typed on the right]]\n\nIn the list of articles, a small mark shows the state of each language at a glance. On a phone, tap the language name at the top to switch.\n\nHow to translate and publish each language is covered in the [Translations](/en/docs/editors/translations) chapter of the editors’ guide."
    },
    "de": {
      "title": "Jede Sprache wird einzeln veröffentlicht, mit dem Original zur Hand",
      "slug": "sprachen-einzeln",
      "perex": "Schreiben Sie die englische Fassung eines Artikels in Ruhe fertig und veröffentlichen Sie sie, wenn sie bereit ist. Beim Übersetzen bleibt der Originaltext immer im Blick.",
      "caption": "Einen Artikel übersetzen, das Original direkt daneben",
      "body": "Jede Sprache hat ihren eigenen Status: Entwurf, geplant oder auf der Website. Eine Übersetzung geht immer nur zusammen mit der Hauptsprache online, sodass kein unfertiges Original Ihre Besucher erreicht. Ihr Entwickler schaltet das dort ein, wo es sinnvoll ist – zum Beispiel bei Artikeln.\n\nEin noch nicht übersetztes Feld zeigt den Originaltext in Grau – genau das sähen Besucher, bis Sie es übersetzen. Längere Texte öffnen Sie direkt neben dem Original und übersetzen in Ruhe Absatz für Absatz.\n\nSo sieht das Übersetzen mit dem Original daneben aus:\n\n[[SHOT translating | Einen Artikel übersetzen: links der Originaltext, rechts die Übersetzung, die gerade geschrieben wird]]\n\nIn der Artikelliste zeigt ein kleines Zeichen auf einen Blick den Status jeder Sprache. Auf dem Smartphone tippen Sie oben auf den Namen der Sprache, um sie zu wechseln.\n\nWie Sie übersetzen und einzelne Sprachen veröffentlichen, steht im Kapitel [Übersetzungen](/de/dokumentation/redaktion/uebersetzungen) des Handbuchs für die Redaktion."
    }
  },
  "pnpm-create-tinyzoo": {
    "cs": {
      "title": "Nový web jedním příkazem: pnpm create tinyzoo",
      "slug": "pnpm-create-tinyzoo",
      "perex": "Příkaz se zeptá na jazyky, části webu a ukázkový obsah. Za pár minut máte připravený web se správou obsahu, který rovnou spustíte.",
      "body": "Při zakládání vyberete jazyky webu (první je výchozí), části, které web potřebuje (aktuality, kontaktní formulář, přesměrování, vyhledávání), a jestli chcete ukázkový obsah. Co nepotřebujete, v projektu vůbec nebude.\n\nTakhle vypadá spuštění příkazu:\n\n[[SHOT create-terminal | Terminál s příkazem pnpm create tinyzoo: otázky na složku, jazyky, části webu, ukázkový obsah a instalaci, pak vytvořený projekt a příkazy pro spuštění]]\n\nKaždá otázka má i přepínač, takže příkaz spustíte i bez ptaní: pnpm create tinyzoo muj-web --languages cs,en --presets news,search --no-demo --yes.\n\nSoučástí nového projektu je také soubor AGENTS.md – krátký návod pro asistenta, se kterým vývojář programuje: kde najde model obsahu, jak ho upravit a na co nesahat.\n\nKrok za krokem to popisuje [návod Getting started](/dokumentace/pro-vyvojare/getting-started) v dokumentaci (v angličtině)."
    },
    "en": {
      "title": "A new website with one command: pnpm create tinyzoo",
      "slug": "pnpm-create-tinyzoo",
      "perex": "The command asks about languages, parts of the website and demo content. A few minutes later you have a website with its admin area, ready to run.",
      "body": "Choose the website’s languages (the first one is the default), the parts it needs (news, a contact form, redirects, search) and whether you want demo content. Whatever you leave out is not in the project at all.\n\nThis is what the command looks like when it runs:\n\n[[SHOT create-terminal | A terminal running pnpm create tinyzoo: questions about the folder, the languages, the parts of the website, demo content and installing dependencies, then the created project and the commands to start it]]\n\nEvery question has a flag too, so the command also runs without prompts: pnpm create tinyzoo my-site --languages en,de --presets news,search --no-demo --yes.\n\nEach new project also includes an AGENTS.md file – a short guide for the assistant a developer codes with: where the content model lives, how to change it and what to leave alone.\n\nThe [Getting started](/en/docs/developers/getting-started) guide in the documentation walks you through it step by step."
    },
    "de": {
      "title": "Eine neue Website mit einem Befehl: pnpm create tinyzoo",
      "slug": "pnpm-create-tinyzoo",
      "perex": "Der Befehl fragt nach Sprachen, Teilen der Website und Beispielinhalten. Nach wenigen Minuten steht eine Website mit Verwaltung bereit, die Sie direkt starten können.",
      "body": "Sie wählen die Sprachen der Website (die erste ist die Standardsprache), die gewünschten Bestandteile (Neuigkeiten, Kontaktformular, Weiterleitungen, Suche) und ob Sie Beispielinhalte möchten. Was Sie weglassen, landet gar nicht erst im Projekt.\n\nSo sieht der Befehl aus, wenn er läuft:\n\n[[SHOT create-terminal | Ein Terminal mit pnpm create tinyzoo: Fragen nach Ordner, Sprachen, Bestandteilen der Website, Beispielinhalten und Installation, danach das erstellte Projekt und die Startbefehle]]\n\nJede Frage hat auch eine Option, sodass der Befehl ohne Rückfragen läuft: pnpm create tinyzoo meine-website --languages de,en --presets news,search --no-demo --yes.\n\nJedes neue Projekt enthält außerdem die Datei AGENTS.md – eine kurze Anleitung für den Assistenten, mit dem Entwickler arbeiten: wo das Inhaltsmodell liegt, wie es geändert wird und was unberührt bleiben sollte.\n\nSchritt für Schritt führt die Anleitung [Getting started](/de/dokumentation/entwicklung/getting-started) in der Dokumentation hindurch (auf Englisch)."
    }
  }
}
