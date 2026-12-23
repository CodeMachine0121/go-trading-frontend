# Review Report — Smart DCA & Portfolio Backtest (Web)

Rules: `.sdd/REVIEW.md` (last updated 2026-12-18)
Design: `.sdd/2026-12-23-backtest-smart-dca-portfolio/ARCH.md`
Base branch: `main`

Rounds are appended in order. Never edit a past round; record fixes and dismissals in
later rounds and in the Dismissals table.

---

## Round 1 — BLOCKED

- Date: 2026-12-23
- Reviewer: Gemini (Antigravity) — fresh context: yes
- Reviewed: `3637fbb5676df5ca81733db16220b40eecbb8473..246306b3a6e62f0ab8f48b302c87c18572fa0c41` · working tree clean
- Files reviewed: 93 (ignored: 5 under `.sdd/**`)
- Scanners: built-in secret scan ran (0) · semgrep / osv-scanner / trivy / gitleaks missing · KEV data: fresh 2026-12-23
- Ceiling: no external SARIF or dependency scanner installed; security review relies on built-in secret checks and manual Pass B; 0 outside-diff candidates
- Actively exploited (KEV), anywhere in the repo: none

### Verification Notes (Backend Contract & Single-Position Compatibility)

- **Backend HTTP contract (`go-trading` `feat/backtest-smart-dca-portfolio` `ARCH.md` §5 & Go code):**
  - Request bodies verified field-by-field: DCA always sends `fillTiming` (including explicit `"close"`), omits `initialCapital`, `positionSizingMode`, `positionSizingValue`, `stopLossPercentage`, `takeProfitPercentage`, `exitCostPercentage`, `validationStartTime`, `parameterSweep`, `walkForwardValidation`, and sends `recurringDeposit.forceDeployDaysBeforeEnd` as a JSON number and `amount` / `orderSizing.value` as decimal strings; `halfRemainingBudget` omits `orderSizing.value`. Portfolio omits `symbol` and sends `portfolio.weights` as exact decimal string fractions. Single-position single-symbol requests are byte-for-byte identical to `main`.
  - All 13 new refusal field translations in `BACKTEST_FIELD_TRANSLATIONS` match backend `internal/domain/models/domains/backtest_errors.go` (`executionMode`, `allowScaleIn`, `recurringDeposit*`, `orderSizing*`, `portfolio*`), and hidden `signalSources` (`symbol`) refusals surface on `portfolioSymbolsError`.
  - Every DCA report field (`totalDepositedCapital`, `twr`, `xirr`, `monthlyWinRate`, `dcaBaselineComparison.*`, `monthlyStats[]`, `deposits[]`, `orders[]`), portfolio report field (`totalTradeCount`, `portfolio.symbols`, `correlationMatrix`, `symbolResults[]`, `closedTrades[].symbol`), and run row field (`executionMode`) matches the backend Go JSON tags and decimal/null semantics.
- **Single-position profit/loss colours (`BacktestSummaryCard.vue`, `BacktestTradeTable.vue`, `app/assets/styles/abstracts/_mixins.scss`):**
  - Moving default `color` from `dd`/`td` onto the container in `@mixin report-figures` and `@mixin report-table` fixed a pre-existing CSS specificity bug where `.backtest-summary-card dd` / `.backtest-trade-table td` `(0,1,1)` shadowed `--positive` / `--negative` `(0,1,0)`. Tone classes and component comments already intended profit/loss colours to apply, and no single-position items were added or removed. Not a regression.
- **`.sdd/REVIEW.md` Fail conditions:** Checked all 8 fail conditions across the diff — 0 hits (dependency direction clean, DTO boundaries intact, `decimal.js` used for all money/prices/weights, no `any`/`@ts-ignore`, class-based models, no swallowed errors, `vi.fn()` mocks typed to interfaces, scoped styles).

### Findings

| ID | Grade | Tags | Location | Failing scenario | Status |
|----|-------|------|----------|------------------|--------|
| R1-1 | Important | | `app/components/organisms/StrategyScriptBacktestPane.vue:287`, `app/components/organisms/TradingStrategyBacktestPane.vue:237` | On a spot or contract backtest form, a user enters malformed text into an optional `<input type="number">` field — e.g. `"5%"` or `"2x"` in Safari/Firefox, or `"5e"` / `"2-"` in Chrome — for `stopLossPercentage`, `takeProfitPercentage`, `entryCostPercentage`, `exitCostPercentage`, `slippagePercentage`, `leverage`, or DCA `forceDeployDaysBeforeEnd`, and submits. Because `novalidate` disables HTML5 `validity.badInput` validation while `<input type="number">` reports `input.value === ""` on malformed input, Vue receives `""`, `conditionNumber` / `DcaPlanDomain` silently converts `""` to `0` ("not set"), and the form submits a backtest with the user's stop-loss, fee, slippage, leverage, or forced-purchase days dropped instead of blocking submission with an error (before this diff, the browser blocked `badInput`). *(Use `step="any"` without `novalidate`, or switch to `type="text" inputmode="decimal"` parsed with `DecimalInputDomain` so malformed strings reach domain validation.)* | open |
| R1-2 | Nit | | `app/components/molecules/BacktestConditionFields.vue:286,321,427,472,489` | `BacktestConditionFields` checks `executionOverview.allowsSegmentsAndSweeps` and `executionOverview.accumulates` without gating on `!replaysOnContractAccount`, diverging from `ARCH.md §4.2` ("on a contract account it ignores them and renders exactly today's form"). Currently unreachable in Nuxt routes because spot/contract script pages are separate routes and `/trading-strategies/new` → `/trading-strategies/:id` remounts via `generateRouteKey`, but any caller mounting `BacktestConditionFields` with `replaysOnContractAccount: true` and an accumulating `executionOverview` would render DCA fields and hide initial capital, position sizing, exit levels, exit cost, and validation start. | open |
| R1-3 | Nit | | `app/components/molecules/BacktestConditionFields.vue:215` | `<BacktestPortfolioFields v-model:symbol="symbol" ...>` binds the portfolio's "add symbol" picker directly to the pane's shared `symbol` model. On `StrategyScriptBacktestPane`, switching from `BTCUSDT` to Portfolio, adding `0050` and `2330`, and then unchecking Portfolio (or switching back to Indicator Preview) overwrites the previously selected single symbol to `2330`. | open |
| R1-4 | Nit | | `app/components/molecules/PortfolioSymbolResultTable.vue:78-91` | When `showCostComparison` is `true`, `<thead>` renders 9 columns while `<tbody>` guards the last 3 `<td>` cells with `v-if="showCostComparison && symbolResult.baselineComparison"`. Current backend populates `dcaBaselineComparison` for every DCA sleeve, so this does not fail today; if any row ever arrives with `baselineComparison === null`, that `<tr>` renders 6 cells under a 9-column header instead of 3 placeholder cells. | open |

### Spec gaps

- None.

---

## Round 2 — PASS

- Date: 2026-12-23
- Reviewer: Gemini (Antigravity) — fresh context: yes
- Reviewed: `246306b3a6e62f0ab8f48b302c87c18572fa0c41..04e59c9c2e471277f67548302b0a7c84ceb6e60f` (plus full `main...HEAD` `3637fbb5676df5ca81733db16220b40eecbb8473..04e59c9c2e471277f67548302b0a7c84ceb6e60f` re-audit) · working tree clean
- Files reviewed: 11 changed since Round 1 (96 total vs `main`, ignored: `.sdd/**`)
- Scanners: built-in secret scan ran (0) · semgrep / osv-scanner / trivy / gitleaks missing · KEV data: fresh 2026-12-23
- Ceiling: no external SARIF or dependency scanner installed; security review relies on built-in secret checks and manual Pass B; 0 outside-diff candidates
- Actively exploited (KEV), anywhere in the repo: none

### Round 1 Finding Verification

| ID | Grade | Status | Verification against Round 1 failing scenario |
|----|-------|--------|-----------------------------------------------|
| R1-1 | Important | **fixed** (`fd91f720`) | Removed `novalidate` from `<form>` in `StrategyScriptBacktestPane.vue:286` and `TradingStrategyBacktestPane.vue:236`; added `step="any"` to decimal `<AppInput type="number">` inputs (`BacktestConditionFields.vue`, `BacktestPortfolioFields.vue`, `DcaAccumulationFields.vue`, `ParameterSweepFields.vue`); converted both Retry buttons (`StrategyScriptBacktestPane.vue:450`, `TradingStrategyBacktestPane.vue:390`) to `type="submit"` (matching the mobile dock submit button in `IndicatorCalculationPanel.vue:1029`). Malformed numeric text (`5e`, `2-`, `5%`) on optional inputs now triggers HTML5 `validity.badInput` and blocks submission on every submit path instead of silently degrading to `""` → `0`. **Judgement on `step="any"` on `dca-force-deploy-days-input` (`DcaAccumulationFields.vue:138`):** sound and intentional (`ARCH.md §4.2`); `step="any"` still blocks malformed `badInput` natively while letting `1.5` pass to `DcaPlanDomain.validate()` so the PRD's localized inline whole-number refusal displays next to the field rather than an OS-language browser step-mismatch popup, while `inputmode="numeric"` keeps the integer keypad on mobile. |
| R1-2 | Nit | **fixed** (`4cef6049`) | `BacktestConditionFields.vue:186-188` computes `accumulates` (`!replaysOnContractAccount && executionOverview.accumulates`) and `allowsSegmentsAndSweeps` (`replaysOnContractAccount || executionOverview.allowsSegmentsAndSweeps`) and uses them across all template conditions (`lines 311, 346, 454, 466, 523, 550`). Mounting `BacktestConditionFields` with `replaysOnContractAccount: true` and an accumulating `executionOverview` now ignores execution settings and renders the exact contract form (`tests/components/molecules/BacktestConditionFields.spec.ts`). |
| R1-3 | Nit | **fixed** (`a0f2536e`) | `BacktestConditionFields.vue:135,229` gives `BacktestPortfolioFields` its own `portfolioSymbol = ref(symbol.value)` model so picking and adding portfolio symbols leaves the pane's shared single `symbol` untouched (`tests/components/organisms/BacktestPaneExecution.spec.ts:463-472`). |
| R1-4 | Nit | **fixed** (`2b29a635`) | `PortfolioSymbolResultTable.vue:12,93-102` adds a `v-else-if="showCostComparison"` branch rendering `COST_COMPARISON_COLUMN_COUNT` (3) `<td>` cells with `—`, keeping rows aligned under the 9-column header even when `baselineComparison` is `null` (`tests/components/organisms/BacktestPortfolioResultSections.spec.ts:97-103`). |

### Full `main...HEAD` Re-Audit Notes (Pass A & Pass B)

- **Single-position compatibility (forms, requests, reports):**
  - Both forms omit `novalidate` as on `main`; `step="any"` on pre-existing decimal inputs fixes pre-existing HTML5 `step="1"` rejection without changing any single-position domain rule or request payload.
  - Hidden DCA/portfolio/sweep/walk-forward inputs unmount via `v-if` when inactive, so hidden fields never block native HTML5 constraint validation or domain validation.
  - `BacktestProxy` (`replayedSymbolsBody`, `moneyBody`, `replayTimingBody`) produces byte-for-byte identical payloads for single-position single-symbol requests as on `main`.
  - All 182 existing single-position specs (`StrategyScriptBacktestPane`, `TradingStrategyBacktestPane`, `backtest-proxy`, `backtest-run-proxy`, `backtest-domain`, `trading-strategy-backtest-request-domain`) pass with zero modified expectations.
- **`.sdd/REVIEW.md` Fail conditions (all 8 re-checked across `main...HEAD`):** 0 hits — domain has zero outer imports, components never import domain service/proxy directly, DTO boundaries preserved, exact `decimal.js` used for money/prices/weights (and `DecimalInputDomain` non-finite inputs like `Infinity`/`NaN` are rejected by `DcaPlanDomain.validate()` and `BacktestPortfolioDomain.validate()`), no `any`/`@ts-ignore`, class-based models, no swallowed errors, `vi.fn()` mocks, scoped styles only.
- **Pass B manual security pass:** No sensitive paths touched (`.sdd/REVIEW.md` sensitive paths: 0 modified), no new routes or auth boundaries, zero `v-html` / raw HTML rendering (all backend strings including `order.reason` and `failureReason` use Vue text interpolation; `ORDER_REASON_LABELS` uses `Map`), no new dependencies or pipeline changes, built-in secret scan 0 hits.

### Findings

None — 0 Important, 0 Security, 0 Nit, 0 Pre-existing.

### Spec gaps

- None.

---

## Dismissals

Human-only. A dismissed `Important` finding no longer blocks.

| ID | Dismissed by | Date | Reason |
|----|--------------|------|--------|
| | | | |

---

## Summary

- Current verdict: PASS (round 2 of max 3)
- Open Important: none (`R1-1` fixed in `fd91f720`; nits `R1-2`, `R1-3`, `R1-4` fixed in `4cef6049`, `a0f2536e`, `2b29a635`)
- Security findings, all rounds: 0 found · 0 fixed · 0 dismissed
- Pre-existing recorded: 0
