# Live K-Candle SSE & Chart Hot-Path Performance (Frontend) — Architecture Design

**Status:** Confirmed
**Tech context:** Nuxt SPA · Vue 3 · TypeScript · `decimal.js` · `lightweight-charts` · Vitest (happy-dom)
**Amends:** `2026-09-03-live-chart-updates`, `2026-09-04-indicator-follows-the-live-edge`,
`2026-09-05-collapsible-console-chrome` (BRIEF line 30), `2026-09-03-chart-indicator-overlay`,
`2026-09-24-contract-chart-live-follow`, `2026-10-21-concurrent-chart-indicator-calculation`

---

## 1. Design Goal & Guiding Principle

- **In one sentence:** Make a live chart cost O(1) `Decimal`/DTO work per tick — in the live domain, in
  Vue reactivity and in the canvas (the one remaining O(n) step is a shallow copy of the rendered bar
  references; see §2.2 "Per-tick cost") — stop indicator recalculation on every 1-minute close of a coarse chart and on hidden
  indicators, and make the live stream back off, pause in background tabs and heal the gap on return,
  without moving any business rule into a component or turning any price into a `number`.
- **Guiding principles:**
  1. **The live source is 1 minute.** The backend's live candle is one minute (`KCandleInterval`); comments
     that say "five minutes" are wrong and are corrected where touched.
  2. **Rules stay in the domain.** "Did a chart bar close?", "which bars changed?", "did the pause miss a
     bar?" are `LiveKCandleChartDomain` questions; browser APIs (`fetch`, `document.visibilityState`)
     stay in `LiveKCandleProxy`.
  3. **Prefix identity is the contract.** A live tail update keeps every earlier `KCandleDto` object
     (`===`), so the canvas can skip comparing them.

## 2. Scope & File-by-File Design

### 2.1 `LiveKCandleProxy` — backoff, keep-alive, visibility pause (decision S5-D3)

| File | Action | Design |
| :--- | :--- | :--- |
| `app/infrastructure/proxy/live-k-candle-proxy.ts` | Modify | One `reconnectTimer` per follow, cleared in `stop()` and before scheduling another (fixes the `abort` listener added per reconnect). Delay = `min(base × 2^attempt, 30 s) × (1 + (random() × 2 − 1) × 0.2)`; `attempt` resets only when a frame arrives (`data:` event **or** `: ping` comment), so a connect-then-drop loop still backs off. Constructor keeps its five parameters and appends optional `maxReconnectDelayMilliseconds = 30_000`, `jitterRatio = 0.2`, `random = Math.random`, `hiddenPauseGraceMilliseconds = 30_000`. Per-connection `AbortController` is separate from the follow's `stopping` one. With `document` present: hidden for 30 s → abort the connection, clear the reconnect timer, **no** `stalled`; visible again → reconnect at once (attempt 0) and call `onResume(pausedSince)`. Hidden at start → start paused. The `visibilitychange` listener is removed in `stop()`. |
| `app/domain/interface/i-live-k-candle-proxy.ts` | Modify | `followKCandles(symbol, onUpdate, onResume?: (pausedSince: Date) => void): () => void`. |

### 2.2 `LiveKCandleChartDomain` — O(1) fold per tick, bounded memory, active-interval close

| File | Action | Design |
| :--- | :--- | :--- |
| `app/domain/models/domains/live-k-candle-chart-domain.ts` | Modify | Holds the loaded chart, the rendered `KCandleDto[]` (ascending), a `LiveKCandleBucketDomain` per bucket **only for the latest two chart buckets**, the earliest live-touched bucket start, the latest live bucket start, `lastClosedBucketStart`, and whether the last `applying()` closed a chart bar. **Tail path** (bucket ≥ latest rendered): the bucket folds one minute and its DTO replaces the last element or is appended — all earlier elements keep identity. **Out-of-order path** (older bucket): binary-search replace/insert; the lineage is marked as not tail-only. A bucket leaving the raw window is simply dropped: its merged bar is already in the rendered array (no separate settled map). `rebasedOnto()` rebuilds once: raw buckets are re-filtered per minute onto the new chart's bars, and rendered bars from the earliest live bucket onward that the filter keeps overlay the new chart. Candleless or foreign-symbol updates return `this`. |
| `app/domain/models/domains/live-k-candle-bucket-domain.ts` | Add | One chart bucket's live minutes: the latest minute (replaced by re-sends of the same minute) plus the fold of every earlier minute, so a tick folds one minute — not up to 1,440 on a `1d` chart. Earlier minutes sit in an append-only array shared between versions, each reading its own prefix (copy-on-branch), so they are kept for rebase filtering and late minutes without being copied per tick. A late minute (earlier than the latest) re-sorts and refolds the bucket. |
| (same) | Per-tick cost | Per update: one minute folded (a constant number of `Decimal` operations), one `KCandleDto`, a ≤ 3-entry map copy, and **one shallow copy of the rendered bar references (O(n) pointers, no per-bar work)**. That copy is the one cost not made O(1): `KCandleChartDto.kCandles` is a plain array that the canvas compares against the previously drawn chart, so every emitted chart must own an array that never changes afterwards; a persistent sequence would change the DTO's shape for every consumer (legend, indicators, panels), which this slice does not take on. Out-of-order minutes and `rebasedOnto()` stay O(bucket minutes) / O(n log n) — rare paths. |
| (same) | Modify | `closedAChartKCandle` (getter on the instance returned by `applying`): true iff (a) the update is `closed` and `(openTime + 1 min) % bucket == 0` and that bucket ≠ `lastClosedBucketStart`, or (b) the update starts a later bucket than the latest one and the previous latest bucket ≠ `lastClosedBucketStart` (gap rollover: missed last minute, reconnect, session close). Before any live update the "latest one" is the latest rendered bar, so a chart loaded just before a bar boundary whose first frame belongs to the next bar still reports that close. Fires once per chart bar: `1d` → 1/day instead of 1,440/day. |
| (same) | Add method | `missedAKCandleSince(pausedSince: Date, now: Date): boolean` — a chart bucket boundary lies in `(pausedSince, now]`. |
| `app/domain/models/dto/k-candle-chart-dto.ts` | Modify | Optional last constructor parameter `liveBase: KCandleChartDto \| null = null`: the loaded chart this one grew from **only at its tail**. Set by the live domain on tail-path results; `null` on loaded charts and out-of-order results. It always points at a loaded chart (whose own `liveBase` is `null`), so references never chain. Replaces the spec's numeric `baseBatchId`, which needed a global counter. |
| `app/domain/service/live-k-candle-service.ts` | Modify | `hasClosedAKCandle` comes from `liveChart.closedAChartKCandle`, not `status === 'closed'`. New optional `onCatchUpNeeded: () => void`: on `onResume(pausedSince)`, calls it when `liveChart.missedAKCandleSince(pausedSince, new Date())`. |
| `app/application/live-k-candle-application.ts`, `app/application/live-k-candle-contract-application.ts` | Modify | Pass `onCatchUpNeeded` through. |

### 2.3 Panels and reactivity

| File | Action | Design |
| :--- | :--- | :--- |
| `app/components/organisms/KCandleChartPanel.vue` | Modify | `chart`, `drawnRange`, `latestLiveReport` → `shallowRef` (every write replaces the whole value). Catch-up: `onCatchUpNeeded` re-runs the current viewport with `repositions = false` (`requestedStartTime`, `requestedEndTime`, `loadedChart`, current choice); the load plan extends to the right only when the user is near the right edge, and `rebaseOnto` keeps live candles without double counting. Comments "五分鐘" → "一分鐘". |
| `app/components/organisms/KCandleContractChartPanel.vue` | Modify | Same `shallowRef`s and catch-up; adds `if (!report.isTrading) return` before touching `chart.value`, matching the spot panel. |
| `app/composables/use-chart-indicators.ts` | Modify | `chartIndicators` → `shallowRef` (all writes replace the array). |

### 2.4 Indicators: hidden ones wait (decision S5-D2)

| File | Action | Design |
| :--- | :--- | :--- |
| `app/composables/use-chart-indicators.ts` | Modify | `staleHiddenIds` (a `shallowRef<ReadonlySet<number>>`). Every recalculation entry point (`recalculateEveryApplied`, the restore in `loadStrategyScripts`, `changeAppliedParameterValue`) calculates **shown** indicators only and adds hidden ones to `staleHiddenIds`. Hiding an indicator with a calculation in flight aborts it (frees a `ConcurrencyLimiter(3)` slot and a backend sandbox slot) and marks it stale. Showing a stale one calls `calculateOne` immediately; a fresh one shows with no request. A successful latest `calculateOne` removes the id. `visibleChartIndicators` also excludes stale ids, so an old line never flashes on reveal. Hidden entries stay in `chartIndicators`, so their colours stay reserved and their list rows keep their line swatches. |

### 2.5 Canvas (`KCandleChart.vue`)

| File | Action | Design |
| :--- | :--- | :--- |
| `app/components/molecules/KCandleChart.vue` | Modify | **Colour cache:** `readColor` reads a `Map<token, color>` filled lazily; cleared at the top of `paintWithCurrentTheme()` and in `onBeforeUnmount`. **Tail fast path:** when `nextChart.liveBase !== null && (nextChart.liveBase === previousChart \|\| nextChart.liveBase === previousChart.liveBase)`, grown by 0 or 1, and the open time at the previous last index matches → tail only, no prefix scan. Otherwise an allocation-free `for` loop replaces `slice().every()`. **Surgical indicators:** price lines and line series in `Map`s keyed `${appliedIndicatorId}:${lineKey}` (one strategy script may be applied twice) storing `{ handle, points or value, colorToken, resolvedColor }`; removed keys are removed, unchanged keys untouched, colour-only changes use `applyOptions`, changed points use `setData` on the same series. Identity of `IndicatorSeriesDto` is **not** a valid "unchanged" signal — colour arrangement rebuilds every series DTO — so compare `points` identity and colour. `createSeriesFor` clears the price-line map (they died with the main series); theme and time-zone changes redraw all indicators. |

### 2.6 Fewer `Decimal`s

| File | Action | Design |
| :--- | :--- | :--- |
| `app/domain/models/domains/k-candle-domain.ts` | Modify | `toDto()` computes the price change once; `trend()` / `priceChangePercent()` and `toDto()` share two private helpers taking that change (each used by two public methods). |
| `app/infrastructure/proxy/k-candle-contract-proxy.ts` | Modify | `findKCandleContractSeries` maps each bar straight to a trade-price `KCandle` (8 `Decimal`s: OHLCV + three volume figures, unchanged semantics) and reads mark / index / premium-index closes from the last bar only into a `ContractPriceClosesVo` (the proxy normalises into entities / VOs, never a DTO). `findKCandleContractsInRange` is untouched. ~20 → ~8 `Decimal`s per bar. |
| `app/domain/models/vo/k-candle-contract-series-vo.ts` | Modify | `(kCandles: KCandle[], interval, latestContractCloses: ContractPriceClosesVo \| null)`. |
| `app/domain/models/vo/contract-price-closes-vo.ts` | Add | Mark / index / premium-index closes and the bar's open time; index and premium index may be `null`. |
| `app/domain/models/domains/k-candle-contract-series-domain.ts` | Modify | Uses `kCandles` directly and turns `latestContractCloses` into the `KCandleContractPricesDto`. |
| `app/domain/models/domains/contract-trade-price-path-domain.ts` | Modify | `toDto(kCandles: readonly KCandle[])` (reads only open time and OHLC). |
| `app/domain/service/contract-trade-journal-service.ts` | Modify | One line in `getPricePath`: `series.kCandles`. |

## 3. What Deliberately Does Not Change

- `Decimal` stays the type of every price and volume in the domain (`code-style.md`).
- The SSE wire format; `: ping` comments were already ignored by `readEvents`.
- `findKCandleContractsInRange` and the contract table page.
- Backend merge order: none required — both PRs are independently compatible.

## 4. Risks & Trade-offs

- A hidden indicator shown after the range changed shows a calculating state for one request instead of
  an instant line (accepted in S5-D2).
- A coarse current bar misses the volume traded during a background-tab pause shorter than one bar; the
  next viewport fetch or reload corrects it (S5-D3 catches up only when a whole bar was missed).
- `contract-trade-journal-service.ts` is also edited by Squad 7 (multi-fill loop, lines ~184-214); this
  slice changes only line ~181, a different hunk.
