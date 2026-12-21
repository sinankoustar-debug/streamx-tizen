# Phase 6C.0 – Synchronisierung ohne Performanceverlust

## Entscheidung und Grenzen

**Keine Variante ist zur Produktimplementierung freigegeben.** Die heutige
Doppelgeneration bleibt die Kontrollvariante, löst den beobachteten
Quota-Fehler aber nicht nachweislich. Ein unveränderter Katalog könnte nach
vollständigem, exaktem Vergleich ohne neue Generation behandelt werden; das
ist keine Lösung für Änderungen. Direktes In-place-Delta mit einem großen
atomaren Schreibvorgang wird wegen erwarteter Sperr- und Bedienungsrisiken
verworfen. Gemeinsame Blöcke ändern den Lesepfad und bleiben ein begrenzter,
isolierter Forschungsansatz, keine Empfehlung zur Integration. Eine Datei
als Download-Puffer spart die zweite IndexedDB-Generation nicht; eine Datei
als einziges Rollback wird wegen ungeklärter Haltbarkeit, Quote und fehlender
medienübergreifender Atomarität verworfen. Kompression im normalen Lesepfad
wird verworfen.

Arbeitsbasis: `2b42a7935a5c5261185ebe16efb7cb69e822f945`, TV-Verhaltensreferenz
`c70a72e73919a32a74184daaa03f3127af0792a0`. Der Zielcommit ist Vorfahr des
Arbeitsbranches. Der [TV-Bericht](STREAMX-1.4.2-TV-ACCEPTANCE.md) beschreibt
`REPO_QUOTA / QuotaExceededError / append` bei angezeigten 1.300 Einträgen;
danach blieb der alte Katalog beim Neustart nutzbar. Die Anzeige ist weder
eine feste Grenze noch ein Nachweis vollständiger Bereinigung. Laut [#77](https://github.com/sinankoustar-debug/streamx-tizen/issues/77)
meldete Samsung später 1,83 GB frei; das belegt weder IndexedDB-Reserve noch
unabhängige Datei-Quote. [#24](https://github.com/sinankoustar-debug/streamx-tizen/issues/24)
und #77 bleiben offen. [#78](https://github.com/sinankoustar-debug/streamx-tizen/pull/78)
ist ausschließlich Referenz; seine Messdaten und sein Modell sind nicht in
diesem Arbeitsstand integriert. Keine TV-Aktion oder Produktänderung erfolgte.

## Tatsächlicher Lesepfad und Kosten

[`idb-store.js`](../js/idb-store.js) legt Einträge unter
`[catalogId, sequence]` ab, mit `byType [catalogId,type,sequence]`,
`byGroup [catalogId,type,groupId,sequence]` und eindeutigem
`byIdentity [catalogId,stableId]`. Gruppenmetadaten verwenden
`byGroupOrder [catalogId,type,firstSequence]` und `byCatalog`. Die aktive
Katalog-/Quellkombination liegt in `appState`. Seiten lesen per exklusivem
Sequenz-Cursor über die nativen Indizes; sie validieren **jeden gelieferten
Eintrag**. Repository-Seiten erlauben maximal 250 Treffer und 1.000 gescannte
Zeilen; eine Suche kann wegen des Scanlimits weniger Treffer liefern.
UI-Seiten verwenden meist 100 Einträge bzw. 50 Gruppen; der Serienindex liest
250 Einträge je Abfrage ([Repository](../js/catalog-repository.js),
[Browser](../js/catalog-browser.js), [Serien](../js/series-browser.js)).

Vor der ersten Ansicht steht die schnelle Paar-/Metadatenprüfung, **kein
vollständiger Inhaltsbeweis**. Der anschließende Hintergrund-Audit prüft
höchstens 50 Einträge bzw. 25 Gruppen je Abschnitt, gibt Vordergrundarbeit
Vorrang und quarantänisiert einen nachgewiesen beschädigten aktiven Stand;
Speicher-/I/O-Fehler allein begründen keine Rückschaltung. Andere vollständige
Validierungen verwenden bis zu 250 Einträge pro Batch. Diese Grenzen sind
nicht die 250 Zeilen des Serienindex.

[`catalog.js`](../js/catalog.js) bildet eine längenkodierte Identität aus Typ,
ID, URL, Name, Gruppe und Logo, ergänzt um ein Vorkommensordinal für identische
Duplikate. Diese Identität enthält private Daten. Gespeicherte
Navigationspräferenzen verwenden dagegen begrenzte Hashes und numerische
Referenzen; keine URL-haltige Identität gehört in Präferenzen oder Diagnose.
Eine URL-, Gruppen- oder Titeländerung ist unter diesem Vertrag eine neue
Identität; gleiche Titel oder Positionen allein reichen nicht. Bei identischen
Duplikaten ist eine individuelle Zuordnung nach Einfügung/Löschung ohne
zusätzliche verlässliche Information nicht eindeutig. Sichere Gleichheit
erfordert den Vergleich vollständiger normalisierter Werte, Reihenfolge und
Multiplizität; ein Hash allein darf keine Gleichheit beweisen.

Der Import vergibt für jede Staging-Generation eine neue `catalogId`, schreibt
pro Eintrag einen neuen zusammengesetzten Primärschlüssel und drei
generationsgebundene Sekundärindex-Einträge; beim Append wird zudem die
Duplikatanzahl über `byIdentity` ermittelt. Selbst identische Inhalte sind in
einer anderen Generation andere Records und Indexschlüssel. Die aktuelle
Validierung verlangt passende `catalogId` und lückenlose Sequenzen. Daher kann
der Zeigerwechsel alte Einträge **nicht direkt** in einer neuen Generation
referenzieren. Löschen am Anfang ändert alle nachfolgenden Sequenzen und deren
Sortierindizes; Umordnen kann dasselbe bewirken. Ein gemeinsamer Nutzdatenpool
bräuchte Referenzen und neue Indizes/Validierung; dies ist eine andere
Architektur und verändert potenziell die Kosten jedes Lesens.

Der heutige manuelle Sync validiert die aktive Generation, trennt eine
eventuell ältere Recoverygeneration erst danach ab, bereinigt zulässige
verwaiste Daten, lädt den gesamten Text, schreibt in 250er-Batches, versiegelt
und validiert den Stagingbestand und bereitet die Ansicht vor. Erst eine
IndexedDB-Transaktion veröffentlicht Complete-Metadaten, aktiven Zeiger,
Quelle und gegebenenfalls remappte Navigation. Die Spiegelung danach ist
reparierbar. Der alte aktive Bestand bleibt vorher lesbar und nachher als
vorherige Generation geschützt. Timeout ist kein Commitbeweis; unklare
Schreibausgänge sperren weitere Mutationen bis zur Klärung
([Repository](../js/catalog-repository.js), [Transaktionen](../js/idb-store.js)).
Bei unverändertem Lesevertrag bleiben vollständige neue Datensätze, drei
Eintragsindizes, Gruppenmetadaten und Validierung für einen echten
Generationswechsel erforderlich; ein unverändertes Ergebnis kann lediglich
den **gesamten** Wechsel vermeiden.

## Varianten und Szenarien

| Variante | Unverändert / kleine Änderung | Anfangslöschung, Umsortierung, Duplikat oder URL-Wechsel | Volltausch und Entscheidung |
| --- | --- | --- | --- |
| A: heutige Doppelgeneration | Immer vollständiger Neuaufbau; sichere Kontrolle, teuer | vollständiger Aufbau; Reihenfolge und Duplikate werden neu kodiert | volle Koexistenz; auf TV bereits Quota-Fehler, keine Lösung bewiesen |
| B0: exakter No-op | Nach vollständigem Vergleich null Katalogzeilen schreiben, nur wenn auch Quelle/semantischer Zustand passend sind; andernfalls Quelle ausschließlich atomar mit gültigem Paar veröffentlichen | kein No-op; Vergleich darf Duplikate, Reihenfolge und alle Felder nicht auslassen | fällt auf A zurück; nur separat messbare Hypothese, keine allgemeine Lösung |
| B1: In-place-Delta | Theoretisch nur geänderte Records; eine große Transaktion wäre zur atomaren Sicht notwendig | Verschiebung kann fast alle Schlüssel ändern; Duplikatordinal und URL-Identität erfordern sichere Neuordnung | lange konkurrierende Schreibtransaktion, keine gesicherte unabhängige Vorversion; **verwerfen** |
| B2: unveränderliche gemeinsame Blöcke | Gleiche Nutzdaten eventuell wiederverwendbar, aber Manifest und generationsgebundene Such-/Sortierindizes bleiben | feste Seitengrenzen verschieben sich; Duplikate und Umordnung müssen exakt abgebildet werden; Änderung kann fast alle Blöcke betreffen | neuer Lese-/Identitätsvertrag, Migration und zusätzlicher Zugriff; nur isolierter Versuch, keine Integrationsfreigabe |
| C: private Datei während Sync | Datei kann Eingabe/Prüfdaten puffern, nicht A ersetzen | gleiche Identitäts- und Indexkosten wie A | beim finalen Schreiben A plus Datei; keine belegte Quotenentlastung; Datei-Rollback allein verwerfen |

Ein Vergleich muss neben Name, Typ, ID, URL, Gruppe und Logo auch Reihenfolge,
Normalisierung, Duplikatordinal, Metadaten und Quelle berücksichtigen. Bei
geänderter URL darf eine heuristische Titelübereinstimmung weder Wiedergabe
noch Filmposition einer anderen Quelle zuordnen. Fehlende oder mehrdeutige
Zuordnung fällt sicher zurück, ohne Autoplay. Suche und Serienindex sind
generationsgebunden zu verwerfen bzw. kontrolliert neu aufzubauen; sichtbarer
Fokus, Auswahl, laufendes AVPlay und unabhängige Resume-History dürfen nicht
beschädigt werden. Ein No-op erfordert ebenfalls die bestehende
Integritätsprüfung; zusätzliche Vergleichsarbeit während Wiedergabe kann
bereits eine Verschlechterung sein und muss gemessen werden.

## Private Tizen-Dateien und gleichzeitiger Platz

Die offizielle [Tizen-4.0-TV-Filesystem-Referenz](https://docs.tizen.org/application/web/api/4.0/device_api/tv/tizen/filesystem.html)
und Samsungs [Filesystem-API](https://developer.samsung.com/smarttv/develop/api-references/tizen-web-device-api-references/filesystem-api.html)
beschreiben virtuelle Speicherorte: `wgt-package` ist schreibgeschützt,
`wgt-private` ist widgetprivat, `wgt-private-tmp` flüchtig. Laut
[Samsung-Dateileitfaden](https://developer.samsung.com/smarttv/develop/guides/data-handling/managing-file-operations.html)
werden private Dateien bei Deinstallation entfernt, temporäre Dateien bei
App-Ende bzw. Runtime-Neustart; die API formuliert für temporäre Daten
„können entfernt werden“. Samsungs [FAQ](https://developer.samsung.com/smarttv/develop/faq/data-and-file-handling.html)
nennt Erhalt von App-Daten über Ausschalten und Updates, Löschung bei
Deinstallation. Ein Absturz-, Flush-, Reset- oder Stromausfallvertrag für
einzelne Dateien ist damit nicht bewiesen.

Der Samsung-Leitfaden nennt `filesystem.read` und `filesystem.write` im
Manifest. Das aktuelle [Manifest](../config.xml) enthält diese Rechte nicht;
eine Berechtigungsänderung ist nicht genehmigt. Die Websuche lieferte
indexierte Auszüge offizieller Quellen, direkter Abruf war in dieser Umgebung
blockiert; insbesondere die genaue Anwendbarkeit einzelner Methoden/Rechte
auf dem 2018er Gerät muss vor jedem isolierten Versuch anhand der 4.0-Referenz
erneut geprüft werden. Keine Quelle belegt eine feste Datei-Quota, eine
unabhängige Quote gegenüber IndexedDB, verfügbare Bytes oder eine atomare
Datei-/IDB-Transaktion. `wgt-private` ist kein Beweis für Verschlüsselung.
Quellen, URLs und Zugangsdaten nicht protokollieren; private Dateien nur nach
separater Sicherheits- und Rechteprüfung, mit minimiertem Inhalt und
explizitem Lebenszyklus erwägen. Löschen sensibler Dateien garantiert keine
physische Flash-Bereinigung.

Bezeichne alte bzw. neue vollständige IDB-Generation inklusive Metadaten und
Indizes als `O` und `N`, Datei als `F`, Transaktions-/Engine-Mehrbedarf als
`T`, sonstige Daten als `S`. Beim finalen Staging benötigt A logisch
mindestens `S + O + N`, bei Dateipuffer auf dem Dateisystem zusätzlich `F`;
der tatsächliche physische Bedarf ist `S + O + N + T` und unbekannt. Bei
gemeinsamer Quote kann `F` den Engpass sogar verschärfen; bei getrennter Quote
bleibt der IDB-Bedarf dennoch `O + N`. Temporärer Downloadersatz allein
entfernt keine Records oder Indizes der alten Generation. B2 benötigt beim
ersten Umstieg `O + neuer Pool + neues Manifest + neue Indizes + T`, nicht
lediglich den Delta-Anteil. Ein Dateijournal für In-place-Änderungen müsste
zusätzlich vollständige, geprüfte Wiederherstellungsdaten und Platz für deren
Rückschreiben garantieren; eine vorhandene Datei garantiert weder Platz noch
atomare Rückspielung.

## Zustandsübergänge und Wiederanlauf

| Fall | A und C mit IDB-Staging | B0 / B2 als Entwurf | B1 / Datei-Rollback |
| --- | --- | --- | --- |
| Start | Aktives Paar prüfen; nur expliziter Sync; kein automatischer Download | dieselbe Regel; B0 vergleicht vollständig, B2 baut geschützten Kandidaten | ausgeschlossen |
| Schreibfehler, Quota, Abbruch, Teilimport | Vor Veröffentlichung bleibt altes Paar aktiv; Staging nur geschützt und nach sicherer Klärung bereinigen; Fehlschlag melden, kein Reset | alter Stand bleibt aktiv; unvollständiges Manifest niemals veröffentlichen; B0 fällt sicher auf Fehler/A zurück | teilweise In-place-Schritte dürfen nicht sichtbar werden; Datei allein beweist das nicht |
| Absturz vor Commit / verlorene Datei | Persistentes Paar erneut prüfen; unvollständiges Staging bleibt unveröffentlicht; verlorener Puffer bedeutet Sync fehlgeschlagen | identisch; unreferenzierte Blöcke nicht voreilig löschen; B0 darf keinen ungeprüften Erfolg melden | Rollback ohne vollständiges haltbares Journal nicht beweisbar |
| unklarer Commit | Mutationen sperren; natives Ergebnis abwarten bzw. nach Neustart dauerhaftes Paar und Konsistenz lesen, nicht blind erneut schreiben oder löschen | derselbe Fence; Manifest, Quelle und Navigation müssen im selben IDB-Commit gebunden sein | Datei und IDB haben keinen gemeinsamen Commit; nicht freigegeben |
| Commit bestätigt | neues Paar konsistent, alte aktive Generation als Recovery geschützt; Spiegel ggf. reparieren | nur vollständig verifizierten Stand veröffentlichen, Leser nicht mit Mischversion bedienen | fehlt sicherer atomarer Vertrag |
| kein Platz für Rollback / Bereinigung fehlgeschlagen | aktive Daten und Quelle erhalten; Fehler zeigen, weitere Verarbeitung gegebenenfalls sperren; kein automatisches Löschen | ohne nachgewiesenen Platz und Schutz nicht beginnen bzw. abbrechen | keine erzwungene Neueinrichtung; Variante nicht einsetzen |

Das ist ein **Entwurfsvertrag**, kein Nachweis nativer Absturzsicherheit. Bei
Korruption aktive Generation quarantänisieren und nur den bereits validierten,
passenden Recovery-Paarpfad verwenden; sonst sicherer Fehlerzustand. Auswahl,
Suche, Fokus und laufende Wiedergabe sind während und nach Veröffentlichung
gesondert zu prüfen; Einstellungen und unabhängige Filmpositionen bleiben
erhalten. Keine automatische Löschung zur Platzgewinnung und kein
automatischer Abgleich beim App-Start.

## Synthetischer Vergleich: Messung, Schranke, unbekannt

Die folgenden **bereits in #78 gespeicherten** Hostmodellwerte stammen aus
[Rohdaten](https://github.com/sinankoustar-debug/streamx-tizen/blob/4b199d5723f85c5042eb07acfa7e0b1e391fdf58/docs/PHASE-6B-STORAGE-BENCHMARK.json)
und [Modell](https://github.com/sinankoustar-debug/streamx-tizen/blob/4b199d5723f85c5042eb07acfa7e0b1e391fdf58/scripts/benchmark-storage-6b.js):
Seed 6042026, 3 Wiederholungen, Linux x64/Node v24.22.1, synthetische
Lang-URLs, Live/Film/Serie und Duplikate. `smallChanges` ändert Gruppen,
verschiebt eine Seite und löscht einen Eintrag. 100-Zeilen-Modellseiten sind
**nicht** die 250er-Produkt-Append-Batches. Bytes sind logisches UTF-8-JSON
inklusive geschätzter Schlüssel/Referenzen, nicht native IDB-Bytes, kein
physischer Speicher und keine TV-Quote. Schreibvolumen ist nicht kumulierte
Transaktionsverstärkung; Engine-Overhead, Sperrzeiten und Dateisystem sind
nicht gemessen. Median der drei Prozessmessungen, Speicher prozessweit an
Seitengrenzen abgetastet und von vorherigen Läufen beeinflusst.

| Einträge | Folgesync kleine Änderung | Logisch geschrieben MB | Spitze MB | Erstwechsel von 1.4.2 Spitze MB | Indexschätzung MB | Aufbau CPU ms | Prozess-RSS MB |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 10.000 | A | 11,75 | 23,51 | 23,51 | 4,00 | 57,26 | 313,97 |
| 10.000 | B2-Modell | 6,45 | 12,92 | 18,23 | 3,80 | 54,28 | 322,54 |
| 75.000 | A | 89,27 | 178,53 | 178,53 | 30,60 | 547,76 | 649,70 |
| 75.000 | B2-Modell | 49,33 | 98,69 | 138,63 | 29,07 | 505,75 | 631,29 |
| 100.000 | A | 119,08 | 238,16 | 238,16 | 40,83 | 718,89 | 796,95 |
| 100.000 | B2-Modell | 65,83 | 131,68 | 184,93 | 38,79 | 676,34 | 800,57 |

MB bedeutet hier 1.000.000 Bytes. Die B2-Werte modellieren einen anderen
Datensatzaufbau, nicht ein implementiertes atomar wiederherstellbares Delta.
Bei 100.000 Einträgen werden im B2-Modell unverändert 26.992.665 Bytes
Seitennutzdaten wiederverwendet, bei kleiner Änderung nur 26.439 und bei
Volltausch null. Die Löschung verschiebt feste Seitengrenzen. Trotzdem werden
Indizes vollständig neu geschätzt. Erstwechsel und Folgesync sind getrennt:
im 100k-Modell überschreiten alle untersuchten Erstwechsel die künstliche
Budgetannahme `alter Bestand + 10 %` von 130.987.674 Bytes; daraus folgt
keine Aussage über die reale TV-Quote.

Bei 75.000 kleinen Änderungen betrug die mediane Host-Aufbauzeit A 484,76 ms
und zlib 608,78 ms; der Zugriff auf eine mittlere Modellseite 0,1676 bzw.
0,2112 ms, jeweils rund 26 % langsamer. Diese Hostwerte messen weder erste
TV-Liste noch TV-Latenz. Das blockbasierte Modell misst ebenfalls keinen
nativen IDB-Seitenzugriff oder vollständigen Identitätslookup. Die zlib-Werte
rechtfertigen keine Dekompression für die normale Nutzung.

Für einen zusätzlichen **deterministischen Rechenfall** seien `n` eindeutige,
gleich große synthetische Records in stabiler Reihenfolge gegeben; bei
„1 %“ ändern sich genau `n/100` URLs ohne Positionsänderung. Bei einer
Anfangslöschung verschieben sich `n-1` Sequenzen; beim Volltausch ändern sich
alle `n`. Die Tabelle zählt betroffene Eintragspositionen, nicht native
Schreiboperationen oder Bytes:

| n | exakter No-op B0 | 1 % URL B1 | Anfangslöschung B1 | Volltausch B1 | A: neue Positionen |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 10.000 | 0 | 100 | 9.999 + 1 Löschung | 10.000 | 10.000 |
| 75.000 | 0 | 750 | 74.999 + 1 Löschung | 75.000 | 75.000 |
| 100.000 | 0 | 1.000 | 99.999 + 1 Löschung | 100.000 | 100.000 |

Diese Schranke nimmt eine bereits sichere exakte Zuordnung an; sie umfasst
keine Gruppen, Quelle, Metadaten, Transaktionsjournal oder Validierung.
Eine reine URL-Änderung betrifft insbesondere `byIdentity`; eine verschobene
Sequenz verändert Primärschlüssel sowie `byType` und `byGroup` und deren
Primärschlüsselreferenzen. A benötigt drei neue Sekundärindex-Zuordnungen pro
Eintrag plus Gruppenindizes. Umordnung im schlimmsten Fall betrifft alle
Positionen; identische Duplikate haben keine eindeutig rekonstruierbare
Einzelidentität. Diese Zahlen sind keine Messung von Index-I/O.

Für alle drei Größen verlangt ein vollständiger Vergleich mindestens `n`
Eingabeprüfungen und im allgemeinen Fall `n` Vergleiche gegen den alten
Inhalt; Paging bei 250 ergibt mindestens 40 / 300 / 400 Inhaltsbatches,
ohne Zusatzabfragen. Ein unbeschränktes RAM-Matching kostet `O(n)`;
begrenztes Paging reduziert Arbeitsspeicher, kann aber zusätzliche
Indexzugriffe benötigen. Vollständige Integritätsprüfung bleibt `O(n)`.
Native CPU, RAM-Spitzen, Batch- und Sperrdauer, tatsächliche Indexoperationen,
Datei-I/O und physische Spitzenbelegung sind für B0/B1/B2/C **unbekannt**;
B1 kann bei einer einzigen großen Schreibtransaktion konkurrierende
IDB-Leser verzögern. Kleine Batches allein machen In-place-Updates nicht
atomar. Auch die 6B-Modellwerte für Fehler nach 1.300 sind keine echten
Crash-, Quota- oder Sperrtests.

Reproduktion der gespeicherten Rohdaten ohne Produktänderung, aus einem
Checkout mit Zugriff auf das Referenzobjekt:

```sh
git fetch --no-tags origin 4b199d5723f85c5042eb07acfa7e0b1e391fdf58
git show 4b199d5723f85c5042eb07acfa7e0b1e391fdf58:docs/PHASE-6B-STORAGE-BENCHMARK.json > /tmp/streamx-6b.json
python3 - <<'PY'
import json, statistics
d = json.load(open('/tmp/streamx-6b.json'))
for n in d['sizes']:
    for mode in ('legacy', 'blocks'):
        rows = [r for r in d['runs'] if r['count'] == n
                and r['mode'] == mode and r['scenario'] == 'smallChanges']
        median = lambda f: statistics.median(f(r) for r in rows)
        print(n, mode,
              median(lambda r: r['followingSync']['additionalWriteBytes']),
              median(lambda r: r['followingSync']['peakCoexistenceBytes']),
              median(lambda r: r['firstMigrationFromLegacy']['peakCoexistenceBytes']))
PY
```

Zur erneuten Modellmessung können Modell und `js/catalog.js` aus demselben
Referenzcommit in ein isoliertes `/tmp`-Verzeichnis mit denselben
Unterverzeichnissen exportiert und mit `node --expose-gc
/tmp/streamx-6b/scripts/benchmark-storage-6b.js` ausgeführt werden. Zeiten
und RSS variieren; keine echten Playlistdaten verwenden. Der Modell-Faultpfad
setzt seine Publikationssemantik voraus und beweist sie nicht.

## Späteres TV-A/B-Protokoll – gesonderte Freigabe erforderlich

Keine Installation, Synchronisierung oder sonstige Aktion auf dem TV in
diesem Auftrag. Vor einem späteren Versuch isolierte App-/DB-Identität,
synthetische identische Datensätze, festes Speicherbudget und Eigentümerfreigabe
festlegen; keine Produktivdaten kopieren, kein absichtliches Füllen des TVs.
Die bestehende Installation und ihre Daten nicht deinstallieren oder
zurücksetzen. Die Referenzwerte sind Einzelbeobachtungen: Start 4–6 s,
Senderwechsel etwa 1 s oder kürzer, Filmstart etwa 2 s, Gruppenwechsel
274 ms, Senderabfrage 88 ms und Remote-Handler 2 ms. Sie sind keine
statistischen Grenzwerte.

1. Gleiche Firmware, Quelle synthetischer Daten, Kataloggröße, Netzwerk,
   Bildmaterial, Geräte- und Umgebungslast sowie Messinstrumente festhalten.
   A/B-Reihenfolge alternieren; mindestens 40 gepaarte Wiederholungen je
   relevanter Aktion und Zustand, kalte und warme Starts getrennt. Bei
   unzureichender Streuungsaussage zusätzliche Läufe statt Erfolg behaupten.
2. Je Lauf Median, p95, Ausreißer, Spannweite und Streuung sowie gepaarte
   Differenzen dokumentieren; alle Fehler und unvollständigen Läufe zählen.
   JS-Bereitschaft, sichtbares Bild und Eingabebereitschaft getrennt messen;
   nicht überlappende Messphasen addieren.
3. Live-, Film- und Seriengruppen, erste und vollständige Suche, Serienindex,
   Scrollen, Cursor/Fokus, Fernbedienung, Senderwechsel und Filmstart messen,
   jeweils ohne und während manueller Synchronisierung und laufendem AVPlay.
   Gleiche Tests für unverändert, kleine Änderung, Anfangslöschung,
   Umordnung, Duplikate, URL-Wechsel und Volltausch; Erstwechsel separat.
4. In isolierter Testidentität gezielt Fehler vor/während/nach Schreiben,
   Validierung, Commit, unklarem Ausgang, verlorener Datei und Bereinigung
   injizieren. Nach Neustart Kataloginhalt, Quelle, Auswahl, Suche, Fokus,
   Wiedergabe und Filmpositionen prüfen; kein aktives Produktivdatum löschen.

**Abbruch:** Schon erwartete systematische Verlangsamung im Entwurf verwirft
die betreffende Variante. Im Versuch stoppen bei reproduzierbarer
Verschlechterung einer relevanten Bedien- oder Wiedergabemessung gegenüber
gepaartem A, bei UI-Blockade, Speicherfehler, unklarer Wiederherstellung,
Mischstand, unbelegter Integrität oder Überschreiten des vorab festgelegten
Testbudgets. Streuung oder zu wenige Läufe bedeuten „offen“, nicht bestanden;
es gibt keinen pauschalen Verlangsamungsbonus gegen Speicherersparnis.
Rückkehrpunkt für Quellcode ist `c70a72e73919a32a74184daaa03f3127af0792a0`;
ein Quell-Rollback stellt gelöschte Gerätedaten nicht wieder her.

## Nächster Schritt

Nur nach separater Beauftragung einen kleinen, synthetischen Host-/isolierten
IDB-Versuch zum exakten No-op und zu B2-Lesekosten samt Fehlerfällen planen.
Vorher offizielle 4.0-Quellen und Rechte prüfen, für jede Variante
atomare Quelle/Katalog-Veröffentlichung und vollständige Wiederherstellung
nachweisen und die TV-A/B-Grenzen festlegen. Scheitert eine Bedingung, bleibt
die sichere Synchronisierung unter beobachtetem Platzdruck **blockiert**.
