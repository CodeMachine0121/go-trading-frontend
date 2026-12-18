# Test Plan — 滾動驗證（網頁）

**Mode:** code-first

Expected outcomes are pinned from PRD.md Section 3 (Gherkin), Sections 4/5/6, ARCH.md and the trading service's
wire contract before any implementation. Where the PRD leaves a concrete value open, the pinned value is the one
written here, decided before BUILD (autonomous run — no user confirmation round):

- Window count follows the trading service: whole UTC days, both ends included (`periodDays = lastDay − firstDay + 1`,
  a future end counts as now); `windowCount = periodDays < tuning + validation ? 0 : ⌊(periodDays − tuning − validation) ÷ validation⌋ + 1`.
- Ratios are shown the way the parameter sweep's heatmap already shows them: returns signed with two decimals
  (`0.045` → `+4.50%`, `-0.05` → `-5.00%`), drawdown two decimals (`2.00%`), win rate one decimal (`50.0%`).
  Walk-forward efficiency is a plain ratio with two decimals (`0.5` → `0.50`). A missing number is `—`.
- A window's tuning and validation periods (UTC dates) stay visible on every row — they identify the window;
  "其他欄位 —" covers the result columns (chosen values, selection figure, return, drawdown, win rate, positions opened).

Jev oracle check (11 scenario rows): C2, C5, C31 `ok`. Sent to review: C8 (matches 0.84), C29 (matches 0.80),
C33 (matches 0.69), C27 (matches 0.61), C22 (matches 0.52) — all *matches*, flagged only for the pinned number
formats above (`0.50`, `+4.50%`, `-5.00%`), which are kept as decided. C9, C20, C21 were called *invented* because
they add specifics the Gherkin leaves as placeholders: C9's sentence adds「，這次是 25 個」after「最多 24 個窗格」
(the test asserts the PRD phrase is contained), C20's `#88` is the test fixture's run id for「#N」, and C21's sentence
is the trading service's real refusal wording for the PRD's paraphrase. Rows kept; none weakened.

| ID | Story | Case | Expected outcome | Status |
|----|-------|------|------------------|--------|
| C1 | US-01 | Sweep with one axis; walk-forward switch off | the walk-forward switch is shown; tuning days / validation days / selection metric fields are not; the validation start field is shown | done |
| C2 | US-01 | Turn the walk-forward switch on | tuning days, validation days and selection metric fields appear; selection metric defaults to `totalReturnRate` (總報酬率); the validation start field is gone; the submit button reads「送出滾動驗證」 | done |
| C3 | US-01 | No sweep axis | the walk-forward switch is not shown | done |
| C4 | US-01 | Walk-forward on, then the last sweep axis removed | walk-forward turns off (adding an axis again shows the switch off) and the request carries no walk-forward | done |
| C5 | US-01 | Period 2025-01-01T00:00Z .. 2025-12-31T23:59Z, sweep 4 cells, tuning 180, validation 30 | hint「6 個窗格、試算 24 次」(English「6 windows, 24 trials」); submit enabled | done |
| C6 | US-01 | Same period, tuning 180, validation 30 (domain) | `windowCount() = 6`, `trialCount() = 24` (4 cells), `blockingReason() = null` | done |
| C7 | US-01 | Period of exactly 210 UTC days, 180/30 | `windowCount() = 1` | done |
| C8 | US-01 | Period of 200 UTC days, 180/30 | `windowCount() = 0`, `blockingReason() = 'noWindow'`; form shows「這段期間放不下任何一個窗格」 and the submit button is disabled | done |
| C9 | US-01 | Period of 930 UTC days, 180/30 (25 windows) | `windowCount() = 25`, `blockingReason() = 'tooManyWindows'`; form shows text containing「最多 24 個窗格」 and the submit button is disabled | done |
| C10 | US-01 (§4) | Period of 900 UTC days, 180/30 (24 windows) | `windowCount() = 24`, `blockingReason() = null` (24 is allowed) | done |
| C11 | US-01 (§4) | Period end in the future (now = 2025-07-29T12:00Z, end = 2026-01-01), start 2025-01-01, 180/30 | the end counts as now: period 210 days → `windowCount() = 1` | done |
| C12 | US-01 (§4) | Start 2025-01-01T23:30Z, end 2025-07-29T00:10Z (times inside the day do not matter) | 210 UTC days → `windowCount() = 1` | done |
| C13 | US-01 (§4) | Tuning days blank / `0` / `1.5` / `abc`, submit | not submitted; the walk-forward block shows「調參段天數要是正整數」; no window hint | done |
| C14 | US-01 (§4) | Validation days blank / `0` / `-3`, submit | not submitted; the walk-forward block shows「驗證段天數要是正整數」 | done |
| C15 | US-01 (§4) | Sweep cell count unknown (an axis half filled), lengths valid | the window count part is shown without a trial count:「6 個窗格」; blocking still evaluated | done |
| C16 | US-01 | Legal walk-forward, submit (spot script) | proxy body carries `walkForwardValidation: {tuningStretchDays: 180, validationStretchDays: 30, selectionMetric: 'totalReturnRate'}` (numbers), carries `parameterSweep`, carries **no** `validationStartTime` even when the hidden validation start had a value | done |
| C17 | US-01 | Same for contract script, spot trading strategy, contract trading strategy | each body carries the same `walkForwardValidation` object and no `validationStartTime` | done |
| C18 | US-01 | Walk-forward off (or no sweep), submit | body has **no** `walkForwardValidation` key (identical to today's body) | done |
| C19 | US-01 | Selection metric 最大回撤 chosen | body `selectionMetric: 'maximumDrawdown'` | done |
| C20 | US-01 | Legal form, submit; service returns run #88 that is a walk-forward run with 6 windows | the submitted alert reads「已送出，輪次 #88。…」; the run list's first row description starts「滾動驗證 · 6 個窗格」 | done |
| C21 | US-01 | Trading service refuses with 400 `walk-forward validation invalid: 試算最多 100 次（窗格數 × 每次掃描的格數），這次是 125 次（5 個窗格 × 25 格）` | the existing request-rejected alert shows text containing「試算最多 100 次（窗格數 × 每次掃描的格數），這次是 125 次（5 個窗格 × 25 格）」; it is not attached to a field | done |
| C22 | US-02 | Run list: succeeded walk-forward run, 6 windows, efficiency 0.5 (also carries `parameterSweep`) | description「滾動驗證 · 6 個窗格 · BTCUSDT · …」 (not「參數掃描 …」); outcome「滾動驗證效率 0.50」 (English「Walk-forward efficiency 0.50」) | done |
| C23 | US-02 | Run list: succeeded walk-forward run with efficiency null | outcome「滾動驗證效率 無法計算」 | done |
| C24 | US-02 | Run list: queued walk-forward run | description starts「滾動驗證 · 6 個窗格」; outcome null | done |
| C25 | US-02 | Run list wire without a `walkForwardValidation` key (any other run) | the run is read as not walk-forward (same as null) | done |
| C26 | US-02 | Detail wire whose `result` has a `windows` array (and `axes`) | parsed as a walk-forward result (not as a sweep matrix, not as a summary): 6 windows, dates parsed, chosen values kept, efficiency / combined kept | done |
| C27 | US-02 | Finished walk-forward detail, efficiency 0.5, combined 0.045 | efficiency card text `0.50`, no note; combined card text `+4.50%`, not loss | done |
| C28 | US-02 | Six windows | six rows; row 1: tuning period `2025-01-01 – 2025-06-29`, validation period `2025-06-30 – 2025-07-29`, chosen values「均線週期 20」, selection figure `+18.00%` (metric totalReturnRate, figure 0.18), validation return `+4.00%`, drawdown `2.00%`, win rate `50.0%`, positions opened `2` | done |
| C29 | US-02 | Efficiency null, at least one window counted (has chosen values and a validation summary) | efficiency card「無法計算」, note「調參段平均沒賺」 | done |
| C30 | US-02 (ARCH §3) | Efficiency null, no window counted | efficiency card「無法計算」, note「沒有可計入的窗格」 | done |
| C31 | US-02 | Window 3 `noSelectableValues: true` | row 3 chosen-values cell reads「沒有可選的旋鈕值」; selection figure, return, drawdown, win rate, positions opened all `—`; periods still shown | done |
| C32 | US-02 (ARCH §3) | Window with `failureReason: '資料不足'` | that row reads「資料不足」 in the chosen-values cell; result columns `—` | done |
| C33 | US-02 | Window 2 validation return −0.05 | its return text `-5.00%` and it is marked loss (`validationReturnIsLoss = true`); a positive row is not | done |
| C34 | US-02 | Combined validation return −0.03 | combined card `-3.00%`, marked loss | done |
| C35 | US-02 | Combined null | combined card `—`, not loss | done |
| C36 | US-02 | Selection metric maximumDrawdown, figure 0.12 | selection figure `12.00%`; column header names 最大回撤 | done |
| C37 | US-02 | Detail dialog of a finished walk-forward run | the walk-forward result (two summary cards + table) is drawn; no heatmap, no summary card | done |
| C38 | US-02 | Two axes chosen values `["20","1"]` on axes 均線週期, 止損距離 | chosen values「均線週期 20、止損距離 1」 (English「均線週期 20, Stop-loss distance 1」) | done |
| C39 | US-01 (§4, derived in GATE) | Start or end input not yet a valid time | `windowCount() = null`; no hint; submit not blocked by walk-forward (the time-range rule speaks instead) | done |
| C40 | US-02 (derived in BUILD) | Selection metric the screen does not know (`sharpeRatio`, figure 1.5) | column header names it by its raw name `sharpeRatio`; figure written as a plain number `1.50` | done |
| C41 | US-02 (derived in BUILD) | Window has chosen values, no failure, but no validation summary | return, drawdown, win rate, positions opened all `—`; not marked loss | done |
