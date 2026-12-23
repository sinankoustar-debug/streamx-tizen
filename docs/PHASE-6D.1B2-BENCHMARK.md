# Phase 6D.1b.2 – Wiederholte Katalog-Benchmarks

**Ergebnis: Host-Messung, keine TV- oder Freigabeevidenz.** Gemessen wurde
Benchmark-Quellstand `d8501351cb4971fb813739040dab3f5d92b4f7c8`. Die vollständigen
Rohdaten einschließlich Laufzeit, deterministischer Fixture-Prüfsumme,
Einzelmessungen, Transaktionsereignissen, Stichproben und fehlender Werte stehen
in [PHASE-6D.1B2-BENCHMARK-RAW.json](PHASE-6D.1B2-BENCHMARK-RAW.json).

## Reproduktion und Auswertung

Im Checkout dieses SHA mit Node.js und `google-chrome` auf `PATH`:

```sh
node scripts/benchmark-catalog-phases.js --output /tmp/streamx-catalog-benchmark.json
```

Gemessen: Node.js `v24.22.1`, Linux x64, Headless Chrome `158.0.8127.88`.
CI definiert den Benchmarkjob mit Node.js 22. Pro Adapter liefen je drei
serielle Wiederholungen mit identischen deterministischen 2k-, 10k- und
50k-M3U-Fixtures (501.189, 2.528.136 und 12.862.794 UTF-8-Bytes). Es wurden
keine echten Playlist-Quellen oder Zugangsdaten verwendet. Tabellenwerte sind
Millisekunden als `Median / p95` (nearest-rank, `n=3`; bei drei Stichproben ist
p95 der größte Wert). `null` bedeutet nicht gemessen, nicht null Millisekunden.

Das Modell startet die Produktionsansicht im vorhandenen App-Modell. Seine
Startzeit endet nach dem Vordergrund-Settle; Indexzählung stammt separat aus
`catalog.start.counts`, und die erste bedienbare Ansicht ist der erste
DOM-Listeneintrag. Die synthetische Eingabe misst nur synchronen Tastatur-
Dispatch bis Fokusänderung im Modell und fand **nicht** während eines Syncs
statt. Chromium übt das Repository mit nativer IndexedDB aus, rendert aber
keine App-UI; dort sind Start, Indexzählung, erste Ansicht und Eingabe daher
unbekannt.

`nativeReadwriteTerminalMs` ist die Summe der erfassten Readwrite-
Transaktionslebensdauern bis zum nativen Terminalereignis, nicht deren interne
Ausführungs- oder Queuezeit. Phase-zu-Transaktion-Korrelation wird nicht
behauptet. Die Lesezeit ist End-to-End-Zeit der Produktabfrage während
`sync.append`; ein Anteil interner IndexedDB-Queuezeit ist nicht beobachtbar.

## Modell

| Einträge | Start | Indexzählung | Erste Ansicht | Bestätigung | Aktive Vollprüfung | Gesamter Sync | Append | Kandidat | Publish-Recheck | RW bis Terminal | Cleanup | Read während Append | Idle-Tastatur |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 2k | 42.552 / 69.532 | 5 / 5 | 26.299 / 56.272 | 12.410 / 13.369 | 11.819 / 15.489 | 193.562 / 203.573 | 83 / 91 | 18 / 21 | 9 / 9 | 165 / 179 | 42 / 50 | 12.327 / 20.669 · 1.033 / 2.057 |
| 10k | 46.439 / 49.019 | 21 / 21 | 40.532 / 44.167 | 49.021 / 54.856 | 45.176 / 46.118 | 937.942 / 940.837 | 377 / 387 | 68 / 73 | 42 / 46 | 839 / 855 | 301 / 307 | 17.508 / 20.477 · 1.160 / 2.805 |
| 50k | 107.927 / 110.151 | 62 / 63 | 101.578 / 103.839 | 207.060 / 209.392 | 202.739 / 204.287 | 7.485.016 / 7.617.361 | 1.860 / 1.882 | 324 / 325 | 200 / 202 | 7.083 / 7.192 | 4.507 / 4.605 | 38.939 / 39.869 · 2.028 / 2.034 |

Die letzte Tabellenspalte „Read während Append · Idle-Tastatur“ enthält zwei
getrennte Werte; die Tastaturmessung ist kein Overlap-Messwert.

## Native Chromium / IndexedDB

| Einträge | Start / Index / Ansicht | Bestätigung | Aktive Vollprüfung | Gesamter Sync | Append | Kandidat | Publish-Recheck | RW bis Terminal | Cleanup | Read während Append | Eingabe während Sync |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 2k | unbekannt | 83.1 / 87.6 | 86 / 100.1 | 970.7 / 980.2 | 635 / 700 | 82 / 85 | 20 / 57 | 959 / 970 | 84 / 86 | 66.9 / 69.6 | unbekannt |
| 10k | unbekannt | 233.6 / 242.7 | 206.1 / 214 | 4.484.4 / 4.580.5 | 3.516 / 3.582 | 289 / 314 | 100 / 100 | 4.443 / 4.545 | 336 / 343 | 82.4 / 83.8 | unbekannt |
| 50k | unbekannt | 1.034 / 1.075.1 | 994.8 / 1.001.8 | 27.164.2 / 27.375.6 | 19.710 / 19.843 | 1.432 / 1.463 | 555 / 565 | 26.978 / 27.202 | 4.249 / 4.402 | 83.5 / 88.4 | unbekannt |

## Überlappung, Vollständigkeit und Grenzen

- Alle 18 Läufe beendeten erfolgreich; je Adapter/Größe `n=3`. Phase-Fehler
  und native Abbrüche wurden mit `0` beobachtet. Jeder Lauf bereinigte genau
  2k/10k/50k Datensätze in 8/40/200 begrenzten 250er-Batches.
- Die Produktabfrage wurde in `3/3` Läufen je Adapter während eines offenen
  Writers ausgelöst. Im Modell kam das Ergebnis in `0/3` Läufen bei offenem
  Writer zurück. In Chromium kam es in `3/3` Läufen zurück, während irgendein
  anderer `catalogEntries`-Writer offen war; der **auslösende** Writer war beim
  Ergebnis in `0/3` noch offen. Das belegt zeitliche Überlappung mit einem
  anderen Writer, nicht die Ausführungszeit oder Queuezeit der Abfrage.
- Separate Disjoint-Store-Kontrolle: Ergebnis vor Writer-Terminalereignis
  Modell `0/3`, Chromium `3/3`. Sie ist kein Ersatz für die Produktabfrage.
- Während Check-/Validierungsphasen wurden keine getrennten aktiven
  Produktlese- oder Eingabe-Latenzen erfasst. Browser-UI, Paint, Fernbedienung,
  AVPlay, Tizen 4.0, reale Quote und Neustart/Crash-Durabilität bleiben
  unbekannt. Das sind keine TV- oder Release-Ergebnisse.
- Die Modellmesswerte sind Modellwerte, die Chromium-Messwerte gelten für
  diese Headless-Chrome-Version und diesen Host. Ein Vergleich ist kein
  Nachweis der Laufzeit auf dem 2018 Samsung TV. Interne IndexedDB-Queuezeit
  bleibt ausdrücklich unbekannt.

## Priorisierte P1-Empfehlung (nicht implementiert)

Der größte native 50k-Posten ist `sync.append`: Median 19,710 ms bzw. 72,6 %
des gesamten Sync-Medians; p95 19,843 ms bzw. 72,5 %. Cleanup folgt mit
4,249 ms Median; Kandidatenprüfung und Publish-Recheck liegen darunter.
Im Produktcode führt `append()` pro Datensatz nacheinander einen
`byIdentity.count()`- und einen `add()`-Request aus
(`js/catalog-repository.js`, `append`, ca. Zeilen 747–786). Das ist ein
konkreter, messungsnaher Prüfpunkt, aber die Messung beweist nicht, welcher
Anteil auf diese Requests, Indexpflege oder Engine-Kosten entfällt.

Kleinster sicherer P1-Versuch: in einem separat genehmigten Schritt eine
sync-lokale Duplikat-Zählung als Alternative zu den wiederholten
Identity-Count-Requests prototypisieren und mit identischen Fixtures sowie
Duplikat-, Abort-, Retry- und Wiederanlauffällen vergleichen. Die Zählung
müsste über Batchgrenzen und unsichere Commit-Ausgänge korrekt bleiben. Dabei
unverändert erhalten: Kandidaten-Vollprüfung, atomarer Publish-Recheck,
Fencing, 250er-Standardbatches und der 50er-Schreibpfad nach Quota-Fehler.
Keine Erhöhung der Batchgröße und keine Produktionsänderung ist durch diese
Hostmessung freigegeben. Vor TV-Nachweis bleibt die Freigabe gesperrt.
