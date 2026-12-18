# Product Requirements Document (PRD)

**Status:** Draft · **Version:** v1.0 · **Owner:** James Hsueh
**來源共識**：[BRIEF.md](BRIEF.md)　**交易服務端**：`go-trading` 同名切片

---

## 1. Background & Goal

- **Problem Statement:** 交易服務的成績單多了夏普比率、索提諾比率、卡瑪比率；網頁的成績單看不到它們。
- **Expected Outcome:** 每一張成績單都顯示這三格（兩位小數，算不出來寫「不適用」），附一行讀法說明。
- **Out of Scope:** 網頁計算或補算；買進持有對照；回測輪次清單摘要；圖表、排序、篩選。

---

## 2. User Personas

- **Primary Role:** 策略調校者（James 本人）。
- **Usage Context:** 在桌面瀏覽器並排看幾次重演的結果，判斷哪一支策略扣掉起伏之後比較好。

---

## 3. User Stories & Acceptance Criteria

### US-01 — 成績單顯示三格 [P0]
**As a** 策略調校者，**I want** 成績單上看得到夏普比率、索提諾比率、卡瑪比率，**so that** 我能用同一把尺比較起伏不同的策略。

```gherkin
Scenario: 數字寫到兩位小數
  Given 交易服務回報夏普比率 1.23456
  When 看成績單
  Then 夏普比率寫「1.23」

Scenario: 負值照寫負號
  Given 交易服務回報夏普比率 −0.5
  When 看成績單
  Then 夏普比率寫「-0.50」

Scenario: 零是真的數字
  Given 交易服務回報卡瑪比率 0
  When 看成績單
  Then 卡瑪比率寫「0.00」

Scenario: 算不出來寫不適用
  Given 交易服務回報索提諾比率不適用
  When 看成績單
  Then 索提諾比率寫「不適用」

Scenario: 三格下方的讀法說明
  Given 任何一張成績單
  When 看三格下方
  Then 說明寫出以每日報酬計算、台股一年 252 天、加密貨幣 365 天年化、無風險利率 0
  And 說明寫出期間很短時年化數字不穩定

Scenario: 三格全是不適用時說明照樣顯示
  Given 一張三格全是不適用的成績單
  When 看三格下方
  Then 讀法說明照樣顯示
```

### US-02 — 每一張成績單都有 [P0]
**As a** 策略調校者，**I want** 驗證段、調參段、整段與合約重演、回測輪次裡的成績單都有這三格，**so that** 我能只拿驗證段判斷策略。

```gherkin
Scenario: 三段各有自己的三格
  Given 一次有驗證起點的重演，驗證段夏普比率 0.8、整段夏普比率 1.5
  When 看結果
  Then 驗證段的成績單夏普比率寫「0.80」
  And 整段的成績單夏普比率寫「1.50」

Scenario: 合約重演也有
  Given 一次合約重演，交易服務回報卡瑪比率 2.5
  When 看結果
  Then 成績單的卡瑪比率寫「2.50」

Scenario: 從回測輪次打開也有
  Given 一筆完成的回測輪次，夏普比率 1.1
  When 打開它的成績單
  Then 夏普比率寫「1.10」

Scenario: 舊的回測輪次寫不適用
  Given 一筆比這一刀早完成、交易服務沒有回報這三格的回測輪次
  When 打開它的成績單
  Then 夏普比率、索提諾比率、卡瑪比率都寫「不適用」
  And 其他數字照舊
```

---

## 4. Business Flow & Logic

- 網頁只顯示交易服務給的數字；不計算。
- **Core Business Rules:** 兩位小數；不適用寫「不適用」；交易服務沒回報視同不適用。
- **Edge Cases:** 舊回測輪次 → 不適用；負值 → 負號；零 → 0.00。

---

## 5. UI/UX Design & Interaction

- 三格接在五格交易統計之後，標籤：夏普比率／索提諾比率／卡瑪比率（英文 Sharpe ratio／Sortino ratio／Calmar ratio）。
- 下方一行說明，與五格的說明同樣式。
- 沒有載入中、空狀態的新變化（跟著成績單一起出現）。

---

## 6. Non-Functional Requirements

- 中英雙語。
- 不多打任何一次請求。

---

## 7. Dependencies & Risks

- **依賴：** 交易服務 `go-trading` 同名切片。比它早的交易服務不回報三格，網頁寫「不適用」，不會出錯。

---

## 8. Appendix

新增業務詞彙（補進 `.sdd/UL-MAP.md`）：**風險調整後報酬**（夏普比率、索提諾比率、卡瑪比率）。
