# Phase 6C.2 – TV-Messbericht zu 6C.1

## Einordnung und Herkunft

Dieser Bericht hält die im Text von [Issue #83](https://github.com/sinankoustar-debug/streamx-tizen/issues/83)
übermittelten 6C.1-TV-Messwerte fest. Das Issue beschreibt Fotos und Video als
Quelle; die Bild-/Videodateien selbst sind hier nicht unabhängig geprüft. Es
handelt sich um genau einen normalen Durchlauf je Variante in der Reihenfolge
A, dann B – nicht um wiederholte oder randomisierte Läufe.

- Gerät: Samsung GQ55Q8FNG, Modelljahr 2018
- Plattform: Tizen 4.0
- Daten: synthetisch; Fehlersimulation ausgeschaltet
- Bestand: 50.000 Datensätze je Katalog
- A: zwei Generationen in einer Katalog-Datenbank
- B: zwei benannte Katalog-Datenbanken
- Reihenfolge: A → B
- Zeitangaben: Millisekunden

## Übermittelte Messwerte

| Vorgang | A | B |
| --- | ---: | ---: |
| Erstaufbau | 179883 | 190778 |
| Katalogwechsel | 360158 | 353528 |
| Neustartnachweis mit Vollprüfung | 329963 | 367315 |
| Gepaarte Zugriffspfade gesamt | 26665 | 26497 |
| Erste Bereinigung gesamt | 322895 | 333902 |
| davon inaktiv prüfen/löschen | 124113 | 144349 |
| Stilllegung | 26841 | 28463 |
| Letzte Bereinigung | 127172 | 131037 |

Für beide Varianten wurden die Zustände `published`,
`restart-checkpoint`, `restart-verified`, `inactive-removed` und
`variant-retired` sowie am Ende „keine registrierte Testgeneration“ gemeldet.

Die logische Größenschätzung beider Generationen betrug **141077504 Byte**;
nach der ersten Bereinigung **70755136 Byte**. Das sind logische Schätzwerte,
keine Messung physischer Platzfreigabe.

Im Leerlauf angezeigte Mediane (ms), mit **je zwei verbliebenen Stichproben
pro Pfad**:

| Zugriffspfad | A | B |
| --- | ---: | ---: |
| Öffnen | 3 | 5 |
| Erste Liste | 6 | 5 |
| Gruppe | 13 | 13 |
| Seite | 6 | 6 |
| Indexsuche | 1 | 2 |
| Nachbarsender | 2 | 2 |

## Grenzen der Aussage

- Die Reihenfolge A → B, ein Durchlauf pro Variante und nur zwei verbleibende
  Stichproben je Leerlaufpfad erlauben keine belastbare Rangfolge. Im Issue
  wird ausdrücklich berichtet, dass der gleitende Speicher Werte verdrängt.
- Der Zugriff während des Schreibens ist **nicht gemessen** und bleibt offen.
- Diese Werte belegen weder ein Quotenverhalten noch die Ursache eines
  Produktionsfehlers. Die logischen Größen sind keine native IndexedDB-Quote,
  kein physischer Speicherverbrauch und kein Nachweis von Flash-Reclamation.
- Die synthetische Last, ein einzelnes TV-Modell und die genannten Laufbedingungen
  begrenzen die Übertragbarkeit. Aus Host-/Chromium-Werten darf keine TV-Aussage
  abgeleitet werden.
- Es liegen hier keine unabhängigen Rohmessdateien, vollständigen Einzelproben
  oder Lauf-IDs vor. Diese Angaben werden nicht nachträglich erschlossen.

Damit sind die Werte ein dokumentierter Ausgangspunkt, kein Abnahmeergebnis,
keine Produktionsfreigabe und kein Versprechen, dass eine Variante künftig
implementiert oder schneller sein wird. Das frühere
[6C.1-TV-Protokoll](../../phase-6c1-idb-ab/docs/TV-TESTPROTOKOLL.md) ist eine
leere Vorlage und enthält keine zusätzlichen Messergebnisse.
