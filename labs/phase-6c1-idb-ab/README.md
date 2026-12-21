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
  festen Katalognamen und inventarisiert Datensätze sowie Metadaten in
  höchstens 500-Datensatz-Lese-Transaktionen mit Timer-Yield; nicht vorhandene
  Labordatenbanken können dabei mit leerem Laborschema angelegt werden. Der
  kontrollierte Datenbestand wird vor jedem Versuch mit Zeigern, Datensatz-
  und Metadateninventur abgeglichen. Fremde/verwaiste Daten sperren den Lauf.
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
Die Einträge verteilen sich zyklisch auf höchstens 80 Live-, 80 Film- und
79 Seriengruppen: bei 50.000 Zeilen genau 239 echte Gruppen je Katalog. Kleinere
Stufen enthalten nur tatsächlich belegte Gruppen. Zähler und erste Sequenz der
Gruppenmetadaten entsprechen den erzeugten Einträgen.

Diese Gruppenzuordnung ersetzt die frühere Laborerzeugung. Bereits damit
erzeugte ältere Laborkataloge bestehen die Vollprüfung dieser Fassung nicht;
es gibt keine automatische Migration oder Löschung. Falls solche Testdaten
existieren, müssen sie vor dem Wechsel mit dem alten Laborstand nach dessen
explizitem Neustart-/Bestätigungsverfahren bereinigt werden.

- Standard und Maximum sind 50.000 Datensätze je vollständigem Katalog;
  wählbar sind exakt 30, 60, 120, 240 und 50.000. Damit sind höchstens
  100.000 Einträge über beide gleichzeitig gehaltenen Kataloge möglich.
  Schreibtransaktionen
  enthalten höchstens 100 Datensätze; Erzeugung, Schreiben, Inventur,
  Vollprüfung aller Eintragsindizes, Metadatenprüfung und Löschung laufen in
  gebundenen Batches und geben den UI-Thread dazwischen frei.
- Feste Obergrenze von 384 MiB **logischer Daten-/Index-/Metadaten-Schätzung**
  für beide gleichzeitig gehaltenen Generationen plus 32 KiB Kontrollreserve.
  Die Schätzung verwendet serialisierte Datensätze und erwartete
  Indexschlüssel/Metadaten; sie ist keine Messung des nativen IndexedDB-
  Overheads, der Quote, des RAMs, der Flash-Nutzung oder physischer Freigabe.
  Unbekannte native Grenzen werden nicht abgeleitet.
- Höchstens 10 Minuten je Initialisierung, 15 Minuten je Wechsel,
  Neustartprüfung oder Bereinigung und 3 Minuten je kurzer Steueraktion.
  Jede IDB-Transaktion ist auf 10 Sekunden begrenzt. Kein automatischer Retry.
  Fehler, Abbruch, Zeitlimit, blockiertes Öffnen oder unklarer Commit stoppen
  die Aktion. Abbruchmarken sind aktionsübergreifend eindeutig und werden erst
  nach Rückmeldung der laufenden Speicheroperation entfernt; eine neue Aktion
  übernimmt keinen alten Abbruch. Unklare Commits bleiben gesperrt; bestätigter Teilfortschritt
  wird nur anhand des im selben Katalog-DB-Batch gespeicherten
  Eigentums-/Fortschrittsmarkers und erneuter Inventur als Kandidat eingestuft,
  nie als aktiver Bestand.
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
- Kandidat fortlaufend generieren und in bounded Schreibtransaktionen speichern
  → danach Einträge sequenziell gegen den Generator, Metadaten und
  Typ-/Gruppen-/Identitäts-/Gruppenreihenfolge-Indizes in paged Cursorläufen
  prüfen → Verbindungen schließen/neu öffnen → erst danach Kontrollzeiger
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
  `NATIVE_QUOTA` angezeigt. Der Hauptstatus behält den ursprünglichen Fehler
  auch bei Fehlern der Messwertspeicherung oder Bestandsprüfung sichtbar. Bei
  Quota nennt er Variante, Stufe, letzte gemeldete Phase und den gelesenen,
  noch nicht vollverifizierten Kandidatenmarker-Fortschritt oder dessen
  fehlende Verfügbarkeit. Beides stoppt ohne Wiederholung. Fehler nach
  Veröffentlichung sperren weitere Mutationen. Bei einem ausstehenden
  Schreibmarker wird nach einem vollständigen App-Neustart zuerst der bisherige
  aktive Katalog vollständig geprüft. Eine unvollständige Kandidatgeneration
  wird nur nach Eigentums-/Zielprüfung, erneutem Inventar und erfolgreichem
  Readback des atomar mit den Batches gespeicherten Fortschrittsmarkers als
  separat bestätigbare Bereinigung angeboten; sie wird nie aktiviert. Fehlt
  der Kandidatenmarker nach einem Fehler vor dem ersten Batch, kann nach
  vollständigem Neustart und doppelter Bestätigung ausschließlich der leere
  Kontrollzustand freigegeben werden: Eigentümer und Ziel werden geprüft,
  Inventur und gegebenenfalls Vollprüfung des aktiven Katalogs wiederholt,
  Marker und Leere erneut gelesen und der Kontrollzustand nur bei unverändertem
  Vergleich gelöscht. Es werden dabei keine Katalogdaten gelöscht. Bei
  abweichendem oder mehrdeutigem Inventar bleibt der Zustand gesperrt.
  Fehler während Bereinigung können wahlweise vor oder nach der logischen
  Löschung ausgelöst werden. Ein vollständig vorhandenes Ziel kann nach
  Eigentums-/Ziel-/Inventarprüfung und Readback erneut explizit bestätigt
  werden; ein vollständig leeres Ziel wird nach Inventar-/Aktivprüfung
  bereinigt. **Ein nach einem abgebrochenen Lösch-Batch nur teilweise
  vorhandenes Ziel bleibt dauerhaft gesperrt:** Es gibt keinen automatischen
  Fortsetzungs- oder Wiederholungsversuch, weil bereits entfernte Datensätze
  keinen vollständigen Readback mehr erlauben. Der aktive Bestand bleibt dabei
  unangetastet. Dieser Laborstand enthält absichtlich keinen Resetpfad; eine
  Auflösung braucht eine separat entwickelte und geprüfte Recovery-Änderung.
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
Datensatzvalidierung, 50.000 + 50.000 Datensätze, Obergrenzen, 1.300er
Teilfortschritt bei Quota, sichere Wiederherstellung/Bereinigung, späte Fehler
und Commit-unsichere Zustände.
UI-Tests führen die echte `app.js` in einer simulierten DOM-/Speicherumgebung aus.
Für echte Browser-IndexedDB die lokale `tests/browser.html` über HTTP auf
`localhost` in Chromium öffnen. Der Test schreibt 50.000 + 50.000 Datensätze,
prüft die Indizes und injiziert nach 1.300 erfolgreichen `put()`-Aufrufen einen
synthetischen nativen `QuotaExceededError`; er misst keine reale Browser- oder
TV-Quote. Host-/Browser-Tests beweisen weder Prozessabbruch noch TV-Leistung,
native Quota-Grenzen oder physischen Speicher.

## TV-Protokoll / Sicherheitsstopp

Ein späterer TV-Durchlauf braucht eine separate Freigabe, lokales Signierprofil
und ein nicht-produktives Testgerät. Diese Arbeit hat nicht signiert,
installiert oder am TV ausgeführt.

1. Vor dem Start App-ID, Widget-ID, Paket-ID und angezeigte Variante prüfen.
   Nur eine Variante und die 50.000er Standardstufe pro Versuch verwenden.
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
