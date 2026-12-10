# StreamX 1.3.0 – tatsächliche gemeinsame TV-Abnahme

Vom Projektinhaber im 1.3.1-Auftrag mitgeteilt; dokumentiert am **10.12.2026**.
Samsung **GQ55Q8FNG, Tizen 4.0**, StreamX **1.3.0**, Release-Quelle
`370c03b7ff53053d9ec2b7fea79923726c36b881`, Dokumentation `bda412a7…`.
Keine erneute Installation, Gerätemessung oder Paketfingerprüfung dieses Auftrags.

**61 von 62 Formularpunkten bestanden. Zusätzlich wurde die fehlerhafte
Seriensuche in den Anmerkungen gemeldet.** Keine pauschale fehlerfreie Phase-2-
Abnahme und keine Übertragung auf die noch lokale Version 1.3.1.

Vom Eigentümer als erfolgreich berichtet:

- Katalogerhalt, Offline-Start, Gruppen, Paging, Navigation und Fernbedienung.
- SD, HD, FHD, 4K sowie früher problematische Sender mit AVPlay.
- Playback Session und Menüwechsel, Filmsteuerung, Pause und Seek.
- Resume nach App-Neustart, Serien/Staffeln/Episoden.
- Audio, Untertitel, Bildformate, Netzwerkunterbrechung und Recovery.
- Mindestens 50 Senderwechsel und 60 Minuten kontinuierliche Wiedergabe ohne
  Absturz oder Blockierung.

Diese zusammengefasste Mitteilung enthält keine einzelnen 62 Formularantworten,
Rohtraces, Cold-/Warm-Laufzahlen, Codecprofile oder vollständige Fehlercodes.
Solche Details werden nicht ergänzt. Die gemeldete Netzwerk-Recovery ist kein
Nachweis eines harten Prozessabbruchs während einer IndexedDB-Transaktion.

| Gemeldeter Messpunkt | Tatsächlicher Wert / Grenze |
| --- | --- |
| Kaltstart / Warmstart | jeweils **15 s**, Einzelergebnisse, kein Median |
| Sichtbare Katalogprüfung | ungefähr **15 s** |
| Anschließendes Laden | ungefähr **1 s**; Abgrenzung zum gesamten 15-s-Start nicht mit Rohzeiten belegt, nicht zu einem erfundenen exakten 16-s-Wert addieren |
| Senderwechsel | ungefähr **2 s** |
| Gruppenwechsel | ungefähr **200 ms** |
| Senderoverlay | ungefähr **500 ms** |
| Native Bulk-/Cursorroute | **unbekannt** |
| Native IndexedDB-Belegung / Quote / RAM | **unbekannt** |

Offene Fehler: langsame Startprüfung; manuelle Synchronisierung scheitert mit
„Nicht genug Speicher für den neuen Katalog. Der bisherige Katalog bleibt erhalten.“;
Seriensuche fehlerhaft. Die UI-Meldung allein ersetzt keinen nativen Fehlertrace
oder eine ermittelte Quote. Keine bestimmte Byteobergrenze oder Ursache behaupten.

Neue Produktentscheidung: letzte Auswahl einschließlich Bereich/Gruppe/Titel und
Serienhierarchie wiederherstellen, **kein Autoplay**, Live TV nur als Fallback.
Dies ist eine neue Anforderung, kein fehlgeschlagener alter Formularpunkt.

Korrekturen gemeinsam in **1.3.1** lokal umsetzen/prüfen; danach Bericht und Stopp.
Kein Zwischenrelease oder separate Teilabnahme. Phase 3 bleibt unbegonnen.
Die [Startupanalyse](PHASE-2-STARTUP-OPTIMIZATION.md),
[Quota-Analyse](PHASE-2-QUOTA-ANALYSIS.md) und der
[Implementierungsbericht](STREAMX-1.3.1-IMPLEMENTATION-REPORT.md) führen die
Hostnachweise und weiterhin offenen Hardwarefragen getrennt auf.
