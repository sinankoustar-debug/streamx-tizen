# Phase 2A – gemeldete TV-Abnahme von StreamX 1.2.1

Dokumentiert am 09.12.2026 im Auftrag Phase 2B.0. Quelle der Geräteergebnisse:
ausdrückliche Rückmeldung des Projektinhabers in diesem Auftrag. Codex hat diese
Gerätetests nicht selbst ausgeführt und in diesem Auftrag keine TV-Verbindung
hergestellt.

## Ergebnis und überprüfbarer Bezug

**Phase 2A ist laut Projektinhaber auf dem realen Samsung Q8FN mit Tizen 4.0
erfolgreich abgenommen: alle 13 gemeldeten Abnahmepunkte bestanden (13/13).**
Der Projektinhaber gibt damit den Beginn von **Phase 2B.0 – Research & Architecture**
frei. Daraus folgt keine Freigabe zur Produktivimplementierung oder neuen
Build-/Geräteaktionen in diesem Auftrag.

| Bezug | Stand / Evidenzgrenze |
| --- | --- |
| Version / Quellstand | StreamX **1.2.1**, Commit `14574417f7f5bd4cc1280e9546ee48f4f278df29`, `ui-redesign`. Lokaler HEAD stimmt überein. |
| Gerät | Samsung Q8FN, Tizen 4.0, laut aktueller Rückmeldung. Historisch GQ55Q8FNG (2018); Chromium M56 ist die Plattformzuordnung, keine neue Runtime-Auslesung. |
| Firmware | Für diese Abnahme nicht erneut angegeben. Historischer Probebericht nennt T-KTM2DEUC-1360.0; nicht ungeprüft als erneut gemessenen aktuellen Stand ausgeben. |
| Abnahme | **13/13 PASS**, als Gesamtmeldung des Projektinhabers. Die nummerierte Liste und Einzelmessprotokolle der 13 Punkte wurden mit diesem Auftrag nicht übermittelt. Deshalb werden hier keine erfundenen Einzel-PASS-Zeilen rekonstruiert. |
| Zeitpunkt / Messbedingungen | Meldung am Dokumentationstag; genauer Testzeitpunkt, Kalt-/Warmstart, Inspector- und Netzwerkzustand nicht angegeben. |
| Vorher geprüfter Paketkandidat | Signiertes 1.2.1-WGT aus genanntem Commit, **68.391 Bytes**, **18 Dateien**, SHA256 `B286679027A082EC7717C9E028473F6B009EFF76D5B1BDFB2514CA488648B05A`. Im vorherigen Buildauftrag verifiziert. Die nun gemeldete Geräteabnahme enthält keinen zusätzlichen binären Fingerprint des tatsächlich installierten Pakets. |
| Automatik / CI | Vorherige lokale Suite und tatsächlicher [Actions-Lauf #24](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/48311114698) **364/364 PASS**. Das sind getrennte Host-/CI-Nachweise, keine 364 Gerätetests. |

Der [Releasebericht](PHASE-2A-RELEASE-1.2.1.md),
[Navigationsbericht](PHASE-2A-NAVIGATION-REPORT.md), das
[Review](PHASE-2A-REVIEW.md) und die
[Korrekturzuordnung R1–R7](PHASE-2A-REMEDIATION-REPORT.md) bleiben historische
Nachweise. Der Eigentümer hatte ausdrücklich auf ein weiteres unabhängiges
Re-Review verzichtet und dessen Risiko für den Testkandidaten akzeptiert.
Dieses Re-Review wird durch die TV-Meldung nicht nachträglich als durchgeführt
oder bestanden dargestellt. Die damalige NO-GO-Analyse beschrieb den später
korrigierten Stand; sie ist keine neue Ablehnung des nun abgenommenen 1.2.1.

## Neue Gerätebefunde und verbleibende Arbeit

| Aktuelle Beobachtung des Projektinhabers | Bewertung / nächste Zuständigkeit |
| --- | --- |
| Letzter App-Start **23 Sekunden** | Einzelbeobachtung; Ursache und Aufteilung unbekannt. Keine belastbare Regression gegenüber früheren 5-/15+-Sekunden-Beobachtungen ohne gleiche Bedingungen. Getrennte Messplanung in [Research](PHASE-2B-RESEARCH.md). |
| Manche 4K-Sender nur mit Ton | Bild-/Codec-/Container-/Track-/Videoebenen- oder Quellproblem möglich; kein nachgewiesener konkreter Codecfehler. Vergleich im späteren AVPlay-/HTML5-Probe-Gate. |
| Einige Sender öffnen nicht, funktionieren in anderer IPTV-App | Unterschiedliche Engines, Quellvarianten und Netzwerkoptionen untersuchen. Nicht bekannt, ob diese andere App die externe Referenz ist. Kein Beweis gleicher Transportparameter oder automatisch größerer TV-Codecunterstützung. |
| Filmsteuerung / Zeitbalken fehlen | Playervertrag in 2B vorbereiten; Bedienoberfläche ist Folgephase **2D**. |
| Rückkehr zur aktiven Wiedergabesitzung fehlt | Session-/UI-Trennung in 2B-Architektur berücksichtigen; Rückkehrbedienung ist **2C**. |
| Cyanfarbener Vollbildrahmen bei manchen Medien | `styles.css:29` enthält `video:focus` mit cyanfarbenem Outline. Konkreter Quellkandidat, noch kein kausaler Gerätebeweis. Eng begrenzte Korrektur gehört zu **2E**. |

Die Gesamtabnahme 13/13 betrifft Phase 2A, **nicht** die Beseitigung dieser sechs
weiterhin gemeldeten Themen oder eine vollständige Abnahme aller Phase-2-Folgen.
Native Crash-Recovery, harte Prozessabbrüche, Quota-/RAM-/Flashgrenzen,
UnlimitedStorage-Vergleich und Probe-Isolation nach Deinstallation behalten den
Status der früheren Berichte: nicht nachgewiesen bzw. ausdrücklich übersprungen.
Keine dieser Lücken wird durch die Gesamtmeldung als bestanden verbucht.

## Bestandsschutz und Anschluss

Identitäten, Datenbank `streamx-catalog-v1` (Schema/Recordformat 1), Katalog-/URL-
Publikation und vorhandene Phase-2A-Korrekturen bleiben unverändert. Kein
Neuimport, Datenreset, automatischer Playlistdownload, EPG oder neue Abhängigkeit.
Private Konfiguration, echte Playlistinhalte und Stream-URLs wurden nicht gelesen.

Nächster freigegebener Umfang ist ausschließlich die Recherche und Planung in
[Research](PHASE-2B-RESEARCH.md), [Playerarchitektur](PHASE-2B-PLAYER-ARCHITECTURE.md)
und [Implementierungsplan](PHASE-2B-IMPLEMENTATION-PLAN.md). Danach stoppen.
Der nun abgenommene **1.2.1-Commit `1457441`** ist der Ausgangs-/Rückrollcheckpoint
für spätere Playbackarbeit. Ein TV-Forward-Rollback braucht dieselbe Identität und
denselben Autor sowie gegebenenfalls eine höhere Paketversion, keine Deinstallation
oder Datenbanklöschung. In diesem Auftrag keine solche Aktion.
