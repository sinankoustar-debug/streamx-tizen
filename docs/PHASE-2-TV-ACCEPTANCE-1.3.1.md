# StreamX 1.3.1 – Reported TV acceptance findings

Date recorded: 2026-12-10. These are the project owner's reported findings
from the real Samsung TV check of StreamX 1.3.1. This document does not add
measurements, diagnoses, or test outcomes beyond that report.

## Reported observations

| Area | Owner-reported result |
| --- | --- |
| Startup | “Lokaler Katalog wird geprüft” continues for approximately 15 seconds. |
| Restart | Several app restarts perform the complete catalog check again. |
| Startup performance | No recognizable startup-time improvement. |
| Live TV selection | The last Live TV selection is restored correctly. |
| Movie selection | The last movie selection is restored correctly. |
| Series selection | The last series selection is not restored correctly. |
| Live TV search | Does not work. |
| Series search | Was not confirmed successful again. |
| Manual playlist sync | Fails again with: “Nicht genug Speicher für den neuen Katalog. Der bisherige Katalog bleibt erhalten.” |
| Text fields | The on-screen keyboard opens undesirably when a text field is focused. |

These are device observations, not proof of their internal causes. In
particular, the TV-specific cause of the Live TV search failure is **unknown**;
it was not reproduced with a device-level trace. A source-level series
reference defect is reproduced below, but it does not prove that it caused the
reported TV symptom. The reported storage message likewise does not identify a
native quota value or establish the precise failing storage operation.

## What was and was not reproduced

- **Live TV search:** the reported 1.3.1 device failure was not reproduced, and
  its cause remains **unknown**. A separate bounded-search edge case is
  reproducible in the paged 1.3.2 host path: a nonterminal window can contain
  no matches even though a later window does. The 1.3.2 renderer now continues
  those empty nonterminal windows; synthetic tests find a mixed-case match
  beyond record 1,000 in Live TV, Movies and Series. This paged-path correction
  is not evidence that the earlier 1.3.1 device symptom had the same cause.
- **Series restoration:** source comparison and a synthetic raw M3U episode
  reproduce a state-reference defect. In 1.3.1, a raw episode-shaped record
  without the derived `uiEpisode` marker was persisted as `level: "entry"` with
  no season. The 1.3.2 reference logic recognizes episode metadata in the
  record itself and persists the episode level and season; restoration also
  descends to an episode only when its season matches. The host regression
  verifies this exact before/after reference result. Whether that source defect
  caused the owner's TV observation remains **unknown** without a device trace.

## Subsequent source corrections and host coverage

The 1.3.2 source contains a Live TV / Movies / Series search path that waits for
deliberate confirmation and continues bounded result windows when an initial
window contains no matching rows. Synthetic host tests search mixed-case text
beyond record 1,000 in each of the three areas in
[phase2-132.test.js](../tests/phase2-132.test.js).

Series selection persistence now records the episode level for M3U episode
records, including raw episode entries, and restoration descends to an episode
only when the saved episode belongs to the saved season. Series hierarchy,
numeric season/episode order, selection identity and paging are covered by
[series-startup.test.js](../tests/series-startup.test.js) and
[phase2-132.test.js](../tests/phase2-132.test.js).

The text-field UI uses a focusable activation proxy; OK transfers focus to the
native input. This is covered by host remote/IME tests in
[phase2-b.test.js](../tests/phase2-b.test.js). These checks establish modeled
behavior only. None establishes that the 1.3.2 changes pass on the target TV.

## Acceptance status

The 1.3.1 startup duration, repeated complete checks, Live TV/movie selection,
series restoration, search, manual synchronization, and keyboard findings
above remain the actual reported 1.3.1 results. Do not mark the 1.3.2 device
acceptance complete without a separate real-TV test by the project owner.
