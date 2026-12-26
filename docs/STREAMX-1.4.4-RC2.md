# StreamX 1.4.4 RC2 — interne Build- und TV-Testvorbereitung

## F20: gemeldete leere Suchseiten

Der Owner meldet leere Zwischen-Seiten bei der Suche auf dem physischen RC2
`f6bf06467f8a2e839ad39f42c929f3ceec00ec50`; Gruppengrenzen sind eine
Vermutung, kein bestätigter Gerätebefund. Der Source-Abgleich zeigt:
`catalog-browser.js` sucht mit `groupId:null` über alle Gruppen eines Typs;
`catalog-repository.js` beendet eine Lese-Transaktion nach höchstens 1.000
geprüften Einträgen auch dann, wenn noch keine oder nur wenige Treffer
gefunden wurden. Die UI übersprang leere, veröffentlichte aber teilweise
Scanfenster als Seiten. Die entsprechenden Suchfunktionen sind im RC2 und
Ausgangsstand dieses Fixes unverändert.

Der Fix sammelt Treffer über begrenzte, unterbrechbare Lesevorgänge und prüft
einen weiteren Treffer, bevor ein Seitenende angezeigt wird. Serien-Titelsuche
wartet auf den vollständigen abgeleiteten Index. Host-/Browser-Tests mit
synthetischen Daten sind kein TV-Nachweis; eine physische Prüfung des Fixes
steht aus und ist hier nicht beauftragt. Lösch- und Resetlogik bleiben
unverändert.

## 26.12.2026: Playlist-Quellerhalt und Spiegel

### In-App-Wartung: experimenteller vollständiger Löschablauf

Der aktuelle Produktionscode enthält eine eigenständige, experimentelle
Wartungsaktion in den Speicher-/Diagnose-Einstellungen: „Datenbank vollständig
löschen“. Sie ist von „Lokalen Katalog löschen“ getrennt und erfordert eine
zweite Fernbedienungsbestätigung. Die Aktion beendet Wiedergabe und laufende
Such-/Listenarbeit, verweigert den Start bei aktiver Synchronisierung oder
Speicherunsicherheit und öffnet erst dann die Wartungssequenz.

Die Sequenz sperrt im Repository weitere lokale Arbeit einseitig. Die Sperre
wartet auf native Terminalereignisse laufender Treiberarbeit, setzt jedoch
keine explizite Plattform-, Instanz- oder Crash-Exklusivität voraus. Danach
führt ein read-only Vorprüfer eine autoritative Prüfung des committed
aktiven Katalogpaares und der Index-/Metadatenzähler bzw. des leeren
Katalogzustands mit gültigem `resetSource` aus; er ist keine vollständige
Auditierung aller Datensätze.
Der saubere, committed aktive Katalog/Quellwert wird mit einem booleschen
Bootstrap-Marker (`true` oder `false`) akzeptiert, sofern das übrige Paar
vollständig und konsistent ist. Der leere Katalogzustand bleibt dagegen nur
bei `bootstrap.attempted === true` gültig; ein `false`-Marker in diesem Zustand
bleibt ein fail-closed Zustand.

Nur ein gültiger autoritativer Wert wird in den bestehenden Rohspiegel
`streamx_playlist_url` geschrieben und unmittelbar durch Readback geprüft.
Ein wartungsinternes `preparing`/`pending`-/`complete`-Merkmal wird in
Local Storage geführt. Es sperrt einen neuen Start bei unbekanntem,
unlesbarem oder nicht abgeschlossenem Zustand; bereits bekannte
`complete`-Werte der alten Diagnose bleiben zulässig. `blocked`, Timeout,
Quoten-, Quell-, Spiegel-, Marker- oder nicht nachgewiesene native
Ergebnisse bleiben fail-closed und dürfen nicht durch einen automatischen
Retry oder die normale App entsperrt werden. Bei einer bekannten
terminalen Ablehnung vor dem Löschstart kann die Wartung den Marker
nachgewiesen auf seinen vorherigen Zustand zurücksetzen und eine
ausdrückliche Neustartfreigabe anbieten; Unsicherheit, abgebrochene,
unverifizierte oder nicht terminale Fälle bleiben gesperrt.
Ein synchrones `REPO_SYNC_BUSY` wird nicht als terminaler Fehler behandelt:
ein vorheriges `null` oder `complete` wird kontrolliert wiederhergestellt,
die Wartung bietet nur die ausdrückliche Aktion „Zur App zurückkehren“ und
kein automatisches Wiederholen oder Neuladen. Die Rückkehr setzt den
Wartungs-Fence frei; ein späterer neuer Wartungsversuch kann erneut erfolgen.
Asynchrone, timeout-, Marker-Reconciliation- oder Tamper-Fälle beim Busy-
Pfad bleiben gesperrt.
Bekannte terminale Fehler vor dem Löschrequest erlauben nur eine
ausdrückliche Neustart- bzw. Rückkehraktion, wenn Marker-, Source- und
Prior-State-Reconciliation nachgewiesen erfolgreich waren. Nach dem
Löschrequest bleibt ein `blocked`, Timeout oder sonstiger unbekannter/native
nicht terminaler Abschluss eingezäunt; ein spätes natives `success` kann
nur denselben laufenden Zustand bestätigen und setzt kein zusätzliches
automatisches Verhalten frei.

Der Marker ist nur best effort. Local-Storage-Write und Readback beweisen
weder Crash-Dauerhaftigkeit noch eine native Storage-Origin oder
instanzübergreifende Exklusivität. Verlust oder spätes Eintreffen eines
unbekannten Zustands darf nicht als Erfolg interpretiert werden.

Nach abgeschlossenem, nativ gemeldetem `deleteDatabase`-Erfolg prüft die
Wartung den Rohspiegel und setzt den Marker auf `complete`. Erst dann wird
eine ausdrückliche „App neu starten“-Schaltfläche freigegeben; ein
Wiederimport oder Neustart erfolgt nicht automatisch. Bei Erfolg würde
die vollständige Datenbank einschließlich gespeicherter App-Einstellungen
entfernt; Resume bleibt separat in Local Storage. Die vollständige
DB-Löschung und Resume-Dauerhaftigkeit sind kein belegter TV-Nachweis.

Das Implementierungsmodell ist ein experimenteller Kandidat, keine
Freigabe für TV-Erfolg. Native Verhalten, Marker-Dauerhaftigkeit,
Repeated-Restart-Semantik, Quota und physische Speicherfreigabe sind auf
Tizen 4.0 / dem 2018-Samsung-TV noch nicht gerätevalidiert. Keine TV-Aktion
oder Signierung ist hier angeordnet; historische Diagnosebuilds und deren
Abläufe bleiben unverändert.

### Getrennter Rohspiegel-Diagnosebuild (experimentell)

Historische Diagnose; nach aktueller Owner-Direktive nicht weiterentwickeln
oder für einen neuen TV-Versuch bauen oder installieren.

Der neue opt-in Einstieg `tests/tizen4-source-diagnostic/` ersetzt weder die
Produktions-App noch den alten Leer-Katalog-Diagnosebuild. Er prüft in einer
nativen read-only Transaktion das aktive Paar, Metadaten und Indexzähler bzw.
den leeren Zustand mit `resetSource`. Er liest keine Legacy-Quelle als
Fallback und führt keine vollständige Prüfung aller Datensätze durch. Ein
erfolgreicher Vorcheck belegt nur die dort geprüfte Übereinstimmung, keine
vollständige Katalogintegrität.

Der autoritative Wert wird nur im bestehenden Rohspiegel gespeichert, exakt
zurückgelesen und unmittelbar vor der Löschung sowie nach nativem Erfolg im
selben Prozess erneut verglichen. Die Anzeige enthält nur feste Statuscodes,
keine Quelle. Nach Erfolg erfolgt kein erneutes DB-Open oder Recreate. Der
eigene nichtgeheime Marker verhindert bei erhaltenem `pending` den erneuten
Start; unsichere Marker des alten Builds sperren ebenfalls, `complete`
nicht. Bei `blocked`, Timeout oder Neustart nach dem Löschauftrag bleibt
der Ablauf bei erhaltenem Marker gesperrt; späte Callbacks entsperren ihn
nicht. Geht der Marker verloren, kann ein unsicherer Zustand als Erststart
erscheinen: nicht erneut öffnen oder installieren. Weder Marker noch
Readback beweisen Crash-Dauerhaftigkeit oder gleiche Storage-Origin.

**Noch keine TV-Freigabe:** nach grünem CI und expliziter separater
Owner-Freigabe nur auf dem freigegebenen exakten SHA staging/signieren.
Windows PowerShell (Node.js und Tizen CLI installiert, bestehendes
Signaturprofil; Beispielpfad muss noch nicht existieren):

```powershell
$ErrorActionPreference = 'Stop'
$ExpectedHead = 'OWNER_APPROVED_EXACT_DIAGNOSTIC_COMMIT_SHA'
if ((git rev-parse HEAD).Trim() -ne $ExpectedHead -or (git status --porcelain)) { throw 'Wrong SHA or dirty tree' }
$Base = Join-Path ([IO.Path]::GetTempPath()) ('StreamX-SourceDiag-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $Base | Out-Null
$Project = Join-Path $Base 'project'
node scripts/build-streamx-source-diagnostic.js --stage "$Project"
if ($LASTEXITCODE -ne 0) { throw 'Staging failed' }
$Files = @('config.xml','icon.png','index.html','tests/helpers/diagnostic-source-mirror.js',
  'tests/tizen4-source-diagnostic/preflight.js','tests/tizen4-source-diagnostic/controller.js',
  'tests/tizen4-source-diagnostic/diagnostic.js')
$Actual = @(Get-ChildItem -LiteralPath $Project -File -Recurse | ForEach-Object {
  $_.FullName.Substring($Project.Length + 1).Replace('\','/')
} | Sort-Object)
if (Compare-Object ($Files | Sort-Object) $Actual) { throw 'Unexpected staged file set' }
foreach ($File in $Files) { Get-FileHash -LiteralPath (Join-Path $Project $File) -Algorithm SHA256 }
$Tizen = (Get-Command tizen.bat -ErrorAction Stop).Source
& $Tizen build-web -- "$Project"
if ($LASTEXITCODE -ne 0) { throw 'Build failed' }
& $Tizen package -t wgt -s 'StreamX-Samsung' -- (Join-Path $Project '.buildResult')
if ($LASTEXITCODE -ne 0) { throw 'Signing failed' }
$Packages = @(Get-ChildItem -LiteralPath (Join-Path $Project '.buildResult') -Filter '*.wgt' -File)
if ($Packages.Count -ne 1) { throw 'Expected exactly one WGT' }
Get-FileHash -LiteralPath $Packages[0].FullName -Algorithm SHA256
```

Diese Hashausgabe ist keine Signaturprüfung. Vor einem separat freigegebenen
Test App-/Package-ID, tatsächliche Origin, Zertifikatsidentität, Signaturen,
gepackte Dateiliste und ihre Quell-Hashes unabhängig prüfen. Niemals bei
Installationsfehler deinstallieren. Nur nach beobachtetem `complete` und
gesonderter Owner-Freigabe RC in-place installieren, leeren Katalog und
sichtbare Quelle ohne automatischen Sync prüfen, anschließend manuell
synchronisieren; Wiederholung auf befülltem Katalog nur separat freigeben.
Bei ungewissem Löschresultat nicht neu öffnen, wiederholen oder RC
installieren. Keine physische Freigabe, Quota- oder Reclamation-Garantie.

### Rohspiegel-Versuch: isolierter Baustein, kein freigegebener Gerätebuild

Historischer Stand vor dem getrennten Diagnosebuild oben:

Für den Owner-Versuch ist der versionierte Prototyp **keine Voraussetzung**:
Das vorhandene Format von `streamx_playlist_url` bleibt unverändert. Der
neue, ausschließlich hostseitig getestete Baustein
`tests/helpers/diagnostic-source-mirror.js` erhält eine bereits extern
validierte autoritative Quelle, schreibt exakt diesen Wert in den
vorhandenen Key und prüft exakte Gleichheit. Eine zweite Prüfung vergleicht
mit dem nur im laufenden Prozess gehaltenen Wert. Fehler liefern feste Codes;
eine Exception beweist nicht, dass der Write keine Wirkung hatte. Ein
Readback beweist weder Crash-Dauerhaftigkeit noch dieselbe Storage-Origin.
Der Baustein selbst prüft nicht, ob die übergebene Quelle autoritativ ist;
er ist nicht in den Diagnosebuild eingebunden und steuert keine Löschung.

**STOP für den geforderten befüllten Geräteversuch:** Die vorhandene
Diagnose lässt nur leere Kataloge zu und löscht nach `delete success` den
Rohspiegel. Sie darf deshalb keinesfalls für diesen Versuch gebaut,
installiert oder als Erhaltungsnachweis verwendet werden. Der kleinste
fehlende Implementierungsschritt ist eine strikt read-only, begrenzt
arbeitende Prüfung der tatsächlich committed aktiven Paar- und
Kataloginvarianten samt Terminalabschluss und geschlossener Verbindung; bei
fehlendem Aktivpaar ausschließlich ein gültiges `resetSource`, niemals
Legacy-/Seed-Fallback. `active()` lässt sich nicht unmittelbar dafür
verwenden, da der Recovery-Zweig IDB und Spiegel schreiben kann. Dazu muss
der neue Baustein in einen getrennt getesteten Diagnoseablauf eingebunden,
das bisherige Spiegel-Löschen entfernt und die Bestätigung erst nach
erfolgreichem Write/Readback freigeschaltet werden.

Ein späterer Ablauf darf nach `blocked`, Timeout oder unbekanntem Ergebnis
weder erneut löschen noch eine DB öffnen oder die normale App installieren.
Ein vor dem Löschauftrag gesetzter nichtgeheimer Wartungsmarker ist nur
best effort; sein Verlust oder ein Restart beweist kein natives Terminal.
Die Gleichheitsprüfung nach nativem `success` muss ohne DB-Open erfolgen,
solange der erwartete Wert im selben Prozess bekannt ist. Ein Restart mit
ungewissem Ergebnis bleibt gesperrt; es gibt keine automatische Recovery.

Erst nach gesonderter Freigabe und beobachtetem Abschluss wäre ein
kontrollierter RC-Reinstall zu planen: leeren Katalog und sichtbare Quelle
ohne automatische Synchronisierung prüfen, dann manuelle Synchronisierung
prüfen; erneuter Versuch mit befülltem Katalog nur nach separater
TV-Freigabe. Bestehende Windows-Staging-/Signieranweisungen unten beschreiben
ausschließlich die **alte Leer-Katalog-Diagnose**, nicht diesen noch nicht
fertigen Versuch. Kein WGT für den neuen Versuch erstellt oder getestet.

### Neubewertung unter Owner-Annahme einer einzelnen App-Instanz

Unabhängige parallele App-Schreiber liegen außerhalb des unterstützten
Betriebs. Damit ist kein verteiltes Mehrschreiberprotokoll allein wegen
solcher Instanzen Voraussetzung. Die Annahme beweist jedoch nicht, dass
ausstehende native Requests beim Prozessende beendet werden, oder dass
`localStorage`-Schreibvorgänge nach einem Crash dauerhaft sind.

Eine direkte Integration des Prototyps in den vorhandenen Spiegel ist noch
nicht sicher: `getConfiguration` behandelt dessen nichtleeren Inhalt als
rohe Legacy-Adresse; ein JSON-Record würde dort als Adresse angezeigt und
von älteren Versionen nicht verstanden. Der neue Host-Test zeigt beide
Richtungen: rohe Legacy-Adresse ist für den Prototyp ungültig, sein JSON
wird vom bestehenden Leser als Legacy-Adresse interpretiert. Ein weiterer
Storage-Key würde eine zusätzliche Credential-Kopie schaffen. Die bestehende
IDB-Paartransaktion bleibt die Autorität; nach bestätigtem Store-Clear
bewahrt `resetSource` die Quelle, und der Spiegel bleibt best effort.

Ein kleiner Integrationsschritt benötigt daher zuerst einen kompatiblen,
versionserkannten Lese-/Migrationspfad am bestehenden Key mit festgelegtem
Downgrade-Verhalten, ohne zweite Klartextkopie. Writes nur nach bestätigtem
Commit; verspätete Konfigurations-/Reconciliation-Callbacks innerhalb der
Instanz müssen über eine lokale Generation gesperrt und bei unklarem
IDB-Resultat aus der autoritativen DB neu abgeglichen werden. Eine
Storage-Ausnahme darf nicht als garantiert unveränderter Spiegel gelten.
Für die Unterscheidung „bewusst entfernt“ von fehlendem Marker nach Crash
fehlt weiterhin eine dauerhaft belastbare Autorität; keine automatische
Übernahme eines unklaren alten Werts. Diese Bedingungen sind hier nicht als
erfüllt behauptet; bestehende Produktionslogik bleibt unverändert.

Für Reset bleibt der kleinste verfügbare **bestätigte Store-Clear** mit
manuellem Reimport und `resetSource`; er ist keine vollständige DB-Löschung
und kann bei Quota versagen. Ein späterer expliziter Wartungsstart müsste
vor jedem normalen DB-Open beginnen, lokale Arbeit inklusive nativer
Terminalereignisse beenden und bei `blocked`, Timeout oder unbekanntem
Delete-Ergebnis auch nach Neustart gesperrt bleiben. Es fehlt ein
nachweislich über Restart erhaltenes, vor Open geprüftes Sperrsignal samt
verlässlicher Klärung eines möglicherweise noch ausstehenden Delete-Requests;
ein einzelner App-Prozess liefert diese Plattformgarantie nicht.
Keine automatische Recovery, kein produktives `deleteDatabase`.

Der isolierte Host-Prototyp `tests/helpers/playlist-settings-prototype.js`
hat keinen Produktions-Key und ist nicht in die App oder das Release
eingebunden. Ein injizierter Adapter liefert `null` für **absent** oder
einen JSON-Record Version 1 für **absent**, **committed** mit URL bzw.
**removed** ohne URL. Ungültige Records und Lese-/Schreibfehler liefern feste Fehlercodes ohne
Fehlertext. Eine Schreibausnahme beweist nicht, dass nichts geschrieben wurde.
Die Tests verwenden ausschließlich synthetische Daten und demonstrieren
auch den Verlust einer Entfernung durch einen späteren alten Schreiber.

Integrationsvertrag: Nur ein bereits nativ bestätigter atomarer IDB-Commit
oder eine ausdrücklich bestätigte, entsprechend geordnete Entfernung darf
den Prototyp aufrufen; fehlgeschlagene oder ungewisse Imports dürfen keinen
Kandidaten schreiben. Eine Migration muss von der autoritativen committed
DB-Quelle ausgehen, nicht vom potenziell veralteten Spiegel; wenn diese
Autorität fehlt oder die Entfernung unklar ist, nicht automatisch migrieren.
Kein synchroner Readback beweist Exklusivität oder Crash-Dauerhaftigkeit;
ein `ok` belegt lediglich, dass der Adapteraufruf zurückkehrte. Der Prototyp
hat weder Netzwerk noch automatische Synchronisierung und kann konkurrierende
Schreiber nicht ordnen oder spätes Überschreiben verhindern.

Vor produktiver Integration ist als nächster Schritt ein unabhängig
überprüftes, instanzübergreifendes Commit-/Entfernungsprotokoll samt
Fehler- und Crash-Semantik erforderlich; bis dahin keine Migration, keine
zusätzliche Credential-Kopie und keine Änderung der bisherigen Quelle oder
des Lösch-Fence. Host-Modelle belegen weder Tizen-Verhalten noch eine
physische Speicherfreigabe.

Der Owner erlaubt die weitere Speicherung der Playlist-Adresse im bestehenden
`streamx_playlist_url`-Local-Storage-Spiegel. Dieser kann Credentials enthalten;
kein neuer Spiegel, kein URL-Logging und keine neue Klartextkopie sind damit
freigegeben. Local Storage bleibt best effort, nicht atomar mit IndexedDB und
nicht als dauerhaft oder crashfest garantiert.

Der verbindliche Commit veröffentlicht Katalogmetadaten und `activePlaylistUrl`
gemeinsam in einer IDB-Transaktion. Erst nach Commit wird der Spiegel
geschrieben; bei Fehler bleibt der Commit bestehen und eine Warnung wird
zurückgegeben. Ein späteres Konfigurationslesen mit aktivem Paar kann den
Spiegel aus dem Paar reparieren. Ein fehlgeschlagener Import veröffentlicht die
neue Adresse nicht. Nach bestätigtem Katalog-Store-Clear bewahrt `resetSource`
die zuletzt committed Adresse transaktional in derselben DB; sie hat beim
Start Vorrang vor einem alten oder nicht lesbaren Spiegel. Der Reset markiert
Bootstrap als versucht und startet keinen automatischen Import.

Ohne aktives Paar oder gültige `resetSource` fällt die Konfiguration auf den
Legacy-Spiegel und danach einen eventuellen Seed zurück. Ein explizites,
persistentes „Quelle entfernen“ mit Tombstone bietet die App derzeit nicht:
ein leeres Eingabefeld ist kein Commit; Start einer Synchronisierung mit
leerem Feld wird abgelehnt. Deshalb lässt sich nach einer hypothetischen
externen DB-Löschung oder nur einer Spiegelentfernung nicht erkennen, ob eine
alte Quelle bewusst entfernt wurde. Auch ein alter oder fehlender Spiegel
kann nach einer solchen Löschung nicht zuverlässig als letzte committed
Adresse gelten. Katalog-Store-Clear ist nicht `deleteDatabase`.

Ein späterer Entwurf für explizites Entfernen oder Migration bräuchte eine
eindeutig persistierte, versionsgebundene Tombstone-/Commit-Semantik,
fail-closed Behandlung von Speicherfehlern und eine vorab geprüfte
instanzübergreifende Reihenfolge. Schreiben vor dem IDB-Commit könnte eine
fehlgeschlagene Quelle veröffentlichen; Schreiben danach kann ausfallen oder
von einem verspäteten älteren Callback überschrieben werden. Ein pauschaler
Spiegel-Repair beim Reset beweist deshalb weder die letzte Quelle noch
Nicht-Wiederherstellung einer ausdrücklich entfernten Adresse. Bis ein
solches Protokoll überprüft ist, wird keine produktive URL-Logik geändert.
Einstellungen und Navigation verbleiben beim Store-Clear in `appState`,
Resume ist separat in Local Storage; eine vollständige DB-Löschung würde
`appState` verlieren, und keine Haltbarkeitsgarantie für Resume folgt daraus.
Der separate Reset-Fence-STOP und der Produktionsguard bleiben unverändert.

## 26.12.2026: Tizen-4-Machbarkeit eines produktiven Reset-Fence

**Ergebnis: STOP für produktives `deleteDatabase`.** Die kleinste fehlende
Voraussetzung ist ein auf dem Zielgerät nachgewiesenes, absturzfestes,
instanzübergreifendes Exklusivitäts- und Zustandsprotokoll außerhalb der
gelöschten DB, dem alle App-Instanzen vor jedem DB-Open und jeder Mutation
unterliegen. Es muss auch einen nach Prozessverlust möglicherweise noch
anhängigen Löschauftrag sicher klären oder dauerhaft gesperrt bleiben.
Ein separates Journal allein beweist weder diesen Ausschluss noch die
Zuordnung eines nativen Terminalereignisses nach Neustart.

### Tatsächliche Grundlagen und Grenzen

- Der [Tizen-IndexedDB-Leitfaden](https://github.com/Samsung/tizen-docs/blob/master/docs/application/web/guides/w3c/storage/indexdb.md)
  nennt TV-Unterstützung ab Tizen 3.0 und zeigt Transaktionen sowie
  `deleteDatabase` mit dem historischen WebKit-Präfix. Das belegt keine
  spezifische Tizen-4-Firmwarekonformität, kein Power-Loss-Durability- oder
  Reclamation-Versprechen. `blocked` ist kein Terminalerfolg; ein Timeout
  beweist weder Abbruch noch endgültige Löschung.
- Der [Tizen-Web-Storage-Leitfaden](https://github.com/Samsung/tizen-docs/blob/master/docs/application/web/guides/w3c/storage/web-storage.md)
  beschreibt `localStorage` über Sitzungen und Fenster hinweg; Samsungs
  [FAQ](https://developer.samsung.com/smarttv/develop/faq/data-and-file-handling.html)
  beschreibt Erhalt bei Ausschalten/Update und Löschung bei Deinstallation.
  Diese allgemeinen Aussagen belegen keine atomare Read-modify-write-Sperre,
  keinen synchronen physischen Flush und keine Crash-Dauerhaftigkeit eines
  frisch geschriebenen Markers. Storage-Fehler und Quota bleiben möglich.
- Laut Samsung wird JavaScript beim Verbergen pausiert; `visibilitychange`
  meldet Verbergen/Wiederaufnahme und auch Exit
  ([Multitasking](https://developer.samsung.com/smarttv/develop/guides/fundamentals/multitasking.html)).
  Das garantiert weder ein Ereignis bei Stromverlust noch den Abschluss
  asynchroner Arbeit. `app.js` behandelt Sichtbarkeit, `pagehide` und
  `unload`, aber verwendet sie nicht als dauerhaften Reset-Fence.
- Konkret ruft `app.js` bei normalem Start `repository.init()` auf;
  `js/idb-store.js` schließt bei `versionchange` und verfolgt unbestätigte
  Schreibtransaktionen nur instanzlokal. Sein `close()` ist keine native
  Terminalbarriere für sämtliche Opens/Transaktionen. Die `syncLease` liegt
  in `appState` derselben DB und würde mitgelöscht; Lease-Prüfung und
  Löschauftrag sind nicht atomar. `scripts/validate-offline.js` verbietet
  produktives `deleteDatabase` weiterhin.

### Alternativen und Abbruchbedingungen

| Ansatz | Bewertung |
| --- | --- |
| Expliziter Wartungsstart vor jedem DB-Open | Reduziert lokale Konkurrenz, aber schützt nicht gegen ältere/fremde Instanzen und klärt nach Crash keinen alten Auftrag. Ohne gemeinsamen dauerhaften Fence bleibt er gesperrt. |
| Separate nicht gelöschte IDB für Kontrollzustand | Denkbarer Kandidat, kein zweiter Katalog; erfordert Migration, Quota-/Crash-Verhalten, atomaren instanzübergreifenden Eintritt aller Versionen und terminale Zuordnung. Separate Transaktionen sind nicht atomar mit der Kataloglöschung; bislang kein Nachweis. Keine Implementierungsfreigabe. |
| `localStorage`-Marker oder Lifecycle-Callback | Kein belegter exklusiver, absturzfester Lock; Readback oder Exit-Handler reichen nicht. |
| Bestehender bestätigter Store-Clear | Behält DB, Quelle und Einstellungen; bestehende Fences bleiben erhalten. Er hat im gemeldeten Quota-Fall nicht genügt und garantiert keine physische Freigabe. |
| Besitzerseitige Deinstallation/Neuinstallation | Historisch einmal erfolgreich gemeldet, kann mehr App-Daten einschließlich Einstellungen/Resume entfernen; weder gleichwertig mit DB-Löschung noch Nachweis physischer Reclamation. Keine automatische Maßnahme. |

Ein späterer Entwurf müsste vor dem ersten Open fail-closed starten, fremde
Instanzen und laufende Transaktionen ausschließen und bei `blocked`, Timeout,
Markerverlust, Quota oder unbekanntem Ergebnis ohne Recreate/Import stoppen;
auch ein Neustart darf Unsicherheit nicht als Erfolg behandeln. Es gibt
derzeit keinen belegten automatischen Freigabepfad für diesen Zustand.
Die einmalige kontrollierte V2-Geräteprobe belegt keinen solchen Fence,
keine wiederholte Recovery und keine physische Speicherfreigabe.

## 26.12.2026: physische Diagnose-V2-Abnahme und Designreview

Der Owner meldet folgenden Ablauf auf Samsung GQ55Q8FNG / Tizen 4.0; die
Angaben und Screenshots wurden für diesen Bericht nicht unabhängig geprüft:

- Diagnose V2 aus `daf2611bf80dfe5cc0fe2ba1bd74f4afa08316ed`: WGT
  27.708 Bytes, SHA-256
  `36A35FC2C32153BF9AD46A9C0DE8C5735B15D52C1F1DF4CBF5C1776895DFB1D0`.
  Sechs von sechs gestagten Dateihashes stimmen laut Owner überein, das
  Autorzertifikat stimmt überein und die In-place-Installation gelang.
- C1: 7/7, read-only Vorprüfung meldete leeren Katalog und leere Metadaten;
  die JA-Bestätigung ließ sich setzen. C2: Screenshot mit nativem Delete-
  Success; laut Owner schnell, aber nicht gemessen. C3: Screenshot
  „Diagnose vollständig bestätigt“; Schema- und Schreib-/Leseprobe bestanden.
- Anschließend wurde das bestehende RC2-WGT aus
  `f6bf06467f8a2e839ad39f42c929f3ceec00ec50`, SHA-256
  `696E77C168F51ED83E237F90C7180D1580E330B0FC025D47E8C5230C8C194D8E`,
  in place installiert: `cmd_ret:0`, 3.588 ms. D1: 6/6, manuelle
  Neueingabe der Playlist-Adresse, keine automatische Synchronisierung.
  D2: Screenshot mit erfolgreicher Synchronisierung von 76.155 Einträgen
  am 26.12.2026 um 10:42:06. D3: Owner meldet 10/10 für Live-Wiedergabe
  und Umschalten, Film-/Serienwiedergabe, Suche, Schließen/Neustart,
  erhaltene URL und vollständigen Katalog ohne Auto-Sync.
- Das laut Owner ausgewertete Video zeigt Suchnavigation über Kategorien, keine
  Speicherdiagnose. Exakte Sync-Dauer und frische Speicherzähler liegen
  nicht vor. Weder physische Quota/Belegung/Reclamation noch wiederholbare
  Recovery sind belegt. Dieselbe Storage-Origin ist nicht unabhängig
  nachgewiesen; Zertifikats-/Hashabgleich ist keine vollständige
  kryptografische Signaturvalidierung.

Der zuvor gemeldete `clear()`-Reset dauerte 86 s; die anschließende
Acquire-Quota bestand nach erneutem Öffnen fort. Der neue Ablauf zeigt eine
einmalige erfolgreiche manuelle Wiederaufnahme nach dem diagnostischen
Delete-/Probe-Ablauf, beweist aber weder dessen Ursache noch, dass die
DB-Löschung allein die Quota behoben hat. Die folgenden älteren Aussagen über
noch ausstehende JA-Tasten-/Delete-TV-Prüfung beschreiben ihren damaligen
Stand und werden durch diesen Befund zeitlich ergänzt, nicht allgemein
aufgehoben. Es wurde für diesen Bericht keine TV-Aktion ausgeführt.

### Produktintegration: begrenzter Entwurf, derzeit STOP

Ziel wäre ein **separat bestätigter**, destruktiver Wartungsablauf mit
demselben Katalognamen und Schema, genau einem Katalog und ausschließlich
manuellem Reimport. Der Owner akzeptiert den Verlust von DB-internen
Einstellungen und die manuelle URL-Neueingabe. Vor der Bestätigung müssten
Katalog-/Einstellungs-/Quellenverlust und die Ungewissheit einer
Speicherfreigabe deutlich angezeigt werden. Keine zusätzliche
Credential-Kopie; der alte `streamx_playlist_url`-Mirror darf nicht als
Quelle zurückkehren. `streamx_resume_v1` soll unangetastet bleiben;
Erhalt ist bei Storage-Ausfällen nicht garantiert. Der bestehende manuelle
Katalogreset mit Quellenerhalt bleibt davon getrennt und unverändert.

**Kleinste fehlende Voraussetzung:** ein nachweislich dauerhafter,
instanzübergreifend exklusiver Fence außerhalb der zu löschenden DB,
einschließlich sicherer Erkennung fehlender/beschädigter Zustände und einer
nach Neustart verlässlichen Klärung eines möglicherweise noch ausstehenden
Löschauftrags. Alle ausführbaren Versionen und Einstiegspfade, auch
Altversionen bzw. konkurrierende Instanzen, müssten ihn respektieren oder
nachweislich ausgeschlossen sein. Für Tizen 4.0 ist ein solches primitives
Koordinations-/Dauerhaftigkeitsversprechen hier nicht nachgewiesen. Ein
Local-Storage-Readback ist weder atomarer Lock noch Crash-Dauerhaftigkeitsbeleg;
ein mit der DB gelöschter Lease genügt nicht. Bis diese Voraussetzung
nachgewiesen und unabhängig geprüft ist: **keine produktive Integration**.

Ein möglicher Wartungs-Startmodus ist nur ein Designkandidat, kein Ersatz
für diesen Fence:

1. Vor *jedem* normalen DB-Zugriff und vor Bootstrap/Import ausschließlich
   Wartung oder gesperrten Zustand auswählen; fehlender, unlesbarer oder
   unklarer Fence-Zustand darf nicht als Erlaubnis gelten. Auch Rückkehr,
   Update und ältere installierbare App-Versionen müssen berücksichtigt
   werden. `app.js:941–945` öffnet heute beim normalen Start; die normale
   App erzwingt den experimentellen Marker nicht.
2. Unter exklusivem Fence keine neue lokale Operation zulassen; laufenden
   Sync nicht abbrechen, fremden Lease respektieren, AVPlay sicher stoppen.
   Alle bekannten Opens, Requests und Transaktionen einschließlich später
   nativer `complete`/`abort`- bzw. Open-Terminalereignisse erfassen und
   abschließen, Verbindungen schließen; `close()` allein ist kein Nachweis
   (`js/idb-store.js:103–125,132–200,232–233`). Eine read-only Vorprüfung
   ist lediglich eine Momentaufnahme: ohne Fence kann danach eine andere
   Instanz öffnen oder synchronisieren.
3. Nach expliziter Bestätigung den Löschauftrag genau einmal stellen.
   `blocked` und Timeout sind nicht terminal; keine Wiederholung, kein
   Open, Recreate oder Import. Spätes `success` darf nur dem tatsächlich
   identifizierten Auftrag zugeordnet werden; nativer Fehler bleibt
   gesperrt. Nach Crash/Neustart bei ungewissem Auftrag kein normaler
   Start und keine erneute Löschung, bis ein nachgewiesenes Verfahren die
   Unsicherheit auflöst. Beispiel: Ein `pending`-Marker geht verloren,
   während ein geblockter Delete später erfolgreich wird; ein inzwischen
   neu importierter Katalog könnte sonst gelöscht werden.
4. Erst nach sicher zugeordnetem nativem Erfolg unter demselben Fence Schema
   neu anlegen und eine minimale Schreib-/Lese-/Löschprobe bis zum nativen
   Transaktionsabschluss durchführen. Vor normalem Startup muss ein
   dauerhaft bestätigter Bootstrap-Schutz Auto-Import verhindern; die
   Legacy-Quelle muss entfernt und die Entfernung geprüft sein
   (`js/catalog-repository.js:1585–1612`). Bei Quota, Storagefehler,
   fehlendem Terminal oder unklarer Marker-/Mirror-Entfernung gesperrt
   bleiben. Erst danach ausdrücklich Wartung beenden und separat manuell
   Quelle eingeben und synchronisieren; kein automatischer Retry.

Das wäre eine spätere eigenständige Architekturänderung mit gesonderter
Freigabe, nicht die heutige Implementierung. Vor einer Entscheidung wären
Host- und native Browser-Tests für konkurrierende Instanzen, Fremd-Lease,
ausstehende Opens/Transaktionen, `blocked`/Timeout/spätes Success, jeden
Crash-/Restart-Übergang, Marker-Verlust, Quota, Bootstrap, Mirror und Resume
nötig; sie beweisen keine Tizen-Crash-Dauerhaftigkeit. Zusätzlich wären
plattformseitig belegte Garantien und separat autorisierte Geräteprüfungen
erforderlich. Der Produktionsguard gegen `deleteDatabase` bleibt unverändert;
eine spätere Änderung wäre gesondert zu prüfen, nicht still abzuschwächen.
Keine Produktänderung, kein Merge oder Release aus diesem Review.

## Variante B: isoliertes Designreview nach STOP

Stand des geprüften Produktcodes: `5cf8509501f9be9500e2812c22cc6057bda2af23`.
Es gibt weiterhin keine produktive DB-Löschung oder Recovery. Die
Offline-Schutzregel in `scripts/validate-offline.js` bleibt unverändert.

**Mirror und Datenumfang.** `js/catalog-repository.js:130–134` schreibt
`streamx_playlist_url` best-effort; ein Schreibfehler wird als Warnung
behandelt. Die aktive Quelle wird separat in IDB veröffentlicht und bei
Reconciliation bzw. Konfigurationslesen gespiegelt (`:150–170`,
`:1585–1596`). Nach Reset hat `resetSource` Vorrang vor dem Mirror. Der Mirror
kann somit fehlen, veraltet oder nicht lesbar sein; er enthält außerdem weder
Einstellungen noch Navigation oder Bootstrap. Er enthält bereits die
Playlist-Adresse im Klartext und ist entsprechend sensibel. Ein bloßer
Vergleich des vorhandenen Mirrors mit der kanonischen Quelle vor einer Löschung
würde keine zusätzliche Klartextkopie schaffen, aber nur eine Momentaufnahme
unter nachgewiesenem exklusivem Zugriff liefern. Werte, URLs und rohe
Fehlermeldungen dürfen nicht in Journal, Logs oder Testergebnissen erscheinen.
Ein Fehlschlag oder eine Abweichung muss vor der Löschung abbrechen.

**Minimaler gedanklicher Entwurf, nicht implementiert.** Vor dem Löschauftrag
müssten alle beteiligten Instanzen dauerhaft und exklusiv gesperrt sein, ein
fremder Lease und laufender Sync respektiert und die Quelle/Mirror-Konsistenz
geprüft werden. Ein versioniertes, streng feldvalidiertes Journal müsste
nicht-geheime Einstellungen und den Zustand `prepared` vor dem Auftrag
nachweisbar dauerhaft speichern; unbekannte oder möglicherweise
credentialhaltige Werte dürfen nicht blind übernommen werden. Beispielsweise
ist `preferences.lastLiveGroupId` eine Gruppenkennung und nicht allein wegen
ihres Feldnamens als credentialfrei bewiesen. Danach müsste `pending` auch
nach Neustart alle normalen Opens, Syncs und Imports sperren; `blocked` und
Timeout sind kein Terminalereignis. Erst ein zuverlässig bekanntes natives
`success` erlaubt Wiederanlage, Restore und eine bestätigte Schreibprobe;
Fehler oder Quota bleiben gesperrt. Kein Auto-Import oder Retry. Die
Wiederherstellung muss auch Bootstrap berücksichtigen; Resume in
`streamx_resume_v1` bleibt unberührt.

Die Bedingungen sind derzeit **nicht nachgewiesen**: Read/Write/Read in
Local Storage ist kein atomarer Compare-and-Swap und kein belegter
instanzübergreifender Lock. Bestehende IDB-Leases verschwinden mit der DB;
`versionchange` kann laufende Operationen abbrechen. Auch ein erfolgreiches
Journal-Readback beweist keine Haltbarkeit bei Stromausfall. Nach Prozessende
ist insbesondere unklar, wie der ausstehende native Löschauftrag und sein
Terminalergebnis zuverlässig zugeordnet werden. Verlust des Journals darf
nicht als normaler Start fehlinterpretiert werden. Quota kann bereits
Journal, Wiederanlage oder Restore verhindern. Ein Lock-/Journalentwurf
allein behebt diese Probleme nicht.

**Host-Modell:** `node --test tests/recovery-design-model.test.js`:
6/6 bestanden. Es prüft symbolisch fehlenden/veralteten Mirror,
Journal-Fehler, fremden Lease/aktiven Sync, `blocked`, modelliertes spätes
Success, Restore-/Schreibprobenfehler, eine Read/Write-Lock-Race und
Journalverlust. Es verwendet keine echte Storage-API oder echte Adresse.
Exklusiver Lock, dauerhafter Journalzustand, die ursprüngliche Quelle als
Vergleichsorakel und die Übermittlung eines nach Neustart bestätigten
Terminalergebnisses sind **Annahmen**, keine Implementierung oder Nachweise.
Insbesondere beweist der Test weder Crash-Recovery noch ein tatsächliches
spätes Ereignis nach Prozessende, native Quota/Reclamation oder Tizen-4.0-
Verhalten. Resume und reale 76.080 Datensätze werden hier nicht simuliert.

**Alternative und Entscheidung.** Langlebige Einstellungen und Quelle
könnten konzeptionell vom löschbaren Katalog getrennt werden: eine separate
Settings-Datenbank wäre kein zweiter Katalog. Sie wäre aber eine
Speichermigration mit Quota-, Crash- und Konkurrenzrisiken; vorhandene und
neue Quelle lassen sich nicht ohne Weiteres atomar zwischen Datenbanken
verschieben. Zusätzliche Klartextkopien bleiben ausgeschlossen, und die
Migration löst weder blockierte Fremdverbindungen noch beweist sie physische
Freigabe. Eine spätere gesonderte Design- und Migrationsfreigabe wäre nötig.

## Experimenteller StreamX-Diagnosebuild

Owner-Befund auf dem physischen TV mit `25a739a`: In-place-Installation
gemeldet, Vorprüfung erfolgreich mit 0 Datensätzen und 0 Metadaten.
Die Checkbox hatte gelben Fokus, ein kurzer OK-Druck setzte laut Owner keinen
Haken; eine Löschung wurde nicht ausgelöst. Die nachfolgende JA/NEIN-Taste
war zu diesem Zeitpunkt auf dem TV noch nicht geprüft; den späteren
V2-Befund siehe oben.

Owner-Freigabe für einen kontrollierten Gerätetest ist erteilt. Der
experimentelle Einstieg liegt ausschließlich unter
`tests/tizen4-delete-diagnostic/`; der normale `index.html`, `app.js`, die
Produktions-Resetlogik und `scripts/validate-offline.js` bleiben unverändert.
`scripts/build-streamx-delete-diagnostic.js` erzeugt eine getrennte, unsigned
Staging-Kopie mit exakt der bestehenden StreamX-ID, Package-ID,
Tizen-Profil/Version und dem gleichen Katalog-DB-Namen. Das Bundle lädt nur
`idb-store.js` und den Diagnosecode, nicht die normale App, AVPlay,
Resume-Store oder Synchronisierung. Das Staging kopiert weder
`playlist-config.js` noch private Playlist-Daten. Der unveränderte
Produktions-Release-Allowlist-Check läuft vor dem Staging.

Lokaler Host-Befehl, aus dem Repository-Root und mit noch nicht existierendem
Zielverzeichnis:

```sh
node scripts/build-streamx-delete-diagnostic.js --stage /tmp/streamx-delete-diagnostic
```

Das ist **kein WGT-Build oder Signiervorgang**. Zum Zeitpunkt dieser
Staging-Anleitung war noch kein Artefakt erstellt, installiert oder am TV
getestet; zum späteren V2-Ablauf siehe oben. Gleiche App-/Package-ID allein
beweisen weder ein mögliches In-place-Update noch dieselbe Storage-Origin. Der Owner muss vor
einem späteren Test zusätzlich dieselbe vertrauenswürdige Autoridentität,
Signaturen und Referenz-Digests sowie den Erhalt der Origin prüfen. Bei Update-,
Identitäts- oder Signaturfehler: **STOP, niemals deinstallieren oder App-Daten
löschen**. Die normale App darf ausschließlich nach beobachtetem `complete`
und separater Bestätigung zurückinstalliert werden, niemals nach `pending`,
`deleted`, `probing`, Fehler, Neustart mit ungewissem Ergebnis oder verlorenem
Marker. Das ist eine organisatorische Sperre: Die normale App erzwingt sie
nicht. Ein fehlender Marker kann auch nach Verlust wie ein Erststart aussehen;
Local-Storage-Dauerhaftigkeit und Crash-Sicherheit sind nicht nachgewiesen.

Für einen später separat freigegebenen **Windows**-Build, nach grüner CI auf
dem exakt freigegebenen Diagnose-SHA, im sauberen Repository:

```powershell
$ErrorActionPreference = 'Stop'
$ExpectedHead = 'OWNER_APPROVED_EXACT_DIAGNOSTIC_COMMIT_SHA'
if ((git rev-parse HEAD).Trim() -ne $ExpectedHead -or (git status --porcelain)) { throw 'Wrong SHA or dirty tree' }
$Base = Join-Path ([IO.Path]::GetTempPath()) ('StreamX-Diagnostic-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $Base | Out-Null
$Project = Join-Path $Base 'project'
node scripts/build-streamx-delete-diagnostic.js --stage "$Project"
if ($LASTEXITCODE -ne 0) { throw 'Staging failed' }
$Files = @('config.xml','icon.png','index.html','js/idb-store.js',
  'tests/tizen4-delete-diagnostic/controller.js','tests/tizen4-delete-diagnostic/diagnostic.js')
$Actual = @(Get-ChildItem -LiteralPath $Project -File -Recurse | ForEach-Object {
  $_.FullName.Substring($Project.Length + 1).Replace('\','/')
} | Sort-Object)
if (Compare-Object ($Files | Sort-Object) $Actual) { throw 'Unexpected staged file set' }
"Source commit: $ExpectedHead"
foreach ($File in $Files) { Get-FileHash -LiteralPath (Join-Path $Project $File) -Algorithm SHA256 }
$Tizen = (Get-Command tizen.bat -ErrorAction Stop).Source
& $Tizen build-web -- "$Project"
if ($LASTEXITCODE -ne 0) { throw 'Build failed' }
$Build = Join-Path $Project '.buildResult'
& $Tizen package -t wgt -s 'StreamX-Samsung' -- "$Build"
if ($LASTEXITCODE -ne 0) { throw 'Signing failed' }
$Packages = @(Get-ChildItem -LiteralPath $Build -Filter '*.wgt' -File)
if ($Packages.Count -ne 1) { throw 'Expected exactly one WGT' }
$Wgt = $Packages[0].FullName
Get-FileHash -LiteralPath $Wgt -Algorithm SHA256
$Unpacked = Join-Path $Base 'unpacked'
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::ExtractToDirectory($Wgt, $Unpacked)
$Signed = @($Files + 'author-signature.xml' + 'signature1.xml' | Sort-Object)
$Actual = @(Get-ChildItem -LiteralPath $Unpacked -File -Recurse | ForEach-Object {
  $_.FullName.Substring($Unpacked.Length + 1).Replace('\','/')
} | Sort-Object)
if (Compare-Object $Signed $Actual) { throw 'Unexpected signed file set' }
foreach ($File in $Files) {
  if ((Get-FileHash -LiteralPath (Join-Path $Project $File) -Algorithm SHA256).Hash -ne
      (Get-FileHash -LiteralPath (Join-Path $Unpacked $File) -Algorithm SHA256).Hash) { throw "Content mismatch: $File" }
}
```

Diese Dateilisten-/Hashprüfung ist keine Signaturprüfung; beide Signaturen,
Zertifikatsidentität und Referenz-Digests müssen unabhängig mit dem vorhandenen
vertrauenswürdigen Verfahren geprüft werden. Der Stager prüft Quellpfade als
reguläre Nicht-Symlink-Dateien. Windows-Ausführung und Signierung wurden hier
nicht getestet; keine Credentials oder WGTs hochladen.

Flow und Fail-closed Regeln:

1. Start führt keine IDB-Operation aus. `pending`, `probing` oder
   `clearing-source` sowie jeder unbekannte Journalwert sperren den Flow auf
   jedem Neustart; ein verlorenes oder nicht lesbares Journal wird nicht als
   Erfolgsbeweis behandelt. Kein automatischer Open, Retry oder Import.
2. „Read-only Vorprüfung“ ist ein bewusster Bedienvorgang. Sie öffnet nur
   Version 1; `onupgradeneeded` wird sofort abgebrochen, damit eine fehlende
   DB nicht initialisiert wird. Erst nach terminalem Abschluss einer
   readonly Transaktion und Schließen der Verbindung kann die UI „bereit“
   anzeigen. Geprüft werden beide leeren Katalogstores, fehlender aktiver
   Zustand/Lease/Quarantäne, `bootstrap.attempted === true` und dieselben
   Schlüsselpfade und Indexdefinitionen wie der bestehende Adapter. Ein
   bestehender fremder Lease oder ein abweichender Zustand verweigert den Test.
3. Die JA/NEIN-Schaltfläche und ein separater Löschbutton erfordern zwei
   getrennte OK-Betätigungen mit Loslassen dazwischen. Die experimentelle UI
   verarbeitet bewusst ausschließlich Fernbedienungs-/Tastatur-OK; native
   Klicks werden ignoriert, um Doppelaktivierung zu verhindern. Vor dem
   API-Aufruf wird ein nicht geheimes `pending`-Journal geschrieben und
   zurückgelesen. `blocked` und 60-s-UI-Timeout bleiben **pending**; es gibt
   keine Wiederholung und keinen DB-Open. Nur natives `onsuccess` darf
   fortfahren. Ein terminales `onerror` sperrt. Bei Erfolg werden erst
   `clearing-source` markiert und dann ausschließlich der alte
   `streamx_playlist_url`-Mirror entfernt; Resume (`streamx_resume_v1`) wird
   nicht gelesen, geschrieben oder gelöscht.
4. Erst danach wird `deleted` markiert. Eine weitere explizite Bedienung
   öffnet dasselbe DB-Schema über den vorhandenen Adapter und verlangt
   `fresh === true`, dann führt sie in `appState` eine synthetische
   Put/Get/Delete-Probe in einer readwrite Transaktion aus. `probing` bleibt
   bei Unterbrechung gesperrt. Nur erfolgreiches natives Transaktionsende
   schreibt `complete`. Die Playlist muss danach in der separat installierten
   normalen App manuell neu eingegeben werden; kein Import startet automatisch.

`tests/tizen4-delete-diagnostic.test.js` deckt die Controllerzustände,
Bestands-/Lease-Verweigerung, Marker-Schreibfehler, `blocked`, Timeout,
spätes natives Success, terminalen Fehler, unterbrochene Probe,
Resume-Isolation und exakte Bundle-Dateiliste ab. Ein zusätzlicher Test
verbindet Browseradapter und Fernbedienungs-Handler mit dem bestehenden
IDB-Hostmodell; das ist keine native Browser-Engine. Der CI-Workflow führt den
Test mit `node --expose-internals --test
tests/tizen4-delete-diagnostic.test.js` aus. Diese Hosttests verwenden
modellierte Adapter: Sie beweisen nicht, dass Tizen 4.0 Local Storage nach
Stromausfall erhält, wie Samsung `deleteDatabase` nach Prozessabbruch
behandelt, ob Fremdverbindungen existieren oder ob physische Quota frei wird.
Die kontrollierte Einzelinstanz ist Testannahme, keine Produktionsgarantie.
Wenn der Prozess beim Löschauftrag endet, muss der Betreiber den Test
abbrechen; die UI wird bei gespeichertem Pending-Marker nicht öffnen. Ein
verlorener Marker bleibt eine auf dem Gerät nicht ausschließbare Restunsicherheit;
darum darf der Hosttest nicht als Crash-Sicherheitsbeleg gelten. Bei
`blocked`, fehlendem terminalen Event oder unklarem Resultat keine normale App
installieren und keine neue DB öffnen.

Ein manuell gesteuerter Host-Chromium-Test (158.0.8127.0, ausschließlich
synthetische Daten auf localhost) prüfte den tatsächlichen Browseradapter:
nichtleere Stores und ein inkompatibles Schema wurden verweigert; nach leerer
Vorprüfung hielten eine native Fremdverbindung und `blocked` die Neuanlage
gesperrt. Nach deren Schließen folgte ein natives spätes `success`, danach
explizite frische Schemaanlage und Schreib-/Leseprobe bis `complete`.
Synthetisches Resume blieb erhalten, der alte Mirror wurde entfernt. Pfeile,
Enter, damalige Checkbox, Fokus und deaktivierte Schaltflächen wurden dabei im Browser
geprüft. Dieser manuelle Browserlauf ist kein CI-Test und beweist weder
Tizen-Fernbedienung noch Verhalten nach Prozessabbruch oder Stromverlust.

Im Rahmen der damaligen Implementierung wurden keine TV-Aktion, kein Merge
und kein Release ausgeführt; den später gemeldeten Gerätetest siehe oben.

## Nachtrag: TV-Befund und offene Analyse

Der Nutzer meldet für ein WGT aus `f6bf06467f8a2e839ad39f42c929f3ceec00ec50`
mit SHA-256 `696E77C168F51ED83E237F90C7180D1580E330B0FC025D47E8C5230C8C194D8E`:
Test A 9/9, Start 6 s; Reset von 76.080 Einträgen, einer Generation und
243 Gruppen in 86 s mit Erfolgsmeldung und anschließend `active none`,
`total0`, `count0`, `gen0`, `groups0`, `idle OK`, `cleanup false`.
Der folgende manuelle Import scheiterte sofort mit
`REPO_QUOTA / QuotaExceededError / acquire`; die Quelle blieb erhalten.
F12 ist damit logisch bestanden, der Reset-Import-End-to-End-Test aber
**blockiert**. Dies ist eine Nutzermeldung, keine unabhängige Verifikation.

Die unmittelbar nach dem fehlgeschlagenen Sync gemeldete Diagnose lautet:

- `active none`, `total/count/gen/groups 0`, `logical 0 bytes`, jedoch
  unvollständig wegen Zeitlimits.
- Letzter Sync: `REPO_QUOTA / REPO_QUOTA / QuotaExceededError / acquire /
  9 ms`, Bereinigungsfehler `–`, entfernt `0`.
- Letzter Speicherstatus: `failed / REPO_QUOTA`, Schreibblock `250`,
  Fehlerphase `maintenance`, Fehler `acquire / 9 ms`,
  Bereinigungsfehler `–`, Lease-Freigabe `ok`, entfernte Generationen und
  Datensätze `0`, Bereinigung offen `false`.
- Native Quota, physische Belegung, Flash und RAM: unbekannt.

Der letzte Sync und der zuletzt angezeigte Speicherstatus sind getrennte
Berichte: Nach einem Sync-Fehler kann die App die Speicherpflege starten, die
einen eigenen Lease-Acquire versucht. `250` bezeichnet die nächste
Schreibblockgröße und belegt keinen begonnenen Import. `Lease-Freigabe ok`
meldet eine fehlerfreie separate Freigabetransaktion; sie kann auch ohne
vorhandenen passenden Lease erfolgreich sein und beweist keinen erfolgreichen
Acquire. Die zwei angezeigten Zeiten belegen nicht denselben Vorgang.

Separater F14-Befund: Die logische Größenmessung blieb auch bei leerem
Katalog wegen Zeitlimits unvollständig. Die Reset-Leereprüfung und diese
gebatchte Schätzung sind verschiedene Vorgänge. Auch eine vollständige
Schätzung belegt weder native Quota noch tatsächliche Speicherbelegung oder
physische Flash-Freigabe. Die Ursache des Zeitlimits ist nicht nachgewiesen.
Auch leer liest die Schätzung nacheinander Metadaten, Einträge und eine
abschließende Prüfung; das Repository hat standardmäßig 20 s Gesamtzeit,
die UI zusätzlich ein eigenes Limit von 25 s.

Die `acquire`-Transaktion liest in `appState` den Lease und versucht einen
Lease-`put`; Download und Kataloganlage folgen erst nach ihrem Erfolg. Eine
Quota-Zuordnung in dieser Phase allein beweist weder den exakten nativen
Fehlerort noch, warum Speicher fehlt. Ein nach Reset weiter bestehender
nativer Quota-Druck ist eine mögliche, unbestätigte Erklärung. Synthetische
Fehlerinjektion bildet die native Quota und Reclamation nicht nach.

Die Diagnose zeigt nun Open-/Lease-Read-/Lease-Put-Zustand und Zeiten,
benannten Request-Fehler, separat beobachtetes `transaction.onerror` sowie
das native Complete-/Abort-/Timeout-Ereignis. Es werden nur feste
Operationsnamen, freigegebene Fehlercodes/native Namen/Store-Namen und
Zeitwerte ausgegeben, keine URL, Lease-Token, Datensätze oder Rohfehlermeldung.
Die F14-Antwort zeigt kumulierte Zeiten und Laufzahlen für Metadaten-, Eintrags-
und Abschlussprüfungs-Transaktionen sowie die gerade aktive Phase bei Timeout.
Das sind Diagnosezeiten, keine nativen Quota- oder Speichermesswerte.

Close/Reopen wurde geprüft, aber nicht als Recovery implementiert. Es wäre nur
nach gesichertem Reset-Terminal und abgeschlossener Reconciliation eine
manuelle Diagnosefolge; es darf keinen unsicheren Abschluss, Fence oder
fremden Lease umgehen.
Ein automatischer Reopen-Patch ist nicht gerechtfertigt: `close()` beendet
die Repository-Nutzung und schließt dessen Verbindung, wartet aber nicht
selbst auf alle nativen Transaktionsereignisse. Eine neue Repository-Instanz
kann den lokalen Fence der alten Instanz nicht übernehmen und kontrolliert
nicht alle weiteren IDB-Verbindungen. Daher wird Reopen nur nach bestätigtem
Reset-Terminal und abgeschlossener Reconciliation als manuelle Diagnosefolge
betrachtet, nicht als Quota-Recovery oder Retry.

### Machbarkeit `deleteDatabase()` gegenüber App-Neustart

Samsung dokumentiert für TV-Web-Apps `webkitIndexedDB.deleteDatabase()` und
nennt Tizen 3.0+ für TV als unterstützten Bereich ([Tizen Indexed Database
Guide](https://github.com/Samsung/tizen-docs/blob/master/docs/application/web/guides/w3c/storage/indexdb.md)).
Das belegt, dass die API für die Plattformfamilie dokumentiert ist, nicht aber
das konkrete Verhalten der unpräfixierten `window.indexedDB`-Variante, der
`blocked`-/Verspätungsereignisse oder eines Prozessabbruchs auf dem 2018-TV.
Die bestehende App nutzt `indexedDB.open()`; zum Zeitpunkt dieser Analyse war
`deleteDatabase()` auf dem Zielgerät noch nicht getestet. Den späteren
einmaligen Diagnoseablauf siehe oben. Die allgemeinen IndexedDB-Semantiken
beschreiben asynchrone Löschung: offene Verbindungen erhalten `versionchange`; bleibt eine
Verbindung offen, kann `blocked` auftreten und die Anfrage bleibt anhängig.
`blocked` ist weder Abbruch noch terminaler Fehler; spätere Opens derselben
Datenbank warten hinter der Löschung
([MDN `IDBFactory.deleteDatabase()`](https://developer.mozilla.org/en-US/docs/Web/API/IDBFactory/deleteDatabase)).

Eine Löschung von `streamx-catalog-v1` entfernt **alle drei Stores**:
`catalogMeta`, `catalogEntries` und `appState`. Damit gingen neben dem Katalog
auch `activePlaylistUrl`/`resetSource`, Einstellungen und der
`bootstrap`-Marker verloren. Der bestehende Reset löscht dagegen gezielt nur
die Katalogdaten und bewahrt diese Werte. Resume-Historie liegt separat in
Local Storage und wäre von der IDB-Löschung nicht direkt betroffen. Ein
gleichnamiges Öffnen mit Schema-Version 1 stellt lediglich die Stores erneut
her; es stellt keine vorherigen `appState`-Werte wieder her. Ein Abbild in
zusätzlichem dauerhaften Speicher wäre keine sichere Sofortlösung: die Quelle
kann Zugangsdaten in der URL enthalten, ein zusätzlicher Klartext-Klon ist
nicht akzeptabel und ein Backup kann unter Quota-Druck ebenfalls scheitern.
Ein RAM-Abbild überlebt einen Absturz zwischen Löschung und Wiederanlage nicht.

Auch technisch löst `deleteDatabase()` die offene Fence-/Connection-Frage
nicht automatisch. Der Adapter schließt seine eigene Verbindung bei
`versionchange`, aber die App hat keinen globalen Nachweis, dass jede weitere
Verbindung geschlossen ist. Ein Timeout nach `blocked` beendet die native
Anfrage nicht; ein späteres `success` könnte nach der Rückkehr aus dem
Diagnosepfad eintreffen. Prozessabbruch lässt das Ergebnis ebenfalls
ungewiss. Während dieser Unsicherheit darf weder ein zweiter Löschversuch noch
ein konkurrierendes `open()`/Sync gestartet werden. Ein Datenbank-Neuaufbau
setzt zudem keinen repository-lokalen Fence zurück oder beweist ein
erfolgreiches natives Quota-Reclaim.

Ein kontrollierter vollständiger App-Neustart ist daher die weniger
destruktive erste Hypothese: nach bestätigtem Transaktionsabschluss und
Reconciliation beendet er die app-eigenen Verbindungen, lässt die
persistierten Stores unangetastet und ermöglicht eine frische
Startup-Validierung. Er kann hängende Prozessressourcen freigeben, beweist
aber weder native Speicherfreigabe noch Quota-Recovery; nach Neustart keine
automatische Wiederholung auslösen. Er ist ebenfalls kein sicherer Ersatz für
das Abwarten eines ungeklärten Transaktionsabschlusses.

**Bewertung:** Die API ist laut Samsung-Dokumentation grundsätzlich plausibel,
aber `deleteDatabase()` ist derzeit keine sichere Produktions-Recovery für
diesen Fehler. Sie ist destruktiver als Neustart und kann die geforderte
Erhaltung von Quelle/Einstellungen bei einem Crash nicht gewährleisten.
Weder Neustart noch DB-Löschung darf als belegte physische Reclamation
dargestellt werden. Es gibt keine Freigabe zur Löschung der App-Datenbank,
Änderung der Fence-Regeln oder automatischen Wiederholung.

**Kleinster möglicher Diagnoseplan, nur nach separater Owner-Freigabe:**

1. Zunächst auf dem TV einen synthetischen, anders benannten Test-DB prüfen:
   Feature-Detection der verfügbaren IDB-Factory und eine minimale Probe mit
   derselben Schema-Version/Store-Struktur, aber ausschließlich synthetischen
   Werten. Die Test-DB damit öffnen, einen kleinen Datensatz
   schreiben/lesen/löschen, die Verbindung schließen und die DB löschen; nach
   bestätigtem Löschabschluss dieselbe synthetische DB mit gleicher
   Version/Store-Struktur wieder öffnen und die kleine Schreib-/Leseprobe
   wiederholen. Bei zwei kontrollierten Verbindungen
   getrennt `versionchange`, `blocked`, späteres `success`, `error` und
   Terminalabschluss erfassen; kein Timeout als Abbruch werten. Kein echter
   Provider, keine URL und keine Zugangsdaten. Das testet nur grundlegende
   API-, Schema- und Schreibereignisse, nicht Quota-Verhalten der App-DB,
   dauerhafte Quota-Freigabe oder Flash-Reclamation.
2. Für den eigentlichen Quota-Fall zuerst nur einen vollständigen App-Neustart
   als eigene, genehmigte TV-Probe erwägen: Reset muss terminal bestätigt und
   reconciled sein; anschließend Start-/Quotafehler messen, ohne Sync
   automatisch erneut auszuführen. Quelle, Einstellungen und Resume prüfen.
3. Eine Probe gegen `streamx-catalog-v1` nur nach separater Entscheidung zu
   Datenverlustschutz und Testumfang. Ohne dauerhaftes, geprüftes und
   credential-sicheres Erhaltungsverfahren kann sie die Anforderungen an
   Quelle/Einstellungen nicht crash-sicher erfüllen; daher hier **nicht
   empfohlen und nicht freigegeben**.

**Harte Abbruchbedingungen:** Kein Löschen der App-Datenbank bei aktiver oder
ungeklärter Transaktion, Sync/Cleanup, unbestätigtem Reset, offenem Fence oder
unklarer Verbindungslage. Bei `blocked`, `error`, fehlendem terminalen Event,
Timeout oder Prozessabbruch ist das Ergebnis **ungewiss**: keine Wiederholung,
kein paralleles Öffnen, kein Sync und keine Behauptung über Datenlöschung oder
Reclamation; Zustand und Diagnose sichern und Owner-Entscheidung einholen.
Vor jeglicher späteren Wiederanlage müssten die Datenbanklöschung terminal
bestätigt sowie IDB-Version und Stores geprüft sein. Kein TV-Versuch, Merge
oder Release aus diesem Analyseauftrag.

### Nachtrag: TV-Variante A und gesperrter Plan für Variante B

Der Nutzer meldet für Variante A einen vollständigen App-Neustart und danach
genau einen manuell ausgelösten Synchronisierungsversuch. Der Katalog blieb
leer (`total/count/gen/groups 0`, `idle OK`), die Playlist-Adresse war
vorhanden, und der Sync scheiterte erneut mit
`REPO_QUOTA / QuotaExceededError / acquire`. Die logische Größenmessung zeigte
`0 bytes`, blieb aber wegen Timeout unvollständig; native Quota und physische
Belegung bleiben unbekannt. Das ist ein weiterer gemeldeter Befund, keine
unabhängige Messung. Der Prozessabschluss wurde nicht separat verifiziert;
daher belegt der Versuch nicht, dass alle Prozessressourcen oder IDB-
Verbindungen tatsächlich beendet waren. In diesem Versuch hat der gemeldete
Neustart den beobachteten Fehler nicht behoben.

**Variante B bleibt nur ein Implementierungsplan, keine Freigabe zur
Ausführung.** Vor produktiver `deleteDatabase()`-Nutzung wären mindestens
folgende kleine, getrennt reviewbare Schritte nötig:

1. Zuerst eine Owner-Entscheidung zu Datenverlust und einem dauerhaft
   verfügbaren Schutz von `appState`. Vor der Löschung müsste ein vollständiger,
   validierter und crash-sicherer Snapshot aller zu erhaltenden Werte
   (`resetSource`/aktive Playlist-Adresse, `preferences`, `navigation`,
   `bootstrap`) außerhalb der zu löschenden Datenbank vorhanden sein. Er darf
   keine zusätzliche Klartextkopie einer credential-tragenden URL erzeugen,
   muss nach Neustart verfügbar und lesbar sein und darf bei Quota-Fehlern
   nicht als vollständig gelten. Der vorhandene LocalStorage-URL-Spiegel ist
   kein nachgewiesener Ersatz: er enthält nicht alle `appState`-Werte und kann
   gegenüber dem kanonischen `appState` veraltet sein. Es gibt im aktuellen
   Code keinen nachgewiesenen, dafür geeigneten sicheren Backup-Speicher.
   **Bis Speicher-/Schutzkonzept und Verlustgrenzen ausdrücklich genehmigt
   sind, ist Variante B blockiert; RAM-Kopie oder der bestehende Spiegel
   reichen nicht.**
2. Vor dem Löschrequest müsste eine einzige Recovery-Operation exklusiv
   gesperrt werden: keine Synchronisierung, Reset, Bereinigung, Hintergrund-
   Maintenance oder sonstige DB-Öffnung; vorherige Schreibvorgänge müssen ein
   natives `complete`/`abort` erreicht und ihre Reconciliation beendet haben.
   Bei Unsicherheit/Fence darf nicht fortgesetzt werden. Alle app-eigenen
   Repository-/IDB-Verbindungen müssen geschlossen und ausstehende Requests
   terminal sein. `blocked` bleibt nicht-terminal; währenddessen weder
   parallel öffnen/löschen noch erneut versuchen. Für Absturzsicherheit muss
   außerdem vorab ein dauerhaftes, geheimnisfreies Recovery-Journal außerhalb
   der IDB geschrieben und rückgelesen sein. Schlägt das Journal fehl, wird
   nicht gelöscht.
3. Erst nach obigen Gates könnte ein separat freigegebener Prototyp
   `deleteDatabase()` anfordern und ausschließlich dessen `success` als
   bestätigte Löschung werten. `blocked`, `error`, Timeout, Prozessende oder
   fehlendes Terminalereignis lassen die Operation im Zustand **ungewiss**;
   späte Events müssen weiterhin dem selben Recovery-Journal zugeordnet
   bleiben. Nach bestätigter Löschung würde derselbe DB-Name mit
   Schema-Version 1 neu geöffnet, die bestehenden Stores/Indizes geprüft und
   `appState` aus dem validierten Snapshot wiederhergestellt. `bootstrap`
   müsste vor Freigabe des normalen App-Starts als bereits versucht markiert
   sein, damit kein automatischer Import ausgelöst wird. Kein Schreib-/Sync-
   Versuch, bevor Wiederherstellung und Verifikation terminal erfolgreich sind.
4. Die unabhängige Resume-Historie (`streamx_resume_v1` in LocalStorage) wird
   bei jeder Stufe unangetastet gelassen; vorher/nachher dürfen nur begrenzte
   Statistik-/Integritätsmerkmale verglichen werden, niemals Resume-Identitäten
   oder Inhalte in Diagnoseausgaben kopieren. DB-Löschung und Recreate ändern
   dieses separate Storage nicht absichtlich, garantieren aber keine
   Geräte-/Prozessausfallsicherheit für LocalStorage.
5. Vor TV-Einsatz wären Modelltests für Abbruch/Crash zwischen Journal,
   Snapshot, Delete-Request, terminalem Erfolg, Schema-Recreate,
   `appState`-Restore und Journal-Cleanup nötig. Dazu gehören Quota bei
   Snapshot, Journal, Schemaaufbau und Restore, `blocked` plus spätes
   `success`, terminales `abort`, restart mit jedem Journalzustand,
   unveränderte Resume-Historie und ein Nachweis, dass kein Sync startet,
   solange Recovery unvollständig ist. Hostmodelle wären keine native Tizen-
   Quota-/Crash-Evidenz.

**Harte Stopps für Variante B:** Fehlendes oder nicht verifizierbares
Backup/Journal, irgendein Credential-Klartext-Duplikat, Quota-Fehler in einer
Vorbereitungs-/Wiederherstellungsstufe, aktiver oder ungewisser Fence,
unerwartete Verbindung, `blocked`, fehlender terminaler Event oder Crash
stoppen den Ablauf ohne Retry, konkurrierendes `open()`, Sync oder behauptete
Reclamation. Insbesondere wäre ein Crash nach bestätigter DB-Löschung, aber
vor gesicherter Wiederherstellung, ein möglicher Verlust der Quelle/Einstellungen;
ohne zuvor genehmigte, überprüfbare Absicherung darf dieser Zustand nicht
herbeigeführt werden. Auch erfolgreicher Delete-/Recreate- und Schreibtest
beweist keine physische Speicherfreigabe. Der historische Erfolg nach
Deinstallation erfüllt keine dieser Sicherungs-/Fencing-Gates und ist keine
gleichwertige, freigegebene Recovery-Alternative. Der Nutzer hat keine
produktive Löschung freigegeben; keine Implementierung, TV-Aktion, Merge oder
Release wurde durchgeführt.

### Historischer Befund: Deinstallation und Neuinstallation

Der Nutzer berichtet zusätzlich, dass eine Synchronisierung nach
Deinstallation und Neuinstallation der StreamX-App erfolgreich war. Version,
Zeitablauf und begleitende Bedingungen wurden nicht erneut verifiziert; dies
ist ein historischer physischer Befund aus Nutzerangabe, kein reproduzierter
Test und kein Beleg für die Ursache des vorherigen `REPO_QUOTA`.

Eine App-Deinstallation kann je nach Plattform-/Installationsverhalten mehr
persistente app- oder originbezogene Daten entfernen als das Löschen genau
einer IndexedDB-Datenbank. Das macht sie weder gleichwertig mit
`indexedDB.deleteDatabase()` noch zu einem Nachweis, welche Daten tatsächlich
entfernt wurden. Der Erfolgsbericht nach Neuinstallation beweist insbesondere
weder native Quota-Freigabe noch Flash-Reclamation; Version, Zeit, erneute
Initialisierung oder andere nicht protokollierte Bedingungen könnten ebenfalls
abweichen.

Deinstallation ist zudem umfassender destruktiv: neben `streamx-catalog-v1`
könnten app-private Einstellungen, der gespeicherte Playlist-Quellwert und
separates Resume-Storage verloren gehen. Deren Erhalt nach dem gemeldeten
Vorgang ist nicht belegt. Daher ist Deinstallation/Neuinstallation weder
Variante B noch eine freigegebene Recovery oder Testanweisung. Sie darf nicht
als Ersatz für den weiterhin gesperrten, verlustgeschützten DB-Plan verwendet
werden; keine Gleichwertigkeit und keine physische Reclamation behaupten.
Eine erneute Deinstallation oder TV-Aktion ist nicht beauftragt.

## Status und gepinnte Quelle

Zum Zeitpunkt der ursprünglichen Vorbereitung: RC2 ist ein Kandidat, keine
TV-Abnahme oder Release-Freigabe. Damals wurde kein WGT
für RC2 gebaut oder signiert und nichts wurde auf einem Fernseher installiert.
Nicht mergen, taggen, veröffentlichen oder automatisch deinstallieren.

- Gepinnter Build-SHA: `f6bf06467f8a2e839ad39f42c929f3ceec00ec50`.
  Der zuvor geprüfte App-Funktionsstand
  `497f2be3d50a89fb3526c0a2344d42b87fcab6fb` ist unverändert; danach
  wurden nur diese Dokumentation und der Host-Benchmark geändert.
- TV-getesteter 1.4.3 Vergleichsstand: `4cadf0992afca9f9e40ae51f53d832738eddf7fb`.
- RC1 Vergleichsstand: funktionaler SHA
  `7669b54b48a3f7b058d49904eb49eb39778d745d`, Manifest-Commit
  `0014d5ef7e020853f30aea9800c951cb92004e31`. Die Prüfung vergleicht die
  Quellbäume direkt.
- Für den lokalen Windows-Build ausschließlich den funktionalen Build-SHA
  detached auschecken. Dieses Dokument wird separat ergänzt; `docs/` ist nicht
  Teil des Release-Allowlist-Builds.
- Identität bleibt unverändert: Widget-ID
  `http://streamx.local/streamx`, Tizen-App-ID `StrmX2026A.StreamX`,
  Package-ID `StrmX2026A`, Profil `tv-samsung`, `required_version="4.0"`,
  IndexedDB-Version 1 und bestehendes Schema.

## Quellprüfung und Grenzen

Der Vergleich mit 1.4.3 umfasst 37 geänderte Dateien; die Laufzeitänderungen
betreffen hauptsächlich Ein-Katalog-Synchronisierung/Reset, begrenzte
Katalogabfragen, Suche und Serienwiederherstellung. Der Manifest-Diff ist
ausschließlich die Versionsnummer `1.4.3` → `1.4.4`. Der direkte Baumvergleich
mit RC1 umfasst 17 geänderte Dateien (einschließlich Tests und Validierung).
Es wurden keine Hybrid-/Dual-Katalogmodule oder Schemaänderungen gefunden.

Die Quellen und Regressionstests prüfen:

- F12: Reset verweigert Änderungen während Sync/Cleanup, hält Lease/Fence bis
  zur Reconciliation, wartet auf den nativen Transaktionsabschluss, prüft
  beide Katalog-Stores auf Leere und behält Quelle/Einstellungen/Resume.
  Timeout oder ungewisser Abschluss gilt nicht als bestätigter Erfolg.
- F15/F17: Suche-Back, zwei getrennte Links-Tastenschritte aus Gruppenliste
  zur aktiven Kategorie nach Paging und Wiedergabe ohne Retune.
- F18: flache Suchseiten mit höchstens 50 Treffern je Medientyp und
  Weiter/Zurück; normale Listen und Serienhierarchie bleiben unverändert.
- F19: Suchauswahl stellt den normalen Bereich samt Gruppe und
  Serienhierarchie nach Neustart wieder her, ohne Autoplay; Resume bleibt
  unabhängig.
- Settings, AVPlay und Resume-/Seek-Races bleiben durch die Host-Suiten
  abgedeckt.

F16 wird als RC2-Messaufgabe zurückgestellt. Es gibt keinen Beleg, dass der
Serienindex die berichtete Startzeit verursacht. Die Messung muss „erste
bedienbare Ansicht“ und vollständigen Restore getrennt erfassen; JS-/DOM-
Bereitschaft ist kein Paint- oder TV-Launch-Nachweis.

## Prüfung des App-Funktionsstands

Am 2026-12-25 auf `497f2be3d50a89fb3526c0a2344d42b87fcab6fb`:

- Der zuvor gemeldete **657/657** war nur der primäre, explizit aufgelistete
  Node-Testschritt aus `.github/workflows/validate.yml`, nicht die vollständige
  Test-Discovery und nicht die Summe aller separaten Workflow-Schritte. Dieser
  Schritt lässt `tests/avplay.test.js`, `tests/playback-session.test.js`,
  `tests/series-progressive.test.js` und `tests/series-startup.test.js` aus;
  diese vier Dateien enthalten zusammen genau **165 Tests**. CI führt sie
  später in separaten Schritten aus. Daher bedeutet die Differenz **165 Tests
  nicht, dass 165 Tests fehlen**.
- Historischer vollständiger Root-Testlauf auf demselben Funktions-SHA:
  `node --test --test-concurrency=1 tests/*.test.js` — **822/822 bestanden**.
- Vollständige aktuelle Discovery einschließlich des verschachtelten
  AVPlay-Lab-Hosttests, auf demselben unveränderten Funktions-SHA:
  `node --expose-internals --test --test-concurrency=1 tests/*.test.js tests/tizen4-avplay-probe/host.test.js`
  — **867/867 bestanden**, null übersprungen. Das `--expose-internals`-Flag
  ist nötig für die drei Lab-Tests, die Node-internes Acorn laden. Ein
  anfänglicher Discovery-Lauf ohne dieses Flag endete **864/867**; nur diese
  drei Tests scheiterten mit `MODULE_NOT_FOUND` für
  `internal/deps/acorn/acorn/dist/acorn`. Der korrigierte Lauf mit Flag
  bestand vollständig.
- Exakte übrige lokale Prüfbefehle:

  ```sh
  node --expose-internals scripts/check-es5.js
  python scripts/validate-project.py
  node scripts/validate-offline.js
  node scripts/prepare-release.js --check
  node scripts/catalog-overlap-model-smoke.js
  node scripts/native-catalog-check.js --overlap-smoke
  node scripts/native-catalog-check.js
  node scripts/verify-streamx-transfer.js
  node --expose-internals --test tests/tizen4-avplay-probe/host.test.js
  node --expose-internals tests/tizen4-avplay-probe/scripts/validate.js
  python -c "import xml.etree.ElementTree as ET; ET.parse('tests/tizen4-avplay-probe/config.xml')"
  node scripts/check-layout.js /usr/bin/google-chrome
  node scripts/check-detail-geometry.js /usr/bin/google-chrome
  node scripts/check-player-settings.js /usr/bin/google-chrome
  node scripts/check-player-settings.js /usr/bin/google-chrome --smoke-2k
  ```

- ES5-Grammatik, Projekt-/Manifestprüfung, Offline-/Privacy-Validierung und
  Release-Allowlist: bestanden.
- Native IndexedDB-Prüfung in Chromium mit synthetischen Daten: 2k-UI-Smoke,
  50k-Importe, Leereprüfung, bestätigte modellierte Resets und Reopen bestanden.
- AVPlay-Lifecycle-Hostmodell: **45/45 bestanden**; sandboxed Chromium
  Layout, Detailansicht, Settings/Player und 2k-IDB-Smoke bestanden.
- Transferprüfung und isolierte Tizen-4.0-AVPlay-Lab-Hostprüfung: bestanden.
- Unabhängige Quellprüfung: keine wesentlichen Probleme gemeldet.
- Der CodeQL-Checker lief am `2026-12-25 18:44:59Z`–`18:45:48Z` auf dem
  damaligen `HEAD` `497f2be3d50a89fb3526c0a2344d42b87fcab6fb` und meldete
  **0 Befunde** (`codeql_checker`, Laufzeit-Toolausführung; kein GitHub-
  Actions-Run und kein verlinkbarer Actions-Workflow). Der genaue Prüfreferenz-
  SHA ist der oben genannte App-Funktionsstand. Nach diesem Ergebnis wurden
  am App-Funktionscode keine Änderungen vorgenommen.

## CI-Korrektur und Build-Gate

Die freigegebenen Runs
[51834174377](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/51834174377)
und [51834181714](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/51834181714)
auf Dokumentations-SHA `7d5c93ac4f53052a7c3bc13630fc878abc49135e`
scheiterten im Schritt `Compare paired synthetic series-index benchmark`:
`1.3.3_EPISODES_MISSING_50`. Der Benchmark erwartete 100 Episoden auf einer
Suchseite, obwohl F18 diese auf 50 begrenzt. Native-Catalog und
Catalog-Phase-Benchmark waren erfolgreich; spätere Static-Schritte wurden
übersprungen.

Der Build-SHA `f6bf06467f8a2e839ad39f42c929f3ceec00ec50` ändert nur den
Host-Benchmark: Er prüft die jeweilige erste Seitengröße und alle 100 Episoden
über sämtliche Seiten in richtiger Reihenfolge. Der exakt fehlgeschlagene
Benchmark bestand lokal für alle sechs Größen; die zuvor übersprungenen
Static-Schritte und vier gezielte Paging-Tests bestanden ebenfalls. CodeQL
meldete für den Benchmark-Fix **0 Befunde**. Der App-Code, Manifest und
Workflow bleiben unverändert.

Auf dem gepinnten Build-SHA meldeten Push-Run
[51835955987](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/51835955987)
und PR-Run
[51835960939](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/51835960939)
zunächst `action_required`, jeweils **0 Jobs**. Sie sind kein CI-Erfolg.
Erst nach erfolgreicher vollständiger CI auf genau diesem Build-SHA darf der
Build erwogen werden. Falls erforderlich, muss ein Maintainer den jeweiligen
Run gemäß Repository-Policy freigeben; keine Permissions, Filter oder
Schutzregeln lockern und keine Checks umgehen. Die nachfolgende Korrektur
dieses Dokuments ist nicht Teil des gepinnten Builds.

Host-Chromium/IndexedDB und native Modelle sind keine Samsung-TV-, Tizen-
IndexedDB- oder AVPlay-Abnahme. Kein WGT-Build und keine Signaturprüfung
wurden hier durchgeführt.

## Windows PowerShell: reproduzierbarer Build und Signatur

Nur der Owner führt diese Schritte lokal mit Windows PowerShell 5.1 oder
neuer, installiertem Samsung Tizen Studio und dem bestehenden
Zertifikatsprofil **`StreamX-Samsung`** aus. Erst beginnen, wenn die
GitHub-Validation für den gepinnten SHA erfolgreich und freigegeben ist.
Keine Zertifikate, Profildateien, Passwörter, lokale `playlist-config.js`,
Providerdaten oder WGTs hochladen. Bei Fehlern stoppen.

```powershell
$ErrorActionPreference = 'Stop'
$ExpectedHead = 'f6bf06467f8a2e839ad39f42c929f3ceec00ec50'
if (git status --porcelain) { throw 'Working tree must be clean.' }
git fetch origin
if ($LASTEXITCODE -ne 0) { throw 'Fetch failed.' }
git switch --detach $ExpectedHead
if ($LASTEXITCODE -ne 0) { throw 'Pinned source checkout failed.' }
if ((git rev-parse HEAD).Trim() -ne $ExpectedHead) { throw 'Unexpected source SHA.' }

$Repo = (Get-Location).Path
$Tizen = (Get-Command tizen.bat -ErrorAction Stop).Source
# If tizen.bat is not on PATH, set this to the installed SDK's absolute path:
# $Tizen = 'C:\tizen-studio\tools\ide\bin\tizen.bat'
$Profile = 'StreamX-Samsung'
node scripts/prepare-release.js --check
if ($LASTEXITCODE -ne 0) { throw 'Release allow-list check failed.' }

# Unique retained staging area outside the repository; never overwrite/delete.
$Base = Join-Path ([IO.Path]::GetTempPath()) ('StreamX-1.4.4-RC2-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $Base | Out-Null
$Project = Join-Path $Base 'project'
node scripts/prepare-release.js --stage "$Project"
if ($LASTEXITCODE -ne 0) { throw 'Allow-listed staging failed.' }

& $Tizen build-web -- "$Project"
if ($LASTEXITCODE -ne 0) { throw 'Build failed; stop.' }
$Build = Join-Path $Project '.buildResult'
node scripts/prepare-release.js --verify "$Build"
if ($LASTEXITCODE -ne 0) { throw 'Unsigned build verification failed.' }

# Use the existing local signing profile; never provide certificate paths/passwords.
& $Tizen package -t wgt -s "$Profile" -- "$Build"
if ($LASTEXITCODE -ne 0) { throw 'Package/signing failed; do not alter the profile.' }
$Packages = @(Get-ChildItem -LiteralPath $Build -Filter '*.wgt' -File)
if ($Packages.Count -ne 1) { throw 'Expected exactly one WGT.' }
$Wgt = $Packages[0].FullName

# Local archive file-set/content check only; not cryptographic signature verification.
$Unpacked = Join-Path $Base 'verified-package'
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::ExtractToDirectory($Wgt, $Unpacked)
node scripts/prepare-release.js --verify "$Unpacked" --signed
if ($LASTEXITCODE -ne 0) { throw 'Signed archive content verification failed.' }
[xml]$Manifest = Get-Content -LiteralPath (Join-Path $Unpacked 'config.xml') -Raw
$Ns = New-Object System.Xml.XmlNamespaceManager($Manifest.NameTable)
$Ns.AddNamespace('w', 'http://www.w3.org/ns/widgets')
$Ns.AddNamespace('t', 'http://tizen.org/ns/widgets')
$Widget = $Manifest.SelectSingleNode('/w:widget', $Ns)
$App = $Widget.SelectSingleNode('t:application', $Ns)
$TvProfile = $Widget.SelectSingleNode('t:profile', $Ns)
if ($Widget.GetAttribute('version') -ne '1.4.4' -or
    $Widget.GetAttribute('id') -ne 'http://streamx.local/streamx' -or
    $App.GetAttribute('id') -ne 'StrmX2026A.StreamX' -or
    $App.GetAttribute('package') -ne 'StrmX2026A' -or
    $App.GetAttribute('required_version') -ne '4.0' -or
    $TvProfile.GetAttribute('name') -ne 'tv-samsung') { throw 'Manifest mismatch.' }

$Output = Join-Path $Base 'StreamX-1.4.4-RC2.wgt'
Copy-Item -LiteralPath $Wgt -Destination $Output
Get-Item -LiteralPath $Output | Select-Object Name, Length, FullName
Get-FileHash -LiteralPath $Output -Algorithm SHA256
```

Vor Installation müssen Owner-seitig beide Signaturen, Referenz-Digests und
dieselbe Autoridentität wie bei der installierten App über das vorhandene
vertrauenswürdige Verfahren geprüft werden. `prepare-release.js` prüft
Dateinamen und öffentliche Inhalte, nicht Signaturgültigkeit oder
Zertifikatsidentität.

## In-place-Update und physische TV-Abnahme — nicht ausgeführt

Nur nach erfolgreicher Signatur-/Autorprüfung und separater Freigabe durch den
Owner. Vorher Zielnamen im Tizen Device Manager verifizieren. Der CLI-Aufruf
installiert das Paket auf dem angegebenen Ziel; bei passender installierter
App-ID/Package-ID und gleichem vertrauenswürdigem Autor ist ausschließlich ein
Update in place beabsichtigt:

```powershell
$Target = 'OWNER_VERIFIED_TIZEN_TARGET'
$PackageName = [IO.Path]::GetFileName($Wgt)
& $Tizen install -t "$Target" --name "$PackageName" -- "$Project"
if ($LASTEXITCODE -ne 0) {
    throw 'In-place update failed; stop. Never uninstall or clear app data.'
}
```

Bei Identitäts-, Signatur-, Versions- oder Updatefehlern sofort stoppen.
Nicht deinstallieren, keine App-Daten löschen und SDB nicht als Workaround
verwenden. Build/Signierung autorisiert keine Installation.

Nur eine separat genehmigte Testsession am 2018 Samsung TV (Tizen 4.0) darf
folgende Prüfpunkte ausführen. Playlist und Zugangsdaten bleiben privat auf
dem Gerät; Notizen enthalten nur SHA, Status, sichere Fehlercodes und
aggregierte Zahlen.

1. Vor dem Update installierte IDs/Version, aggregierte Katalogzahlen,
   Einstellungen, letzte Auswahl und unabhängige Resume-Historie notieren.
2. Update in place ohne Uninstall. Vorhandener Katalog, Quelle, Einstellungen
   und Resume bleiben erhalten; kein Autoplay und kein automatischer Import.
3. Mit nichtleerem Katalog Sync versuchen: klare Ablehnung, kein Download und
   keine Änderung an Playback, Auswahl oder Katalog.
4. Nur nach ausdrücklicher Bestätigung Reset auf dem genehmigten
   Testkatalog (bei Verfügbarkeit **76.080 Einträge**). AVPlay sicher stoppen;
   native Transaktion muss `complete` oder `abort` melden, Timeout/Unsicherheit
   gilt nicht als Erfolg. Bei bestätigtem `complete` beide Katalog-Stores als
   leer verifizieren, Quelle/Einstellungen/Resume erhalten und keinen
   Autoimport beobachten. Bei `abort`, Quota, Timeout oder ungewissem Ergebnis
   sofort stoppen; nicht wiederholen und nicht importieren.
5. Erst nach verifiziert erfolgreichem Reset den genehmigten Test-Playlist-
   Import manuell starten. Einen Katalog, vollständige Validierung und
   erwartete aggregierte Zahlen prüfen; danach normal neu starten und
   Autoimport/Autoplay ausschließen.
6. Suche für Live TV, Filme und Serien mit mindestens 51 synthetisch oder
   genehmigt verfügbaren Treffern prüfen: maximal 50 pro Seite, Weiter/Zurück
   erreicht weitere Treffer, kein Retune/Autoplay.
7. F19: aus Suche ausgewählte Live-, Film- und Serieninhalte über normalen
   App-Neustart prüfen. Kategorie/Gruppe/Auswahl bzw. Serienhierarchie,
   Staffel/Episode und Resume müssen stimmen; keine Suchansicht und kein
   Autoplay.
8. F17: nach Scrollen/Paging/Gruppen- und Senderwechsel zwei getrennte
   ArrowLeft-Ereignisse prüfen. Erst Sender → Gruppe, dann Gruppe → aktive
   obere Kategorie; Fokus ohne Aktivierung, Retune oder Playback-Unterbrechung.
9. F16: Live/Film/Serie unter denselben Neustartbedingungen mehrfach messen.
   „erste bedienbare Ansicht/erste Eingabe“ und „Restore abgeschlossen“
   getrennt erfassen; keine Garantie vor Messung. JS-/DOM-Marker nicht als
   TV-Paint oder native Launchzeit ausgeben.
10. Settings-Overlay, Resume/Seek, Player-Back und Live-/VOD-Playback
    regressionsprüfen. Bei Crash, Katalogabweichung, stuck uncertainty fence
    oder unerwartetem destruktivem Verhalten abbrechen.

Keine TV-Ergebnisse liegen vor. Native TV-Quota, physische Speicherbelegung,
Flash-Reclamation, native Resetdauer und tatsächliche Start-/Paintzeiten sind
unbekannt. Rücksprungpunkt der Quelle ist `4cadf0992afca9f9e40ae51f53d832738eddf7fb`;
ein Code-Rollback stellt gelöschte Katalogdaten nicht wieder her.
