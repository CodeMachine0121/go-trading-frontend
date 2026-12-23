# Product Requirements Document (PRD) — Smart DCA & Portfolio Backtest (Web)

**Status:** Finalized (autonomous run; assumptions W1–W15 are in `BRIEF.md`)
**Version:** v1.1 — the run list tells DCA runs apart; rechecked against the trading service's final contract
**Owner:** James Hsueh
**Stakeholders:** Engineering, QA

---

## 1. Background & Goal (Why & Goal)

- **Problem Statement:** The trading service can replay recurring deposits and weighted portfolios, but the console has nowhere to ask for them and no way to read their reports.
- **Expected Outcome:**
  - A DCA accumulation or portfolio backtest can be set up and submitted from both spot backtest forms.
  - What the service would refuse in these settings is refused before sending, next to the setting concerned.
  - The report shows deposits, purchases, cash-flow-adjusted returns, the first-day DCA comparison, monthly lines, per-symbol results and correlations.
  - A single-position, single-symbol backtest is unchanged.
- **Out of Scope:** selling, rebalancing or withdrawing; contract DCA or portfolios; sweeps, walk-forward validation or validation starts over DCA or portfolios; a portfolio symbol's own curve; charts of monthly returns; saved portfolios; the assistant, trade journals and strategy bots; cash-dividend restoration.

---

## 2. User Personas

- **Primary Role(s):** signed-in quant strategy developer.
- **Usage Context:** sets up a backtest on a desktop, reads the report later on a desktop or an upright phone.

---

## 3. User Stories & Acceptance Criteria

### US-01 — [priority: P0] Set up a DCA accumulation backtest
**As a** quant strategy developer, **I want** to describe my recurring deposits and tranches in the backtest form, **so that** I can replay a Smart DCA.

```gherkin
Scenario: The form opens on single position
  Given I open a spot backtest form
  Then single position is chosen
  And every setting shown before this release is shown
  And no DCA setting is shown

Scenario: DCA accumulation shows its own settings
  When I choose DCA accumulation
  Then deposit amount, deposit interval, tranche size, scale-in and forced purchase days appear
  And they start at 10000, monthly, a fixed 5000, on, and blank
  And the form says deposits land on the first trading day of each period
  And initial capital, position sizing, exit levels, exit cost, validation start and parameter sweep are not shown

Scenario: Hidden settings are kept
  Given initial capital was 50000 when I chose DCA accumulation
  When I return to single position
  Then initial capital still says 50000

Scenario: Hidden settings take no part
  Given a 5% stop-loss and a parameter sweep were filled in on single position
  When I choose DCA accumulation and submit
  Then the backtest is sent without a stop-loss and without a parameter sweep

Scenario: Fill timing starts at next open
  Given I never touched fill timing
  When I choose DCA accumulation
  Then fill timing reads "fill at next open"

Scenario: Fill at close is honoured
  Given DCA accumulation with "fill at close" chosen
  When I submit
  Then the submitted backtest asks to fill at the close

Scenario: Each mode remembers its fill timing
  Given single position has "fill at close"
  When I choose DCA accumulation and return to single position
  Then fill timing reads "fill at close"

Scenario: The rule guide follows the execution mode
  Given DCA accumulation is chosen
  When I open the rule guide
  Then it says a sell signal sells nothing and deposits are not counted as profit

Scenario: Contract forms do not offer it
  When I open a contract backtest form
  Then neither execution mode nor portfolio is offered

Scenario: A valid DCA accumulation is sent
  Given a monthly deposit of 10000, a fixed tranche of 5000 and forced purchase in the last 2 trading days
  When I submit
  Then I see "Submitted, run #N"
  And the run appears at the top of my backtests

Scenario Outline: A mistaken DCA setting is refused on the spot
  Given <setting> is <value>
  When I submit
  Then nothing is sent
  And <setting> says <reason>

  Examples:
    | setting               | value | reason                                   |
    | deposit amount        | 0     | it must be greater than zero             |
    | deposit amount        | blank | it must be greater than zero             |
    | fixed tranche amount  | 0     | it must be greater than zero             |
    | fixed tranche amount  | blank | it must be greater than zero             |
    | forced purchase days  | -1    | it must be a whole number, zero or more  |
    | forced purchase days  | 1.5   | it must be a whole number, zero or more  |

Scenario: Half of the remaining budget needs no amount
  When I choose half of the remaining budget as the tranche size
  Then no tranche amount is asked for
  And the backtest can be submitted

Scenario Outline: No forced purchases
  Given forced purchase days is <value>
  When I submit
  Then the backtest is sent without forced purchases

  Examples:
    | value |
    | blank |
    | 0     |

Scenario: The trading service refuses a DCA setting
  Given the trading service refuses the deposit amount
  When I submit
  Then its sentence appears next to the deposit amount
```

### US-02 — [priority: P2] Set up a portfolio backtest
**As a** quant strategy developer, **I want** to give several symbols their weights in one form, **so that** one run covers them all.

```gherkin
Scenario: A valid portfolio is sent as one run
  Given the symbols 0050, 2330 and 2454 at 50%, 30% and 20%
  When I submit
  Then one run appears in my backtests

Scenario Outline: The weights' tolerance
  Given weights adding up to <sum>
  When I submit
  Then it is <outcome>

  Examples:
    | sum     | outcome                                   |
    | 99.9%   | sent                                      |
    | 100.1%  | sent                                      |
    | 99.89%  | not sent, and it says they add up to 99.89%  |
    | 100.11% | not sent, and it says they add up to 100.11% |

Scenario Outline: A weight that is not positive
  Given 2330 has a weight of <value>
  When I submit
  Then nothing is sent
  And it says the weight of 2330 must be greater than zero

  Examples:
    | value |
    | 0     |
    | blank |

Scenario: No symbols
  Given a portfolio without symbols
  When I submit
  Then nothing is sent
  And it asks for at least one symbol

Scenario: At most ten symbols
  Given 10 symbols are chosen
  Then no further symbol can be added

Scenario: No repeated symbol
  Given 2330 is already chosen
  When I pick 2330 again
  Then it cannot be added

Scenario: One market
  Given 0050 from Taiwan stocks and BTCUSDT from crypto
  When I submit
  Then nothing is sent
  And it says all symbols must be from one market

Scenario: Splitting equally
  Given 3 symbols are chosen
  When I split the weights equally
  Then each weight is 33.33% and the total reads 99.99%
  And the backtest can be submitted

Scenario: Settings a portfolio cannot use
  When I switch to a portfolio on single position
  Then validation start and parameter sweep are not shown
  And initial capital and position sizing are still shown
  And the form says money amounts are for the whole portfolio

Scenario: The trading service refuses the weights
  Given the trading service refuses the weights
  When I submit
  Then its sentence appears next to the weights

Scenario: A refusal about a hidden setting is still seen
  Given a portfolio, and the trading service refuses the trading strategy's signal sources
  When I submit
  Then its sentence appears next to the portfolio's symbols
```

### US-03 — [priority: P0] Read a DCA accumulation report
**As a** quant strategy developer, **I want** the return without my deposits in it and a comparison with first-day DCA, **so that** I know what my timing was worth.

```gherkin
Scenario: Cash-flow performance
  Given 120000 deposited, a final equity of 132000, a time-weighted return of 14.25%, a money-weighted return of 16.8% and a monthly win rate of 75%
  When I open the run
  Then I read 120000.00, 132000.00, +14.25%, +16.80% and 75.0%

Scenario: A money-weighted return that cannot be worked out
  Given the trading service could not work it out
  When I open the run
  Then the money-weighted return reads "cannot be computed"

Scenario: No complete month
  Given the backtest covers no complete month
  When I open the run
  Then the monthly win rate reads "N/A"
  And the monthly table says there is no complete month

Scenario: First-day DCA comparison
  Given a baseline cost of 175.40, a strategy cost of 171.85, a reduction of 2.02% and 14.2 extra shares
  When I open the run
  Then I read 175.4, 171.85, +2.02% and +14.2
  And the cost reduction is in the profit colour

Scenario: A strategy that paid more
  Given a cost reduction of -1.5%
  When I open the run
  Then it reads -1.50% in the loss colour

Scenario: A strategy that never bought
  Given no purchase was made
  When I open the run
  Then the strategy's average cost and the cost reduction read "N/A"
  And the purchase list says nothing was bought

Scenario: Monthly statement
  Given January 2026 with 10000 deposited, 10000 deployed, an average cost of 182.5, a month-end equity of 10420 and a return of 4.2%
  When I open the run
  Then there is a line "2026-01" with 10000.00, 10000.00, 182.5, 10420.00 and +4.20%

Scenario Outline: A purchase says why it was made
  Given a purchase made because of <cause>
  When I open the run
  Then its reason reads "<reason>"

  Examples:
    | cause                          | reason                      |
    | a buy signal                   | buy signal                  |
    | the end of the deposit period  | forced period-end purchase  |

Scenario: Deposits are listed
  Given a deposit of 10000 that left 13000 in cash and a remaining budget of 10000
  When I open the run
  Then its line shows 10000.00, 13000.00 and 10000.00

Scenario: Figures that need a sale are left out
  When I open a DCA accumulation run
  Then initial capital, total return, win rate, trade count, trade statistics and closed trades are not shown
  And the equity curve carries a note that it includes deposits

Scenario Outline: The list tells DCA runs apart
  Given a run of <symbols> in <mode> on daily candles
  When I look at my backtests
  Then it reads "<reading>"

  Examples:
    | symbols    | mode             | reading                                             |
    | 0050       | DCA accumulation | DCA accumulation · 0050 · 1 day                     |
    | 0050, 2330 | DCA accumulation | DCA accumulation · Portfolio · 0050, 2330 · 1 day   |
    | 0050       | single position  | 0050 · 1 day                                        |

Scenario: A run stored before this release in the list
  Given a run whose execution mode the trading service does not say
  When I look at my backtests
  Then it reads like a single-position run
```

### US-04 — [priority: P2] Read a portfolio report
**As a** quant strategy developer, **I want** the combined result, each symbol's part and how they move together, **so that** I can judge the portfolio and its members.

```gherkin
Scenario: A completed portfolio
  Given a completed portfolio of 0050, 2330 and 2454
  When I open the run
  Then I see the combined scorecard with its Sharpe and Calmar ratios, the combined equity curve and the total trade count
  And one line per symbol with its weight, final equity, return, maximum drawdown and number of trades
  And a 3 by 3 correlation matrix labelled with the symbols

Scenario: A correlation that cannot be measured
  Given the correlation of 0050 and 2454 cannot be measured
  When I open the run
  Then that cell shows "—"

Scenario: A portfolio in DCA accumulation
  Given a completed portfolio in DCA accumulation
  When I open the run
  Then the combined part has no first-day DCA comparison
  And each symbol's line shows its own average costs and cost reduction

Scenario Outline: Every line says which symbol it belongs to
  Given a portfolio with <line> of 2330
  When I open the run
  Then that line shows 2330

  Examples:
    | line            |
    | a closed trade  |
    | a purchase      |
    | a deposit       |

Scenario: A portfolio in the list
  Given a portfolio run of 0050, 2330 and 2454
  When I look at my backtests
  Then it reads "Portfolio · 0050, 2330, 2454"

Scenario: A portfolio that failed
  Given 2454 could not be replayed
  When I look at my backtests
  Then the run is failed and its reason names 2454
```

### US-05 — [priority: P0] Existing backtests are unchanged
**As a** current user, **I want** my backtests to look and behave as before, **so that** nothing I rely on breaks.

```gherkin
Scenario: Submitting a single position on one symbol
  Given I touch neither execution mode nor portfolio
  When I submit
  Then exactly the same request is made as before this release

Scenario: Opening a single-position run
  Given a single-position run, new or stored before this release
  When I open it
  Then its report shows the same items as before, with none added or removed
```

---

## 4. Business Flow & Logic

- **Flow:** choose execution mode → choose one symbol or a portfolio → fill in → checked on the spot → sent → one run in the list → open the report.
- **Core Business Rules:**
  - Execution mode and portfolio are independent choices; all four combinations are allowed.
  - Validation start, parameter sweep and walk-forward validation need single position **and** one symbol.
  - A hidden setting is never sent and never blocks sending; its value is kept.
  - Weights: each greater than zero, total 100% ± 0.1 percentage points, both ends included.
  - Every figure is reported by the trading service; the page only formats it.
  - Formats: money two decimals; prices, average costs and shares up to eight without trailing zeros; returns signed with two decimals; monthly win rate one decimal; correlations two decimals.
- **Edge Cases:**
  - Trading service unreachable, too many active runs, time allowance spent, cancelled: as every other backtest.
  - Switching mode or portfolio while a run is being sent does not change what was sent.
  - The symbol list cannot be loaded: the existing notice is shown.
  - A portfolio of one symbol reads like that single symbol in the list; its report still shows the portfolio parts.
  - A month without purchases, and every month of a portfolio, has no average cost: it reads "N/A".

---

## 5. UI/UX Design & Interaction

- **Prototype Link:** none; existing form and report components are followed.
- **Form:** execution mode is the first setting. The portfolio switch sits where the symbol is chosen. DCA settings take the place of initial capital and position sizing.
- **Report order:** cash-flow performance → scorecard → equity curve → monthly statement → symbol results → correlation matrix → purchases and deposits, or closed trades. Parts that do not apply are absent.
- **Phone:** wide tables scroll inside themselves; the page does not scroll sideways at 390 wide.
- **Loading / failed:** the existing run dialog states.

---

## 6. Non-Functional Requirements

- **Performance:** long purchase and deposit lists are shown in batches, as closed trades are.
- **Accuracy:** money, prices, shares and weights use exact decimals.
- **Security:** unchanged.
- **Display language:** all new wording in Traditional Chinese and English.
- **Analytics / Tracking:** N/A.

---

## 7. Dependencies & Risks

- **External Dependencies:** the trading service's release of the same feature must be deployed first. US-01 and US-03 need its accumulation part; US-02 and US-04 need its portfolio part.
- **Known Risks:** the service's refusals are written in Traditional Chinese only, as today.

---

## 8. Appendix

- `BRIEF.md` (examples and assumptions)
- The trading service's brief, PRD and design of the same name
