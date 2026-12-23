<!-- Title (one line, Conventional Commit style, English):
feat(backtest): configure and read smart DCA and portfolio backtests
-->

## Risk: High

- More than 800 changed lines (5,673 changed lines outside Ignore paths: +5,382 / −291 across 96 files, including 2,268 lines of tests and fixtures)
- Proxy wire contract changed — `app/infrastructure/proxy/backtest-proxy.ts`, `app/infrastructure/proxy/backtest-result-wire.ts`, `app/infrastructure/proxy/backtest-run-wire.ts`, `app/infrastructure/proxy/backtest-dca-report-wire.ts`, `app/infrastructure/proxy/backtest-portfolio-report-wire.ts`
- Owners required: none found (no Sensitive paths touched)
- **Release order:** This PR **must be released after** the `go-trading` backend PR of the same branch name (`feat/backtest-smart-dca-portfolio`) is deployed. An older trading service ignores the new DCA and portfolio request keys and rejects those submissions.

## Summary

Users can now configure and submit **DCA accumulation** and **weighted multi-symbol portfolio** backtests from both spot backtest forms (strategy script and trading strategy), across all four mode/portfolio combinations, while contract forms and single-position single-symbol requests remain unchanged. Execution mode defaults to single position with DCA defaults (`10000` monthly deposit on the first trading day, fixed `5000` tranche, scale-in on, forced purchase days blank, next-open fill timing), preserves hidden settings without letting them participate or block submission, and validates DCA settings and portfolio rules (1–10 unique symbols from one market, positive weights totalling `100% ± 0.1%`, with equal split) inline before sending. Completed reports now render cash-flow performance (`TWR`, `XIRR`, monthly win rate), first-day DCA baseline comparison, monthly statements, batched deposit and purchase tables with symbol attribution, per-symbol portfolio summaries, and a correlation matrix, while the backtest runs list distinguishes DCA and portfolio runs.

**Deployment dependency:** Release this frontend PR only after the matching `go-trading` backend PR (`feat/backtest-smart-dca-portfolio`) has been deployed.

## Changes

| Area | What changed | Lines |
|---|---|---|
| Domain models & service (`app/domain/`) | Added execution mode, deposit interval, and order sizing VOs; `BacktestExecutionDomain`, `ExecutionModeDomain`, `DcaPlanDomain`, `BacktestPortfolioDomain`, `BacktestFigureDomain`, `DcaBaselineComparisonDomain`, DCA/portfolio report entities, domains, DTOs, and `DCA_BACKTEST_RULES`; updated request/conditions/run domains and `BacktestService` | +1,064 / −63 |
| Application (`app/application/`) | Exposed `listExecutionModeOptions`, `defaultExecution`, `describeExecution`, `splitPortfolioEqually`, and mode-aware `listBacktestRules` on `BacktestApplication` | +25 / −2 |
| Proxy & wire (`app/infrastructure/proxy/`) | Serialized DCA accumulation and portfolio request bodies while keeping single-position payloads identical; added 13 backend refusal field translations; parsed DCA/portfolio report blocks and run `executionMode` | +273 / −40 |
| Composables (`app/composables/`) | Added `useBacktestExecution` (per-mode remembered fill timing and execution overview) and `useRowBatches` (200-row table batching) | +53 / −0 |
| Components & styles (`app/components/`, `app/assets/styles/`) | Added `DcaAccumulationFields`, `BacktestPortfolioFields`, `DcaPerformanceCard`, `DcaMonthlyStatTable`, `DcaOrderTable`, `DcaDepositTable`, `PortfolioSymbolResultTable`, `PortfolioCorrelationMatrix`, and `RowBatchFooter`; integrated into both backtest panes, `BacktestConditionFields`, `BacktestResultSections`, `BacktestSummaryCard`, and `BacktestTradeTable`; fixed profit/loss specificity in shared report mixins | +1,528 / −185 |
| Locales (`app/locales/`) | Added Traditional Chinese and English copy for execution modes, DCA settings, portfolio controls, and report tables | +172 / −0 |
| Tests & fixtures (`tests/`) | Added domain, composable, proxy, locale, molecule, and pane/report specs and fixtures while keeping all 182 existing single-position specs passing unchanged | +2,267 / −1 |

## Testing

- `bun run verify` on `9b8c1dd9`: ESLint, stylelint, design-token check, translation check (1,345 phrases, both languages complete), `nuxt typecheck`, and Vitest 420/420 test files (6,494/6,494 tests passed)
- End-to-end acceptance tests: none for this feature (no `AC-PLAN.md`; frontend has no E2E test suite)
- Spec conformance (`CONTRACT.md`): 56/56 clauses verified conforming in full-file shadow audit and corroborated by passing mapped Vitest specs (automated narrow-slice audit marked 36/56 ✅ with remaining 20 flagged/unclear verified as false positives due to cross-file constants and delegation)
- Independent review (`REVIEW-REPORT.md`): 2 rounds, reviewer Gemini (Antigravity); 1 Important found (`R1-1`), 1 fixed (`fd91f720`), 0 dismissed; 3 Nits found (`R1-2`, `R1-3`, `R1-4`), all 3 fixed; 0 security findings

## How to revert

No schema, migration, or persisted client state change; revert the merge commit.

## Where to look first

1. `app/components/organisms/StrategyScriptBacktestPane.vue:286,450`, `app/components/organisms/TradingStrategyBacktestPane.vue:236,390`, & `app/components/molecules/DcaAccumulationFields.vue:138` (~20 lines) — Confirm the Round 1 `Important` fix (`R1-1`): native HTML5 form validation remains enabled (no `novalidate`) so malformed numeric input (`5e`, `2-`, `5%`) blocks every submit and retry path instead of degrading to `0`, while `step="any"` allows decimal fees/weights and lets non-integer forced purchase days (`1.5`) reach `DcaPlanDomain` for localized inline refusal.
2. `app/domain/models/domains/backtest-execution-domain.ts:1-45` (~45 lines) — Core decision point owning which conditions apply to each `(executionMode × portfolio)` combination (`accumulates`, `allowsSegmentsAndSweeps`, `dcaPlan`, `portfolio`) and ensuring `null` (contract forms) behaves strictly as single position.
3. `app/infrastructure/proxy/backtest-proxy.ts:106-162,238-250` (~70 lines) — Verify request body serialization and refusal-field translation against `go-trading`: single-position single-symbol payloads stay unchanged, DCA always sends explicit `fillTiming` (including `"close"`), numeric `forceDeployDaysBeforeEnd`, and omits capital/sizing/exit/sweep fields, and portfolio sends exact decimal weight fractions while omitting `symbol`.

## Known issues (not introduced here)

- None open from independent review (all Round 1 findings were fixed and verified in Round 2; 0 pre-existing findings recorded).
- Trading service refusal sentences remain in Traditional Chinese only, matching existing backtest fields; client-side validation covers common DCA and portfolio errors in both Traditional Chinese and English.
