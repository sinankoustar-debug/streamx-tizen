# StreamX 1.3.2 – aktualisierter Startup-Pfad

Der nachfolgende 1.3.1-Bericht dokumentiert die damalige Entscheidung, vor der
ersten Ansicht vollständig zu prüfen. Für den lokalen 1.3.2-Kandidaten wurde
diese Vorgabe ausdrücklich ersetzt: Erst wird nur die aktive Generation mit
ihren Metadaten, Zeigern, URLs, Revisionen und Mengen konsistent geprüft. Nach
dem ersten Render läuft ein vollständiger, abbrechbarer Inhaltsaudit in
50-Record-Transaktionen. Er prüft sämtliche gespeicherten Einträge, Duplikat-
Ordnungen, Gruppendatensätze und zugehörigen Mengen. Datensätze, die an die UI
geliefert werden, bestehen weiterhin ihre jeweilige Einzelvalidierung.

Der Vorabcheck ist **kein Integritätsbeweis für alle Kataloginhalte**. Der Audit
gibt bei Eingabe, Navigation, Playeraktivität, Sync und Reset den Vorrang ab.
I/O-Fehler des Vorabchecks werden direkt gemeldet; nur definierte
Konsistenz-/Metadatenabweichungen gehen in die vollständige bestehende
Recoveryprüfung. Ein festgestellter Inhaltsfehler quarantänisiert den noch
aktuellen Generationszeiger, entfernt die Generation aus dem UI und stoppt die
Wiedergabe. Fehlt ein nachweislich gültiger vorheriger Katalog, ist eine
ausdrückliche manuelle Synchronisierung nötig.

Die frühere „kein vorläufiger UI-Zugriff“-Entscheidung bleibt korrekt für 1.3.1,
ist aber nicht die 1.3.2-Policy. Die neue Regel ist ein bewusster
Responsiveness-/Sicherheitskompromiss und braucht reale Geräteabnahme. Details:
[Startup-Architektur](STREAMX-STARTUP-ARCHITECTURE.md) und
[1.3.2-Implementierungsbericht](STREAMX-1.3.2-IMPLEMENTATION-REPORT.md).

# StreamX 1.3.1 – sichere Startup-Optimierung

Stand **10.12.2026**, Ausgangspunkt `370c03b7…`. Die vom Eigentümer gemeldeten
**ca. 15 s Prüfung + ca. 1 s anschließendes Laden** und kalt/warm jeweils 15 s
belegen den sichtbar dominanten Prüfbereich, keine vollständigen nativen Traces.
Die tatsächliche Bulk-/Cursorroute ist unbekannt. Kein zugesagter 2–5-s-Start.

## Pfad und Entscheidung zum Fast Path

`app.js:initialize()` → Repository `init()` → `getActive()`/`active()` → Pointer-
Snapshot → `validate()` → vollständige Eintrags- und Gruppenprüfung → erneuter
Pointervergleich → Konfiguration → Auswahlpräferenz → gruppenbasiertes Rendern.
`cachedPair()` nutzt anschließend nur eine im **selben Prozess** erfolgreich
aufgebaute Vollprüfungs-Capability. Der reguläre Start lädt keine Playlist.

Die bestehenden Generationen besitzen Complete-Metadaten, Mengen, Revision,
Katalog-/URL-Paar und Schema-/Recordversion. Es gibt aber **keinen unabhängigen,
billig verifizierbaren Inhaltsnachweis** für alle persistierten Records/Indizes.
Eine konsistente Metadaten-/Marker-/Stichprobenprüfung entdeckt nicht beliebige
fehlende oder beschädigte Zeilen. Eine hinterlegte Prüfsumme würde zum Abgleichen
weiterhin alle Daten lesen müssen. Native crashfeste Versiegelung/Dateiverifikation
ist auf diesem TV nicht nachgewiesen. Hintergrundvollprüfung erst nach Freigabe
würde unbekannte Daten bis zum Fehler weiterbenutzen; ein Marker allein genügt nicht.

**Deshalb kein persistierter Kaltstart-Fast-Path, keine vorläufige UI-Freigabe und
keine verzögerte Integritätsprüfung.** Dies ist die ausdrücklich zulässige sichere
Fallback-Option des Auftrags. Neue und bestehende Kataloge bleiben vollständig
geprüft, beschädigte Daten werden zurückgewiesen; nur vollständig geprüfte vorige
Generation darf durch bestehenden atomaren Recoverypfad aktiv werden.

## Gezielte Änderungen ohne Integritätsverlust

- `catalog.js:validateStored()` führt äquivalente Typ-/Normalisierungs-/Format-/
  Sequenz-/abgeleitete Feldprüfungen direkt auf dem Record aus und vermeidet ein
  zweites normalisiertes Objekt je Eintrag. Gleiche Fehlerkategorien; explizite
  Äquivalenztests gegen den veröffentlichten 1.3.0-Validator mit kaputten Feldern.
- `validate()` hält genau **einen** zuletzt gezählten Duplikatpräfix und dessen
  Menge im RAM. Aufeinanderfolgende Duplikate brauchen nicht dieselbe teure
  Indexzählung je Record erneut. Jeder Ordinal bleibt geprüft; kein unbeschränkter
  Identitycache. Bei wechselnden Präfixen erneute Zählung.
- Die volle optionale **250er-getAll-Route** und der IDB-1-Cursorfallback bleiben
  erhalten. Fehlende API oder synchrones NotSupported erlauben Fallback;
  Korruption, asynchrone Storage-/Quota-/Abortfehler bleiben Fehler.
- Nach bereits abgeschlossener Vollprüfung **in diesem Prozess** liest `viewRead()`
  aktiven Zeiger, Metadaten und verlangte Zeilen in **einer** nativen Transaktion
  statt vorgeschalteter zusätzlicher Snapshot-Transaktion. Generations-/Revisions-
  Wechsel erzwingen erneute volle Auflösung, Inhalte jeder gelieferten Zeile bleiben
  geprüft. Native Transaktionsabschlüsse und Epochenschutz bleiben bindend.
- Ein Sync-Preflight verwirft den bestehenden RAM-Nachweis nicht schon beim
  Beginn seiner erneuten Vollprüfung. Andernfalls startete eine konkurrierende
  Navigation einen zweiten Vollscan: **1.002 statt 501 gelesene Prüfdatensätze**
  im reproduzierten Modell. Nun genau 501, bei gleicher vollständiger Sync-Prüfung.
  Bei tatsächlich erkanntem Fehler wird die Capability sofort entzogen. Dies ist
  keine Wiederverwendung einer Markierung über App-Neustarts hinweg.
- Die neue Auswahlwiederherstellung nutzt direkte Primär-/Identitäts-/Gruppenindex-
  Zugriffe. Keine zusätzliche volle Katalogsuche nach Hashes. Beim Serienbereich
  wird lediglich der bereits nötige begrenzte abgeleitete Serienindex aufgebaut.

`getActive()` bleibt bewusst eine volle Prüfung, damit keine Änderung der bisherigen
Prüfgarantie versteckt wird. Konfiguration, Preference und Maintenance verwenden
danach den bestehenden RAM-Nachweis. Neue Sync-Generation wird vor Publish immer
voll geprüft. Kein Schema-/Datensatzwechsel, Bootstrapumbau oder automatischer Sync.

## Overlay und Instrumentierung

Für die gemeldeten **500 ms Overlay** ist kein vollständiger TV-Trace vorhanden.
Der nachgewiesene redundante Snapshot wurde risikoarm entfernt: ein warmer
`getById()` benötigt im Modell **1 statt 2 Transaktionen**; Lookup plus Senderfenster
profitieren von derselben sicheren Route. Bestehende Aktions-/Remote-/Fokus-/Retry-
Routen und Read-/DOM-/Prefetchbudgets bleiben bestehen. Keine Behauptung, dass dies
den gesamten 500-ms-Gerätewert erklärt oder das <200-ms-Ziel bereits erfüllt.

Bestehende sichtbare Diagnose trennt weiterhin Modul-/Appinitialisierung,
IndexedDB-Öffnung, Pointer, volle Entry-/Gruppenprüfung, Bulk-/Cursorbatches,
Abfragen, DOM, Layout-/Timerbereitschaft, erste echte Eingabe und Hintergrundarbeit.
Keine URL-/Credentialausgabe; RAM/Flash/Quota ausdrücklich unbekannt.

## Prüfung und verbleibende Messungen

Alle bisherigen Tests plus zusätzliche Fälle für vollständige Kaltprüfung trotz
Marker, gleichwertige Validatoren, fehlerhafte Records/Metadaten, Prefixzählung,
Transaktionsgrenzen, geänderten aktiven Zeiger, Auswahl und keine automatische
Wiedergabe. Bestehende Parser-/Repository-/Startup-/2F-Benchmarks werden wiederholt;
exakte Zahlen und Testlaufstatus im [Implementierungsbericht](STREAMX-1.3.1-IMPLEMENTATION-REPORT.md).

Auf dem tatsächlichen Samsung prüfen: native Bulk-/Cursorzähler, kalt/warm bis
erster Eingabe, Prüf-/Gruppendauer, Overlay und laufende Wiedergabe. Der 2–5-s-Start
bleibt offen; ohne neue Messungen keine zusätzliche Ursache erfinden und keine
Sicherheitsprüfung abschalten. Keine Geräteaktion dieses lokalen Auftrags.
