# StreamX 1.3.3 Release Record

## Release status

The signed 1.3.3 WGT was built and verified locally from the reviewed source
commit `a3ed4910ca48ca7fd50b38638468c63dbfb750c3` on `ui-redesign`. Remote
validation run [#36](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/48794936807)
completed successfully for that commit. The documentation follow-up is separate
from the source release commit.

The application targets Tizen 4.0. The installed Samsung TV SDK platform is
not the app's target version. The package preparation did not install or
uninstall the app, use SDB, or start Phase 3.

## Signed package

- File: `C:\Users\Ipek.HOUSEIN\AppData\Local\Temp\StreamX-1.3.3-a3ed491-project\StreamX-1.3.3.wgt`
- Size: 109,993 bytes
- SHA-256: `ABD12DDE3FE923E3C0BE62A74B42B952C6EDFE81187FFB018A39D716BEF4C68C`
- Archive entries: 24 (22 allow-listed source files, `author-signature.xml`,
  and `signature1.xml`)
- Signing profile: existing active `StreamX-Samsung` profile, read through the
  installed Tizen TV VS Code extension's `TVWebApp.buildWidget()` path
- Private playlist configuration: copied as opaque bytes into the isolated
  release project and verified byte-equal to the local source; its contents
  were not displayed or logged

Package verification results:

| Check | Result |
|---|---|
| Release positive-list and archive entry count | PASS; exactly 24 expected files |
| ZIP CRC for every archive entry | PASS |
| Manifest version | PASS; `1.3.3` |
| App ID / package ID | PASS; `StrmX2026A.StreamX` / `StrmX2026A` |
| Widget ID | PASS; unchanged `http://streamx.local/streamx` |
| Required Tizen version / profile | PASS; `4.0` / `tv-samsung` |
| Signature reference digests | PASS; 22 author references and 23 distributor references |
| RSA-SHA256 signature values | PASS for author and distributor signatures |
| Embedded certificate chains | PASS; match the previously verified 1.3.2 WGT |

No certificates or profiles were created, changed, or replaced.

## Automated validation

The final local serial run passed **584/584 product tests**, including 116
native-playback and series-startup tests. The Player Lab host suite passed
**45/45**; total **629/629**. Remote CI run #36 completed successfully, with
the product integration, native-playback, Player Lab, syntax/ES5, privacy,
release-list, Python/XML, and synthetic benchmark steps successful.

Local checks also passed:

- JavaScript syntax for all 28 configured files and production ES5 checks,
  including 21 inline startup markers
- Python project validation
- Offline/privacy validation and the 21-public-source-file release allow-list
- Player Lab ES5 and manifest XML validation
- Installed Edge layout at 1920 x 1080 and 1280 x 720
- Scoped `git diff --check`; the protected pre-existing 1.3.2 report remains
  excluded because it contains unrelated trailing whitespace

## Corrected paired synthetic benchmark

The comparison uses the 1.3.2 source baseline
`a31336b382b76d81681028b1192015e4e7830327`, not the 1.2.3 baseline
`da172894456188db7adfd8f3401d8e54d9a99529`. Three paired repetitions were
run at each size on the same Windows x64 / Node.js v26.14.0 host with
generated records and a callback repository. Values are index construction
plus first series-title search in milliseconds: median `[minimum, maximum]`.

| Entries | 1.3.2 median [range] / queries | 1.3.3 median [range] / queries |
|---:|---:|---:|
| 2,000 | 258.609 [238.948, 284.068] / 20 | 98.805 [48.573, 102.237] / 8 |
| 10,000 | 2,115.910 [1,398.841, 2,295.230] / 100 | 518.809 [478.576, 847.487] / 40 |
| 50,000 | 16,801.070 [14,056.381, 27,042.737] / 500 | 5,055.173 [4,144.709, 6,024.280] / 200 |
| 75,000 | 13,632.195 [12,707.747, 15,191.396] / 750 | 4,793.788 [3,774.452, 5,665.405] / 300 |
| 100,000 | 16,580.747 [15,695.885, 18,770.204] / 1,000 | 5,046.709 [4,996.824, 5,524.674] / 400 |
| 200,000 | 36,345.691 [35,245.005, 39,294.782] / 2,000 | 11,223.512 [8,740.094, 11,348.268] / 800 |

This synthetic comparison measures only the derived series index and first
series-title search. The 1.3.3 index uses 250-record reads rather than 100;
that operation-specific size is distinct from the 50-entry background startup
audit limit. Other repository bulk operations retain their independent limits.
The benchmark does not measure first interactive list readiness, TV startup,
native IndexedDB, browser paint, remote-input latency, playback, or network
requests, and is not evidence of physical-TV performance. Series-title
results still wait for the full derived index.

## Known limitations and rollback

**Host validation passed (629/629); full physical-TV acceptance is blocked.**
On the target 2018 Samsung TV, the owner reported a readable existing catalog
and broadly working functionality, but slow Series loading, `REPO_QUOTA`
during sync preflight, `REPO_STORAGE_FAILED` on catalog deletion,
`REPO_SYNC_BUSY` during a storage operation, and no visible feedback from the
storage information button. See the
[1.3.3 TV acceptance record](STREAMX-1.3.3-TV-ACCEPTANCE.md) for observations
and evidence limits. The exact event sequence and native storage errors were
not captured; these reports do not establish a root cause or count as a full
device test pass. Preserve the existing catalog; do not uninstall, reset
automatically or force a re-import.

The source rollback point is the 1.3.2 release commit
`a31336b382b76d81681028b1192015e4e7830327`. If needed, revert the 1.3.3
source commit and documentation follow-up with new commits, preserving history
and the prior signed 1.3.2 package. The WGT is outside the Git repository; the
installed package identity was not independently verified on the TV.
