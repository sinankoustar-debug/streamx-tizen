# StreamX 1.2.2 – produktive AVPlay-Geräteabnahme

Dokumentiert **10.12.2026** nach dem Bericht des Projektinhabers.
Gerät **Samsung GQ55Q8FNG, Tizen 4.0**. Gemeldete App **StreamX 1.2.2**,
zugehöriger Release-Quellstand `00f37f6c420d30b261421579eb756ceedf978e68`.
Keine eigene TV-Verbindung, Installation oder Messung dieses Dokumentationsauftrags;
Firmware und installierter Paketfingerprint wurden im neuen Bericht nicht genannt.
Die [Release-Paketprüfung](PHASE-2B-RELEASE-1.2.2.md) bleibt ein eigener Nachweis.

## Ergebnis und Entscheidung

**18/19 Abnahmepunkte bestanden, laut Projektinhaber.** Die **produktive AVPlay-
Integration ist erfolgreich abgenommen**. AVPlay bleibt einzige produktive Engine;
keine alternative Engine oder zusätzliche Forschungsphase erforderlich.

Die übermittelten Einzelbeobachtungen werden nachfolgend wiedergegeben. Sie sind
eine Zusammenfassung, keine von Codex erfundene Rekonstruktion einer nummerierten
19-Punkte-Checkliste. Serienauflösung und Startzeit sind getrennte offene Aufgaben;
der 30-s-Wert wird nicht nachträglich als zusätzlicher fehlgeschlagener Punkt der
18/19-Zählung interpretiert.

| Bereich | Tatsächlich gemeldet |
| --- | --- |
| Katalog und Startziel | Bestehender Katalog vorhanden; Live TV öffnet automatisch; kein erneuter Playlist-Download beobachtet |
| Navigation | Gruppen-/Sendernavigation, Senderwechsel im Vollbild und Senderlisten-Overlay funktionieren |
| Medien | SD, HD, FHD und 4K funktionieren; bisherige 4K-Audio-only-Sender zeigen nun auch Bild; bisher nicht abspielbare Sender funktionieren; Filme funktionieren |
| Ausgabe | Bild und Ton synchron; türkiser Vollbildrahmen verschwunden |
| Wechselzeit | Etwa **2 Sekunden** pro Senderwechsel, grobe Gerätebeobachtung, keine instrumentierte Verteilung |
| Stabilität | Keine Abstürze oder blockierte Wiedergabe festgestellt; **15 Minuten** kontinuierliche Wiedergabe bestanden |
| Serien | Nicht funktionsfähig: „Serienepisoden sind über M3U noch nicht einzeln auflösbar.“ |
| App-Start | Zuletzt etwa **30 Sekunden**, zuvor 23 Sekunden gemeldet; Ursache nicht nachgewiesen |

## Abgrenzung und Folgeauftrag 1.2.3

Serienbefund: `openSeries()` in 1.2.2 lehnt lokale M3U-Katalogeinträge ausdrücklich
ab. Das ist eine fehlende lokale Episodenauflösung, kein gemeldeter AVPlay-Decoder-
Fehler. Der Zusatzauftrag erlaubt nun abgeleitete Serie→Staffel→Episode-Navigation
auf vorhandenen lokalen Datensätzen, ohne automatische Sync oder Schema-Migration.

Startzeit: Die Werte 23/30 s haben keine dokumentierte gleiche Messmethodik oder
Phasenaufteilung. Weder AVPlay noch IndexedDB oder Integritätsprüfung sind dadurch
als Ursache bewiesen. 1.2.3 erweitert ausschließlich die Instrumentierung und
behält vollständige Validierung und Offline-first-Verhalten bei.

Die bestehende 1.2.3-Session-/VOD-/Overlayentwicklung bleibt erhalten. Deren neue
Funktionen einschließlich M3U-Auflösung sind **noch nicht am TV abgenommen**.
Ergebnisse im [ergänzten Implementierungsbericht](PHASE-2CDE-IMPLEMENTATION-REPORT.md).
Keine automatische Releasefreigabe aus der 1.2.2-Abnahme ableiten: weiterhin kein
Commit/Push/WGT/TV-Zugriff dieses Auftrags.

Nicht aus diesen Befunden ableiten: universelle Codec-/HEVC-/DRM-Kompatibilität,
Langlauf über 15 Minuten, sämtliche Netzwerk-/Suspend-/Crash-/Quota-Recoveryfälle,
Seek-/Resume-/Trackfähigkeiten jedes Formats oder eine maximale Speicherkapazität.
Der frühere Testumfang und ausdrücklich akzeptierte Einschränkungen bleiben
erhalten; keine nicht gemeldeten Tests als PASS markieren.
