# Smart DCA & Portfolio Backtest (Web) — Requirements Brief

## Goal

The trading service can now replay a **DCA accumulation** (a fixed amount arrives every month or week, is bought in tranches on buy signals, and what is left can be bought before the period ends) and a **portfolio** (several weighted symbols in one backtest run). The console must let the user set these up in the existing backtest form, stop the mistakes the service would refuse before anything is sent, and read the new report: how much was deposited, what the strategy earned without mistaking deposits for profit, whether its timing beat buying on the first trading day, what happened each month, and how a portfolio's symbols did together and apart.

A backtest that stays on **single position** with **one symbol** looks and behaves as it does today.

## Requirements

### 1. Choosing how the money is used

- Every spot backtest form (strategy script and trading strategy) has an **execution mode**: single position (default) or DCA accumulation. Contract backtest forms do not have it.
- Choosing DCA accumulation shows its own settings: deposit amount, deposit interval (monthly or weekly), tranche size (a fixed amount, or half of the remaining budget), scale-in on or off, and forced period-end purchase days. The form states that deposits land on the first trading day of each period.
- Settings that have no meaning while accumulating disappear and are not sent: initial capital, position sizing, exit levels, exit cost, validation start, parameter sweep and walk-forward validation. What was typed in them comes back on returning to single position.
- The rule guide describes the rules of the execution mode that is chosen.

### 2. Choosing several symbols

- Every spot backtest form can be switched from one symbol to a **portfolio**: 1 to 10 symbols from one market, each with a weight in percent.
- The form shows what the weights add up to and can split them equally.
- A portfolio works with both execution modes. Money amounts in the form are for the whole portfolio.
- Validation start, parameter sweep and walk-forward validation are not offered for a portfolio.

### 3. Refusing mistakes on the spot

- What the trading service would refuse is refused before sending, next to the setting concerned. Anything only the service can judge is shown in its own words, next to a setting that is visible.

### 4. Reading a DCA accumulation report

- Total deposited capital, final equity, time-weighted return, money-weighted annual return and monthly win rate.
- Comparison with first-day DCA: both average costs, the cost reduction and the extra shares.
- One line per complete month: deposited, deployed, average cost, month-end equity, monthly return.
- Every purchase with its reason, and every deposit.
- Figures that need a sale (win rate, closed trades, trade statistics) are not shown, because nothing is ever sold.

### 5. Reading a portfolio report

- The combined scorecard and equity curve, the total trade count, one line per symbol, and the correlation matrix.
- Every closed trade, purchase and deposit says which symbol it belongs to.
- In the list of backtests, a portfolio is recognisable and its symbols are readable.

## Examples (Specification by Example)

Each example lists **only** the data that affects the behavior — nothing more.

### Rule: The form follows the execution mode

| # | Given (only relevant data) | When | Then |
|---|---|---|---|
| 1 (happy) | A spot form just opened | — | Single position is chosen; every setting shown today is there; no DCA setting is shown |
| 2 (happy) | Single position | I choose DCA accumulation | The five DCA settings appear; initial capital, position sizing, exit levels, exit cost, validation start and parameter sweep disappear |
| 3 (boundary) | Initial capital 50,000; I went to DCA accumulation | I return to single position | Initial capital still says 50,000 |
| 4 (boundary) | A stop-loss of 5% and a parameter sweep were filled in | I choose DCA accumulation and submit | Neither takes part in the backtest, and neither blocks it |
| 5 (exception) | A contract backtest form | — | Neither execution mode nor portfolio is offered |

### Rule: Fill timing while accumulating

| # | Given | When | Then |
|---|---|---|---|
| 1 (happy) | Fill timing never touched | I choose DCA accumulation | Fill timing reads "fill at next open" |
| 2 (boundary) | DCA accumulation with "fill at close" chosen | I submit | The backtest fills at the close |
| 3 (boundary) | Single position had "fill at close" | I go to DCA accumulation and back | Single position still has "fill at close" |

### Rule: DCA settings are checked before sending

| # | Given | When | Then |
|---|---|---|---|
| 1 (happy) | Deposit 10,000 monthly, tranche 5,000, forced purchase in the last 2 days | I submit | It is sent and a new run is listed |
| 2 (exception) | Deposit amount 0, or blank | I submit | Not sent; the deposit amount says it must be greater than zero |
| 3 (exception) | Fixed tranche of 0, or blank | I submit | Not sent; the tranche amount says it must be greater than zero |
| 4 (boundary) | Tranche is half of the remaining budget | — | No tranche amount is asked for |
| 5 (boundary) | Forced purchase days blank, or 0 | I submit | It is sent, without forced purchases |
| 6 (exception) | Forced purchase days −1, or 1.5 | I submit | Not sent; it says the days must be a whole number of zero or more |

### Rule: A portfolio is checked before sending

| # | Given | When | Then |
|---|---|---|---|
| 1 (happy) | 0050, 2330, 2454 at 50%, 30%, 20% | I submit | It is sent as one backtest run |
| 2 (boundary) | Weights adding up to 99.9% or 100.1% | I submit | It is sent |
| 3 (exception) | Weights adding up to 99.89% or 100.11% | I submit | Not sent; it says what they add up to |
| 4 (exception) | A weight of 0, or blank | I submit | Not sent; it names the symbol whose weight must be greater than zero |
| 5 (exception) | No symbols | I submit | Not sent; it asks for at least one symbol |
| 6 (boundary) | 10 symbols chosen | — | No further symbol can be added |
| 7 (exception) | 2330 already chosen | I try to add 2330 | It cannot be added again |
| 8 (exception) | 0050 (Taiwan stocks) and BTCUSDT (crypto) | I submit | Not sent; it says all symbols must be from one market |
| 9 (happy) | 3 symbols | I split equally | 33.33% each, 99.99% in total, which can be submitted |

### Rule: What only the trading service can judge

| # | Given | When | Then |
|---|---|---|---|
| 1 (exception) | The service refuses the weights | I submit | Its sentence appears next to the weights |
| 2 (exception) | A portfolio, and the service refuses the trading strategy's signal sources | I submit | Its sentence appears next to the portfolio's symbols, since the single symbol is hidden |

### Rule: The DCA report

| # | Given | When | Then |
|---|---|---|---|
| 1 (happy) | Deposited 120,000, final 132,000, time-weighted 14.25%, money-weighted 16.8%, monthly win rate 75% | I open the run | 120000.00, 132000.00, +14.25%, +16.80%, 75.0% |
| 2 (exception) | The money-weighted return cannot be worked out | I open the run | It says "cannot be computed", not 0% |
| 3 (exception) | No complete month | I open the run | Monthly win rate says "N/A"; the monthly table says there is no complete month |
| 4 (happy) | Baseline cost 175.40, strategy cost 171.85, reduction 2.02%, 14.2 extra shares | I open the run | Those four figures, with +2.02% in the profit colour |
| 5 (boundary) | The strategy cost more than the baseline, −1.5% | I open the run | −1.50% in the loss colour |
| 6 (exception) | The strategy never bought | I open the run | Its average cost and the cost reduction say "N/A"; the purchase list says nothing was bought |
| 7 (happy) | A purchase forced at the period end | I open the run | Its reason reads "forced period-end purchase" |

### Rule: The portfolio report

| # | Given | When | Then |
|---|---|---|---|
| 1 (happy) | 0050, 2330, 2454 completed | I open the run | Combined scorecard and curve, total trade count, 3 symbol lines, a 3 by 3 correlation matrix |
| 2 (exception) | The correlation of one pair cannot be measured | I open the run | That cell shows "—" |
| 3 (boundary) | A portfolio in DCA accumulation | I open the run | The combined part has no first-day DCA comparison; each symbol line has its own |
| 4 (happy) | A portfolio run in the list | I look at the list | It reads "Portfolio · 0050, 2330, 2454" |
| 5 (exception) | 2454 could not be replayed | I look at the list | The run is failed and shows the service's reason naming 2454 |

### Rule: Existing backtests are unchanged

| # | Given | When | Then |
|---|---|---|---|
| 1 (happy) | Single position, one symbol | I submit | Exactly what is sent today is sent |
| 2 (happy) | A single-position run, new or stored before this release | I open it | The report looks as it does today |

## Assumptions

No one was available to answer, so each question took the conventional answer. W-numbers belong to this brief; the trading service's own decisions (its A1–A28) are followed, not repeated.

| # | Question | Decision | Why |
|---|---|---|---|
| W1 | Which forms get the new settings? | Both spot forms; not the contract forms | The service refuses them on contract backtests |
| W2 | Starting values in DCA accumulation? | Deposit 10,000 monthly, fixed tranche 5,000, scale-in on, forced purchase days blank | The source's own sample amounts; blank means "none", like every optional setting on this form |
| W3 | Fill timing in DCA accumulation? | Starts at next open; each mode remembers its own | The service's own default for this mode, and the source's scenario |
| W4 | Weights as fractions or percent? | Percent in the form and the report | Bot capital allocation already uses percent. The ±0.001 tolerance becomes ±0.1 percentage points |
| W5 | Is the single symbol carried into the portfolio? | No; the portfolio starts empty | The first symbol is the user's choice, not a leftover |
| W6 | Deposit day? | Stated, not asked | There is only one possible answer |
| W7 | Hidden settings? | Values kept, never sent | A hidden value must not change or block a run |
| W8 | Is exit cost shown while accumulating? | No | Nothing is sold, so it has no effect |
| W9 | A tranche larger than one deposit? | Allowed | The service spends what remains |
| W10 | How are deposited capital and time-weighted return laid out beside the existing scorecard? | A separate cash-flow card first; the scorecard drops initial capital, total return, win rate, trade count and trade statistics | Total return equals the time-weighted return here, and the rest need a sale |
| W11 | How is the equity curve kept from being misread? | A note says it includes deposits | A deposit makes it rise without any profit |
| W12 | Does the page compute anything? | No figure is computed; it only formats what the service reports | Existing rule for every report |
| W13 | Is the correlation matrix coloured? | No | The numbers suffice, and a colour would suggest good or bad |
| W14 | Can a DCA run be told apart in the list before opening it? | Yes: its line starts with "DCA accumulation" | The service now says the execution mode on every run. Single-position runs stay unmarked, so existing lines do not change |
| W15 | Split-adjusted prices? | No screen change | The service adjusts; charts keep recorded prices. Dividends are out of scope by product decision |

## Out of Scope

- Selling, rebalancing or withdrawing; contract DCA or portfolios.
- Sweeps, walk-forward validation or validation starts over DCA or portfolios.
- Opening one symbol of a portfolio to see its own curve and trades.
- Charts of monthly returns; exporting; saving a portfolio for reuse.
- The assistant, the trade journals' live-versus-backtest comparison, and strategy bots.
- Cash-dividend restoration.

## Open Decisions

None. W3, W4 and W10 are the ones most worth a second look.

## Context / Background

- Source: *Backtest Engine v2 Extension Spec*, 22 December 2026.
- Business rules: the trading service's `2026-12-23-backtest-smart-dca-portfolio` brief.
- Builds on the parameter sweep, walk-forward validation, slippage, risk-adjusted return and background run features.
