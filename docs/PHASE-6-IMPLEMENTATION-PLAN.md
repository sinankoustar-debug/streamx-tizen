# Phase 6 – Arbeitsplan für GitHub Copilot

Ausgangspunkt ist die [TV-Abnahme 1.4.2](STREAMX-1.4.2-TV-ACCEPTANCE.md) auf dem GQ55Q8FNG. Der Abgleich scheiterte beim Schreiben. Die App konnte den alten Katalog nach dem Neustart verwenden. Die Höhe der verfügbaren Quote ist unbekannt.

**Status am 21.12.2026** – Entwurf zur Prüfung. [Issue #24](https://github.com/sinankoustar-debug/streamx-tizen/issues/24) bleibt offen. Der Plan startet keinen Implementierungsauftrag und gibt keine Migration, Rechteänderung, TV-Operation oder Veröffentlichung frei. Vor Speicherarbeiten die Wiederaufnahme und die Entwicklungsbasis mit dem Betreiber festlegen. [Repository-Workflow](STREAMX-REPOSITORY-WORKFLOW.md), [Projektregeln](../AGENTS.md) und [Architekturplan](STREAMX-PERFORMANCE-PLAN.md) beachten.

**Nachtrag Phase 6B:** [Auftrag #77](https://github.com/sinankoustar-debug/streamx-tizen/issues/77)
und [Betreiberentscheidung in #24](https://github.com/sinankoustar-debug/streamx-tizen/issues/24#issuecomment-7924365223)
erlauben jetzt ausschließlich die unten ergänzte Analyse mit isolierten
synthetischen Host-Benchmarks und Tests. Basis ist der Dokumentationsstand
`2b42a7935a5c5261185ebe16efb7cb69e822f945` auf
`chore/phase-6a-tv-acceptance-1.4.2`; Verhaltensreferenz bleibt
`c70a72e73919a32a74184daaa03f3127af0792a0` (1.4.2, #76).
Keine Produktiv-, Schema-, Manifest-, Rechte- oder Workflowänderung,
keine Ausführung auf dem TV, kein PR-Merge und kein Schließen von #24.
6C–6E bleiben gesondert freizugeben.

## 6A – Referenz dokumentieren

- Abnahme A–H3, Paketidentität, Messgrenzen und offene Punkte im verlinkten Bericht festhalten.
- Referenzcommit und bestehende Branches erhalten. Keine WGTs, privaten Konfigurationen, Fotos, Anbieteradressen oder Nutzerdaten einchecken.

## 6B – Erster Copilot-Auftrag nach Wiederaufnahme

**Lieferumfang** – Ein Analyse-PR mit einer Entscheidungsvorlage und reproduzierbaren synthetischen Messungen. Produktivcode, Schema, Manifest und Berechtigungen bleiben unverändert.

1. In app.js und js/catalog-repository.js den Ablauf von Prüfung, Bereinigung alter Generationen, Download, Schreiben, Validierung, Veröffentlichung, Fehlerbehandlung und nachfolgender Pflege dokumentieren. Ermitteln, welche Datensätze gleichzeitig existieren und wann der letzte Fehlerbericht verloren geht.
2. Ergebnisse aus #11, #16, #17, #18, #19, #21 und #23 prüfen. Die Modellrechnung und die Messungen im isolierten TV-Projekt verwenden unterschiedliche Bezugsgrößen. Für beide Messmethoden Annahmen offenlegen. Offene Wiederholungen und unklare Transaktionsausgänge ausweisen.
3. Reproduzierbare künstliche Kataloge mit 10 000, 75 000 und 100 000 Einträgen erzeugen. Live TV, Filme, Episoden, lange synthetische URLs, Duplikate, geänderte Reihenfolge, Löschungen und geänderte Gruppen abdecken. Jeweils identischen Bestand, kleine Änderungen und vollständigen Austausch vergleichen.
4. Bestehende Doppelablage, kompakte Datensätze mit gemeinsam gespeicherten Werten und inkrementelle Aktualisierung mit unveränderlichen Blöcken vergleichen. Für jede Variante Erstimport, Folgeabgleich und Übergang vom bereits großen 1.4.2-Bestand separat berechnen. Auch prüfen, ob der allererste Umstieg unter Platzdruck möglich ist.
5. Logische Spitzenbelegung während des Wechsels, zusätzliche Schreibmenge, Indexaufwand, Dauer, maximale Batchgröße, Wiederherstellung und Bereinigung ausweisen. Physische Quoten nur mit belastbarer Gerätemessung angeben. Einen künstlichen Schreibfehler nach 1 300 Einträgen als Reproduktion des Fehlerpfads kennzeichnen. Daraus keine feste Gerätegrenze ableiten.
6. Entscheidungsvorlage mit Vor- und Nachteilen, Risiken, Abbruchbedingungen und Rückkehr zum letzten gültigen Stand vorlegen. Falls keine Variante sicher migrieren kann, die Blockade dokumentieren und vor Umsetzung anhalten.

**Abnahme 6B** – Messbefehle und Rohzahlen für synthetische Daten reproduzierbar, Grenzen ausdrücklich benannt, kritischer Übergang vom alten Format berücksichtigt. Architekturentscheidung vor Änderung des Schreibpfads.

## 6C – Speicher und Synchronisierung in getrennten PRs

1. **F10 und F04** – Letzten Sync und zugehörige Fehlerbereinigung unabhängig von späterer Wartung ausweisen. Fehlercode, Schreibphase, freigegebene Sperre und bestätigte Löschzahlen erhalten. Bei unterbrochener Messung unbekannte Werte kenntlich machen. Gesamtzahl der aktiven Generation getrennt von der Teilschätzung anzeigen. Andere Generationen nicht mitzählen.
2. **F11 im isolierten Test** – Gewählte Variante mit künstlichen Daten und eigener App- und DB-Identität prüfen. Fehler beim Schreiben, Validieren, Veröffentlichen und Bereinigen simulieren. Auch Abbruch, Neustart, konkurrierende Vorgänge, unbestätigten Commit und verspätete Rückmeldung abdecken. Keine automatische Löschung des aktiven Katalogs.
3. **Produktintegration nach gesonderter Freigabe** – Alten Stand bis zum bestätigten Wechsel lesbar halten. Bei unklarem Ausgang weitere Schreibvorgänge sperren und den tatsächlich aktiven Stand ermitteln. Katalog und Playlist-Quelle konsistent umschalten. Auswahl, Wiedergabe, Suche, Einstellungen und Filmpositionen erhalten. Keine automatische Synchronisierung oder Wiederherstellung per Reset.

Für jeden Fehlerfall nach Neustart aktive Kennung, Zahl und Inhalt der Testeinträge, Quelle, Verlauf, Sperren und verwaiste Daten prüfen. Bei Erfolg mindestens zwei aufeinanderfolgende Aktualisierungen und erneuten Start nachweisen. Ein länger eingestelltes Diagnoselimit löst F11 nicht.

## 6D – Bedienung und Leistung

- F01, F02 und F09 in einem separaten Navigations-PR prüfen. Reihenfolge Live TV → Filme → Serien → Suche → Einstellungen → Zur Wiedergabe und exakt rückwärts. Letzter Button nur bei verfügbarer Wiedergabe. Links aus Gruppen nach Wiederherstellung testen.
- F03 separat mit AVPlay-Testdoppel untersuchen. Wiederholungen begrenzen, bei Zurück oder neuer Senderwahl abbrechen. Dauerhaft fehlerhafte Medien müssen eine verständliche Meldung liefern.
- F05 bis F08 separat profilieren. Kalte und warme Starts, erste nutzbare Liste, vollständige Suche und Serienindex getrennt erfassen. Messungen pro Lauf zuordnen. Prüfungen auf Datenintegrität erhalten.

## 6E – Freigabeentscheidung

Pro Implementierungs-PR die vorhandenen Hosttests, ES5-, Datenschutz-, Struktur- und Releaseprüfungen sowie passende Regressionstests ausführen. CI, CodeQL und unabhängige Prüfung mit dem jeweiligen Commit dokumentieren. Keine Zugangsdaten in Ausgaben.

Nach gesonderter Freigabe des signierten Pakets auf dem Zielgerät zuerst die isolierten Ergebnisse prüfen, anschließend H1–H3 mit dem aktualisierten Stand wiederholen. Erfolgreicher Abgleich und Erhalt des alten Stands nach absichtlich ausgelöstem Fehler sind getrennte Nachweise. Fehler gezielt nur im isolierten Test erzeugen. Offene Speicherprobleme blockieren die Freigabe weiterhin.

## 6B – Analyseergebnis und Entscheidungsvorlage

### Auftrag, Evidenzklassen und Ergebnis

**Freigabe weiterhin blockiert. Kein sicherer Erstumstieg unter der unbekannten
verbleibenden Produktivquote nachgewiesen.** Keine Variante rechtfertigt das
Löschen des aktiven Katalogs, einen Reset, automatische Wiederholung oder eine
Rechteerweiterung. Diese Analyse implementiert weder Migration noch 6C.
Die vorausgehenden Abschnitte bleiben als ursprünglicher Plan erhalten.

Kennzeichnung im Folgenden:

- **TV-Evidenz:** ausschließlich die gemeldeten Beobachtungen aus
  [1.4.2](STREAMX-1.4.2-TV-ACCEPTANCE.md) und den verlinkten älteren Versuchen.
- **Quellbefund:** nachvollziehbares Verhalten im unveränderten
  [Referenzcommit c70a72e](https://github.com/sinankoustar-debug/streamx-tizen/tree/c70a72e73919a32a74184daaa03f3127af0792a0),
  keine Behauptung über einen tatsächlich abgeschlossenen TV-Commit.
- **Modell:** vorgeschlagene Datenlayouts, logische UTF-8-JSON-Größen,
  Schlüssel-/Referenzkosten und künstliche Platzgrenzen.
- **Hostmessung:** Node-Laufzeiten, CPU-Zeit, Speicherstichproben und zlib,
  nicht native IndexedDB, Flash, TV-Laufzeit oder erste bedienbare Liste.

H1 belegt einen gemeldeten nativen `QuotaExceededError` im Append-Pfad;
H3 belegt 14 bestandene Wiederanlaufprüfungen. Nicht belegt sind die konkrete
Quote, ihr Rest zum Fehlerzeitpunkt, vollständige Bereinigung, Vollständigkeit
aller Daten oder die Ursache für den verfügbaren Spielraum. Die App-Verwaltung
mit 1,83 GB frei widerlegt eine app-/originbezogene Quotenbegrenzung nicht.
Aus Teilzählungen wird weder ein Gesamtbestand noch eine Gesamtgröße abgeleitet.

### Auswertung der Vorarbeiten

Die Quellen sind getrennte, nicht in diesen Analyse-PR übernommene Versuche:

| Quelle / geprüfter Stand | Verwendbare Erkenntnis | Grenze / Konsequenz für 6B |
| --- | --- | --- |
| [#11, TV-Kommentar](https://github.com/sinankoustar-debug/streamx-tizen/pull/11#issuecomment-7648306318), `16763e1d39093d71160e6436fb23c2f99b4c85fe` | Quota bei Schreiben/Bereinigung und unbestätigter Reset-Ausgang wurden gemeldet; bestehende Nutzbarkeit ist kein erfolgreicher Abgleich. | Unvollständige Größenmessung, keine bestätigte Ursachenfolge. Nicht als Gerätekapazität übernehmen. |
| [#16, Betreiberprotokoll](https://github.com/sinankoustar-debug/streamx-tizen/pull/16#issuecomment-7650202061) | Baseline: zwei 2k-Generationen, 4 000 Rows / 3 154 370 logische Bytes / 25 002 ms Append. `unlimitedstorage`: ein 10k-Lauf, 7 721 476 logische Bytes / 62 474 ms, Reset 39 081 ms. | Unterschiedliche Lasten, kein nachgewiesener Vorteil von `unlimitedstorage`, keine physische Rückgewinnung nachgewiesen. Kein Privilegwechsel empfohlen. |
| [#17](https://github.com/sinankoustar-debug/streamx-tizen/pull/17), `715773454db7ac8a2236ac3bff04789184655d3d` | Kompakt, inkrementell, Kompression, Datei-/Hybridablage als Optionen; Peak, Crash, Veröffentlichung und Rückkehr getrennt behandeln. | Architekturüberlegung, keine Auswahl oder native Implementierung. |
| [#18](https://github.com/sinankoustar-debug/streamx-tizen/pull/18), `ecebb67e5dabae5773359303337a8fa86e39e712` | Vorgangsbezogene Diagnose, Endzustände und späte Ergebnisse statt überschreibbarem Einzelbericht; Ausgabe auf feste sichere Felder begrenzen. | Analyse, kein Nachweis bereits korrigierter 1.4.2-Berichte. Hier keine Rohdatenausgabe. |
| [#19](https://github.com/sinankoustar-debug/streamx-tizen/pull/19), `3226b4c120d129af0afd8f4889b0bc2579930abc` | Feste synthetische Eingaben, reproduzierbare Grenzen, Host/TV-Trennung und unabhängige Freigabegates. | Kein Speicher- oder TV-Ergebnis. Diese Prinzipien gelten auch für den neuen Messplan. |
| [#21](https://github.com/sinankoustar-debug/streamx-tizen/pull/21), `a71d58b4428a2aaa49a164825ba07a2b7e269fe1` | In-Memory-Modell, drei Läufe bei 2k/10k/50k; bei 50k 28 928 839 gegenüber 12 853 667 logischen Bytes (ca. 55,6 % weniger). | UTF-8-JSON aus Payload, Dictionaries und modellierten Keys; u.a. persistierter Identity-Lookup und Teile von Metadaten/Manifesten fehlen. Kein IDB-/Datei-I/O; nicht auf TV hochrechnen. |
| [#23](https://github.com/sinankoustar-debug/streamx-tizen/pull/23), `13caf9c5f327e68c8018acd422b262d2dbe3fc3a` | Vorläufiges natives Desktop-Lab. Frühere 50k-Einzelmessung: 91 926 572 gegenüber 67 159 136 Bytes serialisierter Werte, ca. 26,9 % weniger. | Diese Zahlen stammen ausdrücklich nicht vom finalen Quellstand. Neue Abrechnung zählt UTF-16-JSON von Werten, Primär-/Sekundärschlüsseln samt Primärreferenz; Wiederholungen und tatsächlicher unklarer nativer Ausgang fehlen. Nicht mit #21 oder 6B gleichsetzen. |
| [#24](https://github.com/sinankoustar-debug/streamx-tizen/issues/24), [Wiederaufnahme](https://github.com/sinankoustar-debug/streamx-tizen/issues/24#issuecomment-7924365223) | Speicherung war zurückgestellt; #77 erlaubt Analyse wieder. | Bestehende Speicher-/Releaseblockade bleibt. #24 bleibt offen. |

Die 55,6 % und 26,9 % haben unterschiedliche Nenner, Fixtures und Auslassungen;
sie sind weder ein Widerspruch noch eine native Kompaktierungsprognose. Keine
dieser Varianten wird allein aufgrund einer Prozentzahl ausgewählt.

### Schreibpfad und gleichzeitig vorhandene Daten in 1.4.2

Alle Zeilen beziehen sich auf den Referenzcommit, nicht auf geänderten Code:

| Abschnitt / Quelle | Quellbefund und Transaktionsgrenze |
| --- | --- |
| [Schema, idb-store.js L8–78](https://github.com/sinankoustar-debug/streamx-tizen/blob/c70a72e73919a32a74184daaa03f3127af0792a0/js/idb-store.js#L8-L78) | DB `streamx-catalog-v1`, Version 1, Stores `catalogMeta`, `catalogEntries`, `appState`. Entries: Primärschlüssel `[catalogId,sequence]`, Indizes `byType`, `byGroup`, eindeutiger `byIdentity`. Meta: `byCatalog`, eindeutiger `byGroupOrder`. Kein separater URL-Store. |
| [Identität, catalog.js L16–55](https://github.com/sinankoustar-debug/streamx-tizen/blob/c70a72e73919a32a74184daaa03f3127af0792a0/js/catalog.js#L16-L55) | `stableId` enthält Typ, ID, URL, Name, Gruppe, Logo als längenpräfixiertes Tupel plus Duplikatordinal. Diese Werte stehen außerdem im Record; der Identity-Index wiederholt die Identität als Schlüssel. Das ist neben den parallelen Generationen eine Quelle logischer Doppelablage, keine zweite Nutzdatenbank. |
| [Preflight, Repository L803–843](https://github.com/sinankoustar-debug/streamx-tizen/blob/c70a72e73919a32a74184daaa03f3127af0792a0/js/catalog-repository.js#L803-L843), [retire/stage L601–645](https://github.com/sinankoustar-debug/streamx-tizen/blob/c70a72e73919a32a74184daaa03f3127af0792a0/js/catalog-repository.js#L601-L645) | Lease erwerben; aktive Generation vollständig prüfen. Erst danach ältere Previous-Verknüpfung atomar abtrennen und nicht geschützte Generationen bereinigen. Bei notwendigem Cleanupfehler kein Download/Staging. Aktiver Katalog bleibt. Eine einzelne native Gesamttransaktion über den ganzen Sync existiert nicht. |
| [Append/Parser L647–681, L849–899](https://github.com/sinankoustar-debug/streamx-tizen/blob/c70a72e73919a32a74184daaa03f3127af0792a0/js/catalog-repository.js#L647-L899) | Neue Staginggeneration, maximal 250 Einträge je Parser-/Append-Batch; Transaktion über alle drei Stores mit Leaseprüfung, Einträgen, Gruppen und Zählern. 250 ist die Eintragsgrenze, nicht die Gesamtzahl nativer Requests/Objekte. Downloadtext und Parser-/Ansichtsobjekte können zusätzlich im RAM liegen. |
| [Seal/Validate/Prepare/Publish L782–800, L865–899](https://github.com/sinankoustar-debug/streamx-tizen/blob/c70a72e73919a32a74184daaa03f3127af0792a0/js/catalog-repository.js#L782-L899) | Staging separat versiegeln und vollständig validieren, Ansicht vor Veröffentlichung vorbereiten. Publish prüft Base/Revision und schreibt Complete-Metadaten, aktive Kennung, Quelle und aufgelöste Navigation in einer Readwrite-Transaktion. Erst nach Commit URL-Mirror; Mirrorfehler ist kein Anlass, den DB-Commit zurückzudrehen. Alte aktive Generation wird Previous. |
| [Fehler L129–180](https://github.com/sinankoustar-debug/streamx-tizen/blob/c70a72e73919a32a74184daaa03f3127af0792a0/js/catalog-repository.js#L129-L180), [Adapter L131–183](https://github.com/sinankoustar-debug/streamx-tizen/blob/c70a72e73919a32a74184daaa03f3127af0792a0/js/idb-store.js#L131-L183) | Fehler/Cancel sind kein Erfolg. Timeout fordert Abort; fehlt das Terminalereignis nach Grace, weitere Mutationen sperren. Spätes Complete/Abort führt zur erneuten Ermittlung/Prüfung des persistierten Stands. Bei unklarem Ausgang keine spekulative Löschung oder Wiederholung. Cleanup und Leasefreigabe können selbst fehlschlagen. |
| [Cleanup L908–993](https://github.com/sinankoustar-debug/streamx-tizen/blob/c70a72e73919a32a74184daaa03f3127af0792a0/js/catalog-repository.js#L908-L993) | Maximal 250 Records je Löschtransaktion, 50 Katalogmetadatensätze je Suchabschnitt. Aktiv, Previous und laufende Leasegeneration sind geschützt. Fehlgeschlagene/unterbrochene Bereinigung kann Staging-/Waisendaten hinterlassen; erfolgreicher logischer Delete belegt keine Flashfreigabe. |
| [Startup/Audit L994–1060](https://github.com/sinankoustar-debug/streamx-tizen/blob/c70a72e73919a32a74184daaa03f3127af0792a0/js/catalog-repository.js#L994-L1060) | Vorläufige Konsistenzprüfung vor erster Ansicht, danach vollständiger Audit in Abschnitten von höchstens 50 Einträgen. Jede gelieferte Zeile prüfen; bei Korruption Quarantäne/Recovery, nicht ungeprüft fortsetzen. Die 250er Sync-/Indexgröße ist keine Auditgröße. |
| [app.js L534, L869–871](https://github.com/sinankoustar-debug/streamx-tizen/blob/c70a72e73919a32a74184daaa03f3127af0792a0/app.js#L869-L871), [Repository L1061–1071](https://github.com/sinankoustar-debug/streamx-tizen/blob/c70a72e73919a32a74184daaa03f3127af0792a0/js/catalog-repository.js#L1061-L1071) | Sync-Ende plant `maintenance()`; `cleanup()` startet `newReport('maintenance')`. Der neue Bericht ersetzt den Sync-Bericht. Deshalb bestätigen H2s Nullzähler weder erfolgte noch vollständige Fehlerbereinigung. F10 bleibt ein späterer 6C-Auftrag. |

Beim Append existieren mindestens aktiver Stand plus bereits bestätigte
Staging-Batches einschließlich ihrer Indizes und Metadaten. Nach Publish
existieren neuer aktiver und alter Previous-Stand; die Bereinigung des älteren
Previous vor dem nächsten Sync reduziert diesen Peak, beseitigt ihn nicht.
Native Journal-, B-Baum-, Transaktionskopie-, Allokations- und Fragmentierungskosten
sind unbekannt und kommen möglicherweise hinzu.

Die Playlistquelle im aktiven DB-Paar ist maßgeblich; der optionale Mirror ist
keine unabhängige Veröffentlichungsinstanz. Navigation speichert begrenzte
Digests/numerische Referenzen in `appState`, keine neue URL-haltige Identität.
Resume-Historie und Einstellungen liegen unabhängig davon; eine spätere
Migration muss sie unangetastet lassen und Auswahl gegen den neuen Katalog
auflösen. „Erhalten“ bedeutet bei absichtlich gelöschtem Titel nicht dessen
automatische Wiederherstellung, sondern einen sicheren gültigen Fallback ohne
Autoplay.

**Hypothesen, keine bewiesenen Ursachen:** aktive/staged Doppelgeneration,
lange wiederholte Identity-/Indexwerte, nicht bestätigte Waisenbereinigung,
app-/originbezogene Quote, native Transaktionsreserve oder Fragmentierung.
Der Quellbefund zeigt plausible Schreibverstärkung, quantifiziert aber keinen
dieser nativen Anteile. Weder „Gerät voll“ noch „Quota exakt bei 1.300“ ist
belegt.

### Entscheidungsmatrix und sicherer Erstumstieg

| Variante | Nutzen / Risiko | Rückkehr und erster Wechsel aus 1.4.2 |
| --- | --- | --- |
| Bestehendes Layout | Keine Formatmigration; vollständiges Neu-Schreiben auch unveränderter Daten, lange Records/Indexkeys und Doppelgeneration bleiben. | Aktives Paar bis bestätigtem Publish erhalten; Fehler-Staging gezielt bereinigen. Das bereits beobachtete Quota-Problem bleibt ungelöst. |
| Kompakt mit geteilten Werten | Wiederholte Werte einmal, kurze Referenzen; Kosten für Dictionaries, Identity-Lookup, Gruppen-/Such-/Seriensemantik und Validierung dürfen nicht verschwinden. Globale Dictionaries können selbst unbeschränkt wachsen. | Erste Konvertierung muss alten Bestand und vollständigen neuen Stand parallel halten. Alter Reader/Formatkennung für Rückkehr nötig. Geringere Endgröße beweist keinen freien Migrationsraum. |
| Unveränderliche Blöcke | Gleiche Blöcke zwischen Generationen teilen; kleine Änderungen können weniger schreiben. Reorder, gelöschte Referenzen und Volltausch können den Vorteil beseitigen; Manifest und Referenz-GC werden sicherheitskritisch. | Beim ersten Formatwechsel keine Blockwiederverwendung aus Legacy unterstellen. Alte und neue Manifestwurzel bis bestätigtem Wechsel schützen; GC nur nach erreichbaren Wurzeln, niemals anhand eines verlorenen Acknowledgements. |
| Seitenweise Kompression als Zusatz | Weniger logische Nutzbytes möglich; Dekodier-/CPU-/RAM-Kosten und Random-Page-Zugriff separat messen. Native Indizes komprimieren sich dadurch nicht automatisch. | Weiterhin Legacy plus vollständige erste neue Generation. Codec/Version/Längen- und Integritätsprüfung sowie alter Reader nötig; Node-zlib belegt keinen TV-Codec. |
| Private Datei-/Hybridablage | Potenziell kompakte unveränderliche Dateien; Rechte, Veröffentlichung, Dateireste und Konsistenz mit DB-Quelle sind zusätzliche Risiken. | Kein nachgewiesener größerer Speicherpool, keine vorausgesetzte atomare DB-/Datei-Transaktion. Ohne nachgewiesene Crash-/Publishsemantik kein sicherer Erstumstieg. |

Für einen späteren Entwurf gilt unabhängig vom Layout:

1. Nur nach gesonderter Freigabe: alten aktiven Katalog vollständig prüfen und
   geschützt behalten; keine automatische Sync/Reset-/Löschabkürzung.
2. Benötigten neuen Stand **einschließlich** Lookup-/Manifest-/Indexkosten und
   nativer Reserve abschätzen. Die native Reserve ist derzeit unbekannt;
   ein logischer Modellvergleich ersetzt keine sichere Platzprüfung.
3. Vor Publish Fehler/Abbruch: alte Kennung, Quelle, Auswahl und Resume behalten;
   nur eindeutig nicht erreichbare neue Daten begrenzt bereinigen. Schlägt
   diese Bereinigung fehl, Zustand und Waisen als offen melden.
4. Publish verbindet neue Wurzel, Quelle und aufgelöste Auswahl atomar.
   Bei unklarem Commit alle weiteren Mutationen sperren, tatsächliche
   Wurzel nach Terminalereignis/Neustart lesen und validieren. Niemals aus einem
   Timeout auf Rollback schließen.
5. Nach bestätigtem Publish alten lesbaren Stand als Rückkehrpunkt erhalten.
   Eine echte Rückkehr schaltet auch dessen Quelle und Auswahl konsistent;
   sie ist keine Wiederherstellung bereits gelöschter Gerätedaten.

**Entscheidung:** Kompakte Referenzen und unveränderliche Blöcke dürfen nur in
einem später freigegebenen isolierten nativen Versuch weiter geprüft werden.
Keine Produktvariante ist freigegeben. Wenn der erste zusätzliche vollständige
Stand nicht sicher untergebracht werden kann, bleibt der Wechsel blockiert;
ein kleineres Zielformat löst dieses Bootstrap-Problem nicht automatisch.

### Entwurf eines späteren begrenzten TV-Messprotokolls

**Nicht ausführbar und nicht freigegeben.** Dieser PR liefert kein TV-Projekt,
Paket oder Installationskommando. Vor Umsetzung unabhängige Prüfung und
ausdrückliche Betreiberfreigabe einholen; auch eine eigene App kann denselben
physischen Speicher belasten.

| Kontrolle | Feste Grenze des ersten, später separat zu genehmigenden Versuchs |
| --- | --- |
| Identität | Neue eigene App-, Paket- und DB-Identität, vor Signierung auf Nichtübereinstimmung mit StreamX und sämtlichen älteren Probes prüfen; keine Produktions-DB öffnen, auflisten oder upgraden. Kein `unlimitedstorage`. |
| Daten | Nur deterministische synthetische Daten, keine Downloads, Credentials, echten URLs oder privaten Einstellungen. Höchstens 100 Records **insgesamt**, eine Generation, maximal 50 Records pro Transaktion. |
| Logische Menge | Maximal 1 MiB nach vorab festgelegter UTF-8-JSON-Abrechnung einschließlich modellierter Schlüssel/Referenzen; jede Transaktion vor Einreihung gegen beide Gesamtgrenzen prüfen. Keine Aussage über native Bytes. |
| Zeit | 120 s Gesamtdeadline, 15 s Transaktionsdeadline, höchstens 5 s Grace für ein natives Terminalereignis. Keine automatische Wiederholung oder Erhöhung der Grenze. |
| Freigabe je Lauf | Standardmäßig nur Öffnen/Leerprüfung. Genau eine explizite Schreibfreigabe wird beim Start verbraucht. Nur ein Write und anschließend Close/Reopen/Read-Verifikation. Keine absichtliche Quotenfüllung, kein erzwungener Prozessabbruch. |
| Sofortiger Stopp | Quota, unerwartete Daten/Version, Timeout, fehlendes Complete/Abort, UI-/Geräteprobleme oder Betreiberabbruch. Bei unklarem Ausgang keine weiteren Schreib-/Cleanupversuche; Lauf als unbestätigt melden. |
| Ergebnis | Lauf-ID, Seed, App-/DB-Version, Record-/Batchzahlen, logische Bytes je Komponente, Zeit/Fehlerphase, erlaubter nativer Fehlername und Terminalzustand. Nach Reopen Inhalt ausschließlich gegen die lokale synthetische Sollmenge prüfen; nur aggregierte Resultate exportieren. |
| Löschung | Nicht Teil des ersten Versuchs. Später nur ausdrücklich bestätigt und ausschließlich eigene Probe-Daten; niemals StreamX bereinigen oder deinstallieren. Erfolg logischer Löschung ist kein Beweis physischer Rückgewinnung. |

Ein erfolgreicher begrenzter Write plus Reopen zeigt lediglich, dass **diese**
Menge in **dieser** Testidentität zu **diesem** Zeitpunkt persistierbar war;
die logisch geschriebenen Bytes sind nur eine beobachtete Nutzdaten-Untergrenze,
keine native Quotenhöhe. Ein Fehler benennt Phase und zulässigen Fehlercode,
nicht die globale oder verbleibende Produktivquote. Origin-/Appisolation,
anderer vorhandener Bestand, geteilte Gerätespeicherung und native Overheads
können die Übertragbarkeit verhindern. Keine Suche nach der maximalen
Gerätegrenze, kein Hochskalieren auf 10k/75k/100k am TV.

Weitere spätere Läufe für zwei Generationen, Abbruch, unklaren nativen Ausgang,
Wiederanlauf und bestätigte begrenzte Bereinigung benötigen jeweils eine neue
Prüfung und Freigabe. Host-Injektionen ersetzen diese Nachweise nicht.

### Private Tizen-Dateiablage: dokumentierte Möglichkeit, offene Sicherheit

Offizielle, versionierte Quelle ist Samsungs archivierte
[Filesystem-Referenz für Profil TV, Version 4.0](https://github.com/Samsung/tizen-docs/blob/66b2cae48724f1963998354975b4587d45f849c3/docs/application/web/api/4.0/device_api/tv/tizen/filesystem.html).
Die Rohquelle war abrufbar; die Live-Dokumentationsseiten von
`docs.tizen.org` und `developer.samsung.com` waren hier per DNS nicht erreichbar.
Die gerätespezifische Verfügbarkeit bleibt deshalb zusätzlich am Zielgerät zu
prüfen; dieser PR behauptet keinen API-Aufruf auf dem Samsung von 2018.

| Frage | Offizielle Aussage / offene Folgerung |
| --- | --- |
| Verfügbarkeit | TV-4.0-Referenz kennzeichnet Filesystem als verpflichtend (L7–11). `resolve`, `openStream` und `moveTo` sind seit 1.0 dokumentiert. Dies ist ein Versions-/Profilnachweis, kein Test der konkreten Firmware. |
| Privater Ort | `wgt-private` ist nur demselben Widget zugänglich; `wgt-package` ist read-only, `wgt-private-tmp` flüchtig (L465–475). Nicht die W3C File API mit diesem privaten Tizen-Zugriff verwechseln. |
| Rechte | `resolve` nennt `http://tizen.org/privilege/filesystem.read` (public); Erstellen/Schreiben/`moveTo` nennen `http://tizen.org/privilege/filesystem.write` (public). Keine dokumentierte Ausnahme für `wgt-private`; beide wären für den vorgeschlagenen Lese-/Schreibpfad gesondert zu genehmigen. Die [offizielle TV-Privilegliste](https://github.com/Samsung/tizen-docs/blob/66b2cae48724f1963998354975b4587d45f849c3/docs/application/web/reference/security-privileges-legacy.md#L7-L28) bestätigt die Deklarationspflicht. Hier wird kein Privileg ergänzt. |
| Veröffentlichung | `moveTo` meldet erfolgreichen Move und erwähnt, dass auf manchen Plattformen kein zusätzlicher Platz nötig ist (L1775–1816). Keine Zusage für atomaren Rename, Absturzfestigkeit oder diesen TV; keinesfalls als Platzgarantie verwenden. |
| Crash/Dauerhaftigkeit | `FileStream.close` flushes gepufferte Writes, warnt aber ausdrücklich, dass ausstehende Writes fehlschlagen können (L2569–2583). Kein dokumentiertes `fsync`-/Power-Loss-Versprechen und keine Transaktion zusammen mit IndexedDB. |
| Quote | Kein belastbarer Nachweis eines größeren oder getrennten Budgets. Dateidaten, IndexedDB und andere Apps können denselben physischen Speicher belasten; ein anderes API ist kein Quotenausweg. |

Ein denkbarer, **nicht implementierter** Ablauf wäre: eindeutig benannte neue
unveränderliche Dateien schreiben, schließen, erneut öffnen und vollständig
gegen Sollinhalt/Länge prüfen; erst danach Dateiwurzel und Quelle atomar in
IndexedDB veröffentlichen. Alte Dateien und alten Reader behalten. Nach
Neustart beide referenzierten Wurzeln prüfen und nur eindeutig unerreichbare
Dateien nach Bestätigung bereinigen. Zwischen Dateischreiben und DB-Commit
entstehen Waisen; ein bestätigter DB-Pointer garantiert nach Stromausfall noch
keine dauerhafte Datei. Daher bleiben native Fehler-/Crashnachweise und eine
sichere Rückkehrstrategie zwingende Blocker.

Kompressionsmessungen mit Node-zlib ändern diese Bewertung nicht. Weder zlib
noch `CompressionStream` werden für Tizen 4.0 vorausgesetzt. Vor einem späteren
TV-Entwurf Codec/API/Syntax einzeln prüfen; unkomprimierter Reader als
Fallback, Formatversion und begrenzte Dekodiergrößen wären erforderlich.

### Reproduzierbarer Hostversuch: Methode und Abrechnung

Implementierung:
[Hostbenchmark](../scripts/benchmark-storage-6b.js),
[isolierte Tests](../tests/storage-6b.test.js),
[aggregierte Rohwerte](PHASE-6B-STORAGE-BENCHMARK.json).
Keine Fixture-Dateien, Playlists oder vollständigen Records werden
persistiert/exportiert. Nur Node-Bordmittel, keine neue Abhängigkeit.

```sh
REPO=/home/runner/work/streamx-tizen/streamx-tizen
cd "$REPO"
node --check "$REPO/scripts/benchmark-storage-6b.js"
node --check "$REPO/tests/storage-6b.test.js"
node --test "$REPO/tests/storage-6b.test.js"
node --expose-gc "$REPO/scripts/benchmark-storage-6b.js" > /tmp/streamx-phase6b-reproduced.json
```

Default: Seed **6042026**, Größen **10 000 / 75 000 / 100 000**, jeweils
drei sequenzielle Wiederholungen in fester Reihenfolge, kein Warmup und keine
Randomisierung. Alle Rohzeiten je Wiederholung bleiben in der JSON-Datei;
keine statistische Signifikanz oder TV-Rangfolge daraus ableiten. Die Datei
enthält Host-/Node-/zlib-/CPU-Umgebung, Verhaltensreferenz und Quellprüfsummen.
Ein neuer Lauf hat andere Zeiten, Speicherstichproben und ggf. HEAD-Kennung,
muss aber bei gleichem Code/Seed dieselben logischen Größen liefern.

Der Generator mischt Live TV, Filme und Episoden; jeder 97. Datensatz
wiederholt seinen Vorgänger exakt. Lange synthetische `.invalid`-URLs enthalten
absichtlich stark wiederholte Pfade. Dies begünstigt Kompression und ist keine
Prognose für reale Anbieter. „Unverändert“ behält alle Einträge; „kleine
Änderungen“ ändert Gruppen im 997er-Abstand, verschiebt eine ganze Seite und
löscht einen Eintrag (daher N−1); „Volltausch“ ersetzt alle URLs. Die Löschung
verschiebt Seitengrenzen: auch eine kleine fachliche Änderung kann viele
Blöcke neu schreiben.

Je Größe/Wiederholung/Szenario werden Legacy, kompakt, unveränderliche Blöcke
und kompakt+zlib verglichen. Jeder Eintrag enthält separat `firstImport`,
`followingSync` und `firstMigrationFromLegacy`; beim ersten Formatwechsel wird
**keine** Wiederverwendung des bestehenden Legacybestands angerechnet.

| Feld / Komponente | Bedeutung und ausdrückliche Grenze |
| --- | --- |
| `shape.payloadBytes` | Serialisierte Datenseiten plus Metadaten/Dictionaries und ggf. Manifest. Legacy verwendet den tatsächlichen `Catalog.encodeRecord`, aber 100er-JSON-Seiten statt nativer Einzelobjekte; die Arrayzeichen sind Modellkosten. |
| `shape.indexKeyReferenceBytes` | Separater logischer Ansatz für Sekundärschlüssel samt Primärreferenz; einschließlich konservativ beibehaltenem vollständigem Identity-Index. Kein gemessener B-Baum-/Disk-/Quotaaufwand. |
| Dictionaries / Manifest | Generationlokale Gruppen-/URLwerte und geordnetes Blockmanifest sind nicht kostenlos. Blöcke enthalten volle URLs und teilen nur unveränderte vollständige Seiten; kompakt/zlib verwenden eine seitenweise URLtabelle. |
| `additionalWriteBytes` | Neu materialisierte logische Daten/Schlüssel plus Pointerwrite; kein kumulativer Write-Verkehr durch wiederholte Metadatenupdates, Validierung oder natives Journal. |
| `peakCoexistenceBytes` | Alter geschützter Stand plus nicht geteilte neue Daten/Indizes sowie Größenänderung des atomar ersetzten Pointers. Nicht einfach alte Größe plus Schreibverkehr: der Pointer wird ersetzt, nicht dauerhaft doppelt gespeichert. |
| `retainedPreviousAfterPublishBytes` / `afterCleanupBytes` | Belegung mit erhaltenem Previous gegenüber theoretischem Ziel nach späterer zulässiger Bereinigung. Kleiner Zielwert ist keine Erlaubnis zur sofortigen Löschung des Rückkehrstands. |
| `syntheticQuota` | Vergleich gegen exakten Modellpeak, Peak−1 sowie festes Budget „alter Stand + 10 %“. Bewusst künstliche Sensitivität, keine Schätzung der Produktivquote. Erster Import ohne alten Stand wird durch das relative 10-%-Budget nicht sinnvoll geprüft; dort Peak/Peak−1 verwenden. |
| `build`, `pageAccessAndDecode`, `singlePageAccessAndDecode` | Hostzeit und Prozess-CPU getrennt für Aufbau, vollständigen Seitenscan und Zugriff auf eine mittlere Datenseite samt benötigten URL-Dictionaryseiten. Keine native Indexsuche oder Browserdarstellung. |
| Speicherstichproben | Prozessweiter RSS/Heap an Messpunkten/Seitengrenzen, kein echter Peak, kein isolierter Codec-/Repo-RAM. Fixture, Referenzdaten, alte Läufe, GC und JIT beeinflussen die Werte; komprimierte und rohe Buffer bleiben im Hostmodell zugleich erhalten. |
| Batch | Maximal 100 Zeilen je modellierter Datenseite/Batch, ebenfalls höchstens 100 URLwerte je Dictionaryseite. Kein nativer Transaktionsbenchmark; reale 1.4.2-Appendgrenze bleibt 250 Einträge. |

Die geplanten Layouts sind keine vollständigen Repository-Implementierungen:
native Primärschlüsselallokation, Transaktionsreserven, Lease-/Fehlerberichte,
exakte Produktionsnavigation, Such-/Serienindex und alle M3U-Varianten sind
nicht vollständig nachgebildet. Der konservative Identity-Keyansatz zählt den
vollen Schlüssel, beweist aber keine beliebige Lookup-/Pagingsemantik.
Die gemessenen CPU-Kosten enthalten auch Aufbau/Serialisierung der Modelle,
nicht nur Codeczeit. Die Kompressionsarme verwenden sonst dieselbe
kompakte Darstellung und dieselben unkomprimierten Indexansätze; Kompression
ist somit ein getrennter Zusatzvergleich, kein Ersatz für Indexkosten.

Die Fehlerzustandsmaschine ist ein **gemeinsames vorgeschlagenes Protokoll**
für die Layouts, kein Aufruf ihres Produktivschreibpfads. Sie injiziert nach
1 300 modellierten Einträgen einen Appendfehler/Cancel, auch mit fehlschlagender
Bereinigung, sowie Commit-Ungewissheit vor/nach der angenommenen dauerhaften
Veröffentlichung und Cleanupfehler vor/nach Publish. Quelle und Auswahl wechseln
nur mit der aktiven Wurzel; unabhängige Filmpositionen/Einstellungen bleiben.
Previous und Waisen werden getrennt gezählt. „Neustart“ bedeutet erneutes Lesen
des angenommenen dauerhaften Modellstands, **keinen** Prozesskill,
Stromausfall, native Terminalzustellung oder bewiesene Crashdauerhaftigkeit.
Auch die 1 300er-Injektion reproduziert nur die Fehlerklasse, nicht das
native Timing oder die tatsächliche Commitgrenze der TV-Beobachtung.

### Aggregierte Ergebnisse des Hostversuchs

Messumgebung: Linux `7.0.0-1020-azure`, x64, Node `v24.22.1`,
zlib `1.3.2.1-motley-285e94b`, AMD EPYC 7763, vier sichtbare logische CPUs.
108 Läufe = drei Größen × drei Wiederholungen × vier Layouts × drei Szenarien.
`sourceReference` bezeichnet den Basisabgleich
`f7a41cb26db14fa36281b0020ae2da28c53adc61`, nicht einen behaupteten Commit
des damals noch uncommitteten Benchmarks. Dessen tatsächlicher Inhalt ist
durch `sourceSha256.benchmark` (`77f500e1…`) gebunden; die Verhaltensreferenz
steht separat in `behavioralReference`.

Die folgende Auswahl zeigt **kleine Änderungen** (N−1 neue Einträge), alle
logischen Größen in **Bytes**, keine native Belegung. Größen sind zwischen
den drei Wiederholungen deterministisch. Aufbauzeit ist der Hostmedian in ms;
alle Einzelzeiten und die übrigen Szenarien stehen in der Rohdatei.
„Schreiben“ ist der zusätzliche logische Bedarf beim **ersten** Wechsel von
Legacy; „Peak“ behält dabei den alten Legacykatalog.

| N | Layout | Neue Payload | Neue Indexkeys/-referenzen | Schreiben Erstwechsel | Peak Erstwechsel | Aufbau ms |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 10 000 | Legacy | 7 748 199 | 4 004 883 | 11 753 224 | 23 506 863 | 56,989 |
| 10 000 | Kompakt | 2 695 176 | 3 798 391 | 6 493 709 | 18 247 348 | 51,926 |
| 10 000 | Blöcke | 2 676 095 | 3 798 391 | 6 474 628 | 18 228 267 | 53,530 |
| 10 000 | Kompakt+zlib | 190 540 | 3 798 391 | 3 989 073 | 15 742 712 | 70,755 |
| 75 000 | Legacy | 58 665 664 | 30 600 776 | 89 266 582 | 178 533 407 | 484,758 |
| 75 000 | Kompakt | 20 501 220 | 29 072 612 | 49 573 974 | 138 840 799 | 415,337 |
| 75 000 | Blöcke | 20 286 569 | 29 072 612 | 49 359 323 | 138 626 148 | 456,392 |
| 75 000 | Kompakt+zlib | 1 430 617 | 29 072 612 | 30 503 371 | 119 770 196 | 608,785 |
| 100 000 | Legacy | 78 249 282 | 40 829 954 | 119 079 378 | 238 158 941 | 651,840 |
| 100 000 | Kompakt | 27 349 901 | 38 793 462 | 66 143 505 | 185 223 068 | 605,316 |
| 100 000 | Blöcke | 27 059 835 | 38 793 462 | 65 853 439 | 184 933 002 | 593,454 |
| 100 000 | Kompakt+zlib | 1 907 427 | 38 793 462 | 40 701 031 | 159 780 594 | 735,684 |

Die künstlichen Legacy-plus-10-%-Budgets betragen **12 929 158 /
98 193 662 / 130 987 674 Bytes**. Sämtliche ersten Wechsel überschreiten sie,
auch kompakt+zlib. Peak−1 scheitert und exakter Peak genügt definitionsgemäß
im Modell; diese beiden Kontrollwerte entdecken keine native Sicherheitsreserve.
Erstimport hat keinen geschützten Altbestand; seine Werte werden separat
als `firstImport` ausgewiesen, nicht mit Erstumstieg gleichgesetzt.

Für den **späteren** Blockabgleich aus einem bereits konvertierten
100k-Blockkatalog ergibt sich:

| Szenario | Wiederverwendete Datenseitenbytes | Zusätzlich schreiben | Peak mit Previous |
| --- | ---: | ---: | ---: |
| Unverändert | 26 992 665 | 38 861 308 | 104 715 139 |
| Kleine Änderungen | 26 439 | 65 827 000 | 131 680 831 |
| Volltausch | 0 | 65 853 973 | 131 707 804 |

Hier werden **nur Datenseiten geteilt**, nicht generationgebundene
Indexeinträge, Dictionaries oder das Manifest. Deshalb ist auch ein
unveränderter Abgleich nicht schreibfrei. Die positionsgebundenen Seiten
verlieren nach einer Löschung fast jede Wiederverwendung. Inhaltlich stabil
partitionierte Blöcke oder geteilte Indexbäume wären ein **anderer, noch nicht
gemessener Entwurf**, keine hier nachgewiesene Optimierung.

Kompression separat, 100k / kleine Änderungen, Mediane aus drei Läufen:

| Hostmessung | Kompakt unkomprimiert | Gleiches Layout + zlib |
| --- | ---: | ---: |
| Payloadbytes einschließlich Dictionary | 27 349 901 | 1 907 427 |
| Unkomprimierte Indexkeys/-referenzen | 38 793 462 | 38 793 462 |
| Aufbau Wandzeit / Prozess-CPU ms | 605,316 / 679,067 | 735,684 / 749,539 |
| Vollscan/Dekodierung Wandzeit / Prozess-CPU ms | 55,381 / 55,803 | 180,327 / 296,557 |
| Einzelne mittlere Seite Wandzeit / Prozess-CPU ms | 0,158 / 0,145 | 0,214 / 0,193 |
| Höchste RSS-Stichprobe beim Aufbau, Bytes | 817 577 984 | 802 775 040 |
| Höchste Heap-Stichprobe beim Aufbau, Bytes | 254 756 904 | 208 195 112 |

CPU kann wegen Prozess-/GC-Arbeit und Parallelität über der Wandzeit liegen.
Die RSS-/Heapwerte sind **keine isolierte Codec-RAM-Differenz** und wegen
Messreihenfolge und vorherigen Allokationen nicht kausal vergleichbar.
Die Einzelmessung öffnet eine vorhandene In-Memory-Seite und erforderliche
Dictionaryseiten; sie rekonstruiert keine katalogweiten Duplikatordinale und
misst keinen nativen Identity-Lookup. Der starke Payloadgewinn kompensiert
nicht die unveränderten Indexkosten und belegt keinen Tizen-Codec.

Fehlerprotokoll nach modelliertem Wiederanlauf, für alle Layoutvergleiche
dieselbe Zustandsmaschine, aktive Sollmenge jeweils 10k:

| Injektion | Aktiv / Quelle / Auswahl | Geschützter Previous | Waisen nach Wiederanlauf |
| --- | --- | ---: | ---: |
| Appendfehler nach 1 300, Cleanup bestätigt | Alt / alt / alt | 0 | 0 |
| Cancel nach 1 300, Cleanup bestätigt | Alt / alt / alt | 0 | 0 |
| Appendfehler nach 1 300 plus Cleanupfehler | Alt / alt / alt | 0 | 1 Generation / 1 300 Einträge |
| Unklar, dauerhafter Publish nicht erfolgt | Alt / alt / alt | 0 | 1 Generation / 10 000 Einträge |
| Unklar, dauerhafter Publish erfolgt | Neu / neu / neu | 10 000 | 0 |
| Preflight-Cleanupfehler | Alt / alt / alt; kein Append | 0 | 1 Generation / 200 Einträge |
| Cleanupfehler nach Publish | Neu / neu / neu | 10 000 | 1 Generation / 200 Einträge |
| Erfolg | Neu / neu / neu | 10 000 | 0 |

Während Ungewissheit verweigert das Modell Mutationen; geschützte aktive/
Previous-Generationen werden nie gelöscht. Der Commitausgang wird für das
Modell als bekannt vorgegeben; die Aufhebung der Sperre beweist keine native
Reconciliation. Resume und Einstellungen werden unverändert als unabhängige
Slots geführt, nicht als vollständige Serialisierung realer Filmpositionen.
Eine echte Resume-/Auswahlmigration und Persistenz über Prozess-/Stromausfälle
bleiben spätere gesonderte Nachweise. Insbesondere macht ein Cleanupfehler
den alten Bestand nicht automatisch ungültig und ein erfolgreicher Publish
eine anschließende Cleanupstörung nicht zum Rollback.

### Prüfung, verbleibende Nachweise und Rückkehrpunkt
### Prüfung, verbleibende Nachweise und Rückkehrpunkt

Auf dem Host vor Abschluss der Benchmark-Arbeit ausgeführte bestehende
Prüfungen (Exit 0, keine Änderung ihrer Implementierung):

| Befehl ab Repository-Wurzel | Exaktes Ergebnis |
| --- | --- |
| `node --check scripts/benchmark-storage-6b.js` und `node --check tests/storage-6b.test.js` | Beide Exit 0. |
| `node --test tests/storage-6b.test.js` | 6 Tests, 6 bestanden, 0 fehlgeschlagen; Determinismus, tatsächlicher Legacyencoder, kompakte/zlib-Roundtrips, Blockgleichheit und Bilanzformeln, Fehler-/Schutzprotokoll, aggregierte Ausgabe/Erstumstieg. |
| `node --expose-gc scripts/benchmark-storage-6b.js` | Exit 0; 108 Läufe, Seed 6042026, drei Wiederholungen. Quellprüfsummen und deterministische Größen vom Benchmark-Autor geprüft. |
| `node --test --test-concurrency=1 tests/*.test.js` | 763 Tests, 763 bestanden, 0 fehlgeschlagen, 0 übersprungen; 273 398,346388 ms. Die Shell-Dateiliste wurde vor Anlage der neuen 6B-Tests expandiert; deren Ergebnisse werden separat ausgewiesen. |
| `node --expose-internals scripts/check-es5.js` | Alle 18 externen Produktivdateien und 21 Inline-Startmarker bestanden. |
| `node scripts/validate-offline.js` | PASS: Struktur, Reihenfolge, DOM-IDs, Datenschutz, Manifestidentität und Speicherisolation. |
| `python scripts/validate-project.py` | PASSED, einschließlich Tizen-4.0-Manifest und expliziter Synchronisierung. |
| `node scripts/prepare-release.js --check` | PASS: 22 öffentliche Dateien plus lokaler Konfigurationsslot; private Konfiguration nicht gelesen, kein Paket gebaut. |
| `node --expose-internals --test tests/tizen4-avplay-probe/host.test.js` | 45 Tests, 45 bestanden, 0 fehlgeschlagen/übersprungen. |
| `node --expose-internals tests/tizen4-avplay-probe/scripts/validate.js` | PASS: fünf ES5-Runtime-Dateien und Labgrenzen. |
| `python -c "import xml.etree.ElementTree as ET; ET.parse('tests/tizen4-avplay-probe/config.xml')"` | Exit 0; isoliertes Manifest als XML lesbar. |
| `node scripts/check-layout.js /usr/bin/google-chrome` | Exit 0; beide Auflösungen 1920×1080 und 1280×720. |
| `node scripts/check-detail-geometry.js /usr/bin/google-chrome` | Exit 0; Detail-/Resize-/Fokusprüfungen im synthetischen Browseraufbau. |
| `node scripts/check-player-settings.js /usr/bin/google-chrome` | Exit 0; beide Auflösungen, fiktive Daten und AVPlay-Testdoppel. |

Die acht bestehenden Benchmark-Aufrufe aus dem Workflow wurden ebenfalls
erfolgreich ausgeführt (jeweils Exit 0, kein neuer TV-Nachweis):

```sh
node scripts/benchmark-phase3c.js
node --expose-gc scripts/benchmark-playlist.js
node --expose-gc scripts/benchmark-repository.js
node --expose-gc scripts/benchmark-series-index.js a31336b382b76d81681028b1192015e4e7830327
node --expose-gc scripts/benchmark-series-progressive.js 16763e1d39093d71160e6436fb23c2f99b4c85fe 3
node --expose-gc scripts/benchmark-offline-app.js
node --expose-gc scripts/benchmark-phase2f.js baseline
node --expose-gc scripts/benchmark-phase2f.js optimized
```

Ihre Vergleichscommits sowie die bestehende Integritätsreferenz
`370c03b7ff53053d9ec2b7fea79923726c36b881` wurden vorab mit
`git fetch --no-tags --depth=1 origin <SHA>` geladen.
Keine Ergebnisdateien dieser unveränderten Baseline-Benchmarks übernommen.

**CI getrennt:** Die untersuchte PR-Validierung
[50884456271](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/50884456271)
stand auf `action_required`, ohne Jobs und ohne Fehlerlogs. Das ist kein grüner
CI-Nachweis für diesen Analyse-Stand. Die Basis
[50882703131](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/50882703131)
war erfolgreich. Der Workflow bleibt entsprechend dem reinen Analyseumfang
unverändert; seine explizite Testliste enthält die neuen isolierten
6B-Tests noch nicht. Diese müssen separat mit dem unten dokumentierten Befehl
ausgeführt werden; keine automatische CI-Abdeckung behaupten.

**Tizen 4.0:** Keine neue Syntax oder API im Produkt, kein Schemawechsel,
keine Manifest-/Identitäts-/Rechteänderung. Moderne Node-Syntax, `Buffer` und
zlib gehören ausschließlich zum Host. Kein WGT erstellt, signiert oder
installiert; kein TV-Zugriff, Sync, Reset, Migration oder Löschvorgang.

**Offen und nicht durch diesen PR zu erledigen:** unabhängige Prüfung und
Architekturentscheidung; genehmigte isolierte native Wiederholungen mit
Terminalereignissen und Reopen; begrenzte TV-Messung mit eigener Identität;
nach gesonderter Produktfreigabe zwei erfolgreiche Aktualisierungen und
H1–H3 inklusive Fehlererhalt, Auswahl/Resume, sicherer AVPlay-Behandlung und
vollständiger Katalogprüfung auf dem physischen GQ55Q8FNG. Kein absichtlich
ausgelöster Quota-/Crashversuch in der Produktiv-App.

**Risiko und Rückkehrpunkt:** Logische Einsparung kann native Kosten verdecken;
der erste Wechsel kann trotz kleinerem Zielformat scheitern, und eine
Cleanup-Störung kann zusätzlichen Platz belegen. Als Quell-Rückkehrpunkt dient
der Dokumentationsstand `2b42a7935a5c5261185ebe16efb7cb69e822f945`, Verhalten
unverändert `c70a72e73919a32a74184daaa03f3127af0792a0`. Nur die isolierten
Benchmark-/Test-/Dokumentationsänderungen zurücknehmen; kein Gerätedowngrade
oder Wiederherstellen von TV-Daten wird dadurch zugesichert.

Der anfänglich ältere Checkout wurde ausschließlich im Arbeitsbranch mit der
angeforderten Dokumentationsbasis abgeglichen. Der maßgebliche Review-Diff ist
gegen `chore/phase-6a-tv-acceptance-1.4.2`, nicht gegen das ältere `main`;
Produktdateien aus diesem Basisabgleich sind keine Änderungen dieses Auftrags.
