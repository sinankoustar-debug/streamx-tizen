# StreamX 1.4.2 – TV-Abnahme vom 21.12.2026

**Testlauf abgeschlossen. Freigabe wegen fehlgeschlagener Synchronisierung gesperrt.** Der vorhandene Katalog war nach dem Fehler und Neustart weiter nutzbar. Eine erfolgreiche Aktualisierung auf diesem TV steht aus. Siehe [Speicherproblem #24](https://github.com/sinankoustar-debug/streamx-tizen/issues/24).

## Geprüfter Stand

| Merkmal | Wert |
| --- | --- |
| Quelle und Referenz für spätere Vergleiche | `c70a72e73919a32a74184daaa03f3127af0792a0` aus `feature/phase-2-3-integration`, PR #76 |
| Gerät | Samsung GQ55Q8FNG, Tizen 4.0 |
| Identität | `StrmX2026A.StreamX`, Paket `StrmX2026A`, Profil tv-samsung |
| Installiertes Paket laut Betreiber | StreamX.wgt, 152 221 Bytes, 25 Dateien |
| SHA-256 laut lokalem Prüfprotokoll | `A5EFB23702D0CFE8AEF26D54C0FFFF5EA7D33048CAFD795C80FC347B2B8CC616` |
| Lokale Prüfungen laut Protokoll | Release-Dateiliste, Offline-Struktur, Python-Validierung, Paketinhalt, kein Playlist-Seed, beide Zertifikatsvergleiche bestanden |
| Installation | Sauberer Neubau als Update erfolgreich, Version am TV bestätigt. Frühere Pakete mit Installationsfehler bzw. Debug-Inhalten ausgeschlossen. |

Grundlage sind die Prüfprotokolle und Fotos des Betreibers. Der Paket-Hash wurde vor der Installation ermittelt. Es gibt keine unabhängige Auslesung des installierten Pakets. Für den Quellcommit lieferte die Workflow-Abfrage bei Erstellung keine Läufe. Der Commit dient als Quellreferenz und stellt keine Sicherung der TV-Daten dar.

## Funktionsprüfung

| Phase | Befund |
| --- | --- |
| A – Start | 6 s. Version, Katalog, Playlist und letzter Bereich vorhanden. Kein automatischer Abgleich oder Autoplay. Ladezustand, Fernbedienung und Start ohne Fehlermeldung bestätigt. A8 zu grauen Linien mit „pk“ protokolliert, unklar. F01 nach Neustart. |
| B – Navigation | B1–B16 als OK gemeldet, einschließlich nachträglich bestätigtem Fokus. Gruppen, Inhalte, Tastenwiederholung, Rückkehr, Schaltflächen, zehn vollständige Film- und Serienkarten, Cover und Detailansicht funktionieren. Ausnahmen bei B1/B5 siehe F01/F02. |
| C – Suche und Einstellungen | C1–C23 OK einschließlich C15. Samsung-Tastatur, Suchbegriff beim Bereichswechsel, Löschen, Rückkehr, alle Einstellungsseiten und schneller Wechsel funktionieren. Abweichung in der oberen Navigation bei laufender Wiedergabe siehe F02. |
| D – Serien | D1–D20 OK. Indexaufbau, schneller Gruppenwechsel, Cover, Staffeln, Episoden, Wiedergabe und Rückkehr mit Position funktionieren. Kein REPO_STALE_PAGE. Handangaben „q“ und „1“ ohne belastbare Zuordnung zur internen Messung. |
| E – Wiedergabe | E1–E28 OK einschließlich E16. SD bis 4K, H.265, Senderwechsel, Listen im Vollbild, Hintergrundwiedergabe, Fehlerwechsel, VOD-Steuerung und Fortsetzen geprüft. Live-Start und Wechsel je ca. 1 s, Filmstart ca. 2 s. |
| F – Dauertest | 120 min ohne beobachteten Absturz, Einfrieren oder zunehmende Verzögerung. Neustart 4 s, Wechsel unter 1 s. Trotz F10 im Testbogen gelegentlicher Vorbereitungsfehler bei einzelnen Sendern, sofortige manuelle Wiederholung erfolgreich. |
| G – Diagnose | Größenmessung zweimal unvollständig. Details unten. |
| H1 – Abgleich | Ohne laufende Wiedergabe nach Neustart. Fortschritt bis 1 300 Einträge, nach ca. 30 s REPO_QUOTA / QuotaExceededError / append. Keine erfolgreiche Veröffentlichung. |
| H2 – Fehlerbehandlung | Meldung blieb sichtbar. Diagnose zeigte complete / OK, eine Generation, 239 Gruppen, Freigabe der Schreibsperre OK, keine offene Bereinigung, null entfernte Generationen und Datensätze. Die Zähler belegen keine vollständige Bereinigung des Versuchs. |
| H3 – Neustart nach Fehler | 14/14 OK, Start 5 s ohne Fehlermeldung. Playlist, Live-Gruppen, Sender, Filme, Serien, Staffeln, Episoden, Wiedergabe, Suche und Filmpositionen verfügbar. Letzter Abgleich weiterhin 08.12.2026, 19:12:47. Kein REPO_STALE_PAGE. Keine vollständige Prüfung aller Datensätze. |

## Speicher und Laufzeiten

| Messung | Beobachtete Dauer | Teilzählung | Logische Teilschätzung |
| --- | ---: | ---: | ---: |
| G1 | 8 s laut Handmessung | 50 750 | 82 221 652 Bytes |
| G3 nach 60 s Ruhe | 20 s | 58 563 | 96 247 854 Bytes |
| H2 nach Fehler | nicht erfasst | 56 676 | ca. 92,93 MB |

Alle drei Anzeigen melden ein Zeitlimit, eine Generation und 239 Gruppen. Die Abweichung der ersten Handmessung vom konfigurierten 20-s-Limit bleibt ungeklärt. Aus den Teilwerten lassen sich weder der Gesamtbestand noch Datenverlust, native Quote, freie Kapazität oder physische Belegung ableiten.

**Betreiber-Nachtrag vom 21.12.2026:** Die Samsung-App-Verwaltung zeigte
nach dem Test **2,60 GB belegt und 1,83 GB verfügbar (41 %)**. Diese
geräteweite Anzeige misst weder die verbleibende IndexedDB-Quote von StreamX
noch deren Höhe zum Fehlerzeitpunkt. Die bei H1 angezeigten 1 300 Einträge
sind ein Fortschrittsstand, keine feste Kapazitätsgrenze. Die nachgelagerte
Wartung ersetzt den Sync-Bericht (F10); H2 bestätigt deshalb keine vollständige
Bereinigung. H3 bestätigt die beobachtete Nutzbarkeit, nicht die Vollständigkeit
aller Katalogdaten. Größen aus den abgebrochenen Teilzählungen werden nicht
hochgerechnet. Die wiederaufgenommene Untersuchung bleibt auf
[Analyse und synthetische Hostmessungen in Phase 6B](PHASE-6-IMPLEMENTATION-PLAN.md#6b--analyseergebnis-und-entscheidungsvorlage)
beschränkt; die Freigabe bleibt blockiert.

G2 zeigt überlappende Messintervalle und jeweils letzte Einzelwerte in ms. Keine Summenbildung über Messphasen.

| Messbereich | Werte in ms |
| --- | --- |
| Start | JS bis bereit 6 016, erste bedienbare Liste 5 879, erster JS-Marker bis Listenbereitschaft 6 371, DB öffnen 305, Konsistenzprüfung 5 010, aktive Generation inkl. Prüfung 5 033 |
| Hintergrund | Vollprüfung 27 097, Audit 27 105, Pflege 106. Die Dauer allein belegt keinen Prüferfolg. |
| Bedienung | Gruppenabfrage 28, Senderabfrage 88, DOM-Aktualisierung 136, Gruppenwechsel 274, Remote-Handler 2, Overlay 91, Nachbarsender 11, Quell-Dispatch 43 |
| Serien | Erste Titelseite und Index je 12 820 |
| Suche – Treffer / Abschluss | Live 1 870 / 16 299, Filme 625 / 20 807, Serien 188 / 148. Abschluss-Fehlerzähler 1 / 3 / 2. Abbrüche können mitzählen, Werte können aus verschiedenen Läufen stammen. |
| AVPlay | PLAYING / OK, Lauf 57, Versuch 1. Vorbereitung 928, erster Fortschritt 4 439. Kein Messwert für das erste sichtbare Bild. |

Keine von der App gestarteten Playlist-Downloads im G2-Messfenster. Logo-Timeouts 0. Die H1-Synchronisierung erfolgte danach.

## Offene Befunde und Prüfaufträge

Die F-Nummern unten bezeichnen Entwicklungsaufgaben, unabhängig von den Nummern im Dauertest.

| ID | Priorität | Beobachtung oder Prüfziel |
| --- | --- | --- |
| F01 | Hoch | Nach Wiederherstellung führt Links aus Gruppen nicht zuverlässig zum aktiven Hauptbereich. Für Live TV, Filme und Serien nach Kaltstart prüfen. |
| F02 | Hoch | Bei laufendem Player springt Links von Einstellungen zu Zur Wiedergabe und weiter zu Serien. Rechts endet bei Einstellungen. Beide Richtungen in sichtbarer Reihenfolge mit und ohne Player testen. |
| F03 | Hoch | Sporadischer Vorbereitungsfehler. Vorhandene Wiederholungslogik prüfen, veraltete Versuche nach Senderwechsel ausschließen. |
| F04 | Hoch | Gesamtzahl und zeitlich begrenzte Größenmessung getrennt anzeigen. |
| F05 | Mittel | Konsistenzprüfung beim Start profilieren, Schutzprüfungen erhalten. |
| F06 | Mittel | Suchabschluss bei großen Katalogen beschleunigen. |
| F07 | Niedrig | Abbruch, Fehler und Erfolg getrennt sowie pro Suchlauf messen. |
| F08 | Mittel | Zeit bis zur ersten sichtbaren Serienseite und Indexaufbau separat prüfen. |
| F09 | Niedrig | Visuelle Unterscheidung von Fokus und aktivem Bereich prüfen. Verbesserungsvorschlag, B13 bestätigt. |
| F10 | Hoch | Nach Sync-Fehler ruft app.js maintenance() auf. In js/catalog-repository.js ersetzt newReport('maintenance') den Vorgangsbericht. Sync-Fehler und zugehörige Bereinigung separat erhalten. |
| F11 | Kritisch | Wiederholbares Quotenproblem beim parallelen Schreiben. Platzbedarf und sichere Aktualisierung vor Freigabe auf dem Zielgerät nachweisen. |

Kein erneuter Abgleich, Reset, Löschen oder Downgrade als Teil dieser Dokumentation. Nächster Schritt ist die getrennte Planung der Speicheruntersuchung.
