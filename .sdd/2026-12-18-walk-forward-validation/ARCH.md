# 滾動驗證（Walk-Forward）— Architecture Design（操作台）

**Status:** Confirmed（autonomous run — decisions recorded in BRIEF.md and §8）
**Source PRD:** `.sdd/2026-12-18-walk-forward-validation/PRD.md`
**Tech context:** Nuxt / Vue · TypeScript · `app/{components,composables,application,domain,infrastructure}` · `decimal.js` · **建在參數掃描之上**（`.sdd/2026-12-18-backtest-parameter-sweep/ARCH.md`，須先合併；類別名照它）· 交易服務的形狀以交易服務本功能 ARCH 為準

---

## 1. Design Goal & Guiding Principle

- **In one sentence:** `ParameterSweepFields` 底下多一個 `WalkForwardValidationFields` 開關區塊（調參段天數、驗證段天數、選優指標），即時顯示「N 個窗格、試算 M 次」並在放不下或超過 24 時擋住送出；`BacktestProxy` 在有掃描的 body 上多帶 `walkForwardValidation`；明細的 `result` 有 `windows` 時解析成 `WalkForwardValidationResultDomain`，由新的 `WalkForwardValidationResultView` 畫兩張摘要卡加每窗格一列的表格。
- **Guiding principle:** **畫面只預告、不裁決。** 窗格數與試算數是照交易服務切法的提示，最終以交易服務的拒絕原話為準；結果畫面不算任何數字，合計與效率都照交易服務給的顯示。切窗格的算式只寫在 `WalkForwardValidationDomain` 一處。

---

## 2. Change Scope

| Area | Action | What / Why |
| :--- | :--- | :--- |
| `domain/models/vo/walk-forward-selection-metric-vo.ts` | **Add** | `totalReturnRate`（預設）／`maximumDrawdown`／`winRate` |
| `domain/models/dto/walk-forward-validation-dto.ts` | **Add** | 使用者輸入：`enabled`、`tuningStretchDays`、`validationStretchDays`（原字串）、`selectionMetric` |
| `domain/models/domains/walk-forward-validation-domain.ts` | **Add** | 輸入驗證、窗格數、試算數、阻擋原因、wire body |
| `domain/models/dto/backtest-request-dto.ts`、`trading-strategy-backtest-request-dto.ts` 與對應 domain | **Modify** | 多 `walkForwardValidation: WalkForwardValidationDto \| null`；request domain 建構時：開啟滾動驗證就以 `WalkForwardValidationDomain` 驗證，且**不送驗證起點** |
| `infrastructure/proxy/backtest-proxy.ts` | **Modify** | `scriptReplayBody`／`tradingStrategyReplayBody` 在滾動驗證開啟時加 `walkForwardValidation: domain.toWireBody()`；關閉時不加這個鍵 |
| `infrastructure/proxy/backtest-run-wire.ts`、`backtest-run-proxy.ts`、`domain/models/entities/backtest-run.ts` | **Modify** | 輪次多 `walkForwardValidation: { tuningStretchDays, validationStretchDays, selectionMetric, windowCount, walkForwardEfficiency, combinedValidationReturnRate } \| null`；明細 `result` 有 `windows` 時解析成 `WalkForwardValidationResult` entity，**先於**掃描矩陣判斷 |
| `domain/models/entities/walk-forward-validation-result.ts` | **Add** | 結果原樣：`selectionMetric`、`axes[{label}]`、`windows[]`、兩個總結數字；成績單保留為 `Record<string, number \| string \| null>`；`toDomain()` |
| `domain/models/domains/walk-forward-validation-result-domain.ts` | **Add** | 轉成畫面用的 DTO |
| `domain/models/dto/walk-forward-validation-view-dto.ts` | **Add** | 給元件的形狀 |
| `domain/models/domains/backtest-run-domain.ts` | **Modify** | `walkForwardValidation` 存在時（先於 `parameterSweep`）：要跑什麼一句改「滾動驗證 · N 個窗格 · 效率 x」 |
| `domain/models/dto/backtest-run-detail-dto.ts` | **Modify** | 多 `walkForwardValidation: WalkForwardValidationResultDomain \| null`（與矩陣、成績單互斥） |
| `application/backtest-application.ts`、`domain/service/backtest-service.ts` | **Modify** | `submit*` 帶 `walkForwardValidation` |
| `composables/use-backtest-run.ts`、`use-trading-strategy-backtest-run.ts` | **Modify** | 持有 `walkForwardValidation` 的 ref，組 request DTO 時帶上；開啟時把阻擋原因併入「可否送出」 |
| `components/molecules/WalkForwardValidationFields.vue` | **Add** | 開關＋三格＋提示句；emit `update:modelValue` |
| `components/organisms/WalkForwardValidationResultView.vue` | **Add** | 兩張摘要卡＋表格 |
| `components/molecules/ParameterSweepFields.vue` | **Modify** | 底下放 `WalkForwardValidationFields`（有至少一軸才顯示），把格數傳給它 |
| `components/organisms/StrategyScriptBacktestPane.vue`、`TradingStrategyBacktestPane.vue`、`components/molecules/BacktestConditionFields.vue` | **Modify** | 滾動驗證開啟時驗證起點那一格隱藏（`BacktestConditionFields` 多 `hideValidationStart` prop）；按鈕文字改「送出滾動驗證」 |
| `components/organisms/BacktestRunDetailDialog.vue` | **Modify** | `detail.walkForwardValidation !== null` 時畫 `WalkForwardValidationResultView`，否則照舊 |
| `locales/{traditional-chinese,english}/backtest.ts` | **Modify** | 區塊文字、三種指標名稱、提示與阻擋句、表頭、「無法計算」「調參段平均沒賺」「沒有可選的旋鈕值」 |
| `tests/` | **Add / Modify** | `walk-forward-validation-domain.spec`、`walk-forward-validation-result-domain.spec`、`backtest-proxy.spec`（有／無滾動驗證的 body）、`backtest-run-proxy.spec`（`windows` 解析）、`backtest-run-domain.spec`（滾動驗證那一句）、`WalkForwardValidationFields.spec`、`WalkForwardValidationResultView.spec`；只跑受影響的 spec，`--maxWorkers=2` |
| `ParameterSweepHeatmap`、`ParameterSweepMatrixDomain`、成績單畫面、`useBacktestRuns` 輪詢 | **Not touched** | 掃描與一般回測畫面不變 |

---

## 3. New Classes / Modules

| Name | Kind | Responsibility (purpose) | Collaborators | Satisfies (PRD scenario) |
| :--- | :--- | :--- | :--- | :--- |
| `WalkForwardSelectionMetricVo` | VO | 三種選優指標 | — | US-01 |
| `WalkForwardValidationDto` | DTO | 表單輸入原字串 | — | US-01 |
| `WalkForwardValidationDomain` | Domain Model | 建構子吃 DTO、期間起訖、每次掃描格數；欄位錯誤用既有 `BacktestFieldError`（長度要是正整數天）。`windowCount()`：期間以 UTC 日計、兩端都含，`⌊(期間天數 − 調參段 − 驗證段) ÷ 驗證段⌋ + 1`（不足即 0）——與交易服務同一算式；`trialCount()` = 窗格數 × 格數；`blockingReason()`：`'noWindow'`／`'tooManyWindows'`（> 24）／`null`；`hint()`：「N 個窗格、試算 M 次」；`toWireBody()`：`{tuningStretchDays, validationStretchDays, selectionMetric}`（數字） | `WalkForwardSelectionMetricVo` | US-01 提示、放不下、超過上限 |
| `WalkForwardValidationResult` | Entity | 結果原樣 | — | US-02 |
| `WalkForwardValidationResultDomain` | Domain Model | `toViewDto()`：效率卡（數字，或「無法計算」＋原因：有可計入的窗格 → 「調參段平均沒賺」，沒有 → 「沒有可計入的窗格」）、合計卡；每窗格一列：調參段起訖、驗證段起訖（UTC 日）、挑中的旋鈕值（`軸名 值` 串起）、調參段選優數字、驗證段報酬率、最大回撤、勝率、開倉次數；沒挑到 → 一句「沒有可選的旋鈕值」、其他欄 `—`；驗證段失敗 → 該原話、其他欄 `—`；報酬率 < 0 標 `isLoss` | — | US-02 全部 |
| `WalkForwardValidationViewDto` | DTO | `efficiency{text, note}`、`combinedReturn{text, isLoss}`、`rows[]{cells[], remark, isLoss}`、`columnLabels` | — | US-02 |
| `WalkForwardValidationFields` | Molecule | 開關、兩個天數欄、指標下拉（預設總報酬率）、提示句或阻擋句 | `WalkForwardValidationDomain` | US-01 |
| `WalkForwardValidationResultView` | Organism | 兩張摘要卡＋表格；虧損用既有虧損色；外層 `overflow-x: auto`（手機橫向捲動） | `WalkForwardValidationViewDto` | US-02 |

---

## 4. Modified Components

| Component | Current role | Change needed |
| :--- | :--- | :--- |
| `ParameterSweepFields` | 填一到兩軸、顯示格數 | 有軸時顯示 `WalkForwardValidationFields`，傳入格數與期間；軸清空時滾動驗證自動關閉 |
| `BacktestConditionFields` | 回測條件各格 | `hideValidationStart`：滾動驗證開啟時不顯示驗證起點，且送出的 request 不帶它 |
| `BacktestRunDomain` | 列表一列的文字 | `walkForwardValidation` 優先：「滾動驗證 · N 個窗格 · 效率 x」（null 寫「無法計算」）；不出一般摘要數字句 |
| `BacktestRunProxy` 明細解析 | 成績單或矩陣 | `result.windows` 是陣列 → `WalkForwardValidationResult`；否則照舊 |
| `BacktestRunDetailDialog` | 成績單或熱度圖 | 多一個分支 |
| 送出失敗顯示 | 交易服務拒絕原話顯示在表單上 | 不變（「試算最多 100 次、這次是 125 次」照原話） |

---

## 5. Component Relationships

```mermaid
flowchart TD
    Pane[StrategyScriptBacktestPane / TradingStrategyBacktestPane] --> SF[ParameterSweepFields] --> WFF[WalkForwardValidationFields] --> WFD[WalkForwardValidationDomain]
    Pane --> Use[use-backtest-run / use-trading-strategy-backtest-run] --> App[BacktestApplication] --> Svc[BacktestService] --> Proxy[BacktestProxy]
    Proxy -->|body + parameterSweep + walkForwardValidation| API[(交易服務)]
    RunProxy[BacktestRunProxy] -->|result 有 windows| RD[WalkForwardValidationResultDomain]
    Dialog[BacktestRunDetailDialog] --> View[WalkForwardValidationResultView] --> RD
```

---

## 6. Extensibility & Handoff Notes

- **Most likely next requirement:** 錨定窗格，或新的選優指標。
- **Where it lands:** 錨定 → `WalkForwardValidationDomain.windowCount()` 與 `toWireBody()` 多一個形狀欄位、`WalkForwardValidationFields` 多一個選項；新指標 → `WalkForwardSelectionMetricVo` 加值、locale 加名字。結果畫面不動（它只顯示交易服務給的數字）。
- **Do not hardcode:** 試算上限（交易服務的掃描格數上限，營運者可調）——表單**不**以試算數擋送出，只顯示 M 次；超過時靠交易服務的拒絕原話。窗格上限 24 是固定值，可以寫死。
- **Known debt / deferred:** 表單不預檢「單格值合法」等交易服務的規則；不畫某一窗格的調參段矩陣。

---

## 7. Traceability

| PRD Scenario | Fulfilled by |
| :--- | :--- |
| US-01 打開滾動驗證多三格、驗證起點隱藏 | `WalkForwardValidationFields`；`BacktestConditionFields.hideValidationStart` |
| US-01 填好長度先顯示窗格數 | `WalkForwardValidationDomain.windowCount()`／`trialCount()`／`hint()` |
| US-01 放不下任何窗格 | `blockingReason() === 'noWindow'` → 標出並停用送出 |
| US-01 超過窗格上限 | `blockingReason() === 'tooManyWindows'` |
| US-01 送出後列表多一筆 | `BacktestProxy` 帶 `walkForwardValidation`；`BacktestRunDomain` 滾動驗證那一句 |
| US-01 交易服務拒絕原話呈現 | 既有送出失敗顯示 |
| US-02 完成的滾動驗證 | `WalkForwardValidationResultDomain.toViewDto()` → `WalkForwardValidationResultView` |
| US-02 效率無法計算 | 效率卡「無法計算」＋「調參段平均沒賺」 |
| US-02 沒有可選旋鈕值的窗格 | 該列「沒有可選的旋鈕值」、其他欄 `—` |
| US-02 虧損的驗證段 | `isLoss` → 虧損色 |
| US-02 列表上的摘要 | `BacktestRunDomain`（窗格數、效率） |

---

## 8. Risks & Open Decisions

- 表單的窗格數是提示：使用者的時區與 UTC 日不同時，邊界那一天可能差一格；以交易服務回覆為準（PRD 已寫明「只是提示」）。日期選擇器送出的起訖照既有做法，不在本功能改。
- 交易服務的滾動驗證列同時帶 `parameterSweep`；`BacktestRunDomain` 與明細解析一律**先看** `walkForwardValidation`。
- 調參段很短時年化會被放大：效率卡的說明文字提醒一句。
