# Phase 7.3 – Serien: vollständige Staffel-/Folgenansicht schneller öffnen

Basis: `13f34aaa36dc284e341c071082d8c4f8eab3bc49` (PR #87).
Verbindlich: [aktuelle Roadmap](PHASE-7-ROADMAP-CURRENT.md) und Sicherheitsbedingungen aus [7.3a](PHASE-7-PLAN.md#73a--architekturentscheidung-zur-serien-wartebedingung).

## Entwicklungsziel

Die heutige progressive Titelliste ist bereits implementiert. Beim Öffnen eines
sichtbaren Serientitels wartet die vollständige Staffel-/Folgenhierarchie jedoch
auf den gesamten globalen Serienindex. Ermittle und reduziere diese Wartezeit
mit einer kleinen, eindeutig abgesicherten Optimierung. Keine erneute
Suchoptimierung, kein Umbau der Wiedergabe oder Start-/Speicherlogik.

1. Reproduziere den Kaltpfad „erste vorläufige Titelseite → sofort Titel öffnen →
   vollständige Staffeln → vollständige Folgen“. Ergänze den vorhandenen
   Hostbenchmark (der bisher erst nach komplettem Index öffnet), mit gepaarten
   Läufen auf Basis/Prüfstand, 2.000 und 76.000 synthetischen Serienrecords,
   mehreren unterschiedlich großen Gruppen, späten/interleavten Folgen,
   Einzel-/Großgruppe als Gegenprobe. Messe mediane Zeiten, Reads bis zur
   ersten nutzbaren **vollständigen** Hierarchie, Gesamtreads und Peak der
   zusätzlichen Referenzen; separate kalte und warme Pfade. Keine TV-Aussagen.
2. Prüfe als bevorzugten Kandidaten einen vollständigen, gruppenbegrenzten Scan
   über den vorhandenen byGroup-Pfad: nur für nachweislich exakt identifizierten
   Titel und gleiche Kataloggeneration. Aggregation, Sortierung, Cover und
   Erstreferenz müssen dem globalen Oracle entsprechen. Prüfe reale
   Gruppen-ID-Invarianten und die globalen Index-Limits einschließlich
   späterer Fehler/Limit-Invaliderung; kein Umgehen dieser Garantien.
   Nutze zunächst einen kleinen Test-/Benchmark-Prototyp. Falls der
   Vollständigkeits-/Sicherheitsnachweis scheitert, behalte Pfad A und
   dokumentiere den konkreten Blocker statt spekulativen Produktcode.
3. Nur bei nachgewiesenem Nutzen und erfüllten Sicherheitsbedingungen:
   kleinsten konkreten Produktionspatch als überprüfbaren Kandidaten im PR
   vorschlagen (nicht mergen). Keine persistenten Indizes oder neuen
   Abhängigkeiten. Maximal ein zusätzlicher begrenzter Scan über denselben
   Read-Gate, 250 Records/1000 Scan-Limit und höchstens 100 getEntries;
   keine zweite vollständige Katalogkopie. Arbeit und Referenzen hart
   begrenzen, Abbruch/Backpressure; bei Unsicherheit oder ungünstiger
   Gruppengröße normaler globaler Pfad. Globaler Audit, globales Paging und
   Restore bleiben unverändert, soweit keine Gleichwertigkeit nachweisbar.
4. Überprüfe Oracle-Gleichheit einschließlich später/duplizierter Folgen,
   unterschiedlicher Namensnormalisierung, gleichnamiger Titel in diversen
   Gruppen, direkter Einträge, Schlüsselgrenzen, numerischer Sortierung,
   Back/Fokus/Restore, Detach, schnellen Titelwechseln, Fehler, Limit,
   Generationstausch, Reset/Sync und verspäteten Callbacks. Keine partielle
   Hierarchie als vollständig ausgeben. Bestehende Grenzen, AVPlay und
   manuelle Synchronisierung unverändert.
5. Vor Abschluss komplette aktuelle Hostsuite, ES5, Projekt/Manifest,
   Offline/Privacy, Allowlist und vorhandene native Chromium-Smokes; CI auf
   finalem Head. Detaillierter Vorher/Nachher-Bericht mit exaktem SHA,
   tatsächlichen Messwerten, Tests und Grenzen. Bei nicht überzeugendem
   Nutzen keine Produktänderung aus Selbstzweck.

Alle Änderungen innerhalb der regulären StreamX-Codebasis und vorhandenen
Teststruktur. Kein separates TV-Paket, kein echter Playlist-Link,
kein TV-Test, kein WGT, kein Release. Kein Merge durch Copilot.
