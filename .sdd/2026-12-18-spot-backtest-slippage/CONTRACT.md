# Contract Traceability Matrix — 2026-12-18-spot-backtest-slippage（go-trading-frontend）

Contract: PRD.md
Design map: ARCH.md
Implementation: `git diff 0420cd99..HEAD`（`app/`）
Oracle: Acceptance Criteria（10 個 Scenario）＋ NFR（1 條）＝ 11 clauses。PRD 沒有 Section 4 Core Business Rules 條列。

Out of Scope（負面檢查清單）：成績單新格子、融資融券、組合回測、實盤對照畫面、機器人表單。

## Clauses

`Test audit` / `Code audit` 是 Claude 的影子判斷（在跑 Jev 之前記下、之後沒改）。`Jev test` / `Jev code` 是 Jev 的選擇與信心值。`Status` 與 `Route` 照 `jev_audit.py` 回傳的原樣抄錄。

| ID | Clause | Spec-expected (oracle) | Impl | Test | Test audit | Code audit | Jev test | Jev code | Status | Route |
|----|--------|------------------------|------|------|------------|------------|----------|----------|--------|-------|
| AC-1 | 現貨策略腳本重演看得到滑點：Given 打開現貨策略腳本的重演表單 When 看條件 Then 交易成本下面有「滑點（%）」，說明「留白就不計。每一次成交往不利的方向偏這麼多」 | 現貨腳本表單在交易成本下方有「滑點（%）」欄位，說明一字不差 | app/components/molecules/BacktestConditionFields.vue:409-423；app/locales/traditional-chinese/backtest.ts:24-25 | tests/components/organisms/StrategyScriptBacktestPaneContract.spec.ts:65-72 | shallow | produces-oracle | asserts-oracle 0.73 | produces-oracle 0.83 | ✅ conforms | escalate (disagree) |
| AC-2 | 現貨交易策略重演看得到同一格：Given 打開現貨交易策略的重演表單 When 看條件 Then 看得到同一格、同一句說明 | 現貨交易策略表單有同一格「滑點（%）」與同一句說明 | BacktestConditionFields.vue:409-423；app/components/organisms/TradingStrategyBacktestPane.vue:210,221 | tests/components/organisms/TradingStrategyBacktestPane.spec.ts:353-386 | shallow | produces-oracle | shallow 0.35 | produces-oracle 0.85 | 🟠 mis-asserted | escalate (low confidence) |
| AC-3 | 合約重演只有一格滑點：Given 打開合約重演表單 When 看條件 Then 只有一格滑點，位置與現貨相同 And 槓桿與交易模式仍在合約那一塊 | 合約表單恰有一格滑點、在交易成本之後；槓桿與交易模式仍在合約區塊 | BacktestConditionFields.vue:288-327（合約區塊只剩槓桿／交易模式）、409-423 | tests/components/organisms/TradingStrategyBacktestPaneContract.spec.ts:51-62 | shallow | produces-oracle | shallow 0.36 | produces-oracle 0.92 | 🟠 mis-asserted | escalate (low confidence) |
| AC-4 | 填了就送：Given 現貨重演，滑點填 0.05 When 執行回測 Then 送出的條件帶著滑點 0.05 | 送出的現貨重演條件帶滑點 0.05 | app/infrastructure/proxy/backtest-proxy.ts:82-86, 203, 284；StrategyScriptBacktestPane.vue:204；TradingStrategyBacktestPane.vue:155 | tests/infrastructure/proxy/backtest-proxy.spec.ts:262-291；StrategyScriptBacktestPane.spec.ts:698；TradingStrategyBacktestPane.spec.ts:354 | asserts-oracle | produces-oracle | asserts-oracle 0.93 | produces-oracle 0.95 | ✅ conforms | accept |
| AC-5 | 留白不送：Given 現貨重演，滑點留白 When 執行回測 Then 送出的條件沒有滑點，成績單與這一刀之前相同 | 送出的條件不含滑點（與本切片之前的請求相同） | backtest-proxy.ts:82-86；app/domain/models/domains/backtest-slippage-domain.ts:44-46 | backtest-proxy.spec.ts:273-280；StrategyScriptBacktestPane.spec.ts:709；TradingStrategyBacktestPane.spec.ts:377 | asserts-oracle | produces-oracle | asserts-oracle 0.76 | produces-oracle 0.95 | ✅ conforms | recheck (mid confidence) |
| AC-6 | 為負就地擋下：Given 現貨重演，滑點填 -1 When 執行回測 Then 不送出，滑點那一格旁邊顯示「滑點不得為負——負的滑點等於每一筆都成交得比市價好」 | 不送出；滑點格旁出現該句 | backtest-slippage-domain.ts:27-31；backtest-conditions-domain.ts:57-58；BacktestConditionFields.vue:414 | StrategyScriptBacktestPane.spec.ts:721-734；TradingStrategyBacktestPane.spec.ts:365-375；backtest-slippage-domain.spec.ts:32-40 | asserts-oracle | produces-oracle | asserts-oracle 0.97 | produces-oracle 0.92 | ✅ conforms | accept |
| AC-7 | 超過一百就地擋下：Given 現貨重演，滑點填 101 When 執行回測 Then 不送出，滑點那一格旁邊顯示「滑點不得超過 100%——那會讓賣出的成交價變成負數」 | 不送出；滑點格旁出現該句 | backtest-slippage-domain.ts:32-36 | StrategyScriptBacktestPane.spec.ts:721-734；backtest-slippage-domain.spec.ts:32-40 | asserts-oracle | produces-oracle | asserts-oracle 1.00 | produces-oracle 0.87 | ✅ conforms | accept |
| AC-8 | 正好一百送得出去：Given 現貨重演，滑點填 100 When 執行回測 Then 送出的條件帶著滑點 100 | 送出，且條件帶滑點 100 | backtest-slippage-domain.ts:32, 44-46；backtest-proxy.ts:82-86 | StrategyScriptBacktestPane.spec.ts:736-745；backtest-slippage-domain.spec.ts:20-30 | shallow | produces-oracle | asserts-oracle 0.57 | produces-oracle 0.77 | ✅ conforms | escalate (disagree) |
| AC-9 | 交易服務的拒絕落在那一格旁邊：Given 交易服務以滑點為由拒絕這一次現貨重演 When 結果回來 Then 它的原話顯示在滑點那一格旁邊 | 交易服務的原話出現在滑點格旁 | backtest-proxy.ts:144, 322-326；StrategyScriptBacktestPane.vue:98-102, 266；BacktestConditionFields.vue:414 | tests/infrastructure/proxy/backtest-proxy.spec.ts:293-301 | shallow | produces-oracle | shallow 0.87 | produces-oracle 0.92 | 🟠 mis-asserted | accept |
| AC-10 | 合約重演送出的條件不變：Given 合約重演，滑點填 0.05 When 執行回測 Then 送出的條件與這一刀之前完全相同 | 合約重演送出的條件與本切片前一致（滑點仍送、只送一次、槓桿與交易模式照舊） | backtest-proxy.ts:95-101, 176, 258 | tests/infrastructure/proxy/backtest-proxy-contract.spec.ts:103-159；StrategyScriptBacktestPaneContract.spec.ts:74-115；TradingStrategyBacktestPaneContract.spec.ts:78-95 | asserts-oracle | produces-oracle | asserts-oracle 0.33 | produces-oracle 0.32 | ✅ conforms | escalate (low confidence) |
| NFR-1 | 金額與百分點一律精確小數。 | 滑點百分點全程以精確小數處理，不經浮點 | backtest-slippage-domain.ts:1-47；backtest-proxy.ts:84；StrategyScriptBacktestPane.vue:204 | backtest-proxy.spec.ts:262-271；backtest-slippage-domain.spec.ts:20-30 | asserts-oracle | produces-oracle | asserts-oracle 0.52 | produces-oracle 0.84 | ✅ conforms | escalate (low confidence) |

### Notes

- **AC-1 / AC-2**（影子：shallow）：沒有任何測試斷言標籤「滑點（%）」或說明句（`grep` tests/ 找不到 `滑點（%）`、`留白就不計。每一次`、`slippageHint`）。現有測試只確認 `backtest-slippage-input` 存在且可輸入（StrategyScriptBacktestPaneContract.spec.ts:70、TradingStrategyBacktestPane.spec.ts:357），也沒有斷言它在交易成本「下面」。Jev 在 AC-1 判 asserts-oracle 0.73，與影子不一致 → escalate。
- **AC-3**：唯一在合約模式下看滑點格的測試是 TradingStrategyBacktestPaneContract.spec.ts:58 的 `find(...).exists()`——有兩格也會過；沒有斷言「只有一格」或位置。StrategyScriptBacktestPaneContract.spec.ts:70 的 `toHaveLength(1)` 是**現貨**模式。
- **AC-5**（recheck）：重讀 backtest-proxy.ts:82-86 與 backtest-slippage-domain.ts:44-46：0 → `isSet=false` → `{}`；跑了對應測試 `backtest-proxy.spec.ts -t '留白的滑點'` → 1 passed。
- **AC-8**（影子：shallow）：pane 測試（StrategyScriptBacktestPane.spec.ts:744）只斷言 `submitBacktest` 被呼叫，不斷言帶的是 100；domain 測試斷言 100 通過驗證且 `isSet=true`，但沒有任何測試讓 100 走到送出的條件上。Jev 判 asserts-oracle 0.57 → disagree，escalate。
- **AC-9**：proxy 測試只斷言 `field === 'slippage'`，沒斷言原話（`localizedMessage`）被保留，也沒有任何 pane 測試讓交易服務的滑點拒絕顯示在滑點那一格旁邊（對照：槓桿有 StrategyScriptBacktestPaneContract.spec.ts:131-144 這樣的測試）。
- **AC-10**：程式碼路徑一致——合約 body = `scriptReplayBody`/`tradingStrategyReplayBody`（含 `slippageBody`）＋ `contractTermsBody`（只剩 leverage、tradingMode），鍵名與字串值與之前相同。測試用 `objectContaining` 斷言 `slippagePercentage: '0.1'`，並以留白案例斷言不含該鍵；Jev 兩邊信心都偏低（0.33／0.32）→ escalate。
- **NFR-1**：Jev 信心 0.52 → escalate；程式全程 `decimal.js`，送出用 `Decimal.toString()`。

## Orphans (code with no clause)

| Code | Description | Verdict |
|------|-------------|---------|
| app/domain/models/domains/backtest-slippage-domain.ts:24-26 | 非數字擋下「滑點請填一個數字」——PRD 沒有這個 Scenario；這條是從 `ContractBacktestTermsDomain` 原封搬過來的既有行為，現在現貨也適用 | undocumented（既有行為搬家，非 Out of Scope） |
| app/domain/models/domains/backtest-slippage-domain.ts:44-46 | `isSet` 由舊的 `!isZero()` 改為 `greaterThan(0)`；因驗證先擋負數，可觀察行為不變 | undocumented（實作細節，無業務差異） |

沒有發現實作任何 Out of Scope 項目（成績單、融資融券、組合回測、實盤對照、機器人表單均未改動）。

## Summary

- Conforms: 8/11 clauses ✅ (73%) — AC-1, AC-4, AC-5, AC-6, AC-7, AC-8, AC-10, NFR-1（AC-1、AC-8 的 conforms 來自 Jev，影子判 shallow，見 Needs James）
- Violations: 無
- Mis-asserted: AC-2, AC-3, AC-9
- Partial: 無
- Gaps: 無
- Unclear: 無
- Orphans: 2（皆 undocumented，無 Out of Scope 違規）
- Jev: ran on 11 clauses
- Needs James:
  - AC-1 — disagree（影子 shallow vs Jev asserts-oracle 0.73；沒有測試斷言標籤與說明句）
  - AC-2 — low confidence（mis-asserted；標籤／說明未被斷言）
  - AC-3 — low confidence（mis-asserted；合約模式只用 `exists()`，沒斷言只有一格）
  - AC-8 — disagree（影子 shallow vs Jev asserts-oracle 0.57；pane 測試不斷言送出的值是 100）
  - AC-10 — low confidence（兩邊 Jev 信心約 0.33）
  - NFR-1 — low confidence（Jev 測試信心 0.52）

**Ceiling**：這是靜態一致性稽核——依 PRD 的預期結果判讀測試斷言與程式路徑，不執行自創的情境，也不以整個測試套件的紅綠為依據（只為 AC-5 跑過一個對應測試作佐證）。

## Re-run after fix

Tests strengthened (production code unchanged), then Jev re-run on the five weak or disputed clauses:

| ID | Fix | Jev test | Jev code | Status | Route |
|----|-----|----------|----------|--------|-------|
| AC-1 | `StrategyScriptBacktestPane.spec.ts:698` asserts exactly one slippage input plus the label 「滑點（%）」 and the hint | asserts-oracle 0.77 | produces-oracle 0.65 | ✅ conforms | recheck (mid confidence) |
| AC-2 | `TradingStrategyBacktestPane.spec.ts:354` asserts the same label and hint, word for word with the script pane | asserts-oracle 0.87 | produces-oracle 0.83 | ✅ conforms | recheck (mid confidence; the first re-run with only the label test in view said shallow 0.32) |
| AC-3 | contract panes assert `findAll(...)` has length 1 (`TradingStrategyBacktestPaneContract.spec.ts:58`, `IndicatorCalculationPanelContract.spec.ts:103`) | asserts-oracle 0.99 | produces-oracle 0.91 | ✅ conforms | accept |
| AC-8 | `StrategyScriptBacktestPane.spec.ts:745` asserts the submitted request carries 100 | asserts-oracle 0.99 | produces-oracle 0.85 | ✅ conforms | accept |
| AC-9 | `TradingStrategyBacktestPane.spec.ts:363` shows a trading-service slippage refusal under the slippage field; proxy test also pins the message | asserts-oracle 0.96 | produces-oracle 0.87 | ✅ conforms | accept |

After the fix: **11/11 conform**. Still open for a human look (low Jev confidence, not failures): AC-10 (contract request unchanged), NFR-1 (exact decimals).
