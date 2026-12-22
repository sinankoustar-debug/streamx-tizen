# ADR-0002 – Eigentum und Fencing im 6C.2-Labor

**Status:** Entwurf für den damaligen Protokollvorschlag. Ein separater
synthetischer Component-Prototyp ist inzwischen in
[ADR-0003](ADR-0003-fenced-idb-component.md) implementiert und auf Chromium-IDB
geprüft. Keine Produktintegration, Migration oder Freigabe. Dieses Modell ist
weiterhin kein IndexedDB- oder TV-Test.

## Problem und Entscheidungsvorschlag

`storage.js` prüft `controlRead` und schreibt `pending` in getrennten
Transaktionen. Selbst ein atomares CAS dieser Kontroll-DB verhindert nicht,
dass ein pausierter Schreiber nach Wiederherstellung und Freigabe weitere
Batches in der getrennten Katalog-DB ausführt. `tests/fencing-model.test.js`
reproduziert dies als Negativkontrolle.

Für den **kleinsten zu untersuchenden Schnellstart** empfehlen wir Variante A
mit Kontrollzustand, Revisionsdatensatz und beiden Generationen in **einer**
Labor-DB. Jeder zustandsändernde Katalog-Batch und jede Löschtransaktion
prüft erwartete Instanz, Revision, Eigentümer, Sperre und Ziel in derselben
`readwrite`-Transaktion wie die Änderung. Auch Zeigerwechsel und
Bereinigungssperre sind dort atomar. Dies erfordert eine neue isolierte
Laborschema-Variante; das heutige A hat weiterhin eine getrennte Kontroll-DB.
Eine automatische Migration von Altbeständen wird nicht behauptet.
Dies ist eine vorläufige Empfehlung, keine bewiesene Lösung: Das Modell
prüft für diese Variante nur einen atomaren verspäteten Batch, nicht den
gesamten A-Lebenszyklus.

Variante B und die heutige getrennte Struktur brauchen dagegen ein lokales
Fence je wiederverwendbarer Generation/Slot. Eine Steuer-DB-Transaktion kann
keine Katalogtransaktion in einer anderen DB atomar einschließen. Nachfolgend
ist ein prüfbarer Protokollvorschlag, keine Aussage über vorhandenen Code.

## Getrennte Datenbanken: Reihenfolge und Invarianten

- Die Kontroll-DB speichert dauerhaft eine Instanzkennung und eine monotone,
  nicht zurückgesetzte Sequenz sowie höchstens einen ausstehenden Vorgang.
  Eigentumsmarker, Zustand, erwartete Instanz/Sequenz, zulässiges Ziel und
  neue Sequenz werden in **einer** Kontroll-`readwrite`-Transaktion geprüft
  und geschrieben. Konflikt oder Abort: keine Mutation, kein stiller Retry.
  Der Token `(Instanz, Sequenz, Ziel, Art)` ist nicht wiederverwendbar;
  ungültige, fehlende oder überlaufene Kennungen führen zum Stopp.
- Ein Slot hat einen dauerhaften lokalen Fence mit derselben Kontrollinstanz,
  höchster installierter Sequenz und Modus `closed`, `write` oder `delete`.
  Ein lokal installierter höherer Token verdrängt einen niedrigeren; eine
  verspätete Installation mit kleinerer oder gleicher Sequenz darf keine
  Berechtigung erneut öffnen. Die Fence-Installation selbst ist eine
  Katalog-`readwrite`-Transaktion. Tokens entstehen ausschließlich aus den
  dafür vorgesehenen, erfolgreich abgeschlossenen Kontrolltransaktionen.
  Diese Tokenherkunft ist eine Vertrauensannahme über alle beteiligten
  Implementierungen, keine lokal nachprüfbare datenbankübergreifende
  Transaktion.
- Jede Transaktion für **Einträge, Metadaten, Kandidatenmarker und jedes
  Löschbatch** liest und vergleicht den lokalen Fence in derselben Transaktion
  wie die Mutation. Nur exakt passender Token, Modus und Ziel berechtigen.
  Das gilt auch für späte Callbacks und Löschvorgänge; ein vorangehendes
  Lesen der Kontroll-DB oder ein `writeActive`-Flag genügt nicht.
- Vor einem Kandidaten oder einer Bereinigung reserviert ein Kontroll-CAS
  das genaue inaktive Ziel; die Bereinigung verlangt weiterhin ausdrückliche
  Bestätigung und vollständigen Neustartnachweis. Der Kontrollzustand bleibt
  während des gesamten Vorgangs gesperrt. Eine fehlgeschlagene Reservierung
  darf keinen Fence installieren und keinen Katalog ändern.
- Zum Abschluss oder bei Wiederherstellung wird per Kontroll-CAS ein
  **neuerer** Barrieretoken samt Phase dauerhaft reserviert. Danach wird der
  Slot lokal auf diesen Token und `closed` gesetzt. Erst nach bestätigtem
  Commit ist jede ältere Schreib- oder Löschberechtigung entzogen; ein vor
  der Barriere laufender Batch muss vorher abgeschlossen oder abgebrochen sein.
  Eine verspätete alte Fence-Installation kann `closed` nicht wieder öffnen.
  Erst danach dürfen Teilbestand geprüft, explizit bestätigt bereinigt und
  der Kontrollzustand per passendem CAS freigegeben werden. Vor Veröffentlichung
  muss der geschlossene Kandidat vollständig geprüft werden; der finale
  Kontroll-CAS prüft weiterhin den unveränderten Vorgang und Barrieretoken.
- Der aktive Zeiger bleibt bei diesem Vorschlag in der Kontroll-DB.
  Ein Schreib-Gate darf vor dem Wiederverwenden lokal erst nach nachgewiesener
  Abwesenheit des alten Slotbestands geöffnet werden; Löschfreigabe und
  Neustartnachweis bleiben eigenständige Voraussetzungen. Die Prüfung dieses
  Nachweises und des Fence erfolgt bei Slot-Mutationen innerhalb der
  jeweiligen lokalen Transaktion.
- Aktive Identität und Cleanup-Ziel werden beim Kontroll-CAS geprüft; während
  der Bereinigung verhindert die Sperre jede Veröffentlichung oder Vergabe
  eines anderen Ziels. Lokale Löschtransaktionen prüfen ihren Delete-Token und
  dürfen ausschließlich das reservierte Ziel ändern. Der aktive Bestand darf
  nicht gelöscht werden. Nach einem Abbruch bleiben frühere Teilbatches
  sichtbar und werden erst nach Barriere und bestehender Evidenzprüfung
  behandelt; Wiederverwendung des Slots erhält einen höheren Token.

Bei Absturz zwischen Kontroll-Intent und lokaler Barriere bleibt der Zustand
gesperrt. Ein Wiederanlauf muss einen neueren Recovery-Token per CAS
reservieren und die lokale Barriere bestätigen, bevor er fortfährt. Bei
unklarem Commit sind beide dauerhaften Zustände zu lesen; keine pauschale
Annahme über Erfolg oder Misserfolg. Es gibt keinen auf Zeitablauf beruhenden
Eigentumsentzug und keine datenbankübergreifende Atomarität.

### Grenzen der Instanz und Wiederherstellung

Ein lokal gespeicherter Instanzmarker ist Voraussetzung: fehlender,
beschädigter, widersprüchlicher oder unerwartet neu angelegter Store/Slot
führt zum Stopp, nicht zur stillen Initialisierung. Eine neue Kontroll-DB
darf eine alte Kataloginstanz weder übernehmen noch ihre Sequenz neu
interpretieren. Insbesondere entzieht das Löschen/Neuanlegen der Kontroll-DB
einem bereits geöffneten alten Fence **nicht** die Berechtigung; das zeigt
das Modell ausdrücklich. Neuinitialisierung benötigt einen gesonderten
Nachweis exklusiver Offline-Eigentümerschaft aller alten Kontexte oder bleibt
gesperrt. Auch das Löschen/Neuanlegen einer Katalog-DB ist nicht Teil dieses
Online-Protokolls. Alle beteiligten Schreiber müssen das Protokoll befolgen;
alte Programmversionen und externe Manipulation sind nicht abgewehrt.

## Konkrete spätere Zuordnung

In `storage.js` müssten `controlRead`/`controlWrite`, `write` und seine
`writeTransaction`-Batches, `publish`, `clearEmptyCandidate`, `remove` und
`deletePages` entsprechend umgestellt werden; reine Messwertupdates bleiben
revisionsneutral. Die globale Abbruchliste muss Vorgängen zugeordnet werden,
damit ein Abbruch nicht fremde Transaktionen abbricht. In `core.js` müssen
`initialize`, `exchange`, `verifyRestart`, `retire` und `cleanup` geprüfte
Snapshots/Tokens bis zum bestätigten Commit weiterreichen; die UI muss die
Bestätigung an Ziel **und Revision** binden. Bestehende Vollprüfung und
Neustartnachweis dürfen nicht durch Fence oder Schnellstart ersetzt werden.

## Prüfgrenze

Das deterministische Node-Modell abstrahiert Transaktionen als atomare
Funktionsaufrufe und betrachtet ausgewählte Unterbrechungspunkte; Kontroll-
und Katalogzustand sind dabei in einem Modellobjekt und ihre Commit-Schritte
getrennte Methoden. Es untersucht nicht alle möglichen Interleavings. Es testet
keine tatsächliche IDB-Scheduling-, Abort-, Upgrade-, Mehrprozess- oder
Tizen-Implementierung, keine Quota und keine kryptographische Eindeutigkeit.
Es modelliert die Vollprüfung und den Neustartnachweis nur als erfolgreiche
Voraussetzungen, nicht deren tatsächliche Durchführung; Metadaten und
Kandidatenmarker sind nicht getrennt modelliert. Auch der lokale Instanzanker
und die legitime Tokenvergabe sind Modellannahmen. Ein zu Unrecht erzeugter
höherer Token wird vom Modell nicht abgewehrt.
Auch die tatsächliche Abfolge der Vorbedingungen und parallele andere
Zustandsübergänge müssen vor Implementierung unabhängig geprüft werden.
Danach sind separate native IndexedDB-Mehrkontexttests, Reload-/Abbruchtests
und ein späterer signierter TV-Test erforderlich. Keine Leistungsaussage,
kein TV-Zugriff und keine Freigabe aus diesem ADR.

Lokale Befehle (Repositorywurzel; Node 24.22.1):

```sh
node --expose-internals --test labs/phase-6c2-idb/tests/fencing-model.test.js
node --expose-internals --test labs/phase-6c2-idb/tests/*.test.js
node --expose-internals labs/phase-6c2-idb/tests/validate.js
node scripts/prepare-release.js --check
```

Ergebnis: Modell 15/15, gesamte Node-Suite 90/90; ES5-/Isolationsvalidator
und Release-Allowlist bestanden. Diesmal kein nativer IndexedDB-Lauf; frühere
Host-/Browserergebnisse gelten nicht als Nachweis dieses Protokollmodells.
