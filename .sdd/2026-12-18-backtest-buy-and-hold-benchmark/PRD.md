# Product Requirements Document (PRD) — 買進持有對照（網頁）

**Status:** Draft · **Version:** v1.0 · **Owner:** James Hsueh

---

## 1. Background & Goal

- **Problem Statement:** 後端的成績單多了買進持有報酬率、買進持有最大回撤、超額報酬三個數字，畫面還讀不出來；
  使用者仍只看得到策略自己的報酬，分不出那是進出時機還是行情本身。
- **Expected Outcome:**
  - 每一張成績單（整段、調參段、驗證段）多三格，放在總報酬率與最大回撤旁邊。
  - 超額報酬帶正負號、以百分點表示、賺綠賠紅；另外兩格不上色。
  - 三格旁邊一句說明對照線怎麼來。
  - 舊成績單沒有這三個數字時三格都不出現。
- **Out of Scope:** 對照線的折線；挑對照標的或關掉對照；對照線的其他指標；表單變動。

---

## 2. User Personas

- **Primary Role:** 已登入的使用者。
- **Usage Context:** 桌面瀏覽器為主，手機直立也要可讀；跑完回測後讀成績單、比較策略。

---

## 3. User Stories & Acceptance Criteria

### US-01 — [P0] 成績單並排看得到策略與抱著

**As a** 使用者, **I want** 成績單上看到同期買進持有的報酬與我多賺或少賺幾個百分點,
**so that** 我第一眼就知道策略有沒有贏過什麼都不做。

```gherkin
Scenario: 策略輸給買進持有
  Given 成績單的總報酬率 +15%、買進持有報酬率 +20%、超額報酬 −5 個百分點
  When 打開成績單
  Then 買進持有報酬率顯示 +20%，不上色
  And 超額報酬顯示 −5 個百分點，紅色

Scenario: 策略贏過買進持有
  Given 成績單的超額報酬 +22 個百分點
  When 打開成績單
  Then 超額報酬顯示 +22 個百分點，綠色

Scenario: 平手
  Given 成績單的超額報酬 0 個百分點
  When 打開成績單
  Then 超額報酬顯示 0 個百分點，不上色

Scenario: 買進持有最大回撤
  Given 成績單的買進持有最大回撤 20%
  When 打開成績單
  Then 買進持有最大回撤顯示 20%，不上色

Scenario: 說明對照線怎麼來
  When 打開帶著買進持有對照的成績單
  Then 三格旁邊寫著「同期第一個成交時刻全押買進、抱到最後；付同樣的進場成本與滑點；合約以一倍做多、不計資金費率」
```

### US-02 — [P0] 每一張成績單都有

**As a** 使用者, **I want** 調參段與驗證段也看得到各自的對照,
**so that** 我能判斷策略在沒看過的行情裡有沒有贏過抱著。

```gherkin
Scenario: 給了驗證起點
  Given 一筆給了驗證起點的完成回測
  When 打開成績單
  Then 整段、調參段、驗證段三張成績單各自顯示買進持有報酬率、買進持有最大回撤、超額報酬

Scenario: 三個回測區塊一致
  Given 現貨策略腳本、交易策略、合約策略腳本各一筆完成回測
  When 分別打開成績單
  Then 三者都顯示那三格
```

### US-03 — [P0] 舊成績單不顯示

**As a** 使用者, **I want** 以前的成績單不出現假的對照數字,
**so that** 我不會把「沒有算」讀成「抱著沒賺沒賠」。

```gherkin
Scenario: 這一刀之前完成的回測
  Given 一筆成績單沒有買進持有數字的完成回測
  When 從回測紀錄點開
  Then 買進持有報酬率、買進持有最大回撤、超額報酬三格都不出現
  And 其餘成績單內容與之前一致
```

---

## 4. Business Flow & Logic

- **Core Business Rules:**
  - 三個數字照後端給的顯示，畫面不自己算。
  - 超額報酬：正 → 綠、負 → 紅、零 → 不上色；帶正負號、單位是百分點。
  - 買進持有報酬率與買進持有最大回撤不上色，寫法與總報酬率、最大回撤一致。
  - 三個數字要嘛一起有、要嘛一起沒有；沒有就三格都不出現。
- **Edge Cases:** 舊成績單（三個都沒有）→ 不顯示；中英文兩種語言都要有標籤與說明。

---

## 5. UI/UX Design & Interaction

- 三格放在成績單的總報酬率與最大回撤旁邊，沿用成績單既有的格子樣式；說明是一行小字，不開彈窗。
- 標籤：買進持有報酬率／Buy & hold return、買進持有最大回撤／Buy & hold max drawdown、超額報酬／Excess return。
- 沒有新的載入、空白或錯誤狀態。

---

## 6. Non-Functional Requirements

- **相容性：** 舊成績單照常打開、不報錯。
- **Performance / Security / Analytics：** N/A。

---

## 7. Dependencies & Risks

- **Dependencies:** 後端同名切片 `2026-12-18-backtest-buy-and-hold-benchmark` 先合併；後端的 `2026-12-18-backtest-risk-adjusted-returns` 在它之前。
- **Known Risks:** 使用者可能把對照線當成大盤——說明那一行就是為了擋這件事。

---

## 8. Appendix

- `2026-09-20-backtest-transaction-costs`（「沒有就不顯示」的成績單格子）
- `2026-10-10-background-backtest-runs`（回測紀錄點開的成績單）
