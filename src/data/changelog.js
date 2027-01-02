export const APP_VERSION = '2.14.0';

export const CHANGELOG_ENTRIES = [
  {
    version: '2.14.0',
    date: '02.01.2027',
    title: 'Mehrere Tage am Stück Zeit',
    highlights: [
      'Wählst du bei „An bestimmten Tagen“ aufeinanderfolgende Tage (z. B. Fr, Sa, So) und die Aufgabe hat Unterpunkte, bleiben die Häkchen über diesen Zeitraum stehen.',
      'Serie und Prozente zählen den Zeitraum erst am letzten Tag. Bist du früher fertig, gilt er sofort als erledigt.',
    ],
  },
  {
    version: '2.13.1',
    date: '01.01.2027',
    title: 'Updates nach neuer APK',
    highlights: [
      'Nach dem Installieren einer neuen APK lädt die App die neuesten Neuerungen wieder selbst nach. Vorher konnte sie auf dem Stand der APK hängen bleiben.',
    ],
  },
  {
    version: '2.13.0',
    date: '01.01.2027',
    title: 'Neues Jahr, neue Prozente',
    highlights: [
      'Alle Prozentwerte gelten jetzt immer nur für das laufende Jahr und beginnen am 1. Januar neu. Deine Serien bleiben stehen.',
      'Im Januar zeigt dir ein kleiner Jahresrückblick dein vergangenes Jahr. Du findest ihn später auch in der Trophäen-Wand.',
    ],
  },
  {
    version: '2.12.2',
    date: '01.01.2027',
    title: 'Wecker zuverlässig ausschalten',
    highlights: [
      'Der Wecker klingelt jetzt, bis du ihn ausschaltest (höchstens 5 Minuten). Auch wenn das Handy den Vollbild-Wecker blockiert, steht in der Benachrichtigung „Ausschalten“.',
      'Unter Einstellungen › Wecker siehst du, ob alle Android-Freigaben da sind, und kannst den Wecker in 10 Sekunden testen.',
    ],
  },
  {
    version: '2.12.1',
    date: '30.12.2026',
    title: 'Vollbild-Wecker füllt wieder den Bildschirm',
    highlights: [
      'Die letzte Erinnerung im Wecker-Modus kann den ganzen Bildschirm jetzt auch dann füllen, wenn du das Handy gerade benutzt. Fehlt dafür eine Android-Freigabe, zeigt dir die App das an und öffnet die passende Einstellung.',
      'Auf dem Sperrbildschirm legt sich die PIN-Abfrage nicht mehr über den Wecker. Sie kommt erst, wenn du „In App öffnen“ tippst.',
      '„+10 Min für alle“ verschiebt jetzt wirklich jede angezeigte Aufgabe.',
    ],
  },
  {
    version: '2.12.0',
    date: '28.12.2026',
    title: 'Urlaub, Tageswechsel und viele Korrekturen',
    highlights: [
      'Der Urlaubsmodus schützt deine Serien jetzt wirklich: Urlaubstage zählen weder bei Serien noch bei Prozentwerten und Monatswertung als verpasst.',
      'Beim Tageswechsel gilt in Aufgabenliste, Kanji-, Bunpou- und Italiano-Trainer immer die zuletzt gewählte Uhrzeit. 0 Uhr wird überall richtig gerechnet, und eine offene App springt von selbst auf den neuen Tag.',
      'Erreichte Wochenziele und Aufgaben für andere Tage stehen unter „Heute nicht dran“ und lassen sich dort bearbeiten.',
      'Neue Routinen legst du direkt über „Neue Routine mit Details anlegen“ an. „Bearbeiten“ findest du in jeder aufgeklappten Aufgabe.',
      'Backups lassen sich wieder einspielen und enthalten auch Einkaufslisten. Über die Trophäen-Wand vergleichst du Monate und Jahre.',
      'Neu bei der Anmeldung: „Passwort vergessen?“. Wer ohne Konto angefangen hat, nimmt auch Bücher und Lesezeiten ins Konto mit.',
      'Dazu viele kleinere Korrekturen bei Unterpunkten, Fälligkeiten, Kategorien, Bücherregal und Beschriftungen.',
    ],
  },
  {
    version: '2.11.9',
    date: '27.12.2026',
    title: 'Prozente für jeden Unterpunkt',
    highlights: [
      'Bei Aufgaben mit Unterpunkten steht jetzt neben jedem Unterpunkt klein, wie zuverlässig du ihn in den letzten 30 Tagen geschafft hast. Die Serie bleibt bei der ganzen Aufgabe.',
      'Frühere Tage, an denen nur ein Teil erledigt war, zählen bei den Unterpunkten nicht mit, weil damals nicht gespeichert wurde, welcher es war.',
    ],
  },
  {
    version: '2.11.8',
    date: '27.12.2026',
    title: 'Besserer Schutz deiner Daten',
    highlights: [
      'Aufgaben, Bücher, Kalorien und E-Mail-Adresse kann nur noch dein eigenes Konto lesen. Geteilte Aufgaben und Einkaufslisten sehen nur Mitglieder und Eingeladene.',
      'Neue Personen lädst du jetzt über ihre E-Mail-Adresse ein. Danach stehen sie dir wie gewohnt zur Auswahl.',
      'Push-Nachrichten zu erledigten Aufgaben und Einkäufen gehen nur noch an die Mitglieder der Aufgabe oder Liste.',
    ],
  },
  {
    version: '2.11.7',
    date: '25.12.2026',
    title: 'Gemeinsamer Tageswechsel (Reset-Zeit) über alle 4 Apps',
    highlights: [
      'Beidseitiger Echtzeit-Sync für den Tageswechsel: Änderst du die Reset-Uhrzeit in Aufgabenliste oder in Kanji-, Bunpou- bzw. Italiano-Trainer, übernehmen alle anderen Apps sie automatisch.',
      'Fix für 00:00 Uhr als Tageswechsel-Uhrzeit (wird nicht mehr auf 03:00 Uhr zurückgesetzt).',
    ],
  },
  {
    version: '2.11.6',
    date: '25.12.2026',
    title: 'Auto-Sync für Italiano-Trainer',
    highlights: [
      'Tägliche Aufgaben lassen sich jetzt auch direkt mit dem Italiano-Trainer verknüpfen — über denselben Sync-Code wie Kanji- & Bunpou-Trainer.',
      'Die Live-Fortschrittsanzeige in den Einstellungen und auf den Aufgaben-Karten zeigt jetzt auch deinen heutigen Italienisch-Fortschritt an.',
    ],
  },
  {
    version: '2.11.5',
    date: '25.12.2026',
    title: 'Auto-Sync für tägliche Lesezeit',
    highlights: [
      'Tägliche Aufgaben lassen sich jetzt direkt mit deiner Lesezeit verknüpfen — komplett offline ohne Sync-Code.',
      'Nutzt automatisch dein globales Lese-Tagesziel aus den Einstellungen oder optional ein eigenes Minuten-Ziel pro Aufgabe.',
      'Das Live-Badge (z. B. „Lesen 18/30 Min“) springt per Tipp direkt in den Lesen-Tab und hakt die Aufgabe bei erreichtem Ziel automatisch ab.',
    ],
  },
  {
    version: '2.11.4',
    date: '25.12.2026',
    title: 'Auto-Sync mit Kanji-Trainer & Bunpou-Trainer',
    highlights: [
      'Neue App-Verknüpfung in den Einstellungen: Über den gemeinsamen Sync-Code lassen sich Kanji-Trainer und Bunpou-Trainer direkt mit Aufgabenliste koppeln.',
      'Tägliche Aufgaben können jetzt mit Kanji-Trainer, Bunpou-Trainer oder beiden verknüpft werden und zeigen den heutigen Live-Fortschritt direkt als klickbares Badge an.',
      'Sobald dein Tagesziel in den verknüpften Apps erreicht ist, hakt sich die tägliche Aufgabe automatisch von selbst ab.',
    ],
  },
  {
    version: '2.11.3',
    date: '24.12.2026',
    title: 'Fokus-Banner ausblendbar, Buch-im-Regal-Widgets & Konfetti-Freeze-Fix',
    highlights: [
      'Fokus-Banner: Überfällige oder bald fällige Hinweise lassen sich jetzt per „×“ (oder „Ausblenden“ für alle) für heute ausblenden — die Aufgabe bleibt dabei offen in der normalen Liste.',
      'Lese-Widgets: Beide Lese-Widgets (Lese-Timer & Lese-Fortschritt) zeigen jetzt ein kleines Hardcover-Buchcover mit Buchrücken-Schatten auf einem Walnuss-Regalbrett.',
      'Android WebView Fix: Einfrierende Konfetti-Partikel und Lag nach dem Wiederöffnen der App behoben (useWorker: false, hartes 3,5-s-Cleanup, GPU-Puffer-Freigabe & stille Widget-Nachsynchronisierung).',
    ],
  },
  {
    version: '2.11.2',
    date: '24.12.2026',
    title: 'Echte Widget-Skalierung (Android 12+) & Zeitlimit-Sortierung im Aufgaben-Widget',
    highlights: [
      'Fehlerhafte Portrait-Höhenmessung behoben: Alle 6 Widgets nutzen jetzt Android 12+ OPTION_APPWIDGET_SIZES (bzw. korrekte Portrait-Höhe) und passen Layout, Zeilenanzahl und Schriftgrößen wirklich an.',
      'Aufgaben-Widget sortiert Aufgaben mit Zeitlimit jetzt automatisch zuerst in chronologischer Reihenfolge (danach Aufgaben ohne Uhrzeit) und skaliert bis zu 16 Zeilen.',
      'Lese-Timer, Lese-Fortschritt, Heute im Blick und Fokus & Nächste Frist bieten jetzt 3 echte Größenzustände (Compact, Medium, Large) mit sinnvoller Platznutzung (größere Schrift, Timer & Fortschrittsbalken, nächste Aufgabe).',
    ],
  },
  {
    version: '2.11.1',
    date: '24.12.2026',
    title: 'Responsive Widgets, Zeitplan-Sortierung, Multi-Wecker & klarer Laden-Switch',
    highlights: [
      'Einkaufsliste: Eigener vollbreiter Segmented-Switch („Liste planen“ ↔ „Im Laden“) direkt unter der Kopfzeile mit Wake-Lock-Statuspunkt.',
      'Aufgaben: Neuer schneller Sortierungs-Switch („Gruppen“ ↔ „Zeitplan“) mit chronologischer Gruppierung in Überfällig, Nach Uhrzeit und Ohne Uhrzeit.',
      'Multi-Alarm: Sowohl der In-App Fokus-Banner als auch der native Vollbild-Wecker auf Android zeigen jetzt alle fälligen bzw. überfälligen Aufgaben gleichzeitig — inkl. einzelnem Abhaken, „Alle abhaken“ und „+10 Min für alle“.',
      'Lese-Widgets im cleanen Editorial-Paper-Typografie-Look ohne verzerrte Buchcover — plus echte Größen-Skalierung bei allen 6 Widgets („Heute im Blick“ startet schlank als 4×1, „Aufgaben“ & „Einkaufsliste“ skalieren dynamisch bis 12 Zeilen).',
    ],
  },
  {
    version: '2.11.0',
    date: '24.12.2026',
    title: 'Vollbild-Wecker-Modus, „Im Laden“-Einkauf & 6 Widgets mit Vorschau',
    highlights: [
      'Optionaler Vollbild-Wecker-Modus bei der letzten Erinnerung auf Android (Alarmton, Vibration, direkt Abhaken oder +10 Min Schlummern), Benachrichtigungs-Quick-Actions („✓ Erledigt“ / „+10 Min“) sowie neuer In-App Fokus-Banner für überfällige und bald fällige Aufgaben.',
      'Einkaufsliste mit neuem „Im Laden“-Modus (große einhändige Karten mit Stepper, „Im Wagen“-Fortschrittsbalken, Display-Wake-Lock, eingeklappte Spontan-Eingabe) und automatischer Mengenerkennung (z. B. „2kg Äpfel“, „500g Nudeln“, „3x Hafermilch“).',
      'Alle 6 Android-Widgets im modernen Editorial-Paper-Look überarbeitet — inkl. neuem 6. Widget „Fokus & Nächste Frist“ mit 1-Tap-Abhaken und echten hochauflösenden Vorschauen im Android-Widget-Picker.',
    ],
  },
  {
    version: '2.10.1',
    date: '24.12.2026',
    title: 'Vollflächiges App-Logo, anteilige Unterpunkt-Wertung & UI-Bugfixes',
    highlights: [
      'App-Logo für Android-APK, Splash-Screen und Web/PWA auf vollflächiges Dark Espresso (#171412) ohne Rahmen oder Kreisausschnitt in den ursprünglichen Proportionen umgestellt.',
      'Erledigte Unterpunkte zählen jetzt anteilig sowohl für den Overall-Score (Tages-Fortschritt, 30-Tage-Score & Trophäen-Wand) als auch für den Einzel-Aufgaben-Score — Serie (Streak) und Perfekte Tage bleiben strikt.',
      'Umfangreiche Bug- und Bedienverbesserungen: MUI-v9-Popover-/Label-/Suchleisten-Fixes (u. a. Zeitauswahl & Such-Icons), optimiertes Buch-Karussell mit Widget-Sync, Stale-Hinweis beim Teilen-Link, bessere Mobile-Layouts beim Verleih, Google-Books-429-Cooldown & Design-Stil im Backup-Export.',
    ],
  },
  {
    version: '2.10.0',
    date: '18.12.2026',
    title: 'Einkaufsliste im Editorial-Design, Buch-Swipen, Regal & Verleih + Dark-Espresso-Logo & 5 Widgets',
    highlights: [
      'Neues Dark-Espresso-App-Logo (#171412) mit Terrakotta- & Salbeigrün-Haken für Android-APK, Splash-Screen sowie Web-/PWA-Download-Icons.',
      'Einkaufsliste vollständig auf Editorial Paper (Katalog-Regal, Buchhandlung & Klassisch umschaltbar) umgestellt — inklusive direktem Homescreen-Widget-Sync.',
      'Aktive Bücher auf der Lese-Timer-Seite lassen sich jetzt direkt per horizontalem Cover-Karussell swipen statt über ein Dropdown-Menü; der Tab „Map“ heißt jetzt klar „Regal“.',
      'Neues Besitz- & Verleih-System inkl. Klappentext: Markiere physische Bücher, halte Verleihungen fest und teile einen öffentlichen Regal-Link samt Buch-Klappentext (ohne Anzeige von Ausleihernamen), damit Freunde Bücher direkt anfragen können.',
      'Alle Android-Widgets im Editorial-Paper-Design überarbeitet und um Einkaufsliste (1-Tap Abhaken), Lese-Fortschritt und Tages-Überblick erweitert — inkl. Direkt-Sprung in Aufgaben, Lesen oder Einkauf.',
    ],
  },
  {
    version: '2.9.0',
    date: '18.12.2026',
    title: 'Katalog-Regal & umschaltbare Design-Stile',
    highlights: [
      'Neuer Standard-Stil „Katalog-Regal“: kompakte 3er- bis 5er-Front-Cover-Holzregale für Bücher & Reihen (100 % kompatibel mit API-Covern) mit kompakter Detail-Leiste direkt darüber.',
      'Dichte, klar gerahmte Aufgaben-Blöcke nach Kategorien bei vollem Funktionsumfang (Zeiten, Erinnerungen, Unteraufgaben, Streaks, Wochen-Rhythmus & Trophäe).',
      'Sowohl „Buchhandlung“ (Holz-Auslagen & Aufgaben-Karten) als auch „Klassisch (v2.8)“ bleiben jederzeit unter Einstellungen → Design-Stil mit 1 Klick umschaltbar.',
    ],
  },
  {
    version: '2.8.0',
    date: '17.12.2026',
    title: 'Neues Design: Editorial Paper',
    highlights: [
      'Warme Editorial-Paper-Farbwelt mit Espresso-Dark-Mode (#171412), Elfenbein-Light-Mode (#FAF6F0) sowie abgestimmten Terrakotta- und Salbeigrün-Akzenten.',
      'Aufgaben-Ansicht mit offener „Heute im Blick“-Übersicht, Newsreader-Serifen-Überschriften, Wochen-Rhythmus-Kacheln und flacher Hairline-Checkliste.',
      'Neues Lesejournal mit „Gerade am Lesen“-Spotlight-Karte, kompaktem 2-Spalten-Bücherregal, offenem Timer und sauber getrennten Lese-Einträgen.',
    ],
  },
  {
    version: '2.7.5',
    date: '16.12.2026',
    title: 'Einheitliches Update-Popup für normale & APK-Updates',
    highlights: [
      'Auch normale App-Updates (OTA) erscheinen jetzt im zentrierten Blockier-Popup in der Bildschirmmitte statt als kleine Leiste unten.',
      'APK-Update-Hinweis ergänzt, dass die neue APK-Version für einen reibungslosen Ablauf benötigt wird.',
    ],
  },
  {
    version: '2.7.4',
    date: '16.12.2026',
    title: 'Zentriertes APK-Update-Popup',
    highlights: [
      'APK-Updates werden jetzt als zentrales, abgedunkeltes Popup in der Bildschirmmitte angezeigt, sodass neue Android-Versionen nicht mehr übersehen werden.',
      'Tippen außerhalb oder Zurück schließt das Fenster nicht versehentlich; „Später erinnern“ blendet den Hinweis nur für die aktuelle Sitzung aus.',
    ],
  },
  {
    version: '2.7.3',
    date: '16.12.2026',
    title: 'Automatische Update-Prüfung bei jedem Öffnen',
    highlights: [
      'Prüft jetzt bei jedem Öffnen und beim Zurückkehren aus dem Hintergrund automatisch auf neue Web- (OTA) und Android-APK-Updates.',
      'Verhindert doppelte gleichzeitige Update-Downloads bei schnellem App-Wechsel.',
    ],
  },
  {
    version: '2.7.2',
    date: '15.12.2026',
    title: 'Automatische Android-APK-Update-Prüfung über App-Hub',
    highlights: [
      'Prüft beim App-Start (max. 1× täglich) sowie manuell in den Einstellungen automatisch, ob eine neuere signierte Android-APK über App-Hub bereitsteht.',
      'Zeigt ein dezentes Material-3-Update-Banner und öffnet mit einem Tipp den direkten Download über den Systembrowser – inklusive Anzeige der installierten APK-Version.',
    ],
  },
  {
    version: '2.7.1',
    date: '15.12.2026',
    title: 'Stabileres Aufwachen aus dem Hintergrund & zuverlässige Push-Erinnerungen',
    highlights: [
      'Aufgabenseite reagiert nach Rückkehr aus dem Hintergrund sofort ohne Hänger: optimistische Sofort-Updates beim Abhaken, sauber wiederverwendetes Audio-Feedback und automatisches Reset hängender Konfetti-, Touch- und Modal-Zustände.',
      'Flüssigere Performance durch Memoizing der Aufgabenkarten, Streak-/Konstanz-Berechnungen sowie gedrosselte Native-/Firestore-Synchronisation beim App-Wechsel.',
      'Tägliche Push-Erinnerungen (Cron & Einkaufsliste) bereinigen abgelaufene Geräte-Tokens automatisch und brechen nicht mehr durch einzelne alte Tokens ab.',
    ],
  },
  {
    version: '2.7.0',
    date: '15.12.2026',
    title: 'Zeiten & Erinnerungen für Aufgaben und Unteraufgaben',
    highlights: [
      'Optionale Fälligkeitszeiten: Aufgaben und einzelne Unteraufgaben können jetzt auf Wunsch eine Uhrzeit („bis HH:mm“) bekommen – direkt im überarbeiteten Aufgaben-Editor oder per Uhr-Icon in der Schnelleingabe.',
      '2× Erinnerung vorher: Vor Ablauf einer Aufgabe oder Unteraufgabe wirst du automatisch zweimal benachrichtigt (Standard: 1 Std. & 15 Min. vorher, flexibel anpassbar oder deaktivierbar) – lokal und 100 % offlinefähig unter Android und im Web.',
      'Schicker Überblick: Dezente Zeit-Badges direkt auf Aufgabenkarten, im kompakten Widget und neben zeitgesteuerten Unterpunkten.',
    ],
  },
  {
    version: '2.6.0',
    date: '13.12.2026',
    title: 'Abschluss-Bewertung, neues Buch-Design, Cover-Widget & 100 % Offline',
    highlights: [
      'Automatisches Abschluss-Popup: Sobald ein Buch beendet ist (manuell oder beim Erreichen der letzten Seite im Timer), öffnet sich direkt das Fenster für 1–10-Sterne-Bewertung, Kommentar/Fazit und Lese-Statistiken.',
      'Neues Design für „Buch bearbeiten“ & einheitliche Buch-Info: Tippen auf jedes Buch (in Bücher-Liste und Map) öffnet die neue Detailansicht mit Lesezeit, Tempo (Seiten/h), Sessions/Lesetagen, Prognose und bearbeitbarem Lese-Verlauf.',
      'Minimalistisches Lese-Timer-Widget: Zeigt großflächig nur das Cover deines aktuellsten Buchs ohne störende Pfeile oder Buchtitel.',
      'Echter 100-%-Offline-Modus: Cover werden auf Android lokal gecacht, PWA-Caching für Cover & Fonts ergänzt, laufender Lese-Timer übersteht App-Neustarts und Änderungen speichern sofort ohne Netzwerkhänger.',
    ],
  },
  {
    version: '2.5.2',
    date: '29.11.2026',
    title: 'Lese-Verlauf pro Buch & Bewertung weiter oben',
    highlights: [
      'Neuer einklappbarer „Lese-Verlauf“ im Buch-Detail der Map: alle Lese-Einträge der Ausgabe mit Datum, Minuten, gelesenen Seiten und „bis Seite“ – per Stift bearbeitbar oder löschbar.',
      'Bewertung & Fazit stehen jetzt direkt unter dem Buchtitel, damit man sie schneller findet.',
    ],
  },
  {
    version: '2.5.1',
    date: '29.11.2026',
    title: 'Fix: Seitenzahl-Änderung & automatischer Status „Gelesen“',
    highlights: [
      'Behoben: Eine im Stift-Dialog geänderte Seitenzahl (z. B. Leseprobe abgezogen) wird jetzt auch bei Büchern mit nur einer Sprache sofort angezeigt.',
      'Bücher springen automatisch auf „Gelesen“, sobald die letzte Seite erreicht ist – beim Speichern einer Lese-Session oder wenn die reduzierte Seitenzahl bereits erreicht wurde.',
    ],
  },
  {
    version: '2.5.0',
    date: '23.11.2026',
    title: 'Großes Qualitäts- & Komfort-Update (Suche, SUB, Weiterlesen, Analyse, Einkauf & Backup)',
    highlights: [
      'Unauffällige Schnellsuche unter „Bücher“ und in der „Map“ (durchsucht Titel, Autor, Reihe, Universum, Genres & Tags).',
      'Neuer 3. Buch-Status „Geplant / SUB“ (inkl. einklappbarer SUB-Sektion, dezenter SUB-Anzeige in der Map und 1-Tap-Start zum aktiven Lesen).',
      '1-Tap „Weiterlesen“-Button direkt an aktiven Büchern: springt sofort in den Timer, wählt Buch & Sprache vor und startet die Stoppuhr.',
      'Erweiterte Lese-Statistiken: Filter nach Genre & Tag, getrennte Ø-Bewertungen pro Sprache (DE vs. EN), Top-Genres & Tags sowie optionale Leseziele (Bücher/Jahr & Minuten/Tag in den Einstellungen).',
      'Einkaufsliste & Komfort: Kompakter −/+-Mengenzähler direkt am Artikel, „Erledigte leeren“-Button, saubere Bestätigungs-Dialoge, ruhigere Kopfzeile (Abmelden im Profil), 1-Tap JSON-Backup in den Einstellungen und schnellerer App-Start durch Code-Splitting.',
    ],
  },
  {
    version: '2.4.3',
    date: '21.11.2026',
    title: 'Fix: Eingefrorene Bedienung nach Rückkehr aus dem Hintergrund',
    highlights: [
      'OTA-Updates laden die WebView nicht mehr heimlich im pausierten Hintergrund neu (erst bei „Jetzt laden“ oder sauberem Neustart) — verhindert den bekannten Android-WebView-Touch-Freeze nach dem Zurückkehren.',
      'Automatisches Resume-Recovery beim Zurückkehren in die App: gibt hängen gebliebene Touch-/Drag-Gesten, unsichtbare Modal-Overlays und Fokus-Sperren sofort wieder frei.',
      'Aufgaben bleiben jetzt auch bei kurzem Offline-/Doze-Status immer bedienbar und der Online-Status synchronisiert sich beim Aufwachen automatisch neu.',
    ],
  },
  {
    version: '2.4.2',
    date: '20.11.2026',
    title: 'Themen-Tags für Bücher (Magie, Drachen, Schwertkampf, Moderne & mehr)',
    highlights: [
      'Neue unauffällige Themen-Tags pro Buch: Magie, Drachen, Schwertkampf, Moderne, Fae, Akademie, Mittelalter, Enemies to Lovers, Found Family, Royals, Hexen, Vampire u. v. m. — per 1-Tap-Schnellauswahl oder frei eintippbar (beim Bearbeiten & im Map-Detail).',
      'Kombinierte Erkennung + Filterung: Klare Themen-Tags werden im Hintergrund leise aus den APIs mitvorbefüllt (manuelle Auswahl bleibt immer erhalten) und lassen sich über das dezente Filter-Icon unter „Bücher“ und in der „Map“ filtern.',
    ],
  },
  {
    version: '2.4.1',
    date: '20.11.2026',
    title: 'Automatische Genre-Erkennung im Hintergrund (inkl. Open Library)',
    highlights: [
      'Vollautomatische Genre-Erkennung im Hintergrund: Alle bestehenden und neuen Bücher ohne Kategorie werden jetzt still im Hintergrund über Open Library (`subject`-Tags), Apple Books und Google Books (inkl. Beschreibung) klassifiziert.',
      'Treffsicherere Erkennung u. a. für Romantasy vs. Fantasy, Romance, Dystopie, Thriller, Krimi & Sci-Fi — manuelle Änderungen werden niemals überschrieben.',
    ],
  },
  {
    version: '2.4.0',
    date: '20.11.2026',
    title: 'Getrennte Sprach-Bewertungen, differenziertes Tracking, Map-Vordergrund & dezente Genres',
    highlights: [
      'Getrennte Bewertungen & Fazits pro Sprache: Mehrsprachige Bücher können jetzt für Deutsch und Englisch unabhängig mit 1–10 Sternen und eigenem Fazit bewertet werden (im Bearbeiten-Dialog, beim Abschließen & im Map-Detail).',
      'Differenzierte Einträge pro Sprache: Unter „Bücher“ und im Timer bekommt jede Sprache eines mehrsprachigen Buchs ihren eigenen Eintrag mit eigenem Cover, eigener optionaler Seitenzahl, separatem Fortschrittsbalken und unabhängigem Abschluss-Status.',
      'Vorderes Cover auf der Map wählbar: Bei Doppelausgaben lässt sich im Map-Detail per 1-Tap (⇄ / „Vorne anzeigen“) festlegen, welche Sprache auf der Map vorne steht.',
      'Unauffällige Buch-Kategorien / Genres: Im Hintergrund können Genres wie Romantasy, Fantasy, Sci-Fi, Thriller etc. hinterlegt werden (inkl. leisem Auto-Fill bei der Buchsuche) — zum ruhigen Sortieren & Filtern über das dezente Filter-Symbol ohne überladene Badges.',
    ],
  },
  {
    version: '2.3.0',
    date: '20.11.2026',
    title: 'Eigene Cover & Status pro Sprache + deutlichere Doppelausgaben',
    highlights: [
      'Pflicht-Cover für Englisch & jede weitere Sprache: Beim Hinzufügen von Englisch oder einer zweiten Sprache öffnet sich direkt die Cover-Auswahl (inkl. englischer Suche über Apple Books US/GB & Google Books).',
      'Eigener Abschluss-Status pro Sprache: Eine neu hinzugefügte Sprache startet automatisch als aktiv (nicht abgeschlossen) — das Buch erscheint wieder unter „Aktive Bücher“ & im Timer und zeigt auf der Map 1/2 ✓ statt komplett abgeschlossen.',
      'Deutlicheres Hintereinander-Stehen in der Map: Beide Cover stehen jetzt klar versetzt und leicht gefächert hintereinander (mit tiefem Schatten & Sprach-Flagge auf dem hinteren Cover) — sowohl im Cover-Regal als auch in der 2D-Map.',
    ],
  },
  {
    version: '2.2.0',
    date: '20.11.2026',
    title: 'Sprachen im Lesebereich & Mehrsprachige Bücher auf der Map',
    highlights: [
      'Sprachauswahl (🇩🇪 Deutsch, 🇬🇧 Englisch & optional weitere) für Bücher — Mehrfachauswahl möglich, direkt beim Hinzufügen/Bearbeiten, beim Abschließen oder per 1-Tap im Map-Detail.',
      'Doppelausgaben-Look in der Map: Bücher, die du auf beiden Sprachen gelesen hast (als ein Eintrag mit DE + EN oder als getrennte Ausgaben desselben Bandes), erscheinen als gestapelte Doppelausgabe mit 🇩🇪·🇬🇧-Badge im Cover-Regal & in der 2D-Map (inkl. Ausgaben-Switcher im Detail-Modal).',
      'Sprachfilter in Bücher & Map sowie neue Sprachen-Übersicht & Sprachfilter (Seiten, Zeit & Tempo S/h für DE vs. EN) in der Lese-Statistik.',
    ],
  },
  {
    version: '2.1.2',
    date: '20.11.2026',
    title: 'Sauberere Bottom-Navigation ohne graues Rechteck',
    highlights: [
      'Der rechteckige graue Tap-/Ripple-Hintergrund auf den Buttons in der unteren Navigationsleiste wurde entfernt — beim Antippen reagiert jetzt nur noch sauber die abgerundete Icon-Pille.',
    ],
  },
  {
    version: '2.1.1',
    date: '20.11.2026',
    title: 'Bewertungs-Badge direkt auf Buchcovern',
    highlights: [
      'Buchbewertungen (★ 1–10) werden jetzt direkt als kleines goldenes Badge unten rechts auf den Buchcovern im Regal und in der Bücherliste angezeigt.',
    ],
  },
  {
    version: '2.1.0',
    date: '20.11.2026',
    title: 'Schnell-Chips, Buch-Auto-Fill & 1–10 Bewertung',
    highlights: [
      'Einkaufsliste: Neue „Häufig gekauft“-Schnell-Chips für deine bis zu 8 meistgekauften Artikel zum 1-Tap-Hinzufügen.',
      'Bücher Auto-Fill: Beim Suchen eines Buchs werden jetzt neben dem Cover automatisch auch Autor & Gesamtseiten übernommen.',
      'Bewertung & Notizen: Optional 1–10 Sterne und ein kurzes Fazit oder Lieblingszitat — direkt beim Bearbeiten, beim Abschließen oder im Cover-Regal-Detail.',
    ],
  },
  {
    version: '2.0.5',
    date: '20.11.2026',
    title: 'Offline-Hinweis aktualisiert',
    highlights: [
      'Der veraltete rote Offline-Fehlerbanner auf der Aufgabenseite wurde durch einen dezenten Hinweis ersetzt, dass Änderungen lokal gespeichert und später automatisch synchronisiert werden.',
    ],
  },
  {
    version: '2.0.4',
    date: '19.11.2026',
    title: 'Kompaktes 2×2 Lese-Timer-Widget',
    highlights: [
      'Das Lese-Timer-Widget ist jetzt standardmäßig halb so breit (2×2) mit kompaktem Layout für Buchauswahl, Timer und Start/Pause/Stopp.',
    ],
  },
  {
    version: '2.0.3',
    date: '19.11.2026',
    title: 'Update-Verlauf (Changelog)',
    highlights: [
      'Neuer Update-Verlauf in den Einstellungen — zeigt jederzeit übersichtlich alle Änderungen pro Version.',
      'Die Benachrichtigungsglocke übernimmt ab sofort automatisch die aktuellen Update-Highlights.',
    ],
  },
  {
    version: '2.0.2',
    date: '19.11.2026',
    title: 'Offline-first OTA Live-Updates',
    highlights: [
      'Automatische Over-the-Air-Updates mit SHA-256-Prüfsumme — neue Features landen ohne APK-Neuinstallation direkt in der App.',
      'Manueller „Nach Updates suchen“-Button mit Statusanzeige in den Einstellungen.',
    ],
  },
  {
    version: '2.0.0',
    date: '19.11.2026',
    title: 'Google-One-Redesign, Widgets & neues Lese-Abteil',
    highlights: [
      'Einheitliches, modernes Google-One-Design (Dark & Light) in der gesamten App.',
      '2-Spalten-Ansicht für Aufgaben (in den Einstellungen wählbar) inkl. sauberem Detail-Modal.',
      'Komplett überarbeitetes Lese-Abteil: automatische Buchcover (Apple Books, Open Library & Google Books), Cover-Regale für Universen & Reihen, 12-Wochen-Heatmap, Lese-Streaks und Top-Bücher-Ranking.',
      'Native Android-App mit Lese-Timer-Widget, Lockscreen-Live-Timer (ohne Musik zu unterbrechen) und kompaktem Aufgaben-Widget.',
    ],
  },
  {
    version: '1.1.6',
    date: '10.10.2026',
    title: 'Einkaufsliste & Stabilität',
    highlights: [
      'Fehler beim Hinzufügen von Artikeln in der Einkaufsliste (grauer Kasten) behoben.',
    ],
  },
];
