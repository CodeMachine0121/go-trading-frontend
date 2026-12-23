# Test Plan — Smart DCA & Portfolio Backtest (Web)

**Mode:** code-first

Expected outcomes are pinned from PRD.md Sections 3 and 4 and from the trading service's contract (ARCH.md §5) before any implementation. Where the PRD leaves a value open, the value pinned here decides (autonomous run, no confirmation round):

- Nullable figures read "不適用" / "N/A"; a money-weighted return that cannot be worked out reads "無法計算" / "cannot be computed"; a correlation that cannot be measured reads "—".
- Extra shares are signed ("+14.2") and written like a price. A figure of exactly zero has no sign and no colour.
- An equal split is `100 ÷ n` rounded to two decimals: 3 → 33.33, 7 → 14.29.

| ID | Story | Case | Expected outcome | Status |
| :--- | :--- | :--- | :--- | :--- |
| C1 | US-03 | 120000 deposited, final equity 132000, twr 0.1425, xirr 0.168, monthly win rate 0.75 | 120000.00, 132000.00, +14.25%, +16.80%, 75.0% | Done |
| C2 | US-03 | xirr is null | "cannot be computed" | Done |
| C3 | US-03 | No complete month | Monthly win rate "N/A"; the monthly table says there is no complete month | Done |
| C4 | US-03 | Baseline 175.40, strategy 171.85, reduction 0.0202, 14.2 extra shares | 175.4, 171.85, +2.02% in the profit colour, +14.2 | Done |
| C5 | US-03 | Cost reduction -0.015 | -1.50% in the loss colour | Done |
| C6 | US-03 | No purchase | Strategy cost and cost reduction "N/A"; the purchase list says nothing was bought | Done |
| C7 | US-03 | January 2026: 10000, 10000, 182.5, 10420, 0.042 | Line "2026-01": 10000.00, 10000.00, 182.5, 10420.00, +4.20% | Done |
| C8 | US-03 | A month without purchases | Average cost "N/A" | Done |
| C9 | US-03 | Reasons `signal`, `forceDeployAtPeriodEnd`, an unknown one | "buy signal", "forced period-end purchase", the unknown word as it came | Done |
| C10 | US-03 | Deposit 10000, cash 13000, remaining 10000 | 10000.00, 13000.00, 10000.00 on its line | Done |
| C11 | US-03 | Opening a DCA run | No initial capital, total return, win rate, trade count, trade statistics or closed trades; the curve says it includes deposits; the opened count is called purchases | Done |
| C12 | §4 | More than 200 purchases or deposits | 200 at a time, with a count and a button; a new report starts from the first batch | Done |
| C13 | US-05 | A single-position run, new or stored | No DCA or portfolio block; same items as before | Done |
| C14 | US-01 | A spot form opens | Single position chosen; every earlier setting shown; no DCA setting | Pending |
| C15 | US-01 | DCA accumulation chosen | Its settings appear at 10000, monthly, fixed 5000, on, blank; the deposit-day sentence is shown; capital, sizing, exit levels, exit cost, validation start and sweep are gone | Pending |
| C16 | US-01 | Capital 50000, to DCA and back | Still 50000 | Pending |
| C17 | US-01 | Stop-loss 5% and a sweep filled in, then DCA and submit | Sent without either, even if the hidden values are invalid | Pending |
| C18 | US-01 | Fill timing | Starts at next open in DCA; `close` is sent explicitly; each mode remembers its own | Pending |
| C19 | US-01 | Rule guide in DCA | A sell signal sells nothing; deposits are not counted as profit | Pending |
| C20 | US-01 | Contract form | Neither execution mode nor portfolio | Pending |
| C21 | US-01 | Monthly 10000, tranche 5000, last 2 days, submit | Body of ARCH §5.1 on both endpoints, day count as a number; "submitted" and the run in the list | Pending |
| C22 | US-01 | Deposit 0 / blank / unreadable; tranche 0 / blank; forced days -1 / 1.5 / unreadable | Nothing sent; the field says "greater than zero" / "a whole number, zero or more" | Pending |
| C23 | US-01 | Half of the remaining budget | No amount asked; sent without `value` | Pending |
| C24 | US-01 | Forced days blank or 0 | Sent as the number 0 | Pending |
| C25 | US-01 | The service refuses a DCA field | Its sentence next to the matching setting (ARCH §5.3) | Pending |
| C26 | US-03 | List: DCA one symbol; DCA portfolio; single; no mode said | "DCA accumulation · 0050 · 1 day"; "DCA accumulation · Portfolio · 0050, 2330 · 1 day"; "0050 · 1 day"; same as single | Pending |
| C27 | US-04 | Portfolio 0050, 2330, 2454 | Combined scorecard and curve, total trade count; one line per symbol with weight, final equity, return, drawdown, trades; 3×3 matrix labelled on both edges | Pending |
| C28 | US-04 | Correlation null | "—" | Pending |
| C29 | US-04 | Portfolio in DCA | No combined comparison; each line has its own costs and reduction | Pending |
| C30 | US-04 | Closed trade, purchase, deposit of 2330 | Each line shows 2330 | Pending |
| C31 | US-04 | Portfolio run; failed portfolio run | "Portfolio · 0050, 2330, 2454"; the reason names 2454 | Pending |
| C32 | US-02 | 50/30/20 of three symbols | One request; no `symbol`; weights "0.5", "0.3", "0.2" | Pending |
| C33 | US-02 | Totals 99.9, 100.1, 99.89, 100.11 | Sent, sent, refused naming 99.89%, refused naming 100.11% | Pending |
| C34 | US-02 | 2330 at 0, blank, negative | Refused: the weight of 2330 must be greater than zero | Pending |
| C35 | US-02 | No symbols; eleven symbols; a repeated symbol | Refused next to the symbols | Pending |
| C36 | US-02 | Ten chosen; 2330 chosen and picked again | Cannot be added | Pending |
| C37 | US-02 | 0050 (Taiwan) with BTCUSDT (crypto); a market not known | Refused: one market; an unknown market is left to the service | Pending |
| C38 | US-02 | Equal split of 1–10 symbols | Each `100 ÷ n` to two decimals, always within tolerance; three read 33.33 and 99.99% | Pending |
| C39 | US-02 | Portfolio on single position | No validation start or sweep; capital and sizing stay; a note says amounts are for the whole portfolio | Pending |
| C40 | US-02 | The service refuses weights, symbols, signal sources | Next to the weights; next to the symbols; next to the symbols | Pending |
| C41 | US-05 | Neither mode nor portfolio touched | The request body is unchanged, with no new key | Pending |
