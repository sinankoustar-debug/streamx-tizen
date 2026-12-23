# Phase 6C.2 – Reproduzierbares TV-Testprotokoll (Plan)

**Status:** zukünftiges Testverfahren, keine ausgeführten Tests oder
TV-Ergebnisse. Diese Dokumentation allein erstellt keine Test-App, signiert
oder installiert kein Paket und autorisiert keinen TV-Zugriff.

Alle nachfolgenden Schritte sind **geplant**. Sie beschreiben Kriterien für
eine spätere, separat freizugebende Labor-App und behaupten nicht, dass die
vorhandenen Dateien diese Funktionen anbieten oder dass das Verfahren jetzt
ausführbar ist. Vor einer TV-Ausführung müssen App, Grenzen, Steuerung,
Validierung und sichere Bereinigung am konkreten Code/Paket geprüft werden.
Die bestätigte Freigabe belegter Messlaufplätze ist nur hostseitig getestet.
Der Nachweis tatsächlicher Lese-/Schreibüberschneidungen und ein abgesicherter
Schnellstart fehlen weiterhin. Die Labor-UI erfasst beim Wechsel eine begrenzte
Leseprobe anhand der Schreibbatch-Ereignisse; eine Zeitüberschneidung beweist
keine physische Parallelität. Beim Wechsel wird die Verzögerung vom
keydown-Handler bis zum Timer-Callback gegen abgeschlossene Schreibintervalle
abgeglichen; das ist keine gesamte Fernbedienungslatenz. Ein getrennter
Fenced-IDB-Owner-Schnellstart ist inzwischen hostseitig vorhanden; der
bisherige A/B-Produktpfad hat dadurch keinen schnellen Start erhalten. Die
Voraussetzungen für einen TV-Lauf sind damit nicht erfüllt.

## Neustart-Prüfpunkt: aktuelle Hostgrenze

Die Owner-Labor-UI kann jetzt manuell einen dauerhaften Prüfpunkt speichern,
der Instanz, Revision, beide Generationen und die Wechselkennung bindet. Ein
vollständiger aktiver Scan nach einem Dokument-Reopen vergleicht diesen
Prüfpunkt. Das ersetzt **keinen echten App-/TV-Prozessneustartnachweis**.
Samsung dokumentiert Tizen-4.0-`contextId` als laufenden App-Kontext, aber
keine Stabilitäts-/Nicht-Wiederverwendungsregel für Neustarts; der
Statuslistener bietet keine dokumentierte Ereigniswiedergabe. Der strenge
Neustartpfad erhält daher keinen TV-Nachweis durch Prüfpunkt, Reload oder
Vollscan. Eine gesonderte Owner-Aktion darf seit PR-Kommentar 7985796871
ausschließlich synthetische Labordaten nach frischer aktiver Vollprüfung und
expliziter Warnung/Bestätigung ohne diesen Nachweis bereinigen. Sie entfernt
den Rückfallkatalog; dessen Beständigkeit nach echtem Neustart ist unbestätigt.
Dies ist keine TV- oder Produktionsfreigabe. Keine Berechtigung oder private
Service-App wird hier vorgeschlagen.

Der Host-only Test
`node labs/phase-6c2-idb/tests/run-owner-process-restart.js` startet zwei
getrennte Chromium-Prozesse auf demselben temporären Profil und derselben
Origin. Nur sein externer Runner kennt den beobachteten Exit und veranlasst
die explizit bestätigte synthetische Cleanup-Operation; danach wird A→B→A
über die Labor-UI wiederholt. Diese Durchführung ist ausdrücklich kein
physischer TV-Test. Die spätere separate Owner-UI-Ausnahme beansprucht keinen
Prozessneustart; andere bestehende A/B-Laboraktionen wurden nicht geändert.

## Ziel und Vergleich

Vergleiche bei identischer synthetischer Last:

- **A:** zwei Generationen in einer Katalog-Datenbank.
- **B:** zwei benannte Katalog-Datenbanken.

Erfasse A → B und B → A, inklusive Wiederholung und vertauschter Slotrollen.
Leerlaufpfade getrennt von Zugriffen während des Schreibens messen. Das
Protokoll prüft die Hypothese; es setzt keinen Gewinner, keine getrennte Quote
und keine Produktionslösung voraus.

## Geplante Freigabe und Sicherheitsvorbereitung

1. Vor Installation oder Ausführung separate Freigabe für signiertes
   Lab-Paket und physisches Testgerät einholen. Die Aufgaben #81/#83 untersagen
   eine TV-Aktion im Rahmen der Entwicklungsarbeit; dieses Protokoll hebt das
   nicht auf.
2. Prüfe am finalen Lab-Paket die eigene Paket-, App- und Widget-ID, Tizen-
   Version und den eindeutigen Labornamen. Die konkreten 6C.2-IDs sind offen:
   vorab dokumentieren und gegen StreamX sowie frühere Labs auf Kollision
   prüfen. Nicht mit einem Produktionspaket fortfahren.
3. Sicherstellen, dass der Paketinhalt offline arbeitet, ausschließlich
   synthetische `synthetic://`-Bezeichner nutzt, nur eine feste eigene
   Datenbank-Allowlist öffnen kann und weder zusätzliche Berechtigungen noch
   Netzwerkzugriff anfordert. Niemals echte Playlistquellen, Zugangsdaten oder
   Nutzerdaten eingeben.
4. Labordatenbanken vor jeder Variante ausschließlich über einen ausdrücklich
   bestätigten Laborpfad prüfen/bereinigen. Kein Enumerieren, Öffnen, Löschen
   oder Verändern produktiver Datenbanken. Nicht durch Vollschreiben eine
   Quoten-/Kapazitätsgrenze suchen.
5. Einmalig Gerät, Tizen-Version, App-Build/Quell-SHA, Datum, Bediener,
   Strom-/Netzstatus (Netzwerk sollte nicht genutzt werden), Auflösung soweit
   sichtbar, Lauf-ID und Fotos nur synthetischer Bildschirminhalte erfassen.
   Gleiche Geräte- und Startbedingungen für die gepaarten Varianten verwenden.

## Geplanter Last- und Laufplan

Für die direkte Wiederholung der übermittelten Messung: **50.000 synthetische
Datensätze je Katalog**, gleiche deterministische Datengenerierung und
dieselben Medien-/Gruppen-/Indexprüfungen in A und B. Bei diesem Austausch
liegen zwei Generationen vor. Die 6C.1-Vorgabe begrenzte den dortigen Bestand
auf höchstens 50.000 Einträge je Generation und 100.000 insgesamt; sie ist
keine Erlaubnis, die Grenze im konkreten 6C.2-Paket zu überschreiten. Vor
jedem Versuch die implementierten, dokumentierten Grenzen prüfen; bei
Abweichung oder fehlender Begrenzung nicht starten.

1. Lauf 1: A, dann B. Lauf 2: B, dann A (Slotrollen vertauscht). Für eine
   belastbare Aussage beide Reihenfolgen mit mindestens drei vollständigen
   gepaarten Wiederholungen durchführen, sofern Zeit- und Lastgrenzen dies
   zulassen. Das ist ein vorgeschlagener Mindestplan, keine Aussage über
   bisherige Wiederholungen. Jede Variante in einem Paar nutzt dieselben
   Daten, Mengen und Bedienfolgen. Datensätze zwischen Läufen nicht
   stillschweigend behalten oder wiederverwenden: protokolliere jeden
   bestätigten Labor-Ausgangszustand.
2. Vor dem Versuch Bestandsinventur und logische Schätzung beider
   Generationen erfassen. A/B dürfen nicht gleichzeitig zusätzliche
   Datenbestände halten, sofern die freigegebenen Lab-Grenzen das nicht
   ausdrücklich zulassen.
3. Für jede Variante in fester Reihenfolge messen: Erstaufbau; vollständigen
   Katalogwechsel; Schließen und echten App-Neustart; Neustartnachweis mit
   vollständiger Prüfung; erste Bereinigung einschließlich Untervorgang
   „inaktiv prüfen/löschen“; Stilllegung; letzte Bereinigung. Aktiven Bestand
   nie löschen. Nur nach erfolgreicher Prüfung und expliziter Bestätigung
   inaktiven Laborbestand bereinigen. Logische Leere ist keine physische
   Freigabe.
4. Je Variante die sechs Pfade **Öffnen, erste Liste, Gruppe, Seite,
   Indexsuche, Nachbarsender** sowohl im Leerlauf als auch während des
   Schreibens prüfen; Eingabeverzögerung separat für beide Phasen erfassen.
   Für jeden Pfad je Phase mindestens drei Proben anstreben; Anzahl und
   fehlende Proben ausweisen. Keine Probe aus einer Phase in die andere
   übernehmen.
5. Für alle Zeitmessungen Start-/Endereignis, Einheit ms, Probenzahl,
   Einzelwerte, Median, p95, Ausreißer (mit Regel), Fehler und Abbrüche
   aufzeichnen. Messwertspeicher nicht so begrenzen, dass ältere relevante
   Lauf-/Schreibproben durch spätere Leerlaufwerte verdrängt werden.
6. Nach jeder Phase aktive Generation, Zustand/Marker, erwartete und
   geprüfte Datensatzanzahl, logische Bytes und Lauf-ID erfassen. Bei jedem
   Neustart App vollständig beenden und neu starten; DB schließen,
   Seiten-Reload oder App-internes Öffnen zählt nicht als Neustartnachweis.
7. Nach vollständigem Lauf nur die kontrollierte Laborkonfiguration für die
   nächste Variante herstellen. Das Verfahren muss durch eigenen
   Eigentumsmarker, Namens-Allowlist, Inaktivitätsprüfung und Bestätigung
   verhindern, dass fremde oder aktive Testbestände gelöscht werden.

## Geplante Sofort-Abbruchkriterien

Bei nativer oder simulierter Quota, unerwartetem Datenbanknamen, fehlendem
Eigentumsmarker, Fehler/Abweichung der Vollprüfung, fehlendem Datensatz,
Blockierung, Zeitlimit, App-/TV-Hänger, Abbruch, unklarem Commit/Zeiger oder
unterbrochener Bereinigung: **sofort stoppen**. Nicht automatisch erneut
schreiben, veröffentlichen oder löschen. Fehlerart als `NATIVE` oder
`SIMULATED` unterscheiden. Lauf-ID, Phase und whitelisted Fehlercode sichern;
keine URL, Providerdaten oder persönlichen Informationen fotografieren.
Nach sicherem Beenden erst den zuletzt bestätigten Zustand prüfen lassen.
Bei unklarem oder gesperrtem Zustand keine Fortsetzung auf eigene Faust.

## Vorlage je Lauf

| Feld | Eintrag |
| --- | --- |
| Lauf-ID / Datum / Bediener | |
| TV-Modell / Tizen-Version | |
| Paket-ID / App-ID / Widget-ID / Build-SHA | |
| Variante / Reihenfolge / Wiederholung / Slotrollen | |
| Datensätze je Generation / synthetischer Datengenerator-Version | |
| Ausgangsinventur / logische Bytes | |
| Phase / Start- und Endereignis / ms | |
| Zugriffspfad / Leerlauf oder Schreiben / Einzelproben | |
| Median / p95 / Ausreißerregel und Werte | |
| Erwartete / tatsächlich validierte Datensätze | |
| Veröffentlichung / Neustartvollprüfung / aktiver Zeiger | |
| Bereinigung: inaktiv bestätigt / logisch leer verifiziert | |
| Fehlercode / native oder simulierte Quote / Abbruchpunkt | |
| Fehlende Werte / Foto- oder Belegreferenz (synthetisch) | |

Ergebnisse je Lauf und Variante speichern; A → B und B → A nicht
zusammenfassen, solange Wiederholungen, Proben oder Phasen fehlen. Für den
Vergleich die vollständigen Lauf-IDs, sämtliche Werte, Abbrüche und
Auslassungen beibehalten. Keine Schätzung als natives Quota-/RAM-/
Flash-Maß ausgeben.

Host-/Chromium-Ergebnisse gehören in einen getrennten Abschnitt oder Bericht
mit eigener Umgebung und Lauf-ID. Sie sind keine TV-Läufe und dürfen weder
mit TV-Stichproben gepoolt noch als Bestätigung der TV-Leistung dargestellt
werden.

## Ziele und Bericht

Die in #83 genannten Werte sind **unbestätigte Ziele**: Erstimport **<60 s**,
Synchronisierung **<90 s**, Start **<5 s**, erste Liste **<50 ms** und Gruppe
**<50 ms**. Protokolliere sie als Zielvergleich, nicht als Garantie. Der
Vergleich mit 1.4.2 braucht einen separat verfügbaren, gleichen Testaufbau;
ohne diesen Vergleich bleibt die Forderung „keine Verschlechterung“ offen.
Ein erfolgreicher Test bei synthetischen 50.000 Datensätzen belegt nur genau
diese Last, diesen Build und dieses Gerät.

Bericht muss die gelieferten 6C.1-Werte getrennt von neuen Läufen,
Host-/Chromium-Ergebnissen und Fehler-Simulationen halten. Keine
Produktionsfreigabe, Migration, native Quota-Aussage, physische
Platzfreigabe oder allgemeine TV-Leistung aus einem Einzelgerät ableiten.
Ein negatives, unvollständiges oder zu kleines Ergebnis ist offen bzw. ein
Grund zum Stoppen, nicht automatisch ein Beweis für eine andere Architektur.
