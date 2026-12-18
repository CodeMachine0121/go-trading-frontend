# 成績單顯示買進持有對照 — Architecture Design

**Status:** Confirmed（非互動：依 BRIEF／PRD 決定與既有慣例）
**Source PRD:** `.sdd/2026-12-18-backtest-buy-and-hold-benchmark/PRD.md`
**Tech context:** Nuxt · Vue 3 · TypeScript · Clean / Onion（`.vue` 是 Controller，只認識 Application 與 DTO）
**建立在：** `2026-12-18-backtest-risk-adjusted-returns`（網頁那一份 ARCH：wire → entity → `BacktestDomain.toSummaryDto` → `BacktestSummaryCard` 多一組）

---

## 1. Design Goal & Guiding Principle

- **In one sentence:** wire 讀三個數字 → 一個「要嘛三個都有、要嘛沒有」的 entity →
  `BacktestDomain.toSummaryDto` 用**它寫總報酬率與最大回撤的同一套寫法**寫成字 → `BacktestSummaryCard` 在最大回撤旁多一組三格與一行說明。
- **Guiding principle:** **寫法一致靠同一段程式，不靠兩段程式碰巧一樣。**
  PRD 要「買進持有報酬率與買進持有最大回撤的寫法與總報酬率、最大回撤一致」——
  `BacktestDomain` 已經擁有 `signedPercentage`／`percentage`／`toneOfNumber`，所以由它寫這三格，
  **不另開一個 Domain Model**（另開就得把那幾個寫法複製一份，兩份遲早分岔）。
  這與前一刀另開 `BacktestRiskAdjustedReturnDomain` 不同：那三格是兩位小數的比率、有「不適用」，寫法跟總報酬率無關。

### 交易服務給的形狀（後端 ARCH 決定）

- 成績單同一層多三個欄位：`buyAndHoldTotalReturnRate`、`buyAndHoldMaximumDrawdown`、`excessReturn`，**單位與 `totalReturnRate` 相同（比例）**。
- 新成績單三個一定都有（含 0）；**舊成績單整個鍵不出現**。網頁把「缺鍵」與 `null` 一律當「沒有」。

---

## 2. Change Scope

| Area | Action | What / Why |
| :--- | :--- | :--- |
| `app/domain/models/entities/backtest.ts` | **Modify** | 新 entity `BacktestBuyAndHoldBenchmark`（三個 `number`）；`Backtest` 尾端多一個選填建構參數 `buyAndHoldBenchmark: BacktestBuyAndHoldBenchmark \| null = null` |
| `app/infrastructure/proxy/backtest-result-wire.ts` | **Modify** | `summary` 多三個選填欄位（`?: number \| null`）；`buyAndHoldBenchmarkOf(summary)` 供 `toBacktest` 與 `toContractBacktest` 共用：**三個都是 number 才建 entity，否則 `null`** |
| `app/domain/models/dto/backtest-buy-and-hold-benchmark-dto.ts` | **Add** | `BacktestBuyAndHoldBenchmarkDto`：顯示用的三格與超額報酬的色調 |
| `app/domain/models/dto/backtest-summary-dto.ts` | **Modify** | 尾端多 `buyAndHoldBenchmark: BacktestBuyAndHoldBenchmarkDto \| null = null` |
| `app/domain/models/domains/backtest-domain.ts` | **Modify** | `toSummaryDto` 在 entity 有對照時建 DTO（沿用既有私有寫法） |
| `app/components/molecules/BacktestSummaryCard.vue` | **Modify** | 最大回撤那一格之後，`v-if="summary.buyAndHoldBenchmark"` 包住三格與一行說明 |
| `app/locales/traditional-chinese/backtest.ts` · `app/locales/english/backtest.ts` | **Modify** | 三個標籤與一行說明 |
| `tests/…` | **Add / Modify** | wire 讀取（三個都有／缺鍵／`null`／只缺一個）、`BacktestDomain.toSummaryDto` 數字表、卡片、三段與三種回測區塊、回測紀錄點開的舊成績單 |
| 請求 domain、表單、proxy 送出的 body | **Not touched** | 沒有要填的格子（PRD Out of Scope：表單變動） |
| 資金曲線圖、`EquityCurveSamplingDomain` | **Not touched** | 不畫對照線 |
| 回測輪次清單（`backtest-run-domain.ts`） | **Not touched** | 摘要不加 |
| `BacktestRiskAdjustedReturnDomain`、五格交易統計 | **Not touched** | 不同的數字、不同的寫法 |

---

## 3. New Classes / Modules

| Name | Kind | Responsibility | Satisfies |
| :--- | :--- | :--- | :--- |
| `BacktestBuyAndHoldBenchmark` | Entity | 交易服務給的三個數字，原樣（比例） | US-01、US-02 |
| `BacktestBuyAndHoldBenchmarkDto` | DTO | `buyAndHoldTotalReturnRate: string`、`buyAndHoldMaximumDrawdown: string`、`excessReturn: LocalizedTextVo`、`excessReturnTone: ProfitTone` | US-01 |

### `BacktestDomain.toSummaryDto` 裡建 DTO 的那一段

```ts
const benchmark = this.backtest.buyAndHoldBenchmark
const buyAndHoldBenchmarkDto = benchmark === null ? null : new BacktestBuyAndHoldBenchmarkDto(
  this.signedPercentage(benchmark.buyAndHoldTotalReturnRate),          // '+20.00%'，與總報酬率同寫法，不上色
  this.percentage(benchmark.buyAndHoldMaximumDrawdown, RATE_FRACTION_DIGITS), // '20.00%'，與最大回撤同寫法，不上色
  excessReturnText,                                                     // 見下
  this.toneOfNumber(benchmark.excessReturn),                            // 正綠、負紅、零中性
)
```

- **超額報酬的字**：`points = (excessReturn × 100).toFixed(RATE_FRACTION_DIGITS)`，正數補 `+`（與 `signedPercentage` 同一條正號規則），
  `new LocalizedTextVo(\`${signed} 個百分點\`, \`${signed} pp\`)`。單位跟著規則寫在 domain，不放 locale（與 `LocalizedTextVo` 的定位一致）。
- 只在 `toSummaryDto` 用一次 → 直接寫在裡面，不抽私有方法。
- 零：`toneOfNumber(0)` 是 `neutral`，字是 `0.00 個百分點`（不帶正號）。

---

## 4. Modified Components

| Component | Change |
| :--- | :--- |
| `toBacktest` / `toContractBacktest` | 多傳 `buyAndHoldBenchmarkOf(wire.summary)`；`inSample`／`validation` 已遞迴經同一函式 → 三段自動帶上（US-02） |
| `BacktestDomain.toSummaryDto` | 多一個 DTO 參數；三段、合約、回測輪次都走這裡（US-02「三個回測區塊一致」） |
| `BacktestSummaryCard.vue` | 三格 `data-testid`：`summary-buy-and-hold-total-return-rate`、`summary-buy-and-hold-maximum-drawdown`、`summary-excess-return`；說明 `summary-buy-and-hold-note`（`backtest-summary-card__note backtest-summary-card__item--wide`，與既有小字說明同樣式）。超額報酬沿用 `backtest-summary-card__value--${tone}`；另兩格不加色調 class |

**標籤與說明（兩個 locale）**

| key | 繁中 | English |
| :--- | :--- | :--- |
| `summaryCard.buyAndHoldTotalReturnRate` | 買進持有報酬率 | Buy & hold return |
| `summaryCard.buyAndHoldMaximumDrawdown` | 買進持有最大回撤 | Buy & hold max drawdown |
| `summaryCard.excessReturn` | 超額報酬 | Excess return |
| `summaryCard.buyAndHoldNote` | 同期第一個成交時刻全押買進、抱到最後；付同樣的進場成本與滑點；合約以一倍做多、不計資金費率 | Bought with everything at the first fill of the same period and held to the end; pays the same entry cost and slippage; contracts are held long at 1×, without funding fees |

---

## 5. Component Relationships

```mermaid
flowchart LR
    Wire[backtest-result-wire：buyAndHoldBenchmarkOf] --> Ent[Backtest.buyAndHoldBenchmark]
    Ent --> BD[BacktestDomain.toSummaryDto：沿用總報酬率/最大回撤寫法]
    BD --> Dto[BacktestBuyAndHoldBenchmarkDto]
    Dto --> Card[BacktestSummaryCard]
    Card --> Sections[BacktestResultSections / BacktestRunDetailDialog]
```

---

## 6. Extensibility & Handoff Notes

- **Most likely next requirement:** 資金曲線圖多畫一條對照線。那時後端要先輸出對照線的點；網頁在 wire 多一條曲線、
  走同一個 `EquityCurveSamplingDomain`、圖表元件多一個 series——**不要**在網頁從價格自己算對照線。
- **對照線再多一個指標**（例如它的夏普）：entity、DTO 各加一格，`toSummaryDto` 加一行，卡片同一組加一格。
- **Do not:** 在網頁從 `totalReturnRate` 與 `buyAndHoldTotalReturnRate` 自己相減算超額報酬（PRD：畫面不自己算）；
  只有一兩個欄位時「部分顯示」（三個一起有、一起沒有）。

---

## 7. Traceability

| PRD Scenario | Fulfilled by |
| :--- | :--- |
| US-01 策略輸給買進持有 | `toSummaryDto`（`signedPercentage` 不上色；超額報酬 `negative`） + 卡片 |
| US-01 策略贏過買進持有 | `toSummaryDto`（`+22.00 個百分點`、`positive`） |
| US-01 平手 | `toSummaryDto`（`0.00 個百分點`、`neutral`） |
| US-01 買進持有最大回撤 | `toSummaryDto`（`percentage`，不上色） |
| US-01 說明對照線怎麼來 | `BacktestSummaryCard` 的 `summary-buy-and-hold-note` + 兩個 locale |
| US-02 給了驗證起點 | wire 遞迴 + `toSummaryDto` 每段一次 |
| US-02 三個回測區塊一致 | `toBacktest`／`toContractBacktest` 共用 `buyAndHoldBenchmarkOf`；交易策略走 `toBacktest` |
| US-03 這一刀之前完成的回測 | `buyAndHoldBenchmarkOf` 缺鍵 → `null` → 卡片 `v-if` 整組不出現；其餘欄位不動 |

---

## 8. Risks & Open Decisions

- **顯示四捨五入與色調不一致**：例如 `excessReturn = 0.00004` 寫成 `+0.00 個百分點` 卻是綠色。後端以金額相減，平手時正好是 0，
  實際只會發生在極小差距；色調照真實正負（與總報酬率同一規則），接受。
- 使用者可能把對照線當大盤——說明那一行寫明「同期」「全押買進」。
- Open for implementation: 無。
