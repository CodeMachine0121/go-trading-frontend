# Product Requirements Document (PRD)

**功能名稱**：現貨回測的滑點（畫面）
**切片**：`2026-12-18-spot-backtest-slippage`
**對應切片**：`go-trading` 與 `go-trading-mcp` 的同名切片
**狀態**：Draft
**來源共識**：[BRIEF.md](BRIEF.md)

---

## 1. Background & Goal (Why & Goal)

- **Problem Statement**：交易服務的現貨重演現在收滑點，網頁的現貨重演表單卻沒有那一格（只有合約有）。
- **Expected Outcome**：兩張重演表單在現貨與合約都問**同一格**滑點，留白即不計、擋法與句子與交易服務一字不差。
- **Out of Scope**：成績單新格子、融資融券、組合回測、實盤對照畫面、機器人表單。

## 2. User Personas

- **策略調校者**（唯一使用者）：在網頁上一圈一圈地跑重演、讀成績單、調整。

## 3. User Stories & Acceptance Criteria

### US-01 — 現貨重演表單問得出滑點 [priority: P1]

**As a** 策略調校者，**I want** 現貨重演也能填滑點，**so that** 現貨與合約的成績單用同一把尺。

```gherkin
Scenario: 現貨策略腳本重演看得到滑點
  Given 打開現貨策略腳本的重演表單
  When 看條件
  Then 交易成本下面有「滑點（%）」，說明「留白就不計。每一次成交往不利的方向偏這麼多」

Scenario: 現貨交易策略重演看得到同一格
  Given 打開現貨交易策略的重演表單
  When 看條件
  Then 看得到同一格、同一句說明

Scenario: 合約重演只有一格滑點
  Given 打開合約重演表單
  When 看條件
  Then 只有一格滑點，位置與現貨相同
  And 槓桿與交易模式仍在合約那一塊

Scenario: 填了就送
  Given 現貨重演，滑點填 0.05
  When 執行回測
  Then 送出的條件帶著滑點 0.05

Scenario: 留白不送
  Given 現貨重演，滑點留白
  When 執行回測
  Then 送出的條件沒有滑點，成績單與這一刀之前相同

Scenario: 為負就地擋下
  Given 現貨重演，滑點填 -1
  When 執行回測
  Then 不送出，滑點那一格旁邊顯示「滑點不得為負——負的滑點等於每一筆都成交得比市價好」

Scenario: 超過一百就地擋下
  Given 現貨重演，滑點填 101
  When 執行回測
  Then 不送出，滑點那一格旁邊顯示「滑點不得超過 100%——那會讓賣出的成交價變成負數」

Scenario: 正好一百送得出去
  Given 現貨重演，滑點填 100
  When 執行回測
  Then 送出的條件帶著滑點 100

Scenario: 交易服務的拒絕落在那一格旁邊
  Given 交易服務以滑點為由拒絕這一次現貨重演
  When 結果回來
  Then 它的原話顯示在滑點那一格旁邊

Scenario: 合約重演送出的條件不變
  Given 合約重演，滑點填 0.05
  When 執行回測
  Then 送出的條件與這一刀之前完全相同
```

## 4. Business Flow & Logic

表單 → 驗證（共有條件，含滑點）→ 送出（留白的不上線）→ 成績單照舊顯示。

## 5. UI/UX Design & Interaction

- 「滑點（%）」一格、數字輸入，緊接在交易成本那一組之後；說明沿用今天合約那一句。
- 錯誤說明在那一格旁邊。

## 6. Non-Functional Requirements

- 金額與百分點一律精確小數。

## 7. Dependencies & Risks

- **依賴**：交易服務的同名切片先上線；否則現貨重演會忽略這一格（不報錯、成績單不計滑點）。

## 8. Appendix

- 決策紀錄：[BRIEF.md](BRIEF.md) 的「Decisions & assumptions」。
