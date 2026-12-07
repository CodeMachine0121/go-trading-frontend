# Review Report — 2026-12-07-live-k-candle-sse-performance

Rules: .sdd/REVIEW.md — **missing**. Not created in this round (creating it needs the
project owner's approval of the draft, and this reviewer ran non-interactively). As a
stand-in, the 13 non-negotiables in `CLAUDE.md` and `.claude/rules/*.md` were applied as
Fail conditions, plus swarm decisions S5-D2 and S5-D3 (`_swarm/decisions.md`).
Design: ARCH.md (`.sdd/2026-12-07-live-k-candle-sse-performance/ARCH.md`)
Base branch: main

Rounds are appended in order. Never edit a past round; record fixes and dismissals in
later rounds and in the Dismissals table.

---

## Round 1 — PASS

- Date: 2026-12-07
- Reviewer: Claude Opus 5.5 (Anthropic), agent `s5-review-fe` — fresh context: yes
- Reviewed: `ca14c9ce..ef47d3d6` · working tree clean
- Files reviewed: 44 (ignored: 0), 7 commits
- Scanners: none installed (default config; no SARIF scanner found) · built-in secret
  check on added lines ran (0 candidates) · KEV data: 2026-12-07
- Ceiling: no SAST or dependency scanner ran; no dependency changes in the diff
  (`package.json` / lockfile untouched); 0 outside-diff candidates.
- Actively exploited (KEV), anywhere in the repo: none reported
- Verification: `NUXT_TELEMETRY_DISABLED=1 HOME=/tmp bun run verify` → exit 0
  (eslint, stylelint, token check, translations, `nuxt typecheck`, vitest
  382 files / 5836 tests passed).

### Focus areas checked (no finding)

- **Canvas fast path vs `liveBase` lineage** (`KCandleChart.vue` `drawChartChange`):
  `liveBase` is set only while `grewOnlyAtTail` (sticky false after any out-of-order
  insert), so a non-tail change can never take the fast path. The fast path also
  requires `next[lastPrev-1] === prev[lastPrev-1]`. Every assignment to `chart.value`
  in both panels (`KCandleChartPanel.vue:324,421`, `KCandleContractChartPanel.vue:191,291`)
  is either a fresh lineage (loaded chart, `liveBase` null) or a `toChartDto()` of the
  current domain. After `rebasedOnto(E)` the panel displays the rebased DTO (never `E`
  itself unless no live minutes survived, in which case the rendered objects are `E`'s),
  so the lineage check cannot match a prefix that differs at settled positions. A
  re-follow of the same loaded chart is caught by the identity check because any
  live-built bar at `lastPrev-1` is a distinct object per follow. Coalesced watcher runs
  (two reports in one tick) redraw from `lastPrev`, so a changed previous-last bar plus
  an appended bar are both drawn; growth ≥ 2 falls back to the full scan.
- **Settle / rebase volume**: a bucket is in either `rawByBucket` or `settledBuckets`,
  never both; a re-sent minute in a raw bucket replaces, not adds. Re-send into a settled
  bucket (≥ 2 buckets late) adds once — documented and accepted in ARCH §2.2.
  `rebasedOnto` applies the same keep-filter as `main` (by minute for raw, by bucket
  start for settled); settled buckets are ≥ 2 buckets old, so the bucket-level filter
  cannot straddle the new `coveredEnd` in practice. Folding base + live is unchanged from
  `main`.
- **SSE proxy**: backoff `min(3s·2^n, 30s)·(1±0.2)`, attempt reset on any non-empty line
  (incl. `: ping`); one reconnect timer, cleared before rescheduling, in `pause()` and in
  `stop()`; per-connection `AbortController` so a late read/401-recovery of an aborted
  connection returns without `stall()`; `visibilitychange` listener and grace timer
  removed in `stop()` and `end()`; pause emits no `stalled`. No leak or double-connect
  path found (timer callbacks run to their first `await` atomically).
- **Indicators (S5-D2)**: hidden ones are skipped at every recalc entry point and marked
  stale; hiding aborts the in-flight calculation and bumps its request number;
  `calculatingIds` is cleaned in `finally`; showing a stale or never-drawn one calls
  `calculateOne`; stale lines are excluded from `visibleChartIndicators`.
- **S5-D3**: 30 s grace, pause, `onResume(pausedSince)` → `missedAKCandleSince` →
  `showViewport(..., repositions = false)`, guarded by `followGeneration`.
- **shallowRef**: no in-place mutation of `chart`, `drawnRange`, `latestLiveReport`,
  `chartIndicators` or `staleHiddenIds` anywhere; every write replaces the value.
- **Contract series parsing**: per-bar `KCandle` fields are identical to the former
  `KCandleContract.toKCandle()`; latest mark/index/premium closes are read the same way
  (`readOptionalLine`).
- **Security**: no new endpoint, input sink, dependency or credential handling; symbol
  remains `encodeURIComponent`-encoded; bearer token handling unchanged.

### Findings

| ID | Grade | Tags | Location | Failing scenario | Status |
|----|-------|------|----------|------------------|--------|
| R1-1 | Nit | | app/domain/models/domains/live-k-candle-chart-domain.ts:95 | `rolledOver` needs `previousLatest !== null`, so the **first** live update after a (re)follow never reports a chart-bar close. Load a 5 m (or 1 h / 1 d) chart at 10:59:59 (latest loaded bar 10:55, still forming, excluded from the indicator window); the first SSE frame arrives at 11:00:01 for the 11:00 bucket → `hasClosedAKCandle` is false, and indicators omit the 10:55 bar until 11:05 (1 h chart: 12:00; 1 d chart: next midnight). On `main` they recalculated at 11:01. Window is only the fetch→first-frame latency per bar boundary, hence Nit. Fix: when `previousLatest` is null, compare against the latest rendered bar's open time. | open |
| R1-2 | Nit | | app/domain/models/domains/live-k-candle-chart-domain.ts:101,118 | Each tick copies `rendered` (whole chart) and `settledBuckets` (grows by one entry per touched bucket for the life of the follow: ~1,440/day on a 1 m chart). Per-tick cost is still O(n), not the O(1) ARCH §1 states. Not a correctness issue; a persistent/append-only structure or settling only the bucket that just left the raw window would meet the stated goal. | open |
| R1-3 | Nit | architecture | app/infrastructure/proxy/k-candle-contract-proxy.ts:108; app/domain/models/vo/k-candle-contract-series-vo.ts:22 | The proxy now constructs a `KCandleContractPricesDto` and the VO carries a DTO. `data-access.md` says the proxy normalizes wire data into entity / VO; a DTO is the domain→application shape. A small VO (or keeping the three closes on the VO) would keep the layering. | open |
| R1-4 | Nit | architecture | app/domain/models/domains/live-k-candle-chart-domain.ts:254 | `private loadedKCandleAt` is used by a single public method (`applying`, line 110); `architecture.md` asks for such private methods to be inlined. | open |

No Important findings. No Pre-existing findings recorded.

### Spec gaps

- A chart opened (or re-followed) moments before a bar boundary should still recalculate
  indicators once that bar closes, even if the stream's first frame already belongs to the
  next bar (see R1-1).

---

## Round 2 — PASS

- Date: 2026-12-07
- Reviewer: Claude Opus 5.5 (Anthropic), agent `s5-review-fe` — fresh context: yes (did not
  write the round-1 fixes)
- Reviewed: `ef47d3d6..d37ece07` (fix commits `d1a31b48..d37ece07`) · working tree clean
- Files reviewed: 13 (ignored: 0); also re-read the canvas fast path and both panels'
  rebase call sites for context
- Rules: `.sdd/REVIEW.md` still missing — same stand-in as round 1 (CLAUDE.md
  non-negotiables, `.claude/rules/*.md`, S5-D2, S5-D3)
- Scanners: none installed (defaults) · built-in secret check on added lines: 0 candidates ·
  KEV data: 2026-12-07 (fresh)
- Ceiling: no SAST or dependency scanner ran; no dependency changes; 0 outside-diff candidates.
- Actively exploited (KEV), anywhere in the repo: none reported
- Verification: `NUXT_TELEMETRY_DISABLED=1 HOME=/tmp bun run verify` → exit 0
  (vitest 383 files / 5847 tests passed, typecheck and linters clean).

### Earlier findings re-checked

| ID | Status | Evidence |
|----|--------|----------|
| R1-1 | fixed | `live-k-candle-chart-domain.ts:95-96`: before any live update `previousLatest` is the latest rendered bar's open time, so a first frame in the next bucket reports the close (`rolledOver`). Side effect: following a viewport whose last bar is historical reports one close on the first frame (one extra indicator recalculation per follow) — still fewer than `main`, not recorded. |
| R1-2 | fixed (settled map) / accepted (array copy) | `settledBuckets` is gone; a bucket leaving the raw window is dropped and its bar lives only in `rendered`. The remaining O(n) pointer copy of `rendered` is now stated in ARCH §1 and §2.2 "Per-tick cost". |
| R1-3 | fixed | Proxy builds `ContractPriceClosesVo` (`k-candle-contract-proxy.ts:108`); `KCandleContractSeriesDomain.toChartDto()` turns it into the DTO. |
| R1-4 | fixed | `loadedKCandleAt` removed. New private methods each serve ≥ 2 public methods (`minutes`/`rebuilt`: `withMinute`, `keeping`; `foldedOnto`: `withMinute`, `folded`). |

### Focus areas checked (no finding)

- **Bucket fold** (`live-k-candle-bucket-domain.ts`): same-minute re-send replaces
  `latestMinute` and keeps `foldedEarlier` (no double count); next minute folds the
  previous latest exactly once into `foldedEarlier`; `folded()` = `foldedEarlier` + latest.
  With no base, the first minute seeds open/high/low/close/volume and the open time is
  aligned to the bucket start; open stays the earliest minute's (late minutes re-sort and
  refold from `base`, so an earlier late minute becomes the open). High/low/close/volume and
  the three optional volumes match the removed `foldedBucket` exactly.
- **Copy-on-branch**: a version appends in place only when `earlierCount ===
  earlierMinutes.length`; any older version (or a sibling from a same-minute replace) then
  sees `count < length` and copies its own prefix before appending. `minutes()` always
  slices to `earlierCount`; `rebuilt`/`keeping` allocate fresh arrays. No version can observe
  another's append.
- **`applying` placement**: index/`replaces` reproduce the old tail-replace / append /
  binary-search insert-or-replace cases; first-touch base is the rendered bar, which for a
  never-live-touched bucket is the loaded bar (same as `main`). Raw window trimmed to 2 by
  evicting the oldest key.
- **`rebasedOnto` overlay**: rebase is only reached for extensions of the same chart
  (`!chartView.replacedChart`, `KCandleChartPanel.vue:316`, contract panel `:185`), so an
  untouched loaded bar at/after the earliest live bucket that the keep-filter retains is
  the same history the new chart holds — overlaying it changes no data. Bars in the
  refetched range are still dropped in favour of the new chart; raw buckets refold their
  kept minutes onto the new chart's bar (overlay skips raw buckets, so the base never
  includes live minutes twice).
- **Canvas fast path vs `liveBase`**: `toChartDto()` now keys on `firstLiveBucketStart`;
  a rebase with no surviving live bars returns the new chart itself, and a rebased DTO's
  `liveBase` (the new chart) never equals the previously drawn chart or its `liveBase`, so
  the first draw after a rebase takes the full scan; later ticks share the rendered prefix
  by identity. Round-1 reasoning still holds.
- **Security**: no new input sink, endpoint, dependency or credential handling.

### Findings

| ID | Grade | Tags | Location | Failing scenario | Status |
|----|-------|------|----------|------------------|--------|
| R2-1 | Nit | | app/domain/models/domains/live-k-candle-chart-domain.ts:115,169 | A bucket re-created in the raw window after eviction takes the live-merged rendered bar as its `base`, but `rebasedOnto` refolds raw buckets onto the **new chart's** bar, dropping the evicted minutes. Sequence: raw buckets dropped by a right-extension rebase (or < 2 live buckets held), a minute ≥ 2 buckets late arrives for an older live-touched bucket B (now raw with base = merged B), then a left-extension rebase before B is evicted → B shows only the loaded bar + the late minute; earlier live volume/high/low for B is lost until the next fetch. Round 1 kept such a bucket in `settledBuckets`, which the overlay preserved. Needs a ≥ 2-bucket-late minute the stream does not send (ARCH §2.2), hence Nit. Fix: on re-creation keep the bucket out of the raw window (fold onto the rendered bar only), or have `keeping` refold onto the old rendered bar when the kept minutes do not include the bucket's first minutes. | open |

No Important findings. No Pre-existing findings recorded.

### Spec gaps

- None new.

---

## Dismissals

Human-only. A dismissed `Important` finding no longer blocks.

| ID | Dismissed by | Date | Reason |
|----|--------------|------|--------|
| | | | |

---

## Summary

- Current verdict: PASS (round 2 of max 3)
- Open Important: none
- Open Nit: R2-1
- Security findings, all rounds: 0 found · 0 fixed · 0 dismissed
- Pre-existing recorded: 0
