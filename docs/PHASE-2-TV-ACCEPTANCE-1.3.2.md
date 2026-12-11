# StreamX 1.3.2 – Reported TV observations and acceptance status

This note records the project owner's reported TV observations. No additional
device run, installation, or independent package identification was performed
for this document. The exact test date, build hash, and whether every
observation came from the same package were not provided; those details are
unknown.

## Owner-reported observations

| Area | Reported observation |
| --- | --- |
| Startup | Approximately 4–5 seconds to startup. |
| Live TV / Movies / Series search | Search generally works in all three areas. |
| Series search and navigation | Series search takes approximately 20 seconds; returning to Series is slow again. |
| Search-result group marker | The highlighted group is sometimes incorrect. |
| Series restoration | The selected series hierarchy is restored after restart. |
| Search keyboard | The native keyboard opens only after deliberate OK input. |
| Manual catalog reset | Reset succeeded on the third attempt; confirmation was not clear to the user. |
| Playlist source after reset | The M3U address was not available afterward, so the owner could not re-import from that screen. |

These are observations, not measurements independently captured by the
application. In particular, "not available" does not establish whether the
stored source value was deleted, retained but not displayed, or unavailable
through another part of the UI.

## Source-level reproduction and limits

- The 1.3.1 Live TV search failure was not reproduced from a failing device
  trace. A separate bounded-window defect was reproduced in host models:
  searching stopped after an empty, non-terminal result page. Continuing
  bounded reads fixes that case and synthetic tests find mixed-case matches
  beyond entry 1,000 in Live TV, Movies, and Series. Whether this explains the
  owner's earlier TV observation is **unknown**.
- Series selection restoration has a reproduced source-level failure mode:
  when a saved episode offset was computed against source-order rows but those
  rows were sorted before display, the offset could select a different
  episode. Sorting before resolving the saved sequence fixes the host
  regression. It is not established that this caused the owner's earlier TV
  observation; that cause remains **unknown**. The reported 1.3.2 restart
  observation was that the selected hierarchy restored.
- The result-group marker report was not reproduced with a device trace. The
  current UI marks a loaded matching group and also displays the selected
  result's group name, without changing the active filter. The cause of the
  intermittent TV mismatch remains **unknown**.
- The reset/source observation was not reproduced on a TV. Host tests verify
  catalog-only deletion, source retention, and explicit manual re-import.
  Whether the TV's address was erased or only not presented to the owner is
  **unknown**.

## Status

This is not a complete physical-TV acceptance. The reported search latency,
return-to-Series latency, intermittent group marker, reset confirmation
clarity, and source visibility remain open for a future owner-run test. Host
tests and synthetic timing do not substitute for those checks. No TV
installation or deinstallation is part of this report.
