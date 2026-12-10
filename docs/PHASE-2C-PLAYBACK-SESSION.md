# Phase 2C – Playback Session, lokales StreamX 1.2.3

Stand 09.12.2026. Basis `00f37f6`, Dokumente `6baca9b`, Branch `ui-redesign`.
Ergänzung 10.12.2026: [1.2.2-AVPlay-Abnahme erfolgreich](PHASE-2B-TV-ACCEPTANCE-1.2.2.md),
18/19 laut Eigentümer. Die neue 1.2.3-Session sowie Serien-/Startupzusätze bleiben
lokal und benötigen eigene spätere Freigabe und TV-Abnahme.

`js/playback-session.js` verwaltet ausschließlich Sessionabsicht über dem
weiterhin exklusiven `js/player-avplay.js`. Die Bibliothek besitzt keinen eigenen
Player. `playback-ui.js` hält weiterhin Gruppen-/Fenster-/Overlayanker; Quelle und
Position liegen nicht im navigierbaren Listenfenster. `app.js` verdrahtet beide.

| Vertrag | Verhalten |
| --- | --- |
| `select(entry,cb,initialPause,resumeAt)` | Bewusste Auswahl. Gleiche stabile Identität **und** URL bei gültiger Session: zurückkehren, kein Open/Prepare. Andere Quelle: unveränderte native Serialisierung. URL nur intern im RAM. |
| `hide / show` | Menümodus. Live bleibt PLAYING; native Fläche unter undurchsichtigem Menü verborgen. VOD speichert Position und pausiert; Rückkehr spielt nur bei zuvor bestehender Playabsicht. Keine native Open-/Prepare-/Rect-Operation. |
| `play / pause` | Explizite Pause verwirft Menü-Autoresume. Während Prepare/Seek, Retirement oder Retry-Wartezeit wird nur die Absicht des aktuellen/neuesten Versuchs geändert. Keine konkurrierende native API, kein VOD-Play aus dem Bibliotheksmodus. |
| `stop / destroy` | Position sichern, Session-/Resumeabsicht und Timer freigeben. Späte Native-Abschlüsse bleiben dem unveränderten Owner unterstellt; Timeout bedeutet niemals Freigabe. |
| `valid / entry / status` | UI-interner Sessionstatus. `entry` enthält private Felder und ist **keine Diagnose-/Logschnittstelle**. Returnknopf nur bei gültiger Session. |
| `snapshot / getInfo` | Native datenschutzbegrenzte Messwerte; keine Quelle/Identität. Optionale Reads nur ohne offene native Operation. |
| `suspend / foreground` | Tatsächlicher App-Hintergrund sichert VOD und fordert sicheren Stop an. Foreground startet nichts automatisch. Erneute bewusste Auswahl erforderlich. |

`Zur Wiedergabe` ist im Menü sichtbar und über Rechts/Links bei Playlist bzw.
über den Fallback in der oberen Navigation erreichbar. Back aus Vollbild verlässt
zuerst ein Overlay, danach Vollbild. Back aus der Bibliothek kann eine gültige
Session wieder zeigen; Episoden-Back bleibt vorgeordnet. Der aktuelle Eintrag
erhält zusätzlich eine Play-Markierung; reine Zeilenauswahl löst nichts aus.
Stop ist im Transportoverlay und als registrierte Medientaste vorhanden.

Wiedergabesitzung und Kataloggeneration bleiben getrennt: Sync darf einen weiter
laufenden, inzwischen entfernten Sender nicht retunen. Alte Listen-/Dialogdaten
dürfen ihn nicht neu öffnen. Resume-Bestätigung prüft eine lokale Katalogquelle
nochmals über das zentrale Read-Gate und respektiert den neueren Fokuskontext.

Native Grenzen unverändert: Prepare 20 s, Seek 8 s, Fortschrittswatchdog 30 s,
höchstens drei Opens mit 1-/2-s-Retry; ein Besitzer, ein neuester Wechsel. Kein
BLOCKED-Bypass. Hintergrundfreigabe bleibt die bisherige konservative Stop-Policy,
keine neue unbewiesene AVPlay-Restore-Nutzung.

Nachweise: `tests/playback-session.test.js`, unveränderte AVPlay-Lifecyclefälle und
alle 2A-/Sync-Regressionen; Zahlen im [Gesamtbericht](PHASE-2CDE-IMPLEMENTATION-REPORT.md).
Hostmodelle beweisen weder tatsächliches Weiterlaufen von Audio unter dem Menü
noch Decoder-/Flashfreigabe auf Tizen.

TV-Abnahme nach gesonderter Freigabe: Live mehrfach Vollbild→Menü→Return, gleiche
und andere Quelle, Play-Markierung, Stop, schneller Wechsel/Prepare/Seek/Back,
VOD automatisch versus manuell pausiert, Sync mit entfernter Quelle, Home/Rückkehr.
Native Open-/Prepare-Zähler und Lauf getrennt von beobachtetem Bild/Ton bewerten.
Kein Neustart allein durch Menü/Settings/Sync. Kein neuer Geräte-PASS dieses Auftrags.
