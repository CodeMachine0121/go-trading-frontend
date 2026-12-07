<!-- Title:
perf(live-chart): make live chart ticks cheap, back off reconnects, and pause in background tabs
-->

## Risk: High

The repository has no `.sdd/REVIEW.md`, so the default thresholds apply.

- **More than 800 changed lines** — 2,176 changed lines outside `.sdd/` (+1,897 / −279). 1,145 of them are tests under
  `tests/`; production code is 1,031 lines across 20 files under `app/`.
- **Public interface changed** (Medium rule, also fired) — `app/domain/interface/i-live-k-candle-proxy.ts` (optional
  `onResume` callback), `app/domain/models/vo/k-candle-contract-series-vo.ts` (shape returned by
  `IKCandleContractProxy.findKCandleContractSeries`), `app/domain/models/dto/k-candle-chart-dto.ts` (new optional
  `liveBase`). All callers are inside this repository and updated here.
- Owners required: none found (no code-owners file).
- No review or contract override. There is no `CONTRACT.md` for this feature — conformance was not audited; behaviour
  is covered by the tests listed below.
- **Intentional behaviour change (decision S5-D2):** a hidden indicator is no longer recalculated while hidden. Hiding
  it cancels its running calculation; showing it again recalculates at once if the symbol, range, interval, live edge or
  its own values changed meanwhile, otherwise it reappears with no request. This supersedes the "hidden indicators keep
  recalculating" rule of the collapsible console chrome brief (line 30, now marked superseded).
- **Cross-PR overlap:** one line in `app/domain/service/contract-trade-journal-service.ts` (`getPricePath`:
  `series.kCandleContracts` → `series.kCandles`) is in a file the Squad 7 frontend PR (#105) also edits (its multi-fill
  loop, a different hunk). Whichever merges second rebases; the conflict, if any, is this single line.

## Summary

A live chart now costs little per update. Each live minute is folded only into its own chart bar; earlier bars keep
their identity, so the canvas redraws only the last bar or two instead of comparing the whole chart. Indicators are
recalculated once per closed **chart** bar (once a day on a one-day chart instead of 1,440 times), and hidden
indicators wait until they are shown. The live stream reconnects with exponential backoff (3 s up to 30 s, ±20 %
jitter, reset by any received frame including the backend's `: ping` keep-alive), no longer leaks an abort listener per
reconnect, pauses after 30 s in a background tab without saying "stalled", and on return reconnects at once and, if a
whole chart bar was missed, refetches the right edge without moving the viewport (decision S5-D3). Theme colours are
cached, indicator lines are updated one by one instead of all removed and re-added, and contract chart series parse
about 8 instead of 20 `Decimal`s per bar.

**Backend dependency:** none required for correctness. The backend keep-alive (`: ping`) shipped in go-trading #124,
which is merged and deployed; this PR uses it to reset the reconnect backoff.

## Changes

| Area | What changed | Lines |
|---|---|---|
| Live updates — stream (`LiveKCandleProxy`, `ILiveKCandleProxy`) | Backoff + jitter, one reconnect timer, per-connection abort, 30 s background-tab pause, `onResume` | +140 / −15 |
| Live updates — chart merge (`LiveKCandleChartDomain`, new `LiveKCandleBucketDomain`, `KCandleChartDto.liveBase`) | Per-bucket fold, prefix identity, raw minutes kept for the latest two bars only, chart-bar close detection, missed-bar check | +314 / −88 |
| Live updates — orchestration (`LiveKCandleService`, report DTO, both applications) | Close flag from the domain; catch-up callback | +14 / −3 |
| K-candle chart panels (spot and contract) | `shallowRef` chart state, catch-up re-run of the current viewport, contract panel ignores status-only reports | +34 / −15 |
| Chart canvas (`KCandleChart.vue`) | Colour cache, O(1) tail path, surgical per-line indicator updates | +125 / −41 |
| Chart indicators (`use-chart-indicators.ts`) | Hidden indicators skipped and marked stale; abort on hide; recalc on reveal when stale | +80 / −11 |
| Contract chart series (proxy, VO, new `ContractPriceClosesVo`, series and price-path domains, journal service) | Trade-price bars only; latest three closes from the last bar | +72 / −36 |
| K candle (`KCandleDomain`) | Price change computed once per bar | +26 / −17 |
| Tests | Proxy, live domain, canvas, panels, indicators, contract series | +1,092 / −53 |
| Design docs (`.sdd/`) | New ARCH and review report; amendments to live chart, live-edge indicator (PRD + ARCH), chart overlay, contract live follow, concurrent indicator docs, superseded brief line, PROJECT and UL-MAP | (docs) |

## Testing

Run now on `49ac51b1`:
- `NUXT_TELEMETRY_DISABLED=1 HOME=/tmp bun run verify` (eslint, stylelint, design-token check, translations, `nuxt
  typecheck`, vitest) — exit 0; **383/383 test files, 5,847/5,847 tests passed**.
- Spec conformance: not audited (no `CONTRACT.md`).
- Independent review: 2 rounds, reviewer Claude Opus 5.5 (Anthropic), fresh context; 0 Important; round 1 raised 4 Nits,
  all fixed or accepted with the cost documented in round 2; round 2 raised 1 Nit (R2-1), left open — see Known issues.
  Security pass: 0 findings; no dependency changes; no SAST scanner configured.

## How to revert

No schema, data, configuration or backend contract change: revert the merge commit. The backend keeps working with the
previous frontend (it ignores nothing new from the client).

## Where to look first

1. `app/components/molecules/KCandleChart.vue:285-335` (~50 lines) — the `liveBase` lineage fast path: a wrong match
   would silently skip redrawing a changed bar; check it only fires for results of the same live follow.
2. `app/domain/models/domains/live-k-candle-chart-domain.ts:67-200` (~130 lines) — `applying` keeps earlier bars
   identical and detects a closed chart bar once per bar (including the first update after a follow); `rebasedOnto`
   refolds kept minutes without double counting.
3. `app/composables/use-chart-indicators.ts:53-70, 230-258` (~45 lines) — stale-hidden bookkeeping: hide aborts the
   running calculation and marks it stale; reveal recalculates only when stale and never draws the old line meanwhile.

## Known issues (not introduced here / accepted)

- **R2-1 (Nit, open, accepted as a follow-up):** `app/domain/models/domains/live-k-candle-chart-domain.ts:115,169` —
  if a live minute arrives ≥ 2 chart bars late for an already live-touched bar, and a left-extension rebase follows
  before that bar leaves the raw window, the bar shows only its loaded value plus the late minute until the next fetch.
  The live stream never sends minutes that late, so this is not reachable in practice.
- `rendered` is still copied by pointer on each tick (O(n) pointers, no `Decimal` or DTO work) — documented in the
  ARCH "Per-tick cost" note.
- Following a viewport whose last bar is historical reports one bar close on the first live frame (one extra indicator
  recalculation per follow), still far fewer than before.
