# Phase 6C.1 – Isoliertes IDB-Katalogwechsel-Labor

Eigenständige, offline lauffähige Samsung-TV-Web-App für einen begrenzten A/B-
Vergleich vollständiger Katalogwechsel. Das Labor gehört nicht zu StreamX und
beweist weder eine getrennte Speicherquote noch die Ursache oder Lösung eines
Produktionsfehlers.

## Isolation

- Paketwurzel ist ausschließlich `app/`. Hosttests und diese Dokumentation liegen
  außerhalb davon. Das bestehende Release-Manifest und dessen Allowlist bleiben
  unverändert; `scripts/prepare-release.js` nimmt keine `labs/`-Dateien auf.
- Widget `http://streamx-lab.invalid/phase-6c1-idb-ab/widget`, App-ID
  `Sx6C1ABLab.Main`, Paket-ID `Sx6C1ABLab`, Profil `tv-samsung`,
  `required_version="4.0"`. Keine zusätzlichen Privilegien.
- Feste Datenbank-Allowlist in `app/core.js`: `sx6c1ab-control-v1`,
  `sx6c1ab-mono-v1`, `sx6c1ab-slot-a-v1`, `sx6c1ab-slot-b-v1`. Kein Öffnen,
  Löschen oder Enumerieren anderer Datenbanken. Eine eigene Kontroll-DB hält
  den Eigentumsmarker, aktiven/inaktiven Zeiger, Neustartnachweis und begrenzte
  Messwerte. Beim App-Start wird keine Datenbank geöffnet.
- Eine ausdrücklich gewählte Bestandsprüfung öffnet ausschließlich die drei
  festen Katalognamen und liest die vollständige, kleine Testinventur; nicht
  vorhandene Labordatenbanken können dabei mit leerem Laborschema angelegt
  werden. Der kontrollierte Datenbestand wird vor jedem Versuch mit Zeigern,
  Datensatz- und Metadateninventur abgeglichen. Fremde/verwaiste Daten sperren
  den Lauf; es gibt keine automatische Reparatur.
- Keine Netzwerkanfragen, externen Bibliotheken, Playlist-Konfiguration,
  Zugangsdaten, AVPlay-Verwendung oder produktiven StreamX-IDs. URLs in den
  Testzeilen sind ausschließlich `synthetic://`-Bezeichner.

## Datensatzvertrag und Grenzen

Der Prüfkatalog verwendet den Datensatzvertrag aus StreamX 1.4.2
(`c70a72e73919a32a74184daaa03f3127af0792a0`): Formatversion 1, Felder für
Typ, ID, Name, Gruppe, Logo, URL, Sequenz und Duplikatindex sowie abgeleitete
`stableId`, `groupId`, `searchName` und `searchGroup`. Die Labordaten werden
auch gegen `js/catalog.js` geprüft. Die Katalog-Stores und Indizes entsprechen
`catalogMeta`/`catalogEntries`/`appState` aus `js/idb-store.js`; zusätzlich hat
jede Katalog-DB einen nicht löschbaren Laboreigentumsmarker. Die unabhängige
Kontroll-DB enthält nur Laborsteuerung und Messwerte. Jede Abweichung von
produktiver Synchronisierung: kein M3U-Parser, keine Providerdaten, kein
Playlist-URL-Commit, keine AVPlay-Wiedergabe und kein Produktivcode.

Deterministische Kataloge enthalten Live TV, Filme und Serien mit Gruppen,
Indexfeldern und stabilen Reihenfolgen. A und B verwenden dieselben Nutzdaten;
Katalog-IDs unterscheiden sich notwendigerweise. Beim Wechsel ändert der
synthetische Titel/Bezeichner deterministisch zwischen Bestand und Kandidat,
damit vermischte Generationen erkennbar werden.

- Standard 30 Datensätze, Stufen 30/60/120/240; Maximum 240 je vollständigem
  Katalog, Schreibtransaktionen mit höchstens 10 Datensätzen.
- Höchstens 1 MiB **logische Schätzung** für beide gleichzeitig gehaltenen
  Generationen plus 32 KiB reservierte Kontroll-/Messwertkosten. Geschätzt
  werden serialisierte JavaScript-Zeichen als 2 Byte sowie Labormetadaten.
  IndexedDB-Overhead, native Quote, RAM, Flash-Nutzung und physische Freigabe
  sind unbekannt. Die Reserve ist eine Schutzgrenze, keine Messung.
- Maximal 60 Sekunden je Engine-Aktion. Kein automatischer Retry. Fehler,
  Abbruch, Timeout, blockiertes Öffnen oder unklarer Zustand stoppen die Aktion;
  ein ausstehender Schreibmarker oder gesperrter Zustand blockiert weitere
  Schreib-/Löschvorgänge.
- Aufräumen löscht nur Datensätze in `catalogMeta` und `catalogEntries` der
  ausdrücklich bestätigten inaktiven Generation. Name-Allowlist, persistenter
  Eigentumsmarker, Restartnachweis und Kontrollzeiger werden vor dem Löschen
  geprüft; anschließend wird die logische Leere bestätigt. Es wird keine
  `deleteDatabase()`- oder physische Freigabe behauptet.

## Varianten und Bedienfolge

- **A (Kontrolle):** Beide vollständigen Generationen liegen in
  `sx6c1ab-mono-v1` unter getrennten `catalogId`s.
- **B (Vergleich):** Jede vollständige Generation liegt in einem eigenen,
  gleich strukturierten Slot `sx6c1ab-slot-a-v1` oder `sx6c1ab-slot-b-v1`.
- Kandidat schreiben → Transaktionen abschließen → Daten, Metadaten,
  Vollständigkeit, Medienzählung, Gruppen-/Typ-/Identitätsindizes prüfen →
  Katalogverbindungen schließen/neu öffnen → erst danach Kontrollzeiger
  veröffentlichen. Keine Atomarität zwischen Datenbanken wird vorausgesetzt.
- Zum Beweis eines echten App-Neustarts den sichtbaren Prüfpunkt speichern,
  die App über Tizen Studio/Device Manager vollständig beenden und manuell neu
  starten. „Bestand prüfen“ und danach „Neustart und Vollbestand prüfen“ nutzen.
  Ein DB-Schließen, Seiten-Reload oder Hosttest ist kein TV-Neustartnachweis.
- Nach erfolgreichem Nachweis kann die inaktive Generation explizit bestätigt
  bereinigt werden. Für den Wechsel zwischen A und B zuerst die getestete
  Variante nach Neustart stilllegen, anschließend den nun inaktiven Bestand
  separat bestätigen/bereinigen. Der zweite Austausch innerhalb B wechselt die
  Slotrollen; A/B und B/A sind damit möglich, ohne beide Varianten gleichzeitig
  mit Daten zu füllen.
- „Fehlersimulation“ löst nur im Labor kontrollierte Fehler aus. `Simulierte
  Quota` wird als `SIMULATED_QUOTA`, ein nativer `QuotaExceededError` als
  `NATIVE_QUOTA` angezeigt. Beides stoppt ohne Wiederholung. Fehler nach
  Veröffentlichung sperren weitere Mutationen; nach vollständigem App-Neustart
  kann der aktuell gespeicherte Kontrollzeiger erneut vollständig geprüft
  werden. Die Schreibsimulation stoppt nach einer committed 10er-Batch und
  lässt die unvollständige Kandidatgeneration gesperrt zurück. Fehler während
  Bereinigung können wahlweise vor oder nach der logischen Löschung ausgelöst
  werden; nach Neustart wird geprüft, ob der inaktive Bestand vollständig
  vorhanden oder logisch leer ist. Unvollständige/abweichende Bestände bleiben
  gesperrt.
- Zugriffsmessungen erfassen Öffnen, erste Liste, Gruppe, Seite, eindeutige
  Indexabfrage und Nachbarsender mit je drei Proben. Median, p95 und Werte über
  dem Doppelten des Medians werden nach Variante, Stufe und Phase getrennt angezeigt.
  Eingabeverzögerungen werden im Leerlauf und während Schreibaktionen getrennt
  erfasst; fehlende Proben stehen als offen. Ergebnisse sind
  begrenzt und bleiben in der Kontroll-DB, nicht in den Katalogdaten.
  Zugriffspfade während des Schreibens werden nicht gemessen und bleiben offen.
- Pfeile hoch/runter wechseln den Fokus; links/rechts wechseln bei fokussierter
  Auswahl die Einstellung. Eine Löschbestätigung verfällt bei Fokusverlust.
  Bestandsprüfung liest gespeicherte Messwerte, ohne sie zu überschreiben.

## Build und Hosttests

Nur die Paketwurzel bauen; dadurch gelangen keine Hosttests oder Berichte in das
Webprojekt:

```sh
cd labs/phase-6c1-idb-ab/app
tizen build-web -- .
```

Diese Anweisung baut nur die Web-App. Sie signiert, paketiert, installiert oder
startet nichts. Es wurde kein WGT erstellt oder eingecheckt.

Vom Repository-Hauptverzeichnis aus:

```sh
node --test labs/phase-6c1-idb-ab/tests/host.test.js
node --test labs/phase-6c1-idb-ab/tests/ui.test.js
node --expose-internals labs/phase-6c1-idb-ab/tests/validate.js
python -c "import xml.etree.ElementTree as ET; ET.parse('labs/phase-6c1-idb-ab/app/config.xml')"
node scripts/prepare-release.js --check
```

Hosttests verwenden einen synthetischen Adapter und prüfen die Ablaufsteuerung,
Datensatzvalidierung, Isolation, Obergrenzen, Abbruch-/Fehlerzustände,
Veröffentlichung, Neustartnachweis, inaktive Bereinigung und späte Antworten.
UI-Tests führen die echte `app.js` in einer simulierten DOM-/Speicherumgebung aus.
Sie simulieren weder natives IndexedDB noch TV-Quota, Crash-Verhalten,
TV-Leistung oder physischen Speicher.

## TV-Protokoll / Sicherheitsstopp

Ein späterer TV-Durchlauf braucht eine separate Freigabe, lokales Signierprofil
und ein nicht-produktives Testgerät. Diese Arbeit hat nicht signiert,
installiert oder am TV ausgeführt.

1. Vor dem Start App-ID, Widget-ID, Paket-ID und angezeigte Variante prüfen.
   Nur eine Variante und die 30er Standardstufe pro Versuch verwenden.
2. „Ersten Gesamtkatalog schreiben“, dann „Vollständigen Katalog wechseln“.
   Nach jeder Aktion Anzahl, sichtbaren Status, Lauf-ID und Zeit fotografieren.
   Keine Screenshots mit privaten Daten; das Labor zeigt keine.
3. Neustart-Prüfpunkt sichern, die App wirklich vollständig beenden und neu
   starten. Aktiven und inaktiven Gesamtkatalog erneut prüfen. Erst danach
   inaktive Bereinigung mit zwei bewussten OK-Aktionen bestätigen.
4. Für den Folgetausch die Rollen wechseln. Für A/B dieselbe Stufe und dieselbe
   Aktionfolge verwenden, Reihenfolgen A→B und B→A über getrennte, saubere
   Labordurchläufe gegenprüfen. Keine Kapazitätsgrenze durch Vollschreiben
   suchen.
5. Bei Quota, Blockierung, Abbruch, Zeitlimit, fehlendem Datensatz oder
   unklarem Status sofort stoppen. Nicht erneut schreiben oder löschen. Status,
   Lauf-ID und ausschließlich den Code/Schrittnamen sichern; App vollständig
   schließen und vor jeder Fortsetzung den gespeicherten Zeiger erneut prüfen.

## Entscheidungskriterien und offene Punkte

Bestandene Hosttests belegen nur den Ablauf des Testmodells. Ein bestandener
kleiner TV-Lauf belegt nur diese Last und dieses Gerät. Ein Unterschied zwischen
A und B ist kein Beweis getrennter Quoten. Wiederholte, gepaarte
TV-Verlangsamung gegenüber A verwirft B; zu wenige oder unvollständige Proben
bleiben offen. Natives IndexedDB-Verhalten bei `blocked`, Quota, Prozessabbruch,
Tizen-Fernbedienungsfokus und Messwerte auf dem 2018er Samsung-TV sind noch
nicht geprüft.

Rollbackpunkt vor diesen ausschließlich neuen Labordateien:
`2b42a7935a5c5261185ebe16efb7cb69e822f945`. Der aktuelle isolierte Checkout
enthielt diesen Commit nicht als Vorfahren; er wurde über GitHub als Referenz
identifiziert, aber nicht in einen anderen Branch gemergt. StreamX-Dateien,
Workflows, Produktmanifeste, Releasepakete und andere PR-Branches wurden nicht
geändert.
