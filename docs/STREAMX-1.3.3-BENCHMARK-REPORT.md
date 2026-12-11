# StreamX 1.3.3 – Paired series-index benchmark

## Scope and host conditions

This is a synthetic host comparison of `js/series-browser.js` from the
1.3.2 baseline commit `a31336b382b76d81681028b1192015e4e7830327` and the
1.3.3 working tree. All six catalog sizes used the same Windows x64 host,
Node.js `v26.14.0`, generated records, and callback repository. Each version
ran three times per size in alternating paired order. No private playlist,
provider URL, or user data was used.

Synthetic entries contain 100 episodes per title. The 1.3.2 implementation
requests 100 rows per index query; the 1.3.3 implementation requests 250.
The benchmark verifies every entry was indexed, the title/season/episode
shapes, and the 100-row episode page. It does not measure M3U parsing,
IndexedDB, user-visible first list, browser paint/layout, search in the other
media areas, remote input, AVPlay, network, startup, or TV performance.

Times are milliseconds, median `[minimum, maximum]` over three runs.

| Entries | Version | Index + first series search | First season view | First episode page | Index queries |
|---:|:---|---:|---:|---:|---:|
| 2,000 | 1.3.2 | 258.609 [238.948, 284.068] | 0.087 [0.054, 0.112] | 0.165 [0.154, 0.766] | 20 |
| 2,000 | 1.3.3 | 98.805 [48.573, 102.237] | 0.242 [0.148, 1.253] | 1.002 [0.534, 1.308] | 8 |
| 10,000 | 1.3.2 | 2,115.910 [1,398.841, 2,295.230] | 0.081 [0.051, 0.174] | 0.338 [0.176, 4.018] | 100 |
| 10,000 | 1.3.3 | 518.809 [478.576, 847.487] | 0.109 [0.095, 0.383] | 1.232 [0.385, 18.621] | 40 |
| 50,000 | 1.3.2 | 16,801.070 [14,056.381, 27,042.737] | 0.364 [0.297, 0.783] | 0.728 [0.598, 1.311] | 500 |
| 50,000 | 1.3.3 | 5,055.173 [4,144.709, 6,024.280] | 0.367 [0.262, 0.407] | 0.610 [0.548, 57.634] | 200 |
| 75,000 | 1.3.2 | 13,632.195 [12,707.747, 15,191.396] | 0.447 [0.338, 1.628] | 0.939 [0.687, 1.970] | 750 |
| 75,000 | 1.3.3 | 4,793.788 [3,774.452, 5,665.405] | 0.632 [0.202, 0.730] | 0.818 [0.708, 1.580] | 300 |
| 100,000 | 1.3.2 | 16,580.747 [15,695.885, 18,770.204] | 0.569 [0.166, 0.677] | 0.828 [0.173, 1.389] | 1,000 |
| 100,000 | 1.3.3 | 5,046.709 [4,996.824, 5,524.674] | 0.829 [0.611, 0.964] | 2.642 [1.196, 2.750] | 400 |
| 200,000 | 1.3.2 | 36,345.691 [35,245.005, 39,294.782] | 0.447 [0.207, 1.810] | 1.547 [0.734, 3.743] | 2,000 |
| 200,000 | 1.3.3 | 11,223.512 [8,740.094, 11,348.268] | 1.153 [1.130, 18.176] | 1.720 [1.595, 2.426] | 800 |

The 1.3.3 logical serialized-size estimates for the derived index were,
respectively, 45,036; 234,316; 1,263,116; 1,906,116; 2,549,116; and
5,327,116 bytes. These are JSON-size estimates for selected metadata and
numeric pairs; they are not JavaScript heap, native RAM, IndexedDB usage, or
quota measurements.

## Interpretation

The 1.3.3 median for index plus first title search was lower in all six
synthetic runs, with 250-row instead of 100-row repository calls. The
corresponding 1.3.3 query counts were 40% of the 1.3.2 counts. First-season
and first-episode-page timings are low and noisy, with occasional outliers;
no general improvement claim is made for those phases. Three host repetitions
do not establish a stable speedup, and none of these numbers predicts TV
latency.

The 250-row series-index query is an operation-specific read size. It does not
change the required startup integrity audit limit: background audit sections
still inspect at most 50 entry/group objects. Other repository bulk operations
also have their own limits.

Series titles are still withheld until the full derived index is built. The
benchmark therefore explains index cost only; it is not evidence that first
series results, first interactive list, or saved-Series startup is
progressive. On the reported TV, series search was approximately 20 seconds;
its device-side cause and current candidate latency are not established by
this host benchmark.

## Reproduction and source fingerprints

Run from the repository root with the baseline commit available:

```text
node --expose-gc scripts/benchmark-series-index.js a31336b382b76d81681028b1192015e4e7830327
```

The six-size run completed three paired measurements for both versions at
2,000, 10,000, 50,000, 75,000, 100,000, and 200,000 entries.

- Baseline commit: `a31336b382b76d81681028b1192015e4e7830327`
- 1.3.2 `js/series-browser.js` SHA-256: `8b71cd79830778f08e1e7591b6bf6914aa76e86e35689fb8690bd540ff1ace9f`
- 1.3.3 `js/series-browser.js` SHA-256: `59f89fe066b227cc66a1b22fe2b993a48318ea15d3ba670f33090fc77caee220`
- Runtime / platform: Node.js `v26.14.0`, `win32 x64`
