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

## Dismissals

Human-only. A dismissed `Important` finding no longer blocks.

| ID | Dismissed by | Date | Reason |
|----|--------------|------|--------|
| | | | |

---

## Summary

- Current verdict: PASS (round 1 of max 3)
- Open Important: none
- Security findings, all rounds: 0 found · 0 fixed · 0 dismissed
- Pre-existing recorded: 0
