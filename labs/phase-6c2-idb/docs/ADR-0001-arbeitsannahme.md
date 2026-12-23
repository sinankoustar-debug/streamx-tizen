# ADR-0001 – Vorläufige Arbeitshypothese für den IDB-Katalogwechsel

- **Status:** vorläufige Arbeitshypothese; Entscheidung nicht validiert
- **Geltungsbereich:** Laboruntersuchung Phase 6C.2, keine Produktionsarchitektur
- **Bezug:** Issues [#83](https://github.com/sinankoustar-debug/streamx-tizen/issues/83)
  und [#81](https://github.com/sinankoustar-debug/streamx-tizen/issues/81)

## Kontext

Issue #83 bittet darum, **A** – beide Generationen in einer Katalog-DB – als
vorläufige Arbeitshypothese zu behandeln. **B** – je eine benannte Katalog-DB
pro Generation – bleibt Gegenvariante und Rückfalloption. Ein einzelner
A → B-TV-Durchlauf liefert die in
[TV-Messbericht](TV-MESSBERICHT.md) transkribierten Zahlen. Er ist keine
ausreichende Grundlage, A als überlegen zu erklären.

Die ältere Laborvorgabe #81 verlangt Isolation von StreamX-Produktivdaten,
synthetische deterministische Last, begrenzte Versuche, vollständige
Validierung vor Veröffentlichung, sicheren Neustartnachweis und ausschließlich
bestätigte Bereinigung inaktiver Labordaten. Eine getrennte Quote wird nicht
vorausgesetzt. Das bisherige
[6C.1-Labor](../../phase-6c1-idb-ab/README.md) beschreibt seinen damaligen
Stand; es ist keine Zusage, dass die hier untersuchte Optimierung bereits
existiert oder dass 6C.1-Ergebnisse die offenen 6C.2-Fragen beantworten.

## Vorläufige Entscheidung

Für die **Untersuchung** zuerst A als Hypothese prüfen; B bleibt verpflichtende
Vergleichsvariante und vorgesehener Rückfall, falls A unter wiederholten,
gepaarten Tests korrektheits- oder leistungsseitig nicht besteht. Die
Arbeitshypothese ist widerrufbar. Es wird hiermit weder eine Umsetzung
ausgewählt noch Produktionsmigration, Schemaänderung oder Release genehmigt.

## Gründe und Gegenargumente

**Warum A zuerst prüfen**

- Issue #83 nennt A ausdrücklich als vorläufige Arbeitshypothese.
- Die übermittelten Werte zeigen bei einem Erstaufbau A 179883 ms gegenüber
  B 190778 ms und bei der Katalogumschaltung A 360158 ms gegenüber B 353528 ms.
  Sie sind gemischt und erlauben keine generelle Leistungsbehauptung.

**Gegenargumente / Gründe, zu B zurückzukehren**

- Beim Neustartnachweis mit Vollprüfung meldet der einzelne Lauf A 329963 ms
  und B 367315 ms; diese Stichprobe ist ebenfalls nicht belastbar.
- Bei der ersten Bereinigung und dem Teilvorgang „inaktiv prüfen/löschen“
  meldet der Lauf B längere Zeiten; beim Zugriffspfad-Gesamtwert unterscheiden
  sich A und B nur um 168 ms. Stichprobenzahl und Verdrängung schränken alle
  Vergleiche ein.
- #81 hält eine gemeinsame Quote für möglich; getrennte Quoten dürfen nicht
  vorausgesetzt werden. Ein Ergebnis bei kleiner Last darf nicht
  verallgemeinert werden. Separate DBs sind kein Beweis für getrennte Quoten;
  ihre Kontroll-/Steuerkosten müssen mitgemessen werden.

## Nicht verhandelbare Schutzbedingungen

Jeder spätere Prototyp oder Versuch muss auf eine eigene Labor-App mit
eindeutig separater Paket-/App-/Widget-ID und fester Allowlist eigener
Labordatenbanken begrenzt bleiben. IDs und Namen für 6C.2 sind in dieser ADR
nicht festgelegt und müssen vor einem späteren Build auf Kollision geprüft
werden. Keine Produktivdatenbanken öffnen, enumerieren, ändern oder löschen;
keine Netzwerkanfragen, echten Playlists, URLs mit Zugangsdaten, Providerdaten,
Produktivcode, Release- oder Workflowänderungen. Nur deterministische
synthetische Daten. Keine zusätzlichen Berechtigungen ohne gesonderte
Begründung und Freigabe.

Der aktive Bestand darf nie als Platzmaßnahme gelöscht werden. Kandidaten
müssen vollständig geprüft und nach geschlossenem/erneut geöffnetem Speicher
erst dann atomar als aktiv ausgewiesen werden. Nur ein explizit bestätigter,
inaktiver Laborbestand darf nach erfolgreichem Neustartnachweis bereinigt
werden. Keine Sicherheitsprüfung ersatzlos streichen; bei Fehler, Quota,
Abbruch oder unklarem Zustand stoppen, nicht automatisch wiederholen.

Die Vorgaben aus #81 für Tizen 4.0, ES5, Offline-Betrieb, begrenzte Last und
Fernbedienbarkeit gelten für eine spätere Labor-App. Diese ADR implementiert
oder verifiziert keine Laufzeitfunktion.

## Offene Fragen und Prüftore

1. Reproduziert sich ein Vorteil oder Nachteil über Wiederholungen und sowohl
   A → B als auch B → A mit identischen Daten und Bedingungen?
2. Wie wirken sich Schreiben und echte gleichzeitige Zugriffe auf alle
   sechs Pfade sowie Eingabeverzögerungen aus? Diese Schreibpfadwerte fehlen.
3. Was geschieht mit nativer Quota, Prozessabbruch, blockierten Öffnungen,
   Transaktionsgrößen, Speicherverbrauch und stückweiser Bereinigung?
4. Sind Vollprüfung, Vertrauenswürdigkeit persistenter Metadaten,
   Veröffentlichungsatomarität, Fallback und Wiederanlauf nach Fehlern
   nachgewiesen? Eine Prüfung darf nicht ersatzlos entfallen.
5. Wie verhalten sich reale Katalogdaten? Die verfügbaren Messungen sind
   synthetisch; der Gebrauch realer Nutzer-/Playlistdaten ist für diese
   Laboruntersuchung ausgeschlossen.
6. Sind vorgeschlagene Ziele erreicht: Erstimport **<60 s**, Synchronisierung
   **<90 s**, Start **<5 s**, erste Liste und Gruppe jeweils **<50 ms**?
   Dies sind unbestätigte Ziele, keine gemessenen Zusagen. Vergleich mit 1.4.2
   und keine Verschlechterung bleiben Prüfpunkte; ein geeignbarer 1.4.2-
   Vergleichslauf ist hier nicht dokumentiert.
7. Wie werden Testdaten kontrolliert zurückgesetzt, ohne fremde oder aktive
   Daten zu löschen? Konkrete 6C.2-Namen, IDs, Laufobergrenzen und sichere
   Bereinigungsdetails müssen vor späterer Ausführung festgelegt und geprüft
   werden.

Die ADR bleibt offen, bis wiederholte, gepaarte TV-Ergebnisse samt Fehlern,
fehlenden Werten und Neustart-/Bereinigungsnachweisen vorliegen. Eine
Entscheidung über Produktion oder Migration erfordert eine separate
Autorisierung und Prüfung.
