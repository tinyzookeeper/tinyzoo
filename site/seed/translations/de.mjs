export default (h) => {
  const { id, item, p, doc, link, picture, video, img, shots, a } = h
  const configCode = h.code.configCode
    .replace('// Pole pro editora, typovaný obsah pro web.', '// Felder für die Redaktion, typisierte Inhalte für die Website.')
    .replace("label: { cs: 'Aktuality', en: 'News' }", "label: { cs: 'Aktuality', en: 'News', de: 'Neuigkeiten' }")
    .replace('/aktuality/:slug', '/neuigkeiten/:slug')
  const pageCode = h.code.pageCode
    .replace('// news má typ News, odvozený z cms.config.ts', '// news hat den Typ News, abgeleitet aus cms.config.ts')

  return {
    pages: {
      home: {
        title: 'Startseite', slug: 'home',
        sections: [
          {
            id: id(), type: 'hero', eyebrow: null,
            heading: 'Damit Sie Ihre Website gerne pflegen.',
            text: 'Wählen Sie eine Vorlage, und in wenigen Minuten haben Sie Ihre eigene Website mit Verwaltung. Texte und Fotos ändern Sie direkt auf der Seite – so, wie Besucher sie sehen.\nSie brauchen eine Website nach Maß? Wir bauen sie mit Ihnen, und tinyzoo gehört dazu.',
            primaryLabel: 'Vorlage wählen', primaryUrl: '/de/vorlagen',
            secondaryLabel: 'Verwaltung ausprobieren', secondaryUrl: '/de/demo',
            video: video.link, image: null,
          },
          {
            id: id(), type: 'features', eyebrow: null,
            heading: 'Alles Wichtige ist griffbereit.',
            text: 'Bearbeiten Sie eine Seite, schreiben Sie eine Neuigkeit oder sehen Sie, wer Ihre Website liest. Die Verwaltung gibt es auf Deutsch, Englisch und Tschechisch, und sie lässt sich auch auf dem Smartphone gut bedienen.',
            items: [
              item({ title: 'Direkt auf der Seite bearbeiten', text: 'Klicken Sie auf eine Überschrift, Preisliste oder Öffnungszeiten und schreiben Sie direkt auf der Seite. Abschnitte verschieben, kopieren oder löschen Sie an Ort und Stelle, und ein Schritt zurück ist immer bereit.', animal: 'elephant' }),
              item({ title: 'Eigene Inhaltstypen', text: 'Kurse, Filialen oder Referenzen legen Sie selbst in der Verwaltung an. Sie wählen die benötigten Felder und zeigen die Einträge sofort auf einer Seite.', animal: 'turtle' }),
              item({ title: 'Wer Ihre Website liest', text: 'Die Besucherzahlen sehen Sie direkt in der Verwaltung, ohne Cookies und ohne weiteres Werkzeug. Eine kurze Übersicht zeigt Menschen ebenso wie Seiten, die KI-Assistenten geöffnet haben.', animal: 'owl' }),
              item({ title: 'Texte, Bilder und Links', text: 'Schreiben Sie mit Überschriften und Listen. Ergänzen Sie eine Bildbeschreibung und legen Sie fest, was beim Zuschneiden sichtbar bleiben soll. Links finden Sie über den Seitentitel.', animal: 'bunny' }),
              item({ title: 'Eine Seite nach Ihren Bedürfnissen', text: 'Wählen Sie fertige Seitenabschnitte – etwa Karten, Fragen und Antworten oder ein Video. Die Vorschau sehen Sie daneben, auch für das Smartphone.', animal: 'bird' }),
              item({ title: 'Gemeinsam an einem Beitrag arbeiten', text: 'Schreiben Sie mit einer Kollegin oder einem Kollegen im selben Beitrag. Sie sehen, wo die andere Person gerade schreibt. Ihre Änderungen überschreiben sich nicht gegenseitig.', animal: 'octopus' }),
              item({ title: 'Veröffentlichen, wenn Sie so weit sind', text: 'Veröffentlichen Sie einen Beitrag sofort oder wählen Sie Tag und Uhrzeit. Über den Versionsverlauf können Sie zu einer früheren Fassung zurückkehren.', animal: 'frog' }),
              item({ title: 'Nachrichten von der Website an einem Ort', text: 'Formulare enthalten einen Spamschutz und speichern alle Nachrichten in der Verwaltung. Benachrichtigungen kommen per E-Mail mit Ihrem Logo und Ihren Farben – eine Schaltfläche antwortet direkt.', animal: 'fox' }),
              item({ title: 'Ihr KI-Assistent hilft mit', text: 'Verbinden Sie Claude, ChatGPT oder einen anderen Assistenten mit Ihrer Website – etwa für den Entwurf einer Neuigkeit oder zum Prüfen von Texten. Er meldet sich mit Ihrem Konto an und darf nur, was Sie erlauben.', animal: 'whale' }),
            ],
          },
          {
            id: id(), type: 'templates', eyebrow: 'Vorlagen',
            heading: 'Eine Website aus einer Vorlage, mit Verwaltung vom ersten Tag an.',
            text: 'Für Café, Friseursalon, Handwerk, Arztpraxis, Fotografie oder Sportverein. Jede Vorlage bringt Beispielinhalte mit, die Sie durch Ihre ersetzen, und die meisten bieten zwei oder drei Designs.',
            buttonLabel: 'Einladung anfordern', buttonUrl: '/de/vorlagen#einladung',
          },
          {
            id: id(), type: 'showcase', eyebrow: null,
            heading: 'Vier kleine Aufgaben aus dem Alltag.',
            text: 'Kurze Videos zeigen die Arbeit direkt in der Verwaltung. Danach können Sie dieselben Aufgaben selbst ausprobieren.',
            items: [
              item({ title: 'Einen Link über den Seitentitel einfügen', text: 'Markieren Sie Wörter im Text und suchen Sie die Zielseite. Die Adresse müssen Sie nicht kopieren.', video: video.link }),
              item({ title: 'Eine Nachricht von der Website lesen', text: 'Jemand füllt ein Formular aus und die Nachricht erscheint in der Verwaltung. Eine E-Mail informiert Sie über den Eingang.', video: video.form }),
              item({ title: 'Einen Beitrag bearbeiten oder mit einer Kopie beginnen', text: 'Sehen Sie sich die Beitragsliste an, öffnen Sie einen Beitrag und bearbeiten Sie ihn. Einen neuen Beitrag können Sie auch als Kopie eines vorhandenen anlegen.', video: video.duplicate }),
              item({ title: 'Eine zweite Menüebene hinzufügen', text: 'Ordnen Sie eine Seite unter einem anderen Menüpunkt ein. Auf der Website finden Besucher sie dann im aufklappbaren Menü.', video: video.menu }),
            ],
          },
          {
            id: id(), type: 'steps', eyebrow: null,
            heading: 'Nach Maß: von der gemeinsamen Planung zu Ihrem Beitrag.',
            items: [
              item({ title: 'Wir planen und bauen Ihre Website gemeinsam', text: 'Wir besprechen, was Ihre Website können soll und welche Inhalte Sie ändern werden. Darauf stimmen wir die Website ab.' }),
              item({ title: 'Sie bekommen Ihre eigene Verwaltung', text: 'In tinyzoo finden Sie Seiten, Beiträge und die Bildbibliothek. Hier kümmern Sie sich um die Inhalte Ihrer Website.' }),
              item({ title: 'Schreiben und die Vorschau im Blick behalten', text: 'Ergänzen Sie Texte und Bilder oder stellen Sie eine Seite aus fertigen Abschnitten zusammen. In der Vorschau sehen Sie sich die Seite vor dem Veröffentlichen an.' }),
              item({ title: 'Zum passenden Zeitpunkt veröffentlichen', text: 'Ergänzen Sie fehlende Angaben und veröffentlichen Sie den fertigen Inhalt. Oder wählen Sie Tag und Uhrzeit, zu denen er auf der Website erscheinen soll.' }),
            ],
          },
          {
            id: id(), type: 'cta', heading: 'Bearbeiten Sie einen eigenen Beitrag.',
            text: 'In der Demo-Verwaltung können Sie unbesorgt ausprobieren – wir setzen sie jede Nacht zurück. Möchten Sie gleich eine eigene Website aus einer Vorlage? Fordern Sie eine Einladung an.',
            primaryLabel: 'Demo öffnen', primaryUrl: '/de/demo', secondaryLabel: 'Einladung anfordern', secondaryUrl: '/de/vorlagen#einladung', animal: 'fox',
          },
          {
            id: id(), type: 'faq', heading: 'Bevor Sie mit dem Bearbeiten beginnen',
            text: 'Ein paar Antworten auf Fragen, die Sie vielleicht haben.',
            items: [
              item({ question: 'Brauche ich zuerst eine Schulung?', answer: 'Sie können die Demo öffnen und gleich Ihren ersten Beitrag ausprobieren. Auf der Demoseite finden Sie ein paar konkrete Aufgaben. Falls Sie nicht weiterkommen, schreiben Sie uns.' }),
              item({ question: 'Kann ich beim Ausprobieren etwas kaputtmachen?', answer: 'Die Demo ist zum Ausprobieren da. Wir setzen sie jede Nacht auf den Ausgangszustand zurück. Sie können also nichts dauerhaft kaputtmachen. Auch Ihre Änderungen bleiben dort nicht erhalten. Auf Ihrer eigenen Website können Sie unfertige Inhalte vor dem Veröffentlichen in der Vorschau ansehen.' }),
              item({ question: 'Was passiert, wenn wir zu zweit denselben Beitrag bearbeiten?', answer: 'Sie können gleichzeitig darin schreiben. Beide sehen, wo die andere Person gerade schreibt. Die Änderungen überschreiben sich nicht gegenseitig.' }),
              item({ question: 'Kann ich zu einer früheren Version zurückkehren?', answer: 'Ja. Über den Versionsverlauf kehren Sie jederzeit zu einer früheren Fassung zurück. Beim Bearbeiten direkt auf der Seite stehen zudem Rückgängig und Wiederholen bereit.' }),
              item({ question: 'Wie finde ich schnell einen älteren Artikel?', answer: 'Drücken Sie ⌘K (unter Windows Strg+K) oder klicken Sie auf Suchen und geben Sie ein beliebiges Wort aus dem Artikel ein. Die Suche findet auch Entwürfe und kommt mit Tippfehlern zurecht.' }),
              item({ question: 'Funktioniert die Verwaltung auf dem Smartphone?', answer: 'Ja. Texte und Seiten bearbeiten Sie auch auf dem Smartphone. Ein Tipp neben Speichern öffnet die Vorschau, in der Sie Änderungen vornehmen und direkt speichern.' }),
              item({ question: 'Ist tinyzoo fertig? Kann ich es schon ausprobieren?', answer: 'Ja. Die Demo steht allen offen und wird jede Nacht zurückgesetzt. tinyzoo betreibt bereits die Websites unserer Kunden und hat über 4.000 automatisierte Tests. Eine Website aus einer Vorlage probieren Sie in unserem Pilotprojekt aus, zu dem wir nach und nach einladen.' }),
              item({ question: 'Was ist, wenn ich mehr brauche?', answer: 'Vieles ergänzen Sie selbst: Eigene Inhaltstypen wie Kurse, Preislisten oder Referenzen legen Sie direkt in der Verwaltung an und zeigen sie auf einer Seite. Was eine Vorlage nicht kann, besprechen wir mit Ihnen und bauen es nach Maß.' }),
              item({ question: 'Wie komme ich zu einer Website aus einer Vorlage?', answer: 'Füllen Sie das kurze Formular auf der Seite Vorlagen aus. Einladungen verschicken wir nach und nach per E-Mail. Mit einer Einladung wählen Sie eine Vorlage, benennen Ihre Website und bekommen eine Adresse wie ihr-name.tinyzoo.site.' }),
              item({ question: 'Brauche ich für Besucherzahlen ein Cookie-Banner?', answer: 'Nein. Standardmäßig zählen wir Besuche ohne Cookies, sodass Sie allein dafür kein Banner brauchen. Wenn Ihre Website ein Cookie-Banner nutzt, richten sich die Statistiken nach der Wahl der Besucher.' }),
            ],
          },
        ],
        metaDescription: 'tinyzoo ist die Verwaltung für Ihre Website. Texte direkt auf der Seite bearbeiten, Neuigkeiten schreiben, Besucherzahlen sehen. Aus Vorlage oder nach Maß.',
      },
      plany: {
        title: 'Roadmap', slug: 'roadmap',
        sections: [
          {
            id: id(), type: 'roadmap', eyebrow: null,
            heading: 'Was fertig ist und was kommt.',
            text: 'Ihre Rückmeldungen zur Demo und zur Arbeit an Ihrer Website helfen uns, die nächsten Schritte festzulegen.',
            note: 'Schreiben Sie uns, was Sie bei der Pflege Ihrer Website am meisten Zeit kostet.',
          },
          {
            id: id(), type: 'cta', heading: 'Was würde Ihnen helfen?',
            text: 'Probieren Sie die Demo von tinyzoo aus oder erzählen Sie uns, was Sie bei der Website-Pflege brauchen. Ihre Erfahrungen helfen uns bei den nächsten Schritten.',
            primaryLabel: 'Demo ausprobieren', primaryUrl: '/de/demo', secondaryLabel: 'Schreiben Sie uns', secondaryUrl: '/de/feedback', animal: 'fox',
          },
        ],
        metaDescription: 'Was tinyzoo kann, woran wir gerade arbeiten und was als Nächstes kommt.',
      },
      demo: {
        title: 'Verwaltung ausprobieren', slug: 'demo',
        sections: [{
          id: id(), type: 'demo', heading: 'Probieren Sie die Website-Verwaltung aus.',
          text: 'Die Demo ist für alle offen. Melden Sie sich mit den Zugangsdaten auf dieser Seite an und legen Sie los. Wir setzen die Demo jede Nacht zurück. Sie können also nichts dauerhaft kaputtmachen. Ihre Arbeit bleibt hier allerdings auch nicht erhalten. Hier sind ein paar Aufgaben für den Anfang.',
          tips: [
            item({ text: 'Schreiben Sie eine kurze Neuigkeit mit einer Überschrift und einer Liste. Fügen Sie ein Bild mit Beschreibung hinzu und wählen Sie den Bereich, der beim Zuschneiden sichtbar bleiben soll.' }),
            item({ text: 'Markieren Sie ein paar Wörter und fügen Sie einen Link ein. Suchen Sie die Zielseite über ihren Titel.' }),
            item({ text: 'Fügen Sie einen fertigen Abschnitt zu einer Seite hinzu und verschieben Sie ihn durch Ziehen. Prüfen Sie die Vorschau auch in der Smartphone-Ansicht.' }),
            item({ text: 'Bereiten Sie einen Beitrag vor und planen Sie die Veröffentlichung für morgen früh.' }),
            item({ text: 'Öffnen Sie denselben Beitrag in zwei Fenstern. Schreiben Sie abwechselnd in beiden und beobachten Sie, wo die Änderungen erscheinen.' }),
            item({ text: 'Suchen Sie die Nachrichten aus einem Website-Formular und laden Sie sie als Tabelle für Excel herunter.' }),
            item({ text: 'Öffnen Sie die Startseite und klicken Sie direkt in der Vorschau in die Überschrift. Schreiben Sie sie um, verschieben Sie einen Abschnitt nach unten und machen Sie es rückgängig.' }),
            item({ text: 'Öffnen Sie die Besucherzahlen und wechseln Sie zwischen der einfachen und der ausführlichen Ansicht.' }),
          ],
        }],
        metaDescription: 'Probieren Sie die Verwaltung von tinyzoo aus. Schreiben Sie eine Neuigkeit, bearbeiten Sie eine Seite und prüfen Sie die Vorschau. Jede Nacht zurückgesetzt.',
      },
      'zpetna-vazba': {
        title: 'Feedback', slug: 'feedback',
        sections: [{
          id: id(), type: 'feedback', heading: 'Wie sind Sie mit tinyzoo zurechtgekommen?',
          text: 'Schreiben Sie uns, was leichtging, wo Sie nicht weiterkamen oder was Ihnen gefehlt hat. Auch eine kleine Beobachtung bei einer einzelnen Aufgabe hilft. Nach Ihren Erfahrungen entscheiden wir, was wir als Nächstes verbessern.',
        }],
        metaDescription: 'Haben Sie tinyzoo ausprobiert? Erzählen Sie uns, was beim Bearbeiten gut lief und wo Sie nicht weiterkamen.',
      },
      'pro-vyvojare': {
        title: 'Für Entwickler', slug: 'entwickler',
        sections: [
          {
            id: id(), type: 'hero', eyebrow: null,
            heading: 'Inhalte direkt in Nuxt verwalten.',
            text: 'Wir bauen Kundenwebsites mit Nuxt. Zu einer Website gehört auch ein Ort, an dem Kunden ihre Inhalte pflegen. Deshalb entwickeln wir tinyzoo: ein CMS mit einem Modell in TypeScript und einer Verwaltung auf Deutsch, Englisch oder Tschechisch.\nWebsite und Inhaltsverwaltung laufen in einer Anwendung. Ein Projekt, ein Deployment.',
            primaryLabel: 'Verwaltung ausprobieren', primaryUrl: '/de/demo',
            secondaryLabel: 'Was als Nächstes kommt', secondaryUrl: '/de/roadmap',
            video: video.duplicate, image: null,
          },
          {
            id: id(), type: 'code', eyebrow: null,
            heading: 'Beginnen Sie mit den Inhalten, die Ihre Website braucht.',
            text: 'In cms.config.ts beschreiben Sie Beiträge, Seitenblöcke und Formulare. Aus dem Modell entsteht die Verwaltung. Über eine generierte Client-Datei reichen die Typen bis in die Vue-Templates. tinyzoo ist ein Nuxt-Layer und -Modul, das direkt in Ihrer Anwendung läuft.',
            files: [item({ name: 'cms.config.ts', code: configCode }), item({ name: 'pages/neuigkeiten/[slug].vue', code: pageCode })],
            chips: 'defineEntity(), defineBlock(), definePages(), defineForm(), f.list()',
          },
          {
            id: id(), type: 'steps', eyebrow: null,
            heading: 'Vom ersten Befehl zur Inhaltspflege.',
            items: [
              item({ title: 'Projekt anlegen', text: 'Der Befehl pnpm create tinyzoo fragt nach Sprachen, Bausteinen und Beispielinhalten und legt die Grundlage für das Projekt an. Darauf bauen Sie Ihre Website in Nuxt auf.', command: 'pnpm create tinyzoo' }),
              item({ title: 'Inhalte beschreiben', text: 'Legen Sie in cms.config.ts fest, welche Inhalte Ihr Kunde bearbeiten wird. Aus dem Modell wird die Verwaltung generiert.', command: 'pnpm db:generate' }),
              item({ title: 'Anwendung bereitstellen', text: 'tinyzoo nutzt Node und Postgres. Wir stellen unsere Websites über Pushbase bereit. Website und Verwaltung werden gemeinsam bereitgestellt.', command: 'pnpm build' }),
              item({ title: 'Die Website gemeinsam mit dem Kunden durchgehen', text: 'Probieren Sie gemeinsam die Inhaltspflege, die Live-Vorschau und die Veröffentlichungsplanung aus. Dabei sehen Sie, wie der Kunde mit den vorbereiteten Inhalten zurechtkommt.' }),
            ],
          },
          {
            id: id(), type: 'faq', heading: 'Fragen von Entwicklern',
            items: [
              item({ question: 'Was gehört schon zu tinyzoo?', answer: 'Seiten aus Blöcken, Listen innerhalb von Blöcken und Formulare mit Spamschutz. Dazu Menüs mit Unterpunkten, Weiterleitungen, SEO-Felder, eine Sitemap, ein Cookie-Banner und Übersetzungen. Die Medienbibliothek erzeugt kleinere Bildgrößen gleich nach dem Hochladen. Beim Bearbeiten stehen das Bearbeiten direkt in der Vorschau, gemeinsames Schreiben in Echtzeit, geplante Veröffentlichungen und ein Versionsverlauf zur Verfügung. Besucher und Redakteure können die Inhalte durchsuchen, und die Suche kommt auch mit Tippfehlern zurecht. Die Inhalte einer laufenden Website holen Sie mit tinyzoo pull, eine neue Website füllen Sie mit tinyzoo push und eine vollständige Sicherung erstellen Sie mit tinyzoo backup. Jede Seite hat eine Markdown-Kopie für KI-Werkzeuge, und die Website hat eine llms.txt.' }),
              item({ question: 'Was ist, wenn wir mehr brauchen?', answer: 'Einfachere Listen legt Ihr Kunde selbst als eigene Inhaltstypen an, und der Befehl tinyzoo model speichert sie auch in Ihrem Code. Größere Funktionen schreiben wir als Module. Sagen Sie uns, was Ihre Website braucht.' }),
              item({ question: 'Wie greifen wir auf die Inhalte zu?', answer: 'Die Inhalte liegen in gewöhnlichen Postgres-Tabellen. Außerdem gibt es eine Inhalts-API, die in OpenAPI beschrieben ist. In Vue-Templates arbeiten Sie mit den Typen aus der generierten Client-Datei. Jede Website hat auch einen MCP-Server: Ein KI-Assistent meldet sich per OAuth an, mit den Rechten der Person, die ihn verbunden hat.' }),
              item({ question: 'Wer kümmert sich um die Wartung?', answer: 'Entwicklung und Fehlerbehebung übernehmen wir selbst. Wir aktualisieren ein Paket für alle Websites, und Keeper überwacht sie: Jede Minute prüft er, ob sie laufen, und zeigt ihre tinyzoo-Version. tinyzoo hat über 4.000 automatisierte Tests und betreibt bereits die Websites unserer Kunden.' }),
            ],
          },
          {
            id: id(), type: 'cta', heading: 'Sehen Sie die Website aus Sicht der Redaktion.',
            text: 'Bearbeiten Sie einen Beitrag und sehen Sie sich die Vorschau an. Schreiben Sie uns danach, wie Sie zurechtgekommen sind und was Sie für Ihre eigene Website brauchen würden.',
            primaryLabel: 'Verwaltung ausprobieren', primaryUrl: '/de/demo', secondaryLabel: 'Eindrücke mitteilen', secondaryUrl: '/de/feedback', animal: 'frog',
          },
        ],
        metaDescription: 'tinyzoo für Nuxt-Websites: Inhaltsmodell in TypeScript, Verwaltung auf Deutsch, Englisch oder Tschechisch und Typen bis in Vue-Templates. Lernen Sie das Inhaltsmodell und die API kennen.',
      },
      sablony: {
        title: 'Vorlagen', slug: 'vorlagen',
        sections: [
          {
            id: id(), type: 'hero', eyebrow: 'Pilotprojekt auf Einladung',
            heading: 'Ihre eigene Website aus einer Vorlage. Direkt auf der Seite bearbeitet.',
            text: 'Sie wählen eine Vorlage und ein Design, benennen Ihre Website, und wenige Minuten später ist sie unter ihrer eigenen Adresse online. Beispieltexte und Fotos ersetzen Sie danach durch Ihre – so, wie Besucher sie sehen.',
            primaryLabel: 'Einladung anfordern', primaryUrl: '#einladung',
            secondaryLabel: 'Verwaltung ausprobieren', secondaryUrl: '/de/demo',
            video: null, image: h.salonImage,
          },
          {
            id: id(), type: 'steps', eyebrow: 'So funktioniert es',
            heading: 'Drei Schritte zur eigenen Website.',
            items: [
              item({ title: 'Vorlage wählen', text: 'Stöbern Sie in den Vorlagen nach Branche und wählen Sie das passende Design. Farben und Design ändern Sie jederzeit in den Einstellungen – Ihre Inhalte bleiben erhalten.', command: null }),
              item({ title: 'Website benennen', text: 'Aus dem Namen schlagen wir eine Adresse vor, etwa cafe-an-der-bruecke.tinyzoo.site. Sie können sie anpassen.', command: null }),
              item({ title: 'Bearbeiten', text: 'Ihre Website hat sofort Beispielinhalte. Öffnen Sie die Verwaltung mit Ihrem tinyzoo-Konto ohne zweites Passwort und ersetzen Sie sie durch Ihre eigenen.', command: null }),
            ],
          },
          {
            id: id(), type: 'templates', eyebrow: 'Vorlagen',
            heading: 'Wählen Sie Ihren Anfang.',
            text: 'Jede Vorlage bringt eigene Seiten, Listen und Beispielinhalte für ihre Branche mit – von Cafés und Salons bis zu Handwerk, Fotografie und Vereinen. Die meisten gibt es in zwei oder drei Designs.',
            buttonLabel: 'Einladung anfordern', buttonUrl: '#einladung',
          },
          {
            id: id(), type: 'features', eyebrow: 'Was Sie bekommen',
            heading: 'Eine Website, um die Sie sich selbst kümmern.', text: null,
            items: [
              item({ title: 'Direkt auf der Seite bearbeiten', text: 'Klicken Sie auf eine Überschrift, einen Preis oder Öffnungszeiten und schreiben Sie. Teile der Seite fügen Sie an Ort und Stelle hinzu, verschieben oder löschen sie, auch auf dem Smartphone.', animal: 'elephant' }),
              item({ title: 'Inhalte nach Ihren Wünschen', text: 'Fehlt Ihrer Vorlage etwa eine Kurspreisliste oder Referenzen? Legen Sie einen eigenen Inhaltstyp an, gestalten Sie die Karte in der Vorschau und zeigen Sie sie auf einer Seite.', animal: 'turtle' }),
              item({ title: 'Ihr Design, Ihre Farben und E-Mails', text: 'Design und Farben wechseln Sie in den Einstellungen, Ihre Inhalte bleiben erhalten. E-Mails von Ihrer Website – auch Formularnachrichten und Einladungen – tragen Ihr Logo und Ihre Farben.', animal: 'bunny' }),
              item({ title: 'Formulare mit Spamschutz', text: 'Nachrichten und Anfragen von Besuchern sind vor Spam geschützt, bleiben in der Verwaltung gespeichert und kommen per E-Mail mit Schaltfläche zum direkten Antworten.', animal: 'fox' }),
              item({ title: 'Besucherzahlen ohne Cookies', text: 'Wie viele Menschen Ihre Website lesen und woher sie kommen, sehen Sie direkt in der Verwaltung. Besuche werden ohne Cookies und ohne weiteres Werkzeug gezählt.', animal: 'owl' }),
              item({ title: 'Klar für Suchmaschinen und KI-Assistenten', text: 'Ihre Website hat eine automatische Sitemap und eine Textfassung jeder Seite für KI-Assistenten. In den Einstellungen legen Sie fest, welche Robots sie lesen dürfen.', animal: 'bird' }),
            ],
          },
          {
            id: id(), type: 'faq', heading: 'Fragen zum Pilotprojekt', text: null,
            items: [
              item({ question: 'Warum auf Einladung?', answer: 'Das gehostete tinyzoo startet im kleinen Kreis. Wir möchten allen, die wir einladen, bei den ersten Schritten helfen.' }),
              item({ question: 'Ich habe schon ein Konto. Wo melde ich mich an?', answer: 'Unter account.tinyzoo.dev. Dort finden Sie Ihre Websites und öffnen von jeder aus die Verwaltung ohne weiteres Passwort.' }),
              item({ question: 'Brauche ich einen Entwickler?', answer: 'Nein. Sie wählen, benennen und bearbeiten die Vorlage selbst. Wenn Sie eine Website nach Maß möchten, bauen wir sie mit Ihnen.' }),
              item({ question: 'Kann ich es erst ausprobieren?', answer: 'Ja. Die Verwaltung ist in der Demo offen, ohne Einladung und ohne Registrierung.' }),
              item({ question: 'Kann ich Kollegen in die Verwaltung einladen?', answer: 'Ja. Laden Sie sie per E-Mail ein und legen Sie für jede Person die Rolle fest – je nachdem, was sie bearbeiten und veröffentlichen darf.' }),
              item({ question: 'Wie ist es mit Sicherungen?', answer: 'Ihre Inhalte haben einen Versionsverlauf, sodass Sie jederzeit zu einer früheren Fassung zurückkehren. Zudem sichern wir die Datenbank der gehosteten Website regelmäßig.' }),
              item({ question: 'Meine Website ist woanders. Ziehen Sie sie um?', answer: 'Schreiben Sie es mit der Adresse Ihrer Website ins Formular. Wir melden uns per E-Mail und besprechen es.' }),
            ],
          },
          {
            id: id(), type: 'invitation', eyebrow: 'Pilotprojekt auf Einladung',
            heading: 'Fordern Sie eine Einladung an.',
            text: 'Schreiben Sie uns ein paar Worte zu Ihrer Website. Ihre Anfrage erreicht uns per E-Mail, und Einladungen verschicken wir nach und nach.',
            points: [
              item({ text: 'Eine Website unter ihr-name.tinyzoo.site' }),
              item({ text: 'Eine Vorlage mit Beispielinhalten für Ihre Branche' }),
              item({ text: 'Eine Verwaltung auf Deutsch, Englisch und Tschechisch' }),
              item({ text: 'Ein Konto für alle Ihre Websites' }),
            ],
          },
        ],
        metaTitle: 'Website aus einer Vorlage · tinyzoo',
        metaDescription: 'Wählen Sie aus 21 Vorlagen, benennen Sie Ihre Website und bearbeiten Sie sie direkt auf der Seite. Das gehostete tinyzoo läuft jetzt im Pilotprojekt auf Einladung.',
      },
    },
    news: {
      'web-ze-sablony': {
        title: 'Website aus einer Vorlage, im Pilotprojekt auf Einladung', slug: 'website-aus-einer-vorlage',
        perex: 'Wählen Sie aus 21 Vorlagen, benennen Sie Ihre Website und bearbeiten Sie sie wenige Minuten später. Das gehostete tinyzoo startet als Pilotprojekt auf Einladung.',
        body: doc(p('Die Vorlagen decken Cafés, Salons, Handwerk, Arztpraxen, Fotografie, Vereine, Hochzeiten, Immobilien und mehr ab. Jede bringt Beispielinhalte mit, die meisten zwei oder drei Designs. Design und Farben wechseln Sie jederzeit in den Einstellungen – Ihre Inhalte bleiben erhalten.'),
            p('Ihre Website bekommt eine Adresse wie ihr-name.tinyzoo.site. Die Verwaltung öffnen Sie mit Ihrem tinyzoo-Konto ohne zweites Passwort, und mit demselben Konto betreuen Sie auch weitere Websites.'),
            p('Eine Einladung fordern Sie auf der Seite ', a('Vorlagen', '/de/vorlagen#einladung'), ' an.')),
      },
      'emaily-s-vasim-logem': {
        title: 'E-Mails mit Logo und Farben Ihrer Website', slug: 'e-mails-mit-ihrem-logo',
        perex: 'Formularnachrichten, Teameinladungen und Passwort-E-Mails tragen jetzt Logo und Farben Ihrer Website – auf Deutsch, Englisch und Tschechisch.',
        body: doc(p('Jede E-Mail, die Ihre Website verschickt, passt jetzt zu ihrem Auftritt. Oben steht Ihr Logo (oder der Name der Website), Schaltflächen und Felder tragen Ihre Farbe, und unten stehen Name und Adresse der Website. Die E-Mails lassen sich auf dem Smartphone und im Dunkelmodus gut lesen.'),
            p('Nachrichten aus dem Kontaktformular nennen im Betreff immer den Namen der Website – so erkennen Sie im Postfach sofort, woher die Anfrage kommt. Die Nachricht steht in einem eigenen Feld, darunter zwei Schaltflächen: Eine antwortet direkt dem Besucher, die andere öffnet die Nachricht in der Verwaltung.')),
      },
      'upravy-na-strance': {
        title: 'Seiten direkt auf der Seite bearbeiten', slug: 'auf-der-seite-bearbeiten',
        perex: 'Klicken Sie in der Vorschau auf eine Überschrift, einen Preis oder Öffnungszeiten und schreiben Sie. Teile der Seite verschieben, kopieren oder löschen Sie dort, wo sie sind.',
        body: doc(p('Die Vorschau neben dem Formular ist nicht mehr nur zum Ansehen. Ein Klick wählt einen Teil der Seite, und das Formular zeigt nur ihn. Texte schreiben Sie direkt auf der Seite um – auch Preise, Öffnungszeiten oder Hinweise aus anderen Bereichen der Verwaltung. Einen neuen Teil fügen Sie zwischen zwei bestehenden ein, und alle Änderungen speichern Sie mit einer Schaltfläche. Rückgängig und Wiederholen sind immer zur Hand.'),
            p('Auf dem Smartphone öffnen Sie die Vorschau über die Schaltfläche neben Speichern. Die Vorschau füllt den Bildschirm, und die Einstellungen des gewählten Teils schieben sich von unten hoch. Einmal tippen wählt einen Teil, zweimal tippen startet das Schreiben, und Sie speichern direkt aus der Vorschauleiste.')),
      },
      'vlastni-typy-obsahu': {
        title: 'Kurse, Filialen, Referenzen: eigene Inhaltstypen', slug: 'eigene-inhaltstypen',
        perex: 'Administratoren legen in den Einstellungen einen neuen Inhaltstyp an, wählen seine Felder und zeigen ihn auf einer Seite.',
        body: doc(p('Unter Einstellungen › Inhaltstypen fügen Sie etwa „Kurse“ hinzu, mit Feldern für Name, Termin, Preis und Foto. Kurse haben dann eine eigene Liste, ein Formular, Entwürfe und Veröffentlichung wie alles andere. Ein Block bringt sie auf eine Seite, und die Karte gestalten Sie direkt in der Vorschau. Hat der Typ eigene Seiten, erscheint jeder Eintrag von selbst in der Suche und in der Sitemap.'),
            p('Ein entfernter Inhaltstyp wird samt Inhalten ausgeblendet und lässt sich jederzeit zurückholen. Endgültig löschen ihn nur Administratoren.')),
      },
      'kdo-dalsi-cte-web': {
        title: 'Wer Ihre Website noch liest: Suchmaschinen und KI-Assistenten', slug: 'wer-ihre-website-noch-liest',
        perex: 'Die Besucherzahlen zeigen jetzt auch Robots, und in den Einstellungen legen Sie fest, welche von ihnen Ihre Website lesen dürfen.',
        body: doc(p('Die Seite Besucherzahlen hat eine neue Karte: „Wer liest Ihre Website noch?“. Sie zählt Seiten, die KI-Assistenten für einen fragenden Menschen geöffnet haben, Suchmaschinen und andere Robots. Gespeichert werden nur der Name des Robots und der Tag.'),
            p('Unter Einstellungen › Suchmaschinen und KI wählen Sie: Alle, Alle außer KI-Training, oder Gar keine KI. Suchmaschinen betrifft das nicht. Jede Seite hat außerdem eine Markdown-Kopie, die KI-Werkzeuge leicht und genau lesen.')),
      },
      'pripojte-asistenta': {
        title: 'Verbinden Sie Ihren KI-Assistenten mit Ihrer Website', slug: 'assistent-verbinden',
        perex: 'Claude, ChatGPT, Cursor oder VS Code melden sich mit Ihrem Konto bei Ihrer Website an. Kein Token zum Kopieren.',
        body: doc(p('Auf der Seite Konto finden Sie den Abschnitt „KI-Assistenten verbinden“ mit der Adresse Ihrer Website und den Schritten für jedes Programm. Bei der Anmeldung wählen Sie, was der Assistent darf, und er darf nie mehr als Sie. Die Verbindung steht bei den Zugriffstokens, und ein Klick beendet sie.')),
      },
      'role-na-miru': {
        title: 'Eigene Rollen und Felder, die nur bestimmte Personen ändern dürfen', slug: 'eigene-rollen',
        perex: 'Neben Administrator, Editor und Autor kann Ihre Website eigene Rollen haben, etwa für Übersetzungen. Für jedes Feld legen Sie fest, wer es ändern darf.',
        clip: { video: video.roles, caption: 'Was jede Rolle darf, und die Einladung mit den Rollenbeschreibungen' },
        body: doc(p('Ihr Entwickler richtet die Rollen danach ein, wer in Ihrem Team was macht. Wer übersetzt, bearbeitet zum Beispiel nur Artikel und veröffentlicht nichts. Wer sich um die Autoren kümmert, pflegt ihre Profile und hat keinen Zugriff auf die Medienbibliothek.'),
          p('Ein Feld, das nur bestimmte Personen ändern dürfen, hat einen grauen Hintergrund und ein Schloss. Darunter steht, wer es ändern kann. So wissen Sie, an wen Sie sich wenden.'),
          p('Die Übersicht finden Sie unter Team:'),
          picture(shots.rolesOverview, 'Was darf welche Rolle? unter Team: eine Tabelle der Rollen mit dem, was jede bearbeitet, nur liest, ob sie veröffentlicht und auf welche Dateien sie zugreifen kann'),
          p('Und so sieht die Einladung aus, mit einem Satz zu jeder Rolle:'),
          picture(shots.invite, 'Eine Person einladen: die Liste der Rollen, bei jeder ein Satz dazu, was sie darf'),
          p('Unter Team finden Sie die Übersicht Was darf welche Rolle?. Beim Einladen und beim Ändern einer Rolle steht bei jeder Rolle ein Satz dazu, was sie darf.'),
          p('Was jede Rolle darf und was bei einem gesperrten Feld zu tun ist, steht im Kapitel ', a('Rollen und Berechtigungen', '/de/dokumentation/redaktion/rollen-und-berechtigungen'), ' des Handbuchs für die Redaktion.')),
      },
      'jazyky-zvlast': {
        title: 'Jede Sprache wird einzeln veröffentlicht, mit dem Original zur Hand', slug: 'sprachen-einzeln',
        perex: 'Die englische Fassung eines Artikels schreiben Sie in Ruhe fertig und veröffentlichen sie, wenn sie bereit ist. Beim Übersetzen haben Sie den Originaltext immer im Blick.',
        clip: { video: video.translate, caption: 'Einen Artikel übersetzen, das Original daneben' },
        body: doc(p('Jede Sprache hat ihren eigenen Status: Entwurf, geplant oder auf der Website. Eine Übersetzung geht nur zusammen mit der Hauptsprache online, so erreicht nichts aus einem unfertigen Original Ihre Besucher. Ihr Entwickler schaltet das dort ein, wo es sinnvoll ist, zum Beispiel bei Artikeln.'),
          p('Ein noch nicht übersetztes Feld zeigt den Originaltext in Grau. Genau das sähen Besucher, bis Sie es übersetzen. Längere Texte stellen Sie neben das Original und übersetzen Absatz für Absatz.'),
          p('So sieht das Übersetzen mit dem Original daneben aus:'),
          picture(shots.translating, 'Einen Artikel übersetzen: links der Originaltext, rechts die Übersetzung, die gerade geschrieben wird'),
          p('In der Artikelliste zeigt ein kleines Zeichen den Status jeder Sprache. Auf dem Handy tippen Sie oben auf den Namen der Sprache, um sie zu wechseln.'),
          p('Wie Sie übersetzen und eine Sprache veröffentlichen, steht im Kapitel ', a('Übersetzungen', '/de/dokumentation/redaktion/uebersetzungen'), ' des Handbuchs für die Redaktion.')),
      },
      'pnpm-create-tinyzoo': {
        title: 'Eine neue Website mit einem Befehl: pnpm create tinyzoo', slug: 'pnpm-create-tinyzoo',
        perex: 'Der Befehl fragt nach Sprachen, Teilen der Website und Beispielinhalten. Nach wenigen Minuten haben Sie eine Website mit Verwaltung, die Sie gleich starten können.',
        body: doc(p('Sie wählen die Sprachen der Website (die erste ist die Standardsprache), die Teile, die sie braucht (Neuigkeiten, Kontaktformular, Weiterleitungen, Suche), und ob Sie Beispielinhalte möchten. Was Sie weglassen, ist im Projekt gar nicht erst enthalten.'),
          p('So sieht der Befehl aus, wenn er läuft:'),
          picture(shots.terminal, 'Ein Terminal mit pnpm create tinyzoo: Fragen nach dem Ordner, den Sprachen, den Teilen der Website, Beispielinhalten und der Installation, danach das erstellte Projekt und die Befehle zum Starten'),
          p('Jede Frage hat auch eine Option, so läuft der Befehl auch ohne Rückfragen: pnpm create tinyzoo meine-website --languages de,en --presets news,search --no-demo --yes.'),
          p('Jedes neue Projekt hat außerdem eine Datei AGENTS.md. Sie ist eine kurze Anleitung für den Assistenten, mit dem Sie programmieren: wo das Inhaltsmodell liegt, wie man es ändert und was man nicht anfassen sollte.'),
          p('Schritt für Schritt erklärt es die Anleitung ', a('Getting started', '/en/docs/developers/getting-started'), ' in der Dokumentation (auf Englisch).')),
      },
      vyhledavani: {
        title: 'Suche auf der Website und in der Verwaltung', slug: 'suche',
        perex: 'Besucher finden Ihre Inhalte über jedes Wort darin. In der Verwaltung finden Sie jeden Eintrag mit ⌘K.',
        body: doc(p('Die Suche durchsucht Überschriften, Texte und den Inhalt von Blöcken. Akzente sowie Groß- und Kleinschreibung spielen keine Rolle, und Tippfehler verzeiht sie auch: „Vorshau“ findet „Vorschau“.'),
          p('In der Verwaltung öffnen Sie die Suche über die Schaltfläche in der Seitenleiste oder mit ⌘K (Strg+K). Sie findet auch Entwürfe und Texte in anderen Sprachen.')),
      },
      'seznamy-v-blocich': {
        title: 'Karten und Fragen auf einer Seite', slug: 'listen-in-bloecken',
        perex: 'Stellen Sie eine Seite jetzt mit Karten oder Fragen und Antworten zusammen. Die Reihenfolge ändern Sie durch Ziehen.',
        body: doc(p('Sie können eine Seite aus fertigen Abschnitten zusammenstellen, etwa Karten oder Fragen und Antworten. Ergänzen Sie eigene Texte und bringen Sie die Abschnitte durch Ziehen in die gewünschte Reihenfolge.'),
          p('Auch diese Website haben wir auf dieselbe Weise zusammengestellt.')),
      },
      formulare: {
        title: 'Formularnachrichten in der Verwaltung', slug: 'formulare',
        perex: 'Neue Nachrichten von Ihrer Website finden Sie an einem Ort. Über jede informiert Sie eine E-Mail.',
        body: doc(p('Nachrichten aus Website-Formularen werden in der Verwaltung gespeichert. Eine E-Mail informiert Sie über neue Eingänge. Für die weitere Arbeit können Sie die Nachrichten als Tabelle für Excel herunterladen.'),
          p('Die Formulare enthalten einen Spamschutz.')),
      },
      'odkazy-vyberem-stranky': {
        title: 'Links über den Seitentitel einfügen', slug: 'links-nach-seitentitel',
        perex: 'Suchen Sie beim Schreiben die Zielseite über ihren Titel. Die Adresse müssen Sie nicht mehr kopieren.',
        body: doc(p('Markieren Sie die Wörter, die zu einem Link werden sollen. Suchen Sie die Seite über ihren Titel und wählen Sie sie aus. Sie können bei Ihrem angefangenen Text bleiben.')),
      },
      'opravy-z-testu': {
        title: 'Fehler aus dem Verwaltungstest behoben', slug: 'fehlerbehebungen-aus-tests',
        perex: 'Vor dem Pilotprojekt haben wir alle üblichen Aufgaben bei der Inhaltspflege gründlich durchgespielt. Alle gefundenen Fehler sind behoben.',
        body: doc(p('Beim Test haben wir zwei schwerwiegende und etwa zwanzig kleinere Fehler gefunden. Wir haben alle behoben. tinyzoo hat außerdem über 350 automatisierte Tests.'),
          p('Kunden haben die Verwaltung bisher noch nicht im Arbeitsalltag genutzt. Ihre Erfahrungen möchten wir im Pilotprojekt auf unserer ersten Kundenwebsite sammeln.')),
      },
      'spolecne-psani': {
        title: 'Gemeinsam im selben Beitrag schreiben', slug: 'gemeinsam-schreiben',
        perex: 'Schreiben Sie gleichzeitig mit einer Kollegin oder einem Kollegen. Beide sehen, wo die andere Person gerade schreibt.',
        body: doc(p('Mehrere Menschen können jetzt gleichzeitig einen Beitrag bearbeiten. Sie sehen, wo die anderen schreiben. Ihre Änderungen überschreiben sich nicht gegenseitig.'),
          picture(img.desk, 'Schreibtisch mit einem Laptop beim Schreiben eines Beitrags'),
          p('So können Sie gemeinsam Text ergänzen oder ihn zusammen durchgehen und korrigieren.')),
      },
      'nahled-vedle-editoru': {
        title: 'Die Seitenvorschau beim Bearbeiten im Blick', slug: 'vorschau-neben-dem-editor',
        perex: 'Neben dem Bearbeitungsbereich sehen Sie eine Live-Vorschau. Sie lässt sich auch auf die Smartphone-Ansicht umstellen.',
        body: doc(p('Wenn Sie eine Seite zusammenstellen, sehen Sie direkt daneben, wie sie aussehen wird. Die Vorschau können Sie auf die Smartphone-Ansicht umstellen.'),
          p('Auch angefangene Inhalte, die noch nicht auf der Website stehen, können Sie ansehen.')),
      },
      planovani: {
        title: 'Tag und Uhrzeit der Veröffentlichung wählen', slug: 'veroeffentlichung-planen',
        perex: 'Bereiten Sie eine Neuigkeit im Voraus vor. Sie erscheint zum gewählten Zeitpunkt auf Ihrer Website.',
        body: doc(p('Wählen Sie bei der Veröffentlichungsplanung Tag und Uhrzeit. Sie können einen Beitrag zum Beispiel heute vorbereiten und am Montagmorgen erscheinen lassen.'),
          p('Wenn Sie zu einer früheren Textfassung zurückkehren möchten, finden Sie sie im Versionsverlauf.')),
      },
      'pilot-na-klientskem-webu': {
        title: 'Wir bereiten das erste Pilotprojekt vor', slug: 'erster-pilot-auf-kundenwebsite',
        perex: 'Wir bereiten einen Test auf unserer ersten Kundenwebsite vor. Uns interessiert, wie Menschen mit echten Inhalten zurechtkommen.',
        body: doc(p('Im Pilotprojekt werden Menschen, die ihre Website redaktionell pflegen, tinyzoo im Alltag ausprobieren. Ihre Eindrücke zeigen uns, wo noch etwas angepasst werden muss.')),
      },
      'co-chystame-dal': {
        title: 'Eindrücke für die nächsten Verbesserungen', slug: 'wie-es-weitergeht',
        perex: 'Wir schaffen einen Platz für die Erfahrungen aus der Demo und dem ersten Pilotprojekt.',
        body: doc(p('Wir möchten festhalten, was Menschen beim Bearbeiten hilft und wo sie eine bessere Erklärung brauchen. Dieser Text ist noch ein Entwurf.')),
      },
    },
    navigation: {
      main: [link('Vorlagen', '/de/vorlagen'), link('Roadmap', '/de/roadmap'), link('Neuigkeiten', '/de/neuigkeiten'), link('Für Entwickler', '/de/entwickler'), link('Schreiben Sie uns', '/de/feedback')],
      footer: [link('Startseite', '/de'), link('Vorlagen', '/de/vorlagen'), link('Roadmap', '/de/roadmap'), link('Verwaltung ausprobieren', '/de/demo'), link('Neuigkeiten', '/de/neuigkeiten'), link('Für Entwickler', '/de/entwickler'), link('Schreiben Sie uns', '/de/feedback'), link('Designsystem', '/de/designsystem'), link('Diese Website bearbeiten', '/admin')],
    },
    settings: {
      tagline: 'Damit Sie Ihre Website gerne pflegen.',
      footerNote: 'Websites aus Vorlagen starten jetzt im Pilotprojekt auf Einladung. Die Verwaltung probieren Sie sofort in der Demo aus.',
      metaDescription: 'tinyzoo ist die Verwaltung für Ihre Website. Texte direkt auf der Seite bearbeiten, Neuigkeiten schreiben, Besucherzahlen sehen. Aus Vorlage oder nach Maß.',
    },
  }
}
