# 1.3.3 candidate note – reset and index diagnostics

The 1.3.3 local candidate refuses a manual reset while startup, sync, or
another protected operation is active rather than cancelling an in-flight
sync. A successful manual import after reset does not perform an extra reload
that would replace its completion message. Host regressions verify the
catalog-only reset, retained source/settings/resume state, explicit re-import,
and interrupted-reset behavior. The owner-reported TV observation that the
source address was unavailable after reset was not reproduced on a TV; whether
the value was removed or merely not displayed remains unknown.

The series-index logical-size estimate is only a serialized-size estimate of
selected derived metadata. It is not a measurement of IndexedDB, native quota,
heap, TV RAM, or physical storage.

# 1.3.2 – Reset and storage diagnostics

The confirmed manual catalog reset is a separate recovery operation, not a quota
fallback. It first cancels reads/audits, requests AVPlay stop, and waits until the
native player is in an allowed safe state; if that cannot be established within
the bounded wait, deletion is refused. The transaction clears only catalog
entries and catalog metadata, removes the active catalog pointer and quarantine,
and preserves the playlist source in the existing reset-source setting. Selection
and other app settings remain in their existing app-state store; resume history
remains in its independent LocalStorage slot. Cancellation leaves the active
catalog intact. A subsequent import is still an explicit user action.

The existing storage-info action now totals the serialized sizes of each current
entry and metadata record instead of estimating the whole store from one sample.
This is a logical JSON-size estimate only: it excludes native indexes, IDB
overhead, journaling and flash compaction. Native quota and physical free space
remain unknown. `REPO_QUOTA` and other sync errors never trigger this reset.

These are host-model verified behaviors, not proof of AVPlay stop timing, native
quota release or crash durability on Samsung hardware. See the
[1.3.2 implementation report](STREAMX-1.3.2-IMPLEMENTATION-REPORT.md).

# StreamX 1.3.1 – Speicherlebenszyklus und Quota

Stand **10.12.2026**, Quelle `bda412a7…` / Produkt `370c03b7…` gegen lokale 1.3.1.
Priorität B, gemeinsam mit den übrigen Korrekturen. Keine privaten Daten gelesen.

## Nachgewiesene Codeursachen und unbekannte Geräteursache

`app.js:failure()` bildet `REPO_QUOTA` auf die gemeldete Speichermeldung ab.
`js/idb-store.js:safeError()` bildet native `QuotaExceededError` darauf ab;
Transaktions-/I/O-/Abbruchfehler behalten andere sichere Codes. Ein Gerätestack,
die genaue fehlschlagende Operation und native Kapazitätswerte liegen nicht vor.
Der Codepfad ist belegt; die vollständige physische Ursache ist nicht bewiesen.

`catalog-repository.js:cleanupOwned()` schützte **active + previous + lease.stage**.
Ein dritter Import musste damit drei Generationen gleichzeitig halten. `fail()`
gab die Lease frei, räumte fehlgeschlagene Batches aber nicht unmittelbar auf.
Bereinigung fand Generationen ausschließlich über vorhandene Katalogmetadaten;
Einträge/Gruppen ohne solche Metadaten konnten übrig bleiben. Diese drei
Codebefunde wurden vor der Korrektur mit synthetischen Regressionen reproduziert.

Der bestehende Record hält normalisierte Felder und eine kollisionsfreie lange
`stableId`, die Metadaten und URL enthält; drei Eintragsindizes und zwei
Metadatenindizes benötigen zusätzlich Platz. Das ist der bestehende Datenvertrag,
kein in 1.3.1 neu eingeführtes Duplikat. Keine Verkürzung der Identität, Entfernung
von Indizes oder Schemaänderung ohne gesonderte datenerhaltende Migration.

## Sicherer neuer Ablauf

1. Manuelle Sync exklusiv per bestehender Lease übernehmen; aktuelle Generation
   **vollständig** prüfen, gegebenenfalls vorheriges nachweislich gültiges Paar
   wiederherstellen. Ohne solchen Nachweis keine vollständige ältere Generation
   als Platzmaßnahme löschen.
2. Nur beim ausdrücklich angeforderten Import: vorigen älteren Recoveryzeiger
   nach konsistenter aktiver Vollprüfung atomar abtrennen (`retirePrevious`,
   gleicher aktiver Katalog und gleiche URL). Dann veraltete Generation löschen.
   Crash davor: beide Paare erhalten. Crash danach: der gerade vollständig
   geprüfte aktive Katalog bleibt unverändert. Kein aktiver Datensatz wird gelöscht.
3. Nicht geschützte Staging-/Validating- und bekannte veraltete Complete-Daten
   entfernen. Zusätzlich über generationenweise Keyset-Sprünge verwaiste Einträge
   und Gruppen ohne Katalogmetadaten finden; **kein Vollscan aller aktiven Einträge**.
4. Jede Löschtransaktion erneuert die Lease und prüft erneut active, previous und
   fremdes staging. Höchstens **250 gelöschte Datensätze je Transaktion**;
   Katalogmetadaten erst nach Einträgen und Gruppen löschen. Unterbrechungen bleiben
   wiederauffindbar. Unbekannte Formate/inkonsistente fremde Daten nicht blind löschen.
5. Separates Staging wie bisher, Parser-Backpressure/250er-Limit, volle persistierte
   Inhalts-/Duplikat-/Gruppenprüfung, Preview, abschließender atomarer Publish.
   Nach Erfolg ist der vorher aktive Katalog wieder die neue Recoverygeneration.
6. Bei Fehler/Abbruch eine gesonderte Cleanup-Capability unter derselben Lease
   verwenden, damit die abgesagte Operation keine Cleanup-Callbacks unterdrückt.
   Eigenen Stage-Schutz lösen, ausschließlich die fehlgeschlagene Generation
   begrenzt entfernen, dann Lease freigeben und ursprünglichen Fehler melden.
   Schlägt auch Cleanup fehl, aktiven Katalog erhalten und `cleanupIncomplete`
   anzeigen; späterer expliziter Retry/Startup-Cleanup kann fortsetzen.

Nach einem echten Prozessende kann eine noch nicht abgelaufene Lease das
Cleanup bzw. den nächsten Import zunächst sperren (Standardlease **120.000 ms**).
Ein aktiver gültiger Katalog bleibt lesbar; die Lease wird nicht unsicher gestohlen.
Die modellierten Wiederanlaufzustände verwenden ausdrücklich abgelaufene Leases;
sie ersetzen keinen physischen Prozessabbruch auf dem TV.

Im Normalfall während des Imports **eine aktive + eine neue** statt drei vollständiger
Generationen. Es werden mindestens zwei Kataloge gleichzeitig benötigt. Diese
Anforderung wird nicht zugunsten einer ungesicherten In-place-Ersetzung aufgegeben.
Während Speicherpflege/Import bleiben die aktiven URLs, UI und Wiedergabe erhalten.

Kein automatischer erneuter Download nach Quota: bereits vollständig bereinigter
Preflight lässt keinen belegten zusätzlichen Platzgewinn für einen identischen
zweiten Import erwarten. Das Entfernen der soeben gescheiterten eigenen Batches
allein würde nur dieselbe Quota erneut erreichen. Ein weiterer Versuch erfordert
erneute Nutzeraktion; keine Retry-Schleife oder stillschweigende neue Nutzerabsicht.

## Messgrößen und Privileg

Die sichtbare bestehende Diagnose zeigt ausschließlich feste Phase/Fehlercodes,
entfernte Generationen/Datensätze und offene Bereinigung. **Native Quote, Belegung
und RAM bleiben unbekannt.** Keine Anbieter-/Generations-/Gruppen-/Sender-IDs,
URLs, Zugangsdaten oder Inhalte im Diagnosebericht. UI-Fehler enthalten nur
sanitisierte `REPO_*`-/`CATALOG_*`-Codes zusätzlich zum verständlichen Text.

- Import-RAM: Response-Text, Parserbatch, jeweils begrenzte DB-/UI-/Serienfenster;
  Node-Heap enthält zusätzlich das komplette Hostmodell und ist keine TV-RAMmessung.
- Dauerhafter Bedarf: Einträge, Metadaten, Generationen, native Indizes/Journal/
  Freispeicherverwaltung. Die logischen JSON-Bytes des Hostmodells **ohne** native
  Index-/Dateioverheads sind weder echte Datenbankgröße noch Gerätequote.
- Gelöschte und bestätigte Modellzeilen beweisen keine sofortige physische
  Flashkompaktierung/Freigabe durch den Samsung-Runtime.

Offizielle Samsung-Dokumentation führt `http://tizen.org/privilege/unlimitedstorage`
für IndexedDB auf ([W3C/HTML5 Storage](https://developer.samsung.com/smarttv/develop/api-references/w3chtml5-api-references.html),
[Manifestprivilegien](https://developer.samsung.com/smarttv/develop/guides/fundamentals/configuring-tv-applications.html),
abgerufen 10.12.2026). Daraus folgt keine gemessene Kapazität oder garantierte
Abhilfe auf diesem 2018-TV. Die isolierte Baseline hat 62.000 synthetische Records
vollständig geprüft; UnlimitedStorage, Ressourcenlimits und harter Prozessabbruch
blieben ausdrücklich ungetestet ([Schritt 0](PHASE-1-STEP-0-REPORT.md)).
**Manifest/Privilegien unverändert**, keine vermeintliche Quota-Erhöhung implementiert.

Wenn auch zwei Generationen nach Cleanup nicht passen: aktiven Katalog behalten,
Fehler mit Code anzeigen und Import stoppen. Datenerhaltende spätere Optionen
sind ein gesondert freigegebener Gerätevergleich des dokumentierten Privilegs oder
eine explizit vom Nutzer begrenzte Importauswahl. Größere Speicher-/Deltaverfahren
brauchen eigene Freigabe und Migrationsprüfung; hier keine Schemaänderung,
Deinstallation, Datenbanklöschung oder aktive Datenfreigabe.

## Prüfung

Automatisierte synthetische Tests prüfen alte/new Paare, begrenzte Löschung,
sofortigen Stage-Cleanup, fehlgeschlagenen Cleanup mit späterem Retry, verwaiste
Daten, abgelaufene Lease, unterbrochene Stagingzustände, neue Auswahlremaps und
Quota-Injektion. Große Importe **75.000/100.000/200.000** mit anschließendem
simulierten Quota-Abbruch und Wiederöffnung/Vollprüfung werden ausgeführt.
Exakte Ergebnisse/Messwerte im [Implementierungsbericht](STREAMX-1.3.1-IMPLEMENTATION-REPORT.md).
Modelle sind keine Nachweise einer echten Kapazitätserschöpfung oder eines
physischen Crashs. Neue TV-Synchronisierung nach Update bleibt erforderlich.
