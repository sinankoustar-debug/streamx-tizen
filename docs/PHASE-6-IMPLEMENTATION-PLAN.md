# Phase 6 – Arbeitsplan für GitHub Copilot

Ausgangspunkt ist die [TV-Abnahme 1.4.2](STREAMX-1.4.2-TV-ACCEPTANCE.md) auf dem GQ55Q8FNG. Der Abgleich scheiterte beim Schreiben. Die App konnte den alten Katalog nach dem Neustart verwenden. Die Höhe der verfügbaren Quote ist unbekannt.

**Status am 21.12.2026** – Entwurf zur Prüfung. [Issue #24](https://github.com/sinankoustar-debug/streamx-tizen/issues/24) bleibt offen. Der Plan startet keinen Implementierungsauftrag und gibt keine Migration, Rechteänderung, TV-Operation oder Veröffentlichung frei. Vor Speicherarbeiten die Wiederaufnahme und die Entwicklungsbasis mit dem Betreiber festlegen. [Repository-Workflow](STREAMX-REPOSITORY-WORKFLOW.md), [Projektregeln](../AGENTS.md) und [Architekturplan](STREAMX-PERFORMANCE-PLAN.md) beachten.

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
