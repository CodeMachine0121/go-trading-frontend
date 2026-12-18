<!-- Title (one line, Conventional Commit style, English):
feat(backtest): display buy-and-hold benchmark metrics on backtest summary cards
-->

## Risk: Medium

- Proxy wire contract (`app/infrastructure/proxy/**`) changed — `app/infrastructure/proxy/backtest-result-wire.ts`
- Owners required: none found

## Summary

Backtest summary cards now display the buy-and-hold benchmark returned by the trading service alongside total return and maximum drawdown: **buy-and-hold return** and **buy-and-hold maximum drawdown** (formatted identically to the strategy's return and drawdown, uncoloured) and **excess return** (signed percentage points in Traditional Chinese and English, coloured green when positive, red when negative, and neutral at zero), accompanied by a one-line explanation of how the benchmark is constructed. The group appears on whole, in-sample, and validation segments across spot script, trading strategy, and contract replays, and stays completely hidden on older saved runs where the benchmark fields are absent or incomplete.

## Changes

| Area | What changed | Lines |
|---|---|---|
| Domain models & DTOs (`backtest.ts`, `backtest-buy-and-hold-benchmark-dto.ts`, `backtest-summary-dto.ts`, `backtest-domain.ts`) | Added `BacktestBuyAndHoldBenchmark` entity and `BacktestBuyAndHoldBenchmarkDto`; formatted the three benchmark figures and excess-return tone in `BacktestDomain.summaryDto()` | +53 / −0 |
| Proxy wire mapping (`app/infrastructure/proxy/backtest-result-wire.ts`) | Added optional benchmark fields to `BacktestWire` and shared `buyAndHoldBenchmarkOf` helper requiring all three numeric fields in both spot and contract mappers (including recursive `inSample`/`validation`) | +23 / −0 |
| Summary card & locales (`BacktestSummaryCard.vue`, `traditional-chinese/backtest.ts`, `english/backtest.ts`) | Rendered the three benchmark items and explanatory note behind `v-if="summary.buyAndHoldBenchmark"` with Traditional Chinese and English copy | +38 / −0 |
| Tests (`BacktestRunDetailDialog.spec.ts`, `backtest-proxy-short-term.spec.ts`) | Covered excess-return formatting and tone, uncoloured return/drawdown, note, split segments, spot/trading-strategy/contract replays, legacy runs, English locale, and wire completeness checks | +175 / −1 |

## Testing

- `bun run verify` (`eslint`, `stylelint`, `lint:tokens`, `lint:translations`, `nuxt typecheck`, `vitest run`) on `9045ea30`: 5963/5963 tests passed (387/387 test files), 1229 translation phrases complete, 0 lint/style/type errors
- Spec conformance (`.sdd/2026-12-18-backtest-buy-and-hold-benchmark/CONTRACT.md`): 8/8 acceptance scenarios conform (100%, 0 violations, 0 gaps)
- Independent review (`.sdd/2026-12-18-backtest-buy-and-hold-benchmark/REVIEW-REPORT.md`): 1 round, reviewer Google Gemini (Antigravity); PASS in round 1; 0 Important found, 0 fixed, 0 dismissed by a human, 0 security findings

## How to revert

Revert the merge commit. Only additive UI fields, locales, and optional wire fields were introduced; there are no schema, storage, or configuration changes.

## Where to look first

1. `app/domain/models/domains/backtest-domain.ts:163-206` (~44 lines) — Verify excess-return percentage-point formatting (`+` only when `> 0`, two decimals, localized `個百分點`/`pp`), `toneOfNumber` mapping, and reuse of `signedPercentage`/`percentage`.
2. `app/infrastructure/proxy/backtest-result-wire.ts:288-297` (~10 lines) — Verify `buyAndHoldBenchmarkOf` checks `typeof ... !== 'number'` for all three fields so missing, `null`, or partial fields yield `null` while `0` is preserved.
3. `app/components/molecules/BacktestSummaryCard.vue:55-83` (~29 lines) — Verify the benchmark group and note hide cleanly when `summary.buyAndHoldBenchmark` is `null` and only `summary-excess-return` receives a profit-tone class.

## Known issues (not introduced here)

None.
