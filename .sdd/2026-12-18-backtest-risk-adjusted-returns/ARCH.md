# 成績單顯示風險調整後報酬 — Architecture Design

**Status:** Confirmed（非互動，見 BRIEF「Decisions & assumptions」）
**Source PRD:** `.sdd/2026-12-18-backtest-risk-adjusted-returns/PRD.md`
**Tech context:** Nuxt · Vue 3 · TypeScript · Clean / Onion（`.vue` 是 Controller，只認識 Application 與 DTO）
**範本切片**：`2026-09-24-short-term-backtest-console`（五格交易統計：entity → domain → DTO → `BacktestSummaryCard`）

---

## 1. Design Goal & Guiding Principle

- **In one sentence:** 照五格交易統計的路再走一次：wire 讀三個可為 `null` 的數字 → entity →
  一個新的 Domain Model 寫成畫面上的字 → `BacktestSummaryCard` 多一組。
- **Guiding principle:** **「怎麼寫」住在 Domain Model，不住在元件。** 兩位小數與「不適用」由
  `BacktestRiskAdjustedReturnDomain.toDto()` 決定；元件只 `localize`。
  三格與五格**分開兩個 model**：五格只看已平倉交易、三格看資金曲線，兩個事實來源、兩段說明，不合併。
  所有成績單（三段、合約、回測輪次）都經同一個 `BacktestDomain.toSummaryDto()` 與同一張卡片，所以只做一次就全部有。

---

## 2. Change Scope

| Area | Action | What / Why |
| :--- | :--- | :--- |
| `app/domain/models/entities/backtest.ts` | **Modify** | 新 entity `BacktestRiskAdjustedReturn`（`sharpeRatio`／`sortinoRatio`／`calmarRatio: number \| null`）；`Backtest` 尾端多一個選填建構參數，預設三個 `null` |
| `app/infrastructure/proxy/backtest-result-wire.ts` | **Modify** | `summary` 多三個選填欄位；`riskAdjustedReturnOf(summary)` 供 `toBacktest` 與 `toContractBacktest` 共用；缺欄位讀成 `null`（舊回測輪次） |
| `app/domain/models/domains/backtest-risk-adjusted-return-domain.ts` | **Add** | 三格 → 顯示用 DTO（兩位小數；`null` → 不適用） |
| `app/domain/models/dto/backtest-risk-adjusted-return-dto.ts` | **Add** | 三個 `LocalizedTextVo` |
| `app/domain/models/dto/backtest-summary-dto.ts` | **Modify** | 尾端多 `riskAdjustedReturn: BacktestRiskAdjustedReturnDto \| null = null` |
| `app/domain/models/domains/backtest-domain.ts` | **Modify** | `toSummaryDto` 多傳 `new BacktestRiskAdjustedReturnDomain(this.backtest.riskAdjustedReturn).toDto()` |
| `app/components/molecules/BacktestSummaryCard.vue` | **Modify** | 五格之後多一組三格與一行說明（`data-testid`：`summary-sharpe-ratio`、`summary-sortino-ratio`、`summary-calmar-ratio`、`summary-risk-adjusted-return-note`） |
| `app/locales/traditional-chinese/backtest.ts` · `app/locales/english/backtest.ts` | **Modify** | 三個標籤與一行說明 |
| `tests/…` | **Add / Modify** | domain 數字表、wire 讀取（含缺欄位）、卡片、三段與回測輪次對話框 |
| 請求 domain、表單、proxy 送出的 body | **Not touched** | 不新增要填的格子 |
| 回測輪次清單 | **Not touched** | 摘要不加 |
| `BacktestTradeStatisticsDomain` | **Not touched** | 不同事實來源 |

---

## 3. New Classes / Modules

| Name | Kind | Responsibility | Satisfies |
| :--- | :--- | :--- | :--- |
| `BacktestRiskAdjustedReturn` | Entity | 交易服務給的三個數字，原樣；`null`＝不適用 | US-01、US-02 |
| `BacktestRiskAdjustedReturnDomain` | Domain Model | `toDto()`：`null` → `NOT_APPLICABLE`（與五格同一個「不適用」）；其餘 `toFixed(2)` | US-01 |
| `BacktestRiskAdjustedReturnDto` | DTO | `sharpeRatio`、`sortinoRatio`、`calmarRatio`（`LocalizedTextVo`） | US-01 |

```ts
// toFixed 自帶負號：(-0.5).toFixed(2) === '-0.50'；0 → '0.00'（0 不是不適用）
ratio === null ? NOT_APPLICABLE : new UntranslatedTextVo(ratio.toFixed(RATIO_FRACTION_DIGITS))
```

`NOT_APPLICABLE` 與 `RATIO_FRACTION_DIGITS` 若要與五格共用，搬成兩個 model 都 import 的常數即可；
不要讓新 model 依賴 `BacktestTradeStatisticsDomain`。

---

## 4. Modified Components

| Component | Change |
| :--- | :--- |
| `toBacktest` / `toContractBacktest` | 多傳 `riskAdjustedReturnOf(wire.summary)`；`inSample`／`validation` 已遞迴經同一函式，三段自動帶上 |
| `BacktestDomain.toSummaryDto` | 多一個參數；三段、合約、回測輪次都走這裡 |
| `BacktestSummaryCard.vue` | `v-if="summary.riskAdjustedReturn"` 包住三格與說明；說明**無條件**顯示於該組內（三格全不適用也顯示） |

---

## 5. Component Relationships

```mermaid
flowchart LR
    Wire[backtest-result-wire] --> Ent[Backtest.riskAdjustedReturn]
    Ent --> BD[BacktestDomain.toSummaryDto]
    BD --> RAR[BacktestRiskAdjustedReturnDomain] --> Dto[BacktestRiskAdjustedReturnDto]
    Dto --> Card[BacktestSummaryCard]
    Card --> Sections[BacktestResultSections / BacktestRunDetailDialog]
```

---

## 6. Extensibility & Handoff Notes

- **Next likely:** 買進持有對照（另一切片）多幾格——另開自己的 entity／domain／DTO 與卡片一組，照同一條路。
- **再一個風險指標：** 三個類別各加一格、卡片加一列、兩個 locale 加一個標籤。
- **Do not:** 在網頁從 `equityCurve` 計算任何指標（曲線在網頁端也被取樣過）。

---

## 7. Traceability

| PRD Scenario | Fulfilled by |
| :--- | :--- |
| US-01 數字寫到兩位小數 / 負值照寫負號 / 零是真的數字 | `BacktestRiskAdjustedReturnDomain.toDto` |
| US-01 算不出來寫不適用 | 同上（`null` → `NOT_APPLICABLE`） |
| US-01 三格下方的讀法說明 | `BacktestSummaryCard` + 兩個 locale |
| US-01 三格全是不適用時說明照樣顯示 | `BacktestSummaryCard`（說明無條件顯示） |
| US-02 三段各有自己的三格 | wire 遞迴 + `BacktestDomain.toSummaryDto` 每段一次 |
| US-02 合約重演也有 | `toContractBacktest` 的 `riskAdjustedReturnOf` |
| US-02 從回測輪次打開也有 | 回測輪次詳情走同一個 wire 與卡片 |
| US-02 舊的回測輪次寫不適用 | `riskAdjustedReturnOf` 缺欄位 → `null` |

---

## 8. Risks & Open Decisions

- 交易服務對舊存檔重新送出時三格是 `null`，對未部署新版的交易服務則缺欄位——兩者都讀成不適用。
- Open for implementation: 無。
