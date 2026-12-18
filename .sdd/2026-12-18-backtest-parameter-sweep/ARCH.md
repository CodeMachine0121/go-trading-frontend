# 參數掃描（網頁）— Architecture Design

**Status:** Confirmed（autonomous run — decisions recorded in BRIEF.md）
**Source PRD:** `.sdd/2026-12-18-backtest-parameter-sweep/PRD.md`
**Tech context:** Nuxt 3 · Vue 3 · TypeScript strict · Clean/Onion（`app/{application,domain,infrastructure,components,composables}`）· Vitest · decimal.js · 後端形狀以 `go-trading/.sdd/2026-12-18-backtest-parameter-sweep/ARCH.md` 為準

---

## 1. Design Goal & Guiding Principle

- **In one sentence:** 兩個回測區塊多一個 `ParameterSweepFields` 收一到兩個掃描軸，送出時 `BacktestProxy` 在既有 body 上多帶 `parameterSweep`；回測紀錄的輪次多認得 `parameterSweep` 描述；明細的 `result` 是矩陣時解析成 `ParameterSweepMatrixDomain`，由新的 `ParameterSweepHeatmap` 畫成可選數字的表格熱度圖。
- **Guiding principle:** **畫面不認得任何一個成績單數字。** 數字選單、每格數值、底色都由 `ParameterSweepMatrixDomain` 從格子成績單的純量欄位動態產出，翻譯缺了就顯示原名——後端成績單多一個數字（例如並行中的風險調整後報酬），網頁零改動就能選。既有成績單畫面、`BacktestDomain` 零改動。

---

## 2. Change Scope

| Area | Action | What / Why |
| :--- | :--- | :--- |
| `domain/models/vo/parameter-sweep-field-vo.ts` | **Add** | `stopLossPercentage`／`takeProfitPercentage`／`entryCostPercentage`／`exitCostPercentage`／`leverage`／`slippagePercentage`／`strategyScriptParameter` |
| `domain/models/dto/parameter-sweep-dto.ts`、`parameter-sweep-axis-dto.ts` | **Add** | 使用者輸入（軸：`field`、`strategyScriptParameterName`、`signalSourceLabel`、`mode: 'range' \| 'list'`、`from`／`to`／`step`／`values` 原字串） |
| `domain/models/domains/parameter-sweep-domain.ts`、`parameter-sweep-axis-domain.ts` | **Add** | 輸入驗證（起點 ≤ 終點、間距 > 0、至少一值、列出不重複、最多兩軸、兩軸不同）、`decimal.js` 展開、`cellCount()`、`toWireBody()`；拒絕用既有 `BacktestFieldError` 指到那一軸 |
| `domain/models/domains/parameter-sweep-field-options-domain.ts` | **Add** | 依區塊種類（現貨腳本／合約腳本／現貨交易策略／合約交易策略）與宣告的參數列出可選項（`label`、`field`、參數名、信號來源）；現貨不給槓桿與滑價 |
| `domain/models/dto/backtest-request-dto.ts`、`trading-strategy-backtest-request-dto.ts` 與對應 domain | **Modify** | 多 `parameterSweep: ParameterSweepDto \| null`；request domain 建構時以 `ParameterSweepDomain` 驗證 |
| `infrastructure/proxy/backtest-proxy.ts` | **Modify** | `scriptReplayBody`／`tradingStrategyReplayBody` 在有掃描時加 `parameterSweep: sweepDomain.toWireBody()`；沒有就不加這個鍵（送出內容與今天相同） |
| `infrastructure/proxy/backtest-run-wire.ts`、`backtest-run-proxy.ts`、`domain/models/entities/backtest-run.ts` | **Modify** | 輪次 wire／entity 多 `parameterSweep: { axes: {label, values}[], cellCount } \| null`；明細 `result` 有 `axes`＋`cells` 時解析成 `ParameterSweepMatrix` entity，否則照舊用 `BacktestWire` |
| `domain/models/entities/parameter-sweep-matrix.ts` | **Add** | 矩陣原樣：`axes`、`cells[{values, summary, inSampleSummary, validationSummary, failureReason}]`；成績單保留為 `Record<string, number \| string \| null>`（只收純量）；`toDomain()` |
| `domain/models/domains/parameter-sweep-matrix-domain.ts` | **Add** | `segmentOptions()`（`whole`，或 `inSample`／`validation`）、`metricOptions(segment)`（格子純量欄位的聯集、出現順序；預設 `totalReturnRate`）、`toHeatmapDto(segment, metric)` |
| `domain/models/dto/parameter-sweep-heatmap-dto.ts`、`parameter-sweep-metric-option-dto.ts` | **Add** | 熱度圖：`rowLabels`、`columnLabels`、`rows[][]{ text, intensity: number \| null, failureReason: string \| null }`；選項：`key`、`label` |
| `domain/models/domains/backtest-run-domain.ts` | **Modify** | `parameterSweep` 存在時：要跑什麼一句改「參數掃描 · 軸 × 軸 · N 格」、不出摘要數字句 |
| `domain/models/dto/backtest-run-detail-dto.ts` | **Modify** | 多 `parameterSweep: ParameterSweepMatrixDomain \| null`（矩陣與成績單互斥） |
| `application/backtest-application.ts`、`domain/service/backtest-service.ts` | **Modify** | `submit*` 帶 `parameterSweep`；新增 `listParameterSweepFieldOptions(kind, parameters)` |
| `composables/use-backtest-run.ts`、`use-trading-strategy-backtest-run.ts` | **Modify** | 持有 `parameterSweep` 的 ref，組 request DTO 時帶上；欄位錯誤沿用既有顯示 |
| `components/molecules/ParameterSweepFields.vue` | **Add** | 可展開區塊：每軸一列、加一軸（滿兩軸 disabled）、移除、「共 N 格」；emit `update:modelValue` |
| `components/organisms/ParameterSweepHeatmap.vue` | **Add** | 數字選單、段落選單、表格；每格底色 `color-mix` 以 `intensity` 調深淺（單一色階）；失敗格「失敗」＋ `title` 原因；外層 `overflow-x: auto` |
| `components/organisms/StrategyScriptBacktestPane.vue`、`TradingStrategyBacktestPane.vue` | **Modify** | 放入 `ParameterSweepFields`；有軸時按鈕文字改「送出參數掃描」；被選為軸的條件欄位顯示「由參數掃描決定」（`BacktestConditionFields` 多一個 `sweptFields` prop） |
| `components/molecules/BacktestConditionFields.vue` | **Modify** | `sweptFields` prop：該格 disabled 並顯示提示 |
| `components/organisms/BacktestRunDetailDialog.vue` | **Modify** | `detail.parameterSweep !== null` 時畫 `ParameterSweepHeatmap`，否則照舊 |
| `locales/{traditional-chinese,english}/backtest.ts` | **Modify** | 參數掃描區塊文字、拒絕句、數字名稱翻譯表（缺的顯示原名） |
| `tests/` | **Add / Modify** | `parameter-sweep-domain.spec`、`parameter-sweep-field-options-domain.spec`、`parameter-sweep-matrix-domain.spec`、`backtest-proxy.spec`（有／無掃描的 body）、`backtest-run-proxy.spec`（矩陣解析）、`backtest-run-domain.spec`（掃描那一句）、`ParameterSweepFields.spec`、`ParameterSweepHeatmap.spec`；只跑受影響的 spec，`--maxWorkers=2` |
| `BacktestResultSections` 等成績單畫面、`BacktestDomain`、`useBacktestRuns` 輪詢 | **Not touched** | 一般回測畫面與輪詢不變 |

---

## 3. New Classes / Modules

| Name | Kind | Responsibility | Satisfies |
| :--- | :--- | :--- | :--- |
| `ParameterSweepAxisDomain` / `ParameterSweepDomain` | Domain Model | 掃描軸輸入的明顯錯誤、展開、格數、wire body | US-01 |
| `ParameterSweepFieldOptionsDomain` | Domain Model | 依回測種類與宣告參數列出可掃項目 | US-01 現貨／交易策略選單 |
| `ParameterSweepMatrix` | Entity | 矩陣原樣 | US-03 |
| `ParameterSweepMatrixDomain` | Domain Model | 段落、數字選項、熱度圖（底色以 min–max 線性、失敗格不計、全同為 0） | US-03 全部 |
| `ParameterSweepHeatmapDto` / `ParameterSweepMetricOptionDto` | DTO | 給元件的形狀 | US-03 |
| `ParameterSweepFields` | Molecule | 填軸 | US-01 |
| `ParameterSweepHeatmap` | Organism | 畫熱度圖 | US-03 |

---

## 4. Component Relationships

```mermaid
flowchart TD
    Pane[StrategyScriptBacktestPane / TradingStrategyBacktestPane] --> Fields[ParameterSweepFields]
    Pane --> Use[use-backtest-run / use-trading-strategy-backtest-run] --> App[BacktestApplication] --> Svc[BacktestService] --> Proxy[BacktestProxy]
    Proxy -->|body + parameterSweep| API[(交易服務)]
    Dialog[BacktestRunDetailDialog] -->|矩陣| Heat[ParameterSweepHeatmap] --> Matrix[ParameterSweepMatrixDomain]
    RunProxy[BacktestRunProxy] -->|result 有 axes+cells| Matrix
```

---

## 5. Extensibility & Handoff Notes

- **Most likely next requirement:** 多段滾動驗證的結果畫面（每段一張矩陣＋挑出的那一格）；或「點一格用那組值單獨回測」。
- **Where it lands:** 每段矩陣直接重用 `ParameterSweepMatrixDomain`／`ParameterSweepHeatmap`；點一格的動作是熱度圖 emit 一個 `cell` 事件、由 pane 把值填回表單——不動 domain。
- **Do not hardcode:** 數字名稱（翻譯表只是顯示用）、格數上限。
- **Known debt / deferred:** 底色不分好壞方向；若日後要「越綠越好」，在數字選項加方向資訊（由後端或翻譯表提供），只改 `ParameterSweepMatrixDomain`。

---

## 6. Traceability

| PRD Scenario | Fulfilled by |
| :--- | :--- |
| US-01 填好兩軸顯示格數／按鈕文字 | `ParameterSweepFields` + `ParameterSweepDomain.cellCount()`；pane 依軸數換按鈕文字 |
| US-01 沒有軸時與今天相同 | `BacktestProxy` 無掃描時不加 `parameterSweep` 鍵 |
| US-01 送出後插進回測紀錄 | 既有 `prepend(run)` ＋ `BacktestRunDomain` 掃描那一句 |
| US-01 起點大於終點／間距／兩軸同一參數 不送出 | `ParameterSweepAxisDomain`、`ParameterSweepDomain` → `BacktestFieldError` |
| US-01 交易服務拒絕原話 | 既有錯誤顯示路徑 |
| US-01 最多兩軸 | `ParameterSweepFields`（滿兩軸 disabled） |
| US-01 現貨沒有槓桿與滑價／交易策略寫明信號來源 | `ParameterSweepFieldOptionsDomain` |
| US-01 被掃的欄位標示 | `BacktestConditionFields` 的 `sweptFields` |
| US-02 列表的參數掃描 | `BacktestRun.parameterSweep` → `BacktestRunDomain` |
| US-03 點開／換數字／一軸一列／段落／失敗格／新數字／全相同／不標最佳 | `ParameterSweepMatrixDomain.toHeatmapDto`、`metricOptions`、`segmentOptions`；`ParameterSweepHeatmap` |

---

## 7. Risks & Open Decisions

- 後端欄位名以交易服務 ARCH 為準（`parameterSweep`、`axes`、`cells`、`summary`、`inSampleSummary`、`validationSummary`、`failureReason`、`cellCount`、`label`）。
- 上線順序：後端全部分身更新後再發布網頁。
- 百分比類數字（報酬率、回撤、勝率）以既有成績單的格式化規則顯示；不在既有規則裡的新數字以一般數字顯示。
