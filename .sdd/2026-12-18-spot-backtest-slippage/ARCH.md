# 現貨回測的滑點（畫面）— Architecture Design

**切片**：`2026-12-18-spot-backtest-slippage`
**規格來源**：[PRD.md](PRD.md)（Acceptance Criteria 為 oracle）
**共識來源**：[BRIEF.md](BRIEF.md)
**範本切片**：`2026-09-20-backtest-transaction-costs`

---

## 1. Design Goal & Guiding Principle

**一句話**：滑點從「合約多問的那幾格」（`ContractBacktestTermsDomain`）搬進「兩種重演共有的條件」
（`BacktestConditionsDomain`），由一個新的 `BacktestSlippageDomain` 驗證；畫面一個數字都不算。

**兩個支配這一刀的決定**

- **搬，不複製。** 擋法與句子原封從 `ContractBacktestTermsDomain` 移到 `BacktestSlippageDomain`，
  前者只剩槓桿與交易模式。合約與現貨因此**只有一份**滑點規則、一格輸入、一處送出——
  與交易服務那一側「滑點是共有條件」的形狀相同。
- **照交易成本那一刀的路走**：一個驗證用的 Domain Model（附 `isSet`）、`BacktestConditionsDomain` 多問一組、
  共用元件 `BacktestConditionFields.vue` 裡的欄位、proxy 的「留白的不上線」。

---

## 2. Change Scope

路徑前綴：`app/`。

| 檔案 | Action | 改什麼 |
|:---|:---|:---|
| `domain/models/domains/backtest-slippage-domain.ts` | **Add** | `BacktestSlippageDomain`：`validate()`（非數字／為負／超過 100 → 指向 `slippage` 的 `BacktestFieldError`，句子照抄）＋ `isSet` |
| `domain/models/domains/backtest-conditions-domain.ts` | **Modify** | `validate()` 在交易成本之後多問一組滑點 |
| `domain/models/dto/backtest-request-dto.ts` | **Modify** | 建構子在 `exitCostPercentage` 之後多 `slippagePercentage: Decimal` |
| `domain/models/dto/trading-strategy-backtest-request-dto.ts` | **Modify** | 同上 |
| `domain/models/domains/backtest-request-domain.ts` | **Modify** | 多 `readonly slippagePercentage` |
| `domain/models/domains/trading-strategy-backtest-request-domain.ts` | **Modify** | 多 `readonly slippagePercentage` |
| `domain/models/dto/contract-backtest-terms-dto.ts` | **Modify** | 刪掉 `slippagePercentage` |
| `domain/models/domains/contract-backtest-terms-domain.ts` | **Modify** | 刪掉滑點的擋法、欄位與 `slippageIsSet` |
| `infrastructure/proxy/backtest-proxy.ts` | **Modify** | `scriptReplayBody`、`tradingStrategyReplayBody` 多 `...slippageBody(...)`（`isSet` 才送 `slippagePercentage`）；`contractTermsBody` 刪掉滑點；`tradingStrategyReplayBody` 那句「滑點不在這一份裡」的註解改掉 |
| `components/molecules/BacktestConditionFields.vue` | **Modify** | 滑點那個 `FormField` 從 `<template v-if="replaysOnContractAccount">` 搬到交易成本那組之後；`slippageError` 與 `v-model:slippagePercentage` 不變 |
| `components/organisms/StrategyScriptBacktestPane.vue` | **Modify** | `buildRequest` 多傳 `slippagePercentage`；`ContractBacktestTermsDto` 少傳一個 |
| `components/organisms/TradingStrategyBacktestPane.vue` | **Modify** | 同上 |
| 對應的測試 | **Modify / Add** | 只依 PRD 的行為：現貨也送、留白不送、三種擋法、合約送出不變 |

### 一個字都不改

| 元件 | 為什麼 |
|:---|:---|
| 錯誤欄位對照（proxy 的 `slippage: 'slippage'`） | 交易服務的欄位名不變，現貨也指向它 |
| `locales/*/backtest.ts` 的 `slippage`、`slippageHint` | 句子本來就沒有說「合約」 |
| 成績單相關的 DTO、Domain、元件 | 交易服務沒有新數字 |
| `ExitDistanceDomain`、`TransactionCostRateDomain` | 規則與句子不同，不併（交易成本那一刀的 ARCH 決定一） |

---

## 3. New Classes / Modules

| Name | Kind | Responsibility | Collaborators | Satisfies |
|:---|:---|:---|:---|:---|
| `BacktestSlippageDomain` | Domain Model | 一格滑點講不講得通、有沒有設 | `BacktestFieldError`、`LocalizedTextVo` | US-01 為負／超過一百／正好一百、填了就送、留白不送 |

---

## 4. Traceability

| PRD Scenario | Fulfilled by |
|:---|:---|
| 現貨策略腳本重演看得到滑點 | `BacktestConditionFields.vue`（搬出合約區塊） |
| 現貨交易策略重演看得到同一格 | 同一個共用元件 |
| 合約重演只有一格滑點 | `BacktestConditionFields.vue` 合約區塊不再有滑點 |
| 填了就送 / 留白不送 | `BacktestSlippageDomain.isSet` ＋ proxy `slippageBody` |
| 為負／超過一百就地擋下、正好一百送得出去 | `BacktestSlippageDomain.validate` via `BacktestConditionsDomain` |
| 交易服務的拒絕落在那一格旁邊 | 既有 `slippage` 欄位對照 ＋ 兩個 pane 的 `fieldMessage('slippage')` |
| 合約重演送出的條件不變 | `scriptReplayBody` / `tradingStrategyReplayBody` 已含滑點，`contractTermsBody` 不再重複送 |

---

## 5. Extensibility & Handoff Notes

- 交易服務若日後再把某個合約格改成共有（例如融資融券的借券費），照這一刀的搬法：
  從 `ContractBacktestTermsDomain` 搬到一個 `BacktestXxxDomain`，由 `BacktestConditionsDomain` 問。
- 成績單若加「累計滑點」：比照累計成本那一格（`string | null`，`null` 即不顯示）。

## 6. Risks & Open Decisions

- **建構子多一個必填參數**：`BacktestRequestDto` / `TradingStrategyBacktestRequestDto` 的每一個 `new` 都要補（兩個 pane 與測試）。
  漏補會編譯失敗，不會安靜出錯。
- **詞彙表**：「合約重演」「合約回測條件」「回測條件」三列寫著滑點是合約多問的。本切片依指示**不改** UL-MAP（沒有新詞）；
  實作時要更新的話：滑點移到「回測條件」那一組、程式名稱補 `BacktestSlippageDomain`。
- **Open decisions**：無。
