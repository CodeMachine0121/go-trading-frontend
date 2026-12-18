<!-- Title (one line, Conventional Commit style, English):
feat(backtest): display sharpe, sortino and calmar ratios on backtest summary cards
-->

## Risk: Medium

- Wire/API contract changed — `app/infrastructure/proxy/backtest-result-wire.ts`
- Owners required: none found

## Summary

Backtest summary cards now display the three risk-adjusted return figures computed by the trading service — Sharpe ratio, Sortino ratio, and Calmar ratio — formatted to two decimal places with negative signs preserved, `0.00` for zero, and localized "不適用" / "N/A" when not applicable or absent on older saved runs. A note beneath the three figures explains the daily-return basis (252 trading days per year for Taiwan stocks, 365 for crypto, zero risk-free rate), Calmar's definition, and short-period instability, and stays visible even when all three ratios are not applicable. The figures appear across whole, in-sample, and validation segments, contract replays, and backtest run dialogs without additional network requests or client-side calculation.

## Changes

| Area | What changed | Lines |
|---|---|---|
| Domain models (`backtest.ts`, `backtest-risk-adjusted-return-domain.ts`, `backtest-domain.ts`, `backtest-risk-adjusted-return-dto.ts`, `backtest-summary-dto.ts`) | Add `BacktestRiskAdjustedReturn` entity, display-formatting domain model, and DTO wired into `BacktestDomain.toSummaryDto()` | +62 / −0 |
| Wire mapping (`app/infrastructure/proxy/backtest-result-wire.ts`) | Read optional nullable `sharpeRatio`, `sortinoRatio`, and `calmarRatio` in both spot and contract mappers, defaulting absent fields to `null` | +20 / −0 |
| Summary card & locales (`BacktestSummaryCard.vue`, `traditional-chinese/backtest.ts`, `english/backtest.ts`) | Render the three ratio items and explanatory note in Traditional Chinese and English | +38 / −0 |
| Tests (`backtest-risk-adjusted-return-domain.spec.ts`, `backtest-proxy-short-term.spec.ts`, `BacktestSummaryCard.spec.ts`, `BacktestRunDetailDialog.spec.ts`) | Cover ratio formatting, spot/contract/split/legacy wire decoding, card rendering, and run detail dialog | +160 / −1 |

## Testing

- `bun run verify` (`eslint`, `stylelint`, `lint:tokens`, `lint:translations`, `nuxt typecheck`, `vitest run`) on `f72c5dc9`: 5925/5925 passed (386/386 test files)
- Spec conformance: 16/16 clauses conform
- Independent review: 1 round, reviewer Google Gemini (Antigravity); 0 Important found, 0 fixed, 0 dismissed by a human

## How to revert

Revert the merge commit. Only additive UI fields and optional wire fields were introduced; there are no schema, storage, or configuration changes.

## Where to look first

1. `app/domain/models/domains/backtest-risk-adjusted-return-domain.ts:1-28` (~28 lines) — Confirm `null` maps to localized N/A while numeric ratios (including `0` and negatives) format to two decimal places.
2. `app/infrastructure/proxy/backtest-result-wire.ts:196-267` (~20 changed lines) — Confirm both `toContractBacktest` and `toBacktest` (and recursive `inSample`/`validation`) map missing or `null` wire fields to `null`.
3. `app/components/molecules/BacktestSummaryCard.vue:184-213` (~30 lines) — Confirm the three ratio cells and unconditional note render after the five trade statistics without altering layout or existing fields.

## Known issues (not introduced here)

- Open Nit (`app/domain/models/domains/backtest-risk-adjusted-return-domain.ts:23-25`): A tiny negative number such as `-0.001` formats via `toFixed(2)` as `"-0.00"` rather than `"0.00"`.
