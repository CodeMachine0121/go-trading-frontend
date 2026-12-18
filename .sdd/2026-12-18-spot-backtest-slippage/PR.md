<!-- Title (one line, Conventional Commit style, English):
feat(backtest): add shared slippage field to spot replay forms
-->

## Risk: Medium

- Changed lines exceed 300 outside Ignore paths (466 changed lines across 26 files: +366 / −100)
- Proxy wire contract changed (optional `slippagePercentage` now sent on spot script and trading-strategy replay requests) — `app/infrastructure/proxy/backtest-proxy.ts`
- Deployment ordering dependency: `go-trading` must be deployed first, otherwise spot replay endpoints silently ignore `slippagePercentage`
- Owners required: none found

## Summary

Both spot replay forms (strategy script and trading strategy) now display the same optional "滑點（%）" / "Slippage (%)" input directly below transaction costs, matching the contract replay form word for word. Validation moved from contract-only terms into a shared `BacktestSlippageDomain` checked by `BacktestConditionsDomain`, blocking negative values, values above 100, and non-numeric input client-side with the same messages as the trading service while allowing 100 and omitting blank values from the wire request. Contract replay forms continue to show a single slippage field and send the exact same request payload as before.

## Changes

| Area | What changed | Lines |
|---|---|---|
| Domain models (`app/domain/models/domains/`) | Added `BacktestSlippageDomain` (`validate()` and `isSet`), wired it into `BacktestConditionsDomain`, added `slippagePercentage` to both replay request domains, and removed slippage from `ContractBacktestTermsDomain` | +58 / −23 |
| Domain DTOs (`app/domain/models/dto/`) | Added `slippagePercentage` to `BacktestRequestDto` and `TradingStrategyBacktestRequestDto`, and removed it from `ContractBacktestTermsDto` | +9 / −2 |
| Proxy (`app/infrastructure/proxy/`) | Added `slippageBody()` to `scriptReplayBody` and `tradingStrategyReplayBody` (omitting blank/zero values) and removed duplicate slippage serialization from `contractTermsBody` | +16 / −6 |
| UI components (`app/components/`) | Moved slippage `FormField` out of the contract-only block in `BacktestConditionFields.vue` to follow transaction costs; wired `slippagePercentage` into `buildRequest()` on both replay panes | +22 / −18 |
| Tests (`tests/`) | Added `backtest-slippage-domain.spec.ts` and pane/proxy specs for spot slippage labels, submission, omission, validation, and refusal display; updated contract specs to assert a single slippage field | +261 / −51 |

## Testing

- `bun run lint`, `bun run lint:style`, `bun run lint:tokens`, `bun run lint:translations`, `bun run typecheck` on `0ae0293`: all passed (1,221 translation phrases complete across both languages)
- `bun run test` on `0ae0293`: 386/386 test files passed, 5,931/5,931 tests passed
- Spec conformance: 11/11 clauses conform, 0 violations (`CONTRACT.md`)
- Independent review: 1 round, reviewer Gemini 4 Neon (High) / Google Antigravity (`REVIEW-REPORT.md`); 0 Important found, 0 fixed, 0 dismissed

## How to revert

No schema or stored-state change; reverting the merge commit is safe.

## Where to look first

1. `app/domain/models/domains/backtest-slippage-domain.ts:1-47` (~47 lines) — Verify validation bounds (`0 <= slippage <= 100`, `NaN` rejected) and `isSet` using `greaterThan(0)` rather than `!isZero()` / `isPositive()`.
2. `app/infrastructure/proxy/backtest-proxy.ts:78-101, 197-205, 280-289` (~35 lines) — Confirm `slippagePercentage` is omitted when zero/blank and sent once for all four replay endpoints (spot and contract).
3. `app/components/molecules/BacktestConditionFields.vue:409-424` (~16 lines) — Confirm the slippage input renders once for both spot and contract forms directly after transaction costs and binds `slippageError`.

## Known issues (not introduced here)

- Pre-existing: `app/domain/models/vo/backtest-rule-vo.ts:110-116` — The spot replay rule guide dialog still displays "這一版不算手續費、滑點與槓桿" ("This version does not count fees, slippage or leverage"), contradicting both the previously added fee fields and the newly added spot slippage field.
