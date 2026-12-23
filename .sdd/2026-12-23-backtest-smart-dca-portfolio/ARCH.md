# Smart DCA & Portfolio Backtest (Web) — Architecture Design

**Status:** Confirmed (autonomous run; decisions are W1–W15 in `BRIEF.md` and §8)
**Source PRD:** `.sdd/2026-12-23-backtest-smart-dca-portfolio/PRD.md`
**Tech context:** Nuxt 3 / Vue 3 · TypeScript strict · Clean / Onion (`.vue` → Application → Domain ← Proxy) · `decimal.js` · Vitest
**Backend contract:** go-trading, same feature folder, `ARCH.md` §5 (rechecked field by field, document and code, at commit `0041d77`, after its review round 2)

---

## 1. Design Goal & Guiding Principle

- **In one sentence:** both spot backtest forms gain one new input object (`BacktestExecutionDto`: mode, DCA settings, portfolio), the submit body gains the matching keys only when they are used, and the report gains two optional blocks (DCA, portfolio) read from the existing run detail.
- **Guiding principle:** **one place decides what fits together.** `BacktestExecutionDomain` alone knows which conditions a mode uses. The form asks it what to show, the request models ask it what to validate, and the proxy asks it what to send. No component or proxy compares `executionMode` strings.
- **Compatibility rule:** with single position and one symbol, the new object contributes **nothing**: no key in the body, no check, no report block. Existing tests must pass without editing an expectation.

---

## 2. Change Scope

| Area | Action | What / Why |
| :--- | :--- | :--- |
| `domain/models/vo` | **Add** `execution-mode-vo`, `deposit-interval-vo`, `order-sizing-mode-vo` | Literal unions with their ordered value lists |
| `domain/models/vo/backtest-rule-vo.ts` | **Modify** | Add `DCA_BACKTEST_RULES`; the two existing lists stay |
| `domain/models/dto` | **Add** input, overview and report DTOs (§3). **Modify** the two request DTOs, `ClosedTradeDto`, `BacktestSummaryDto`, `BacktestResultSectionDto` | All additions are optional trailing constructor parameters |
| `domain/models/entities` | **Add** `backtest-dca-report.ts`, `backtest-portfolio-report.ts`. **Modify** `backtest.ts`, `backtest-run.ts` | Report blocks as nullable trailing fields; `ClosedTrade.symbol`; `BacktestRun.executionMode` |
| `domain/models/domains` | **Add** §3. **Modify** `BacktestConditionsDomain`, both request domains, `BacktestDomain`, `BacktestRunDomain` | Validation, formatting, list wording |
| `domain/errors/backtest-field-error.ts` | **Modify** | New `BacktestField` values (§5.3) |
| `domain/service`, `application` | **Modify** `BacktestService`, `BacktestApplication` | Form questions (§3.2) and the mode argument of `listBacktestRules` |
| `infrastructure/proxy` | **Modify** `backtest-proxy.ts`, `backtest-result-wire.ts`, `backtest-run-wire.ts`. **Add** `backtest-dca-report-wire.ts`, `backtest-portfolio-report-wire.ts` | Body, field translations, report parsing, the run's execution mode |
| `composables` | **Add** `use-backtest-execution.ts` | Form state shared by both panes |
| `components/molecules` | **Add** §3.4. **Modify** `BacktestConditionFields`, `BacktestSummaryCard`, `BacktestTradeTable` | Inputs and report blocks |
| `components/organisms` | **Modify** `StrategyScriptBacktestPane`, `TradingStrategyBacktestPane`, `BacktestResultSections` | Wiring |
| `locales/{traditional-chinese,english}/backtest.ts` | **Modify** | New `execution`, `portfolio`, `dcaReport`, `portfolioReport` groups |
| `submitContract*` methods, `ContractBacktestTermsDomain` | **Not touched** | The panes pass `null` for execution on a contract account |
| `BacktestRunProxy`, `BacktestRunDetailDialog`, run list and polling | **Not touched** | The report is still one `Backtest`. It has neither `windows` nor `cells`, so today's dispatch already sends it to `toBacktest` |
| Sweep, heatmap, walk-forward, risk-ratio and buy-and-hold models | **Not touched** | Refused in these modes, or unchanged in meaning |
| Bot symbol and capital-allocation fields | **Not reused** | Bound to bot page DTOs and wording; a bot may leave money unallocated, a portfolio may not |
| Charts, trade journals, assistant, `dependencies.ts` | **Not touched** | Out of scope; no new proxy or service |

---

## 3. New Classes / Modules

### 3.1 Input

| Name | Kind | Responsibility | Satisfies |
| :--- | :--- | :--- | :--- |
| `ExecutionMode` | VO | `singlePosition` (first, default), `dcaAccumulation` | US-01 |
| `DepositInterval`, `OrderSizingMode` | VO | `monthly`, `weekly` / `fixedAmount`, `halfRemainingBudget` | US-01 |
| `DcaAccumulationDto` | DTO | Raw input: `depositAmount`, `depositInterval`, `forceDeployDaysBeforeEnd`, `allowsScaleIn`, `orderSizingMode`, `orderSizingValue`. Numbers stay strings, as in `WalkForwardValidationDto` | US-01 |
| `BacktestPortfolioHoldingDto` | DTO | `symbol`, `market: MarketValue \| null`, `weightPercentage` (string) | US-02 |
| `BacktestPortfolioDto` | DTO | `enabled`, `holdings`. The switch is inside so the holdings survive it | US-02 |
| `BacktestExecutionDto` | DTO | `executionMode`, `dcaAccumulation`, `portfolio`. Last, optional parameter of both request DTOs (`= null`) | US-01, US-02 |

### 3.2 Input behaviour

| Name | Kind | Responsibility | Satisfies |
| :--- | :--- | :--- | :--- |
| `ExecutionModeDomain` | Domain model | One mode: whether it accumulates, its default fill timing, its name. Reads an unknown or missing mode as single position. Shared by the form's options and the run list, so the name has one source | US-01, US-03 |
| `DecimalInputDomain` | Domain model, **existing** | A number as typed, already used by the trade journals: its exact decimal, or `null` when blank or unreadable. Used for every typed DCA amount and portfolio weight | US-01, US-02 |
| `DcaPlanDomain` | Domain model | Parses and validates `DcaAccumulationDto`; exposes the parsed values. Same name as the service's | US-01 refusals |
| `BacktestPortfolioDomain` | Domain model | Validates holdings; total weight; whether a symbol can be added; `splitEqually()`; weights as fractions | US-02 |
| `BacktestExecutionDomain` | Domain model | Answers `accumulates`, `isPortfolio`, `allowsSegmentsAndSweeps`, `defaultFillTiming`; exposes the `dcaPlan` and `portfolio` in use (`null` otherwise), which validate themselves; `toOverviewDto()`. Accepts `null` and then behaves as single position | US-01, US-02, US-05 |
| `BacktestExecutionOverviewDto` | DTO | What the form shows: the four answers above, the mode's one-line description, `asksTrancheAmount`, and `portfolio` (a `BacktestPortfolioOverviewDto`, `null` for one symbol) | US-01, US-02 |
| `BacktestPortfolioOverviewDto` | DTO | `totalWeightText`, `weightsAreBalanced`, `canAddSymbol` | US-02 |

`BacktestApplication` gains four methods, each a pass-through to `BacktestService`:

- `listExecutionModeOptions(): ExecutionModeOptionDto[]`
- `defaultExecution(): BacktestExecutionDto` — the starting values of W2.
- `describeExecution(execution): BacktestExecutionOverviewDto`
- `splitPortfolioEqually(portfolio): BacktestPortfolioDto`

`listBacktestRules(marketDataKind, executionMode = 'singlePosition')` returns `DCA_BACKTEST_RULES` for an accumulating spot backtest.

### 3.3 Report

| Name | Kind | Responsibility | Satisfies |
| :--- | :--- | :--- | :--- |
| `BacktestDcaReport` with `DcaBaselineComparison`, `DcaMonthlyStat`, `DcaDeposit`, `DcaOrder` | Entity | The service's block as is; `toDomain()` | US-03 |
| `BacktestPortfolioReport` with `PortfolioSymbolResult` | Entity | As is; keeps only the summary figures a symbol line shows. `portfolio.weights` is not kept: each symbol result carries its own weight; `toDomain()` | US-04 |
| `BacktestFigureDomain` | Domain model | One figure (`Decimal \| number`) in the scorecard's style: `amount()`, `price()`, `percentage()`, `signedPercentage()`, `tone()`. Shared by the three models below, so they cannot drift | US-03, US-04 |
| `DcaBaselineComparisonDomain` | Domain model | The four comparison figures, "N/A" and colour. Used by the DCA report and by symbol lines | US-03, US-04 |
| `BacktestDcaReportDomain` | Domain model | → `BacktestDcaReportDto`; "cannot be computed", "N/A", purchase reasons | US-03 |
| `BacktestPortfolioReportDomain` | Domain model | → `BacktestPortfolioReportDto`; weights as percent, "—" for a missing correlation | US-04 |
| `BacktestDcaReportDto`, `DcaBaselineComparisonDto`, `DcaMonthlyStatDto`, `DcaDepositDto`, `DcaOrderDto`, `BacktestPortfolioReportDto`, `PortfolioSymbolResultDto`, `PortfolioCorrelationRowDto` | DTO | Display-ready strings and tones; times stay `Date` | US-03, US-04 |

`JournalNumberDomain` is not used: it groups thousands and writes `−`, while backtest reports do neither.

### 3.4 Components and composable

| Name | Kind | Responsibility |
| :--- | :--- | :--- |
| `useBacktestExecution(backtestApplication)` | Composable | Holds `execution` and a writable `fillTiming` that remembers one value per mode; computes `overview` |
| `DcaAccumulationFields` | Molecule | The five DCA settings and the deposit-day sentence; `v-model` of `DcaAccumulationDto` |
| `BacktestPortfolioFields` | Molecule | `SymbolField` plus an add button, one row per holding (weight, remove), total, split equally; `v-model` of `BacktestPortfolioDto`. Takes the market from `SymbolField`'s existing `selected` event |
| `DcaPerformanceCard` | Molecule | Five cash-flow figures and the first-day DCA comparison (absent when null) |
| `DcaMonthlyStatTable` | Molecule | Monthly lines, or the "no complete month" sentence |
| `DcaOrderTable`, `DcaDepositTable` | Molecule | Purchases and deposits, 200 at a time like `BacktestTradeTable`; symbol column when asked |
| `PortfolioSymbolResultTable` | Molecule | One line per symbol; three cost columns when accumulating |
| `PortfolioCorrelationMatrix` | Molecule | Table with symbols on both edges |

Select labels come from the locale catalogue, as in `WalkForwardValidationFields`; the execution mode's come from the domain, as fill timing's do, because the run list says the same names. Labels inside reports come from the domain, as in `BacktestDomain`. Wide tables scroll inside their own wrapper.

---

## 4. Modified Components

### 4.1 What each combination uses

`BacktestExecutionDomain` owns this table. "—" means not shown, not validated and not sent.

| Condition | Single, one symbol | Single, portfolio | DCA, one symbol | DCA, portfolio |
| :--- | :--- | :--- | :--- | :--- |
| Single symbol | ✓ | — | ✓ | — |
| Portfolio holdings | — | ✓ | — | ✓ |
| Initial capital, position sizing, exit levels, exit cost | ✓ | ✓ | — | — |
| DCA settings | — | — | ✓ | ✓ |
| Fill timing | sent unless `close` | sent unless `close` | **always sent** | **always sent** |
| Entry cost, slippage | ✓ | ✓ | ✓ | ✓ |
| Validation start, sweep, walk-forward | ✓ | — | — | — |

### 4.2 Input side

| Component | Change |
| :--- | :--- |
| Both request DTOs | `execution: BacktestExecutionDto \| null = null` as the last parameter |
| `BacktestConditionsDomain.validate()` | Builds the execution domain. Order follows the form: portfolio → time range → validation start (if allowed) → DCA plan **or** capital, sizing and exit levels → transaction costs → slippage |
| `BacktestConditionsDomain` (sweep) | Owns the one answer to which validation start, parameter sweep and walk-forward count, for both request domains; `validateParameterSweep()` is separate because a script replay first checks its indicator value type |
| `BacktestRequestDomain`, `TradingStrategyBacktestRequestDomain` | Expose `execution: BacktestExecutionDomain`. The "symbol is required" check applies to one symbol only. `validationStartTime`, `parameterSweep` and `walkForwardValidation` become `null` when not allowed, **before** they are parsed or validated |
| `BacktestConditionFields` | `v-model:execution` and `executionOverview`; on a contract account it ignores them and renders exactly today's form. Adds the mode select and portfolio switch, shows the two new molecules, and hides conditions by the overview |
| Both panes | Keep the browser's own form check: a malformed number (`5e`) reads as an empty value, so only the browser can tell it from "not set". Number inputs that take decimals carry `step="any"`, or a 0.0855 fee or 33.33 weight would be stopped; so does forced purchase days, so that 1.5 still gets the page's own refusal. Every way to send, retry included, goes through the form's submit. Use the composable. A computed **effective axes** list is empty when sweeps are not allowed; it replaces `parameterSweepAxes` in the overview, `sweptFields`, the button label, walk-forward and the request. Pass `null` execution on a contract account |

Without the effective-axes step, a hidden sweep would still disable the slippage input and block sending through the walk-forward check.

### 4.3 Report side

| Component | Change |
| :--- | :--- |
| `Backtest` | Trailing `dcaReport` and `portfolioReport`, both `null` by default |
| `ClosedTrade`, `ClosedTradeDto` | Trailing `symbol: string \| null = null` |
| `BacktestSummaryDto` | Trailing `showsSinglePositionFigures = true`; `false` when a DCA report exists. `BacktestSummaryCard` then leaves out initial capital, total return, win rate, trade count and trade statistics, and labels the opened-position count "purchases" |
| `BacktestResultSectionDto` | Trailing `dcaReport` and `portfolioReport` DTOs, `null` by default |
| `BacktestResultSections` | Order: cash-flow card → scorecard → curve (with the "includes deposits" note) → monthly table → symbol table → correlation → purchases and deposits, **or** closed trades |
| `BacktestTradeTable` | `showSymbol = false`; adds the column |
| `BacktestRunDomain.description` | A `symbol` containing a comma is a portfolio: "投資組合 · 0050、2330、2454" / "Portfolio · 0050, 2330, 2454". A trading symbol never contains a comma, so a portfolio of one symbol reads like that symbol. A DCA run starts with "定期定額累積" / "DCA accumulation"; a single position gets no mark |

`BacktestRunDomain.outcome` needs no change: the service reports the time-weighted return, the drawdown and the purchase count in the existing three fields.

---

## 5. HTTP Contract Consumed

### 5.1 Request

Sent to `POST /backtests` and `POST /trading-strategies/:id/backtests`. Answer: the queued run, as today.

```jsonc
{
  // omitted with a portfolio
  "symbol": "0050",
  // the next four are omitted when accumulating, together with both exit distances and exitCostPercentage
  "initialCapital": "10000", "positionSizingMode": "allIn", "positionSizingValue": "50",
  // always present when accumulating
  "fillTiming": "nextOpen",
  // the next four keys only when accumulating
  "executionMode": "dcaAccumulation",
  "allowScaleIn": true,
  "recurringDeposit": {
    "amount": "10000",               // string: exact decimal
    "interval": "monthly",
    "depositDay": "firstTradingDay",
    "forceDeployDaysBeforeEnd": 2    // NUMBER: the service refuses a string here
  },
  "orderSizing": { "mode": "fixedAmount", "value": "5000" },  // no "value" for halfRemainingBudget
  // only with a portfolio
  "portfolio": { "symbols": ["0050", "2330", "2454"], "weights": ["0.5", "0.3", "0.2"] }
}
```

Three traps:

1. **`fillTiming` must be explicit when accumulating.** Today the proxy omits `close` because it is the default. In DCA accumulation the service's default is `nextOpen`, so omitting `close` would silently change the backtest.
2. **`positionSizingMode` must be absent when accumulating**, even as `allIn`. The service refuses any non-blank value.
3. **Single position sends no `executionMode`**, so the body stays identical to today's.

### 5.2 Client-side checks and the service's 400 rules

| Service rule | Checked by | `BacktestField` |
| :--- | :--- | :--- |
| Deposit amount > 0 | `DcaPlanDomain` | `depositAmount` |
| Interval and deposit day are known values | Select; constant | — |
| Forced purchase days ≥ 0, whole number | `DcaPlanDomain` (blank = 0) | `forceDeployDaysBeforeEnd` |
| Fixed tranche > 0 | `DcaPlanDomain` | `orderSizingValue` |
| No capital, sizing, exit levels, validation start, sweep or walk-forward when accumulating | Never sent (§4.1) | — |
| No DCA settings on a single position | Never sent | — |
| 1–10 symbols, no repeats, one market | `BacktestPortfolioDomain`. An unknown market (`null`) is left to the service | `portfolioSymbols` |
| Each weight > 0 | `BacktestPortfolioDomain` | `portfolioWeights` |
| Sum of weights within 1 ± 0.001, inclusive | `BacktestPortfolioDomain`: percent total within 100 ± 0.1, in `Decimal` | `portfolioWeights` |
| Not on a contract backtest | Not offered | — |

An equal split writes `100 ÷ n` rounded to two decimals. For 1–10 symbols the total is at most 0.03 points away from 100, so it always passes.

### 5.3 Refusals

Shape unchanged: `{ "message", "field" }`. New entries in `BACKTEST_FIELD_TRANSLATIONS`:

| Service `field` | `BacktestField` |
| :--- | :--- |
| `executionMode`, `allowScaleIn` | `executionMode` |
| `recurringDeposit`, `recurringDeposit.amount`, `recurringDeposit.interval`, `recurringDeposit.depositDay` | `depositAmount` |
| `recurringDeposit.forceDeployDaysBeforeEnd` | `forceDeployDaysBeforeEnd` |
| `orderSizing`, `orderSizing.mode`, `orderSizing.value` | `orderSizingValue` |
| `portfolio.symbols` | `portfolioSymbols` |
| `portfolio.weights` | `portfolioWeights` |

- The tranche message is shown under the tranche mode select when no amount is asked for.
- `signalSources` is translated to `symbol` today, and that field is hidden with a portfolio. The panes therefore pass `portfolioSymbols ?? symbol` as the portfolio's symbol message.

### 5.4 Report fields read

Source: `GET /backtest-runs/:id` → `result`. Decimals arrive as strings and go straight to `Decimal`; rates are numbers.

| Block | Present when | Fields |
| :--- | :--- | :--- |
| DCA | `totalDepositedCapital` exists | `totalDepositedCapital`, `twr`, `xirr` (null), `monthlyWinRate` (null) |
| Baseline | `dcaBaselineComparison` is not null | `baselineAvgEntryPrice` (null), `strategyAvgEntryPrice` (null), `costReductionPct` (null), `excessShares` |
| `monthlyStats[]` | DCA | `month`, `deposited`, `deployed`, `avgEntryPrice` (null), `monthEndEquity`, `monthlyReturnPct` |
| `deposits[]` | DCA | `symbol`, `time`, `amount`, `cashBalance`, `currentMonthRemainingBudget`, `totalDepositedCapital` |
| `orders[]` | DCA | `symbol`, `time`, `reason`, `amount`, `price`, `units`, `transactionCost`, `cashBalance`, `currentMonthRemainingBudget`, `avgEntryPrice` |
| Portfolio | `portfolio` exists | `totalTradeCount`, `portfolio.symbols`, `portfolio.weights`, `correlationMatrix` (cells null), `symbolResults[]` |
| `symbolResults[]` | Portfolio | `symbol`, `weight`, `summary.{finalEquity, totalReturnRate, maximumDrawdown, positionOpenCount}`, `dcaBaselineComparison` (absent unless DCA) |
| Existing, used again | Always | `summary.*`, `equityCurve[]`, `fillTiming`; `closedTrades[].symbol` in portfolios |

- `…Pct`, `twr`, `xirr` and `monthlyWinRate` are **fractions**: `0.0202` is shown as `+2.02%`.
- Every array is read with `?? []`, as today.
- An unknown `reason` is shown as it came, so a newer service does not break the page.
- Final equity in the cash-flow card is `summary.finalEquity`.
- `monthlyStats[].avgEntryPrice` is null in every month of a portfolio, and in a month without purchases.

### 5.5 Run row

Every run object (list row, submit answer, cancel answer, detail) carries `executionMode`: `singlePosition` or `dcaAccumulation`, never null. It is read as optional, so an older service's run reads as single position.

---

## 6. Component Relationships

```mermaid
flowchart TD
    Pane[StrategyScriptBacktestPane / TradingStrategyBacktestPane] --> Use[useBacktestExecution]
    Pane --> Fields[BacktestConditionFields]
    Fields --> DF[DcaAccumulationFields]
    Fields --> PF[BacktestPortfolioFields]
    Use --> App[BacktestApplication] --> Svc[BacktestService]
    Svc --> Req[BacktestRequestDomain / TradingStrategyBacktestRequestDomain]
    Req --> Cond[BacktestConditionsDomain] --> Exec[BacktestExecutionDomain]
    Exec --> Plan[DcaPlanDomain]
    Exec --> Port[BacktestPortfolioDomain]
    Svc --> Proxy[BacktestProxy] -->|body| API[(Trading service)]
    RunProxy[BacktestRunProxy] -->|result| Wire[backtest-result-wire] --> DW[backtest-dca-report-wire]
    Wire --> PW[backtest-portfolio-report-wire]
    Wire --> Entity[Backtest] --> BD[BacktestDomain]
    BD --> DR[BacktestDcaReportDomain]
    BD --> PR[BacktestPortfolioReportDomain]
    BD --> Sections[BacktestResultSections]
```

---

## 7. Extensibility, Order, Tests and Traceability

### 7.1 Handoff notes

- **Most likely next requirement:** another tranche rule or deposit day. Add the value to its VO, a label to both locales, and its rule to `DcaPlanDomain`.
- **Sweeping a DCA or portfolio:** once the service accepts it, change `allowsSegmentsAndSweeps`. Nothing else decides it.
- **Another execution mode:** add it to its VO and `ExecutionModeDomain`, and a column to §4.1 inside `BacktestExecutionDomain`.
- **Do not hardcode** `executionMode ===` outside `ExecutionModeDomain`, or the 10-symbol limit outside `BacktestPortfolioDomain`.
- **Known debt:** `BacktestDomain` keeps its private formatting methods next to `BacktestFigureDomain`. Merging them belongs in a change that is allowed to touch the single-position report.

### 7.2 Suggested order

Each step ships on its own.

1. **DCA report** — entities, wire, domains, components.
2. **DCA form** — execution domain, plan, request, proxy, composable, fields, rules.
3. **Portfolio report and list wording.**
4. **Portfolio form.**


### 7.3 Tests

| Spec | What it pins |
| :--- | :--- |
| `backtest-execution-domain.spec` | The §4.1 table; `null` behaves as single position |
| `dca-plan-domain.spec`, `backtest-portfolio-domain.spec` | Every refusal and boundary, including 99.9 / 100.1 / 99.89 / 100.11 and equal splits of 1–10 |
| `backtest-dca-report-domain.spec`, `backtest-portfolio-report-domain.spec`, `backtest-figure-domain.spec` | Formats, nulls, colours |
| `backtest-run-domain.spec` | Portfolio and DCA wording |
| `backtest-proxy-execution.spec` | Bodies of all four combinations on both endpoints (absent keys, explicit `fillTiming: "close"`, numeric day count); refusals |
| `backtest-run-proxy.spec` | Reports with and without each block |
| Pane specs | Switching modes keeps values; a hidden sweep does not block; the contract form is unchanged; the `signalSources` message is visible |
| Existing backtest specs | Pass with **no changed expectation** (US-05) |

### 7.4 Traceability

| PRD scenario | Fulfilled by |
| :--- | :--- |
| US-01 form opens on single position; DCA shows its own settings | `defaultExecution()`, `BacktestExecutionOverviewDto`, `BacktestConditionFields`, `DcaAccumulationFields` |
| US-01 hidden settings are kept | Pane refs stay untouched |
| US-01 hidden settings take no part | §4.1; effective axes; request domains |
| US-01 fill timing starts at next open; each mode remembers its fill timing | `BacktestExecutionDomain.defaultFillTiming`, `useBacktestExecution` |
| US-01 fill at close is honoured | `BacktestProxy` always sends it when accumulating |
| US-01 rule guide follows the execution mode | `listBacktestRules`, `DCA_BACKTEST_RULES` |
| US-01 contract forms do not offer it | Panes pass `null` execution |
| US-01 valid DCA is sent | `BacktestProxy`; existing submitted message and list |
| US-01 mistaken setting refused; half of budget needs no amount; no forced purchases | `DcaPlanDomain` |
| US-01 trading service refuses a DCA setting | `BACKTEST_FIELD_TRANSLATIONS` |
| US-02 valid portfolio sent as one run | `BacktestPortfolioDomain`, `BacktestProxy` |
| US-02 weights' tolerance; weight not positive; no symbols; one market | `BacktestPortfolioDomain.validate()` |
| US-02 at most ten; no repeated symbol | `BacktestPortfolioDomain`, `BacktestPortfolioFields` |
| US-02 splitting equally | `splitPortfolioEqually` |
| US-02 settings a portfolio cannot use | `allowsSegmentsAndSweeps` |
| US-02 service refuses the weights; refusal about a hidden setting | Field translations; `portfolioSymbols ?? symbol` |
| US-03 cash-flow performance; cannot be worked out; no complete month | `BacktestDcaReportDomain`, `DcaPerformanceCard`, `DcaMonthlyStatTable` |
| US-03 first-day comparison; paid more; never bought | `DcaBaselineComparisonDomain`, `DcaOrderTable` |
| US-03 monthly statement; purchase reason; deposits listed | `BacktestDcaReportDomain`, the three DCA tables |
| US-03 figures that need a sale are left out | `showsSinglePositionFigures`, `BacktestResultSections` |
| US-03 list tells DCA runs apart; stored run in the list | `BacktestRun.executionMode`, `ExecutionModeDomain`, `BacktestRunDomain.description` |
| US-04 completed portfolio; correlation not measured | `BacktestPortfolioReportDomain`, `PortfolioSymbolResultTable`, `PortfolioCorrelationMatrix`, existing scorecard |
| US-04 portfolio in DCA accumulation | Null baseline in the combined block; `DcaBaselineComparisonDomain` per symbol |
| US-04 every line says its symbol | `ClosedTrade.symbol`, `showSymbol` on the tables |
| US-04 portfolio in the list; portfolio that failed | `BacktestRunDomain.description`; existing `outcome` |
| US-05 submitting; opening | Nothing contributed by default; nullable report blocks |

---

## 8. Risks & Open Decisions

- **Limits only the service knows.** The joined symbol names of a portfolio may take at most 255 characters. Ten real symbols never reach it; a refusal would appear next to the portfolio's symbols.
- **Deployment order.** An older service would ignore the new keys. A DCA request would then fail on the missing initial capital, but a single-position portfolio would fail only on the missing symbol. Deploy the service first.
- **The service's refusals are in Traditional Chinese only**, as for every existing field. The client-side checks cover the common cases in both languages.
- **Market dates.** Purchases and deposits are shown in the user's display time zone, like closed trades. A month line uses the market's own month, so a deposit near midnight can show a neighbouring date.
- **Open decisions:** none.
