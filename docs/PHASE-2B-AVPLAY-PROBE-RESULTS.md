# Phase 2B.1 – gemeldete AVPlay-Geräteergebnisse

Dokumentiert am 09.12.2026. Quelle: Rückmeldung des Projektinhabers, nicht von
Codex ausgeführte Geräteaktionen. Quellbasis `95170dcfcd6d6c7714687a8b020969487db0fc4c`,
StreamX Player Lab auf **Samsung GQ55Q8FNG, Tizen 4.0**. Firmware, genaue
Testzeitpunkte, Run-IDs, Netz-/Inspectorzustand und der Fingerprint des tatsächlich
mit Quellen bestückten WGT wurden nicht mitgeteilt. Keine privaten Daten gelesen.

| Öffentliche Kontrollquelle | AVPlay Bild und Ton | HTML5 Bild und Ton – vorherige Eigentümermeldung |
| --- | --- | --- |
| Apple BipBop HLS | PASS | PASS |
| Big Buck Bunny HLS | PASS | PASS |
| Tears of Steel HLS | PASS | PASS |
| W3Schools MP4 | PASS | PASS |
| MDN Flower MP4 | PASS | PASS |

**AVPlay: 5/5 mit Bild und Ton bestanden.** Die vorherige Rückmeldung berichtet
insgesamt **10/10** Versuche über beide Engines. Audio allein wurde nicht als
Videonachweis gewertet. Wiedergabestart subjektiv schnell, subjektive Bildqualität
vergleichbar mit HTML5. Keine quantitativen Startzeiten, Auflösungs-/Codec-
Auslesungen oder statistisch kontrollierten Qualitätsvergleiche vorgelegt.

W3Schools wurde auf dem TV erfolgreich wiedergegeben, obwohl zuvor auf dem PC
HTTP 403 beobachtet wurde. Das ist kein Nachweis einer allgemeinen Authentifizierungs-,
Header-, TLS- oder Zugriffsumgehung; die genaue Ursache unterschiedlicher
Requestbedingungen bleibt unbekannt. Es wird keine Adresse aus dieser Meldung
rekonstruiert, abgerufen oder als Fixture übernommen.

## Entscheidung des Projektinhabers

Die Grundmachbarkeit ist bestätigt. Der Eigentümer gibt die **produktive
AVPlay-Integration als einzige Engine** für StreamX **1.2.2** frei, ohne weitere
Forschungsphase oder zusätzliche isolierte Vergleichsreihe. Keine automatische
Enginewahl, HTML5-Fallback oder Bibliotheks-/MSE-Erweiterung. Historische
HTML5-Vergleichsergebnisse bleiben erhalten, sind aber kein künftiger Produktpfad.
Der bereits begonnene Source Selector bleibt als unvollständiger lokaler Stand
erhalten und wird nicht in die Produktintegration einbezogen.

Bewusst zur **produktiven Geräteabnahme verschoben und weiterhin offen**:

- 4K/UHD, HEVC, konkrete Profile/Container und ursprünglich betroffene Quellen;
- echtes Provider-Live-TV und längere laufende Übertragungen;
- schnelle/wiederholte Senderwechsel, physische Freigabe und Video-/Weblayer;
- Prepare-/Seek-Abbruch, verspätete Callbacks, native Hänger und Recovery;
- Netzwerkunterbrechung/Wiederverbindung, Home/Hintergrund/Rückkehr, Langlauf;
- Film-/Seriensteuerung und Seekbarkeit geeigneter Quellen auf dem echten TV.

Öffentliche HLS-Kontrollen belegen diese Fälle nicht automatisch. Die vorliegenden
Ergebnisse sind **keine TV-Abnahme des neuen produktiven 1.2.2-Codes**. Keine
Wiederaufnahme der übersprungenen IndexedDB-Crash-/Quota-/Ressourcentests durch
diese Meldung; frühere akzeptierte Grenzen bleiben bestehen. Die 23-s-Startursache
ist unverändert ungeklärt.

Weiterer Umfang und reale Hostprüfungen im
[Integrationsbericht](PHASE-2B-AVPLAY-INTEGRATION-REPORT.md). Kein Commit/Push,
WGT-Build oder Installieren vor dessen Vorlage; kein solcher Vorgang hier.
