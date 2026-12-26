# StreamX – aktueller Entwicklungsplan ab Phase 7

Stand: 26.12.2026. Dieser Plan aktualisiert die historische [Phase-7-Planung](PHASE-7-PLAN.md), ohne historische Gerätebefunde umzudeuten.

## Verbindlicher Ausgangspunkt

- `main`: `498f05fc2f798318b03790750a61def9e56fc9f5` (Merge von PR #86; Quellbaum identisch mit `b31e522a68333e0bc6b2d8a2b979582643107750`).
- [Main-CI](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/51966381677): 3/3 Jobs erfolgreich; [Push-CI des Quellstands](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/51958715217) und [PR-CI](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/51958720613) zusammen 6/6 Jobs. Gemeldete Host-Vollsuite 984/984; JavaScript-CodeQL 0 Alerts auf dem Quellstand.
- Zwei erfolgreiche native Chromium-Import-/Löschzyklen mit jeweils 76.000 synthetischen Einträgen, explizitem Neustart, URL-Erhalt und manuellem Wiederimport. Browserbefunde sind keine TV-/Quota-/Crash-Garantie. Vollständiger Log-Audit und native Fehler-Injektion der normalen App blieben offen.
- F20 (leere Suchseiten) wurde softwareseitig korrigiert, physische Abnahme fehlt. Die experimentelle vollständige DB-Löschung und der logische Katalogreset sind getrennt. Der vollständige Reset verwirft ausdrücklich kataloggebundene Einstellungen und erhält die geprüfte Playlist-Adresse im bestehenden Local Storage sowie separat gespeicherte Resume-History; keine automatische Synchronisierung.
- Betreiberentscheidung: Entwicklung und automatisierte Tests in der regulären StreamX-App. Nach unabhängiger Prüfung und grüner CI dürfen auf `main` integrierte Entwicklungsstände übernommen werden. Eine gemeinsame physische Abnahme erfolgt erst nach Abschluss aller Entwicklungsphasen und ausdrücklicher Freigabe. Kein Merge ist für sich ein Release.
- Der frühere Xtream-/Hybrid-Architekturpfad (PR #85) ist gestoppt und archiviert; keine Übernahme divergenter Prototypen. Bestehende Xtream-Funktion bleibt unverändert. Branch-Bereinigung ist auf Betreiberwunsch zurückgestellt.

## Reihenfolge und Abnahmekriterien

| Paket | Ziel | Softwareseitige Abnahme |
| --- | --- | --- |
| 7.1 Navigation und Suche | Verlässlich volle Suchseiten, logische Fokusposition, korrektes Zurück-Verhalten | F20: Suche über alle Gruppen je Typ; Seiten mit bis zu 50 tatsächlichen Treffern, keine leeren Zwischenseiten, letztes Ergebnis korrekt; 0/1/49/50/51/99/100/101 Treffer; seltene/späte Treffer, schnelle Filter-/Gruppenwechsel, gehaltene Tasten, Stale-Callbacks, Fokus und Back. Keine unnötige UI-Neugestaltung. |
| 7.2 Wiedergabe und Resume | Stabilität bestehender AVPlay-Zustandsmaschine | Vorhandene F03-, Session-, Seek-, Retry-, Senderwechsel-, Pause- und Resume-Regressionen auf aktueller Basis; keine neue Wiedergabeengine, kein unnötiger Reopen bei Navigation; Fehler-/Abbruchpfade und alte Callbacks prüfen. Nur reproduzierbare Lücken korrigieren; echte Wiedergabe bleibt TV-Prüffall. |
| 7.3 Serien und Listenleistung | Vorhandene Wartebedingungen bewerten und tatsächliche Engpässe eingrenzen | 7.3a-Entscheidung (vollständige abgeleitete Hierarchie abwarten) bleibt gültig. Hostmessungen für erste nutzbare Liste, Titelsuche, vollständige Staffel-/Folgenhierarchie, Fokus-/Restore und späte Folgen mit vorhandenen synthetischen Fixtures. Keine unvollständigen Ergebnisse als vollständig ausgeben; nur bei nachweisbarem Vorteil und Äquivalenz eine kleine Optimierung vorschlagen. Kein persistenter neuer Index oder Schemawechsel. |
| 7.4a Speicher- und Status-UX | Verständliche Synchronisierungs-, Lösch- und Fehlerzustände | Prüfen, ob ein Busy-Hinweis in der normalen App durch Hintergrundfortschritt überschrieben wird; nur belegte Status-/Fokusdefekte beheben. Log-/Konsolenaudit mit synthetischen Secrets, keine Ausgabe echter Playlist-Daten, bestehende Credential-Maskierung. Logischer vs. vollständiger Reset bleibt klar; bei unbekanntem nativem Delete keine automatische Wiederholung, kein Reset-Fence-Abbau. Kein neuer Destruktivablauf. |
| 7.4b Konsolidierte Integration | Letzter automatisierter Abgleich aller Pakete | Vollsuite, ES5, Offline/Privacy, Release-Allowlist, Manifest-/Projektvalidator, CodeQL und GitHub-CI auf exakt demselben Kandidaten; vorhandene Chromium-Smokes und große synthetische Kataloge, soweit reproduzierbar. Offene/skipped Checks getrennt ausweisen. Keine signierten WGTs oder TV-Operationen. |
| 7.4c Gemeinsame TV-Abnahme vorbereiten | Eine konsistente spätere Abnahme auf dem 2018er Samsung | Eine Checkliste mit eindeutigem Kandidaten-SHA, Quelle/URL-Erhalt, Kaltstart, Remote, Suche, Serien, AVPlay, Neustart, Quota und kontrollierter vollständiger Löschung. Datenerhalt und destruktive Tests ausdrücklich trennen. Ausführung erst nach Betreiberfreigabe. |

## Arbeitsweise

1. Neue, kleine PRs von geprüftem `main` aus; keine historischen Branches zusammenführen. Branch-Historie nicht umschreiben. Pro Paket genaue Basis und Head-SHA dokumentieren.
2. Bestehende Tests und Harnesses zuerst nutzen. Neue Regressionen nur für beobachtete Fehler oder eine nachweisbare Abdeckungslücke. Kein künstliches Erzwingen eines Produktfixes bei bestandenen Tests.
3. Tizen 4.0/ES5, App-/Package-ID, Manifest, M3U/M3U Plus, AVPlay-only, 50er Ergebnispaging, manuelle Synchronisierung, Single-Instance-Betriebsannahme und vorhandene Speicher-/Audit-/Fencing-Garantien erhalten. Keine neue Abhängigkeit, Berechtigung, Hybrid-Architektur, EPG oder separate Test-App.
4. Vollständige Löschung bleibt eine separat bestätigte experimentelle Wartungsaktion. Keine automatische Löschung, kein paralleler Backup-Katalog, kein Auto-Import/Retry und kein neuer Credential-Speicher. Unklare native Zustände bleiben gesperrt. Hostmessungen nicht als physische TV-Messung ausgeben.
5. Tests/CI und unabhängige Codeprüfung vor jedem Main-Merge; darüber hinaus keine Veröffentlichung, Signierung oder physische Installation, bis alle Phasen beendet und die Freigabe separat erteilt wurde. Historische widersprechende Ablaufhinweise in README/AGENTS/Workflow-Dokumentation als solche kennzeichnen und mit der aktuellen Betreiberentscheidung abgleichen.

## Unmittelbar nächster Auftrag: 7.1

Bestands- und gezielter Regressionsabgleich für Navigation/Suche auf dem aktuellen Main-Stand. F20-Fix beibehalten, die oben genannten Szenarien mit vorhandenen Host-/Browser-Tests überprüfen und konkrete fehlende Fälle ergänzen. Nur bei reproduziertem Defekt minimalen Produktfix implementieren. Kein weiterer Funktionsbereich im selben Auftrag, kein TV-Test, kein Release. Bericht mit exaktem SHA, geänderten Dateien, Testzahlen, CI, bekannten Grenzen und Rückweg. Danach 7.2.

### 7.1 geprüfter Stand

- Basis des Prüfstands: `498f05fc2f798318b03790750a61def9e56fc9f5`;
  Prüf-Head dieses begrenzten Abgleichs wird nach der unabhängigen Prüfung
  gemeinsam mit dem PR-SHA dokumentiert.
- Hostabnahme auf dem Main-Baum: bestehende Navigation-/Suche-Regressionssuiten
  `73/73` bestanden, einschließlich gezielter 49/50/51- und
  99/100/101-Gruppen-/Senderpfade, 3101er-Suchtreffer, gehaltene Pfeile,
  Stale-Callbacks, Suchersatz, Rückweg und Fokus.
- Ergänzt wurde ein synthetischer Direktvergleich für
  `0/1/49/50/51/99/100/101` Treffer je Live, Movies und Series über 51
  Gruppen. Der Test läuft alle Suchseiten bis zur letzten Seite und prüft
  Seitenarten, Terminalseite, doppelte Sequenzen und Rücknavigation zur ersten
  Seite. Ergebnis: `8/8` neue Grenzfälle bestanden; die erste Suche liefert
  damit keinen leeren Zwischenzustand und erreicht 101 über drei Seiten
  (`50/50/1`) vollständig.
- Vollsuite auf dem Kandidaten: `706/706` Hosttests bestanden. Separat
  bestanden: ES5-Prüfung für 23 Produktions-/Inline-Markierungen,
  Projekt-/Tizen-4.0-Strukturvalidierung, Offline-/Privacy-Check,
  Release-Allowlist und der native Chromium-Sparse-Search-Smoke.
- Secret-Scan der drei geänderten Dateien: keine Secrets gefunden.
- Frühere 3101er- und Sparse-Suchtests wurden auf dem unveränderten Produktbaum
  ebenfalls wiederholt und bestanden. Späte Treffer, schnelle Suchersatzwege,
  Held-Keys und Stale-Replies waren bereits durch bestehende Regressionsfälle
  abgedeckt.
- Kein reproduzierbarer Navigations-/Suchdefekt gefunden. Daher kein
  Produktionscode geändert. Die Änderungen beschränken sich auf die neue
  Hostregression und einen CI-namentlichen Abnahmeschritt.
- Offene Geräteprüfung: kein Tizen-/Samsung-TV-Lauf, keine reale Wiedergabe,
  kein echtes AVPlay, keine reale Quota-/Crash-Abnahme und kein Signatur-/Release-Vorgang.
- Rückweg: der Prüf-Head ist der unveränderte Roadmap-/Test-Candidate; ein
  Produktionsfix ist nicht enthalten. Bei Ablehnung der zusätzlichen Regression
  genügt das Zurücknehmen des Test-/Workflow-Commits; keine Katalog-, Schema-
  oder Einstellungsdaten werden verändert.

