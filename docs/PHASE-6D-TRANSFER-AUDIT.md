# Phase 6D – Transfer-Audit Labor → StreamX

**Stand: Analyse, keine Implementierungs- oder Freigabeentscheidung.** Verglichen
wird Produkt-[PR #85](https://github.com/sinankoustar-debug/streamx-tizen/pull/85)
bei `011a2359761ba116f18eb287a51e77f9b4746635` mit dem tatsächlichen
Head von Labor-[PR #84](https://github.com/sinankoustar-debug/streamx-tizen/pull/84)
`efabbd050b7634a2f7e6938b1b97db551ae2f2f1`. Dessen PR-Beschreibung
nennt noch den früheren Teilstand `71a1c3d`; die spätere Commitfolge und der
Owner-Bericht sind für diesen Vergleich maßgeblich. Das Labor erbt die
6C.1-Basis `a8418d69bfb39b74daaa2586761f47cef1104984`; es ist nicht
Bestandteil des Produktbranchs. Keine Zusammenführung.

Aufträge und Grenzen: [#83](https://github.com/sinankoustar-debug/streamx-tizen/issues/83),
[#79](https://github.com/sinankoustar-debug/streamx-tizen/issues/79) und
[#77](https://github.com/sinankoustar-debug/streamx-tizen/issues/77);
[Produkt-TV-Abnahme 1.4.2](STREAMX-1.4.2-TV-ACCEPTANCE.md) und
[Architekturplan](STREAMX-PERFORMANCE-PLAN.md). Insbesondere sind 1.4.2-Leistung,
Katalog-/URL-Atomarität, laufende Wiedergabe und sichere Wiederherstellung
gleichrangig. Native Quote und Freigabe bleiben offen.

## Evidenzschlüssel

Alle Laborlinks sind auf `efabbd0`, alle Produktlinks auf `011a235` fixiert;
Zeilen bezeichnen diese Stände. Die Labor-App nutzt eigene synthetische Daten,
IDs und Datenbanken. Die Owner-Komponente ist ein separater Versuch neben den
6C.2-A/B-Pfaden, nicht identisch mit deren Kontroll-DB-Architektur.

- **L1** [Labor `app/core.js` – Limits, Aufbau und Wechsel](https://github.com/sinankoustar-debug/streamx-tizen/blob/efabbd050b7634a2f7e6938b1b97db551ae2f2f1/labs/phase-6c2-idb/app/core.js#L7-L21), [Wechselprüfung](https://github.com/sinankoustar-debug/streamx-tizen/blob/efabbd050b7634a2f7e6938b1b97db551ae2f2f1/labs/phase-6c2-idb/app/core.js#L350-L415).
- **L2** [Labor `app/storage.js` – Indexschema](https://github.com/sinankoustar-debug/streamx-tizen/blob/efabbd050b7634a2f7e6938b1b97db551ae2f2f1/labs/phase-6c2-idb/app/storage.js#L78-L87), [Vollprüfung](https://github.com/sinankoustar-debug/streamx-tizen/blob/efabbd050b7634a2f7e6938b1b97db551ae2f2f1/labs/phase-6c2-idb/app/storage.js#L648-L790), [sechs Messpfade](https://github.com/sinankoustar-debug/streamx-tizen/blob/efabbd050b7634a2f7e6938b1b97db551ae2f2f1/labs/phase-6c2-idb/app/storage.js#L1247-L1333).
- **L3** [Owner-UI Schnellseite und bestätigte Bereinigung](https://github.com/sinankoustar-debug/streamx-tizen/blob/efabbd050b7634a2f7e6938b1b97db551ae2f2f1/labs/phase-6c2-idb/app/owner-ui.js#L460-L515);
  [`owner/fenced-idb.js` reservieren/schreiben/prüfen/umschalten](https://github.com/sinankoustar-debug/streamx-tizen/blob/efabbd050b7634a2f7e6938b1b97db551ae2f2f1/labs/phase-6c2-idb/owner/fenced-idb.js#L645-L828),
  [Recovery](https://github.com/sinankoustar-debug/streamx-tizen/blob/efabbd050b7634a2f7e6938b1b97db551ae2f2f1/labs/phase-6c2-idb/owner/fenced-idb.js#L829-L911),
  [Prüfpunkt und Bereinigung](https://github.com/sinankoustar-debug/streamx-tizen/blob/efabbd050b7634a2f7e6938b1b97db551ae2f2f1/labs/phase-6c2-idb/owner/fenced-idb.js#L1015-L1391),
  [erste Seite](https://github.com/sinankoustar-debug/streamx-tizen/blob/efabbd050b7634a2f7e6938b1b97db551ae2f2f1/labs/phase-6c2-idb/owner/fenced-idb.js#L1392-L1450).
- **L4** [Labor `app/app.js` – Schreib-/Leseprobe](https://github.com/sinankoustar-debug/streamx-tizen/blob/efabbd050b7634a2f7e6938b1b97db551ae2f2f1/labs/phase-6c2-idb/app/app.js#L153-L173), [Zeitüberschneidung](https://github.com/sinankoustar-debug/streamx-tizen/blob/efabbd050b7634a2f7e6938b1b97db551ae2f2f1/labs/phase-6c2-idb/app/app.js#L335-L412);
  [`app/metrics.js`](https://github.com/sinankoustar-debug/streamx-tizen/blob/efabbd050b7634a2f7e6938b1b97db551ae2f2f1/labs/phase-6c2-idb/app/metrics.js) und
  [`app/owner-metrics.js`](https://github.com/sinankoustar-debug/streamx-tizen/blob/efabbd050b7634a2f7e6938b1b97db551ae2f2f1/labs/phase-6c2-idb/app/owner-metrics.js).
- **L5** [späterer Owner-Hostbericht zu `efabbd0`, einschließlich Tests und 50k-Bereinigung](https://github.com/sinankoustar-debug/streamx-tizen/blob/efabbd050b7634a2f7e6938b1b97db551ae2f2f1/labs/phase-6c2-idb/docs/OWNER-UI-REPORT.md#L3-L69);
  [6C.1-TV-Messbericht](https://github.com/sinankoustar-debug/streamx-tizen/blob/efabbd050b7634a2f7e6938b1b97db551ae2f2f1/labs/phase-6c2-idb/docs/TV-MESSBERICHT.md).
- **P1** [Produkt `startup`/`auditStartup`](https://github.com/sinankoustar-debug/streamx-tizen/blob/011a2359761ba116f18eb287a51e77f9b4746635/js/catalog-repository.js#L1196-L1264),
  [UI nach Rendern](https://github.com/sinankoustar-debug/streamx-tizen/blob/011a2359761ba116f18eb287a51e77f9b4746635/app.js#L944-L978),
  [Vollprüfung und Fallback](https://github.com/sinankoustar-debug/streamx-tizen/blob/011a2359761ba116f18eb287a51e77f9b4746635/js/catalog-repository.js#L212-L385).
- **P2** [Produkt `sync`/`publish`/atomarer Recheck](https://github.com/sinankoustar-debug/streamx-tizen/blob/011a2359761ba116f18eb287a51e77f9b4746635/js/catalog-repository.js#L878-L1045),
  [App aktiviert `atomicRecheck`](https://github.com/sinankoustar-debug/streamx-tizen/blob/011a2359761ba116f18eb287a51e77f9b4746635/app.js#L39).
- **P3** [Produkt Lease/Fencing und Reconcile](https://github.com/sinankoustar-debug/streamx-tizen/blob/011a2359761ba116f18eb287a51e77f9b4746635/js/catalog-repository.js#L100-L192),
  [Retirement und Marker](https://github.com/sinankoustar-debug/streamx-tizen/blob/011a2359761ba116f18eb287a51e77f9b4746635/js/catalog-repository.js#L647-L727),
  [begrenzte Löschung](https://github.com/sinankoustar-debug/streamx-tizen/blob/011a2359761ba116f18eb287a51e77f9b4746635/js/catalog-repository.js#L1061-L1194).
- **P4** [Produkt Indexdefinitionen](https://github.com/sinankoustar-debug/streamx-tizen/blob/011a2359761ba116f18eb287a51e77f9b4746635/js/idb-store.js#L48-L76),
  [Seiten/Suche](https://github.com/sinankoustar-debug/streamx-tizen/blob/011a2359761ba116f18eb287a51e77f9b4746635/js/catalog-repository.js#L482-L548),
  [Ansichtsvorbereitung](https://github.com/sinankoustar-debug/streamx-tizen/blob/011a2359761ba116f18eb287a51e77f9b4746635/js/catalog-browser.js#L40-L64),
  [DOM-Pools](https://github.com/sinankoustar-debug/streamx-tizen/blob/011a2359761ba116f18eb287a51e77f9b4746635/app.js#L443-L444).
- **T** Produktbelege: [`tests/streamx-transfer.test.js`](../tests/streamx-transfer.test.js),
  [`tests/storage-134.test.js`](../tests/storage-134.test.js),
  [`tests/repository.test.js`](../tests/repository.test.js),
  [`tests/phase2f-performance.test.js`](../tests/phase2f-performance.test.js),
  [`tests/phase2-132.test.js`](../tests/phase2-132.test.js) und
  [`tests/series-progressive.test.js`](../tests/series-progressive.test.js).
  Diese sind Modell-/Hosttests, sofern nicht ausdrücklich Chrome genannt.

## Transfermatrix

**Vollständig** bedeutet nur für den jeweils ausdrücklich genannten Mechanismus,
nicht vollständige Architektur- oder Gerätegleichheit. **Teilweise** umfasst
vorhandene, aber anders begrenzte bzw. nicht gleichwertig nachgewiesene Pfade.
P0 = zuerst Sicherheits-/Messgrundlage, P1 = danach gezielter Versuch,
P2 = spätere Erweiterung. Kein Eintrag ist eine Implementierungsfreigabe.

| Optimierung | Labor-Datei/Funktion → Produkt-Datei/Funktion | Stand; Code- und Testbeleg | Risiko und priorisierter nächster Schritt |
| --- | --- | --- | --- |
| Schnellstart ohne synchronen Vollscan | L3 `Owner.readFirstPage` und `owner-quick` → P1 `startup`, `auditStartup` | **Teilweise:** Produkt prüft aktive Paarung, Metadaten, Quarantäne, Sperre und Indexzählungen vor der ersten Ansicht, gibt sie vorläufig frei und auditiert danach in Abschnitten; bei Konsistenzabweichung Fallback über `active()` mit Vollprüfung. Tests T `phase2-132`, `phase2f-performance`. Laboraktion ist manuell, nicht automatischer Produktstart und kein Vollbeweis. | **P0:** Kosten der einzelnen Startzählungen und tatsächlichen ersten bedienbaren Ansicht messen; jede gelieferte Zeile weiter prüfen, Hintergrund-Audit/Quarantäne erhalten. |
| Höchstens 50 angezeigte Einträge | L3 `owner-quick` → P4 `catalog-browser.load`, `app.js` VirtualList | **Teilweise:** Labor zeigt 49 Fixtures und validiert einen Lookahead (max. 50 gelesene). Produkt hat höchstens 40 Item- und 24 Gruppenknoten je Pool, holt jedoch bis 100 Einträge bzw. 50 Gruppen je Seite; `tests/phase2a-remediation.test.js`, T `phase2f-performance`. DOM-Knoten, sichtbare Einträge und Datenbankseiten sind verschiedene Größen; kein allgemeines 50-Datensatz-Leseversprechen. | **P1:** falls gefordert, API-, Lookahead-, DOM- und Grid-Grenzen getrennt definieren und für Live, Filme, Serien und Remote-Paging messen; keine bloße Umbenennung. Serien-Titelsuche benötigt weiterhin den vollständigen abgeleiteten Index. |
| Schreib- und Prüfprofile | L1 `LIMITS.batchProfiles` 50/100/250, `storage.write` → P2 Parser/`append`; P1 `validate` | **Teilweise:** Produkt schreibt 250; nach `REPO_QUOTA` beim Append nutzt der nächste explizite Versuch derselben Sitzung 50, ohne automatischen Retry. Vollprüfung sonst 250 Datensätze, Startup-Audit 50; Gruppen im Audit 25 plus zugehörige Erstzeilen. T `streamx-transfer`, `phase2f-performance`. Keine wählbaren/vergleichbaren Produktprofile. | **P1:** 50/100/250 auf identischen synthetischen Lasten vergleichen, einschließlich Lease-, Index-, UI- und Quota-Fehlerkosten. 50er-Schreiben beweist keinen geringeren Gesamtplatzbedarf. |
| Native Indizes und Cursor | L2 `measureSuite`, `verify` → P4 Indizes/`query`, P1 `validate` | **Teilweise:** Beide verwenden Typ-, Gruppen- und Identitätsindizes. Produkt hat begrenzte `getAll`-Pfade und Cursorfallback; Suche scannt höchstens 1.000 je Abfrage, liefert Seiten bis 100. T `repository`, `phase2f-performance`, `streamx-transfer`; Chrome-Skript `scripts/native-catalog-check.js`. Indexzählungen können selbst teuer sein; Labor-Fixed-Fixtures sind keine Produktabfragen. | **P1:** dieselben semantischen Pfade und Geräte-Querypläne/Zeiten vergleichen; Fallback und Validierung jeder zurückgegebenen Zeile erhalten. |
| Lesen und Eingaben während Schreiben | L4 `onWriteBatch`/`measureSuite`, `positiveIntersection` → P2 Sync und P4 Lesewege | **Teilweise:** Produktmodell testet aktive Seiten während Staging (`tests/repository.test.js`) und Playback während Sync (`tests/phase2f-performance.test.js`). Labor instrumentiert sechs Wege und Überschneidungen, aber eine angeforderte Überschneidung allein ist kein tatsächlicher gleichzeitiger IDB-Zugriff. | **P0:** aktive Leselatenz, Warteschlange und Remote-Verzögerung getrennt bei Append, Validierung und Veröffentlichung messen; native TV-Überlappung ist offen. Eine lange Readwrite-Transaktion kann Leser blockieren. |
| Atomare Veröffentlichung | L3 `verifyCandidate`/`switchPointer`; L1/L2 A/B-`publish` → P2 `publish` | **Teilweise:** Produkt schreibt Complete-Metadaten und aktiven Katalog/kanonische Playlist-URL in derselben IDB-Transaktion; T `repository` und `streamx-transfer` prüfen Fehler/Änderungen. Owner-Labor prüft transaktionale Eigentums-/Revisionszustände in eigener DB; A/B-Labor hat teils separate Kontroll- und Katalog-DBs. | **P0:** URL-Paarung, alte Generation und Fehler-/Commitunsicherheit bewahren. Keine atomare Transaktion über zwei Datenbanken unterstellen und keinen Labor-Pointer direkt übernehmen. |
| Fencing und konkurrierende Autoren | L3 `reserveWrite`, `writeBatch`, `switchPointer` → P3 `lease`, `acquire`, `fenced`; P1 `pairInTransaction` | **Teilweise:** Produkt nutzt zeitgebundene Lease mit Token, prüft Zustand/Revision und sperrt bei unklarem Transaktionsausgang; Labor verwendet zusätzlich persistenten Instanz-/Revisions-/Generations-/Wechselzustand mit erwarteten Snapshots. T `storage-134` und `repository`; Labor `tests/fencing-model.test.js`, `tests/browser-owner.js`. Kein Beweis, dass beide Protokolle äquivalent sind. | **P0:** zuerst formale Zustands-/Autorenmatrix, Mehrkontext-, abgelaufene Lease- und späte Commit-Tests; Schema-/Protokolländerung nur gesondert entscheiden. |
| Recovery/Neustart | L3 `saveRestartCheckpoint`, `verifyRestart`, `recover` → P3 `reconcile`, `resumeRetirement`; P1 `active`/Audit | **Teilweise:** Produkt löst unklare lokale Transaktionen nach Terminalereignis auf und schützt Marker einer bestätigten unterbrochenen Löschung; gültige ältere Generation wird nur bei Integritätsfehler geprüft/übernommen, nicht bei bloßem I/O-Fehler. T `storage-134`, `streamx-transfer`. Labor hat checkpointgebundene Prüfungen und separaten Zwei-Chromium-Prozess-Harness (L5); UI-Reopen ist kein Prozessnachweis. | **P0:** Fälle nach Prozessende, verspätetem Commit, beschädigtem Marker und geänderter Generation mit aktiver URL und Resume getrennt spezifizieren. Kein behaupteter TV-Crash- oder Stromausfallnachweis. |
| Begrenzte Sicherungsbereinigung | L3 `reserveLabCleanup`/`cleanupBatch`/`finishCleanup` → P3 `retirePrevious`, `resumeRetirement`, `removeGeneration` | **Teilweise:** Produkt fordert separates OK, trennt vorher geprüfte Sicherung atomar ab und bindet ausstehende Bereinigung an deren Metadaten; pro Eintragsbatch max. 250, Cursorfallback; aktiver Zeiger und Marker werden geprüft. T `streamx-transfer`: Unterbrechung, Markeränderung, Quota und Neustart einer Repository-Instanz. Labor-Owner nutzt 50 pro Batch und separaten Proof; L5 testet 50k und Metadatenschäden in Chromium. | **P0:** Crashgrenzen, Metadatenverlust und Fortsetzungszustände gegenprüfen; insbesondere nicht automatisch aktive Daten löschen oder Quota durch Reset behandeln. Bestätigung vor Download bedeutet Verlust der alten Sicherung auch bei nachfolgendem Downloadfehler. |
| Neustartvoraussetzung vor Sicherungslöschung | L3 `verifyRestart`/Checkpoint, `verifyForLabCleanup` → P3 `retirePrevious` | **Nicht übertragbar als Nachweis:** Produkt-OK belegt keinen Prozessneustart. Labor hat einen strengen Prüfpunktpfad und eine ausdrücklich laborbegrenzte Ausnahme ohne technischen Neustartnachweis (L5); diese Ausnahme ist keine Produktfreigabe. | **P0:** reale Persistenz separat nachweisen; kein Reopen oder zweites OK als Neustart ausgeben. Vor Nutzung der Sicherung gelten Produktbestätigung und Vollprüfung unverändert. |
| Messwerte und Performance | L4 `metrics`/`owner-metrics`, Lauf-/Phasenspeicher und Überlappungsproben → `js/performance-metrics.js`, P1/P2 | **Teilweise:** Produkt misst u. a. Start, Prüfphasen, Suche, Serien und Pflege; T `series-startup`, `phase2-132`. Labor erfasst zusätzlich begrenzte persistente Laborläufe und getrennte Schreib-/Leerlaufproben. Produkt-Hostbenchmarks sind keine TV-/First-paint-Belege; auch logische Größen sind keine native Quote. | **P0/P1:** gleiche Ereignisgrenzen, Lauf-ID, Abbrüche/Fehler und fehlende Werte definieren; Speichergrenzen/Datenschutz testen. Keine fremden Labor-IDs oder Privilegien ins Produkt übernehmen. |

## Wo findet welche Vollprüfung statt?

1. **Normaler Start:** P1 `startup()` führt keinen synchronen Vollscan aus,
   sondern prüft Paarung/Metadaten und Indexzählungen. Nach Rendern startet
   `auditStartup()` die vollständige Datensatz- und Gruppenprüfung mit Yield.
   Wiederholungen können bei abgebrochenem/fehlgeschlagenem Audit auftreten.
   Fallback `active()` validiert vor Rückgabe vollständig; `getActive()` ist
   bewusst ein Vollprüfpfad. Weitere Leser nutzen bei gültigem RAM-Proof
   `ensureActive`/`cachedPair`; nach Verlust des Proofs ist ein erneuter Scan
   möglich. Das schnelle Ergebnis ist ausdrücklich vorläufig.
2. **Manueller Sync:** P2 `active(owner)` vollprüft zunächst die aktive
   Generation, auch wenn bereits ein RAM-Proof existiert; Bestätigung einer
   Sicherungsablösung kann einen weiteren manuellen Sync und damit einen
   weiteren aktiven Scan auslösen. Nach Schreiben/Seal prüft `validate` den
   Kandidaten vollständig einschließlich Gruppen-/Duplikatkonsistenz.
   `prepare` erstellt daraufhin die Vorschau. Danach liest `publicationScan`
   bei produktiv aktiviertem `atomicRecheck` **alle Kandidateneinträge erneut**
   in derselben Readwrite-Publikationstransaktion; `getAll` ist auf 50 pro
   Request begrenzt, **nicht** auf 50 pro Transaktion. Der Cursorfallback
   läuft ebenfalls innerhalb dieser Transaktion. Sie validiert Datensätze und
   Typzählungen erneut, ersetzt aber nicht die vorherige vollständige
   Gruppen-/Duplikatprüfung.
3. Diese Scans überschneiden sich in gelesenen Daten und können erhebliche
   Kosten bzw. Sperrzeiten erzeugen. Ihre Schutzrollen sind verschieden:
   aktive Sicherung, Kandidatenintegrität und Schutz gegen späte Änderungen
   zwischen Preview und atomarer Veröffentlichung. **Aus Code allein ist
   nicht bewiesen, dass eine Wiederholung unnötig ist.** Insbesondere weder
   den späten Recheck noch den Hintergrund-Audit entfernen, bevor ein
   transaktional belastbarer Ersatz gegen Fremdschreiber, Korruption, Abbruch,
   Quota und unklare Commits mit gleichwertigen Tests bewiesen ist.

## Mess- und Evidenzgrenzen

### 6D.1a: beobachtbare Transaktionsereignisse

- `db.transaction` misst vom Adapteraufruf bis zum Caller-Callback; bei
  Timeout und unbekanntem Ausgang endet dieser Span vor dem nativen Ergebnis.
  Ein Timeout wird zusätzlich unabhängig als `db.native.<modus>.timeout`
  erfasst, auch wenn danach innerhalb der Grace-Zeit `complete` eintritt.
- `db.native.<modus>.(complete|abort|error)` misst von der Rückkehr von
  `db.transaction()` bis zum jeweiligen zugestellten Ereignis. Ereignisse
  nach dem Caller-Ende tragen `.late.`; das gilt auch für Readonly. `error`
  kann von einem Request hochbubblen und ist **kein Terminalereignis**;
  nur `complete` und `abort` belegen den beobachteten Transaktionsausgang.
  Ein nie zugestelltes Ereignis hat keinen Dauerwert; aus dem fehlenden
  Ereignis darf weder Commit noch Rollback abgeleitet werden. Der bestehende
  Unsicherheitszaun bleibt davon unabhängig.
- Diese End-to-End-Zeiten enthalten Warte- und Ausführungsanteile, erlauben
  aber **keine Messung der internen IndexedDB-Queuezeit**. Sie bleibt
  unbekannt. Die Zeit basiert auf `Date.now()`; Rückwärtssprünge oder
  ungültige Zeiten ergeben `null`, nicht null Millisekunden. Injizierte
  Testuhren können voneinander abweichen; Werte verschiedener Uhren nicht
  subtrahieren. Das ist weder TV-Performance noch ein Crash-Nachweis.
- Ereignisse verwenden nur feste Phasen und Zahlen, keine URLs, Schlüssel,
  Datensätze oder Fehlermeldungen; sie bleiben im bestehenden Ring von 256
  Ereignissen im Speicher. Native Beobachtungen benötigen keinen offenen
  Mess-Handle, auch wenn nie ein Terminalereignis eintrifft. Die bisherigen
  64 gleichzeitigen Caller-Spans bleiben begrenzt. Ring-Verdrängung und
  fehlende Ereignisse sind keine erfolgreichen Messungen.
- Die gezielten Modellregressionen in `tests/storage-134.test.js` decken
  Quota, Abort, fehlendes Ereignis, späten Commit, Ausfall der Messung und
  Datenschutz ab. Bestehende Storage-/Transfer-Tests prüfen fremde Besitzer,
  Markeränderung und Erhalt von Katalog, URL und Wiedergabe. 6D.1b mit
  wiederholten Modell-/Chromium-Vergleichen ist separat offen.

- **Physischer TV, 1.4.2:** laut #77 Quota bei angezeigten 1.300 Einträgen
  (`append`); alter Katalog nach Neustart nutzbar. Fortschritt und freie
  Gerätespeicheranzeige sind keine IndexedDB-Quota. 1.4.2 meldete 4–6 s
  Start und ungefähr 1 s Senderwechsel; Details und Messgrenzen stehen im
  TV-Abnahmebericht.
- **Physischer TV, isoliertes 6C.1, nicht 6C.2:** L5/#83 berichten je einen
  synthetischen A→B-Vergleich mit 50.000 je Katalog. Wechsel A/B
  360.158/353.528 ms, Neustartvollprüfung 329.963/367.315 ms; je nur zwei
  verbliebene Leerlaufproben pro Pfad, keine Schreibüberlappung gemessen.
  Keine belastbare Rangfolge, Quota- oder Produktleistungsbehauptung.
- **Host/Chromium, 6C.2:** L5 dokumentiert auf `efabbd0` drei vorbereitete
  50k-Generationen; 50k inaktive Fixtures in 1.000 Batches und 28.585 ms,
  aktiver Store vor/nach Löschung verglichen, Messwerte nach Reload erhalten.
  Der große UI-Lauf hatte **keinen Prozessneustart**; ein separater
  Zwei-Prozess-Harness ist Hostevidenz. Berichtete 120/120 Labortests und
  Browserläufe wurden für dieses Audit nicht erneut ausgeführt.
- **Produkt-CI:** [Lauf 51413717969, Versuch 2](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/51413717969)
  bestand auf `011a235` mit `static-validation` und `native-catalog`, darunter
  Chrome und synthetischer 3×50k-Transfer. Dies ist weder ein Lauf des
  Dokumentationscommits noch ein TV-Ergebnis.
- In den zugänglichen Quellen ist für den späteren 6C.2-Stand kein tatsächlicher
  TV-Lauf dokumentiert: der spätere Owner-Bericht ist ein **Hostbericht**;
  das 6C.2-TV-Protokoll ist eine Planung. Eine übersprungene oder nicht
  belegte TV-Abnahme bleibt **offen**, nicht bestanden.

## 6D.1b.1 – Modell-/Chromium-Smoke

Aufbauend auf Phaseninstrumentierung in `1f17b5ee6ef99ffbc6df499010616131a24a34cd`
(6D.1a-Basis `df394cc3f40400684652ce8fcc67d7b7fce70f8b`) erfassen die
begrenzten, nicht persistenten Metriken `sync.append` vom Aufruf bis zum
Repository-Callback, `sync.candidate` vom Aufruf bis zum Callback der
versiegelten Kandidatenprüfung und `sync.recheck` vom Beginn des Scans bis
zu dessen Abschluss beziehungsweise zum Fehlercallback. Der Recheck-Wert
endet vor der Veröffentlichung; er ist **nicht** die Dauer der gesamten
Transaktion oder ein Commit-Nachweis. Ausbleibende Callbacks führen zu
fehlenden Werten, nicht zu einem Erfolg. Native Terminalereignisse bleiben
separat; eine Zuordnung einzelner Terminalereignisse zu einer konkreten
Phase und die interne IndexedDB-Warteschlangenzeit sind unbekannt. Die
Erfassung verwendet keine offenen Mess-Handles und enthält keine URLs oder
Katalogidentitäten.

Beide Smoke-Pfade erzeugen den 2.000-Eintrag-M3U aus
`scripts/synthetic-playlist-fixture.js`; der bestehende Generator und der
2k-Chromium-Smoke verwenden dieselbe Funktion. Modell und Chromium messen die
drei Sync-Phasen, prüfen die Metrik-Privatsphäre und führen denselben
2.000-Request-Probeablauf mit disjunkten `writer`-/`reader`-Stores aus.
Ereignisse unterscheiden Request-Ausgabe, Result-Callback und
Transaktions-`complete`:

| Adapter | Read-Request ausgegeben, Writer noch offen | Read-Result Callback, Writer noch offen | Interpretation |
| --- | --- | --- | --- |
| IDB-Modell | ja | nein; Writer-`complete` zuerst | Das Modell reiht Transaktionen global ein; keine Ausführungsoverlap-Evidenz. |
| Native Chromium | ja | ja; Read-Result vor Writer-`complete` | Beobachtetes Resultat während offener, disjunkter Schreibtransaktion auf diesem Host. Keine Aussage über dieselbe Store-Scope, interne Queuezeit oder TV-IDB. |

Beobachtete Reihenfolge der Ereignisarten in lokalen Läufen:

- Modell: `write.request-issued` → `write.first-result-delivered` →
  `read.request-issued` → `write.transaction.complete` →
  `read.result-delivered` → `read.transaction.complete`.
- Chromium: `write.request-issued` → `write.first-result-delivered` →
  `read.request-issued` → `read.result-delivered` (observed at 1–2/2.000
  Writes) → `read.transaction.complete` (2–3/2.000 Writes) →
  `write.transaction.complete` (2.000/2.000 Writes). The exact count is
  scheduler-dependent; only the event ordering and `writerTerminal` state
  are asserted.

Reproduzierbar vom Repository-Root (Node 22 für CI, installierter Chrome):
`node scripts/catalog-overlap-model-smoke.js`
und `node scripts/native-catalog-check.js --overlap-smoke`.
Der vorhandene native 50k-Sicherheitslauf bleibt separat:
`node scripts/native-catalog-check.js`. CI führt Modell- und 2k-Chromium-Smoke
im `native-catalog`-Job aus. Diese Smoke-Läufe sind keine wiederholten
Benchmarks und liefern keine Median-/p95-Rangfolge.

Lokaler Durchlauf auf diesen Skriptänderungen: Modell-2k PASS; Chromium-2k
PASS in zwei invocations (Read-Result bei 1/2.000 und 2/2.000 Writes);
bestehender nativer 3×50k-Sicherheitsablauf PASS (erster und
zweiter Katalog, Abbruch, bestätigte Löschung in 200 Blöcken, Reopen,
Vollprüfung, Suche und Größenbericht). Der 3×50k-Ablauf bleibt Host-Chrome,
nicht TV-Evidenz. Neue-SHA-CI ist nach Commit gesondert zu prüfen.

Der Befund belegt nur, dass Chromium bei separaten Store-Scopes in diesem
Smoke ein Read-Result ausgeben konnte, bevor der Writer terminal wurde. Eine
Ausgabe bedeutet nicht, dass die Engine den exakten internen Ausführungsstart
oder Queuezeit offengelegt hat. Das IDB-Modell kann tatsächliche gleichzeitige
Transaktionsausführung nicht nachweisen. Append- und Recheck-Produktprüfungen
bleiben intakt; es gibt keine Schema- oder Produktionsänderung.

Offen bleiben 2k/10k/50k-Wiederholungen, vollständige Benchmarks, aktive
Produktlese-/Eingabelatenz unter Sync-Last, genaue native Terminaldauer pro
Sync-Phase und Tizen-/TV-Evidenz. Die interne IDB-Queuezeit bleibt unbekannt;
dies ist kein vollständiger Abschluss von 6D.1b und keine Release-Freigabe.

## Vorgeschlagene nächste Schritte – jeweils separat beauftragen

1. **P0 Mess- und Sicherheitsvertrag:** Sync-Phasen, beide aktiven
   Vollprüfungsanläufe, Kandidatenprüfung, Publish-Recheck und die
   Schreibtransaktionsdauer mit sicheren, begrenzten Lauf-IDs messen; aktive
   Lesewege/Remote-Verzögerung getrennt erfassen. Tests für Quota, Abort,
   späten Commit, konkurrierende Besitzer und Markeränderungen ergänzen.
   Keine URLs, Rohidentitäten oder Zugangsdaten protokollieren.
2. **P1 kleinster Leseversuch:** einen Produktpfad mit explizitem Limit und
   Cursorfallback gegen bestehendes Verhalten und vollständige
   Integritätsprüfung vergleichen; 50 sichtbare Elemente, Datenbankobjekte,
   Lookahead und DOM-Pools nicht vermischen. Serienindex separat behandeln.
3. **P1 nur nach Sicherheitsentwurf:** Alternativen zum wiederholten
   Publish-Scan auf identischer Datenbasis vergleichen, insbesondere eine
   in derselben DB durchgesetzte, revisionsgebundene Unveränderlichkeit.
   Ohne Nachweis gegen spätere Mutation und unklare Transaktionsausgänge
   bleibt der bestehende Recheck bestehen. Batching allein verkürzt seine
   Transaktionslebensdauer nicht.
4. **P2:** Batchprofile und aufgezählte Bereinigungs-/Recoveryfälle mit
   Modell und nativem Browser untersuchen; erst danach nach gesonderter
   Genehmigung einen reproduzierbaren TV-Vergleich mit gleichen Daten,
   Wiederholungen, Fehlern und getrennten Kalt-/Warmmessungen planen.
   Kein Leistungsversprechen aus Hostwerten.

Keine Produktionsänderung, neue Berechtigung, automatische Löschung aktiver
Kataloge, Reset, Migration oder Labor-Merge in diesem Auftrag. Ein sicherer
Wechsel unter realer Quota und die 1.4.3-TV-Abnahme sind nicht nachgewiesen:
**Freigabe bleibt gesperrt**, ebenso Merge und Release. Quell-Rückweg vor
Installation ist `2b42a7935a5c5261185ebe16efb7cb69e822f945`; er ist keine
Sicherung der Gerätedaten und garantiert keinen Downgrade.

## Phase 6D.1b.2 – abgeschlossene Host-Benchmarks

Die damals offenen wiederholten 2k/10k/50k-Läufe wurden später mit drei
Wiederholungen je Adapter und Größe ausgeführt. Messverfahren, Median/p95,
Einzelmessungen, Grenzen und die P1-Empfehlung stehen im
[Benchmarkbericht](PHASE-6D.1B2-BENCHMARK.md); die [Rohdaten](PHASE-6D.1B2-BENCHMARK-RAW.json)
sind an den Benchmark-Quell-SHA `d8501351cb4971fb813739040dab3f5d92b4f7c8`
gebunden. Das schließt nicht die offenen TV-, Quota-, Crash-/Neustart- oder
AVPlay-Nachweise und ändert die **Freigabesperre** nicht.

## Phase 6D.2b – Cleanup-Analyse

Analysierter Code- und Benchmark-Berichtsstand:
`0b15c98053c6d7a8055e31b5612a5b88fd741435`. Der Betreiber verwirft den
transaktionsübergreifenden Duplikat-Cache aus 6D.2a mangels Sicherheitsnachweis
und priorisiert den transaktionslokalen Cache nicht; die frühere Empfehlung im
6D.1b.2-Bericht bleibt historisch und ist **nicht** der aktuelle Auftrag.

**Bereits vorhanden:** `removeGeneration` in
[`js/catalog-repository.js`](../js/catalog-repository.js) begrenzt die Arbeit
pro Eintragstransaktion auf 250 Schlüssel. Der schnelle Pfad liest über den
Primärschlüssel mit `getAllKeys` höchstens 250 Schlüssel, prüft Generation,
Sequenz und Reihenfolge und löscht anschließend genau den Bereich vom ersten
bis zum letzten dieser Schlüssel. Er materialisiert dabei keine Datensatzwerte.
Fehlt `getAllKeys` oder wirft der Aufruf synchron `NotSupportedError`, nutzt
der bestehende Pfad stattdessen einen Cursor mit einzelnen Löschungen. Für
Gruppenmetadaten wird ein Cursor auf `byCatalog` verwendet; vor Entfernen des
Katalogmarkers wird geprüft, dass keine Einträge der Generation mehr existieren.
Dies ist ein begrenzter Primärschlüsselpfad, kein nachträglich einzuführender
sekundärer Index und keine Aussage über den intern von IndexedDB belegten Speicher.

Jede Löschtransaktion erneuert die Lease und prüft aktive und vorherige
Generationszeiger, Lease-Generation, gebundenen aktiven Zustand und den
unveränderten Metadatenmarker. Nach Zustimmung wird der vorherige Zeiger
zusammen mit einem markergebundenen `pendingRetirement` atomar abgetrennt;
unterbrochene Arbeit wird anhand dieses Markers fortgesetzt. Fremde Schlüssel,
veränderte Marker und Transaktionsfehler scheitern geschlossen. Keine dieser
Schutzprüfungen, keine Batchgrenze und kein aktiver Bestand darf zur
Optimierung entfallen.

**Evidenz:** Der vorhandene [Rohdatensatz](PHASE-6D.1B2-BENCHMARK-RAW.json)
enthält für Chromium bei 50k drei Cleanup-Werte: 4.402, 4.069 und 4.249 ms,
jeweils 50.000 Datensätze in 200 Löschbatches. Median/p95: 4.249/4.402 ms
(`n=3`, p95 hier Maximum). Der Wert umfasst den gemessenen
`removeGeneration`-Ablauf einschließlich Transaktions- und Prüfaufwand; er
zerlegt nicht die Kosten von Schlüsselerhebung, Bereichslöschung, Fencing,
Metadaten und nativer Persistenz. Er beweist weder einen dieser Posten als
Engpass noch Leistung auf Tizen 4.0.

Die vorhandene Suite `node --test tests/streamx-transfer.test.js` bestand
**20/20** auf diesem Stand; sie umfasst begrenzte Bereiche einschließlich
letztem Einzelschlüssel, `NotSupportedError`-Cursorfallback, fremde Schlüssel,
Markeränderung zwischen Batches, Quota-/Abort-Verhalten und markergebundene
Wiederaufnahme. Weitere konkurrierende Autoren, späte Commits und tatsächlicher
Prozessabbruch sind damit nicht als geräteseitig nachgewiesen.

**Entscheidung:** Kein zusätzlicher Löschprototyp oder A/B-Vergleich: Die
vorgeschlagene begrenzte Schlüssel-/Bereichslöschung ist bereits vorhanden;
ein direkter Blind-Range-Delete oder das Zusammenlegen von Transaktionen würde
Schlüsselprüfung, feste Obergrenze oder erneute Schutzprüfungen verändern.
Ein gleichwertiger, voraussichtlich sinnvoller alternativer Pfad ist aus diesen
Messungen nicht belegt. Das ist keine Aussage, dass keine Verbesserung möglich
ist. Keine Änderung an Produktcode, Schema oder automatischem Löschverhalten.

**Nächster messbarer Kandidat:** Nach dem nicht priorisierten Append-Pfad und
Cleanup ist die Kandidatenvollprüfung der größte separat erfasste native
50k-Phasenwert: Median/p95 1.432/1.463 ms (`n=3`). In einem gesonderten
Messauftrag zuerst deren vorhandene Bulk-/Cursor- und Validierungskosten mit
datensparsamen Ereignisgrenzen zerlegen und identische synthetische Lasten
vergleichen. Es wird nicht angenommen, dass ein Scan entfallen kann: vollständige
Kandidatenprüfung, atomarer Publish-Recheck, Fencing und alle Batchgrenzen
bleiben unverändert. Aktive Leselatenz während dieser Prüfung sowie
IDB-interne Queuezeit sind bisher unbekannt.

CI [51440113130](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/51440113130)
Versuch 2 bestand auf `0b15c98053c6d7a8055e31b5612a5b88fd741435` alle drei
Jobs; ein späterer Dokumentationscommit ist damit nicht automatisch geprüft.
Keine TV-Aktion, kein Merge/Release; reale Quota, Crash-/Neustartverhalten und
AVPlay bleiben offen und **die Freigabe gesperrt**. Rückweg vor dieser Analyse:
`0b15c98053c6d7a8055e31b5612a5b88fd741435`; dies ist kein Gerätedaten-Backup.

## Phase 6D.3a – 2k App-UI-Smoke

`node scripts/check-player-settings.js /usr/bin/google-chrome --smoke-2k`
führt die echte App in einem frischen Chromium-Profil mit der gemeinsamen
synthetischen 2k-Fixture, nativer IndexedDB und dem vorhandenen AVPlay-Stub aus.
Der Test prüft Kataloggröße und native Datenbanköffnung, Wiederherstellung ohne
Autoplay nach Reload, Remote-Fokuswechsel und je einen Stub-Aufruf für Open,
Prepare und Play. Der Smoke läuft im bestehenden `native-catalog`-CI-Job;
Start/Reload sind auf je 60 Sekunden, der Gesamtlauf auf 120 Sekunden begrenzt.
Ein Browserstart ohne nutzbare Sandbox ist ein Fehler, kein Skip. Der lokale
Agent-Container hatte keine nutzbare Chromium-Sandbox; die CI-Ausführung ist
deshalb separat zu beurteilen. Keine Messreihe, kein Nachweis echter TV- oder
AVPlay-Funktion und keine Freigabe; 10k/50k folgen erst nach grünem Smoke.

## Phase 6D – abschließender Status und Übergabevorschlag

**Statusbericht, kein Abschluss aller offenen Untersuchungen und keine
Freigabe.** Beurteilte Produktquelle: `21a703791e06142d69e56bb0fef5ac6f106a5e68`.
Die ursprüngliche Vergleichsbasis dieses Audits oben ist weiterhin `011a235`;
die nachfolgenden Phasen und dieser Status ändern diese historischen Bezüge
nicht. [CI 51451335960](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/51451335960),
Versuch 2, besteht auf `21a7037` alle drei Jobs `static-validation`,
`native-catalog` und `catalog-phase-benchmark`. Das Log des nativen Jobs
bestätigt ausdrücklich den 2k-App-Smoke mit IndexedDB und AVPlay-Stub. Dieser
CI-Lauf prüft nicht den späteren reinen Statusbericht.

### Nachgewiesen und nicht nachgewiesen

- Die [6D.1b.2-Messung](PHASE-6D.1B2-BENCHMARK.md) und ihre
  [Rohdaten](PHASE-6D.1B2-BENCHMARK-RAW.json) enthalten 18 erfolgreiche
  synthetische Hostläufe, je drei pro 2k/10k/50k und Adapter, Quellstand
  `d8501351cb4971fb813739040dab3f5d92b4f7c8`. Im nativen Chromium-Repositorytest
  bei 50k betrugen Median/p95 für Sync 27.164/27.376 ms, Append
  19.710/19.843 ms, Cleanup 4.249/4.402 ms und Kandidatenprüfung
  1.432/1.463 ms. Bei `n=3` ist p95 das Maximum; die Werte sind keine
  TV-Messung. Die Resultatlieferung der aktiven Abfrage überlappte in Chromium
  einen *anderen* Writer, nicht den ursprünglichen auslösenden Writer.
- Die App-UI ist im 2k-Smoke mit nativem Chromium-IDB, Fokuswechsel und
  AVPlay-Stub funktional geprüft, **nicht** auf Latenz oder echte Wiedergabe.
  6D.3b ist auf Betreiberentscheidung zurückgestellt: erste bedienbare
  Chromium-App-Ansicht, Eingabe- und Fokuslatenzen insbesondere während Sync,
  Gruppen-/Suchnavigation und Wiedergabeerhalt während Schreiben sind nicht
  als wiederholte App-UI-Messreihe nachgewiesen. Interne IDB-Queuezeit bleibt
  unbekannt; es wird keine aus End-to-End-Zeiten abgeleitet.
- 6D.2a: ein transaktionsübergreifender Duplikatcache wurde mangels
  Gleichwertigkeitsnachweis bei Fremdänderung und unsicherem Commit verworfen.
  Ein transaktionslokaler Cache wurde wegen unbekannter realer Duplikatrate und
  eindeutiger Benchmarkidentitäten nicht priorisiert. 6D.2b: begrenzte
  Schlüssel-/Bereichslöschung ist bereits vorhanden; ein zusätzlicher sicherer
  und sinnvoller Cleanup-Prototyp wurde nicht nachgewiesen. 6D.2c:
  Bulk-/Cursor-Lesezeit und Validierungskosten wurden nicht getrennt gemessen;
  die Untersuchung ist zurückgestellt. Keine dieser Entscheidungen beweist,
  dass der jeweilige Pfad auf dem TV optimal ist.
- Auf 1.4.2 meldete der Betreiber `REPO_QUOTA` beim Append nach angezeigten
  1.300 Einträgen; der alte Katalog war nach Neustart wieder benutzbar.
  Dies ist kein bekannter Quota-Grenzwert und keine erfolgreiche 1.4.3-
  Synchronisierung. Physische Quota/Platz für zwei Generationen,
  Prozessneustart- und Crashbeständigkeit, Dauer des zusätzlichen Publish-
  Rechecks, Fokus/Remote, Such- und Serienlatenz sowie natives AVPlay auf
  GQ55Q8FNG bleiben für den Kandidaten offen. Logische Größen sind keine
  native Speicherbelegung oder Flash-Freigabe.
- **Freigabe gesperrt.** Gesonderte Bestätigung vor Entfernung der älteren
  Sicherung bleibt erforderlich; deren Entfernung erfolgt vor dem Download und
  kann bei anschließendem Fehler die Sicherung kosten. Ein zweites OK beweist
  keinen Prozessneustart. Kein Labor-Merge, kein automatischer Reset/Retry oder
  automatischen Synchronisierung; keine Prüfungen, Fencing oder atomaren Recheck entfernen.
  Physische Prüfung, Signierung, Installation, Merge und Release erfordern
  gesonderte Entscheidung. Vor Installation ist der unveränderte Basisbranch
  `chore/phase-6a-tv-acceptance-1.4.2` der Quell-Rückweg, kein Backup der
  Gerätedaten.

### F01–F11: Abgleich mit Regressionen

Die frühere Aussage oben, 10k/50k folgten nach dem Smoke, ist durch die
Entscheidung zur Zurückstellung von 6D.3b ersetzt.

Die folgenden Belege betreffen Hostmodelle bzw. ausdrücklich genannte
Chromium-Stubs; sie ersetzen nicht die ausstehende 1.4.3-TV-Abnahme.
Ausgangsbefunde stehen in der [1.4.2-TV-Abnahme](STREAMX-1.4.2-TV-ACCEPTANCE.md#offene-befunde-und-prüfaufträge).

| Befund | Vorhandener Beleg | Weiter offen |
| --- | --- | --- |
| F01 Gruppen → aktiver Bereich nach Restore | [`streamx-transfer.test.js`](../tests/streamx-transfer.test.js) „left from a restored group“, Live/Filme/Serien | Kaltstart und Remote am TV. |
| F02 Headerreihenfolge mit Playback | Derselbe Test „both horizontal directions follow header order with playback“; [`check-player-settings.js`](../scripts/check-player-settings.js) nutzt Chromium und Stub | Beide Richtungen und Fokus auf dem TV. |
| F03 sporadischer Prepare-Fehler | [`avplay.test.js`](../tests/avplay.test.js) „live unknown prepare retries once, a new selection cancels retry“ | Echter AVPlay-Fehler, Senderwechsel und erneuter Versuch am TV. |
| F04 Gesamtzahl gegenüber Teilschätzung | [`storage-134.test.js`](../tests/storage-134.test.js) `R7` und Unterbrechung; [`app.js`](../app.js) `storageStatus` zeigt Gesamt- und Teilzahl getrennt | Die App misst keine native Quote/physische Belegung; Darstellung am TV prüfen. |
| F05 Startup-Konsistenzprofil | [`series-startup.test.js`](../tests/series-startup.test.js) Startup/Audit-Metriken; [`phase2f-performance.test.js`](../tests/phase2f-performance.test.js) Validierung/Fallback | Tatsächliche erste Chromium-App-Ansicht und neuer TV-Kalt-/Warmstart nicht gemessen. |
| F06 Suchabschluss großer Kataloge | [`streamx-transfer.test.js`](../tests/streamx-transfer.test.js) Sparse-Suche Bulk/Cursor; [`navigation-paging.test.js`](../tests/navigation-paging.test.js) Yield und Abbruch | Keine nachgewiesene neue Abschlusslatenz oder Verbesserung am TV. |
| F07 Sucherfolg, Abbruch, Fehler unterscheiden | [`phase3b-live-search.test.js`](../tests/phase3b-live-search.test.js) Partial/Complete, Fehler und späte Antworten; [`performance-metrics.js`](../js/performance-metrics.js) getrennte Outcomes und Lauf-ID | Wiederholte UI-/TV-Laufzeiten je Suchlauf nicht nachgewiesen. |
| F08 erste Serienliste versus Index | [`series-startup.test.js`](../tests/series-startup.test.js) Seriennavigation und Indexabbruch; [`performance-metrics.js`](../js/performance-metrics.js) getrennte `series.index`, `series.first`, `series.dom` | Chromium-App-/TV-Latenzen bleiben offen; Metrikbezeichner allein beweisen keine Beschleunigung. |
| F09 Fokus versus aktiver Bereich | [`phase3a-design.test.js`](../tests/phase3a-design.test.js) getrennte Stile; [`check-player-settings.js`](../scripts/check-player-settings.js) sichtbarer Fokus im Hostbrowser | Visuelle Unterscheidbarkeit am TV erneut prüfen. |
| F10 Syncfehler neben Pflegebericht erhalten | [`streamx-transfer.test.js`](../tests/streamx-transfer.test.js) „quota stops, maintenance preserves the failure“ einschließlich Pflegefehler | Anzeige und erneute Diagnose auf dem TV prüfen. |
| F11 Quota und sicherer Katalogwechsel | [`streamx-transfer.test.js`](../tests/streamx-transfer.test.js) Quota/50er-Folgeversuch, Marker, Bestätigung und Recheck; [`storage-134.test.js`](../tests/storage-134.test.js) konkurrierende Lease und späte Commits; nativer 3×50k-Sicherheitsablauf in CI | Keine echte TV-Quota, erfolgreicher Gerätewechsel, Prozess-Crash- oder Stromausfallnachweis; Freigabe bleibt blockiert. |

### Phase 7: priorisierte Vorschläge zur Prüfung, kein Auftrag

Im durchsuchten Repository ist keine eigene Phase-7-Roadmap vorhanden. Die
[offenen Issues](https://github.com/sinankoustar-debug/streamx-tizen/issues)
enthalten u. a. #26, #28–#30, #77, #79, #81 und #83, aber keinen ausdrücklich bestätigten
Phase-7-Funktionsplan. Issue-Status allein belegt nicht, dass zugehörige
Arbeiten fehlen: etwa verweist #64 auf bereits gemergten PR #72. Der Betreiber
muss Umfang, tatsächlichen Integrationsstand, Zielbranch und Priorität vor
einem Folgeauftrag bestätigen. Die folgenden Aufgaben bauen auf vorhandenen
Bedarfen auf, sind keine neuen zugesagten Features und erlauben keinen
Eingriff in die Release-Sperren:

1. **P0 – funktionale Ausgangslage und sichere Abnahmeplanung** (angelehnt an
   [#26](https://github.com/sinankoustar-debug/streamx-tizen/issues/26),
   [#77](https://github.com/sinankoustar-debug/streamx-tizen/issues/77)):
   vorhandene Funktionen und offene TV-Befunde gegen den gewählten Kandidaten
   abgleichen. **Akzeptanz:** je Befund Quelle, Host-/TV-Status, fehlende
   Evidenz und datenerhaltender Prüfablauf dokumentiert; fehlgeschlagene oder
   übersprungene TV-Fälle bleiben offen. **Abhängigkeit:** Betreiberprüfung
   dieses Plans und gesonderte Autorisierung jeder Geräteaktion.
2. **P1 – Navigation, Fokus und Suche** (angelehnt an
   [#28](https://github.com/sinankoustar-debug/streamx-tizen/issues/28)):
   erst reproduzierbare verbleibende Symptome priorisieren, keine bestehende
   Umsetzung als fehlend unterstellen. **Akzeptanz:** Restore und
   Hin-/Rücknavigation für alle Bereiche, Suchmarker, Abbruch/späte Antworten,
   49/50/51 und 99/100/101 mit synthetischen Daten und Fokusregressionen;
   TV-Ergebnis separat. **Abhängigkeit:** P0 und konkrete Freigabe.
3. **P2 – Wiedergabe und Fortsetzen** (angelehnt an
   [#29](https://github.com/sinankoustar-debug/streamx-tizen/issues/29)):
   ausschließlich belegte Lücken aus Sitzung, Retry und Resume bearbeiten.
   **Akzeptanz:** ein AVPlay-Owner, verzögerte Prepare-/Seek-Antworten,
   Quellenwechsel und Pause-/Resume-Absicht durch gezielte Regressionen;
   kein Retune beim bloßen Navigieren; TV-Test gesondert. **Abhängigkeit:**
   P0, unabhängige Resume-History erhalten.
4. **P3 – Serien-/Leseerlebnis** (angelehnt an
   [#30](https://github.com/sinankoustar-debug/streamx-tizen/issues/30)):
   nur nach erneuter Bedarfsmessung ein bounded progressives Ergebnis erwägen.
   **Akzeptanz:** korrekte Reihenfolge und Vollständigkeitsanzeige,
   Generation-Fencing, Abbruch, Fehler, Fokus/Restore sowie Sparse- und
   Grenzfalltests; erste Seite und vollständigen Index getrennt messen.
   **Abhängigkeit:** P0, geprüfter Plan und ausdrücklich genehmigter
   Messauftrag; 6D.3b bleibt bis dahin zurückgestellt.

Alle Vorschläge sind dependency-frei und müssen ES5/Tizen 4.0, Identität,
Katalog/Quelle/Einstellungen/Resume und die bestehenden Integritätsprüfungen
erhalten. Keine EPG-Erweiterung, kein Schema-/Privilegwechsel und keine
Implementierung vor Planprüfung.
