# Contract Traceability Matrix — backtest-parameter-sweep（網頁）

Contract: PRD.md
Design map: ARCH.md
Glossary: .sdd/UL-MAP.md（參數掃描、掃描軸、熱度圖）
Implementation: `go-trading-frontend`, branch `feat/backtest-parameter-sweep`, `git diff main...HEAD` (6 implementation commits + 1 docs commit)
Oracle: Acceptance Criteria (25 clauses: 20 AC, 3 BR, 2 NFR)

Ceiling: this is a static conformance audit. Each oracle was written from PRD.md before any code or test was opened. The test and the code were then each judged against that oracle. No new scenario was invented or executed. As corroboration only, the three mapped spec files were run (`StrategyScriptBacktestPaneParameterSweep.spec.ts`, `ParameterSweepHeatmap.spec.ts`, `parameter-sweep-matrix-domain.spec.ts`): 50/50 passed. No verdict rests on that result.

## Clauses

The `Spec-expected` column holds the business-observable oracle from Phase 2. The audit columns check the concrete artifact that the oracle maps to through UL-MAP and ARCH.

`Test audit` / `Code audit` are Claude's shadow verdict, recorded before Jev ran. `Jev test` / `Jev code` are Jev's pick with its confidence. `Status` and `Route` are copied from `jev_audit.py` as returned.

Path abbreviations: `F` = `app/components/molecules/ParameterSweepFields.vue`, `CF` = `app/components/molecules/BacktestConditionFields.vue`, `SP` = `app/components/organisms/StrategyScriptBacktestPane.vue`, `H` = `app/components/organisms/ParameterSweepHeatmap.vue`, `AX` = `app/domain/models/domains/parameter-sweep-axis-domain.ts`, `D` = `app/domain/models/domains/parameter-sweep-domain.ts`, `MD` = `app/domain/models/domains/parameter-sweep-matrix-domain.ts`, `OD` = `app/domain/models/domains/parameter-sweep-field-options-domain.ts`, `RD` = `app/domain/models/domains/backtest-run-domain.ts`, `PX` = `app/infrastructure/proxy/backtest-proxy.ts`; tests: `SPT` = `tests/components/organisms/StrategyScriptBacktestPaneParameterSweep.spec.ts`, `TST` = `tests/components/organisms/TradingStrategyBacktestPaneParameterSweep.spec.ts`, `HT` = `tests/components/organisms/ParameterSweepHeatmap.spec.ts`, `MT` = `tests/domain/models/domains/parameter-sweep-matrix-domain.spec.ts`, `DT` = `tests/domain/models/domains/parameter-sweep-domain.spec.ts`, `OT` = `tests/domain/models/domains/parameter-sweep-field-options-domain.spec.ts`, `RT` = `tests/domain/models/domains/backtest-run-domain.spec.ts`, `PT` = `tests/infrastructure/proxy/backtest-proxy-parameter-sweep.spec.ts`.

| ID | Clause | Spec-expected (oracle) | Impl | Test | Test audit | Code audit | Jev test | Jev code | Status | Route |
|----|--------|------------------------|------|------|------------|------------|----------|----------|--------|-------|
| AC-1 | 填好兩軸顯示格數 — Given 我在策略腳本回測區塊展開參數掃描 When 我加「均線週期」起點 10、終點 30、間距 10，再加止損距離列出 1、2 Then 畫面顯示「共 6 格」 And 送出按鈕寫「送出參數掃描」 | 「共 6 格」 shown; submit button reads 「送出參數掃描」 | D:24-32, AX:60-72, F:236-242, CF:482-484 | SPT:94-101 | asserts-oracle | produces-oracle | asserts-oracle 1.00 | produces-oracle 0.71 | ✅ conforms | recheck |
| AC-2 | 沒有軸時與今天相同 — Given 參數掃描沒有任何軸 When 我送出回測 Then 按鈕寫「送出回測」，送出的內容與今天相同 | No axis: button reads 「送出回測」; submission identical to today (no sweep content) | CF:479-494 (falls to `conditionFields.run` = 「執行回測」), PX:117-136 (no key) | SPT:103-111 (asserts 「執行回測」), PT:64-75 | mis-asserted | diverges | mis-asserted 0.79 | diverges 0.64 | 🔴 violation | escalate (violation) |
| AC-3 | 送出後插進回測紀錄 — Given 兩軸已填好 When 我按「送出參數掃描」 Then 回測紀錄最上面多一筆「參數掃描 · 均線週期 × 止損距離 · 6 格」 | Top of run list gains entry 「參數掃描 · 均線週期 × 止損距離 · 6 格」 | RD:64-81, `app/composables/use-backtest-runs.ts:96-103` | SPT:113-128 (+ existing `tests/composables/use-backtest-runs.spec.ts:119` for top position) | asserts-oracle | produces-oracle | asserts-oracle 0.85 | produces-oracle 0.41 | ✅ conforms | escalate (low confidence) |
| AC-4 | 起點大於終點不送出 — When 我把某一軸填成起點 30、終點 10 並按送出 Then 沒有送出，那一軸標示「起點不能大於終點」 | Not submitted; that axis marked 「起點不能大於終點」 | AX:108-110, F:216-222 | SPT:130-143, DT:49 | asserts-oracle | produces-oracle | asserts-oracle 1.00 | produces-oracle 0.67 | ✅ conforms | recheck |
| AC-5 | 間距不是正數不送出 — When 我把某一軸間距填 0 並按送出 Then 沒有送出，那一軸標示「間距要大於零」 | Not submitted; that axis marked 「間距要大於零」 | AX:111-113, F:216-222 | SPT:130-143, DT:50-51 | asserts-oracle | produces-oracle | asserts-oracle 1.00 | produces-oracle 0.60 | ✅ conforms | recheck |
| AC-6 | 兩軸同一個參數不送出 — When 我兩軸都選止損距離並按送出 Then 沒有送出，標示「兩軸不能是同一個參數」 | Not submitted; 「兩軸不能是同一個參數」 shown | D:42-46, AX:83-87, F:216-222 | SPT:145-157, DT:59 | asserts-oracle | produces-oracle | asserts-oracle 0.99 | not-implemented 0.08 | ❌ gap | escalate (disagree) |
| AC-7 | 交易服務的拒絕原話顯示 — Given 交易服務以「上限 100 格、這次 110 格」拒絕 When 我送出參數掃描 Then 畫面顯示「上限 100 格、這次 110 格」 | The trading service's own refusal words are shown on screen | SP:342-348 (existing rejected alert), PX `backtestFailureOf` | SPT:159-169, PT:102-113 | asserts-oracle | produces-oracle | asserts-oracle 0.88 | produces-oracle 0.32 | ✅ conforms | escalate (low confidence) |
| AC-8 | 最多兩軸 — Given 我已加兩軸 Then 「加一軸」不能按 | With two axes, 「加一軸」 cannot be pressed | F:226-235, D:52 | SPT:171-179 | asserts-oracle | produces-oracle | asserts-oracle 0.97 | produces-oracle 0.40 | ✅ conforms | escalate (low confidence) |
| AC-9 | 現貨沒有槓桿與滑價可選 — Given 我在現貨策略腳本回測 When 我打開掃描軸的參數選單 Then 選單裡沒有槓桿與滑價 | Spot menu has no leverage and no slippage | OD:7-12, OD:25-28 | SPT:181-188, OT:8-13 | asserts-oracle | produces-oracle | asserts-oracle 0.96 | produces-oracle 0.95 | ✅ conforms | accept |
| AC-10 | 交易策略的腳本參數寫明信號來源 — Given 交易策略有信號來源「趨勢」宣告了「均線週期」 When 我打開掃描軸的參數選單 Then 有一項「趨勢 · 均線週期」 | Menu has item 「趨勢 · 均線週期」 | OD:33-39, `app/domain/models/domains/parameter-sweep-field-domain.ts:43-45`, `app/pages/trading-strategies/[id].vue:116-118` | TST:70-78, OT:20-25 | asserts-oracle | produces-oracle | asserts-oracle 1.00 | produces-oracle 0.85 | ✅ conforms | accept |
| AC-11 | 被掃的欄位標示由掃描決定 — Given 我選了止損距離當掃描軸 Then 原本的止損距離那一格標示「由參數掃描決定」 | Stop-loss field marked 「由參數掃描決定」 | CF:383-394, D:53 | SPT:190-199, SPT:203-217 | asserts-oracle | produces-oracle | asserts-oracle 1.00 | produces-oracle 0.27 | ✅ conforms | escalate (low confidence) |
| AC-12 | 列表的參數掃描 — Given 一筆完成的 6 格參數掃描 When 我看回測紀錄 Then 那一筆寫「參數掃描 · 均線週期 × 止損距離 · 6 格」 And 沒有報酬率、最大回撤、交易筆數 | Row reads 「參數掃描 · 均線週期 × 止損距離 · 6 格」; no return / drawdown / trade count | RD:64-81, RD:95-100 | RT:108-118 | asserts-oracle | produces-oracle | asserts-oracle 0.88 | produces-oracle 0.83 | ✅ conforms | recheck |
| AC-13 | 點開完成的掃描 — Given 一筆「均線週期」10、20、30 × 止損距離 1、2 的參數掃描已完成 When 我點開它 Then 看到 3 列 2 欄的熱度圖，列是均線週期、欄是止損距離 And 預設顯示總報酬率，每格寫出數字 | 3x2 heatmap, rows = 均線週期, columns = 止損距離; total return by default; a number in every cell | MD:65-114, H:17-25, H:79-145 | MT:31-48, HT:25-34 | asserts-oracle | produces-oracle | asserts-oracle 0.84 | produces-oracle 0.73 | ✅ conforms | recheck |
| AC-14 | 換數字 — Given 熱度圖顯示總報酬率 When 我選最大回撤 Then 每格換成最大回撤的數字，底色依最大回撤重新深淺 | Each cell shows max drawdown; shading recomputed from max drawdown | MD:65-101, H:24-25, H:42-46 | MT:50-57, HT:43-49 | asserts-oracle | produces-oracle | asserts-oracle 0.92 | unclear 0.27 | ❔ unclear | escalate (disagree) |
| AC-15 | 一軸一列 — Given 一筆只掃槓桿 2、3、5、10 的參數掃描已完成 When 我點開它 Then 熱度圖只有一列 4 格 | One row of 4 cells | MD:66-68, MD:91-99 | MT:68-80, HT:67-76 | asserts-oracle | produces-oracle | asserts-oracle 0.89 | produces-oracle 0.83 | ✅ conforms | recheck |
| AC-16 | 調參段與驗證段 — Given 掃描有驗證起點 When 我點開它 Then 可以切換調參段與驗證段，預設調參段 | Can switch 調參段 / 驗證段; default 調參段 | MD:53-57, H:17, H:57-75 | MT:89-100, HT:85-96 | asserts-oracle | produces-oracle | asserts-oracle 0.91 | produces-oracle 0.71 | ✅ conforms | recheck |
| AC-17 | 失敗的格子 — Given 「均線週期」20 那兩格失敗 When 我點開它 Then 那兩格顯示「失敗」，滑過去看得到原因 And 底色深淺只依其他格計算 | Failed cells show 「失敗」 with the reason on hover; shading from the other cells only | MD:79-90, H:127-140 | MT:117-129, HT:115-129 | asserts-oracle | produces-oracle | asserts-oracle 0.97 | produces-oracle 0.84 | ✅ conforms | recheck |
| AC-18 | 新的數字自動可選 — Given 成績單多了一個新數字且沒有翻譯 When 我打開數字選單 Then 多一項，顯示那個數字原本的名字 | One more menu item, labelled by its raw name | MD:59-63 | MT:143-154, HT:51-59 | asserts-oracle | produces-oracle | asserts-oracle 0.97 | produces-oracle 0.89 | ✅ conforms | accept |
| AC-19 | 數字全部相同 — Given 每一格的總報酬率都一樣 When 我點開它 Then 每格同一個淺色，畫面沒有錯誤 | Every cell the same light colour; no error | MD:88-89, H:203-205 | MT:173-177 | asserts-oracle | produces-oracle | asserts-oracle 0.83 | produces-oracle 0.72 | ✅ conforms | recheck |
| AC-20 | 不標最佳 — When 我點開任何完成的參數掃描 Then 熱度圖沒有「最佳」標記也沒有圈出任何區域 | No "best" mark and no circled region | MD:42-101, H:79-145 | HT:61-63 | shallow | produces-oracle | shallow 0.83 | produces-oracle 0.99 | 🟠 mis-asserted | recheck |
| BR-1 | 掃描軸的輸入規則只檢查明顯填錯（起點 ≤ 終點、間距 > 0、至少一個值、列出值不重複、兩軸不同參數）；其餘以交易服務為準。 | Only these five obvious mistakes are rejected up front; everything else is left to the trading service | AX:89-116, D:34-47 | DT:47-78 | asserts-oracle | produces-oracle | asserts-oracle 0.49 | produces-oracle 0.65 | ✅ conforms | escalate (low confidence) |
| BR-2 | 格數＝各軸取值個數相乘；取值展開與交易服務相同（十進位精確）。 | Cells = product of per-axis value counts; expansion decimal-exact (0.1..0.3/0.1 → 3; 10..25/10 → 2) | AX:61-72, D:25-32 | DT:34-45 | asserts-oracle | produces-oracle | asserts-oracle 0.92 | produces-oracle 0.92 | ✅ conforms | accept |
| BR-3 | 熱度圖底色：同一張圖內以最小值到最大值線性對到單一色階；失敗格不計；全部相同時用最淺色。 | Linear min..max on one colour scale; failed cells excluded; all equal → lightest | MD:79-90, H:202-205 | MT:50-64, MT:107-130, MT:172-178 | asserts-oracle | produces-oracle | asserts-oracle 0.56 | produces-oracle 0.39 | ✅ conforms | escalate (low confidence) |
| NFR-1 | Compatibility: 與現有操作台相同；手機上熱度圖橫向捲動。 | On mobile the heatmap scrolls horizontally | H:79, H:169-171 (`overflow-x: auto`) | — | no-test | produces-oracle | no-test 1.00 | produces-oracle 0.99 | 🟡 partial | accept |
| NFR-2 | i18n: 繁中與英文；數字名稱缺翻譯時顯示原名。 | zh-TW and English; an untranslated number name shows its raw name | MD:17-40, MD:62, `app/locales/{traditional-chinese,english}/backtest.ts` parameterSweep block | MT:143-154, OT:44-55, RT:108-112 | asserts-oracle | produces-oracle | asserts-oracle 0.89 | produces-oracle 0.88 | ✅ conforms | accept |

### Notes per clause

- **AC-1** (recheck): the full pane path was re-read and the mapped spec passes. The count comes from `ParameterSweepDomain.cellCount()` through `describeParameterSweep`. The button label is switched by `submitsParameterSweep`.
- **AC-2** (escalate, violation): the PRD contradicts itself here. The Then quotes the button as 「送出回測」 and also says 「與今天相同」, but today's label on `main` is 「執行回測」 (`app/locales/traditional-chinese/backtest.ts:37`). The implementation kept 「執行回測」 and the test asserts 「執行回測」. Measured against the literal oracle, both the code and the test diverge. Measured against the scenario's intent (unchanged from today), both match. The submission half does conform: there is no `parameterSweep` key on any of the four routes (PT:64-75). James decides: either fix the PRD quote to 「執行回測」, which makes this clause conform as-is, or rename the button. Renaming would break 「與今天相同」.
- **AC-3** (escalate, low confidence): Jev saw only the description builder and `prepend`. The chain is: the submitted run comes back from `toBacktestRun(wire)`, which carries `parameterSweep`, and is then prepended. That ordering is pinned by the existing `use-backtest-runs.spec.ts:119`. The sweep phrase is followed by ` · BTCUSDT · 1 小時`. This is the implementer's choice, and the row still reads the required phrase.
- **AC-4 / AC-5** (recheck): re-read. `BacktestRequestDomain` calls `parameterSweep?.validate()` in its constructor, so the error is thrown before the proxy is reached. The mapped spec passes.
- **AC-6** (escalate, disagree): Jev answered `not-implemented` with confidence 0.08, which is effectively no signal. Its code refs did not show the pane wiring (`SP:295-300` passes `fieldMessage('parameterSweepSecondAxis')` to `axisErrors`). On re-reading, the shadow verdict stands: `D:42-46` throws on the second axis, and the mapped test (SPT:145-157) drives the real pane and passes. This is most likely a false gap.
- **AC-7** (escalate, low confidence): the backend words appear inside the existing alert as 「請求的問題：parameter sweep invalid: 一次參數掃描最多 100 格，這次是 110 格」. The required words are shown in full. The English backend prefix `parameter sweep invalid:` is also shown. That is a UX observation, not a contract breach.
- **AC-8 / AC-11** (escalate, low confidence): re-read. `canAddAxis = axes.length < 2` feeds `:disabled`. Swept condition inputs are disabled and labelled. Leverage and slippage carry the label in the `FormField` hint instead of a `<small>`. The mapped tests pass.
- **AC-12** (recheck): the front end never removes the three numbers itself. It shows no summary sentence because the backend leaves `totalReturnRate`, `maximumDrawdown` and `tradeCount` nil for a sweep (`go-trading` ARCH, `BacktestRunDomain.ToDto`). The front-end ARCH row says `BacktestRunDomain` should "不出摘要數字句" when `parameterSweep` exists. That guard is not in `RD:95-100`. The PRD outcome holds under the backend contract, but a backend that sent the numbers would show them.
- **AC-13 / AC-15 / AC-16 / AC-17 / AC-19** (recheck): re-read, and the mapped specs pass. For AC-19, 「畫面沒有錯誤」 is pinned at the domain level (intensities `[0,…]`, no NaN). No component test mounts an all-equal matrix.
- **AC-14** (escalate, disagree): Jev returned `unclear` at 0.27. On re-reading, `toHeatmapDto(segment, metric)` builds a separate heatmap per metric, with intensities from that metric's own min and max. The component swaps to that heatmap when the select changes. MT:50-57 pins the drawdown intensities (0, 1, 0.6), and HT:43-49 pins the drawdown texts. The shadow `produces-oracle` stands.
- **AC-20** (recheck, shallow): the test only asserts that the text 「最佳」 is absent. Nothing asserts that no cell or region is highlighted or outlined (e.g. no extra class or border beyond `--shaded` / `--failed`). The code has no such mark. The test is weaker than the oracle.
- **BR-1 / BR-3** (escalate, low confidence): re-read. For BR-1, the front end also rejects non-numeric input with 「請填數字」, a sixth check the rule does not list (see Orphans). For BR-3, the "single colour scale" lives in CSS (`color-mix` of `primary` against `surface`). jsdom cannot assert it. The domain intensities are fully pinned.

## Orphans (code with no clause)

| Code | Description | Verdict |
|------|-------------|---------|
| AX:91-93, AX:105-107 | Rejects non-numeric, blank or infinite input with 「請填數字」. BR-1 lists five checks and says "其餘以交易服務為準"; non-numeric is a sixth. | undocumented (arguably an "obvious mistake"; reconcile BR-1) |
| D:35-38 | Rejects a third axis with 「參數掃描最多兩軸」 (block-level error). The UI cannot reach it because the add button is disabled. | undocumented (defensive; enforces Out of Scope 三軸以上, not a violation) |
| H:23-25 | When the selected number does not exist in the other segment, switching segment falls back to that segment's default number. | undocumented |
| MD:105-107 | When every cell failed, the heatmap still renders with an empty metric option, and every cell shows 失敗 with its reason. | undocumented |
| `app/domain/models/domains/parameter-sweep-field-domain.ts:36-38` | An axis field the front end does not recognise (newer backend) is labelled with its raw name. | undocumented |
| CF:383 and siblings | Swept condition inputs are disabled as well as labelled. AC-11 asks only for the label; ARCH asks for disabled. | undocumented in PRD (ARCH-sanctioned) |

None of these orphans implements a PRD Out-of-Scope item (best mark, plateau circle, expand a cell, one-click apply, three or more axes, export).

## Summary

- Conforms: 20/25 clauses ✅ (80%)
- Violations: AC-2 (code produces the wrong outcome against the literal PRD text; see note, likely a PRD wording fix)
- Mis-asserted: AC-20 (green test asserts a weaker thing)
- Partial: NFR-1 (no test asserts the oracle)
- Gaps: AC-6 (Jev `not-implemented` at 0.08; shadow and re-check say implemented and tested)
- Unclear: AC-14 (Jev `unclear` at 0.27; shadow and re-check say produces-oracle)
- Orphans: 6
- Jev: ran on 25 clauses
- Needs James: AC-2 (violation: PRD quotes 「送出回測」 but also says unchanged from today's 「執行回測」), AC-6 (disagree), AC-14 (disagree), AC-3 (low confidence), AC-7 (low confidence), AC-8 (low confidence), AC-11 (low confidence), BR-1 (low confidence), BR-3 (low confidence)

---

## Resolution (after the audit)

| Finding | Resolution |
| :--- | :--- |
| AC-12 relied on the backend sending empty figures | Fixed: `BacktestRunDomain.outcome` gives no return/drawdown/trades line for a sweep even if figures arrive; test sends figures and expects none. |
| AC-20 shallow | Test now also asserts every heatmap cell has the same classes and attribute set (nothing outlined or singled out). |
| AC-2 button label | Kept today's 「執行回測」: the PRD's own Then says "與今天相同", and 「執行回測」 is today's label. Needs a PRD wording fix, not a code change — for the reviewer. |
| AC-6 (Jev gap), AC-14 (unclear) | Auditor re-read: conforming; no change. |
| NFR-1 horizontal scroll | Styling only (`overflow-x: auto`); component tests do not assert styles by project rule. |
| AC-7 English backend prefix in the alert | Same path and look as today's `backtest validation failed: …` refusals; left for a later UX pass across all refusals. |
| Orphans | Kept: 「請填數字」 for non-numbers, unreachable third-axis refusal, segment fallback, all-failed heatmap, raw-name label, disabled swept inputs. |
