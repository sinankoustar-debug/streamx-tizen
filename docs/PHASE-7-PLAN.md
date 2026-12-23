# Phase 7.0 – Bestandsaufnahme und Arbeitsplan

Stand der Bestandsaufnahme: PR #85, Branch
`feature/1.4.3-streamx-catalog`, Quell-SHA
`b10165b7c05ed3a8812e026739193ec900e32e59`; Basis
`chore/phase-6a-tv-acceptance-1.4.2` bei
`2b42a7935a5c5261185ebe16efb7cb69e822f945`. Der neue Plan ist eine
Dokumentationsänderung über diesem Stand. Die Phase-2-Issues nennen dagegen
den historischen Stand `16763e1d`; ihre alten Branch- und PR-Vorgaben sind
kein Nachweis, dass ihr Inhalt auf PR #85 fehlt. Es wird kein zusätzlicher PR
erstellt. Issue-Status ist kein Integrationsnachweis.

**Nur 7.0 ist beauftragt.** Die folgenden Pakete sind Vorschläge zur
gesonderten Prüfung, keine Implementierungsfreigabe. Statusbegriffe:
*integriert* = Quelle/Test im untersuchten Checkout vorhanden;
*Hostbeleg* = Modell-/Stub-Test, kein TV-Beweis; *offen* = nicht nachgewiesen;
*reproduzierbare Einschränkung* ist nicht automatisch ein Fehler.

## Abgleich der Issues

| Auftrag | Tatsächlicher Integrationsstand und Beleg | Offen |
| --- | --- | --- |
| [#26](https://github.com/sinankoustar-debug/streamx-tizen/issues/26) Bestandsaudit | [Phase-6D-Abschluss](PHASE-6D-TRANSFER-AUDIT.md#phase-6d--abschließender-status-und-übergabevorschlag) ordnet F01–F11 Host-/TV-Belegen zu; dieser Plan aktualisiert die Funktionsbereiche. Die im historischen Issue genannte Datei `STREAMX-PHASE-2-COMPLETION-PLAN.md` ist im aktuellen Checkout nicht vorhanden. | Kein pauschaler Abschluss alter Issues und keine Übertragung früherer TV-Abnahmen auf 1.4.3. |
| [#28](https://github.com/sinankoustar-debug/streamx-tizen/issues/28) Navigation/Suche/Fokus | [Issue-28-Bericht](STREAMX-ISSUE-28-NAVIGATION-REPORT.md#reproduction-and-fix) dokumentiert frühere reproduzierte Markerfehler und Fix. [`navigation-paging.test.js`](../tests/navigation-paging.test.js) prüft recycelten Fokus, Filter, veraltete Antworten und beide Richtungen an 49/50/51 und 99/100/101; [`streamx-transfer.test.js`](../tests/streamx-transfer.test.js) prüft F01/F02. | Auf diesem Stand kein weiterer reproduzierter Navigationsdefekt belegt; ob der frühere intermittierende TV-Marker denselben Grund hatte, ist unbekannt. F01/F02/F06/F09 auf 1.4.3 offen. |
| [#29](https://github.com/sinankoustar-debug/streamx-tizen/issues/29) Playback/Resume | [Issue-29-Bericht](STREAMX-ISSUE-29-PLAYBACK-REPORT.md#demonstrated-defects-and-changes) dokumentiert drei behobene Hostdefekte. [`playback-session.test.js`](../tests/playback-session.test.js) prüft u. a. gleichen Owner ohne Reopen, Pause, nicht suchfähige Medien, späte Seek-Callbacks und Resume; [`avplay.test.js`](../tests/avplay.test.js) prüft Owner und Retry. | Kein weiterer aktueller funktionaler Defekt nachgewiesen; nativer AVPlay, F03 und tatsächliches Verhalten am TV bleiben offen. |
| [#30](https://github.com/sinankoustar-debug/streamx-tizen/issues/30) Serien/Lesen | [`series-browser.js`](../js/series-browser.js) und [`series-progressive.test.js`](../tests/series-progressive.test.js) bieten bereits vorläufige Titelseiten, begrenzte Reads, Abbruch und Generation-Fencing. Der [Issue-30-Bericht](STREAMX-ISSUE-30-SERIES-PERFORMANCE-REPORT.md) dokumentiert außerdem begrenzte Stale-Recovery. | Hierarchie/Restore warten auf vollständigen Index; das ist reproduzierbar und schützt Vollständigkeit. Keine tatsächliche aktuelle App-/TV-Latenz oder sicher gleichwertige schnellere Hierarchie nachgewiesen. |

Die [1.4.2-TV-Abnahme](STREAMX-1.4.2-TV-ACCEPTANCE.md) ist Geräte-Evidenz
für ihren eigenen Stand, nicht für diesen Kandidaten. Der 2k-Chromium-App-Smoke
verwendet native IndexedDB und AVPlay-Stubs, keine echte Wiedergabe. Die
Repository-Benchmarks sind keine App-UI- oder TV-Messung.

Für diese Bestandsaufnahme auf `b10165b`: lokal Node `v24.22.1`,
`node --test --test-concurrency=1 tests/navigation-paging.test.js tests/avplay.test.js tests/playback-session.test.js tests/series-startup.test.js tests/series-progressive.test.js`
vom Repositorywurzelverzeichnis: **211 bestanden, 0 fehlgeschlagen,
0 übersprungen**. Die Tests simulieren Gerät und/oder Speicher; sie ersetzen
keine physische Abnahme. Auf dem Produktstand `21a7037` war
[CI 51451335960](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/51451335960)
Versuch 2 mit drei Jobs erfolgreich. Der Dokumentationsstand `b10165b` hatte
bei Prüfung [PR-Lauf 51454612353](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/51454612353)
`action_required` und 0 Jobs; nicht als grün interpretieren.

## Priorisierte reproduzierbare Grenzen und Beweislücken

1. **P1 – Serienhierarchie wartet vollständig (nachgewiesenes Verhalten,
   kein nachgewiesener Defekt).** In
   [`series-progressive.test.js:109–115`](../tests/series-progressive.test.js)
   einen vorläufigen Titel aus verschachtelten synthetischen Folgen öffnen:
   Nach drei weiteren 250er-Leseschritten bleibt die Staffelabfrage offen;
   erst nach vollständigem Scan kommen beide Staffeln mit den späten Folgen.
   Das ist eine aktuelle, reproduzierbare funktionale Wartebedingung. Ein
   vorzeitiges Öffnen ohne Vollständigkeitsnachweis könnte Folgen verlieren.
   Wie stark dies am TV stört, ist unbekannt.
2. **P2 – spärliche Seriensuche (nachgewiesenes Verhalten).**
   [`series-progressive.test.js:94–106`](../tests/series-progressive.test.js)
   zeigt eine erst am Ende gefundene Übereinstimmung und einen frühen Treffer
   nach begrenzter Wartezeit; ein endgültig leeres Ergebnis darf erst nach
   vollständigem Scan erscheinen. Dies betrifft den Series-Browser-Test;
   daraus keine gemessene End-to-End-App-Latenz oder einen Defekt ableiten.
3. **P3 – Navigation und Playback (nicht reproduziert auf aktuellem
   Stand).** Frühere Marker-/Resume-Fehler sind mit Regressionen abgedeckt.
   Offene physische Symptome sind keine hinreichende Grundlage für einen
   erneuten Fix. F01/F02/F03/F09 bleiben als konkrete Geräteprüffälle erhalten.

## Kleine Pakete für spätere gesonderte Beauftragung

### 7.1 Navigation und Suche

- **7.1a – Reproduktionsabgleich:** F01/F02 und den historischen
  Suchgruppenmarker mit synthetischen Daten und bestehenden Tests prüfen;
  exakte Eingaben, Fokus/aktiven Filter, erwartetes und tatsächliches Ergebnis
  sowie SHA festhalten. Nur bei reproduziertem Fehler 7.1b beauftragen.
- **7.1b – kleinster Fix:** nur den belegten Pfad ändern, mit Regressionen
  für logischen Fokus, Filter, verzögerte Antworten, gehaltene Tasten und
  beidseitige Grenzen 49/50/51 und 99/100/101; kein automatischer Retune.
  Akzeptanz: neue Regression scheitert vor dem Fix und besteht danach; alte
  gezielte Tests und 7.4 bestehen. Abhängigkeit: 7.1a, Freigabe und
  Abstimmung gemeinsamer `app.js`-Änderungen.

### 7.2 Playback und Resume

- **7.2a – Reproduktionsabgleich:** F03 sowie fortgesetzte Live-Wiedergabe,
  Pauseabsicht und Resume/Restart anhand bestehender Stubfälle und konkreter
  Beobachtungen eingrenzen; kein realer AVPlay-Erfolg aus dem Stub folgern.
- **7.2b – nur bei belegter Lücke:** kleinste Regression und Korrektur für
  den betreffenden Zustandsübergang. Akzeptanz: ein nativer Owner, begrenzter
  Retry, keine Ausführung veralteter Prepare-/Seek-Antworten, kein Reopen beim
  bloßen Navigieren, unveränderte unabhängige Resume-History; gezielte Tests
  und 7.4 grün. Abhängigkeit: 7.2a und Freigabe; keine HTML5-Alternative.

### 7.3 Serien

- **7.3a – Wartebedingung bewerten:** vorhandene manuell gesteuerte Regression
  zu Titelseite und Hierarchie als reproduzierbare Basis nutzen; Anforderungen
  für vollständige Staffeln/Folgen, Reihenfolge, Wiederherstellung und späte
  Fehler vor jeder Alternative festlegen. Kein neuer Mess-Harness, keine
  6D.3b-Wiederaufnahme.
- **7.3b – optionale Alternative nur nach Freigabe und Nachweis:** falls ein
  konkreter Bedarf besteht, begrenzte, nachweislich vollständige
  titelbezogene Ergebnisse untersuchen; sonst bestehendes Warten behalten.
  Akzeptanz: verschachtelte/späte Folgen, 0/1/49/50/51/100/101,
  Sparse-Suche, kein falsches Leer-/Endergebnis, Abbruch, Fehler, veraltete
  Generation, Fokus und Restore abgedeckt; jede publizierte Hierarchie ist
  vollständig. Audit, Fencing und bestehende Batchgrenzen bleiben erhalten.
  Abhängigkeit: 7.3a, Sicherheitsnachweis, separate Freigabe und 7.4.

### 7.4 Integration vor einer späteren TV-Abnahme

Nach gegebenenfalls separat genehmigten Paketen zusammenhängende
Hostregressionen für Navigation/Suche, Playback/Resume, Serien, Startup,
Katalogwechsel und Fehlerpfade auf demselben SHA ausführen; ES5, Offline,
Manifest und bestehende CI-Validierung einschließen. Akzeptanz: alle
erforderlichen Checks bestanden oder jede Abweichung ausdrücklich offen,
keine Regression von F01–F11 und keine privaten Daten in Fixtures/Logs.
Automatisierung ersetzt keine Geräteabnahme. Erst nach unabhängiger
Betreiberentscheidung einen getrennten, datenerhaltenden TV-Plan für Remote,
Kaltstart, Suche, Serienhierarchie, echtes AVPlay, Quota, Neustart und
Katalogwechsel erstellen; bis dahin keine Geräteaktion.

## Unveränderte Leitplanken

Keine Produktänderung in 7.0, kein 6D.3b-Harness oder neuer Benchmark. ES5,
Tizen 4.0, App-/Paket-ID, Profil und bestehende M3U-Unterstützung bleiben
erhalten; keine neue Abhängigkeit, kein EPG, kein Schema-/Privilegwechsel.
Aktiver Katalog, gespeicherte Quelle, Einstellungen und unabhängige
Resume-History bleiben geschützt; kein automatischer Reset/Neuimport.
Kandidatenvollprüfung, atomarer Publish-Recheck, Fencing und explizite
Löschbestätigung bleiben bestehen. Reale Quota und Crashbeständigkeit sind
unbekannt; die Freigabe bleibt gesperrt. Kein TV, Merge oder Release im
Rahmen dieser Bestandsaufnahme. Quell-Rückweg vor Installation ist der
unveränderte Basisbranch, keine Gerätedatensicherung.

## 7.3a – Architekturentscheidung zur Serien-Wartebedingung

Untersuchter Stand `65143429144089fb532fae676e7f3243aeaeed37`. Die obige
Aussage „Nur 7.0 ist beauftragt“ beschreibt den damaligen Stand; inzwischen
ist **auch diese Bewertung 7.3a** beauftragt, nicht jedoch 7.3b.

### Daten, Identität und bisherige Garantien

- [`idb-store.js:50–56`](../js/idb-store.js) definiert `byType`
  `(catalogId,type,sequence)`, `byGroup`
  `(catalogId,type,groupId,sequence)` und `byIdentity`
  `(catalogId,stableId)`. Keiner dieser Indizes enthält den abgeleiteten
  Serientitel oder Staffel-/Folgenzahlen. `byIdentity` identifiziert einzelne
  Einträge, nicht alle Folgen eines Titels. M3U-Klassifikation und
  Titelableitung sind getrennt: [`m3u-parser.js`](../js/m3u-parser.js)
  klassifiziert den Bereich, [`series-browser.js:6–12`](../js/series-browser.js)
  erkennt genau ein Episodenmuster und normalisiert den Titel; nicht erkannte
  oder mehrdeutige Einträge bleiben einzeln abspielbare `direct`-Einträge.
- Der laufende Index aggregiert nach `groupId + '|' + info.key` in
  Katalogreihenfolge; erster Treffer bestimmt Titelposition und Referenz.
  Pro Scan werden bis zu 250 Einträge angefordert und jeder Datensatz
  verarbeitet; `page.done` beendet die Gesamtableitung
  ([`series-browser.js:18–45`](../js/series-browser.js)). Vorläufige
  Titelseiten sind möglich, weil ihre Erstvorkommens-Reihenfolge stabil ist;
  sie sind nicht als vollständig gekennzeichnet. Bei Staffel/Folge/Restore
  wird auf den gesamten Index gewartet
  ([`series-browser.js:87–94,123–151`](../js/series-browser.js)).
- [`series-progressive.test.js:109–115`](../tests/series-progressive.test.js)
  zeigt verschachtelte späte Folgen: Ein früh sichtbarer Titel hat nach drei
  weiteren Reads noch keine vollständige Hierarchie. Leere/Ende oder ein
  Titelpräfix beweisen daher keine Vollständigkeit. Staffelnummern werden
  numerisch sortiert, Folgen nach Nummer und dann Sequenz; doppelte
  Folgennummern bleiben erhalten
  ([`series-browser.js:115–116`](../js/series-browser.js),
  [`series-startup.test.js`](../tests/series-startup.test.js)).
- `detach` verwirft veraltete Antworten, behält aber den gemeinsamen Scan;
  `reset`/`cancel` brechen ihn ab. Request-Seriennummer, Job-Identität und
  Katalog-ID schützen Antworten. Fehler nach vorläufiger Anzeige und
  Index-Limits werden gesondert behandelt; bei Limit werden vorläufige
  Titelanker nicht als Rohsequenzen umgedeutet
  ([`series-browser.js:17–33,61–68,160–163`](../js/series-browser.js);
  [`series-progressive.test.js:118–147`](../tests/series-progressive.test.js)).
  Restore löst anhand Referenz/Digest und abgeschlossener Sortierung auch
  Elternpositionen und Fokus auf, nicht nur den aktuellen Titel.

### Alternativen ohne Schemawechsel

| Option | Vollständigkeitsgrenze und Aufwand | Möglicher Nutzen und Risiken |
| --- | --- | --- |
| **A: bestehendes Warten** | Gesamt-`byType`-Scan bis `done`, heutige Fehler-/Limitbehandlung und gemeinsamer Index. Kein Implementierungsaufwand. | Bereits durch Hosttests abgesichert; Hierarchie und Restore warten auch auf andere Gruppen. Keine nachgewiesene TV-Latenz. |
| **B: zusätzlicher gruppenbegrenzter Vollscan, Entwurf** | `byGroup` liest die **gesamte** gewählte Gruppe bis `done`; jede Zeile wird mit exakt demselben `episode()` und Gruppierungsschlüssel wie bisher geprüft. Die 250er-/1000er-Grenzen, Validierung und `getEntries` mit höchstens 100 bekannten Sequenzen bleiben erhalten ([`catalog-repository.js:490–550,586–600`](../js/catalog-repository.js)). Nur unter nachgewiesener Äquivalenz der Gruppierung und derselben aktiven Generation darf danach eine vollständige Titelhierarchie veröffentlicht werden. Mittlerer bis hoher Entwicklungs-/Testaufwand, keine Schätzung in Tagen. | Kann vor dem globalen Index enden, **wenn** die Gruppe kleiner ist und zusätzlicher Leseverkehr nicht dominiert; im Extrem umfasst sie alle Serien, parallel bedeutet dies doppelte Reads/Speicher und ggf. höhere Latenz. Bei unbekannter Gruppe, nicht exakt zuordenbarer Referenz, Fehler, Grenzwert oder nicht belegbarer Gleichwertigkeit auf A zurückfallen, niemals aus einem Präfix `done` ableiten. Nutzen und Gleichwertigkeit sind noch nicht gemessen bzw. bewiesen. |
| **C: nur Teile anzeigen oder nach Rohname suchen** | Niedriger scheinbarer Aufwand, aber weder Episodennummer noch Suchbegriff garantieren das Ende einer Hierarchie. `searchName`/`searchGroup` sind Substringfilter, kein vollständiger Index des abgeleiteten Schlüssels. | **Verwerfen:** Späte/interleavte Folgen, mehrdeutige Titel und Namensnormalisierung können fehlen; ein vermeintlich endgültiges Ergebnis wäre falsch. |
| **D: titelbezogener Index/Endmarker vorab** | Ein vollständiger, generationstreuer abgeleiteter Index könnte direkte Abfragen erlauben, muss aber zuerst vollständig erstellt, validiert und begrenzt werden. Ein persistenter Index würde Schema-/Integrationsfragen aufwerfen. | In dieser Phase nicht zulässig und kein bestehender Nachweis; ohne früheren vollständigen Aufbau kein früherer Vollständigkeitsbeweis. |

Ein gruppenbegrenzter Scan ist **keine** vorhandene exakte Titelabfrage und
seine `done`-Grenze beweist zunächst nur das Ende des gewählten Gruppenbereichs.
Die Gleichheit zur heutigen globalen Aggregation muss für alle gültigen
Gruppen-IDs und den tatsächlichen zusammengesetzten Schlüssel einschließlich
etwaiger Schlüsselmehrdeutigkeiten geprüft werden; bei fehlendem Nachweis kein
frühes Ergebnis. Gleichnamige Serien in verschiedenen Gruppen und
unterschiedliche Schreibweisen dürfen nicht versehentlich zusammenfallen.
Ein früh fertig gescannter Gruppenausschnitt beweist weder einen
abgeschlossenen globalen Index noch den Abschluss oder die Integrität des
unabhängigen aktiven Katalogaudits. Der bestehende Audit- und
Invalidierungspfad bleibt unverändert.

### Bedingungen für einen eventuell späteren Entwurf B

Vor einer gesondert genehmigten Implementierung wären mindestens folgende
Nachweise erforderlich; **keiner wird durch diese Analyse beansprucht**:

1. Exakte Gleichheit zum abgeschlossenen globalen Ergebnis für verschachtelte,
   späte und doppelte Folgen, Gruppen-/Schlüsselgrenzen, ungültige oder
   mehrdeutige Namen, Cover/Erstreferenz und numerische Sortierung. Ein
   fragmentierter oder fehlerhafter Scan darf nie ein vollständiges
   Ergebnis, eine endgültige Anzahl oder leere Hierarchie ausgeben.
2. Identische Restore-/Back-Anker und Fokus für Titel, Staffel und Episode
   einschließlich fehlender Einträge/Digests; globale Titelpositionen dürfen
   nicht aus einem nur gruppenlokalen Index geraten werden. Falls sie noch
   nicht beweisbar sind, auf den bestehenden vollständigen Restore warten.
3. Beide parallelen Jobs an Kataloggeneration, aktiven Katalog/URL-Paar und
   Anfrage-/Kontextidentität binden; nach Wechsel, Reset, `detach`, Fehler,
   spätem Callback oder Timeout weder altes Ergebnis noch falsche
   Erfolgsmeldung veröffentlichen. Ein fehlgeschlagener Teilscan darf den
   erfolgreichen globalen Scan nicht beschädigen und umgekehrt. Bei
   Korruption gelten bestehende Quarantäne-/Auditregeln weiter.
4. Vorab feste Grenzen für laufende Jobs, Referenzen, Speicher, pro Read und
   Wartezeiten sowie Abbruch/Backpressure festlegen. Shared-Read-Gate und
   Verhalten bei Limit erhalten; bei jeder Unsicherheit bestehender Pfad A.
   Keine URLs oder rohe Identitäten neu persistieren.
5. Vergleich mit demselben vollständigen Oracle und gezielten künstlichen
   Verzögerungen/Fehlern; Gruppenscan kleiner, gleich groß und größer als der
   Rest sowie Generationstausch und späte Antworten abdecken. Eine spätere
   Bewertung darf nur tatsächlich erhobene Hostwerte nennen; für TV braucht
   es gesonderte Freigabe und Messung. Kein 6D.3b-Harness.

**Entscheidung:** A beibehalten; B ist eine prüfbare Hypothese, aber aktuell
keine nachgewiesen sichere oder nützliche Alternative und kein
Implementierungsauftrag. 7.1/7.2 bleiben ohne neuen reproduzierten Defekt
unverändert. Kein Schemawechsel, keine Produktimplementierung.

### Vorbereitung 7.4

Nach etwaigen separat freigegebenen Änderungen auf demselben Kandidaten-SHA:
bestehende Node-Suites für Serien, Navigation, Playback, Startup,
Katalogwechsel/Quota und späte Commits sowie ES5-, Offline-, Manifest- und
Release-Allowlist-Checks gemäß
[Validierungsworkflow](../.github/workflows/validate.yml) ausführen.
Insbesondere F01–F11, Serien-Stale-/Limit-/Restore-Szenarien und aktiven
Playback-Erhalt im Stub zuordnen; CI-Ergebnisse und jeden Fehlschlag/Skip
separat dokumentieren. Eine physische TV-Abnahme folgt nur nach gesonderter
Entscheidung; kein Test darf reale Nutzerdaten protokollieren.

Für diese Bewertung lokal:
`node --test --test-concurrency=1 tests/series-progressive.test.js tests/series-startup.test.js`
vom Repositorywurzelverzeichnis mit Node `v24.22.1`: **75 bestanden,
0 fehlgeschlagen, 0 übersprungen**. Modell-/Stubtests beweisen keine
TV-Leistung oder AVPlay-Verhalten. Kein neuer Harness.

## 7.5 Vorbereitung des signierten 1.4.3-Testpakets

Dieser Abschnitt bereitet ausschließlich Dokumentation und lokale
Wiederholbarkeit vor. Die Prüfung auf dem freigegebenen Repositorystand ist:

- Quell-SHA: `4cadf0992afca9f9e40ae51f53d832738eddf7fb`
- Branch: `feature/1.4.3-streamx-catalog`
- Manifest: Version `1.4.3`, Widget-ID
  `http://streamx.local/streamx`, App-ID
  `StrmX2026A.StreamX`, Package-ID `StrmX2026A`,
  Profil `tv-samsung`, `required_version="4.0"`
- Privilegien: unverändert Internet, `tv.display` und `tv.inputdevice`
- Release-Allowlist: 22 öffentliche Quelldateien plus opaker lokaler
  Konfigurationsslot; kein `--include-local-config`
- Signaturprofil: vorhandenes lokales `StreamX-Samsung`
- Diese Linux-Sandbox enthält keine Tizen-/SDB-CLI oder sichtbaren
  Signaturdateien; lokale Signierung wurde nicht ausgeführt

Node-/Chrome-Checks ersetzen keine Signatur- oder Geräteprüfung. Falls eines
der Manifestwerte nicht exakt stimmt, nicht ändern; **STOP** und diesen SHA
oder Branch melden.

### Windows-PowerShell-Build- und Signaturanweisung

Nur auf dem freigegebenen Windows-Arbeitsplatz mit vorhandener Samsung-
Toolchain ausführen. Keine Zertifikat-, Schlüssel-, Profil-, Passwort- oder
Private-Config-Inhalte protokollieren oder exportieren. Keine TV-Verbindung,
keine Installation, Deinstallation oder Löschung ausführen.

```powershell
$ErrorActionPreference = 'Stop'
$ExpectedHead = '4cadf0992afca9f9e40ae51f53d832738eddf7fb'
$Repo = (Get-Location).Path

if ($ExpectedHead -notmatch '^[0-9a-f]{40}$') { throw 'SHA unset.' }
if (git status --porcelain) { throw 'Working tree not clean.' }
$Head = (git rev-parse HEAD).Trim()
if ($Head -ne $ExpectedHead) { throw "Unexpected HEAD: $Head" }

node scripts/prepare-release.js --check
if ($LASTEXITCODE -ne 0) { throw 'Release allow-list failed.' }
python scripts/validate-project.py
if ($LASTEXITCODE -ne 0) { throw 'Manifest/project validation failed.' }

$Tizen = (Get-Command tizen.bat -ErrorAction 'Stop').Source
$Profile = 'StreamX-Samsung'
$Base = Join-Path ([IO.Path]::GetTempPath()) ('StreamX-1.4.3-' + [guid]::NewGuid().ToString('N'))
$Project = Join-Path $Base 'project'
New-Item -ItemType Directory -Path $Project -Force | Out-Null

# Stages an empty, non-private config slot. Do not pass --include-local-config.
node scripts/prepare-release.js --stage "$Project"
if ($LASTEXITCODE -ne 0) { throw 'Release staging failed.' }

& $Tizen build-web -- "$Project"
if ($LASTEXITCODE -ne 0) { throw 'Tizen build failed.' }
$Build = Join-Path $Project '.buildResult'
node scripts/prepare-release.js --verify "$Build"
if ($LASTEXITCODE -ne 0) { throw 'Build verification failed.' }

# Uses only the existing local profile. Never pass certificate paths/passwords.
& $Tizen package -t wgt -s "$Profile" -- "$Build"
if ($LASTEXITCODE -ne 0) { throw 'Signing/package failed.' }
$Packages = @(Get-ChildItem -LiteralPath $Build -Filter '*.wgt' -File)
if ($Packages.Count -ne 1) { throw 'Expected exactly one WGT.' }
$Wgt = $Packages[0].FullName

$Unpacked = Join-Path $Base 'verified-package'
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::ExtractToDirectory($Wgt, $Unpacked)
node scripts/prepare-release.js --verify "$Unpacked" --signed
if ($LASTEXITCODE -ne 0) { throw 'Signed archive verification failed.' }

[xml]$Manifest = Get-Content -LiteralPath (Join-Path $Unpacked 'config.xml') -Raw
$Ns = New-Object System.Xml.XmlNamespaceManager($Manifest.NameTable)
$Ns.AddNamespace('w', 'http://www.w3.org/ns/widgets')
$Ns.AddNamespace('t', 'http://tizen.org/ns/widgets')
$Widget = $Manifest.SelectSingleNode('/w:widget', $Ns)
$App = $Widget.SelectSingleNode('t:application', $Ns)
$TvProfile = $Widget.SelectSingleNode('t:profile', $Ns)
if ($Widget.GetAttribute('version') -ne '1.4.3' -or
    $Widget.GetAttribute('id') -ne 'http://streamx.local/streamx' -or
    $App.GetAttribute('id') -ne 'StrmX2026A.StreamX' -or
    $App.GetAttribute('package') -ne 'StrmX2026A' -or
    $App.GetAttribute('required_version') -ne '4.0' -or
    $TvProfile.GetAttribute('name') -ne 'tv-samsung') { throw 'Manifest mismatch; stop.' }

$Output = Join-Path $Base 'StreamX-1.4.3.wgt'
Copy-Item -LiteralPath $Wgt -Destination $Output
$Hash = Get-FileHash -LiteralPath $Output -Algorithm SHA256
$Hash | Format-List
Get-Item -LiteralPath $Output | Select-Object Name, Length, FullName
Set-Location $Repo
```

Nach dem Paketdatei-Ergebnis signierte WGT-Dateiliste, Größe und SHA256
lokal aufzeichnen. Keine Zertifikatsdateien, privaten Schlüssel oder
Passwörter protokollieren.

### Signierer-/Vorgängerabgleich

Nur ausführen, wenn das Vorgänger-WGT und ein lokales Prüfwerkzeug verfügbar
sind:

1. Das vorhandene signierte Vorgänger-WGT unverändert privat aufbewahren.
2. Den Author-/Distributor-Zertifikatsbetreff und Signaturalgorithmus des
   Vorgängers und Kandidaten aus den vorhandenen lokalen Werkzeugen ablesen.
   Keine Zertifikatsdateien, privaten Schlüssel oder Passwortwerte
   kopieren/exportieren oder protokollieren.
3. App-ID, Package-ID, Signierprofil und Paketversion abgleichen. Unklare,
   andere oder nicht prüfbare Autorwerte sind ein **STOP**.
4. Kandidaten-WGT und Vorgänger separat SHA256/Größe prüfen. Diese Hashes
   dienen der Artefaktzuordnung, nicht als Ersatz für Signaturprüfung.

## 7.6 Datenerhaltender Samsung-TV-Prüfplan

Dieser Plan ist keine Anmeldung zur Geräteaktion und ersetzt keine
Einweisungs- oder Upgradefreigabe. Er setzt ein vorhandenes signiertes Paket
und die gesonderte Erlaubnis des Betreibers voraus.

### Voraussetzungen und Schutz

- Das ältere signierte Paket/Update, aktive Installation, Quell-/Gruppen-
  /Titelwahl und `GQ55Q8FNG`-Firmwarezustand vorab notieren, ohne Playlists
  oder URLs auszugeben.
- Vor dem ersten Start eine echte M3U lokal eingeben; niemals in Repro,
  Screenshots, Logs, CI oder Repository speichern.
- Keine Deinstallation, kein manueller Reset, kein Löschen des aktiven
  Katalogs, kein neuer synchronisierter Kandidat ohne explizite Zustimmung.
- Bei Quota- oder Schreibfehler, fehlendem Terminalereignis, korruptem
  sichtbaren Bestand, unerwartetem Neustart oder AVPlay-Störung sofort stoppen.
  Aktiven Katalog und Quelle nicht zurücksetzen oder automatisch ersetzen.

### Prüffolge

1. **Vorbereitung:** Kandidaten-WGT SHA/Größe bestätigen. Bestehende App-
   Installation nur im Geräteverwaltungskontext beobachten; keine
   Deinstallation. Vorhandenen Katalogcount, aktive Quelle und Wiedergabezustand
   datenschutzneutral notieren.
2. **Installation/Update:** Nur der Betreiber installiert mit dem bestätigten
   WGT. Bei Update-/Downgrade-Ablehnung oder Zertifikatswarnung sofort stoppen
   und Vorgänger plus Katalog unverändert lassen.
3. **Kaltstart:** Ohne Autoplay starten. Letzten Bereich, Gruppe, Titel/Serie
   und Headerordnung prüfen. F01/F02/F03/F09 separat bewerten.
4. **Wiedergabe:** Einen Live-Sender, einen Film und eine Serie öffnen.
   Pause/Resume, Stop, Senderwechsel, spätes Prepare/Seek und Rückkehr zur
   Wiedergabe prüfen. Keine privaten URLs oder Zugangsdaten protokollieren.
5. **Erster manueller Sync:** Zwei manuelle Syncs sind vorgesehen. Den ersten
   mit der aktuellen echten M3U durchführen. Gesamt-/Teilbestand, Syncphasen,
   Quota, aktiven Bestand und Ergebnis notieren. Bei Fehler nicht erneut
   automatisch importieren, resetten oder löschen.
6. **Zweiter manueller Sync:** Erst nach erfolgreichem Abschluss des ersten
   Vorgangs durchführen. Keine parallele zweite Aktion. Von Quotenblockern
   abhängige Schreibblöcke nicht automatisch verkleinern oder wiederholen.
7. **Neustart/Persistenz:** App und Fernseher gemäß betrieblichen Regeln sicher
   neu starten. Prüfen: App-ID/Version, letzter gültiger Bereich, Quelle/
   Settings, aktiver Katalog und unabhängige Resume-History.
8. **Abschluss:** F04–F11 gegen den tatsächlichen Gerätebefund abgleichen.
   F11 nur als bestanden bewerten, wenn echte Quote, Platz für ältere
   Sicherung und Neustartbeständigkeit nachgewiesen sind.

Fehlschritt oder Abbruch: keine weitere Aktion, aktiven Bestand und
Vorgängerkandidat schützen, Anzeige-/Fehlerklasse und Zeitpunkt datenschutzneutral
aufnehmen. Keine Freigabe, kein Merge/Release und keine Gerätefreigabe aus
diesem Dokument ableiten.
