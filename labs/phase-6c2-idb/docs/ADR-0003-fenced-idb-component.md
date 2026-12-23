# ADR-0003 – gemeinsamer IDB-Store für den isolierten Fencing-Prototyp

**Status:** Implementiert als isoliertes, synthetisches Labormodul; keine
Produktintegration, keine Freigabe und kein TV-Nachweis.

Nachtrag: Die separate Laboroberfläche `app/owner-ui.js` nutzt jetzt eine
byte-identisch geprüfte Paketkopie `app/fenced-idb.js`. Keine Änderung des
Komponentenvertrags; Vorbereitung, begrenzter Reopen und Vollprüfung sind
getrennte manuelle Aktionen. Die UI bietet keine Cleanup-Autorisierung.
Aktuelle Abläufe, Grenzen und Hostprüfungen stehen im
[README](../README.md#neu-separates-owner-schnellstart-experiment).
Die Verifikation unten beschreibt den historischen Stand vor der UI.

## Entscheidung

`owner/fenced-idb.js` verwaltet eine eigene feste Datenbank mit genau drei
Object Stores: `control`, `generationA` und `generationB`. Kontrollzustand,
beide Generationen und synthetische Metadaten liegen im selben IndexedDB-
Speicher. Jede mutierende Transaktion umfasst den Kontrollstore und ihren
Zielstore. Sie vergleicht Instanzkennung, Revision, Owner, Phase, Ziel und
aktiven Zeiger innerhalb derselben Transaktion wie ihre Änderung. Jede
erfolgreiche Mutation erhöht die Revision; ihr Token wird erst nach
`transaction.oncomplete` ausgegeben. Ein erfolgreicher konkurrierender
Schreiber macht damit Tokens aus derselben Ausgangsrevision ungültig.

Die öffentlichen Methoden stellen keine IDB-Datenbank oder Transaktion bereit.
Interne Fehler brechen nur die vom Modul selbst angelegte Transaktion ab.
Instanzkennungen werden mit `crypto.getRandomValues` erzeugt; eine fehlende
Zufallsquelle führt zum Abbruch statt zu einer vorhersehbaren Ersatzkennung.
Fehlende, ungültige und ausgeschöpfte Revisionen sowie Version-/Store-/
Keypath-Abweichungen werden fail-closed behandelt. `open()` bricht eine
notwendige neue `upgradeneeded`-Transaktion ab. `create()` legt nur einen
neuen Bestand an und lehnt einen bereits existierenden, zuvor validierten
Bestand ohne Neuinitialisierung ab.

Das Modul ist als ES5 geparst. Samsungs
[Web-Engine-Kompatibilitätsmatrix](https://developer.samsung.com/smarttv/develop/specifications/web-engine-specifications.html)
führt IndexedDB und Web Cryptography für den Tizen-4.0-Web-Engine-Zweig auf.
Das ist eine Dokumentationsprüfung, kein Lauf auf dem 2018-TV; fehlt
`crypto.getRandomValues`, stoppt die Erzeugung fail-closed.

Candidate-Publikation ist nur nach vollständiger Prüfung des fest definierten
synthetischen Fixture-Formats möglich. Der Zeigerwechsel prüft zusätzlich
Fixture-Metadaten und alle Candidate-Einträge innerhalb der
Zeigerwechseltransaktion. `saveRestartCheckpoint()` persistiert nur auf
explizite Anforderung einen Record in `control`, gebunden an Datenbankinstanz,
Revision, aktive/inaktive Slot-IDs und eindeutige Generation-/Wechsel-IDs.
`verifyRestart()` verlangt danach ein vorhandenes DB, vergleicht Zustand,
Prüfpunkt und Generationsmetadaten konsistent in einer
`readonly`-Transaktion und scannt den aktiven synthetischen Bestand vollständig.
Der zurückgegebene private Proof ist an diese Identität gebunden; Cleanup
vergleicht zusätzlich den gespeicherten Prüfpunkt und das exakte inaktive
Ziel in seiner Kontroll-/Katalogtransaktion. Die Komponente erzwingt trotzdem
keinen neuen Dokument-/Prozesskontext oder neuen Boot relativ zur
Veröffentlichung. Tizen 4.0 dokumentiert hierfür keine verlässliche
Prozess-Generationskennung. Die später ausdrücklich autorisierte separate
Owner-Laborbereinigung verzichtet darauf nur für synthetische Daten und meldet
diese Einschränkung vor der Bestätigung; ihr Proof ist nicht mit dem strengen
Proof austauschbar. Der separate Host-Harness führt seinen Cleanup nur nach
beobachtetem Ende und erneutem Start eines Chromium-Prozesses mit demselben
Profil aus. Das ist **kein TV-Neustartnachweis und keine
Produktions-Cleanup-Autorisierung**. Private Proof-Snapshots sind von den
zurückgegebenen änderbaren JavaScript-Objekten getrennt; Mutation oder stale
Wiederverwendung wird abgelehnt. Die Mutation der Daten und die Prüfung des
aktiven Zeigers bleiben in derselben Cleanup-Transaktion.

`readFirstPage()` ist ein anderer, bewusst begrenzter Pfad: ein
`readonly`-Snapshot mit Control- und Generationsmetadaten, höchstens 50
zurückgegebenen Records und einem Lookahead-Eintrag. Der Code prüft jeden
beobachteten Record, die fortlaufenden Keys und die Metadaten-/Seiten-
Konsistenz, ohne den Rest der Generation zu durchlaufen. Er erzeugt keine
Datenbank. Das Resultat ist nur ein Fixture-spezifischer Seitencheck und kein
Inhalts- oder Startup-Integritätsbeweis.

Konkrete Grenze: Bei Limit 50 werden höchstens Keys 1–51 inspiziert. Sagt die
Metadatenzeile `count: 100`, können ein beschädigter Key 80 oder ein
zusätzlicher Key 101 unentdeckt bleiben: sie liegen außerhalb von Seite und
Lookahead. `recordsVisited`, `count` und `hasMore` belegen nur diese begrenzte
Seitenkonsistenz, nicht die tatsächliche Store-Gesamtzahl oder Tail-Integrität.
Die separaten synthetischen Vollscans in `verifyCandidate()` und
`verifyRestart()` sind dafür kein Beweis über reale Katalogdaten.

Der ursprüngliche Komponentenstand hatte keine öffentliche Cancel-API. Der
Nachtrag ergänzt einen eigentümergebundenen Abbruch: Das Modul stellt keine
Transaktions-Handles bereit und ruft `abort()` nur für eigene Transaktionen
auf. Das storniert keine andere offene oder parallel laufende Transaktion;
`close()` ist kein Cancel-/Shutdown-Protokoll. Nicht abbrechbare offene
IDB-Anfragen können die abschließende Zustandsklärung verzögern. Die
Chromium-Regression lässt einen doppelten `add()` einen Batch abortieren und
bestätigt anschließend einen erfolgreichen Snapshot über die zweite
IndexedDB-Verbindung. Das belegt nur, dass dieser native Abort die eine
unabhängige Folgeoperation nicht vergiftet.

## Verifikation

Nachtrag 2026-12-23: `node --expose-internals --test
labs/phase-6c2-idb/tests/*.test.js` bestand **117/117**. `node
labs/phase-6c2-idb/tests/run-owner-process-restart.js` bestand mit **7**
Vorbereitungs- und **14** Neustart-/Folgewechsel-Assertions auf zwei
sequenziell beendeten Chromium-Prozessen, demselben temporären Profil und
derselben Origin. Die Cleanup-Bestätigung bleibt dabei im externen Host-
Harness; die Owner-UI hat keine Cleanup-Aktion. Das ist kein TV-Test.

Am 2026-12-22 liefen in Node 24.22.1:

- `node --expose-internals --test labs/phase-6c2-idb/tests/*.test.js`:
  **90/90 bestanden**. Diese Suite enthält die bisherigen Hostmodelle und
  Modelltests; sie testet nicht die native IDB-Implementierung.
- `node --expose-internals labs/phase-6c2-idb/tests/validate.js`:
  **bestanden**, einschließlich separatem ES5-Parse des neuen Moduls und
  bestehender App-Isolations-/Manifest-/Allowlist-Prüfungen.
- `node scripts/prepare-release.js --check` und XML-Parse der Labor-
  `app/config.xml`: **bestanden**.

Playwright Chromium bestand `tests/browser-owner.html` auf einer frischen
gleich-originigen Origin (`127.0.0.1:18780`) ohne Virtual-Time-Budget. Zwei
gleich-originige iframe-Dokumente teilen den nativen IDB-Bestand. Ein
gleichzeitig freigegebener Startbarrier erzeugte genau einen Reservierungs-
gewinner. Sequenzielle Barrieren deckten verspäteten Writer nach Recovery und
Wiederverwendung, verspätetes Delete nach A/B/A, nativen Abort-Rollback mit
unabhängigem Folge-Snapshot,
unverifizierte und spätere gültige Zeigerwechsel, aktiven Cleanup-Schutz,
Explizitbestätigung, Reopen-Proof und manipulierte/stale Proofs ab. Der
First-Page-Test mit Limit 2 beobachtete genau drei Cursor-Records (zwei
zurückgegebene plus Lookahead). Korruptes Fixture-Metadatum, Record und
Count/Seiten-Widerspruch wurden abgelehnt. No-Create, fehlende/überlaufene
Revision sowie vorhandenes und unerwartet erweitertes Schema wurden ebenfalls
abgelehnt.

## Grenzen und Konsequenz

Der Component-Quelltext besteht den ES5-Grammatik-Parser. Samsungs
[Web-Engine-Kompatibilitätsmatrix](https://developer.samsung.com/smarttv/develop/specifications/web-engine-specifications.html)
listet IndexedDB und Web Cryptography für den Tizen-4.0-Web-Engine-Zweig.
Das ist eine dokumentierte Support-Angabe, kein Test des konkreten 2018-TV.

`verifyRestart()` scannt vollständig nur das synthetische Format
`{key, value: "fixture-<key>"}` mit maximal 50.000 Records und vergleicht den
persistenten Prüfpunkt, Instanz-/Revisionsstand sowie beide Slot- und
Wechsel-IDs. Ein iframe-Reopen kann diese Methode bestehen, beweist jedoch
keinen Prozessneustart; die fernbedienbare Owner-UI verwirft den Proof und
besitzt keine Cleanup-Aktion. Der separate Lifecycle-Harness beendet Chromium
vollständig, wartet den Prozess-Exit ab und startet mit demselben temporären
Profil und derselben Origin neu. Nur dieser Host-Harness verwendet die externe
Lifecycle-Beobachtung als Voraussetzung, bevor er die separate,
synthetische Cleanup-API aufruft. Das ist ein Browserprozess-Neustarttest,
aber kein Betriebssystem- oder TV-Neustartnachweis.
Die Implementierung
wehrt keine direkte externe/manuelle Datenbankmanipulation, alte oder
abweichende Schreiber, Quota-/Power-Loss-Fälle, Browser-Mehrprozessdetails oder
native Tizen-Scheduling-Unterschiede ab. Die Prüfung ist kein Beweis für
reale StreamX-Katalogrecords und keine Tizen-4.0-Ausführung.

Der aktive Produktcode und sein bestehendes Schema bleiben unberührt. Es gibt
keine Migration, keinen Produktstartpfad und keine Aussage über native Quota,
Performance oder TV-Akzeptanz. Vor jeder Produktübernahme wären ein separates
Designreview, weitere native Restart-/Crash-/Quota-Tests, erneute vollständige
Validierung und später ein autorisierter signierter TV-Test erforderlich.
