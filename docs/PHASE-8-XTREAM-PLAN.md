# Phase 8 – Architekturplan für Xtream und sichere M3U-Recovery

**Status: nur Planung, keine Implementierungs-, Schema-, Privileg-, Geräte-,
Merge- oder Releasefreigabe.** Vorgeschlagene Version 1.5.0 ist kein
Manifestwechsel. Betreiberpriorität: Xtream als primäre Verbindung, M3U als
Alternative erhalten; M3U-Performance nachrangig, sichere Recovery eines
quota-gesättigten Bestands bleibt kritisch und vorrangig vor Migration.
Getesteter Produktstand: `4cadf0992afca9f9e40ae51f53d832738eddf7fb`
(GQ55Q8FNG, Tizen 4.0); Planbasis `89ce409b1680b84270943e1cea8dd814c6e93415`,
davon abweichend nur Dokumentation. PR #85 bleibt Draft.

## 1. Gerätebefunde und Ist-Zustand

- **F12 – zweiter M3U-Abgleich:** Betreiber meldet 76.080 aktive Einträge,
  erfolgreichen App-Neustart und danach einen zweiten manuellen Sync mit
  Fortschritt bis rund 76.000, anschließend `REPO_QUOTA /
  QuotaExceededError / validate-staged`. Aktiver Katalog blieb sichtbar.
  Spätere Diagnose: 152.161 Gesamteinträge, zwei Generationen, 486 Gruppen;
  getrennt gemeldeter Cleanup-Fehler `REPO_QUOTA / failed-stage-cleanup`,
  spätere Maintenance `acquire` ebenfalls Quota; Anzeige „Bereinigung offen
  false“. Fortschritt und Gesamtzahl beweisen weder Vollständigkeit des
  Kandidaten noch dessen Publikation. Die 68.685.098 Bytes bei 43.250
  gezählten Einträgen sind eine **zeitlich begrenzte logische Teilschätzung**,
  keine native Quote, physische Belegung, Flash- oder RAM-Messung.
  [Betreiberdiagnose](https://github.com/sinankoustar-debug/streamx-tizen/pull/85#issuecomment-8027371031).
- **F13 – Xtream/sonstige Einstellungen:** Xtream nach App-Schließen nicht
  wiederhergestellt ist mit der RAM-only-Implementierung vereinbar; keine
  Schlussfolgerung über IDB-Datenverlust oder Providerursache. Gemeldeter
  weitergehender Verlust anderer Einstellungen nach Deinstallation/
  Neuinstallation bleibt separat ungeklärt; der ursprüngliche Bestand ist
  nicht mehr vorhanden. Ein späterer M3U-Erstimport und ein App-Neustart
  erhielten laut Betreiber Quelle, Katalog und Einstellungen; dies beweist
  weder allgemeine Crashbeständigkeit noch Persistenz von Xtream.
- **F14 – langsame/unvollständige Speicherabfrage:** Der Betreiber meldet
  etwa 22 Sekunden und eine unvollständige logische Messung. TV meldete 52.750 von
  76.080 gelesenen Einträgen und 85.980.010 logische Bytes bei Zeitlimit.
  Eine lineare Hochrechnung von ungefähr 124 MB pro Generation ist nur eine
  grobe Extrapolation, keine Kapazitäts-, Belegungs- oder Erfolgsprognose.
  Native Quote und temporärer Schreibbedarf bleiben unbekannt.
- **F15 – Such-Back:** aus fokussierter Ergebnisliste soll Back zur aktuell
  gewählten Suchkategorie mit sichtbarem Fokus führen, Suchtext und Playback
  erhalten; außerhalb dieser Liste bestehende Back-Hierarchie beibehalten.
  [Anforderung](https://github.com/sinankoustar-debug/streamx-tizen/pull/85#issuecomment-8026756824).

Der bestehende [`startXtream`](../app.js#L1026-L1051) authentifiziert und
lädt danach sechs Kategorien-/Inhaltslisten parallel; `state.xtream` und
`state.entries` bleiben im RAM, `state.local=false`, `state.catalog=null`.
Episoden kommen bei Auswahl per `get_series_info`
([`app.js`](../app.js#L1068-L1077)). Xtream ist funktional unterstützt, aber
keine dauerhafte Quelle und kein M3U-Import. Ein lokaler M3U-Katalog und
kanonische URL sind davon getrennt: Startup prüft aktives Katalog-/URL-Paar;
`streamx_playlist_url` ist ein optionaler Spiegel
([`catalog-repository.js`](../js/catalog-repository.js#L1483-L1502)).
Navigation/Resume sind separat; niemals annehmen, dass Xtream-Daten den
gespeicherten M3U-Bestand ersetzen dürfen.

## 2. Sicherheits- und API-Vorentscheidung

**Kein ungeschütztes Speichern von Zugangsdaten** in localStorage, IndexedDB,
Cache, URL-Identitäten, Metriken, Logs, Screenshots oder Fixtures. Existierende
M3U-Quelle/Spiegel sind Bestandsverhalten, keine Freigabe zur Übernahme für
Xtream-Credentials. Stream-URLs können selbst Credentials enthalten und sind
wie Secrets zu behandeln; nur kurzlebig zur Wiedergabe erzeugen, nicht als
Cache-Key oder Log speichern. Redaction muss auch Fetch-/HTTP-/native Fehler,
Providertexte, Crashberichte und Abbruchpfade umfassen. Keine realen
Zugangsdaten für Entwicklung oder CI.

Die offizielle [Tizen-Web-Key-Manager-Dokumentation](https://github.com/Samsung/tizen-docs/blob/master/docs/application/web/guides/security/secure-key.md)
nennt für TV Tizen **3.0+**, `tizen.keymanager` und appgebundenen Zugriff;
sie beschreibt auch die Entfernung von App-Daten beim Löschen der App. Die
[Samsung-TV-KeyManager-API](https://developer.samsung.com/smarttv/develop/api-references/tizen-web-device-api-references/keymanager-api.html)
und die [WidgetData-API](https://developer.samsung.com/smarttv/develop/api-references/samsung-product-api-references/widgetdata-api.html)
sind mögliche Web-Kandidaten; WidgetData wird als verschlüsselter lokaler
Speicher ab Tizen 4.0 mit eigenem Samsung-Privileg beschrieben. KeyManager
gibt abrufbare Daten an JavaScript zurück; WidgetData ist nicht automatisch
gleichbedeutend mit Hardware-Schutz. Die aktuellen Samsung-Referenzen waren
hier nur über Suchindexauszüge zugänglich. Sie belegen weder tatsächliche
Verfügbarkeit noch Hardwarebindung, Rechte oder Update-Persistenz auf dem
2018er Gerät.
Vor einer Entscheidung sind versionierte TV-4.0-API, nötige Privilegien,
Signatur-/Update-Verhalten, Fehler, mögliche Passwort-/PIN-Abfrage, Rückgabe
ins JS und Lebenszyklus auf dem konkreten Gerät separat zu prüfen. Dieses
Dokument ändert keine Berechtigung und behauptet keinen Hardware-Schutz.
Web-Crypto oder Verschlüsselung mit einem im Paket bzw. neben den Daten
gespeicherten Schlüssel allein ist **kein** geschützter Credential-Speicher.

**Fail closed:** Ist ein geeignetes, vom Betreiber akzeptiertes sicheres
Speichermedium nicht nachgewiesen oder gesperrt/fehlerhaft, keine stille
Klartextpersistenz und keine Umgehung: RAM-only mit erneuter Eingabe anbieten.
Dauerhafte Anmeldung nur nach ausdrücklicher Zustimmung und mit klarer
Lösch-/Abmeldeoption; Schlüssel-/Credential-Verlust zeigt einen
Wiederanmeldedialog, löscht aber keinen M3U-Katalog. Ob ein lokaler PIN nötig
und praktikabel ist sowie HTTPS-/Netzwerk- und Providerkompatibilität sind
offene Entscheidungen; unsicheren Transport nicht als geschützt darstellen.

### 8.2a Dokumentationsprüfung: TV 4.0 Credentials

**Umfang:** nur Architektur-/Quellenprüfung und Mock-Testplan; keine
Implementierung, Manifest-, Schema- oder Privilegfreigabe. Die
[versionierte offizielle Web-Device-Referenz für TV 4.0](https://github.com/Samsung/tizen-docs/blob/d2b660d2c0b2fb13bd6eba1b6b549ea6eb801241/docs/application/web/api/4.0/device_api/tv/tizen/keymanager.html)
trägt explizit Profil `tv` und Version `4.0`. Sie dokumentiert Web-KeyManager
seit 2.4. Der [offizielle TV-Leitfaden](https://github.com/Samsung/tizen-docs/blob/d2b660d2c0b2fb13bd6eba1b6b549ea6eb801241/docs/application/web/guides/security/secure-key.md)
nennt TV 3.0+ und beschreibt Zugriff und Entfernen der Daten bei App-Löschung.
Für WidgetData ist die Samsung-Produktreferenz selbst nicht versioniert:
Ihr [Produkt-API-Index](https://developer.samsung.com/smarttv/develop/api-references/samsung-product-api-references.html)
nennt ausdrücklich `read`, `write`, `remove` **seit Tizen 4.0**. Die
[WidgetData-Methodenreferenz](https://developer.samsung.com/smarttv/develop/api-references/samsung-product-api-references/widgetdata-api.html)
und der Index waren hier nur als Suchindexauszüge verfügbar, nicht direkt
abrufbar; SDK-4.0-Original und Firmware-Verhalten bleiben nachzuprüfen.
Nichts davon belegt Hardwarebindung oder Schutz vor kompromittiertem App-JS.

| Merkmal | TV Web KeyManager | Samsung Product WidgetData |
| --- | --- | --- |
| Aufrufe | `tizen.keymanager.saveData(name, rawData, password?, success?, error?)` ist callbackbasiert; `getData(alias, password?)` liefert synchron `DOMString`; `removeData(alias)` ist synchron. `getDataAliasList` und `setPermission` existieren; keine Freigabe an andere Apps vorsehen. | `webapis.widgetdata.read(success, error?)`, `write(data, success?, error?)`, `remove(success?, error?)`; `getVersion()` vorhanden. Samsung verlangt `$WEBAPIS/webapis/webapis.js`. |
| Rechte/Signatur | Die TV-4.0-Referenz warnt: `http://tizen.org/privilege/keymanager` seit 3.0 **nicht deklarieren**. Für diese Aufrufe ist dort kein zusätzliches Privileg genannt; Verfügbarkeit und konkrete Policy dennoch verifizieren. | Samsung nennt `http://developer.samsung.com/privilege/widgetdata`, Privilege Level **Public**. Das aktuelle [`config.xml`](../config.xml) deklariert dieses Recht nicht. Einfügen wäre eine separate Genehmigung, keine Folgerung aus diesem Plan. |
| Limit und Fehler | `RawData` ist `DOMString`; im eingesehenen 4.0-Dokument ist kein konkretes Größenlimit angegeben. `saveData`: synchron `TypeMismatchError`, asynchron `UnknownError`; `getData`: `NotFoundError`, `TypeMismatchError`, `VerificationError` bei falschem Passwort, `UnknownError`; `removeData`: `NotFoundError`, `TypeMismatchError`, `UnknownError`. | `write` nennt höchstens 20.000 **Zeichen**, nicht Bytes; Zählung nicht-BMP-Zeichen ungeklärt. Samsung nennt `DOMStringSizeError`, `SecurityError`, `NotFoundError`, `UnknownError` sowie `TypeMismatchError` bei falschen Parametern; Zuordnung synchron/asynchron je Methode anhand des 4.0-SDK bestätigen. |
| Lebenszyklus | Standardmäßig Zugriff für speichernde App, optional separates Passwort. Leitfaden: beim Löschen der App werden deren Daten und gewährte Rechte entfernt. Überleben von Update, App-Schließen, Signaturwechsel und Stromverlust ist für das Zielgerät nicht belegt; `saveData` nicht als atomaren Upsert annehmen. | Samsung beschreibt verschlüsselte lokale Daten. Verhalten bei Update, App-Löschung, Signaturwechsel, Schreibunterbrechung und Löschbestätigung ist nicht aus den Auszügen geklärt. |

Die [Samsung-Signaturhinweise](https://developer.samsung.com/smarttv/develop/faq/privileges.html)
verlangen für privilegierte APIs die zum Privilegniveau passende Signatur;
WidgetData ist laut aktueller Methodenreferenz `Public`, nicht als
Partnerrecht behauptet. Samsung verlangt für veröffentlichte Updates laut
[Update-FAQ](https://developer.samsung.com/tv-seller-office/faq/application-update.html)
das ursprüngliche Autor-Zertifikat; dies ist keine besondere
KeyManager-Zusicherung. Welche Signatur- und Update-Identität das bereits
installierte Paket akzeptiert und ob die API unter dem vorhandenen Profil
funktioniert, ist auf der Zielkombination gesondert zu prüfen; keine
Zertifikate exportieren. Die App-/Paket-ID und Tizen-4.0-Profil bleiben
unverändert. Kein automatischer Wechsel zwischen Providern/Speichern.
WidgetData-Signaturen nehmen keinen Namen/Dateipfad entgegen; atomare
Aktualisierung, parallele Aufrufe und die genaue Typisierung des
Read-Callback-Payloads sind offen.

**Consent- und Logout-Konzept:** Standard ist nicht persistieren. Erst nach
erfolgreicher Anmeldung eine ausdrücklich freiwillige, verständliche
Einwilligung zur dauerhaften Speicherung anbieten; Ablehnung/Abbruch
belässt die Sitzung nur im RAM. Erfolg erst nach bestätigtem sicherem Schreiben
anzeigen, fehlende Berechtigung, Sperre, Fehler, Timeout und unbekanntes
Ergebnis nicht als gespeichert ausgeben. Bei Neustart fehlenden/gesperrten
Speicher erklären und erneute Eingabe ermöglichen; keine stille
Herabstufung in localStorage/IDB. Optionales Passwort/PIN nur nach gesonderter
UX-Entscheidung: nicht im Paket oder zusammen mit Credentials ablegen.
Ausloggen invalidiert laufende Callbacks/Requests, löscht RAM-Referenzen
bestmöglich und fordert die Entfernung im jeweiligen sicheren Speicher an.
Scheitert oder bleibt die Entfernung unbestätigt, klar melden und erneute
Anmeldung aus der lokalen Sitzung unterbinden; nicht fälschlich
„dauerhaft gelöscht“ behaupten. Ein bereits gestarteter Schreibvorgang kann
nach Logout verspätet erfolgreich sein: Entfernungsstatus bleibt bis zu dessen
bekanntem Ausgang und einer danach bestätigten Entfernung offen; bei
unbekanntem Ausgang keine Löschgarantie oder stillen Retry behaupten.
M3U-Katalog/URL, Einstellungen und
unabhängige Resume-History bleiben unberührt. JavaScript-Strings und bereits
an AVPlay/Netz übergebene Werte lassen sich nicht garantiert überschreiben;
Playback-Verhalten beim Logout vor Umsetzung separat entscheiden.

**Isolierter Host-Mock-Testplan, noch nicht implementiert:** ausschließlich
fiktive Platzhalter, keine Zugriffe auf echte API oder Credentials.
(1) Fehlendes Objekt/Methode, abgewiesenes Privileg, gesperrter Speicher,
falsches Passwort, Fehler/Timeout und übergroße Eingabe: jeweils sichere
Statusmeldung, kein Klartextpersistenz-Fallback und kein Abbruch der
M3U-Navigation/Wiedergabe. (2) Consent ablehnen, bestätigen, abbrechen;
verzögertes/dupliziertes Success nach Abbruch, Logout oder Quellenwechsel
darf keine neue Sitzung wiederherstellen und nicht als gespeichert gelten.
(3) Synthetisches erfolgreiches Schreiben/Lesen und fehlgeschlagene oder
verspätete Entfernung unterscheiden; speziell Schreib-Success nach Logout
und nach vermeintlicher Entfernung durchspielen. Fehler und unbestätigte
Outcomes dürfen nicht als Löschbestätigung erscheinen. (4) Alle Logs, Metriken,
Fehlermeldungen, Cache- und Storage-Mocks einschließlich Medien-URLs auf
synthetische Secret-Lecks prüfen; keine geheimen Werte in Assertions oder
Fehlerausgaben. (5) F12-Fence/aktive M3U-Generation und kanonische URL bei
jedem Fehler unverändert; Startup ohne Autoplay. Mocks belegen nur den
Adaptervertrag, nicht Samsung-Sicherheit oder Lebenszyklus.

**Kleinster nächster Schritt:** nach Review separat nur einen mockbaren
RAM-only-Adaptervertrag mit obigen Negativtests beauftragen; kein API-Aufruf,
keine Credential-Persistenz und keine Manifeständerung. Erst danach
ausdrückliche Freigabe für konkrete Plattformanbindung und ggf. Privileg.
Separat zu genehmigende Gerätetests: API-Präsenz/Privileg und Signatur mit
synthetischen Werten, Consent/Logout und Fehlerpfade, App-Schließen/Öffnen,
Update mit gleichem Autor sowie erforderlichenfalls Löschverhalten auf einer
geeigneten isolierten Testinstallation; keine Deinstallation des
Bestandskatalogs. Hardware-Schutz und sichere Löschung nicht ohne belastbaren
Nachweis zusichern.

**Sperren:** F12 bleibt kritisch und blockiert Migration/Release. Nach
gescheiterter Lease kein Cleanup/Sync erzwingen, nur sichere Lesewege;
Diagnosekorrektur „nicht geprüft“ ist separat vorzumerken, keine M3U-
Performanceoptimierung. [CI 51587597115](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/51587597115)
auf `fec364c` steht `action_required`, Versuch 1 mit 0 Jobs; nicht grün.

### 8.2b Isolierter RAM-Vertrag

[`credential-session.js`](../js/credential-session.js) ist ein isoliertes
ES5-Modul, weder in `app.js`/HTML eingebunden noch in der WGT-Allowlist.
Es ruft keine Plattform-, Netzwerk-, Speicher- oder Playback-API auf und
erzeugt keine Logs. `create({gate, timeoutMs})` akzeptiert ausschließlich
einen für Tests injizierten Gate-Mock; dessen `probe(done)` und
`confirm(done)` erhalten **keine** Zugangsdaten. Die simulierte
Capability-Antwort ist keine Geräteerkennung und kein Schutzbeweis.

- `capability()` meldet `{session:true, persistent:false}`;
  `requestPersistence(callback)` lehnt stets mit
  `CREDENTIAL_PERSISTENCE_UNAVAILABLE` ab, ohne Fallback.
- `probe(callback)` meldet Mock-Status `available`, `locked`, `unavailable`
  oder `unknown`, und weder dieser Status noch Consent aktiviert Persistenz.
- `write({host,user,pass}, true, callback)` verlangt explizites **Sitzungs-**
  Consent und bestätigt ausschließlich `session`; `read()` liefert eine
  Kopie oder `null`. Ein fehlender Confirm-Mock bestätigt nur den RAM-Schritt,
  nicht die Speicherung. Kein automatischer Versuch einer persistenten
  Anmeldung. Ein fehlgeschlagener neuer Schreibversuch erhält den alten
  Sitzungswert; Logout entfernt ihn.
- `cancel()` verwirft den ausstehenden Vorgang, `logout()` zusätzlich den
  gespeicherten RAM-Verweis. Epoch-/Identitätsprüfung verwirft späte und
  doppelte Antworten. Laufende Operationen erhalten einmalig
  `CREDENTIAL_CANCELLED`, nach 10 Sekunden standardmäßig
  `CREDENTIAL_TIMEOUT`; Überlappungen ergeben `CREDENTIAL_BUSY`.
  Ungültige Eingaben, fehlendes Consent und Mock-Fehler ergeben ausschließlich
  `CREDENTIAL_INVALID`, `CREDENTIAL_CONSENT_REQUIRED` bzw.
  `CREDENTIAL_FAILED`, ohne native Fehlermeldungen zu übernehmen.

[`credential-session.test.js`](../tests/credential-session.test.js) prüft
fehlende/gesperrte/fehlerhafte Mock-Capabilities, Consent, Abbruch, Logout,
Timeout, späte/duplizierte Antworten, keine Geheimnisse an den Gate-Mock,
fehlenden Plattform-/Storagezugriff und unveränderte synthetische M3U-Stores
und kanonische URL. Diese Tests beweisen weder echte API-Verfügbarkeit noch
die Sicherheit oder dauerhafte Löschung auf einem TV. JavaScript-Strings,
bereits herausgegebene Kopien und Callbacks des Aufrufers können nicht
zuverlässig überschrieben werden; bei fehlender Callback-Antwort muss der
Aufrufer nicht auf unbestimmte Zeit warten.

Nächster Schritt nur nach gesondertem Review: einen Integrationsentwurf für
Lebenszyklus, UI-Consent und F12-Isolation erstellen; tatsächliche App- und
Plattformanbindung, Persistenz und Privilegien benötigen separate Freigaben.
F12 bleibt Migrations-/Releaseblocker; kein TV/Merge/Release.

### 8.2c Host-Review geschützter Provider

Der ausschließlich unter [`tests/helpers`](../tests/helpers/credential-keymanager-prototype.js)
liegende ES5-Versuch umschließt den vorhandenen RAM-Vertrag und erhält nur
ein injiziertes Host-Mockobjekt. Weder App noch WGT laden ihn; er greift auf
keine echte Plattform zu. Er modelliert die oben verlinkte TV-4.0-Referenz
getrennt nach `saveData(name, data, null, success, error)`,
`getData({name}, null)` und `removeData({name})`. Die Daten und der Alias
in den Tests sind synthetisch. Der Mock-Probe nutzt `getDataAliasList()`;
ein Erfolg beweist keine Schreibberechtigung, Schutzwirkung oder
Gerätefähigkeit. `capability().persistent` bleibt **false**.

Für den Versuch sind `requestPersistence(true, callback)`, `restore(callback)`
und `logout(callback)` zusätzliche Host-Schnittstellen, **kein kompatibler
Ersatz** für den Vertrag aus 8.2b: Dessen `requestPersistence(callback)`
hat keinen Persistenz-Consent, `read()` ist synchron und `logout()` kann
keinen Löschstatus melden. Eine spätere Vertragsänderung samt UX benötigt
gesonderten Entwurf und Review. Der Mock erlaubt einen simulierten Schreib-
versuch nur nach erfolgreichem Probe und explizitem Persistenz-Consent.
Rückmeldungen sind feste Codes ohne native Fehlertexte; kein Fallback auf
localStorage, IDB oder andere Speicher. Ein gescheiterter Schreibversuch
blockiert weitere Restore-/Schreibversuche bis zur angeforderten Löschung.

Bei Logout/Cancel während eines Mock-Speicherns bleibt die Löschung bis zum
terminalen Save-Callback ausstehend; erst danach folgt `removeData`. Ein
Löschfehler ergibt `CREDENTIAL_DELETE_UNCONFIRMED` und hält die Sperre;
ein ausdrücklicher erneuter Logout kann sie erst nach erfolgreichem
Mock-Remove aufheben. Logout leert den RAM auch bei bereits wartendem Cancel.
Nach zehn Sekunden meldet der Host-Versuch `CREDENTIAL_TIMEOUT` bzw. bei
wartendem Logout `CREDENTIAL_DELETE_UNCONFIRMED`: Ein nie eintreffender
Callback lässt die Entfernung unbestätigt und den Prototyp gesperrt. Es gibt
keinen stillen Timeout-Erfolg und keine vorzeitige Löschung; ein späterer
terminaler Callback löst den wartenden Remove-Versuch aus. Ein synchroner
`removeData`-Aufruf lässt sich durch einen JS-Timer nicht unterbrechen. Die
Objektidentität verwirft verspätete und doppelte Callback-Ergebnisse, kann
aber keine externen Seiteneffekte rückgängig machen.
Bleibt der Callback dauerhaft aus, bleiben auch wiederholte Logout-Versuche
unbestätigt; es findet kein Remove statt und ein gespeicherter Wert kann
unbegrenzt bestehen bleiben. Ein späterer Mock-Remove meldet dem bereits
benachrichtigten Aufrufer keinen nachträglichen Erfolg.

**Grenzen:** Der Host-Mock nimmt an, dass ein terminaler Callback den
Schreibvorgang abschließt und keine späteren Nebenwirkungen mehr auftreten;
die Referenz belegt damit keine tatsächliche Race- oder Absturzsicherheit.
Ein synchron zurückkehrendes `removeData` ist im Mock ein Erfolg, kein Beweis
für dauerhafte Löschung. Ein fehlgeschlagenes Remove, ein App-Absturz oder
Neustart lässt die tatsächliche Speicherlage unbekannt. Die Sperre existiert
nur im RAM einer Instanz; Parallelität anderer Instanzen, Replace/Upsert,
Atomarität, Recovery und Credential-Passwortschutz sind nicht gelöst. Ein
`NotFoundError` wird konservativ nicht als erfolgreicher Logout gewertet.
Ein explizites `restore()` lädt den Mock-Wert in die Sitzung; ein späteres
RAM-`write` ändert die gespeicherte Kopie nicht automatisch. Nach einem
fehlgeschlagenen Save erfolgt Cleanup nur nach explizitem Logout, nicht
durch ein nachträgliches Cancel.
Keine Geheimnisse oder Fehlertexte aus echten APIs protokollieren.

### 8.2d Erweiterter isolierter Provider-Vertrag

`credential-session.js` nimmt jetzt optional einen explizit injizierten Provider
mit `probe`, `write`, `read` und `remove` an. Ohne Provider bleiben
RAM-Verhalten, `capability() = {session:true,persistent:false}` und der
einparametrige Aufruf `requestPersistence(callback)` (Ablehnung
`CREDENTIAL_PERSISTENCE_UNAVAILABLE`) kompatibel. Persistenzfreigabe wird nur
nach erfolgreicher Probe gemeldet; der boolesche Rückgabewert beschreibt
ausschließlich den injizierten Testprovider, keine Gerätefähigkeit.

`requestPersistence(true, callback)` verlangt explizite Persistenz-Einwilligung.
`requestPersistence('session', callback)` ist die explizite RAM-only Wahl und
ruft `provider.write` nicht auf; sie entfernt keine bereits früher
gespeicherten Zugangsdaten. `restore(callback)` ist ein expliziter Vorgang
ohne aktive RAM-Sitzung, validiert die zurückgegebenen Felder und fence't
Antworten nach Logout. Änderungen an RAM-Zugangsdaten nach einem Restore
aktualisieren die gespeicherte Kopie nicht; erneutes Speichern benötigt
wiederum explizite Einwilligung. `logout(callback)` löscht die RAM-Referenz
sofort und meldet bestätigte Löschung erst nach erfolgreichem `provider.remove`.
Bei laufendem oder abgelaufenem Save bleibt der Zustand gesperrt und die Antwort
`CREDENTIAL_DELETE_UNCONFIRMED`; ein vorzeitiges Remove wird vermieden, weil
der Save später noch wirksam werden könnte. Nach dessen terminalem Callback
stößt der Adapter Remove als Reconciliation an; ein verspäteter terminaler
Save nach bloßem Timeout löst ebenfalls automatisch diese Reconciliation aus.
Logout vor erfolgreicher Provider-Probe meldet ebenfalls unbestätigt, behauptet
aber keine Löschung. Eine spätere erfolgreiche Probe reconciliert zuerst durch
Remove; neue Persistenz bleibt bis zum bestätigten Remove gesperrt.
Bei Logout während eines Restore-Reads wird die Antwort gefenced und danach
Remove angefordert; läuft der Read in den Timeout, wird er als nicht
mutierender Vorgang verworfen und Remove ausgeführt. Bei Remove-Fehler/Timeout
bleibt er gesperrt; nach Abschluss eines fehlgeschlagenen Remove ist ein
expliziter Logout-Retry möglich. Bleibt ein Save-Callback unendlich aus, kann
die Instanz dauerhaft gesperrt sein und persistierte Daten können fortbestehen.
Das `deleteRequired`-Fencing ist nur im RAM dieser Instanz. Ohne bestätigten
Remove und ohne separat entworfenen dauerhaften Tombstone kann ein Neustart
den früher gespeicherten Wert erneut restaurieren; dieser Prototyp verspricht
keine Logout-Wirkung über Prozessgrenzen.

Der KeyManager-shaped Testprovider übersetzt ausschließlich injizierte
Host-Mocks in die dokumentierten Aufrufmuster. Keine Plattformglobals oder
Secrets werden eingebunden, und kein Modul wird in app.js, HTML oder WGT
integriert. `credential-keymanager-prototype.test.js` deckt Bestätigung,
fehlende/gesperrte API, getrennte Consent-Wege, Read-/Write-/Remove-Fehler (einschließlich dokumentiertem `NotFoundError` als
bereits nicht vorhanden),
späte Antworten, Logout-Fencing, Save-/Remove-Ungewissheit und
Reconciliation ab. M3U-Katalog und Quell-URL bleiben im Modell unverändert.
Es ist keine sichere Löschung von JavaScript-Strings oder bereits
ausgegebenen Kopien gewährleistet. Mock-Callbacks beweisen weder
KeyManager-Firmwareverhalten noch Persistenz, Updatebeständigkeit, atomare
Speicherung oder native Löschung.

Die Vertragserweiterung wurde unabhängig überprüft. Ein UI-Einwilligungs-,
Provider-Lifecycle- und Geräteeignungsentwurf bleibt vor Integration offen.
Keine echte API, app.js-, WGT-, Manifest- oder Schemaänderung. Tizen-4.0-
Profil und IDs bleiben unverändert. F12 bleibt Release-/Migrationsblocker.
Für den Ausgangsstand `f2fad32` zeigt
[PR-CI 51597831610](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/51597831610)
`action_required` mit 0 Jobs; nicht grün. Keine TV-Aktion, kein Merge/Release.

**WidgetData separat:** Samsungs oben verlinkter Index und die aktuelle
Methodenreferenz sind hier nur als Suchauszüge verfügbar, nicht als
nachprüfbare versionierte 4.0-SDK-Datei. Der dokumentierte `read`-Beispiel-
Callback bekommt zwar Daten, die separate
[Callback-Definition](https://developer.samsung.com/smarttv/develop/api-references/samsung-product-api-references/webapi-api.html)
beschreibt `onsuccess()` ohne Argumente. Payloadtyp, Nebenläufigkeit,
Abbruch und Löschbeständigkeit sind ungeklärt; darum kein erfundener
WidgetData-Provider und keine Privilegänderung. Erst SDK-Vertrag, Rechte,
Signatur und Verhalten getrennt verifizieren. Nichts belegt Hardwareschutz.

[`credential-keymanager-prototype.test.js`](../tests/credential-keymanager-prototype.test.js)
enthält seit 8.2d die neuen isolierten Provider-Contract-Regressionen.
Hosttests belegen keine echten API-Aufrufe oder TV-Sicherheit. F12 bleibt
unverändert Migrations-/Releaseblocker; Lease-Fehler nicht umgehen. Keine
TV-Aktion, kein Merge/Release.

### 8.3a Isolierter Xtream-SourceAdapter-Prototyp

[`xtream-source-adapter.js`](../js/xtream-source-adapter.js) ist ein
eigenständiger ES5-Prototyp. Er wird nicht von `app.js` geladen oder
aufgerufen. Er akzeptiert ausschließlich einen injizierten Callback-Transport
und den Credential-Session-Vertrag; Zugangsdaten werden je Request aus dessen
RAM-Sitzung gelesen. Ohne gültige Sitzung, Transport oder Providerantwort
liefert er ausschließlich begrenzte Fehlercodes. Es gibt keinen `fetch`-,
XHR-, Platform-, Storage- oder Logging-Pfad.

Im Vergleich zu `startXtream` bleiben Authentifizierung und dieselben sechs
Xtream-Kategorien-/Listenaktionen erkennbar; Titel werden auf whitelisted
Namen, Gruppe und quell-/typgebundene IDs normalisiert. Logos, Medien-URLs,
rohe Providerobjekte und Credentials werden nicht in den Titelcache kopiert.
Kategorien und Titel werden über Seiten mit Standardlimit 50 und maximalem
Limit 100 ausgegeben; Suchseiten verwenden dieselbe Grenze. Die zugrunde
liegenden Xtream-Listen werden aber weiterhin vollständig vom Transport
geliefert und in RAM normalisiert. Das ist **keine begrenzte Netzwerkabfrage,
kein kompakter persistenter Cache und keine Lösung für hohe Speicherlast**.

Die drei Suchbereiche melden `complete` nur, wenn beide Antworten des
betreffenden Bereichs gültige Arrays sind und alle Zeilen/IDs ohne
erkannte Duplikate oder beschädigte Zuordnungen normalisiert wurden. Eine
fehlgeschlagene oder abweichende Teilantwort bleibt `partial`; bei fehlenden
erfolgreichen Listen ist der Zustand `error`. Search-Ergebnisse sind nur für
die angefragten vollständigen Bereiche vollständig. Teilresultate werden
niemals als vollständige leere Suche ausgegeben. Episoden werden separat per
`get_series_info` und nur für einen vollständigen Serienbereich angefordert;
weder Episoden noch credentialhaltige Stream-URLs werden zwischengespeichert.

Quellwechsel, Abbruch und Logout erhöhen die Epoche, leeren den RAM-Katalog
und schließen laufende Callbacks mit `stale`/`cancelled` ab. Spätere
Transportantworten können Zustand oder Wiedergabe nicht wiederbeleben.
IDs verwenden nur eine validierte opake Quellkennung plus Typ und Provider-ID,
niemals Host/URL. Der Prototyp erzeugt selbst keine Play-URL und enthält keine
AVPlay-/M3U-Integration. Hosttests prüfen providerseitige Formabweichungen,
späte Antworten, Logout-Fencing, Suchvollständigkeit, episodische Abrufe,
synthetische Fehler und unveränderten M3U-Katalog/Playback-Zustand.

**Cache-Optionen bleiben offen:** RAM-only ist der kleinste isolierte
Prototyp, verliert Zustand bei Prozessende und hält vollständige Listen.
IndexedDB würde zusätzlich Schema-, Quota-, Atomaritäts- und Migrationsreview
erfordern und ist kein Credential-Speicher. Ein Hybrid-Cache kann kleine,
begrenzt veraltbare Metadaten-Seiten halten, benötigt aber zuerst nachgewiesene
Grenzen, Vollständigkeits-/Invalidierungsregeln und F12-sichere Recovery.
Keine dieser persistenten Varianten wird in 8.3a implementiert oder
freigegeben.

Nächster Schritt: unabhängiger Review dieses Transport-/Datenvertrags und
Entscheidung über vollständige versus providerseitig begrenzte Listensemantik
vor jedem 8.3b Cache-/Schemaentwurf. Die 13 Hosttests belegen weder echte
Providerkompatibilität noch TV-/Tizen-Verhalten. F12 bleibt
Release-/Migrationsblocker; kein TV, Merge oder Release.

### 8.3b Isolierter Cache-/Speichervergleich

Der [Hostbenchmark](../scripts/benchmark-xtream-cache.js) vergleicht drei
Modelle, nicht die produktive App oder reale Provider: `objects` hält alle
normalisierten Objekte im RAM, `compact` dieselben Felder als Tupel im RAM,
`hybrid` behält maximal die ersten 900 Tupel in Live-/Film-/Serien-Reihenfolge
als **simulierten** Cache; LRU oder echte Seitenverwaltung gibt es nicht.
Es gibt keine IDB-Nutzung oder Persistenz. Alle Modelle nutzen deterministische,
variierende Titel-/Gruppen-/Beschreibungstexte ohne URLs oder Credentials.
2.000, 10.000, 50.000 und 76.080 zählen ausschließlich Xtream-Titel, verteilt
über Live, Filme und Serientitel; zusätzlich werden je Lauf **12 separate
on-demand Episoden** eines synthetischen Serientitels abgerufen. Episoden sind
nicht Bestandteil der Titelzahl und nicht mit M3U-Folgeneinträgen vergleichbar.
Die Verteilung und Größen sind Modellannahmen, keine gemessenen Providerdaten.

Reproduzieren: `node --expose-gc scripts/benchmark-xtream-cache.js`.
Jede Kombination läuft dreimal in einem neuen Node-Prozess (36 Läufe);
[vollständige Rohdaten](PHASE-8-XTREAM-83B-RAW.json) enthalten Einzelzeiten,
Zähler und Heap-Stichproben. Gemessen auf Linux x64, Node v24.22.1, vier
zugewiesene CPUs (AMD EPYC 7763); keine parallele Testsuite. Zeitwerte sind
Millisekunden, n=3; nachfolgend Median / Maximum (bei dieser Stichprobe ist
nearest-rank-p95 gleich Maximum). Keine TV-, Browser-, UI-, DOM-, Netzwerk-
oder IDB-Zeit; insbesondere ist „erste Seite“ kein erster bedienbarer TV-View.

| Titel | Modell | Erste Modellseite ms | Vollsuche ms | Refresh ms | Gehaltener Cache, logische Bytes | Max. Heap-Stichprobe, Median Bytes |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 2.000 | objects | 14,52 / 14,62 | 0,57 / 0,95 | 8,84 / 11,15 | 485.049 | 10.010.272 |
| 2.000 | compact | 14,82 / 16,88 | 1,49 / 1,60 | 8,24 / 9,59 | 376.383 | 10.889.016 |
| 2.000 | hybrid | 12,49 / 15,80 | 10,12 / 15,09 | 7,74 / 8,52 | 167.598 | 10.347.792 |
| 10.000 | objects | 41,01 / 42,51 | 1,42 / 1,49 | 47,33 / 47,59 | 2.436.067 | 23.194.688 |
| 10.000 | compact | 43,27 / 47,10 | 3,67 / 4,14 | 40,20 / 42,58 | 1.892.735 | 25.622.176 |
| 10.000 | hybrid | 41,95 / 44,38 | 46,30 / 46,98 | 37,50 / 39,98 | 167.341 | 23.480.216 |
| 50.000 | objects | 227,56 / 230,57 | 4,91 / 5,41 | 180,65 / 185,89 | 12.271.094 | 148.750.648 |
| 50.000 | compact | 220,42 / 224,46 | 14,59 / 15,64 | 178,27 / 179,30 | 9.554.428 | 156.572.384 |
| 50.000 | hybrid | 212,10 / 217,57 | 191,71 / 191,88 | 164,38 / 171,19 | 167.341 | 173.264.680 |
| 76.080 | objects | 329,14 / 340,55 | 6,89 / 7,19 | 304,19 / 325,74 | 18.683.452 | 114.382.704 |
| 76.080 | compact | 333,06 / 337,74 | 10,83 / 11,11 | 316,93 / 320,29 | 14.549.772 | 123.537.520 |
| 76.080 | hybrid | 306,12 / 312,87 | 298,09 / 299,16 | 232,87 / 256,60 | 167.341 | 154.159.016 |

Die erste Seite umfasst maximal 50 Objekte. Initialisierung und Refresh
modellieren jeweils sechs vollständige Kategorien-/Titellisten, deren
synthetische Originalobjekte, JSON-String und geparste Kopie vorübergehend
koexistieren; beim Refresh existieren alter und neuer Cache gleichzeitig.
Das Modell zählt pro Initialisierung/Refresh sechs Requests, höchstens sechs
gleichzeitig modellierte Listen und einen separaten Episode-Request. Die
Vollsuche liest bei `objects`/`compact` den kompletten RAM-Bestand; `hybrid`
lädt für eine vollständige Suche erneut alle sechs vollständigen Listen.
Damit ergeben sich 13 bzw. 19 modellierte Requests für Initialisierung,
Vollsuche, Refresh und Episoden. Eine Cache-only-Hybridsuche bleibt oberhalb
900 Einträgen ausdrücklich `partial`; eine fehlende Providersparte bleibt
auch nach Suche `partial`. Kein Provider-Paging, Netzwerkverkehr, Retry oder
Provider-Vollständigkeitsbeweis ist unterstellt. Die Modell-Vollsuche zählt
alle Treffer und gibt höchstens die ersten 50 zurück; weitere Ergebnisseiten
werden nicht modelliert. Bei 76.080 Titeln umfasst die
erste vollständige synthetische Antwort als ein JSON-Modell 19.594.373
UTF-8-Bytes; insgesamt sind es 39.190.247 bzw. 58.784.620 logische Bytes.
Dies sind keine HTTP-Wire-Messungen.

Cachegrößen sind UTF-8-Längen von `JSON.stringify`, keine physische IDB-,
Quota- oder Flashbelegung. Heap-Werte sind absolute `heapUsed`-Stichproben an
wenigen Modellphasen, inklusive Host-/Fixture-Objekten; **kein verlässlicher
Peak** und kein getrennt messbarer TV-RAM. Garbage Collection kann zwischen
Stichproben laufen; insbesondere ist der kleinere 76k- gegenüber 50k-Wert
kein Beleg für geringeren Speicherbedarf. Selbst der kleine Hybridcache
verhindert die temporären Vollantworten nicht und garantiert keinen
Speichervorteil zur Laufzeit. 900 ist nur eine Modellgrenze für Datensätze,
kein bewiesenes Bytebudget oder freigegebenes Cache-Limit.

Kleinster sicherer nächster Schritt: getrenntes Review der Provider-
Vollständigkeits-/Refresh-Semantik und eines begrenzten, credentialfreien
Cachevertrags mit expliziter Invalidierung und Bytebudget; noch keine Schema-
oder App-Integration. CI-Lauf
[51604764816](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/51604764816)
steht weiterhin `action_required` mit null Jobs. KeyManager-Prozessneustart,
echte Provider-/TV-Messungen und F12-Recovery bleiben offen; F12 blockiert
Migration und Release. Keine TV-Aktion, kein Merge/Release.

### 8.3c RAM-Suche und gezielter Refresh (isoliert)

Auf Betreiberentscheidung ist das RAM-Objektmodell vorläufige Baseline;
der Hybridversuch aus 8.3b ist keine Pflichtarchitektur. Der isolierte
Adapter durchsucht nur die aktuell veröffentlichten Titelobjekte und
kopiert höchstens die angeforderte Seite (Standard 50, maximal 100 Treffer),
nicht alle Treffer. Die Antwort enthält die Scope-Vollständigkeit und eine
Generation. Beim Fortsetzen muss der Aufrufer `generation` wiedergeben;
nach einem erfolgreichen Refresh wird ein alter Wert als `stale` abgewiesen.
Die Suche stellt keinen Transportrequest und ihr vollständiger synchroner
Scan beweist keine Reaktionszeit auf dem TV. `complete` setzt voraus, dass
der injizierte Transport tatsächlich vollständige Listen liefert; ein
unbemerkt gekürzter Provider-Array lässt sich daraus nicht erkennen.

`refresh(type, callback)` fordert ausschließlich die zwei vollständigen
Kategorie-/Titellisten des gewählten Bereichs an. Erst nach gültiger,
vollständig normalisierter Antwort werden beide Listen, Serienreferenzen und
Scope-Vollständigkeit gemeinsam veröffentlicht und die Generation erhöht.
Fehler, ungültige oder begrenzte Antworten bewahren den alten Stand;
`cancelRefresh()` verwirft den Kandidaten ebenfalls. Quellwechsel, globaler
Abbruch und Logout fence'n ausstehende Antworten. Bei Serienrefresh werden
späte Episodenantworten anhand der Generation verworfen.

Modellgrenzen: standardmäßig höchstens 200.000 Kategorien plus Titel und
64 MiB **logische Schätzung** normalisierter Text-/Objektkosten, konfigurierbar
bis maximal 200.000 bzw. 128 MiB. Während Refresh müssen alter Stand **und** neuer
Kandidat zusammen darunter passen; sonst `XTREAM_LIMIT_EXCEEDED` und der alte
Stand bleibt aktiv. Das sind keine nachgewiesenen Heap-, Quota- oder TV-
Grenzen. Die zwei kompletten Providerobjekte, alte Daten, Kandidat,
Duplikaterkennung und Ergebnis-Seite können gleichzeitig existieren.
Der Adapter erhält bereits dekodierte Objekte: er kann Größe und temporäre
Kopien beim Download/JSON-Parse nicht vorher begrenzen. Ein künftiger echter
Transport muss eigene geprüfte Byte- und Abbruchgrenzen vor Dekodierung
einhalten; Provider-Pagination wird nicht unterstellt.

Es sind maximal sechs Transportaufrufe gleichzeitig zugelassen, davon zwei je
Refresh; ein weiterer Refresh wird bei belegten Slots abgewiesen.
Ein abgebrochener Aufruf hält seinen Slot bis zum tatsächlichen Callback:
ausbleibende Callbacks können den Adapter dauerhaft blockieren. Ohne echten
abbrechbaren Transport oder bestätigten Timeout ist das bewusst fail-closed,
kein Nachweis über abgebrochene Netzwerkzugriffe.

Kleinster nächster App-Integrationsschritt nach separater Freigabe und Review:
einen begrenzten, abbrechbaren Xtream-Transport samt Quellen-/Consent-UX
entwerfen und dann den Adapter hinter einer expliziten Quellenwahl anbinden;
M3U-Katalog/URL, laufende Wiedergabe und Startup unverändert lassen. Vorher
Generation/Scope-Fortsetzung, große Antworten, Speichergrenzen, Abbruch und
Fehlermeldungen mit synthetischen Daten testen. Keine KeyManager-Integration
oder Neustartgarantie. F12 bleibt Release-/Migrationsblocker; Geräteprüfung,
Merge und Release sind nicht freigegeben.

### 8.4a App-Anbindung: Schnittstellenblocker

Auf `e8f707b` ist eine sichere, reversible Anbindung allein durch einen
standardmäßig deaktivierten Schalter nicht ausreichend. Deshalb wird **kein**
App-Pfad umgeschaltet oder eingebunden; das bestehende Xtream-/M3U-Verhalten
bleibt unverändert. Zwei unabhängige Codeprüfungen und der bestehende
synthetische App-/Adaptertestpfad zeigen folgende konkrete Lücken:

- **Gruppen und Seiten:** [`renderMemory`](../app.js#L546-L569) bildet
  `sessionIndex` aus `state.entries` und fragt gruppen- und ankergebunden
  ab. Der Adapter bietet dagegen
  [`listCategories`/`listTitles`](../js/xtream-source-adapter.js#L336-L353)
  als separate flache Offset-Seiten; `listTitles` nimmt keine Gruppen-ID an.
  Eine einzelne Adapterseite in `state.entries` würde andere Gruppen und
  Treffer fälschlich ausblenden und Fokus-/Navigationsanker verfälschen.
- **Wiedergabe:** Adapter-Titel und Episoden enthalten absichtlich keine
  Medien-URL oder vollständige Auflösungsmetadaten
  ([Titel](../js/xtream-source-adapter.js#L203-L213),
  [Episoden](../js/xtream-source-adapter.js#L500-L518)). Der bestehende
  [Xtream-Pfad](../app.js#L1032-L1051) baut Live-/Film-URLs und
  [Episoden-URLs](../app.js#L1067-L1078); AVPlay verlangt eine gültige
  [`entry.url`](../js/player-avplay.js#L22). Ein sicherer, nur bei
  ausdrücklichem Play auflösender Vertrag fehlt. Reines UI-Paging würde
  auswählbare, aber nicht abspielbare Einträge erzeugen.
- **Lifecycle und fehlende Antworten:** Das App-Loading nutzt eigene
  [Generationen](../app.js#L37-L38) und den bestehenden
  [Xtream-Pfad](../app.js#L1032-L1051); der Adapter hat getrennte
  Epoch-/Abbruchzustände. Sein
  [Transportvertrag](../js/xtream-source-adapter.js#L128-L150) garantiert
  weder Timeout noch bestätigten Abbruch; ausbleibende Callbacks können Slots
  dauerhaft belegen. Eine Host-UI muss `loading`/`partial`/`error`/`stale`
  und Abbruch eindeutig darstellen, ohne alte Antworten, laufende AVPlay-
  Wiedergabe oder Fokus bei Quellwechsel/Logout zu überschreiben.
- **Auslieferung und Isolation:** Adapter und Credential-Vertrag sind derzeit
  weder im [App-Modulablauf](../index.html#L153-L182) noch in der
  [WGT-Allowlist](../scripts/prepare-release.js#L6-L7). Eine spätere
  Integration muss ihre kontrollierte Einbindung und einen expliziten
  Testschalter sowie Fehler ohne stillen Legacy-Fallback prüfen; es gibt
  weiterhin keine echte KeyManager-API, Persistenz oder M3U-Migration.

Der gruppenbezogene Seitenvertrag wurde im begrenzten Hostschritt 8.4a.1
ergänzt. Das schließt die hier genannten Playback-, Transport- und
Auslieferungslücken nicht. Kein TV, Merge oder Release; F12 bleibt Blocker.

### 8.4a.1 Isolierter Xtream-Navigationsseitenvertrag

[`js/xtream-page-bridge.js`](../js/xtream-page-bridge.js) adaptiert den
injektierbaren SourceAdapter auf einen app-nahen Snapshot-Vertrag, ohne
`app.js`, DOM, AVPlay, Netzwerk, Persistenz oder WGT-Einbindung zu ändern.
`load(request, callback)` akzeptiert Typ, Gruppen-ID, `after`/`before`,
Gruppenanker, `selectedId`/`focusId`, `reconcile`, Suchtext und
`request.current`; die Antwort liefert begrenzte `rows` (höchstens 100) und
`groups` (höchstens 50), stabile `stableId`-/`groupId`-Werte,
Sequenz-/Vorwärts-/Rückwärtsanker, Auswahl-/Fokus-Treffer und die
Vollständigkeitsfelder `status`, `complete` und `scopeComplete`.
Leere vollständige Bereiche bleiben `complete` mit leeren Listen; validierte
Teilantworten liefern nur ihre gültigen Einträge als `partial`; Fehler liefern
keine alten Zeilen, und Quell-/Epoch-/Generationswechsel liefern `stale`.
`refresh(type, callback)` nutzt den bestehenden manuellen Adapter-Refresh und
verwirft den abgeleiteten Index nach erfolgreicher Veröffentlichung. Bei
Fehler bleibt die aktuelle Generation unverändert. Quellwechsel werden am
nächsten `load` anhand Quelle/Epoche/Generation erkannt; `clear()`/`cancel()`
verwerfen nur den Bridge-Index und fencen lokale Callback-Ergebnisse, sie
brechen keinen Transport ab.

Damit Titel mit gleichnamigen Kategorien korrekt zugeordnet werden, enthalten
normalisierte Adaptertitel nun zusätzlich eine source-/type-scoped `groupId`
aus der Provider-Kategorie-ID; auch Suchtreffer tragen sie. Die Bridge baut
bei erstem Zugriff je Typ und Generation einen abgeleiteten RAM-Index aus
allen begrenzten Adapterseiten auf; maximal 200.000 Kategorien plus Titel,
Seitenantworten höchstens 100. Diese Recordgrenze ist **keine Byte-,
Heap- oder Laufzeitgarantie**: der Adapter hält bereits den gesamten
normalisierten Katalog und der Bridge-Index erzeugt zusätzliche Einträge/
Referenzen. Gesuchte Fenster sind begrenzt, der Aufbau liest aber den ganzen
Scope, ohne Provider-Pagination oder TV-Performance zu behaupten. Globale
Suche kann nur für den angeforderten vollständig validierten Typ als
vollständig markiert werden.

Hostregressionen decken Gruppenfenster 49/50/51 vorwärts/rückwärts,
gruppengebundene 100er Anker, Fokus-ID-Reconciliation, leere/partielle/stale
Antworten, erfolgreiche Refresh-Invalidierung, Quellwechsel, Recordlimit und
76.080 synthetische Titel ab. Der Bridge wird nicht von der App geladen; seine
Fokusdaten wurden nicht mit tatsächlichen Remote-Events oder einem TV
verifiziert.

Nächster separat zu prüfender Integrationsschritt: den Adapter-Snapshot
atomar und explizit in `requestView`/`CatalogBrowser`-Aufruf und
`applySnapshot` abbilden, einschließlich Quell-ID statt M3U-`catalogId`,
Such-/Serienpfad, Abbruch beim Navigationswechsel und Remote-Fokusregression.
Vor einer App-Integration bleiben außerdem sichere ausdrückliche
Play-Auflösung für Live/VOD/Episoden, Timeout/Abbruch bei fehlenden
Transportcallbacks, Logout-/Quell-Lifecycle und kontrollierte WGT-Allowlist-
Einbindung offen. Keine Playback-URL wird von der Bridge erzeugt oder
zurückgegeben. F12 bleibt Release-/Migrationsblocker; kein TV, Merge oder
Release.

### 8.4a.2 Isolierter Play-Resolver

[`js/xtream-play-resolver.js`](../js/xtream-play-resolver.js) definiert
`create({source, credentials, lookup})` und `resolvePlay(ref, callback)`.
Nur ein ausdrücklicher Aufruf löst einen injizierten Metadata-Lookup aus;
Navigation und Refresh berühren den Player nicht. `ref` enthält `sourceId`,
`epoch`, `generation`, `type` (`live`, `movies`, `episode`) und `stableId`.
Der Lookup muss diese Werte unverändert mit einer **authoritativ geprüften**
Provider-ID und bei VOD/Episoden einem Format beantworten. Der Resolver
prüft Quelle, Typ, Generation, Epoche und Credential-Revision vor und nach
dem Lookup, verwirft veraltete/duplizierte Antworten und liefert nur
konstante Fehlercodes. Der Credential-Vertrag stellt dazu `revision()` als
flüchtigen Zähler bereit; der SourceAdapter-Snapshot bindet die beim
Verbindungsstart gelesene Revision an die Quelle. Bei einer geänderten
Session muss eine neue Quellenverbindung aufgebaut werden; ein Probe- oder
Abbruchvorgang kann dabei konservativ ebenfalls invalidieren. `cancel()`
fencet nur den Resolver, bricht jedoch
keinen darunterliegenden Lookup oder Transport ab.

Der Resolver akzeptiert für IDs nur ASCII-Buchstaben, Ziffern, `_` und `-`,
für VOD/Episoden nur die expliziten Formate `mp4`, `mkv`, `avi`, `m3u8`,
`ts`, `mov`, `webm`; Live verwendet `ts`. Fehlende oder andere Formate
scheitern bewusst, statt das ältere `mp4`-Fallback still zu übernehmen.
Auch die Host-Syntax wird konservativ geprüft. Diese Grenzen sind keine
Aussage über Provider- oder TV-Unterstützung und können gültige Providerdaten
ablehnen. Die erfolgreiche Antwort enthält eine **kurzlebige**
credentialhaltige `url` für den bestehenden Session-Vertrag; sie darf nur
an den ausdrücklich gewählten Playback-Aufruf übergeben werden, nie in
Cache, Logs, Fehler, Diagnostik oder persistente Daten. Der Resolver speichert
keine solche URL. JavaScript-Strings und vom Aufrufer gehaltene Kopien sind
nicht sicher löschbar.

**Integrationsgrenze:** Der vorhandene SourceAdapter verwirft Providerformat
und Episoden-Playbackmetadaten und bietet noch keinen authentifizierenden
`lookup.get`-Vertrag. Die Tests injizieren ausschließlich synthetische,
vertraute Lookup-Antworten; sie beweisen keine sichere reale Auflösung.
Vor App-Anbindung muss eine separat überprüfte Lookup-Implementierung die
Zugehörigkeit von Titel/Episode zur aktuellen Quelle und Generation
nachweisen und die nicht geheimen Formate zuverlässig bereitstellen. Ebenso
muss der Aufrufer nach asynchroner Bestätigung seine eigene Play-Intention
und den aktuellen Scope prüfen, bevor `Session.select` den URL-haltigen
Eintrag erhält. Die bestehende Playback-Session hält den Eintrag im RAM;
deren Lebenszyklus und Resume-/Log-Isolation müssen vor Integration separat
geprüft werden. 8.4a.3 behandelt Transport-Timeout/Abbruch getrennt.
Keine echte API, kein echtes AVPlay oder Gerätetest; F12 bleibt Blocker.

### 8.4a.3 Isolierter Transport-Lifecycle

[`xtream-transport-lifecycle.js`](../js/xtream-transport-lifecycle.js)
implementiert die injizierte `request(action, params, secret, callback)`-Naht
des SourceAdapters. Die ausschließlich im Hosttest injizierte Factory muss
ein noch nicht gesendetes, bereits konfiguriertes XHR-ähnliches Objekt
zurückgeben; Timer und Factory sind ebenfalls injiziert. Es gibt weder echte
XHR-Erzeugung noch Endpoint-/Credential-Konfiguration oder App-Anbindung.
Bis zu sechs Aufrufe sind parallel zugelassen, ohne Warteschlange oder Retry.
Der Rückgabewert erlaubt `cancel()`, `cancelAll()` arbeitet auf einem Snapshot.
Timeout und Cancel verlangen `abort()`, melden aber erst nach `loadend` einen
festen Fehler an den Adapter. Ohne dieses Ereignis bleiben beide Slots
absichtlich belegt; auch ein geworfenes `send()` oder `abort()` beweist kein
Transportende. Ist sicher noch kein `send()` erfolgt, kann lokal beendet
werden. Ein vor `loadend` ausgelöster Timeout oder Cancel verwirft auch eine
bereits gemeldete `load`-Antwort. Ungültig konfigurierte Limits scheitern
geschlossen. Doppelte und späte Events sind begrenzt; Fehler enthalten keine
Anfrage, Antwort oder Exception. Die JSON-Vollantwort ist nicht größen-
begrenzt; dieses Hostmodell ist keine RAM- oder Netzwerkgrenze.

Die aktuelle App verwendet `fetch`, nicht diesen Vertrag. Der
[XHR-Standard](https://xhr.spec.whatwg.org/#event-xhr-loadend) beschreibt
`loadend` nach `load`, `error`, `abort` oder `timeout`; ein `abort()`-Aufruf
allein ist kein bestätigtes Ende. Die
[versionierte TV-4.0-W3C-Referenz](https://samsungtizenos.com/docs/web/api/4.0.0/w3c_api/w3c_api_tv/)
wurde nur über einen Suchindex gefunden, nicht direkt abgerufen. ES5 und
Host-Mocks beweisen weder die Verfügbarkeit noch Eventreihenfolge, CORS,
Timeout oder physisches Netzwerkende auf dem Zielgerät. Eine fehlende
Endebestätigung erfordert bewusstes, gesondert geprüftes Recovery, niemals
einen Slot-Reset auf Verdacht.

Für eine spätere separat genehmigte Integration: authentifizierten XHR-Aufbau
und URL-Maskierung prüfen, vor dem Senden konfigurieren und die Instanz an
die Factory übergeben; zuerst Adapter-Epoche invalidieren, danach nur die
zugehörigen Transport-Handles abbrechen. `cancelAll()` ist kein automatisch
an Adapter-Logout/Quellwechsel gebundener Mechanismus; Reentranz und
bereichsbezogene Eigentümerschaft sind vor UI-Anbindung zu entwerfen.
Der Adapter gibt Transportdetails derzeit nur als `XTREAM_PROVIDER_ERROR`
weiter; ein nach Timeout fehlendes `loadend` verzögert auch seine
Fehlermeldung. Der autoritative Play-Lookup und die gültige Zuordnung von
Episoden/Formaten bleiben ebenso offen wie echte Plattform- und TV-Tests.
Keine Änderungen an App, Schema oder Manifest; F12 blockiert Migration und
Release weiterhin.

### 8.4a.4a Host-Controller und App-Integrationsgrenze

[`js/xtream-source-controller.js`](../js/xtream-source-controller.js)
komponiert Adapter-, Bridge-, Resolver-, Lifecycle- und RAM-Credential-
Verträge über injizierte Abhängigkeiten. Er bietet Connect, begrenzte
Bridge-Seiten, gezielten Refresh, Serienfolgen, explizite Play-Auflösung,
Quellwechsel, Cancel und Logout. Der Adapter hält zurückgegebene
Transport-Handles pro Operation; Invalidierung fence't zuerst Ergebnisse,
fordert dann Abort an und meldet die logische Operation stale/cancelled.
Physische Slots bleiben bis zum Transport-Terminalereignis belegt. Ein
erfolgreicher Scope-Refresh invalidiert konkurrierende Folgen-Lookups vor dem
Generationstausch und verwirft deren Metadaten.

Der Play-Lookup sucht Live/VOD-Titel ausschließlich im vollständigen
generationgebundenen Adapterbestand. Episoden sind nur nach erfolgreichem
on-demand `listEpisodes`-Ergebnis aus derselben Series-ID und Generation
auflösbar; Provider-ID und Format stammen aus diesem validierten Bestand,
nicht aus einem UI-Aufrufer. Fehlende, mehrdeutige oder falsche Parent-
Zuordnung schlägt geschlossen fehl. Die Playback-Session wird von bloßer
Navigation und Refresh nicht ausgewählt oder gestoppt; der Hosttest selektiert
erst das ausdrücklich zurückgegebene Play-Ergebnis. Bestehende
76.080-Titel-Bridge-/Suchregression bleibt separat und unverändert.

**Keine App-/WGT-Anbindung in diesem Schritt:** `index.html` lädt die
Xtream-Prototypen derzeit nicht; die Release-Allowlist enthält sie ebenfalls
nicht. Ein deaktivierter Branch alleine wäre nicht reversibel, wenn seine
Script-Dateien in das Paket aufgenommen und die Allowlist dafür geöffnet
würden. Zusätzlich ist der App-Renderer an Katalog-, Such-, Serien-,
Focus-/Restore- und Playback-State gebunden; Bridge-Snapshots passen nicht
direkt in `applySnapshot`, und Legacy-Xtream stellt bereits URL-haltige
Einträge für `renderMemory`/`play` bereit. Ein UI-Schalter würde daher noch
keine sichere Adapter-Ansicht oder Play-Auflösung beweisen. Kleinster nächster
Integrationsschritt ist ein separater Review-Entwurf für einen
standardmäßig abgeschalteten App-seitigen Renderer-Adapter, zunächst nur
synthetische Kategorien/Titel/Seiten und Remote-Fokus, ohne Play- oder
Quellwechsel; erst nach Review kann eine gezielte Script-Allowlist-Änderung
erwogen werden. Dieser Schritt enthält keinen solchen Schalter und ändert
weder `index.html` noch `app.js`, Paket-Allowlist, M3U- oder Legacy-Xtream-
Pfad.

### 8.4a.4b Bewertung: App-Renderer-Patch noch nicht sicher klein

Der angefragte Live-only-App-Patch wird in diesem Schritt **nicht** umgesetzt.
Das ist kein pauschaler technischer Ausschluss: Die aktuelle Codebasis zeigt
konkrete Verträge, die ein isolierter Testschalter allein nicht erfüllt:

* `app.js:546-568` routet nicht-lokale Ansichten nach `renderMemory()`.
  Dieser erzeugt Gruppen, Seitenanker und Auswahl aus `state.entries` über
  `StreamXListData.session`; `PageBridge.load()` liefert dagegen bereits
  begrenzte Gruppen-/Titel-Fenster und eigene Cursor/Anker. Direktes Übergeben
  an `applySnapshot()` (`app.js:451-480`) würde zusätzlich Katalog-, Serien-,
  Such-, Auswahl- und Published-View-Zustand ändern, den die Live-only-
  Bridge-Antwort nicht bereitstellt.
* Gruppen-OK mutiert die gemeinsame Navigation in `groupButton()`
  (`app.js:437-445`); die Pager-Buttons rufen `navigatePage()` auf
  (`app.js:1121`, Bindings bei `1149-1150`). Ein Bridge-View braucht eigene
  Gruppen- und Titelanker, Fokuswiederherstellung und stale-Request-Fencing.
  Aktuelles `Back`-Routing (`app.js:1278-1289`) kennt keinen separaten
  Xtream-Test-View-Stack. Ein Zweig allein bei `render()` wäre deshalb kein
  vollständiger, sicher rückkehrbarer View.
* Item-Klicks gehen über `itemButton()` zu `play()` (`app.js:432-435`,
  `app.js:723`). Ein Bridge-Titel hat absichtlich keine URL; ihn als
  gewöhnlichen Live-Eintrag durchzureichen könnte die bestehende
  Playback-Session mit unvollständiger Quelle verändern. Für den hier
  geforderten Kategorien-/Titelversuch müsste Play sichtbar und explizit
  gesperrt bleiben, bis App-seitige Absicht und Play-Auflösung verbunden
  reviewed sind.
* Legacy `startXtream()` ersetzt nach erfolgreichem Fetch State und Playback
  (`app.js:1032-1050`), während Settings/Back/Logout und Fokus-Restore eigene
  Regeln haben. Ein separat injizierter Host-Controller ist im aktuellen
  `app.js` nicht vorhanden; eine neue versteckte globale Konfiguration,
  deren Herkunft/Lifecycle nicht definiert ist, wäre nicht sicherer als ein
  minimaler sauberer Test-Seam.
* Ein Runtime-Script-Set müsste Credential-Session, SourceAdapter,
  PageBridge, PlayResolver, TransportLifecycle und Controller in
  Abhängigkeitsreihenfolge einbinden. `index.html` führt aktuell nur die
  freigegebene Legacy-Reihenfolge bis `app.js` (`index.html:165-184`);
  `prepare-release.js:5,19-22` verwirft nicht gelistete Assets, und
  `tests/app-data.test.js` vergleicht die Script-Reihenfolge exakt.
  `tests/release-package.test.js` prüft außerdem das gestagte Dateiset.
  Alle Änderungen an HTML, Allowlist und Host-Fixtures wären nötig, aber
  würden für sich noch keinen echten Fokus-/Back-/Logout-Vertrag herstellen.

**Kleinster sicherer Folgeschritt:** zuerst ein isolierter App-View-Adapter
mit ausschließlich synthetischen Live-Gruppen/Titeln und dem vorhandenen
virtuellen Renderer entwerfen. Der Testschalter muss standardmäßig `false`
sein und ausschließlich in Hosttests samt explizit injizierter RAM-Session
und Fake-Transport eingeschaltet werden; kein produktiver Netzwerkaufbau.
Der View-Adapter besitzt einen eigenen Request-Token, Cursorzustand und
Fokus-Snapshot; Back/Disable invalidieren den Token und stellen Fokus auf
eine weiterhin gültige Kontrolle wieder her. Titel bleiben sichtbar, aber
Play/OK ist mit klarer Teststatusmeldung deaktiviert. M3U und Legacy-Xtream
laufen unverändert durch die bisherige `render()`-Verzweigung.

Nur wenn dieser synthetische View unabhängig die Off/On-Parität, Gruppen-/
Seitennavigation, Back, stale Antworten, Fehler, laufendes Playback und
Fokuswechsel belegt, folgt ein separater Review-Schritt für Script-
Einbindung und Release-Allowlist. Erst danach kann geprüft werden, ob die
Controller-Credentials und Xtream-Refresh-/Logout-Lifecycle-Events ohne
Mischung mit `state.xtream` sicher anbindbar sind. Für den aktuellen Auftrag
bleiben `index.html`, `app.js`, `scripts/prepare-release.js` und die
Legacy-Pfade daher unverändert.

### 8.4a.4c Isolierter Live-Test-View

`js/xtream-live-test-view.js` ist ein standardmäßig deaktivierter Hostvertrag,
kein App-Einstieg. `create` erhält Bridge, Source-Snapshot, Dokument, separaten
Listen-Container, Status- und Rückfallkontrolle sowie `StreamXVirtualList`
explizit injiziert. Nur `enabled: true` erlaubt `enter()`. `selectGroup`,
`next`, `previous`, `groupsNext` und `groupsPrevious` nutzen eigene
Bridge-Anker; sie ändern weder App-State noch laufende Playback-Session.
Zeilen verwenden den tatsächlichen recycelnden Renderer, sind auf 50 Titel
begrenzt und sperren Aktivierung ausdrücklich. Vollständigkeit und Fehler
werden ohne Provider-Fehlertext angezeigt. Bei leerem Fenster wird Fokus im
eigenen Container geparkt; Back/Disable invalidieren laufende Antworten und
stellen, sofern der View Fokus besitzt, eine noch nutzbare Ursprungskontrolle
oder den injizierten Rückfall wieder her.

Der Hosttest verwendet die echte PageBridge, den echten VirtualList-Renderer,
das bestehende App-/DOM-/AVPlay-Modell und synthetische Source-Antworten.
Er prüft 49/50/51, Gruppen- und Seitenwechsel, partielle Daten, Scope-Wechsel,
späte/doppelte/fehlende Antworten, Fokus und laufende Legacy-Wiedergabe.
Dies ist **keine** App-Integration: Gruppensteuerung und Back werden im
Hosttest explizit über Methoden aufgerufen, nicht über die App-Fernbedienung.
Auch fehlen produktive Lifecycle-/Transport-Anbindung, DOM-Sichtbarkeit und
Focus-Ownership bei App-Modals sowie ein echter Geräte- und Browsertest.
Die Source muss Scope-Änderungen in ihrem Snapshot veröffentlichen; ohne
Callback bleibt die Ansicht beim Laden, bis sie verlassen wird. Fehler
löschen keine zuvor angezeigten gültigen Daten.

Nächster separat zu prüfender Schritt ist ein isolierter App-Seam für
Gruppensteuerung, Back, Modal-/Fokusbesitz und explizite Abmeldung, bevor
irgendein Produktionsschalter oder Script-/Allowlist-Eintrag folgt. Keine
KeyManager-, Netzwerk-, Schema-, Manifest- oder Playback-Integration wurde
hinzugefügt; F12 bleibt Release-/Migrationsblocker.

### 8.4a.4d App-Host-Seam für synthetische Live-Testansicht

`index.html` lädt PageBridge und Live-Test-View nach `virtual-list`; beide
Dateien sind Teil der expliziten Paket-Allowlist. Der zusätzliche DOM-Bereich
und Einstieg sind verborgen. `app.js` bindet sie nur ein, wenn der nicht
gesetzte Standard-Schalter `window.__STREAMX_LIVE_TEST_SWITCH__` explizit
`enabled: true` sowie injizierte Source und Bridge enthält. Der Hosttest ist
derzeit der einzige Aufrufer, der diese synthetischen Objekte setzt. Ohne
diese Konfiguration bleiben Open-Button, View und Navigation deaktiviert;
Legacy-M3U-/Xtream-Renderer-Verzweigung bleibt unangetastet.

Im aktivierten Hostmodell gibt es getrennte Gruppen-/Titeldom-Container,
Ankerseiten und Fokus; Remote-Pfeile navigieren im Test-View, TV-Back schließt
ihn und gibt Fokus an den Eintrag zurück. Der Eintritt ist bei Settings-,
Fehler-, Operations- und VOD-Modals gesperrt. Aktive Live-Wiedergabe bleibt
beim Öffnen, bei Seitennavigation, blockiertem Titel-OK und Back unverändert.
Gruppen- und Titelbereiche zeigen nur synthetische Testdaten; Play bleibt
explizit gesperrt.

Neue Hostregressionen üben den Schalter an/aus, den realen app.js-Click- und
Remote-Back-Pfad, gruppen- und titelseitige Navigation, 49/50/51-Grenzen,
Fokus, Default-M3U-Pfad sowie unveränderte AVPlay-Modell-Aufrufe. Sie sind
kein Nachweis für TV-Remote-Ereignisse, echte AVPlay-Session-Sicherheit,
Browser-Layout oder Plattformschutz. Keine echte Xtream-Verbindung,
KeyManager-, Credential-, Schema-, Privileg- oder Manifestintegration;
F12 bleibt Release-/Migrationsblocker.

### 8.4a.4e App-Host-Controller mit synthetischem Transport

Die gebündelten Controller-Abhängigkeiten werden in Scriptreihenfolge und
Paket-Allowlist aufgenommen. Nur der explizite, standardmäßig fehlende
Hostschalter mit injizierter Credential-Session und `createRequest` erzeugt
den Controller; es gibt keinen automatischen Netzwerk-Fallback. Der Host
liefert ausschließlich synthetische XHR-ähnliche Objekte. Connect startet
erst beim Öffnen, Bridge- und Adapter-Seiten sind auf 50 begrenzt; Play bleibt
gesperrt. Abbrechen, Abmelden und Back invalidieren View-Callbacks vor der
Controller-Invalidierung. Ein angefordertes Abort bestätigt keinen Transport-
Abschluss: Slots bleiben bis zum terminalen Ereignis belegt.

Ein erfolgreicher Live-Refresh veröffentlicht eine neue Generation und
übernimmt die zuletzt navigierte Gruppe/Seite bestmöglich; Fehler oder Timeout
erhalten die bisherige gültige Seite. Der Browser-Harness benutzt den echten
App-Controller mit synthetischem Transport und AVPlay-Stub, nicht den Legacy-
Xtream-Transport; keine privaten Daten oder produktiven Credentials werden
verwendet. Er prüft Seiten, Fokus, Refresh, Cancel, Logout, Back und verspätete
Antworten. Die bestehenden 76.080-Titel-Hostregressionen bleiben erhalten.
Der neue Chrome-Lifecycle-Lauf ist lokal noch nicht erfolgreich bestätigt:
ein Re-Entry/Fokus-Check schlug fehl; der anschließend angepasste Harness
wurde noch nicht erneut ausgeführt. Die entsprechenden Controller-/Fokus-
Fälle sind zusätzlich im Hostmodell geprüft. Dies belegt weder TV-Performance
noch echtes Netzwerk, natives AVPlay oder Tizen-Fernbedienung. Keine Schema-,
Manifest-, KeyManager- oder Playback-Änderung; Geräteprüfung und F12 bleiben
offen.

Die doppelte Abmeldung startet keine zweite Controller-Operation, solange die
erste noch nicht abgeschlossen ist. Auch nach Back und erneutem Öffnen bleibt
die ausstehende Abmeldung gesperrt; ihre verspätete Antwort darf die neue
Ansicht nicht überschreiben.

Lokale Prüflücken, ohne nachträgliche Erfolgsaussage:

* `TMPDIR="$PWD/.streamx-check-scratch" /usr/bin/google-chrome --headless=new --disable-gpu --no-first-run --disable-background-networking --disable-extensions --user-data-dir="$PWD/.streamx-check-scratch/probe" --dump-dom about:blank`
  scheiterte mit `FATAL:chrome/browser/process_singleton_posix.cc:315] Socket path too long: /home/runner/work/streamx-tizen/streamx-tizen/.streamx-check-scratch/com.google.Chrome.wYoDgf/SingletonSocket.`
  Das war ein Pfadlängenfehler, kein nachgewiesener Sandboxfehler.
* Der spätere Harness-Aufruf `TMPDIR="$PWD" node scripts/check-player-settings.js /usr/bin/google-chrome`
  startete Chrome mit Sandbox, scheiterte aber vor der letzten Korrektur an
  `AssertionError [ERR_ASSERTION]: LOADING_FOCUS_ROOT`; der aktuelle Stand
  wurde nicht erneut im Browser geprüft.
* `node --test tests/release-package.test.js` wurde nicht ausgeführt; die Tests
  benötigen einen externen temporären Stagingpfad. Daher liegt für diesen
  Einzelaufruf keine Fehlermeldung vor und es wird kein Bestehen behauptet.

### 8.4a.4f Synthetische Live-Testwiedergabe

Im weiterhin standardmäßig deaktivierten Host-Testview löst ausschließlich
eine bewusste Titelaktivierung eine vollständige Live-Seite über den
Controller und dessen autoritativen Lookup/PlayResolver auf. View, Fokus,
Quelle, Epoche und Generation müssen beim Ergebnis weiterhin stimmen;
Refresh, Abbruch, Logout, Back und Seitenwechsel sperren alte Antworten.
Die bestehende AVPlay-Session verwaltet auch diese Wiedergabe. Der View
verwendet keine Legacy-Senderanker und ändert nicht die Bibliotheksauswahl.
Refresh und Back stimmen laufende Wiedergabe nicht neu ab; Logout stoppt
eine laufende Testwiedergabe. Bei Fehlern erscheinen nur feste Meldungen.
Ein unvollständiger Scope darf nicht abgespielt werden.

Der Chrome-Harness verwendet ausschließlich synthetischen XHR und einen
AVPlay-Stub; er prüft Senderwechsel, Fokus, Refresh, Quellwechsel, Fehler,
Logout und das Ausbleiben synthetischer Credentials in DOM, Protokoll und
beobachteten Speicher-Schreibvorgängen. Die temporäre Playback-URL bleibt
für die laufende Session im RAM; JavaScript-Strings können nicht sicher
gelöscht werden. Legacy-Overlay-Senderlisten und Zapping sind für den
Testbestand nicht angebunden. Keine echte Provider-, KeyManager-, Schema-
oder Manifestintegration. F12 und echte TV-/AVPlay-Prüfung bleiben offen.

### 8.4b.1 Synthetische Film-/VOD-Testwiedergabe

Der default-off Xtream-Hosttest kann neben Live auch VOD-Kategorien und
begrenzt gepufferte Titelseiten im selben isolierten View anzeigen. Ein
expliziter Filmstart verlangt den generationstreuen Lookup und den
PlayResolver; nur freigegebene Containerformate werden an die bestehende
Playback-Session übergeben. Die bestehende VOD-Steuerung bleibt zuständig für
Fortschritt und FF/RW. Während Filmwiedergabe wird der Testview ausgeblendet,
damit die Steuerung erreichbar bleibt; Back zeigt den Filmview mit Fokus auf
dem zuletzt aktivierten Titel wieder. Refresh tauscht nur den Katalogbereich
aus und stimmt Wiedergabe nicht neu ab. Stale Source-/Generationsantworten
bleiben gesperrt.

Der Host-Chrome-Test verwendet synthetische Xtream-XHR-Antworten und einen
AVPlay-Stub, einschließlich 51 Kategorien, 53 Filme, Format-Normalisierung,
explizitem Play, 15-Sekunden-Vorwärtssuche, Refresh und Rückkehr per Back.
Keine echte Anbieter-, KeyManager-, Schema- oder Manifestintegration.
Episoden/Serien bleiben separat. Die temporäre URL mit Credentials existiert
zur Wiedergabe im RAM; JavaScript-Strings können nicht sicher gelöscht werden.
CodeQL-Testdetektor prüft synthetische Credential-Pfade mit geparstem URL-
Hostname statt Host-Teilstrings; Testmeldungen prüfen weiterhin die
Zugangsdaten selbst. Tizen-/AVPlay-Verhalten bleibt unbewiesen; F12 bleibt
Freigabeblocker.

### 8.4b.2 Synthetische Serien im Testview

Der default-off Hostview zeigt Serienkategorien und Titelseiten. Erst die
explizite Serienauswahl lädt `get_series_info`; die Staffeln erscheinen als
Gruppen, ihre Episoden als Titelfenster mit höchstens 50 Einträgen. Stabile
Staffel- und Episodenkennungen enthalten Quellen- und Serienkontext. Back
stellt die Serienseite und den Serienfokus wieder her; Back oder Stop nach
der Testwiedergabe kehrt zur Episode zurück. Nur vollständige Antworten
liefern abspielbare Episoden; Fehler und partielle Antworten bleiben sichtbar
und lösen keine Wiedergabe aus. Ein explizites Play benötigt den
generationstreuen Lookup samt Serienkontext und ein freigegebenes Format.
Refresh ersetzt den Serienbereich und verlässt die Detailansicht, ohne die
laufende Wiedergabe neu abzustimmen. Abbruch, Logout und Quellwechsel sperren
verspätete Ergebnisse.

Die Seitengrenze begrenzt nur UI-Fenster, nicht die bereits dekodierte
Providerantwort: `get_series_info` wird vollständig empfangen und bis zur
bestehenden Datensatz-/logischen Bytegrenze im RAM verarbeitet; es gibt keine
erfundene Providerpagination oder garantierte Peak-RAM-Grenze. Erneutes Laden
derselben Serie ersetzt deren Lookupbestand statt die Kosten zu akkumulieren.
Alter Bestand und neuer Kandidat müssen währenddessen gemeinsam innerhalb der
logischen Grenzen bleiben; sonst bleibt der alte Bestand erhalten.
Nur synthetischer XHR und AVPlay-Stub im Host; keine echte Anbieter-,
KeyManager-, Schema- oder Manifestintegration. Tizen-/AVPlay-Geräteprüfung
und F12 bleiben offen. JavaScript-Strings können nicht sicher gelöscht werden.

### 8.4b.3 Titelsuche und Such-Back im Testview

Der weiterhin standardmäßig deaktivierte Host-Testview durchsucht den aktuellen
RAM-Titelbestand je gewähltem Bereich gruppenübergreifend. Die vorhandene
PageBridge liefert generationsgebundene Anker und höchstens 50 sichtbare
Ergebnisse pro Seite. Unvollständige Bereiche bleiben als unvollständig
gekennzeichnet und nicht abspielbar; Laden, Fehler, veraltete Quelle und
vollständig leere Ergebnisse werden getrennt angezeigt. Die Suche umfasst
Serientitel, nicht alle Episoden; Seriendetails werden erst bei Auswahl geladen.
Explizites Play nutzt den bestehenden Lookup und die Playback-Session. Back
aus einer fokussierten Ergebniszeile führt zur aktuellen Suchkategorie und
behält Suchtext und Wiedergabe; andere Back-Wege bleiben unverändert.

Die Bridge baut ihren Bereichsindex aus dem RAM-Bestand und filtert diesen
für jede Suchseite synchron; die UI-Seitengrenze ist keine Grenze für
temporäre Trefferlisten oder Peak-RAM und kein Nachweis für TV-Reaktionszeit.
Hosttests mit 76.080 synthetischen Titeln und Chrome mit synthetischem XHR
und AVPlay-Stub ersetzen keine Prüfung von Tastatur/IME, Fokus, Speicher,
XHR oder AVPlay auf dem Tizen-4.0-Gerät. Keine echte Provider-, KeyManager-,
Schema- oder Manifestintegration; F12 bleibt Release-/Migrationsblocker.

### 8.4c.1a Isolierter Journal-/Fencing-Vertrag

[`credential-journal-prototype.js`](../tests/helpers/credential-journal-prototype.js)
ist ausschließlich ein Hostmodell, weder App- noch KeyManager-Adapter. Es
erwartet eine explizit injizierte Capability mit allen fünf Zusicherungen:
atomares dauerhaftes Journal-CAS, Markerintegrität, Dispatch-Fencing,
nachweisbares terminales Seal und atomar gegen Änderungen geschützten Restore.
Ein Boolescher Mocknachweis ist keine Gerätefähigkeit. Ohne jede einzelne
Zusicherung sind Save, Delete und Restore gesperrt; RAM-only ist eine explizite
separate Wahl. Ein fehlender oder fehlerhafter Marker wird nicht initialisiert.
Der Marker enthält ausschließlich Version, monotone Generation, Vorgangsart
und Zustand, keine Zugangsdaten. Save/Delete brauchen jeweils Zustimmung.

Vor Dispatch wird der `pending`-Marker per CAS bestätigt. Nach Neustart oder
unbestätigter Antwort bleibt er gesperrt, bis `seal` für genau diesen Vorgang
ein terminales Ergebnis liefert und zugleich jede spätere Wirkung dieses
Vorgangs dauerhaft ausschließt. Ein Fehler sperrt Restore und Save; ein
erneutes Delete erfordert Zustimmung und eine neue Generation. Nur bestätigter
Save beziehungsweise Delete wird final markiert. Veraltete Generationen und
konkurrierende CAS-Aufrufe werden verworfen. Restore ist explizit und verlangt
einen konsistenten `saved`-Marker und die atomare Bindung an den zugehörigen
Credential-Bestand; das Journal allein beweist weder Inhalt noch Transportende.
Bei ungewisser CAS-Bestätigung bleibt die aufrufende Operation gesperrt und
der dauerhafte Zustand muss vor weiteren Schritten erneut geprüft werden.
Die Hosttests teilen einen simuliert dauerhaften Speicher zwischen Instanzen
und simulieren Abstürze und verspätete Abschlüsse unter den angenommenen
Backendgarantien, nicht echte Prozess- oder TV-Persistenz. Initialisierung
eines leeren Stores und allgemeine Markerreparatur sind nicht Teil des Vertrags.

Vor einer separat freizugebenden nativen Integration sind mindestens
nachzuweisen: authentische Capability-Prüfung statt bloßer Behauptung,
durables atomares CAS mit Integritätsprüfung und monotoner, nicht zurückrollbarer Generation über
Prozesse und Updates, exclusive Bindung aller Credential-Leser und -Schreiber
an denselben Fence, dauerhaft höchstens ein Dispatch je Generation, terminales
Abfrage-/Seal-Protokoll einschließlich eines
nach Absturz nie wirksam gewordenen Dispatches, keine spätere Nebenwirkung nach
Seal, atomare konsistente Restore-Lesung sowie dokumentierte Rechte,
Signaturidentität, Speicher-/Quota- und Firmware-Lebenszyklen. Solange dies
nicht belegt ist, kein automatisches Restore oder Persistenzversprechen.
Keine echten Provideraufrufe, keine App-/Manifest-/Schemaänderung; F12 bleibt
Release-/Migrationsblocker. JavaScript-Strings sind nicht sicher löschbar.

### 8.4c.1b Native Machbarkeit und RAM-only Host-Login

Geprüft wurden Samsungs versionierte [TV-Tizen-4.0-KeyManager-Referenz](https://github.com/Samsung/tizen-docs/blob/d2b660d2c0b2fb13bd6eba1b6b549ea6eb801241/docs/application/web/api/4.0/device_api/tv/tizen/keymanager.html),
der versionierte [IndexedDB-Leitfaden](https://github.com/Samsung/tizen-docs/blob/d2b660d2c0b2fb13bd6eba1b6b549ea6eb801241/docs/application/web/guides/w3c/storage/indexdb.md)
und die vorhandenen Settings-/Katalogverträge. Die Referenzen belegen
KeyManager-Methoden `saveData`, `getData`, `removeData` und Alias-Abfragen;
der Tizen-4.0-Eintrag nennt `saveData`-Callbacks und synchrone Lese-/Lösch-
Aufrufe. IndexedDB beschreibt `READ_WRITE`-Transaktionen und CRUD innerhalb
einer Datenbank. Das sind API-Oberflächen, keine Belege für die nachstehenden
stärkeren Journalgarantien oder deren Verhalten auf dem konkreten Fernseher.

| Benötigte Garantie | Befund für Tizen 4.0 / vorhandene App |
| --- | --- |
| Atomare Marker, CAS und monotone Generation | **Nicht nachgewiesen.** KeyManager dokumentiert kein Compare-and-swap oder Journal-Transaktionsprotokoll. IndexedDB dokumentiert Transaktionen innerhalb der Datenbank; die App nutzt diese für Katalog-/`appState`-Verträge (`catalog-repository.js`), nicht als atomare gemeinsame Transaktion mit KeyManager. |
| Markerintegrität und Schutz gegen Rollback | **Nicht nachgewiesen.** Die KeyManager-Referenz beschreibt ein sicheres Repository, aber keine kryptografische Markerprüfung, monotone nicht-zurückrollbare Generation oder Rollback-Erkennung. IndexedDB stellt dafür im bestehenden Vertrag keine Credential-Integritäts-API bereit. |
| Konkurrenz mehrerer Instanzen / Dispatch-Fencing | **Nicht nachgewiesen.** Die dokumentierten KeyManager-Aufrufe bieten keine dokumentierte Sperre, Generation-Fence oder Exactly-once-Dispatch-Garantie. Der vorhandene IDB-Sync-Lease schützt den Katalog-Sync-Vertrag und beweist keine Sperre über KeyManager-Zugriffe und Transportoperationen hinweg. |
| Terminales Seal, das spätere Wirkung ausschließt | **Nicht nachgewiesen.** KeyManager-Callbacks bestätigen den jeweiligen API-Aufruf, nicht den Zustand oder das endgültige Ende eines Xtream-/XHR-Transports. Es gibt keine dokumentierte gemeinsame Seal-/Abfrage-API für einen vorangegangenen Dispatch. |
| Prozessneustart und atomare Reconciliation/Restore | **Nicht nachgewiesen.** KeyManager beschreibt Speichern und Abrufen, legt aber keine Crash-Grenzen, Update-/Neustart-Dauerhaftigkeit oder atomare Kopplung eines bestätigten Markers an Credentials fest. IndexedDB-Prozess-/Quota-/Geräteverhalten ist ebenfalls kein Beleg für Cross-Store-Reconciliation. |

Der bestehende App-Vertrag speichert Playlist-Einstellungen und unabhängige
Resume-Daten separat; Katalog-/`appState`-Schreibvorgänge sind keine
Credential-Journale. Die Legacy-Xtream-Einstellungen und ihr bestehender
Ladepfad wurden nicht umgeleitet. Mangels Nachweis ist native Persistenz,
automatisches Restore und der 8.4c.1a-Journalvertrag für die Plattform
gesperrt; es wird kein weiterer Journal-Prototyp eingeführt.

Nur der weiterhin standardmäßig deaktivierte Host-Testview hat jetzt einen
expliziten RAM-only Login. Er wird ausschließlich mit `enabled`,
`ramOnlyLogin` und dem injizierten `synthetic`-Transport aktiviert, erzeugt
eine frische Credential-Session ohne Provider, verlangt eine manuelle
Anmeldung und wählt ausdrücklich den Session-Modus. Persistenz-Capability
muss `false` sein; kein Save-/Restore-/KeyManager-/IDB-/localStorage-Pfad
wird aufgerufen. Abmeldung invalidiert die Session und fordert beim nächsten
Eintritt eine neue Eingabe; Prozessstart stellt nichts wieder her. Der
synthetische Transport ist Hosttest-Injektion, kein Produktions- oder
Providertransport. Das Kennzeichen ist keine native Sicherheitsprüfung.
RAM-only begrenzt Persistenz, verspricht aber keine sichere Löschung von
JavaScript-Strings oder Kopien. Manifest, Schema, Privilegien und
M3U-Standardpfade bleiben unverändert.

### 8.4d.1a Redirect-Machbarkeit auf Tizen 4.0

Für API-Aufrufe gibt es eine dokumentierte, präventive Browser-Option:
Samsungs [Web-Engine-Tabelle](https://developer.samsung.com/smarttv/develop/specifications/web-engine-specifications.html)
ordnet 2018 Tizen 4.0 WebEngine M56 zu und listet Fetch API als verfügbar;
die [MDN-Kompatibilitätsangabe für `Request.redirect`](https://developer.mozilla.org/en-US/docs/Web/API/Request/redirect)
nennt Chrome 46 als erste unterstützte Version und dokumentiert `follow`,
`error` und `manual`. Das macht Fetch mit
`redirect: "error"` zum kleinsten Kandidaten für spätere isolierte API-
Anfragen: Fetch muss bei einer Redirect-Antwort ablehnen, statt das Ziel
anzufragen. Das ist eine dokumentationsbasierte Kompatibilitätseinschätzung,
kein Test des Samsung-Tizen-Builds oder des konkreten TVs.

Der neue `tests/helpers/xtream-fetch-redirect-prototype.js` ist ausschließlich
ein Hosttest-Prototyp. Er setzt `redirect: "error"` und `credentials: "omit"`
und wird mit einem lokalen synthetischen HTTP-Server gegen normale Antwort,
same-origin- und cross-origin-Redirects geprüft. Die Fälle tragen nur
synthetische Query-Zugangsdaten; der Test stellt fest, dass kein Redirect-
Ziel kontaktiert wird. Dies prüft Node.js Fetch, nicht die TV-WebEngine und
weder CORS-/Timeout-/Abort-Lifecycle noch eine produktionsreife API.
[`XMLHttpRequest.responseURL`](https://developer.mozilla.org/en-US/docs/Web/API/XMLHttpRequest/responseURL)
bleibt ein nachträglicher Befund nach Redirects und `redirect: "manual"` ist
keine verwendbare Inspektionslösung für Cross-Origin-Antworten. Die
bestehenden Legacy-`fetch`-/XHR-Pfade wurden nicht umgeleitet oder geändert;
sie besitzen weiterhin keine hier nachgewiesene präventive Redirect-Sperre.
`credentials: "omit"` schließt Fetch-Cookies/HTTP-Authentifizierung aus,
ersetzt aber keine Prüfung der URL: Xtream-Zugangsdaten als Query-Parameter
werden weiterhin zum initial konfigurierten API-Host gesendet. Beim
Prototyp wird kein Redirect-Ziel kontaktiert, also erhält es diese Anfrage
nicht. CORS-Preflight ist ebenfalls keine Redirect-Prävention.

Playback ist getrennt: `AVPlay.open(url)` erhält eine Medien-URL und
AVPlay lädt sie selbst. Die geprüfte [AVPlay-Referenz](https://developer.samsung.com/smarttv/develop/api-references/samsung-product-api-references/avplay-api.html)
beschreibt Streaming-Properties wie `COOKIE` und `USER_AGENT`, aber in der
gesichteten Oberfläche keine Redirect-Policy. Daraus folgt kein Beweis, dass
AVPlay Redirects unterstützt oder ablehnt; HTTP-Downgrade und Verhalten bei
Cross-Origin-Redirects bleiben für AVPlay sowie Playlist-/Segment-URLs
unbekannt. Fetch-Optionen für API-Anfragen kontrollieren diesen Medienpfad
nicht. Query-/Pfad-Credentials werden beim API-Prototyp nicht an ein
Redirect-Ziel weitergegeben, weil der Redirect blockiert wird. Für AVPlay
ist keine entsprechende Weitergabe- oder Redaktionsgarantie belegt; keine
echten Zugangsdaten verwenden.

Vor jeder späteren API-Anbindung ist auf dem autorisierten Tizen-4.0-TV ein
lokaler synthetischer Endpunkt mit 200, 301/302/307, same-origin,
cross-origin und HTTPS-zu-HTTP-Location zu prüfen; der Zielserver muss
Requests zählen. Bestätigen, dass Fetch die Redirect-Fehler ohne Zielrequest
liefert, und Fehlerausgaben auf Secret-Leaks prüfen. Separat AVPlay nur mit
synthetischem Inhalt und beobachtbaren HTTP-/HTTPS-Redirectzielen testen,
einschließlich Downgrade, Cross-Origin-Request und HLS-Playlist-/Segment-
Redirects. Source- und Zielserver sollen Requests, Pfad und Header
protokollieren, um das Verhalten synthetischer Zugangsdaten bei
Cross-Origin-Weitergabe getrennt festzustellen; dabei ausschließlich
Wegwerfwerte verwenden. Vorher ist keine Geräteaktion autorisiert. Bis diese
Nachweise vorliegen, keine echte Providerfreischaltung, kein
Credential-URL-Playback oder AVPlay-Sicherheitsversprechen; F12 bleibt
Release-/Migrationsblocker.

### 8.4d.2b Isolierter Fetch-API-Transportvertrag

`js/xtream-fetch-api-transport.js` adaptiert den bestehenden
`request(action, params, secret, callback)`-Vertrag auf den isolierten
Fetch-Lifecycle. Erlaubt sind nur synthetische Hosts (`localhost`,
Loopback oder `.invalid`), dieselbe konfigurierte Origin und eine feste
Allowlist aus Authentifizierung, sechs Katalogaktionen und
`get_series_info`. HTTPS ist Standard; HTTP ist nur bei expliziter
Testfreigabe zulässig. Query-Werte werden URL-komponentenkodiert. Fehler
werden auf feste Codes reduziert.

Der Controller akzeptiert für Hosttests einen injizierten Transport und kann
die Play-Auflösung vor dem Resolver deaktivieren. Die Regressionen decken
Auth/Katalog, On-Demand-Seriendetails, Refresh ohne Play/Retune, partielle
Providerfehler, Origin-/Portgrenzen, Abbruch, Logout, Quellwechsel und
verspätete Antworten ab; belegte Fetch-Slots bleiben bis zum terminalen
Fetch-/Body-Ergebnis belegt. Es entstehen keine Playback-URLs. Das Modul ist
als Browsermodul und in der Release-Allowlist enthalten, wird aber nicht von
`app.js` ausgewählt oder aktiviert und öffnet keine echte Providerverbindung.
Der Lifecycle liegt ebenfalls als Browsermodul unter
`js/xtream-fetch-lifecycle.js`; Node-Tests verwenden dieselben Module. Keine
Test-Fixtures werden in das Release-Staging aufgenommen.

Der Zeichenlimit-Check läuft nach `response.text()` und begrenzt daher nicht
garantiert den Peak-RAM. Node-/Chrome-Hosttests belegen weder Fetch-
Redirectverhalten noch Lifecycle auf dem Samsung-Tizen-4.0-Build. Vor einer
separat genehmigten Produktintegration müssen Redirect-Fehler, keine
Zielrequests bei Downgrade/Cross-Origin-Weiterleitung und sichere Fehler
weiterhin auf dem autorisierten TV geprüft werden. Keine echte Provider-,
KeyManager-, Manifest-, Schema- oder Playback-Integration ist freigegeben;
F12 bleibt Release-/Migrationsblocker.

### 8.4d.2c.2 Default-off App-Testpfad

Der injizierte Hostschalter wählt ausdrücklich `type: 'xhr'` oder
`type: 'fetch'` bei `synthetic: true`. Fetch verwendet nur die injizierte
Fetch-Funktion und die öffentlichen Fetch-Browsermodule; für jede synthetisch
eingegebene Origin gelten zusammen höchstens sechs aktive Slots. Cancel,
Quellwechsel und Logout melden dem Aufrufer sofort, halten Slots aber bis zum
belegten Fetch- und Body-Ende belegt. Ein Fehler schaltet nicht auf XHR um.
Fetch deaktiviert die Play-Auflösung im Controller und übergibt keinen
Playback-Callback; der frühere synthetische XHR-Testpfad bleibt separat
auswählbar. Beide Zweige bleiben hinter dem default-off Hostschalter, ohne
echte Provider-, Manifest-, Schema- oder KeyManager-Integration.
Chromium-Smokes mit synthetischen Antworten beweisen kein Tizen-4.0- oder
Geräteverhalten.

### 8.4d.2c.3 Chromium-Regressionen

Der installierte Chrome-App-Harness verwendet dafür nur die injizierte
synthetische Fetch-Capability. Er deckt Auth und die sechs Listenaktionen,
`get_series_info`, Live/VOD/Series, 49/50/51 Ergebnisgrenzen über Kategorien
und globale Suche, Such-Back mit Query/Fokus, erfolgreiche/fehlerhafte/
abgelaufene Aktualisierung, Cancel, Logout, Reentry, Quell- und Viewwechsel,
späte Fetch-/Body-Antworten, Slot-Belegung sowie gesperrtes Fetch-Playback ab.
Der getrennte synthetische XHR-Playback-Smoke und unveränderte Legacy/M3U-
Standardpfad bleiben Teil des vollständigen Harness-Laufs. Das ist
Chromium-Hostevidenz, kein TV-/Tizen-Nachweis.

### 8.5a.1 Xtream Chromium-Baseline – erster 2k-Schritt

`node scripts/check-player-settings.js /usr/bin/google-chrome
--fetch-benchmark --count=2000 --runs=3 --output=/tmp/streamx-xtream-2k.json`
führt drei getrennte Chrome-Profile mit einer synthetischen Xtream-Quelle aus.
Der Schalter akzeptiert 2k, 10k, 50k und 76,080 Gesamt-Titel; in diesem ersten
Schritt wird nur 2k ausgeführt, ohne vorherige Optimierung. Das JSON enthält
die Rohdaten sowie p50/max für App-Start, Login-Akzeptanz, erste verwendbare
DOM-Liste, Kategorienwechsel, Suche, Paging, Seriendetails, Aktualisierung
und Eingabe während einer laufenden Aktualisierung. Zusätzlich werden
Anfragen, DOM-Knoten, aktuelle Katalogzahlen, geschätzte
UTF-16-Body-Kopien und verfügbare `performance.memory`-Stichproben erfasst.
Beim Refresh bleiben aktive alte Katalogzahlen neben den neu aufgebauten
synthetischen Body-Größen sichtbar. Die Messung quantifiziert weder echte
Peak-RAM-Belegung noch Browser-Paint, TV-Reaktionszeit oder Tizen-4.0-
Verhalten. Operationszeiten enthalten die Harness-Wartebedingung und zwei
nachfolgende Animation-Frames; Auth-Akzeptanz wird am Start des ersten
Katalogrequests markiert. Während des angehaltenen Refresh-Bodies blieb der
alte Controller-Katalog aktiv, während die sichtbare Ergebnisliste kurz leer
war. Rohdaten werden außerhalb des Repositories im expliziten temporären
Ausgabepfad gehalten.

### 8.5a.2 Xtream Chromium-Baseline – 2k bis 76,080

Für den Größenvergleich wurden 2k, 10k, 50k und 76,080 Gesamt-Titel mit
jeweils drei frischen, nacheinander gestarteten Chrome-Profilen und derselben
Harness-Methode wie 8.5a.1 gemessen. Alle Läufe nutzten dasselbe synthetische
Minimalformat (IDs, Titel und Kategoriezuordnung); es enthält keine Provider-
oder Wiedergabedaten. Die zusätzlichen Metadaten des ersten Fixture-Entwurfs
überschritten bei 50k das unveränderte 2-MiB-Antwortlimit des Fetch-Lifecycles
(einzelne JSON-Antworten waren 4,063,413, 7,607,927 und 5,557,551 Zeichen).
Diese Antworten wurden korrekt fail-closed abgewiesen. Daraufhin wurde nur
das Host-Fixture auf die von der Katalognormalisierung verwendeten Felder
reduziert und **alle vier Größen** erneut gemessen; Produktionslimit und
Produktcode blieben unverändert. Der erste fehlgeschlagene Versuch ist kein
Baseline-Lauf und kein Beleg für einen App-Defekt.

Die folgende Tabelle zeigt p50/max in Millisekunden über jeweils drei Profile.
„DOM-Liste“ ist die Zeit ab Auth-Akzeptanz bis zur ersten sichtbaren nutzbaren
Liste; jede Bedienzeit schließt die Harness-Bedingung und zwei Frames ein.
„Refresh-Eingabe“ ist die Laufzeit des Tastatureintrags während gehaltene
Refresh-Bodies noch ausstanden.

| Gesamt-Titel | App-Start | Login-Akzeptanz | DOM-Liste | Kategorien | Suche | Paging | Seriendetails | Refresh | Refresh-Eingabe |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2,000 | 1,146/1,172 | 4.3/4.5 | 19.5/19.9 | 26.5/28.9 | 32.8/32.9 | 32.7/32.7 | 32.9/32.9 | 16.8/17.1 | 1.4/1.4 |
| 10,000 | 1,214/1,263 | 4.4/4.7 | 33.9/37.0 | 32.0/33.7 | 32.6/32.7 | 32.6/32.7 | 33.0/49.3 | 29.5/31.2 | 1.7/1.9 |
| 50,000 | 1,149/1,177 | 4.2/4.3 | 169.3/170.6 | 39.7/43.6 | 32.5/32.8 | 32.7/32.7 | 66.3/66.4 | 78.9/81.6 | 1.6/1.6 |
| 76,080 | 1,161/1,256 | 4.0/4.1 | 267.3/268.0 | 58.0/58.5 | 32.8/33.0 | 32.9/35.9 | 83.0/112.8 | 101.0/102.3 | 1.6/1.9 |

Alle Profile meldeten die erwarteten Live/Movies/Series-Titelzahlen; das
gerenderte Fenster blieb auf 18 sichtbare Zeilen und die DOM-Größe bei 482
Elementen. Die JSON-Rohmessungen einschließlich Einzelprofilen, Bedienzustand,
Fixture-Body-Zählern und verfügbaren Heap-Stichproben liegen unter
`docs/streamx-xtream-chromium-baseline-8.5a.2.json`. Body-Größen sind
serialisierte Antwortzählungen, `performance.memory` ist eine Stichprobe und
kein Peak-RAM-Nachweis. Diese Ergebnisse sind synthetische Host-Chromium-
Messungen; sie belegen weder Browser-/TV-Leistung noch Tizen-4.0-Verhalten.

Die Refresh-Beobachtung wurde in allen Größen reproduziert: vor Refresh und
solange Fetch-/Body-Antworten gehalten waren, blieben Katalogzahlen, aktuelle
Gruppe und sichtbare Zeilen erhalten. Während der Suchmodus aktiv war, löste
die Eingabe eines nachgestellten Leerzeichens absichtlich die bestehende
`searchCategories(false)`-Transition aus: Suchtrefferseite und Listensnapshot
werden geleert, die Ergebnisliste wird verborgen und die Kategorieauswahl
bleibt fokussiert. Controller-Katalogzahlen blieben dabei unverändert. Nach
Refresh lagen aktualisierte Titel im Snapshot, wurden aber erst nach erneuter
Live-Kategorieauswahl angezeigt. Das beobachtete kurzzeitige „keine sichtbaren
Zeilen“ ist damit eine Such-/Kategorieselection-UI-Transition, kein
Katalogverlust; es wurde keine Produktkorrektur vorgenommen.

### 8.5b.1 Analyse des Fetch-Antwortbudgets (ohne Produktänderung)

Reproduzierbare Analyse: `node --expose-gc
scripts/analyze-xtream-fetch-budget.js > docs/streamx-xtream-fetch-budget-8.5b.1.json`.
Der Hostgenerator verwendet nur synthetische IDs, Namen, Kategorien und
repräsentative Metadaten; keine Provider-/Playback-URLs, Konten oder
Katalogdaten. Für 2k, 10k, 50k und 76,080 Titel werden alle sechs initialen
Katalogaktionen einzeln gemessen: je drei Kategorien- und Titellisten für
Live, VOD und Series. Zusätzlich enthält der Bericht Auth und 51 on-demand
Serienepisoden. Bei Kategorien sind 50 synthetische Gruppen je Typ angesetzt.
Der Titel-Body wird mit minimalen Normalisierungsfeldern und einem getrennten
repräsentativen Metadatenprofil verglichen. UTF-8-Bytes, JSON-Textlänge
(UTF-16-Code-Units), theoretische UTF-16-Bytes und serialisierte normalisierte
Projektionen je Endpoint sind im JSON enthalten. Die Projektion schätzt keine
JavaScript-Objekt-/Index-/Allocator-Kosten.

Der Fetch-Lifecycle setzt standardmäßig `maxResponseChars = 2,097,152`
(2 Mi Code-Units), konfigurierbar bis höchstens 16 Mi Code-Units. Die
Grenzprüfung erfolgt erst **nach** `response.text()` und vor `JSON.parse()`;
damit wird der komplette Body zuerst in einen String aufgelöst. Die
`Content-Length`-Prüfung liegt ebenfalls an diesem späten Punkt. `text.length`
zählt UTF-16-Code-Units, während `Content-Length` ein Bytewert ist; der Code
vergleicht derzeit beide Zahlen gegen denselben Schwellenwert. Das ist bei
Unicode nicht dieselbe Einheit: ein gültiger JSON-Text mit 100 Code-Units und
198 UTF-8-Bytes besteht ohne Header ein Budget von 100, wird mit
`Content-Length: 198` aber abgelehnt. Die Regression
`node --test tests/xtream-fetch-lifecycle.test.js` belegt beide Fälle. Das
2-Mi-Limit ist daher ein Post-read Textbudget, keine Vorab-Download- oder
Peak-RAM-Grenze.

Alle drei Titelaktionen liegen im repräsentativen Modell bei 2k und 10k unter
dem einzelnen 2-Mi-Code-Unit-Limit. Bei 50k sind alle drei Titelantworten
größer als das Budget; auch die minimalen Normalisierungsfelder bleiben
darunter. Bei 76,080 überschreiten sogar die minimalen synthetischen
Titelantworten die Grenze. Die Tabelle zeigt je Titel-Endpoint
`UTF-8-Bytes / JSON-Code-Units`; vollständige Werte einschließlich Retained-
Projektion sowie Kategorie-/Auth-/Episode-Responses stehen im Rohbericht.

| Endpoint-Profil | 2k | 10k | 50k | 76,080 |
| --- | ---: | ---: | ---: | ---: |
| Live, minimale Felder | 63,006 / 57,003 | 320,509 / 290,503 | 1,624,474 / 1,474,471 | 2,483,341 / 2,255,101 |
| Live, typische Metadaten | 177,620 / 171,617 | 896,181 / 866,175 | 4,513,422 / 4,363,419 | 6,884,871 / 6,656,631 |
| VOD, minimale Felder | 64,340 / 58,337 | 327,078 / 297,081 | 1,657,808 / 1,507,805 | 2,534,061 / 2,305,821 |
| VOD, typische Metadaten | 307,795 / 301,125 | 1,543,623 / 1,510,293 | 7,741,263 / 7,574,593 | 11,790,461 / 11,536,861 |
| Series, minimale Felder | 64,243 / 58,249 | 327,078 / 297,081 | 1,657,707 / 1,507,713 | 2,534,061 / 2,305,821 |
| Series, typische Metadaten | 226,081 / 219,421 | 1,136,997 / 1,103,667 | 5,707,545 / 5,540,885 | 8,696,541 / 8,442,941 |

Die Metadatenprofile sind synthetische Größenannahmen, keine Aussage über
Providerformate oder durchschnittliche Beschreibungs-/Cast-Längen. Die
Live/VOD/Series-Antworten enthalten jeweils ID, Name und Kategoriezuordnung;
typische Zusatzfelder sind im Bericht aufgelistet. `direct_source` bleibt
leer, und Bild-/Medien-URLs werden ausgelassen.

Die Analyse modelliert zusätzlich zwei Überlappungen. Der tatsächliche
bereichsweise Refresh fragt für eine Art zwei Endpoints ab; bis zur atomaren
Übernahme bleibt der alte normalisierte Xtream-Katalog aktiv. Bei 76,080 sind
die zwei neuen Live-Response-Texte zusammen 6,888,952 UTF-8-Bytes, der
serialisierte alte Katalog 17,891,567 Bytes und die normalisierte neue
Live-Projektion 5,642,447 Bytes. Der additive Serialisierungsvergleich ist
30,422,946 Bytes und zählt weder Objekt-Overhead noch Netz-/Enginebuffer.
Der Sechs-Endpoint-Modelllauf hält ebenfalls alte normalisierte Daten plus
sechs neue Body-Strings/Parsed-Payloads/Projektion, um parallele Login-
Antworten und Austausch-Overlap sichtbar zu machen; dies behauptet keinen
konkreten App-Lifecycle-Refresh mit sechs Requests. Die erzwungenen
`process.memoryUsage().heapUsed`-Stichproben des Node-Prozesses (mit explizitem
GC zwischen Phasen) sind im Bericht enthalten, keine Peak-Messung, kein
Chromiumwert und keine Tizen-/TV-Prognose.

**Ablehnung und UX:** ein übergroßer Endpoint erhält `XTREAM_FETCH_TOO_LARGE`
erst nach vollständigem Body-Text. Der Adapter vereinheitlicht Transportfehler
derzeit zu `XTREAM_PROVIDER_ERROR`; ein fehlgeschlagener Erstaufbau zeigt die
generische sichere Verbindungsfehlermeldung. Ein fehlgeschlagener manueller
Bereichsrefresh publiziert die Ersatzdaten nicht und meldet, dass bisherige
Daten erhalten bleiben. Das ist fail-closed, aber unterscheidet den
Größenfehler nicht benutzerverständlich. Es gibt keinen Parse-/Teilimport als
Fallback.

**Tizen 4.0/M56 und Anbieterfähigkeiten:** Samsungs
[Web Engine Specifications](https://developer.samsung.com/smarttv/develop/specifications/web-engine-specifications.html)
ordnet 2018/Tizen 4.0/M56 zu, listet Fetch als unterstützt, aber die
`ReadableStream`-Schnittstelle als nicht unterstützt. Damit ist bounded
`Response.body.getReader()` für das Ziel laut Tabelle keine verfügbare
Standardoption; der konkrete Fernseher-Build bleibt ungeprüft. Eine öffentlich
verfügbare, nicht normative
[Xtream-kompatible API-Beschreibung](https://github.com/worldofiptvcom/xtream-codes-api/blob/master/docs/player-api/live-streams.md)
führt `category_id` als optionalen Filter bei Live-Streams auf. Das belegt
weder Unterstützung auf beliebigen Providern noch dieselben Regeln für VOD
und Serien. In dieser Referenz ist kein Offset-/Cursor-/Seitengrößenvertrag
belegt. Die aktuelle Implementierung fordert die sechs Listenendpunkte ohne
Filter an. Providerfilter und echte Pagination bleiben daher unbekannte
Fähigkeiten und dürfen nicht als Vollständigkeitsgarantie angenommen werden.

**Optionen und nächste kleine Änderung:** eine pauschale Erhöhung des
Responsebudgets würde den vollständigen Body-Text und das parse-/normalisierte
Duplikat gleichzeitig größer machen, ohne ein bekanntes TV-Speicherbudget.
Sequenzielle Requests senken höchstens die Zahl gleichzeitig aktiver Bodies,
lösen aber keine einzelne zu große Titelliste. Begrenztes Stream-Lesen ist
laut Ziel-Engine-Tabelle nicht verfügbar; `Content-Length` allein hilft nicht
bei fehlendem Header und darf wegen der Body-Terminierung auch nicht zum
vorzeitigen Freigeben eines Slots führen. Kategorienpartitionierung wäre erst
nach einer separat belegten Provider-Capability denkbar; die vorhandene
öffentliche `category_id`-Beschreibung ist dafür nur ein Kandidat, kein
Vertrag. **8.5b.2 umgesetzt:** das 2-Mi-Limit blieb unverändert. Nur der feste Code
`XTREAM_FETCH_TOO_LARGE` wird durch Adapter und UI erhalten; andere
Transportfehler bleiben generisch. Ein übergroßer initialer Endpoint lässt
den Login fail-closed mit verständlicher, geheimnisfreier Meldung offen.
Ein fehlgeschlagener Bereichsrefresh meldet den Größenfehler, ohne die
vorherige Generation, Such-/Navigationsansicht oder Wiedergabe zu ersetzen.
Hosttests prüfen alle sechs initialen Listenendpunkte, Auth, Seriendetails,
Refresh-Erhaltung sowie späte Body-Terminierung und Slotbesitz.

**Vorschlag für eine getrennte Folgedesign-Prüfung (keine Implementierung):**
Initiale Listen könnten pro Scope (Live, VOD, Series) sequenziell statt mit
sechs gleichzeitig gestarteten Requests geladen werden. Das begrenzt
gleichzeitig aufgelöste Bodies, senkt aber nicht die Größe eines einzelnen
Titellisten-Bodys und ändert daher nicht dessen Oversize-Fehler. Ein späterer
Testview-Prototyp dürfte Kategorienfilter nur nach explizitem
Provider-Capability-Nachweis verwenden. Der Nachweis müsste für jeden
Endpoint-Typ klären, dass Filter vollständig und stabil sind, inklusive
ungefilterter/partitionierter ID-Abgleiche, fehlender und unbekannter
Kategorien sowie Duplikaten. Bis dies belegt und die vollständige Abdeckung
atomar nachweisbar ist, bleibt der ungefilterte Pfad maßgeblich; ein nur
teilweise gefiltertes Ergebnis darf nicht als vollständig angezeigt werden.
Keine Annahme zu Cursor-/Offset-Paging oder Chunking. Das Design benötigt
separate Entscheidung und Tests, bevor eine Capability oder ein Providerpfad
hinzugefügt wird.

### 8.5b.3 Isolierter sequenzieller Scope-Prototyp

`tests/helpers/xtream-sequential-scope-prototype.js` ist ausschließlich ein
Hostmodell und nicht in App, WGT oder Controller eingebunden. Für einen
manuellen Scope-Refresh startet es Kategorien und danach Titel: Erst ein
erfolgreicher Callback des bestehenden Fetch-Lifecycle nach terminalem Body
und freiem Slot erlaubt den zweiten Request. Timeout/Cancel melden sofort,
behalten aber den Lifecycle-Slot bis zum tatsächlichen Ende; verspätete Bodies
können keinen neuen Request oder Commit auslösen. Eine neue Scope-Version wird
erst nach erfolgreicher vollständiger Form-, ID- und Kategorieprüfung atomar
sichtbar. Fehler lassen die alte Scope-Version erhalten. Suche meldet nur dann
vollständig, wenn alle drei modellierten Scopes vollständig vorliegen; Logout
verwirft die Sitzung. Das Modell ist kein produktiver Adapter und enthält keine
Anmeldung, Wiedergabe, UI oder Providererkennung.

Reproduzierbar mit `node --expose-gc
scripts/benchmark-xtream-sequential-scope.js`. Beide Varianten verwenden die
identischen repräsentativen Fixtures aus 8.5b.1, 50 Gruppen je Scope, keine
Header und das unveränderte Standardlimit von 2.097.152 Code-Units. Drei
Scopes werden nacheinander erneuert; **parallel** startet pro Scope beide
Requests gleichzeitig, **sequenziell** erst nach terminalem Kategorien-Body
die Titelliste. Alte vollständige synthetische Scopes sind vorgegeben und
bleiben während des Modelllaufs referenziert. Der parallele Vergleich ist ein
separates Hostmodell, keine Messung des Produktionscontrollers. Die Laufzeit
enthält Fixture-Erzeugung, Stringify, Parse und Validierung ohne simulierte
Netzlatenz; sie ist keine TV- oder Providerprognose. Ein Hostlauf:

| Titel gesamt | Modell | Gesamt ms | Requests / `text()`-Kopien | max. gleichzeitig offene Text-Promises | größter sampled Heap MiB | Scope-Ergebnisse |
| ---: | --- | ---: | ---: | ---: | ---: | --- |
| 2.000 | parallel | 18,3 | 6 / 6 | 2 | 7,3 | 3 komplett |
| 2.000 | sequenziell | 19,1 | 6 / 6 | 1 | 7,7 | 3 komplett |
| 10.000 | parallel | 108,8 | 6 / 6 | 2 | 20,0 | 3 komplett |
| 10.000 | sequenziell | 91,9 | 6 / 6 | 1 | 23,2 | 3 komplett |
| 50.000 | parallel | 253,5 | 6 / 6 | 2 | 75,5 | 3 × `XTREAM_FETCH_TOO_LARGE` |
| 50.000 | sequenziell | 197,8 | 6 / 6 | 1 | 89,1 | 3 × `XTREAM_FETCH_TOO_LARGE` |
| 76.080 | parallel | 240,4 | 6 / 6 | 2 | 113,0 | 3 × `XTREAM_FETCH_TOO_LARGE` |
| 76.080 | sequenziell | 262,1 | 6 / 6 | 1 | 97,8 | 3 × `XTREAM_FETCH_TOO_LARGE` |

Alle fehlgeschlagenen Scopes behielten ihre alte Generation. Die Summen der
sechs Body-Texte betrugen je Größe 704.156 / 3.492.128 / 17.490.890 /
26.648.426 Code-Units je Modell; endpointweise UTF-8-Bytes und Code-Units
sind bei jedem reproduzierten Lauf im JSON enthalten. Die Heapwerte sind
gezielte `process.memoryUsage().heapUsed`-Stichproben ohne Peak-Garantie;
der Zähler offener Text-Promises erfasst keine Engine-/Netz-/Parsekopien.
Ein einzelner Lauf und künstliche Terminierung erlauben keine Aussage über
echte Parallelität, Performancegewinn oder den Speicherbedarf auf Tizen.
Ein zu großer einzelner Titel-Body bleibt auch sequenziell ein Fehler.

**Separater Capability-Testplan, noch nicht implementiert oder freigegeben:**
Zunächst nur kontrollierte synthetische Endpunkte für Live, VOD und Series
mit bekanntem vollständigem Referenzbestand einsetzen. Je Typ ungefilterten
Gesamtbestand und jede angekündigte `category_id`-Antwort auf stabile
ID-Mengen, Metadaten und Zuordnung vergleichen; leere, fehlende, unbekannte,
mehrfach zugeordnete Kategorien und doppelte IDs getrennt erfassen. Server,
die Filter ignorieren, abschneiden, Fehler liefern, unvollständige oder
inkonsistente Antworten geben, müssen fail-closed als unbekannt gelten.
Änderungen während der Abfragen, Cancel/Timeout, späte Bodies und
Generationswechsel dürfen keine gemischte Generation als vollständig
veröffentlichen. Ohne nachgewiesenen stabilen Snapshot bzw. vollständigen
Vergleich bleibt Vollständigkeit unbekannt; ein bei großen Daten selbst
übergroßer ungefilterter Referenzabruf ist kein solcher Nachweis. Erst nach
separater Autorisierung, dokumentiertem Capability-Vertrag und
providerbezogenen Datenschutz-/Sicherheitsprüfungen wäre weitere Erprobung
möglich. Keine Pagination, Filterunterstützung oder Chunking angenommen.

### 8.5b.4 Isolierte synthetische Kategorie-Capability

`tests/helpers/xtream-category-capability-prototype.js` ist ein reines
Hostmodell, nicht mit App, Controller oder WGT verbunden. Es fragt je Scope
zuerst Kategorien und dann je Kategorie sequenziell Titel über den bestehenden
Fetch-Lifecycle ab; höchstens 100 Kategorien und 100.000 Titel sind zugelassen.
Es prüft IDs, Zuordnung, Duplikate und die Gleichheit einer **synthetischen**
Revision. Fehlende/abweichende Daten, falsche Kategoriezuordnung, ignorierte
Filter, Überschreitung und Änderungen werden mit einem bekannten Host-Orakel
getestet. Ohne dieses Orakel ist das Ergebnis unbewiesen; selbst mit passendem
Orakel bleibt `complete: false`. Es findet kein Generationstausch statt.
Tests halten alte synthetische Titel und Generation bei Fehler, Abbruch,
Timeout und Logout sichtbar; späte Bodies halten den Slot bis zur tatsächlichen
Terminierung und können keinen weiteren Request auslösen. Dies modelliert
keinen produktiven Katalog oder App-Lifecycle.

Reproduzierbar: `node scripts/benchmark-xtream-category-capability.js`.
Ein Node-Hostlauf verwendet dieselben repräsentativen 8.5b.1-Metadaten für
76.080 Titel, je 25.360 pro Scope und gleichmäßig 50 Kategorien pro Scope.
Beide Varianten verwenden dieselben vorerzeugten Datensätze, synthetische
`{revision, items}`-Antworten, keinen Content-Length-Header und das
unveränderte Lifecycle-Limit von 2.097.152 UTF-16-Code-Units pro Body.
Ungefiltert sind Kategorien und Titelliste je Scope separat angefragt;
gefiltert wird jede Kategorie einzeln abgefragt:

| Scope | Ungefilterter Titel-Body, Code-Units | Größter gefilterter Body, Code-Units | Gefilterte Requests |
| --- | ---: | ---: | ---: |
| Live | 6.656.675 | 133.227 | 51 |
| Movies | 11.536.905 | 230.793 | 51 |
| Series | 8.442.985 | 168.939 | 51 |

Ungefiltert: 6 Requests, insgesamt 26.648.690 Code-Units / 27.384.580
UTF-8-Bytes, alle drei Titellisten `XTREAM_FETCH_TOO_LARGE`; 268,9 ms.
Gefiltert: 153 Requests und 153 `text()`-Aufrufe, insgesamt 26.655.305
Code-Units / 27.391.195 UTF-8-Bytes; alle drei Scopes stimmen mit dem
synthetischen Orakel überein, gelten aber nicht als vollständig; Generation 7
bleibt unverändert; 714,9 ms. Die Messung enthält In-Memory-Filterung,
Stringify, Parse und Validierung, aber keine Netzwerklatenz, kein TV und
keinen Peak-Speichernachweis. Ein einzelner Lauf ist kein Performancebeweis.
Die gleichmäßige Verteilung ist günstig: Schon eine einzelne übergroße
Kategorie scheitert am unveränderten Limit. `response.text()` materialisiert
den Body vor der Prüfung; Anzahl der Aufrufe ist kein Nachweis für Peak-RAM.

Das im Modell erfundene Revisionsfeld und das vollständige Fixture-Orakel sind
kein Nachweis für reale Provider. Ein späterer Einsatz erfordert separat
nachgewiesene Filterunterstützung je Provider und Scope, einen stabilen
Snapshotvertrag und vollständigen Abgleich von Kategorien, IDs und
Metadaten inklusive nicht zugeordneter, fehlender und überlappender Daten;
ein selbst zu großer ungefilterter Vergleich beweist dies nicht. Es werden
weder Pagination noch atomare Provider-Snapshots angenommen. Bei fehlendem
Nachweis, ignoriertem Filter oder einem zu großen Teilbereich müsste die alte
Generation erhalten und ein behebbarer Fehler sichtbar bleiben; kein stiller
unbegrenzter Download und keine Limit-Erhöhung. Ein separat spezifizierter,
begrenzt lesbarer Export oder nachgewiesener Providervertrag wäre eine
mögliche Alternative, ist hier aber nicht implementiert.

Vor einer separat zu genehmigenden nativen Integration und TV-Abnahme bleiben
Datenschutz-/Credential- und Redirect-Prüfung, Tizen-4.0-Fetch und tatsächliche
Body-/Slot-Terminierung, Fernbedienungsfokus und AVPlay auf dem Zielgerät
offen. Ein signiertes WGT und physischer TV-Test bedürfen gesonderter
Freigabe; F12 bleibt Blocker. Keine Providerfreischaltung, kein TV, Merge oder
Release.

### 8.5c.1 Isolierter Category-on-demand-Adapter und RAM-LRU

Die Entwicklung eines hybriden Kategorie-on-demand-Pfads ist für diesen
Prototyp autorisiert; das ist weder App-Aktivierung noch Provider- oder
Releasefreigabe. `js/xtream-category-on-demand.js` und
`js/xtream-category-ram-cache.js` sind ES5-UMD-Module, werden nicht in
`index.html` geladen und sind nicht in der Release-Allowlist. Der Adapter
erhält ausschließlich einen injizierten bestehenden Fetch-Lifecycle und eine
URL-Builder-Funktion. Er lädt Kategorien getrennt; Titel werden nur nach
explizitem Aufruf für genau eine ausgewählte Kategorie angefragt. Es gibt
keinen Kategorie-Vollabruf, keine automatische Wiederholung, keinen
XHR-Fallback und keine HTTP-Fallback-/Downgrade-Logik. Builder-URLs werden vor
dem Fetch auf HTTPS und exakt dieselbe Origin geprüft; Auth bleibt außerhalb
des Cache und wird nicht geloggt.

Die Zahlen unten sind zulässige Konfigurationsbereiche, keine empfohlenen
TV-Budgets; die Werte sind vom aufrufenden Prototyp explizit zu setzen.
Cache-Schlüssel binden opake Quellkennung, Scope, Kategorie bzw.
Kategorienlistenmarker und Generation. Konfiguration verlangt explizite
Grenzen: 1–500 Cacheeinträge, 1–16.777.216 logische Bytes,
1–100.000 Titel pro Kategorie und 1–10.000 Kategorien. Der Cache schätzt
logische Größe als `2 × JSON.stringify(items).length` (UTF-16-Code-Units);
das ist keine Messung oder Garantie für JavaScript-Objekt-, transienten
Response-, Clone-, DOM- oder Peak-RAM. Der Eintragstausch ist atomar; die
aktive Kategorie ist bei LRU-Eviction geschützt. Duplikate werden nach
scopebezogener Titel-ID entfernt und als `partial` markiert. Jeder erfolgreiche
unabhängige Antwortsatz bleibt `partial`, nie global oder kategoriespezifisch
bewiesen vollständig. Fehler/Timeout/Oversize erhalten vorhandene Zeilen als
`stale`; ein fehlgeschlagener oder nicht in den Budgetrahmen passender Ersatz
überschreibt den letzten Eintrag nicht. Source-/Generationswechsel fence’n
späte Antworten, Logout leert den RAM-Cache, und der Fetch-Slot bleibt bis
zum terminalen Body-Abschluss durch den Lifecycle belegt.

Die Tests verwenden ausschließlich synthetische Hosts und Datensätze mit
insgesamt **34.199 Titeln in 243 ungleich großen Kategorien** (Live
20.530/175, VOD 10.977/41, Series 2.692/27). Sie prüfen getrennte
Kategorien-/Titelabrufe, keine unbeabsichtigte Gesamtladung, Duplikate,
ignorierte Filter, Serien-Fehlzuordnung (196 erwartete gegenüber 199
gelieferten IDs), zu große Einzelantwort, atomaren Refresh-Fehler, aktive
Kategorie/LRU-Eviction, Eintrags-/Bytebudgets, Timeout/Cancel/Logout,
Quell-/Generations-Fencing, terminale Slots und HTTPS-only. Diese Fixture
reproduziert keine Providerantworten; ein Testtreffer ist kein
Capability-Vertrag.

#### Anonymisierte, vom Nutzer berichtete Read-only-Beobachtung

Die folgenden Werte stammen aus einer lokalen, tatsächlichen Providerprüfung
des Nutzers; der Agent hat keine Provideranfrage gestellt und speichert
weder Host noch Zugangsdaten. Sie sind einzelne Beobachtungen, keine
repräsentative Stichprobe oder Vollständigkeits-/Stabilitätsgarantie:

| Scope | Titel | Kategorien | Ungefilterter Body (UTF-16-Code-Units) | berichtete Zeit |
| --- | ---: | ---: | ---: | ---: |
| Live | 20.530 | 175 | 8.506.070 | 10.810 ms |
| VOD | 10.977 | 41 | 13.275.283 | 19.781 ms |
| Series | 2.692 | 27 | 3.125.333 | 5.050 ms |

Berichtete Filterstichproben: Live `1535/1535`, `1200/1200`, `1097/1097`
mit identischen ID-Mengen; VOD `975/975`, `897/897`, `728/728` ebenfalls
identisch. Die drei berichteten Größen je Scope waren Live
`626968/450389/446190`, VOD `1327387/918641/964768` und Series
`476725/264601/285272`; die Einheit dieser Stichprobengrößen war im Bericht
nicht angegeben. Series enthielt eine Abweichung `196 erwartet / 199
geliefert` mit unterschiedlichen ID-Mengen. Diese Stichproben sprechen für
weiteres gezieltes Laden als zu untersuchende Option, beweisen aber weder
stabile Filtersemantik noch Vollständigkeit jeder Kategorie oder jeden
Scopes. Deshalb bleibt der Modulzustand `partial`.

Die berichteten `limit=10, offset=0/10`-Aufrufe lieferten in allen drei
Scopes jeweils die ganze Liste mit vollständiger Überschneidung. Das belegt
keine Pagination; `offset` wird von diesem Prototyp nicht verwendet. HTTPS
Auth ergab laut Bericht 403, HTTP Auth funktionierte in 590 ms. Dies ist
kein Grund, TLS abzuschwächen: Es wird kein Downgrade versucht oder
automatisch zugelassen. HTTPS-Fehler müssen sichtbar/fail-closed bleiben,
bis Transport und Zertifikat außerhalb dieser Aufgabe sicher geklärt sind.

#### Genehmigte Entwicklungs-Roadmap, noch nicht aktiviert

1. **8.5c.1 (dieser Schritt):** isolierter on-demand Fetch und bounded RAM-LRU,
   keine Produktintegration; unbewiesene/geladene Bereiche sind ausdrücklich
   partiell.
2. **Folgeschritt UI, weiter default-off:** gezielte Kategorieauswahl mit
   stale/partial/error/oversize-Anzeige, Fokus-/Remote-Regressionen und
   Refresh, ohne Legacy/M3U-Default oder Playback zu ändern.
3. **Danach inkrementeller kompakter Suchindex:** nur aus geladenen Kategorien
   und Generationen aufbauen, mit Cursor/Work-Budgets und explizitem Coverage-
   Zustand. Ergebnisse aus Cache/Index bleiben unvollständig; keine Aussage
   „keine Treffer“/global vollständig ohne bewiesene Coverage. Serienepisoden
   sind getrennt und weiterhin on-demand.
4. **Persistenter IDB-Index erst nach eigenen Speicher- und Recovery-Gates:**
   gemessene Transient-/Retention-/Quota-Auswirkungen, atomare Generationen,
   Abbruch/Prozessneustart/korruptes oder partielles Index-Recovery,
   Fehlererhaltung alter Daten, Datenschutz und explizite Freigabe. Vor
   Bestehen dieser Gates keine IDB-Persistenz, Schemaänderung oder automatische
   Wiederaufnahme.

Die lokale Providerbeobachtung ändert keine Fetch-Limits und autorisiert keine
Provideranfrage durch Agent/CI, keine Manifest-/Schema-/KeyManager-Änderung
und keine echte App-Umschaltung. Tizen 4.0, physisches TV und AVPlay sind
weiter nicht geprüft; F12 bleibt Releaseblocker.

### 8.5c.2a.1 Isolierter Fetch-Slot-Pool-Vertrag

`js/xtream-fetch-slot-pool.js` definiert einen ES5-Host-/Browser-fähigen,
aber noch nicht eingebundenen Pool. Eine Instanz besitzt eine explizite
Kapazität von 1–6 und kann von mehreren origin-gebundenen Lifecycles geteilt
werden. `acquire()` liefert nur ein opakes Identitäts-Token ohne URL-, Origin-,
Credential- oder Sessiondaten; bei voller/ungültiger Kapazität wird
fail-closed `null` zurückgegeben. `release(token)` gibt nur ein aktuell von
dieser Poolinstanz vergebenes Token frei. Doppelte, unbekannte, fremde und
verspätete Releases ändern den Zustand nicht. Es gibt keine Ablaufzeit,
Warteschlange oder automatische Reclamation.

Der Pool kennt Fetch/Body nicht und gibt bei Cancel, Timeout, Logout,
Quell-/Originwechsel oder Viewabbau **nicht** implizit frei. Ein Integrator
darf `release` nur beim bestätigten terminalen Ereignis des nativen Fetch-
und Body-Lifecycles aufrufen. Bleibt ein Body ohne terminalen Abschluss
hängen, bleibt die Kapazität belegt (fail-closed). Ein synchroner Fehler vor
dem Start jeglicher nativer Fetch-Arbeit ist ein terminaler Setupfehler und
kann vom späteren Lifecycle-Adapter explizit freigegeben werden; dieser Pool
implementiert diese Lifecycle-Bindung nicht. Optionale `onChange`-Diagnostik
läuft nach der Zustandsänderung, darf reentrant aufrufen und kann die
Buchhaltung durch Werfen nicht verändern.

`tests/xtream-fetch-slot-pool.test.js` deckt geteilte Kapazität über
verschiedene synthetische Origins, Reentry, Caller-Cancel/Timeout/Logout/
Originwechsel ohne Freigabe, fehlendes Terminal, bestätigtes Ende,
Synchron-Throw vor Fetchstart, doppeltes/fremdes/veraltetes Token,
Callback-Exceptions und Browser-Global-Laden ab. Diese Tests sind ein
Vertragstest, keine Integration in `xtream-fetch-lifecycle.js`; Controller,
UI, Script-Reihenfolge und Release-Allowlist bleiben unangetastet. Nächster
separater Schritt ist die explizite Lifecycle-Bindung, mit Tests für
echte Fetch-/Body-Terminalereignisse über Origin- und Sessionwechsel, bevor
ein Controller den Pool verwendet. Keine reale Provideranfrage, kein TV,
Merge oder Release.

Der isolierte AVPlay-Lab-Hosttest importiert Node-internes Acorn über
`internal/deps/acorn/acorn/dist/acorn`. Der dokumentierte CI-Befehl verwendet
`node --expose-internals --test ...`; ein gewöhnliches `node --test` macht
diesen internen Import nicht verfügbar und lässt genau drei Lab-Tests an der
Modulladung scheitern. Das ist ein Host-Aufruf-/Importgrenzenproblem, kein
AVPlay- oder Produktionscodefehler; der Test wird nicht ausgeschlossen.

## 3. Gemeinsame Quellenabstraktion – Entwurf

Ein `SourceAdapter` pro M3U/Xtream liefert normalisierte, begrenzte Seiten
für Bereiche, Gruppen, Titel und Hierarchie sowie explizite Zustände
`loading`, `partial`, `complete`, `error`, `cancelled`, `stale` und
`offline`. Jede Antwort trägt Quellkennung, Generation/Epoche und
Anfragekontext; Provider-IDs sind quellen- und typenbezogen, nicht globale
Titelidentitäten. Navigation und AVPlay erhalten nur bei explizitem Play
eine auflösbare Quelle. Späte Antworten dürfen nach Quellwechsel, neuer
Suche, Abbruch, Logout oder Generationstausch weder UI noch aktive
Wiedergabe überschreiben.

Startup: Auswahl der letzten **gültigen** Quelle und Navigation ohne
Autoplay; geschützte Xtream-Konfiguration bei Verfügbarkeit entsperren,
sichtbaren Cache ggf. als vorläufig/alt markieren und bei Bedarf verbinden.
Kein erzwungener Vollimport, kein automatisches Löschen oder Ersetzen des
M3U-Katalogs. Unvollständige, offline oder fehlgeschlagene Ansichten dürfen
nicht als vollständige leere Liste erscheinen. Automatische Netzwerkverbindung
nach Neustart, Datensparregeln und expliziter Consent bleiben
Betreiberentscheidungen; manueller zielgerichteter Refresh für Quelle,
Bereich, Gruppe oder Titel darf andere Bereiche nicht stillschweigend
invalidieren.

### Cache-Optionen und offene Trade-offs

| Variante | Eigenschaften | Grenzen / Entscheidung |
| --- | --- | --- |
| A: RAM-only | Bestehendes Modell, keine dauerhaften Cache-Daten; einfachster Rückfall | Reconnect/erneute Eingabe; vollständige sechs Listen können Peak-RAM/Netz belasten. |
| B: IndexedDB-Katalog | Geräteübergreifender Prozessneustart nicht vorausgesetzt; lokale Suche über geprüften vollständigen Snapshot denkbar | Quota, Duplikation, Transaktions-/Recoveryaufwand und Datenmodell; nicht als sicherer Credential-Speicher behandeln. |
| C: Hybrid, begrenzter IDB-Cache + RAM | Kleine Metadaten-/Seitencaches, Episoden nach Bedarf, Offline-Status; protected Credential-Referenz getrennt | Fragmentierung, Veraltung, Suchvollständigkeit und sichere Löschung sind aufwendig; Cache-Limits und Eviction brauchen eigene Schutzbeweise. |

Empfehlung **C als zu prüfende Hypothese**, nicht als beschlossene
Implementierung. Keine Cache-Speicherung credentialhaltiger Medien-URLs,
Providerantworten ungeprüft oder URL-basierter Identitäten. Limits für Bytes,
Datensätze, laufende Requests, Referenzen, TTL und Wiederholungen vorab
festlegen; keine konkreten Grenzwerte ohne Messung erfinden. Cacheverlust
darf lediglich Anzeige/Offline-Fähigkeit beeinträchtigen, nicht Quelle,
M3U-Generation, Einstellungen oder unabhängige Resume-History.

### Globale Suche und Serienvollständigkeit

Suche über Live, Filme, Serien: Scope und Quellgeneration binden; stabile
Sortierung/Entdoppelung und paginierbare Ergebnisse sicherstellen. Bei
unvollständigem Cache oder fehlender Provider-Pagination kein „vollständig“,
kein falsches „keine Treffer“/Ende. Eine vollständige globale Suche ist nur
mit nachgewiesener Provider-Semantik oder abgeschlossenem vollständigem,
generationstreuem Index zulässig; sonst sichtbare Teilmenge/Fehler mit
gezielter Fortsetzung. Provider können Pagination, Filter oder stabile
Reihenfolge anders implementieren: capability prüfen, nicht annehmen.
Serientitel sind keine Episoden: on-demand-Hierarchie erst als vollständig
kennzeichnen, wenn die betreffende Providerantwort erfolgreich und
ausreichend vollständig ist; spätere Folgen, Gruppenüberschneidungen und
abweichende IDs testen. Back/Fokus F15 separat ohne Retune realisieren.

## 4. F12: Recovery vor Optimierung

Im Ist-Stand wird nach Append der Kandidat versiegelt und vor Publish voll
validiert ([`catalog-repository.js`](../js/catalog-repository.js#L1023-L1044)).
Owner-Validierung verwendet auch `readwrite` und Lease-Erneuerung; ein
Quota-Fehler in `validate-staged` beweist daher weder, dass ein reiner
Lesezugriff noch dass eine bestimmte Datenmenge Ursache war. Fehlerbereinigung
benötigt ebenfalls Lease-/Schreibtransaktionen. `cleanupIncomplete` gehört
zum jeweiligen Diagnosebericht; spätere Maintenance initialisiert einen
neuen Bericht. Das kann die unterschiedliche Anzeige erklären, ist aber ohne
Fault-Injection **keine bewiesene Erklärung** des TV-Falls.

Zuerst nur isoliertes Design und Fault-Injection für `validate-staged`,
`failed-stage-cleanup`, `acquire`, Lease-Erneuerung, ungewisses/spätes
Commit/Abort und parallelen Autor. Unterscheiden: ursprünglicher Syncfehler,
Cleanupfehler, späterer Maintenancefehler und persistierter Restzustand.
Nachweise: aktiver Katalog und kanonische URL niemals löschen oder mischen;
aktive/vorherige Zeiger und Marker in jeder relevanten Transaktion erneut
prüfen, Fencing bis Terminalereignis und validierter Reconciliation erhalten.
Kein Reset, keine automatische Löschung, kein ungeprüfter Lease-Bypass,
keine Entfernung von Vollprüfung oder atomarem Publish-Recheck und keine
pauschale Verkleinerung des Append-Batches. Falls bei voller Quote kein
beweisbar sicherer Fortschritt möglich ist: read-only bleiben, Diagnose und
Recovery als blockiert melden; Löschung nur nach vorhandener expliziter
Bestätigung und sicherem AVPlay-Stopp, niemals aktiven Bestand löschen.
Kein Gerätetest und keine Recovery-Operation werden hier autorisiert.

### 8.1 Host-Fault-Injection und Recovery-Entwurf

Basis ist unveränderter Produktcode von `4cadf099`. Die neuen Fälle in
[`storage-134.test.js`](../tests/storage-134.test.js) verwenden das bestehende
isolierte IDB-Modell, keine native Datenbank. Die Injektion erfolgt an
identifizierten Requests, nicht anhand einer tatsächlich verbrauchten
Speicherquote:

1. Nach 200/201 beziehungsweise 76.080/76.081 synthetischen Einträgen wird
   nach `validating` die erste Lease-`put` in `validate-staged` mit
   `QuotaExceededError` abgebrochen. Die erste Lease-`put` des separaten
   `failed-stage-cleanup` wird ebenfalls abgewiesen. `prepare` wird nicht
   erreicht. Der unveränderte aktive Zeiger samt URL und aktiver Metadaten,
   Zeilenzahlen beider Generationen, Fingerabdruck sämtlicher aktiver
   Datensätze, ursprünglicher Fehler, separater
   Cleanupfehler, erfolgreiche Lease-Freigabe und unveränderte Blockgröße
   250 werden geprüft.
2. Spätere Maintenance scheitert gezielt an der `acquire`-Lease-`put`:
   aktueller Bericht hat `cleanupIncomplete=false`, null Cleanupfehler und
   null entfernte Datensätze, während `lastSync` weiterhin den vorherigen
   Cleanupfehler und `cleanupIncomplete=true` ausweist. Anschließend wird
   nur im Modell die Injektion aufgehoben; eine explizite Maintenance
   entfernt den Kandidaten, nicht den aktiven Katalog oder dessen URL.
3. Ein weiterer Test lässt nach dem Validierungsfehler erst das **erste**
   Kandidaten-Delete an Quota scheitern: Transaktionsabort lässt beide
   Generationen bestehen. Ein dritter hält den nativen Abort-Ereignisersatz
   des Modells zurück; Sync, Cleanup und Reset werden bis zum Terminalereignis
   und zur Reconciliation abgewiesen. Dies ist ein Test der Verweigerung,
   kein durchgeführter Reset. Bestehende Tests prüfen zusätzlich fremde Lease,
   ungewisse späte Commits und aktive/vorherige Schutzzeiger.

Der große Test nutzt längere fiktive Titelmetadaten und reservierte
`.invalid`-Domains; die Gruppen-/Längenverteilung ist synthetisch und
nicht die reale TV-Playlist. Er läuft über den bestehenden CI-Aufruf der
Storage-Suite. Modell-Transaktionsserialisierung und Request-Fehler sind kein
Nachweis für native Quota, Browser-Scheduling, Prozessabsturz, Flashrecycling
oder reales AVPlay. Die Tests beweisen nicht, welche native Operation auf
dem Fernseher den Fehler verursachte.

Hostlauf mit Node 24.22.1:
`node --test tests/storage-134.test.js tests/repository.test.js tests/streamx-transfer.test.js`
ergab **122/122 bestanden**, keine Fehler oder Skips. Der große Modellfall
dauerte darin rund 29 Sekunden; dies ist keine Aussage zur TV-Laufzeit.

**Fehlerzuordnung:** Das Siegel setzt Metadaten auf `validating`.
Die anschließenden Validierungsabschnitte umfassen `catalogMeta`,
`catalogEntries` und `appState` im `readwrite`-Modus, prüfen die aktuelle
Lease und schreiben ihre verlängerte Gültigkeit vor dem jeweiligen Lesen.
Das Label `validate-staged` bezeichnet die Phase, nicht zwingend ein
bestimmtes `put` oder eine übergroße einzelne Transaktion. Fehlgeschlagene
Cleanup-Capability prüft/verlängert die Lease, löst deren Kandidatenbezug und
löscht danach in begrenzten Transaktionen mit Prüfung von aktiver und
vorheriger Generation, Lease und unverändertem Metadatenmarker.
`acquire` prüft fremde gültige Lease und schreibt einen neuen Token in
`appState`. Auch Schreibvorgänge zur Lease oder Löschung können bei Quota
scheitern. `QuotaExceededError` wird als `REPO_QUOTA`, andere native Fehler
nicht pauschal als Quota gemeldet.

**Diagnosegrenze:** `cleanupIncomplete` ist ein flüchtiger Wert des
jeweiligen Operationsberichts, kein persistierter Pending-Marker. Sync und
Maintenance initialisieren jeweils einen neuen Bericht; scheitert Maintenance
schon bei `acquire`, fand keine Cleanup-Prüfung statt und `false` beweist
keinen Erfolg. `lastSync` bewahrt in derselben Repository-Instanz den eigenen
Sync- und Cleanupfehler; nach Prozessende ist dies kein dauerhafter Beleg.
Der Hosttest reproduziert die beobachtete Anzeigekombination, nicht deren
konkrete Ursache auf dem TV. Ein fehlerhafter Kandidat kann weiterhin im
Store liegen; unbekannte Zeilen werden nicht automatisch klassifiziert.

**Kleinster sicherer nächster Schritt zur separaten Review-Freigabe:** zuerst
ein Diagnose-Design mit explizitem Zustand „unbekannt/nicht geprüft“ statt
einer globalen `false`-Interpretation; ursprünglichen Sync-, Cleanup-,
Release- und Maintenancefehler getrennt halten. Persistenz oder Schemaänderung
sind damit nicht genehmigt. Für einen späteren Recovery-Entwurf zusätzlich
prüfen, wie sich nach bestätigtem Terminalereignis und aktiver
Reconciliation per rein lesender Bestandsaufnahme ein Kandidat eindeutig
zuordnen lässt. Für die ältere Sicherung bleibt die vorhandene explizite
Bestätigung Pflicht; die bestehende Cleanup-Capability für einen fehlgeschlagenen
Kandidaten ist davon getrennt. Keine neuen Löschwege ohne Review und alle
transaktionalen Schutzprüfungen. Wenn schon Lease-Akquise oder notwendiger
Schreibvorgang unter Quota scheitert, **blockiert bleiben**; keine
Fortschrittsgarantie, kein Lease-Bypass, kein Reset und kein Vorratsspeicher
als unbelegte Lösung. Danach erst einen konkreten minimalen Produkt-Patch
zur gesonderten Prüfung vorschlagen.

## 5. Vergleich und Messplan

Reproduzierbare deterministische **synthetische** Kataloge: 2k, 10k, 50k,
76.080 und 76.081 Einträge; realitätsnahe variierende Namen, Gruppen und
Metadatengrößen ohne reale URLs/Zugangsdaten. Für gesättigte Recovery zwei
Generationen 76.080 + 76.081 und passende große Metadaten modellieren,
Fehlerinjektion und unvollständige Cleanup-Reste separat. Mindestens drei
unabhängige Läufe je Größe/Variante und identische Eingaben, Raw-Daten,
Median/p95 mit `n`, Maximum bei `n=3`, Fehler/Timeout/fehlende Werte
ausweisen. Gleiche Anzahl ist **kein gleicher Inhalt**: Xtream-Serientitel
und on-demand-Folgen getrennt zählen; M3U-Folgeneinträge und deren abgeleitete
Serientitel gesondert darstellen. Gleiche Datenverteilung und zusätzlich
realistische gemischte Verteilungen explizit dokumentieren.

Erfassen: Zeit bis erste bedienbare Ansicht, vollständige Suche/Index,
manuelle Aktualisierung, episodische Detailabfrage, tatsächliche
Lese-/Schreibtransaktionsgrenzen und Fehler, logische serialisierte Bytes,
Peak-Heap nur soweit verlässlich messbar, sowie Cache-Hit-/Miss- und
Netzanfragen ohne sensitive Inhalte. Hostmodell, natives Chromium und spätere
echte StreamX-TV-App strikt trennen. Keine Werte für TV, native Quota,
Flashbelegung, Einsparung oder interne IDB-Queuezeit schätzen; Messung von
UI-/Eingabelatenzen nur in separat genehmigter Messphase. Keine neuen
6D.3b-Harness-Versuche durch diesen Plan.

## 6. Phasen und Abnahmekriterien

| Phase | Abhängigkeit und enges Paket | Nachweis/Abnahme vor nächster Phase |
| --- | --- | --- |
| 8.0 Entscheidung | Betreiber prüft Plan, Bedrohungsmodell, Credential-UX, Speicher-/Netzregeln und M3U-Recoverypriorität | Festgelegte Datenklassen und Grenzen, keine unterstellte API- oder Gerätefähigkeit. |
| 8.1 F12-Recovery | Separater Auftrag; bestehende Tests und Modell plus 76k-Fehlerinjektion | Fehlerzuordnung, sichere Fences/Marker und unverändertes aktives Paar; kein Fortschritt erzwingen. Jede Änderung separat reviewen. |
| 8.2 Credential-Fähigkeit | Separater Auftrag und vor jeder Geräteaktion ausdrückliche Autorisierung; offizielle versionierte API/Privilegien prüfen | Fehlende/gesperrte API, Zustimmung, Update, Löschung und Fehler auf synthetischen Daten geprüft; sonst RAM-only. Keine stillen Secret-Fallbacks. |
| 8.3 Quellen- und Cache-Prototyp | 8.0/8.1/8.2; eigenes Design/Schema- und Migrationsreview falls erforderlich | Atomare Quellen-/Generationszustände, sichere begrenzte Reads, stale/cancel/error, M3U- und Playback-Erhalt; kein partieller Cache als vollständig. |
| 8.4 Suche, Episoden, F15 | 8.3; Suchsemantik und Providerfähigkeiten festgelegt | 0/1/49/50/51/99/100/101, sparse/späte Treffer, Back von Ergebnisliste auf aktuellen Scope mit sichtbarem Fokus, Query und Playback unverändert; andere Back-Routen unverändert. |
| 8.5 Integration/Messung | Separat genehmigte Änderungen, 8.1–8.4 soweit tatsächlich beauftragt | Vollständige bestehende Regressionen, ES5/offline/Manifest/Allowlist/CI; 76k-Vergleich samt Grenzen und Datenschutz; keine synthetische TV-Abnahme. |
| 8.6 Spätere TV-Abnahme | Separat signierter Kandidat, Betreiberfreigabe und sichere Ausgangslage | Tatsächliche StreamX-App auf GQ55Q8FNG: beide Quellen, erneuter App-Start, Restore ohne Autoplay, Suche/Back, AVPlay, bewusster Refresh und quota-sicheres Verhalten. Nicht aus Labor-App/Host ableiten. |

Host-Faultplan ergänzt vorhandene Tests:
[`app-data.test.js`](../tests/app-data.test.js),
[`navigation-paging.test.js`](../tests/navigation-paging.test.js),
[`playback-session.test.js`](../tests/playback-session.test.js),
[`streamx-transfer.test.js`](../tests/streamx-transfer.test.js) und
[`storage-134.test.js`](../tests/storage-134.test.js). Zusätzlich getrennt
synthetisch testen: App-Neustart/fehlender Schlüssel, M3U-Quelle neben
Xtream, Schreibverweigerung, gefälschte/verspätete Callbacks, Providerfehler,
Offline, Quota und aktive Wiedergabe. Assertions über sichere Codes und
Zustände, niemals Roh-URLs/Providerdaten in Testausgaben.

## 7. Migration, Rückweg und offene Entscheidungen

Keine automatische Migration oder Überschreibung des bestehenden aktiven
M3U-Paars. Vor jedem künftigen Schema-/Privilegwechsel ein separat zu
prüfendes Vorwärts-/Kompatibilitäts- und Abbruchkonzept: Update mit
bestehendem App-/Paket-ID, Quell- und Resume-Erhalt; Nachweis bei vollem
Speicher, abgebrochenem Update, korruptem Cache und spätem Commit.
Versionswechsel/Signierung erst nach ausdrücklicher Entscheidung. Ein
Quell-Rollback auf den unveränderten Basisbranch ist **keine**
Gerätedatensicherung; WGT-Downgrade und Datenbank-Rückmigration nicht
unterstellen, niemals zur Recovery deinstallieren.

Offen: geeignete TV-4.0-Credential-API und Privilegien, Consent/PIN,
Provider-Fähigkeiten und veränderliche Inhalte, Cachebudget,
Vollständigkeitsnachweise, sichere Recovery bei tatsächlich voller Quote,
Migration und Auswirkungen eines App-Updates. ES5/Tizen 4.0 und vorhandene
Abhängigkeiten beibehalten; keine EPG-Funktion. Freigabe bleibt blockiert,
bis reale F12-Recovery und eine gesondert genehmigte Geräteabnahme belegt sind.

## 8. Betreiberentscheidung: manueller Sync löscht vor dem Import

Dieser Abschnitt dokumentiert die spätere Richtungsentscheidung für einen
separat freizugebenden Produktpatch. Die Xtream-/Hybrid-Entwicklung ist
angehalten; ihre vorhandenen Änderungen bleiben im Branch. Hier gibt es keine
Änderung an Produktcode, Schema, UI, Manifest, AVPlay oder Release-Allowlist.

### Ausgangspunkt und F12-Evidenz

Der vom Betreiber benannte 1.4.3-Teststand ist
`4cadf0992afca9f9e40ae51f53d832738eddf7fb`. Der Phase-8-Plan führt ihn als
getesteten Produktstand. Remote-Commit-Metadaten weisen für diesen SHA nur
`docs/PHASE-7-PLAN.md` als geänderte Datei aus; der lokale flache Checkout
enthält den Commit nicht. Damit ist der SHA ein dokumentarischer Anker, aber
sein zugrunde liegender Produkt-Tree und die zugehörigen TV-Nachweise wurden
hier nicht erneut unabhängig verifiziert.

Der berichtete F12-Lauf erreichte mit 76.080 aktiven Einträgen einen zweiten
Sync bis ungefähr 76.000 Einträge und scheiterte bei `validate-staged` mit
`REPO_QUOTA` / `QuotaExceededError`. Die spätere Diagnose meldete 152.161
Einträge in zwei Generationen und 486 Gruppen; weitere Quota-Fehler traten
bei `failed-stage-cleanup` und `acquire` auf. Ein späterer
`cleanupIncomplete=false`-Wert beweist nicht, dass die frühere Bereinigung
erfolgreich war: ein Vorgang kann bereits beim Lease-`acquire` scheitern.
Die logische Teilschätzung von 68.685.098 Bytes für 43.250 gezählte Einträge
ist weder eine native Quota-Messung noch ein Beleg für physische
Speicherbelegung oder Flash-Freigabe.

`tests/storage-134.test.js` deckt `validate-staged`,
fehlgeschlagene Cleanup-Löschung, `acquire`, ungewisse terminale Ereignisse
und den synthetischen Fall 76.080 + 76.081 ab. Der große Test verwendet ein
IDB-Modell mit injiziertem Quota-Fehler; er reproduziert nicht die
Speichergrenze eines Fernsehers. Diese Fehlerstellen bleiben auch für einen
destruktiven Sync relevant: alte Daten zu löschen verhindert nicht, dass der
neue Import an einer kleineren tatsächlichen Quote scheitert.

### Bestehende Datengrenzen

`streamx-catalog-v1` ist IndexedDB Version 1 mit `catalogMeta`,
`catalogEntries` und `appState`. `resetCatalog()` leert die ersten beiden
Stores, entfernt Katalogzeiger und Lease-/Quarantäne-Metadaten und prüft
anschließend die Leere. Es erhält `appState.preferences`, `resetSource` und
den Bootstrap-Zustand; der Test `reset retains source and settings; no
automatic re-import` prüft unter anderem die gespeicherte Live-Gruppe, die
Quell-URL und ausbleibenden automatischen Import. Die Playlist-URL wird
zusätzlich unter `streamx_playlist_url` gespiegelt. Resume-Historie liegt
separat unter `streamx_resume_v1`. In den geprüften Stores und Tests wurde
keine Favoritenfunktion gefunden.

Die bestehende Reset-UI verlangt Bestätigung, verweigert den Vorgang während
eines Syncs bzw. bei unsicherem Speicherzustand und stoppt AVPlay sicher vor
dem Reset. Nach erfolgreichem Reset lädt sie die App neu. Das ist kein
bewiesener Ersatz für „Reset und sofort Import“: `resetCatalog()` löscht
seine Sync-Lease und setzt den Reset-Vorgang vor dem Callback zurück; ein
naives anschließendes `sync()` hätte eine Lücke, in der ein zweiter
Controller starten könnte. Außerdem würde ein Reload den bereits geprüften
Preflight-Kontext verlieren. Die vorhandene `sync()`-Reihenfolge erhält
aktuell die aktive Generation bis zur atomaren Veröffentlichung und ist
deshalb nicht unverändert für einen destruktiven Vorab-Reset geeignet.

### Löschoptionen und vorgeschlagener Minimalpfad

| Option | Bewertung für diesen Auftrag |
| --- | --- |
| `deleteDatabase()` | Nicht bevorzugt. Es entfernt auch `appState` und das Schema; offene Verbindungen können `blocked` auslösen. Erfordert Verbindungskoordination, erneute DB-Erstellung und Wiederherstellung nicht-katalogbezogener Zustände. Ein Erfolg garantiert keine physische Quota-/Flash-Freigabe. |
| `objectStore.clear()` | Bevorzugte Grundlage: die vorhandene Reset-Implementierung leert genau `catalogMeta` und `catalogEntries` und prüft die Leere; Einstellungen und Quelle bleiben erhalten. Die Löschungen und Zeigeränderungen müssen in einer atomaren `readwrite`-Transaktion enden. Erst bestätigtes Transaktions-`complete` plus Leereprüfung darf den Import freigeben. Ein ungewisser/abgebrochener Abschluss sperrt Import bis zur Reconciliation. |
| Begrenztes Löschen | Die bestehende 250er-Generation-Bereinigung ist für das Ersetzen des gesamten Katalogs unnötig komplex und behält absichtlich aktive Daten. Schrittweises Leeren könnte nach Prozessabbruch teilweise gelöschte Daten hinterlassen und bräuchte einen dauerhaften Reset-Fence samt Restart-Reconciliation. Das ist kein kleinerer oder sicherer Patch ohne zusätzliche Zustandslogik. |

Der spätere Minimalpatch sollte einen eigenen manuellen „Katalog ersetzen“-
Ablauf in Repository und UI vorsehen, nicht `resetCatalog()` mit einem
anschließenden ungeschützten `sync()` verketten:

1. Vor dem Löschen eine quellenbezogene Preflight-Prüfung ausführen und bei
   Fehler, Timeout oder nicht belegbarer Prüfbarkeit unverändert abbrechen.
   Sie darf keine neue Kataloggeneration importieren oder veröffentlichen.
   Für beliebige M3U-URLs ist derzeit kein unterstützter leichter
   Erreichbarkeits-/Inhaltsvertrag belegt; `HEAD` oder ein Anbieter-Verhalten
   darf nicht unterstellt werden. Falls eine Quelle keine sichere Preflight-
   Möglichkeit hat, muss der Ablauf bis zu einer expliziten Betreiberentscheidung
   fail-closed bleiben.
2. Danach eine unmissverständliche Bestätigung anzeigen: der bisherige
   Katalog wird unwiederbringlich gelöscht; es gibt keine Backup-Generation;
   bei anschließendem Importfehler bleibt kein alter Katalog zum Zurückfallen.
   Abbruch lässt Katalog, Query, Fokus und Playback unverändert.
3. Vor jeder Mutation einen durchgängigen Replacement-Fence erwerben bzw.
   erneut validieren. AVPlay muss sicher beendet sein; Fehler oder ungewisser
   Stop brechen vor dem Löschen ab. Der Fence muss während Leeren, Leereprüfung
   und Import bestehen bleiben und auch konkurrierende Repository-Controller
   abweisen. Das bestehende `resetCatalog()` allein hält diesen Fence nicht
   über den Callback hinaus.
4. In einer atomaren Transaktion nur `catalogMeta` und `catalogEntries`
   leeren sowie Katalogzeiger/obsolete Generation-Metadaten entfernen.
   `appState.preferences`, `resetSource`, die gespeicherte Playlist-Quelle
   und Resume-Historie bleiben erhalten. Kein Download und kein Import darf
   vor bestätigtem Transaktionsabschluss und nachgewiesener Leere beginnen.
5. Unter demselben Fence genau einen neuen Kandidaten importieren, alle
   bestehenden Record-/Metadatenprüfungen beibehalten und erst nach
   vollständiger Validierung atomar aktivieren. Kein altes oder neues
   Teilresultat wird als vollständiger aktiver Katalog angezeigt. Nach Erfolg
   den Fence freigeben; bei Fehler keinen automatischen Neuversuch starten.

Ein Crash nach bestätigter Leere, aber vor oder während des Imports bedeutet
bewusst einen leeren/noch nicht aktiven Katalog. Neustart darf nicht
automatisch importieren. Ein expliziter manueller Retry muss unvollständige
Kandidaten erkennen und sicher bereinigen; solange IDB-Abschluss oder
Reconciliation ungewiss ist, bleiben Sync und weitere destruktive Aktionen
gesperrt. Die akzeptierte Datenverlustentscheidung beseitigt nicht die
Anforderung, dass niemals ein partieller Kandidat als vollständig aktiv
erscheint.

### Erforderliche Host-Fault-Tests vor Produktfreigabe

- Preflight: Erfolg, Providerfehler, Offline, Timeout und verspätete Antwort;
  vor Freigabe der Leere darf der Fetch-/Importpfad nicht starten. Quellen ohne
  belegten Preflight-Vertrag müssen fail-closed getestet werden.
- Bestätigung und Playback: Ablehnung erhält Katalog, Quelle, Query/Fokus und
  laufende Wiedergabe. Zustimmung stoppt AVPlay zuerst; Stop-Fehler oder
  ungewisser Terminalzustand verhindert Löschung und Import.
- Löschtransaktion: Fehler/Abort vor Commit erhält den alten Katalog; Import
  startet in keinem Fehlerfall. Nach `complete` müssen beide Katalog-Stores
  nachweislich leer sein, während `preferences`, `resetSource`,
  `streamx_playlist_url` und `streamx_resume_v1` erhalten bleiben.
- Race/Fencing: paralleler Sync, Reset, Quellwechsel, Logout/Cancel und späte
  Callbacks an den Grenzen Preflight → Bestätigung → Clear → Import;
  höchstens ein Replacement darf fortschreiten. Ein spät gemeldeter
  Commit/Abort verlangt Reconciliation, keinen zweiten Import.
- Restart/Retry: Prozessende unmittelbar nach Clear, während Append, bei
  `validate-staged`, `failed-stage-cleanup` und `acquire`; Neustart zeigt
  keinen partiellen Katalog und startet keinen automatischen Import. Ein
  ausdrücklicher Retry darf erst nach sicherem Lease-/Kandidaten-Reconcile
  importieren.
- Größen-/Quota-Regression: 76.080 bestehende + 76.081 neue synthetische
  Einträge sowie injizierte Fehler bei den genannten F12-Phasen. Verifizieren,
  dass kein Backup aufgebaut wird, kein Import vor leerem Katalog beginnt und
  Fehler weder Reset noch automatischen Retry auslösen.

Nur diese Doku-Ergänzung ist in diesem Schritt beabsichtigt. Sie ist keine
Implementierungsfreigabe, keine Bestätigung realer Quote oder TV-Laufzeit und
keine Aussage, dass ein Lösch-Commit physischen Speicher freigibt. Eine spätere
Implementierung braucht einen separaten Auftrag, die oben genannten Gates
und eine reale, ausdrücklich genehmigte F12-/TV-Abnahme; kein TV, Merge oder
Release ist hier erfolgt.
