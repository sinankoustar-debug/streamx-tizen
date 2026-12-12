# Isolated Tizen 4.0 IndexedDB Probe

This is a standalone diagnostic TV web app for the Samsung 2018 / Tizen 4.0 IndexedDB compatibility gate. It is not StreamX and must not be used to build or package StreamX.

## Issue #12: isolated bounded capacity screen

The new **Isolated bounded capacity experiments** button opens a separate
screen, initially locked and without storage access. Baseline users first
reveal the legacy button panel; entering the capacity screen does not require
the legacy schema/write permission. Both variants require their own explicit,
one-run capacity write permission even for verification (it claims a
probe-only ownership marker); reset and exclusive recovery require separate
confirmation. The default profile is 100 synthetic rows of 768 bytes in
50-row batches. Package isolation does not isolate shared physical storage:
stop immediately on quota errors, never fill the TV, and do not start if
production data or available space is at risk. Follow the recovery protocol
before resuming after interrupted work.

See [the exact protocol, TV evidence versus hypotheses and host results](../../docs/STREAMX-TV-STORAGE-PROBE.md).
It uses only new variant-specific `*-capacity-v1` databases, deterministic
production-shaped records/indexes and bounded append, abort, cleanup, reset and
reopen verification. It never opens the legacy databases or production storage.
There is no automatic fill or cleanup. The existing package IDs, manifests and
legacy test algorithms are preserved. New files are copied only by the isolated
build helper; no build/signing/device action is performed by this task.

Host checks (not TV evidence):

```sh
node --expose-internals --test tests/tizen4-idb-probe/host.test.js
```

## Isolation identities

| Variant | Package name | Application ID | Widget ID | IndexedDB name |
| --- | --- | --- | --- | --- |
| Baseline | `Sx4bA1dP01` | `Sx4bA1dP01.ProbeBaseline` | `http://streamx-idb-probe.invalid/tizen4/baseline/widget` | `tizen4-idb-probe-baseline-v1` |
| Unlimited Storage | `Sx4uA1dP02` | `Sx4uA1dP02.ProbeUnlimited` | `http://streamx-idb-probe.invalid/tizen4/unlimitedstorage/widget` | `tizen4-idb-probe-unlimitedstorage-v1` |

The legacy variants use different database names, metadata-store names, record-store names, index names, upgrade-store names, upgrade-index names, and record-key prefixes. The probe never accesses `localStorage`, never enumerates databases, and opens only the legacy or capacity database explicitly named for its own variant. It does not include StreamX source or `playlist-config.js`, and it performs no network requests. All stored rows are fixed synthetic labels.

The baseline manifest has no storage privilege. The second manifest adds only `http://tizen.org/privilege/unlimitedstorage`. Both manifests use Tizen 4.0 and the Samsung TV profile. Their package, app, and widget IDs differ from each other and from StreamX.

## Build

Use the isolated helper from this project directory or by its path:

```sh
TIZEN_CERT_PROFILE="YourLocalProfile" bash tests/tizen4-idb-probe/scripts/build-tizen4-idb-probe.sh baseline
TIZEN_CERT_PROFILE="YourLocalProfile" bash tests/tizen4-idb-probe/scripts/build-tizen4-idb-probe.sh unlimitedstorage
```

The helper creates a temporary work directory, copies only the selected variant's `config.xml` plus the shared legacy/capacity HTML and JavaScript into it, injects that variant's storage names, and runs Tizen CLI build/package commands there. It does not call `scripts/build-wgt.sh`, read the StreamX `config.xml`/`index.html`, access `playlist-config.js`, or install the package. The resulting WGT is copied to `${TMPDIR:-/tmp}/tizen4-idb-probe-artifacts/` unless a second output-directory argument is provided. Artifacts stay outside the repository by default and must not be committed.

No build or installation is performed by the source files themselves. Build and install only when explicitly authorized and when a local Samsung signing profile is available. Install/uninstall commands must always target the exact probe package name.

## Remote-control test sequence

1. Launch the selected variant. Confirm the visible variant and database name match the WGT being tested.
2. Select **1 - Open and verify schema**. This opens/creates the variant database, creates its own metadata and record stores, and checks both indexes.
3. Select **2 - Verify indexes and cursor**. The test scans the synthetic seed rows through the kind index and cursor.
4. Select **3 - Write 2,000**, **4 - Write 10,000**, or **5 - Write 50,000**. Each size uses 250 records per read/write transaction (the final batch can be smaller). Every committed batch displays its count, cumulative committed count, and elapsed time. The result list retains each batch row for the current run. Repeated runs overwrite the same variant/size keys rather than growing the database. A write/Quota error stops immediately; no later batch is started and no storage-exhaustion loop is used.
5. Select **6 - Multi-write abort**. The test first commits two known baseline records. It then queues multiple writes, a replacement, a deletion, and a metadata write in a single transaction and explicitly aborts it. A later read transaction handles every read request's success and error event. It passes only if all expected-new keys and metadata are absent, both confirmed records are read successfully and unchanged, and all expected reads completed.
6. Select **7 - Controlled schema upgrade**. The test opens only this variant's database, commits a known record, closes the connection, opens the same database at its current version plus one, and adds the variant's upgrade store/index if missing. It then verifies the higher version, schema, and preserved committed record. Repeating the test upgrades one version at a time. Baseline additionally requires the upgrade event in the current run and explicitly distinguishes a newly created schema from an already existing schema. A version bump with an existing schema is not reported as a new schema creation. Unlimited Storage retains its previous behavior/output.
7. Select **8 - Save restart marker**. Wait for the visible committed result, then fully stop the app using Tizen Studio/Device Manager. A Home-screen switch alone is not a full restart.
8. Relaunch the same variant and select **9 - Verify restart persistence**. The marker must be present. Record the visible run ID, status, and elapsed time for each operation. Repeat with the other variant independently.
9. Compare the variants' open, write, upgrade, transaction, and restart results. Do not fill the TV's storage intentionally. If a quota error occurs, stop that run and record only the safe error name and test step.
10. Before and after probe installation, launch, and removal, verify StreamX remains installed and starts with its prior state. Do not expose or record any saved playlist URL. The probe itself must not inspect StreamX storage.

## Visible diagnostics and data safety

Every button-triggered run receives a variant-prefixed timestamp/counter/random run ID. The TV screen shows run ID, test status, and elapsed milliseconds. Result rows contain only the static operation name, total/batch counts, duration, and sanitized DOM error name; raw exception messages and stack traces are not displayed. No playlist, URL, provider data, or credentials are used.

Do not delete either legacy probe database as part of normal test execution. The capacity screen's explicitly confirmed reset clears only its own three catalog stores. For legacy test data cleanup, remove only the exact probe app through Tizen tooling under separate authorization; uninstalling the probe must never be directed at StreamX's package or app ID.

## Baseline extension: updating the already installed TV probe

The Baseline widget/package version is now **1.1.2** (previously 1.1.1). This changes only the widget version in its manifest: app/package/widget IDs, database identity, namespaces, Tizen 4.0 requirement and privileges remain unchanged. The Unlimited Storage manifest stays at its previous version. Widget version and IndexedDB version are independent.

The recorded TV database is already **version 2**. Neither the database name ending in `-v1` nor the metadata label `v1` is an instruction to reopen version 1. All normal opens omit a version. Explicit upgrade experiments request the currently read version plus one. No downgrade, database deletion, automatic migration, repair, seed write or startup database open is performed by the extension.

For a later, separately authorized update, use the same Baseline package/app/widget identities and the same signing identity. **Update the installed Baseline without uninstalling it first.** Do not use the Unlimited Storage package. Verify that the installation operation is an update retaining app data. Whether a particular installer preserves data must be confirmed on the TV; an empty database must not be silently repopulated.

Immediately after that update:

1. Leave **Schreibtests: GESPERRT** unchanged. Leave resource measurement off for the first inventory pass. The app starts without a database operation.
2. Select **2.000 vollständig lesen**, then **10.000 vollständig lesen**, then **50.000 vollständig lesen**. Do not select any of the original tests first: even their read-looking actions use the old initializing open helper and therefore require the explicit write/schema release in Baseline.
3. Record each run ID, counts, errors and total duration before starting the next run. The original result list is cleared at the start of each test. No result file is automatically written or sent by the app.
4. If any data is missing, malformed, or unreadable, stop and retain the evidence. Do not fix it by rerunning a write test. Opening a nonexistent database in the extension aborts its creation transaction. Missing stores/indexes cause failure, not repair.
5. After inventory results are secured, focus **Schreibtests: GESPERRT** and press OK once if the subsequent experiment needs write/schema actions. Confirm both the button and the additional text say **FREIGEGEBEN**. On a fresh installation this is also the deliberate route to the original schema/write tests. The release is memory-only and resets at every start. Passing read tests never releases it automatically.

### Baseline 1.1.2: shared activation and optional event diagnostics

The native checkbox has been replaced by a `type="button"` toggle. One memory-only boolean is authoritative for `writesEnabled()`, button text, `aria-pressed` and the separate live text status. Switching it does not open or write IndexedDB. A running test rejects both keyboard and pointer permission changes with a visible message and retains focus on the toggle. This changes neither database test algorithms nor fixture/schema data. Unlimited does not initialize these handlers.

All Baseline controls now use the same dispatcher: permission/diagnostics toggles, extra and legacy test starts, blocker A/B release, measurement keys, measurement mode, legacy-panel visibility and cancellation. The first Enter/OK keydown snapshots its target/action before activation, after cancelling the native default action and further propagation; it does not generate `.click()`. Further held keydowns remain assigned to that original target and are suppressed even after the app automatically moves focus. Keyup only releases the latch and never activates. A keyup with a positive timestamp older than the latest keydown is ignored. Additional click-only events from remote/browser/programmatic activation are cancelled, including those arriving after keyup or targeting another button after a focus change. Real mouse/touch/optional PointerEvent input is accepted when the click has a preceding primary pointer-down on that same control; the gesture is consumed once. Click-only accessibility/programmatic activation is intentionally not an alternative input route. Arrow-key repeats remain enabled for navigation.

A missing keyup cannot permanently latch the control: after **at least 700 ms without another OK keydown**, a subsequent non-repeat keydown can start a new activation. There is no timer that enables writes or toggles state by itself. Explicit `repeat === true` events are always suppressed, even after a long gap. Normal keyup permits a separate quick press immediately. If a device supplies neither keyup nor reliable repeat flags, a rapid separate press and a repeated held keydown can be indistinguishable; a long delivery gap without those flags can also be ambiguous. This limitation also applies across automatic blocker-focus changes: the software cannot prove a new conscious physical press from indistinguishable events. No universal classification of those sequences or of synthetic pointer-downs is claimed. Wait for the quiet interval before retrying in the missing-keyup case and use the optional diagnosis to establish the TV's actual event stream. The precise TV event sequences behind the earlier checkbox and 1.1.1 blocked-test observations remain **not demonstrated**.

**Ereignisdiagnose: AN/AUS** enables an optional visible list of keydown, keyup and click only. Each row has event type, keycode (null if absent), a whitelisted probe target label, repeat (or unknown), defaultPrevented, permission state before/after, the assigned action, and its acceptance/rejection result (nine fields). For held OK, the assigned action stays the original action even if the event target/focus changes. It has no timestamps, raw event objects, element text, URLs, credentials or arbitrary attributes. At most 30 rows exist in memory, older rows are discarded, and disabling diagnostics clears them. There is no console/network/disk/IndexedDB export for this diagnosis. The defaultPrevented value is the value observed after this Baseline handler processes the event; it is not a trace of later browser internals. Focus loss clears transient key/pointer ownership; permission itself remains unchanged until an explicit idle toggle or app restart. The separate action-status text always reports dispatcher acceptance/rejection. Received release attempts are also logged in the result list, including ignored repeats/clicks. A physical click on a native disabled button may produce no DOM event and therefore cannot be logged by the app.

Host input-model checks cover single OK, a long hold with repeated keydowns across automatic focus changes, extra native click, missing/late keyup, a fresh separate press, primary pointer gestures, preserved focus, rejection during an active test, and locked startup. Diagnosis checks include the action/decision fields and 30-entry bound. These models are **not TV evidence**. Physical Smart Remote verification is still required: use arrows and OK for the complete blocked test, confirm that only the requested blocker is released, and verify Back does not change permission; capture diagnosis without private data if behavior differs.

The previous nine tests remain reachable through **Bisherige neun Tests ein/aus**. Their original entry functions and generated data stay intact. Shared start/finish functions only add optional Baseline measurement/status hooks. The schema-upgrade helper has the Baseline-only reporting refinement described above. Unlimited Storage never initializes the extension, extra navigation, release gate, evidence API or measurement hooks; its extra panel remains hidden. The owner-approved deferral of Unlimited Storage comparison testing remains in force.

## Complete read validation (2,000 / 10,000 / 50,000)

These actions are strictly read-only against the existing database. They reconstruct the exact old fixture format independently: key/id `prefix + size-N-batch-b-row-r`, batch `prefix + size-N-batch-b`, kind `synthetic-size-N`, value `synthetic-row-r`, with zero-based batch/row numbers and 250 rows per batch.

The primary-key namespace is scanned in transactions of at most 250 rows, resuming after the last primary key. Lexicographic ordering is not assumed to be numeric ordering. An additional empty final page, where necessary, confirms actual end of range. An occupancy array distinguishes present expected keys from missing keys. The batch index is checked completely for every expected batch, including primary keys and payloads, and the kind-index count must match. Errors in payload/index fields therefore cannot hide by excluding rows from an index-only scan.

Visible results include actual rows, missing rows, malformed rows, unexpected keys, index errors, each primary/index batch's count and duration, and total read + content + index validation time. Missing and malformed counts are distinct; an unexpected malformed key can contribute to both malformed and unexpected counts. All requests have error handlers; PASS requires every phase and transaction to complete, exact expected counts, and zero errors. No record is rewritten. Up to 600 result rows are retained for these tests; summary counts remain exact. A 300-second overall limit and bounds on unexpectedly large ranges prevent an unbounded run; a limit reached means **NICHT NACHGEWIESEN**, not PASS.

Run the same read validations again after a confirmed full app/TV restart, without preceding writes. This supplies a complete content check beyond the original single-marker persistence test. It does not measure StreamX startup.

## Controlled blocked upgrade

Enable write/schema actions, select **onblocked prüfen**, and observe connections A/B plus upgrade request C. A and B deliberately keep their connections open on `versionchange`; C requests current version + 1. The extension requires a real `onblocked` event.

After the visible blocked result, **Blockierer A schließen** alone becomes available for release and is automatically focused. B is disabled. A new conscious OK releases A and produces visible confirmation. During the measured observation phase of **at least 1000 ms**, both release buttons are disabled and focus moves to the available cancellation control. After successful observation, B becomes enabled and is automatically focused. This focus change performs no action: release B with a new conscious OK. Held OK/native clicks from the earlier action cannot release the newly focused control. Received early/repeated release attempts are explicitly rejected in the result list. Exceptions from either release are caught and finish the test as a concrete failure. Measurement A/B and measurement-mode controls are disabled throughout this particular test; cancellation and result scrolling remain available. No parallel test start is allowed.

A premature upgrade event or success is a failure, even if it would otherwise produce the desired version. The 1000-ms delay is checked against elapsed time, not assumed solely from a timer firing. The **60-second total limit** includes preparation, observation, manual input and upgrade validation. A small fixed `ext-blocked` metadata key records this particular run; a seed reference must remain unchanged, both versionchange events must have occurred, and the new database version must match exactly. Existing stores/index names are retained.

The blocked experiment has a 60-second total limit. On error/cancel/timeout its tracked connections close; a late upgrade event is aborted. IndexedDB open requests have no general cancel method, so late success connections are explicitly closed. No late callback can change the completed result to PASS. Higher/repeated versions are expected; never force version 1 or 2 afterward. The separate crash transaction window remains limited to 30 seconds; it is not extended by this change.

## Open transaction, external recording and separate recovery

### Reference preparation and bounded transaction window

After the initial inventory, enable write/schema actions and select **Crash-Referenzen vorbereiten**. Only fixed keys under `probe_baselineext-crash-` are changed: two reference records, eight candidate keys, a candidate metadata key, and one journal. The journal stores a synthetic attempt ID, preparing boot ID, schema version and exact reference values. All 12 read requests verify the committed baseline. Repeating preparation deliberately replaces only this experiment's previous journal/references; save its evidence first. The original seed/confirmed/size/restart-marker keys are never changed by this experiment.

Select **Offene Transaktion starten**. A separate Read-Write transaction inserts eight candidates, replaces reference A, deletes reference B and writes candidate metadata. Reads in that same transaction confirm its own uncommitted replacement/deletion. A succeeding candidate read verifies the metadata. Every successful callback immediately queues the next read **inside the same transaction before returning**, without timer/Promise gaps. Only after that request is queued may `OPEN` be emitted. Timers never establish transaction liveness. There is no `commit()` or durability-options dependency.

This window ends after at most 30 seconds from test start or 1,000,000 chained reads. The chain reads a fixed key and does not grow the database. Error, intentional cancellation, safety-limit abort or unexpected commit invalidates the experiment. No cleanup `abort()` is called from the unload listener. The external recorder must distinguish terminal events from the request-chain signal; unchanged data alone could also result from the safety abort.

### Concrete external recorder (Windows PowerShell 5.1+)

`scripts/interrupt-baseline.ps1` uses Windows/.NET `ClientWebSocket` to record the probe's DevTools `Console.messageAdded` events to a host JSONL file. It enables the Console domain, verifies the explicitly supplied page via a fixed `Runtime.evaluate` identity expression, and binds a fresh 128-bit collector nonce to a currently open experiment. Only whitelisted `IDBPROBE` lines matching boot ID, run ID and this nonce are saved. Buffered old console messages cannot authorize termination. No page/app enumeration, raw console dump, private configuration access or app network request is used.

The preferred SDB path is `$env:USERPROFILE\Tizen\SDK\server\sdktools\data\tools\sdb.exe`. An explicit `-SdbPath` is allowed. The helper requires an exact online match in `sdb devices`, an existing `forward --list` entry tying the supplied loopback debug port to that exact device, and a live page identity returning **Sx4bA1dP01.ProbeBaseline**, **baseline**, **tizen4-idb-probe-baseline-v1**, and the requested run ID. It creates no forwarding rule and does not guess another target if verification fails.

Later, only after separate authorization for a device experiment:

1. Use the existing TV debug tooling for the Baseline app and obtain its exact page WebSocket endpoint from that debug session. Use an existing localhost SDB forwarding rule. Do not guess a port or select the first page from a list. A debug launch must be confirmed to retain data. The recorder itself does not launch anything.
2. Close another Inspector client if the TV only permits one debugger connection. The app/transaction must remain running. If this ends or resumes the app, that attempt is invalid.
3. Prepare the host command before selecting **Offene Transaktion starten**. After its run ID appears, execute the command promptly. For example, with explicit placeholders to replace:

```powershell
.\tests\tizen4-idb-probe\scripts\interrupt-baseline.ps1 `
  -Device '<exact-online-device-serial>' `
  -InspectorWebSocketUri 'ws://127.0.0.1:<existing-forwarded-port>/devtools/page/<exact-page-id>' `
  -RunId '<visible-R-baseline-run-id>'
```

4. The recorder requires at least 10 seconds remaining in the transaction's bounded window. It verifies `Console.enable` and the live nonce bind, then requires a new `OPEN` event and no matching terminal event before requesting termination. Unsupported protocol methods, WebSocket restrictions, a missing/ambiguous forward mapping or a late attempt stop this path with **NICHT NACHGEWIESEN**; no fallback shell command is tried.
5. The only TV shell command is the installed TV extension's evidenced `sdb -s <device> shell 0 was_kill Sx4bA1dP01.ProbeBaseline`. No install, uninstall, root, reboot, PID kill, `kill-server` or other app selection is performed. Every SDB invocation has a 5-second host-process limit. Command labels, start/end UTC and monotonic host times, exit codes, stdout/stderr lengths and matching transaction events are recorded; arbitrary SDB output/exception messages are not saved.
6. Keep the JSONL file (default: unique Windows Temp path). A single host Stopwatch orders event reception and the termination command. Device epoch timestamps are included for context, never assumed synchronized with the PC. The nonce establishes that the enabling OPEN was emitted during this collector session. Buffered events during the SDB command are consumed afterward and logged as later reception; their exact generation order relative to OS termination cannot be inferred merely from PC reception times.

The helper **always labels the process-crash result NICHT NACHGEWIESEN and exits 2**. Even exit code 0 from `was_kill` and a closed DevTools transport do not prove SIGKILL, process death, or its precise timing. Terminal events may also be lost on disconnect. The helper supplies correlated external evidence and a strictly targeted external app-termination request; it does not invent an OS-process monitor. A separate supported process-death proof on the real TV is still required for a hard-crash claim. If no such proof is available, stop that subtest at this limitation. Do not reinterpret a timeout abort, Home switch or Inspector close as a successful crash test.

### Read-only recovery after restart

After confirmed external termination, restart the same Baseline without writing or preparing references again. Select **Recovery nur lesen**. It requires a different boot ID from preparation, a valid matching journal/version, both original reference records unchanged, all eight candidate records absent, and candidate metadata absent. Every one of the 12 reads must complete successfully. Schema/index existence and the complete 2,000/10,000/50,000 contents are then checked with a 300-second overall limit. No repair, migration or evidence cleanup occurs. Missing DB creation is aborted.

The data-recovery result and process-crash evidence stay separate: data checks may pass while the UI still states **Prozesscrash NICHT NACHGEWIESEN**. A new boot ID proves a new JS context, not necessarily a new OS process or an external kill. Do not run original schema-upgrade/onblocked tests between reference preparation and recovery, since a changed version correctly invalidates that attempt. Execute three separately documented valid interruption attempts when the real-device tooling permits it. This is not a productive catalog/URL-swap or power-loss test.

## Optional responsiveness and resources

Baseline navigation leaves the result list with Left/Up at its top or Right/Down at its bottom (one-pixel rounding tolerance). Inside the list, arrow scrolling remains native. Before the selected database-test button is disabled, focus moves deliberately to Testtaste A, or to the result list when starting the blocked test; after completion focus returns to the initiating control when still visible and enabled. The blocked test then manages focus explicitly by phase (A, cancellation, B). Allowed controls and result scrolling remain reachable during a run. Database actions are disabled and the common dispatcher rejects re-entry while any test is active. Unlimited navigation is unchanged.

The extra-operation registries retain only pending work: fired timeouts remove their IDs before executing callbacks; complete/abort listeners remove transactions independently of their own test handlers. Closing connections are released once their tracked transactions settle. Cleanup cancels remaining timers, aborts still active transactions and closes connections using snapshots, so listener-driven removals cannot skip operations. No read/write algorithm or fixture format is changed by this registry maintenance.

Enable **Bedien-/Ressourcenmessung** while idle, then start a read test or one of the original write tests. Database algorithms are not replaced by measurement. Testtaste A/B, arrows and result scrolling remain available while DB-action buttons are disabled, except that measurement buttons/mode are intentionally disabled during the blocked test. The Baseline capture navigation supports the extra controls; Unlimited retains its original navigation.

A 50-ms heartbeat records timer lateness with 1-ms histogram bins (all values >=1000 ms share the final bin), sample count and observed exact maximum. Timestamps use `performance.now()` if present and otherwise `Date.now()`. Clock discontinuities, missing heartbeats or no received keys leave usability **NICHT NACHGEWIESEN**. The result lists received key events, A/B counts, DOM acknowledgement count and maximum handler-to-DOM/rAF-callback delay. rAF is optional and its callback is **not** a confirmed screen-paint timestamp. No physical key-to-event latency or dropped physical key count is claimed from app timestamps.

For physical key-to-visible-response timing, record a video showing only the probe and remote/host actions, manually count distinct presses and visible acknowledgements, and document frame rate. Proposed targets are heartbeat p95 <=100 ms, observed maximum <=500 ms, and physical visible response <=500 ms. The app reports measurements; these targets are not an automatic PASS. Use idle versus busy runs and three repetitions at each size, distinguishing Inspector-attached from unattached results. Record A/B counts before ending the test; original short 2,000-row writes may finish before enough key presses are possible.

Optional low-rate samples (2 seconds) use documented Tizen SystemInfo APIs if present and successfully callable: `getTotalMemory()` / `getAvailableMemory()` (system bytes), `getPropertyValue('MEMORY')` (NORMAL/WARNING), and `getPropertyValue('STORAGE')` (INTERNAL capacity/availableCapacity in bytes). Missing methods, API errors or absent fields leave those values unknown. No extra privilege or Samsung Product API script is added. Measurements describe the shared system, not the probe's exclusive budget. Free internal storage is not IDB quota. Unsupported app RSS/peak RAM, exact database-file size and quota are explicitly unknown; sampled values are not a guaranteed peak. The newer PMS API is not used.

Heap inspection can additionally use the already available target Web Inspector, if its actual heap/profile view works. Record its units/tool version and observer overhead; a JS heap reading is not total app RAM. Never inspect StreamX storage through Inspector. Do not run storage-filling, memory-pressure or provider-data experiments. Any request/quota failure stops the added DB test immediately and never starts another batch.

## Manual StreamX isolation checklist

The probe and host helper never launch StreamX or access its app data. The owner performs these checks manually and records only safe yes/no observations:

| Observation | Before probe experiments | Before probe removal | After removal of Baseline only |
| --- | --- | --- | --- |
| StreamX remains installed | Pending | Pending | Pending |
| StreamX starts; existing setup remains present | Pending | Pending | Pending |
| Navigation and playback work under comparable conditions | Pending | Pending | Pending |

Do not record playlist URLs, channel/provider names, credentials or private settings screenshots. Mark unavailable playback due to a separate network/provider issue as not assessable. Save the probe evidence before any separately authorized removal, and target only package **Sx4bA1dP01**. This helper never removes anything. A visual comparison does not certify byte-for-byte equality of private storage.

## Reproducible 1.1.2 DOM-handler host regression

Run from the repository root with existing Node. This reads only the probe sources and this README and creates no files, packages or device connections. The embedded host-only JavaScript intentionally uses modern Node syntax; it is not part of the ES5 TV app and must not enter the WGT.

```powershell
@'
var fs = require('fs');
var text = fs.readFileSync('tests/tizen4-idb-probe/README.md', 'utf8');
var match = /^<!-- baseline-dom-host-test:start -->\r?\n```javascript\r?\n([\s\S]*?)\r?\n```\r?\n<!-- baseline-dom-host-test:end -->/m.exec(text);
if (!match) throw new Error('Host test block missing');
new Function('require', match[1])(require);
'@ | node
```

The model drives actual DOM capture/target handlers through arrows/OK, repeated OK, pointer gestures and extra clicks. It tests blocked A/B phases, >=1000 ms observation, focus ownership, missing/late keyup, release exceptions, premature upgrades, 60-second timeout/late events and cancellation. The mock models only the API behavior needed for these assertions; it cannot establish a real browser's event ordering, process/crash behavior, storage limits or durability.

<details>
<summary>Host model source (Node only)</summary>

<!-- baseline-dom-host-test:start -->
```javascript
const fs=require('fs'),vm=require('vm'),assert=require('assert');
const code=fs.readFileSync('tests/tizen4-idb-probe/shared/probe.js','utf8');
const html=fs.readFileSync('tests/tizen4-idb-probe/shared/index.html','utf8');
function make(options={}){
 let time=0,serial=0,queue=new Map(),events=[],all=[],byId={},document,opens=0,connections=[],upgradeReq=null,dbVersion=2;
 const config={variant:'baseline',prefix:'probe_baseline',databaseName:'tizen4-idb-probe-baseline-v1',metaStore:'probeMeta_baseline',recordsStore:'probeRecords_baseline',byBatchIndex:'byBatch_baseline',byKindIndex:'byKind_baseline',upgradeStore:'probeUpgrade_baseline',upgradeIndex:'byUpgradeKind_baseline'};
 const seed={id:config.prefix+'seed-a',batch:config.prefix+'seed',kind:'seed',value:'seed-a'};
 const records=new Map([[seed.id,seed]]),meta=new Map();
 function later(fn,ms=0,interval=0){queue.set(++serial,{fn,at:time+ms,interval});return serial}
 function advance(ms){const end=time+ms;let steps=0;while(true){let due=[...queue].filter(([,v])=>v.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!due)break;if(++steps>10000)throw Error('Model loop');time=due[1].at;queue.delete(due[0]);due[1].fn();if(due[1].interval&&!due[1].cancelled&&!cancelled.has(due[0]))queue.set(due[0],{...due[1],at:time+due[1].interval})}time=end}
 const cancelled=new Set();function clear(id){const q=queue.get(id);if(q)q.cancelled=true;queue.delete(id);cancelled.add(id)}
 class El{
 constructor(id,tag='DIV',attrs={},group=''){this.id=id;this.tagName=tag;this.attrs=attrs;this.group=group;this.style={};this.textContent='';this.children=[];this.handlers={};this._disabled='disabled' in attrs;this.scrollTop=0;this.clientHeight=100;this.scrollHeight=300}
 get disabled(){return this._disabled}set disabled(x){this._disabled=x;if(x&&document.activeElement===this)document.activeElement=get('body')}
 getAttribute(n){return this.attrs[n]||null}setAttribute(n,v){this.attrs[n]=v}
 focus(){if(!this.disabled&&this.getClientRects().length)document.activeElement=this}
 getClientRects(){return this.style.display==='none'||(this.group&&get(this.group).style.display==='none')?[]:[1]}
 querySelectorAll(q){return all.filter(n=>n.group===this.id&&(q==='button[data-extra]'?!!n.attrs['data-extra']:true))}
 addEventListener(type,fn){(this.handlers[type]||(this.handlers[type]=[])).push(fn)}
 insertBefore(n){this.children.unshift(n)}removeChild(n){this.children.splice(this.children.indexOf(n),1)}
 get firstChild(){return this.children[0]}get lastChild(){return this.children[this.children.length-1]}
 click(){if(!this.disabled)emit('click',this)}
 }
 function get(id){return byId[id]||(byId[id]=new El(id,id==='result-list'?'OL':'DIV'))}
 for(const group of ['baseline-extra','actions']){
  let text=group==='baseline-extra'?html.match(/<section id="baseline-extra"[\s\S]*?<\/section>/)[0]:html.match(/<div id="actions">[\s\S]*?<\/div>/)[0];
  for(const match of text.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)){const attrs={};for(const m of match[1].matchAll(/([\w-]+)="([^"]*)"/g))attrs[m[1]]=m[2];if(/\bdisabled\b/.test(match[1]))attrs.disabled='';const node=new El(attrs.id||'', 'BUTTON',attrs,group);node.textContent=match[2];all.push(node);if(node.id)byId[node.id]=node;}
 }
 get('body');get('result-list');document={activeElement:get('body'),getElementById:get,createElement:()=>new El('','LI'),
 querySelectorAll(q){if(q==='#actions button')return all.filter(x=>x.group==='actions');return [...all,get('result-list')]},
 addEventListener(type,fn,capture){events.push({type,fn,capture})}};
 function emit(type,target,props={}){
  const ev={type,target,keyCode:0,timeStamp:time+1,repeat:false,defaultPrevented:false,...props,
   preventDefault(){this.defaultPrevented=true},stopImmediatePropagation(){this.stopped=true}};
  for(const h of events.filter(h=>h.type===type&&h.capture)){h.fn(ev);if(ev.stopped)return ev}
  for(const h of target.handlers[type]||[]){h.call(target,ev);if(ev.stopped)return ev}
  for(const h of events.filter(h=>h.type===type&&!h.capture)){h.fn(ev);if(ev.stopped)return ev}
  return ev;
 }
 function list(a){a.contains=x=>a.includes(x);return a}
 function tx(db,mode,commit){
  const handlers={};let pending=0,finished=false;const changes=[];
  const t={db,error:null,addEventListener(k,f){(handlers[k]||(handlers[k]=[])).push(f)},removeEventListener(k,f){if(handlers[k])handlers[k]=handlers[k].filter(v=>v!==f)},abort(){if(finished)throw Error('done');finished=true;later(()=>fire('abort'))},
   objectStore(name){const map=name===config.recordsStore?records:meta;return {indexNames:list([config.byBatchIndex,config.byKindIndex]),
    get(key){return request(()=>map.get(key))},put(v){return request(()=>{changes.push(()=>map.set(v.id||v.key,v));return v.id||v.key})}}},
  };
  function fire(k){for(const fn of [...(handlers[k]||[])])fn();if(t['on'+k])t['on'+k]()}
  function finish(){if(!finished&&pending===0){finished=true;for(const c of changes)c();fire('complete');if(commit)commit()}}
  function request(fn){pending++;const req={};later(()=>{if(finished)return;pending--;req.result=fn();if(req.onsuccess)req.onsuccess();finish()});return req}
  later(finish);return t;
 }
 function conn(){const d={version:dbVersion,closed:false,index:connections.length,objectStoreNames:list([config.metaStore,config.recordsStore,config.upgradeStore]),close(){
  if((options.throwA&&this.index===0)||(options.throwB&&this.index===1))throw Object.assign(Error('simulated'),{name:'CloseError'});
  this.closed=true;if(upgradeReq&&connections.every(c=>c.closed))later(()=>performUpgrade(upgradeReq));
 },transaction(names,mode){return tx(this,mode)}};connections.push(d);return d}
 function performUpgrade(req,force=false){
  if(req.started)return;req.started=true;const c=conn();req.result=c;
  const t=tx(c,'versionchange',()=>{dbVersion=req.target;c.version=dbVersion;later(()=>req.onsuccess&&req.onsuccess())});req.transaction=t;
  if(req.onupgradeneeded)req.onupgradeneeded();
 }
 const window={IDBProbeConfig:config,console:{log(){}},performance:{now:()=>time},addEventListener(){},
 setTimeout:later,clearTimeout:clear,setInterval(fn,ms){return later(fn,ms,ms)},clearInterval:clear,
 indexedDB:{open(name,version){assert.strictEqual(name,config.databaseName);opens++;const req={target:version};if(!version)later(()=>{req.result=conn();req.onsuccess()});else{upgradeReq=req;later(()=>{for(const c of [...connections])if(!c.closed&&c.onversionchange)c.onversionchange();later(()=>req.onblocked())})}return req;}}};
 // interval cancellation from inside callbacks is respected by the model.
 const originalAdvance=advance;
 vm.runInNewContext(code,{window,document,Date,JSON,Math,Object,Number,String,isFinite});
 function key(keyCode,props={}){const target=document.activeElement,ev=emit('keydown',target,{keyCode,...props});if(target===get('result-list')&&!ev.defaultPrevented){if(keyCode===40)target.scrollTop=Math.min(target.scrollHeight-target.clientHeight,target.scrollTop+50);if(keyCode===38)target.scrollTop=Math.max(0,target.scrollTop-50)}return ev}
 function up(props={}){return emit('keyup',document.activeElement,{keyCode:13,...props})}
 function ok(){key(13);up();advance(0)}
 function navigate(target){let steps=0;while(document.activeElement!==target&&steps++<all.length*2+10)key(40);assert.strictEqual(document.activeElement,target,'navigation target '+target.id)}
 function log(){return get('result-list').children.map(n=>n.textContent).join('\n')}
 const extra=n=>all.find(b=>b.attrs['data-extra']===n);
 function start(){
  if(options.diagnostics){navigate(get('diagnostics-toggle'));ok()}
  navigate(get('allow-writes'));ok();navigate(extra('blocked'));key(13);advance(0);
  assert.strictEqual(document.activeElement,get('release-a'));assert(!get('release-a').disabled);assert(get('release-b').disabled);
  assert(get('input-a').disabled&&get('input-b').disabled&&get('measure-toggle').disabled);assert(!get('cancel-extra').disabled);
 }
 return {get,extra,window,document,emit,key,up,ok,navigate,advance,log,start,connections,forceUpgrade(){performUpgrade(upgradeReq,true);advance(0)},meta,config,opens:()=>opens};
}
function ready(options){const e=make(options);e.start();return e}
{
 const e=ready({diagnostics:true}); // still holding the OK which started the test; focus is now A.
 for(let i=0;i<5;i++){e.advance(50);e.key(13,{repeat:true})}
 e.emit('click',e.get('release-a'));assert(!e.connections[0].closed);assert(e.log().includes('ABGELEHNT'));
 e.up();e.ok();assert(e.connections[0].closed);assert(e.log().includes('A geschlossen'));assert(e.get('release-b').disabled);
 e.emit('mousedown',e.get('release-b'),{button:0});e.emit('click',e.get('release-b'));assert(!e.connections[1].closed);
 e.advance(999);assert(e.get('release-b').disabled);e.advance(1);assert.strictEqual(e.document.activeElement,e.get('release-b'));
 e.key(13,{repeat:true});e.emit('click',e.get('release-b'));assert(!e.connections[1].closed);
 e.up();e.ok();assert(e.connections[1].closed);assert.strictEqual(e.get('test-status').textContent,'BESTANDEN');
 assert(e.log().includes('B geschlossen'));const diag=e.get('event-diagnostics').textContent.split('\n').filter(Boolean).map(JSON.parse);assert(diag.length<=30);assert(diag.some(x=>x.action==='release-b'&&x.decision.includes('ANGENOMMEN')));assert(diag.every(x=>Object.keys(x).length===9));assert(e.meta.get(e.config.prefix+'ext-blocked'));assert(!e.get('input-status').textContent.includes('Testtaste'));
}
{
 const e=ready(); // missing keyup for start, recover only after quiet interval
 e.advance(701);e.key(13);assert(e.connections[0].closed);
 const oldStamp=1;e.advance(1000);e.up({timeStamp:oldStamp});e.key(13,{repeat:true});assert(!e.connections[1].closed);
 e.advance(701);e.key(13);e.up();e.advance(0);assert.strictEqual(e.get('test-status').textContent,'BESTANDEN');
}
for(const opt of [{throwA:true},{throwB:true}]){
 const e=ready(opt);e.up();e.ok();
 if(opt.throwB){e.advance(1000);e.ok()}
 assert.strictEqual(e.get('test-status').textContent,'FEHLGESCHLAGEN');assert(e.log().includes('Freigabefehler'));
}
{
 const e=ready();e.up();e.ok();e.advance(999);e.forceUpgrade();assert.strictEqual(e.get('test-status').textContent,'FEHLGESCHLAGEN');
}
{
 const e=ready();e.up();e.advance(59999);assert.notStrictEqual(e.get('test-status').textContent,'NICHT NACHGEWIESEN');e.advance(1);
 assert.strictEqual(e.get('test-status').textContent,'NICHT NACHGEWIESEN');e.forceUpgrade();assert.strictEqual(e.get('test-status').textContent,'NICHT NACHGEWIESEN');
}
{
 const e=ready();e.up();e.navigate(e.get('cancel-extra'));e.ok();assert.strictEqual(e.get('test-status').textContent,'NICHT NACHGEWIESEN');
}
{
 const e=make();const initial=e.document.activeElement;e.key(40,{repeat:true});assert.notStrictEqual(e.document.activeElement,initial);
 const before=e.document.activeElement;e.key(40,{repeat:true});assert.notStrictEqual(e.document.activeElement,before);
 const b=e.get('allow-writes');e.emit('mousedown',b,{button:0});e.emit('click',b);assert(b.textContent.includes('FREIGEGEBEN'));e.emit('click',b);assert(b.textContent.includes('FREIGEGEBEN'));
 e.emit('mousedown',e.get('input-a'),{button:0});e.emit('click',e.get('input-a'));assert(e.get('input-status').textContent.includes('Testtaste A'));
 e.navigate(e.get('show-legacy'));e.ok();const legacy=e.get('actions').style.display;assert.notStrictEqual(legacy,'none');
}
{
 const e=ready();e.up();e.navigate(e.get('allow-writes'));e.ok();assert(e.get('allow-writes').textContent.includes('FREIGEGEBEN'));assert(e.get('action-status').textContent.includes('ABGELEHNT'));
 e.emit('mousedown',e.get('input-a'),{button:0});e.emit('click',e.get('input-a'));e.emit('click',e.get('input-b'));assert(!e.get('input-status').textContent.includes('Testtaste'));
 e.navigate(e.get('cancel-extra'));e.ok();assert.strictEqual(e.get('test-status').textContent,'NICHT NACHGEWIESEN');
 assert(make().get('allow-writes').textContent.includes('GESPERRT'));
}
console.log('PASS DOM-handler host: arrows repeat, true pointer, idle measurement button and legacy-panel action share the dispatcher; diagnostics include action/decision.');
console.log('PASS DOM-handler host: complete blocked flow, start held OK across auto-focus, native clicks, A confirmation, B disabled through 999ms, 1000ms focus B, fresh OK, upgrade/reference check.');
console.log('PASS DOM-handler host: missing/late keyup, release A/B exceptions, premature upgrade, 60s timeout/late events, accessible cancellation; no inputAck A/B.');
console.log('LIMIT: fake IndexedDB callbacks and DOM/keyboard events; no direct release function calls, no TV proof.');
```
<!-- baseline-dom-host-test:end -->

</details>

## Validation and remaining device gates

The earlier host checks tested blocker functions directly and could not certify the remote-to-click path. The 1.1.2 regression below replaces that shortcut for blocked-test validation: it reads the actual HTML buttons and executes unmodified probe.js with simulated DOM events and a deliberately limited IndexedDB callback model. Release actions are reached only through the real keyboard/click handlers. The separate complete-read model still verifies 2,000/10,000/50,000 rows, missing/unexpected/corrupt rows, request failures and missing-database rejection. Static checks verify ES5/Node syntax, unchanged identities and database algorithms, and Unlimited startup. None is physical-TV evidence.

Local validation is syntax/static analysis only unless explicitly identified otherwise: Node syntax, ES5 parser, PowerShell parser, identities, unchanged manifests/build helper, network-call scan, legacy-function comparison, and Baseline/Unlimited branching. It cannot certify IndexedDB behavior on the TV. No new dependency is required; any existing host ES5 parser is tooling only.

Still requiring a signed update and physical TV authorization/testing: preservation of the already installed data, all three full reads, all original nine regressions, blocked/released upgrade, transaction-chain and external collector compatibility, supported termination semantics/process-death evidence, read-only recovery, responsiveness/resource availability, and manual StreamX isolation. Unlimited Storage remains untested. No maximum capacity, productive startup improvement, power-loss durability or productive synchronization crash recovery is claimed.

Rollback: retain the previous known Baseline WGT and secure the new results. Reverting the four source-file edits restores the earlier probe source; do not lower database versions or delete the TV database as rollback. Any package update/rollback/removal remains a separate authorized operation and may affect only the isolated probe.

API/tool references: [IndexedDB 1.0 transaction lifecycle](https://www.w3.org/TR/2015/REC-IndexedDB-20150108/), [Samsung SystemInfo](https://developer.samsung.com/smarttv/develop/api-references/tizen-web-device-api-references/systeminfo-api.html), [Samsung Web Inspector and its backgrounding caveat](https://developer.samsung.com/smarttv/develop/getting-started/using-sdk/web-inspector.html), [DevTools Console.enable/messageAdded](https://chromedevtools.github.io/devtools-protocol/tot/Console/). The concrete `was_kill` command was found in the installed Tizen TV extension's `@tizentv/wits/lib/appLaunchHelper.js`; no hard-kill semantics is inferred from its name.
