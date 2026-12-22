<!-- Title (one line, Conventional Commit style, English):
feat(backtest): submit walk-forward validations and display per-window results
-->

## Risk: High

- More than 800 changed lines (2,222 changed lines outside Ignore paths: +2,197 / −25 across 40 files, including 1,158 lines of tests and fixtures)
- Proxy wire contract changed — `app/infrastructure/proxy/backtest-proxy.ts`, `app/infrastructure/proxy/backtest-run-wire.ts`
- Owners required: none found (no Sensitive paths touched)

## Summary

Users can now enable walk-forward validation underneath parameter sweep axes on both the strategy script and trading strategy backtest forms, enter tuning and validation stretch lengths (in days), and pick a selection metric (defaulting to total return). While filling the form, the UI hides validation start time, previews the UTC-day window count and trial count, disables submission when no window fits or more than 24 windows are produced, and relays any backend refusal verbatim. In the backtest runs list and detail dialog, walk-forward runs are identified ahead of parameter sweeps with their window count and walk-forward efficiency, and finished runs render summary cards for efficiency and combined validation return above a horizontally scrollable per-window table.

## Changes

| Area | What changed | Lines |
|---|---|---|
| Domain models & service (`app/domain/`) | Added `WalkForwardValidationDomain`, `WalkForwardValidationResultDomain`, `WalkForwardEfficiencyDomain`, VO/DTO/entity models, and updated request/run domains and `BacktestService` | +480 / −13 |
| Application (`app/application/`) | Exposed `describeWalkForwardValidation` on `BacktestApplication` | +13 / −0 |
| Proxy & wire (`app/infrastructure/proxy/`) | Sent `walkForwardValidation` body when enabled (omitted otherwise) and parsed `walkForwardValidation` run summaries and `result.windows` ahead of sweep matrices | +102 / −1 |
| Components (`app/components/`) | Added `WalkForwardValidationFields` and `WalkForwardValidationResultSections`; integrated into `BacktestConditionFields`, `ParameterSweepFields`, both backtest panes, and `BacktestRunDetailDialog` | +496 / −11 |
| Locales (`app/locales/`) | Added Traditional Chinese and English copy for walk-forward controls, cards, and table columns | +52 / −0 |
| Tests & fixtures (`tests/`) | Added domain, proxy, pane, and detail dialog unit/component specs and fixtures | +1,054 / −0 |

## Testing

- `bun run verify` on `2fd02399`: ESLint, stylelint, design-token check, translation check (1,271 phrases, both languages complete), `nuxt typecheck`, and Vitest 400/400 test files (6,192/6,192 tests passed)
- Spec conformance (`CONTRACT.md`): 14/15 acceptance scenarios conform (1 partial `NFR-2` covered by `check-translations`; 0 violations, 0 gaps, 0 mis-asserted)
- Independent review: 1 round, reviewer Google Gemini (Antigravity); 0 Important found, 0 fixed, 0 dismissed

## How to revert

No schema or persisted state change; revert the merge commit.

## Where to look first

1. `app/domain/models/domains/walk-forward-validation-domain.ts:34-136` (~103 lines) — Check UTC-day window slicing matches `go-trading`, 24-window cap blocking, and that trial count is shown as a hint without blocking submission.
2. `app/infrastructure/proxy/backtest-run-wire.ts:48-221` & `app/infrastructure/proxy/backtest-proxy.ts:153-165` (~110 lines) — Confirm `walkForwardValidation` is omitted from request bodies when disabled and detail parsing checks `'windows' in wire.result` before `'cells' in wire.result`.
3. `app/domain/models/domains/walk-forward-validation-result-domain.ts:28-88` (~61 lines) — Verify `"無法計算"` note selection (`調參段平均沒賺` vs `沒有可計入的窗格`), remark priority (`failureReason` before `noSelectableValues`), and loss flagging.

## Known issues (not introduced here)

- Open Nit (`R1-1`): `app/domain/models/domains/backtest-request-domain.ts:76,129` (and `trading-strategy-backtest-request-domain.ts:63,93`) — `BacktestConditionsDomain.validate()` runs before `this.validationStartTime` is cleared when `walkForwardValidation` is active (not reachable from the UI panes).
