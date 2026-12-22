# Contract Traceability Matrix — walk-forward-validation (go-trading-frontend)

Contract: PRD.md (`.sdd/2026-12-18-walk-forward-validation/PRD.md`, v1.0 Finalized)
Design map: ARCH.md (same folder)
Implementation: branch `feat/walk-forward-validation` on top of `origin/main` (parameter sweep #109 merged)
Oracle: Acceptance Criteria (15 clauses: 11 AC from Section 3, 2 BR from Section 4, 2 NFR from Section 6)

> **Ceiling:** static conformance audit. Oracles came from the PRD alone; tests and code paths were judged against them. No new probes were run for the verdicts. `bun run verify` (lint, style, tokens, translations, typecheck, 400 files / 6174 tests) passed separately.

## Clauses

`Test audit`/`Code audit` are Claude's shadow verdict, recorded before Jev ran; `Status` and `Route` are copied as `jev_audit.py` returned them.

| ID | Clause | Spec-expected (oracle) | Impl | Test | Test audit | Code audit | Jev test | Jev code | Status | Route |
|----|--------|------------------------|------|------|------------|------------|----------|----------|--------|-------|
| AC-1 | 打開滾動驗證多三格、驗證起點隱藏 — When 打開滾動驗證 / Then 多出調參段天數、驗證段天數、選優指標三格，選優指標預設總報酬率；驗證起點那一格不見 | three fields appear with the metric defaulting to total return; the validation-start field disappears | `app/components/molecules/WalkForwardValidationFields.vue:1-90`<br>`app/components/molecules/BacktestConditionFields.vue:220-226`<br>`app/components/organisms/StrategyScriptBacktestPane.vue:170-195` | `tests/components/organisms/StrategyScriptBacktestPaneWalkForwardValidation.spec.ts:82-114` | asserts-oracle | produces-oracle | asserts-oracle 0.97 | produces-oracle 0.77 | ✅ conforms | recheck |
| AC-2 | 填好長度先顯示窗格數 — Given 期間 2025-01-01～12-31、每次掃描 4 格 / When 180／30 / Then 顯示「6 個窗格、試算 24 次」 | the form shows 6 windows and 24 trials | `app/domain/models/domains/walk-forward-validation-domain.ts:57-120` | `tests/components/organisms/StrategyScriptBacktestPaneWalkForwardValidation.spec.ts:115-152`<br>`tests/domain/models/domains/walk-forward-validation-domain.spec.ts:43-100` | asserts-oracle | produces-oracle | asserts-oracle 1.00 | produces-oracle 0.55 | ✅ conforms | escalate (low confidence) |
| AC-3 | 放不下任何窗格 — Given 期間 200 天 / When 180／30 / Then 標出「這段期間放不下任何一個窗格」；送出鍵不可按 | the form says no window fits and the submit button is disabled | `app/domain/models/domains/walk-forward-validation-domain.ts:80-135`<br>`app/components/organisms/StrategyScriptBacktestPane.vue:183-185`<br>`app/components/organisms/StrategyScriptBacktestPane.vue:330-335` | `tests/components/organisms/TradingStrategyBacktestPaneWalkForwardValidation.spec.ts:73-81`<br>`tests/domain/models/domains/walk-forward-validation-domain.spec.ts:104-111` | asserts-oracle | produces-oracle | asserts-oracle 0.99 | produces-oracle 0.93 | ✅ conforms | accept |
| AC-4 | 超過窗格上限 — When 切出 25 個窗格 / Then 標出「最多 24 個窗格」；送出鍵不可按 | the form says at most 24 windows and submit is disabled | `app/domain/models/domains/walk-forward-validation-domain.ts:80-135`<br>`app/components/organisms/StrategyScriptBacktestPane.vue:183-185` | `tests/domain/models/domains/walk-forward-validation-domain.spec.ts:112-123` | shallow | produces-oracle | asserts-oracle 0.99 | produces-oracle 0.77 | ✅ conforms | escalate (disagree) |
| AC-5 | 送出後列表多一筆 — When 按送出 / Then 顯示「已送出，輪次 #N」；「我的回測」最上面多一筆，標明是滾動驗證 | shows submitted with run number; the run list gains a walk-forward run at the top | `app/infrastructure/proxy/backtest-proxy.ts:150-166`<br>`app/components/organisms/StrategyScriptBacktestPane.vue:250-262`<br>`app/domain/models/domains/backtest-run-domain.ts:66-80` | `tests/components/organisms/StrategyScriptBacktestPaneWalkForwardValidation.spec.ts:153-169`<br>`tests/components/organisms/StrategyScriptBacktestPaneWalkForwardValidation.spec.ts:209-230`<br>`tests/infrastructure/proxy/backtest-proxy-walk-forward-validation.spec.ts:92-131` | asserts-oracle | produces-oracle | asserts-oracle 0.53 | produces-oracle 0.37 | ✅ conforms | escalate (low confidence) |
| AC-6 | 交易服務拒絕原話呈現 — Given 交易服務拒絕「試算最多 100 次、這次是 125 次」/ Then 表單上顯示那句話 | the form shows the refusal word for word | `app/components/organisms/StrategyScriptBacktestPane.vue:250-275` | `tests/components/organisms/StrategyScriptBacktestPaneWalkForwardValidation.spec.ts:184-197`<br>`tests/infrastructure/proxy/backtest-proxy-walk-forward-validation.spec.ts:132-150` | asserts-oracle | produces-oracle | asserts-oracle 0.65 | produces-oracle 0.01 | ✅ conforms | escalate (low confidence) |
| AC-7 | 完成的滾動驗證 — Given 6 窗格、效率 0.5、合計 +4.5% / Then 最上面顯示效率 0.5、合計 +4.5%；下面 6 列表格，每列有調參段起訖、驗證段起訖、挑中的旋鈕值、調參段選優數字、驗證段報酬率、最大回撤、勝率、開倉次數 | two summary cards (0.5, +4.5%) above a 6-row table with those columns | `app/domain/models/domains/walk-forward-validation-result-domain.ts:1-89`<br>`app/components/organisms/WalkForwardValidationResultSections.vue:30-120`<br>`app/infrastructure/proxy/backtest-run-wire.ts:210-225` | `tests/components/organisms/BacktestRunDetailDialog.spec.ts:351-376`<br>`tests/domain/models/domains/walk-forward-validation-result-domain.spec.ts:13-68` | asserts-oracle | produces-oracle | asserts-oracle 0.91 | produces-oracle 0.81 | ✅ conforms | recheck |
| AC-8 | 效率無法計算 — Then 效率寫「無法計算」，並附「調參段平均沒賺」 | efficiency reads 無法計算 with 調參段平均沒賺 | `app/domain/models/domains/walk-forward-validation-result-domain.ts:1-89`<br>`app/domain/models/domains/walk-forward-efficiency-domain.ts:1-23` | `tests/domain/models/domains/walk-forward-validation-result-domain.spec.ts:23-50` | asserts-oracle | produces-oracle | asserts-oracle 0.99 | produces-oracle 0.83 | ✅ conforms | recheck |
| AC-9 | 沒有可選旋鈕值的窗格 — Then 窗格 3 那一列寫「沒有可選的旋鈕值」，其他欄位顯示 — | window 3 row says 沒有可選的旋鈕值 and the other cells show — | `app/domain/models/domains/walk-forward-validation-result-domain.ts:1-89`<br>`app/components/organisms/WalkForwardValidationResultSections.vue:30-120` | `tests/domain/models/domains/walk-forward-validation-result-domain.spec.ts:77-98`<br>`tests/components/organisms/BacktestRunDetailDialog.spec.ts:377-395` | asserts-oracle | produces-oracle | asserts-oracle 1.00 | produces-oracle 0.84 | ✅ conforms | recheck |
| AC-10 | 虧損的驗證段 — Given 窗格 2 驗證段 −5% / Then −5% 以虧損顏色顯示 | −5% is shown in the loss colour | `app/domain/models/domains/walk-forward-validation-result-domain.ts:1-89`<br>`app/components/organisms/WalkForwardValidationResultSections.vue:30-120` | `tests/domain/models/domains/walk-forward-validation-result-domain.spec.ts:69-76` | shallow | produces-oracle | asserts-oracle 0.99 | produces-oracle 0.96 | ✅ conforms | escalate (disagree) |
| AC-11 | 列表上的摘要 — Given 完成、6 窗格、效率 0.5 / Then 那一筆標明滾動驗證，顯示 6 個窗格、效率 0.5 | list row marked walk-forward with 6 windows and efficiency 0.5 | `app/domain/models/domains/backtest-run-domain.ts:66-115` | `tests/domain/models/domains/backtest-run-domain.spec.ts:146-183`<br>`tests/infrastructure/proxy/backtest-run-proxy.spec.ts:262-286` | asserts-oracle | produces-oracle | asserts-oracle 0.99 | produces-oracle 0.79 | ✅ conforms | recheck |
| BR-1 | 表單上的窗格數試算照交易服務的切法；試算次數 = 窗格數 × 每次掃描的格數；只是提示，最終以交易服務為準 | window count uses the trading service cut; trials = windows × cells; only a hint (trial count never blocks) | `app/domain/models/domains/walk-forward-validation-domain.ts:57-90` | `tests/domain/models/domains/walk-forward-validation-domain.spec.ts:43-123` | asserts-oracle | produces-oracle | asserts-oracle 0.89 | produces-oracle 0.88 | ✅ conforms | accept |
| BR-2 | 輪次狀態、進度、取消、列表自動更新照既有回測列表 | status, progress, cancel and auto refresh unchanged | `app/domain/models/domains/backtest-run-domain.ts:1-60` | `tests/domain/models/domains/backtest-run-domain.spec.ts:12-40` | shallow | produces-oracle | asserts-oracle 0.43 | produces-oracle 0.41 | ✅ conforms | escalate (disagree) |
| NFR-1 | Compatibility：不影響既有回測與參數掃描表單的行為 | existing backtest and sweep forms behave as before | `app/domain/models/domains/backtest-request-domain.ts:118-135` | `tests/components/organisms/StrategyScriptBacktestPaneWalkForwardValidation.spec.ts:82-99`<br>`tests/components/organisms/TradingStrategyBacktestPaneWalkForwardValidation.spec.ts:97-110` | asserts-oracle | produces-oracle | asserts-oracle 0.39 | produces-oracle 0.81 | ✅ conforms | escalate (low confidence) |
| NFR-2 | Display language：新字串照既有顯示語言機制提供 | new strings in both locales | `app/locales/english/backtest.ts:1-40` | `tests/domain/models/domains/walk-forward-validation-result-domain.spec.ts:13-22` | shallow | produces-oracle | no-test 0.09 | produces-oracle 0.68 | 🟡 partial | escalate (disagree) |

### Rechecks (Status left as returned)

- **AC-4, AC-10 (Claude: shallow; Jev: asserts-oracle):** AC-4's 25-window block is tested in the domain only, not through a pane; AC-10's loss flag is tested in the domain and dialog, but the class binding in the template is not (the testing rules forbid asserting class names). Jev judged both conforming; Claude's view stays "thin but correct".
- **AC-6 (Jev code 0.01):** the refusal display is the existing pane path; `StrategyScriptBacktestPaneWalkForwardValidation.spec.ts:184-197` shows the trading service's sentence on the form. Claude's view: conforms.
- **NFR-2 (partial):** no test pins the English strings; `scripts/check-translations.ts` (part of `bun run verify`) checks both languages are complete — 1267 phrases.

## Orphans (code with no clause)

| Code | Description | Verdict |
|------|-------------|---------|
| `app/domain/models/domains/walk-forward-validation-result-domain.ts` | When efficiency cannot be worked out and no window counted, the note says 沒有可計入的窗格. | from ARCH §3 |
| `app/domain/models/domains/walk-forward-validation-domain.ts` | Lengths that are not positive whole days are refused on the form (驗證段天數要是正整數). | from ARCH §3 |
| `app/components/organisms/StrategyScriptBacktestPane.vue`, `TradingStrategyBacktestPane.vue` | Removing the last sweep axis switches walk-forward validation off; a hidden validation start is never sent. | from ARCH §4 |

## Deviations from ARCH (merged sweep code wins)

1. Form state lives in the two panes (as the merged sweep does), not in `use-backtest-run` / `use-trading-strategy-backtest-run`.
2. The wire body is built by `walkForwardValidationBody()` in `backtest-proxy.ts` (like `parameterSweepBody()`), not `WalkForwardValidationDomain.toWireBody()` — the wire format stays out of the domain.
3. `hint()` became `toOverviewDto()` returning `WalkForwardValidationOverviewDto`; application and service gained `describeWalkForwardValidation(...)`, copying the sweep's pattern.
4. `ParameterSweepFields` got a default slot; the panes render `WalkForwardValidationFields` in it, only when there is at least one axis.
5. One prop `submitsWalkForwardValidation` (like `submitsParameterSweep`) hides validation start and relabels the button 送出滾動驗證, instead of `hideValidationStart` plus a separate label change.
6. `WalkForwardValidationResultView` is named `WalkForwardValidationResultSections` (component rules ban `XxxView`; matches `BacktestResultSections`).
7. The detail DTO holds `WalkForwardValidationViewDto | null`, not the domain model.
8. The list summary is its own entity `BacktestRunWalkForwardValidation`, like `BacktestRunParameterSweep`.
9. The list description reads "滾動驗證 · N 個窗格 · symbol · interval"; efficiency is on the finished-run line ("滾動驗證效率 0.50" / "無法計算"), so a queued run does not read 無法計算.
10. New `WalkForwardEfficiencyDomain` shares the efficiency formatting between the list and the card.
11. Rows use named fields (`WalkForwardValidationWindowRowDto`) instead of `cells[]`.
12. A missing `walkForwardValidation` key on a run reads as null (go-trading leaves it out for other runs); null `chosenValues` becomes `[]`.
13. The ARCH §8 reminder about short tuning stretches inflating annualised figures was not added (not in the PRD).

## Summary

- Conforms: 14/15 clauses ✅ (93%)
- Violations: none
- Mis-asserted: none
- Partial: NFR-2
- Gaps: none
- Unclear: none
- Jev: ran on 15 clauses
- Needs James: AC-2 (low confidence), AC-4 (disagree), AC-5 (low confidence), AC-6 (low confidence), AC-10 (disagree), BR-2 (disagree), NFR-1 (low confidence), NFR-2 (disagree)
