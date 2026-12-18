# Test Plan — 參數掃描（網頁）

**Mode:** code-first

Expected outcomes are pinned from PRD.md Section 3 (Gherkin) and Sections 4/5/6 before any implementation.
Where the PRD leaves a concrete value open, the pinned value is the one written here, decided before BUILD.

| ID | Story | Case | Expected outcome | Status |
|----|-------|------|------------------|--------|
| C1 | US-01 | Two axes: 均線週期 range 10..30 step 10, then 止損距離 list `1, 2` | cell count = 6; sweep block shows「共 6 格」; submit button reads「送出參數掃描」 | done |
| C2 | US-01 | No axes, submit | button reads today's text「執行回測」; the proxy body has **no** `parameterSweep` key (identical to today's body) | done |
| C3 | US-01 | Two axes filled, submit | proxy body carries `parameterSweep: {axes:[{field:'strategyScriptParameter', strategyScriptParameterName:'均線週期', from:'10', to:'30', step:'10'}, {field:'stopLossPercentage', values:['1','2']}]}` (no signalSourceLabel for a strategy script) | done |
| C4 | US-01 | Submitted sweep run is inserted in the run list | the run row's description reads「參數掃描 · 均線週期 × 止損距離 · 6 格」 (followed by the symbol and interval) | done |
| C5 | US-01 | An axis with from 30, to 10, submit | proxy not called; that axis shows「起點不能大於終點」 | done |
| C6 | US-01 | An axis with step 0, submit | proxy not called; that axis shows「間距要大於零」 | done |
| C7 | US-01 | Both axes 止損距離, submit | proxy not called; second axis shows「兩軸不能是同一個參數」 | done |
| C8 | US-01 | Trading service refuses with 400 `parameter sweep invalid: 一次參數掃描最多 100 格，這次是 110 格` | the existing request-rejected alert shows text containing「一次參數掃描最多 100 格，這次是 110 格」 | done |
| C9 | US-01 | Two axes present | 「加一軸」 is disabled; with one axis it is enabled | done |
| C10 | US-01 | Spot strategy script field options | exactly 止損距離, 止盈距離, 進場成本率, 出場成本率, then each declared parameter; no 槓桿倍數, no 滑點 | done |
| C11 | US-01 | Contract strategy script field options | spot options plus 槓桿倍數 and 滑點 | done |
| C12 | US-01 | Trading strategy, signal source「趨勢」declares「均線週期」 | an option labelled「趨勢 · 均線週期」; when swept the wire axis carries `signalSourceLabel:'趨勢'` | done |
| C13 | US-01 | 止損距離 chosen as an axis | the stop-loss input is disabled and shows「由參數掃描決定」; the take-profit input is not | done |
| C14 | US-01 (§4) | List axis with no value | not submitted;「至少要有一個值」 | done |
| C15 | US-01 (§4) | List axis `1, 1.0` | not submitted;「列出的值不能重複」 (decimal equality) | done |
| C16 | US-01 (§4) | Range 0.1..0.3 step 0.1 | 3 values (decimal-exact, not 2 as binary float would give) | done |
| C17 | US-01 (§4) | Range 10..25 step 10 | 2 values (10, 20); an end not on the grid is not added | done |
| C18 | US-01 (§4) | Non-numeric from / list value | not submitted;「請填數字」 | done |
| C19 | US-01 | Cell count while an axis is incomplete or invalid | no count shown (null) | done |
| C20 | US-02 | Succeeded 6-cell sweep in the run list (totals null) | description「參數掃描 · 均線週期 × 止損距離 · 6 格 · BTCUSDT · 一小時」 (the suffix is the existing interval label); outcome null (no 報酬率 / 最大回撤 / 筆數) | done |
| C21 | US-02 | Same in English | description starts「Parameter sweep · 均線週期 × Stop-loss distance · 6 cells」 | done |
| C22 | US-02 | Run wire with `parameterSweep` / without the key (single replay, omitted) | entity carries axes (field, parameter name, signal source label, values) and cellCount / null | done |
| C23 | US-03 | Open 均線週期 10/20/30 × 止損距離 1/2 | 3 rows × 2 columns; row labels 10,20,30 (axis 均線週期), column labels 1,2 (axis 止損距離); default metric totalReturnRate; totalReturnRate 0.1234 shows「+12.34%」 | done |
| C24 | US-03 | Switch metric to maximumDrawdown | every cell shows its drawdown (0.05 →「5.00%」); intensity re-derived from drawdowns (min → 0, max → 1) | done |
| C25 | US-03 | Only leverage 2,3,5,10 swept | one row of 4 cells; column labels 2,3,5,10; no row axis | done |
| C26 | US-03 | Sweep with a validation start | segment options inSample, validation; default inSample; switching shows the validation summaries | done |
| C27 | US-03 | No validation start | single segment `whole` reading `summary`; no segment menu | done |
| C28 | US-03 | 均線週期 20 row failed | those cells show「失敗」 with the failure reason as hover title; intensity null; other cells' intensity from their own min/max only | done |
| C29 | US-03 | Summary has an untranslated new metric `sharpeRatio` | metric menu has an entry showing `sharpeRatio`; a translated one (totalReturnRate) shows「總報酬率」 | done |
| C30 | US-03 | Every cell's totalReturnRate equal | every intensity 0 (lightest), no NaN, renders without error | done |
| C31 | US-03 | Any completed sweep | heatmap has no「最佳」 text and no highlighted / circled cell | done |
| C32 | US-03 (§5) | Non-scalar summary field (`maintenanceMarginBasis` object) | not offered as a metric | done |
| C33 | US-03 (§5) | Formatting | decimal-string money `10219.2847` →「10219.28」; integer 12 →「12」; non-integer plain number 1.456 →「1.46」; winRate 0.5 →「50.0%」; null →「—」 with intensity null | done |
| C34 | US-03 | Run detail whose `result` has `axes` + `cells` | parsed as a sweep matrix (no single scorecard); the dialog draws the heatmap instead of the scorecard | done |
| C35 | US-03 | Run detail of a single replay | unchanged: scorecard, no heatmap | done |
| C36 | US-03 (§5) | Every cell failed | still one heatmap (no metric) whose cells show「失敗」 with their reasons | done |

## Verification record

- Coverage (v8, scoped to added/changed lines of `app/` excluding pages and locales): statements 317/317, branches 205/205.
- Falsification: 50 hand-applied mutants over domain, proxy, wire and components, each run against its spec — 50 killed.
  One first-draft mutant on the scalar filter was mis-written (equivalent); re-run as "objects pass the filter" and killed.
- Dead code removed during the gate: four unreachable fallbacks in the components and a redundant
  "skip failed cells" filter in the matrix domain (failed cells have no summary, so no magnitude).
