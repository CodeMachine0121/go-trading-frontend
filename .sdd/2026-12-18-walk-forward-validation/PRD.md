# Product Requirements Document (PRD) — 滾動驗證（網頁）

**Status:** Finalized
**Version:** v1.0
**Owner:** James Hsueh
**Stakeholders:** Engineering

---

## 1. Background & Goal (Why & Goal)

- **Problem Statement:** 交易服務新增滾動驗證；操作台沒有地方送出它，也沒有畫面看每窗格結果與滾動驗證效率。
- **Expected Outcome:**
  - 參數掃描表單多一個滾動驗證選項，填長度時先顯示窗格數與試算次數。
  - 完成的滾動驗證點開是兩個總結數字加一張每窗格表格。
- **Out of Scope:** 每窗格的交易明細與權益曲線、圖表化窗格結果、投資組合回測、錨定窗格。

---

## 2. User Personas

- **Primary Role(s):** 已登入的使用者。
- **Usage Context:** 桌面瀏覽器為主，手機直立時表格可橫向捲動。

---

## 3. User Stories & Acceptance Criteria

### US-01 — [priority: P0] 送出滾動驗證
**As a** 使用者, **I want** 在掃描表單上打開滾動驗證、填兩段長度就送出, **so that** 不必學另一張表單。

```gherkin
Scenario: 打開滾動驗證多三格、驗證起點隱藏
  Given 在參數掃描表單上
  When 打開滾動驗證
  Then 多出調參段天數、驗證段天數、選優指標三格，選優指標預設總報酬率
  And 驗證起點那一格不見

Scenario: 填好長度先顯示窗格數
  Given 期間 2025-01-01 到 2025-12-31、每次掃描 4 格
  When 填調參段 180 天、驗證段 30 天
  Then 顯示「6 個窗格、試算 24 次」

Scenario: 放不下任何窗格
  Given 期間 200 天
  When 填調參段 180 天、驗證段 30 天
  Then 標出「這段期間放不下任何一個窗格」
  And 送出鍵不可按

Scenario: 超過窗格上限
  When 填的長度切出 25 個窗格
  Then 標出「最多 24 個窗格」
  And 送出鍵不可按

Scenario: 送出後列表多一筆
  Given 表單合法
  When 按送出
  Then 顯示「已送出，輪次 #N」
  And 「我的回測」最上面多一筆，標明是滾動驗證

Scenario: 交易服務拒絕原話呈現
  Given 交易服務拒絕「試算最多 100 次、這次是 125 次」
  When 按送出
  Then 表單上顯示那句話
```

### US-02 — [priority: P0] 看結果
**As a** 使用者, **I want** 一眼看到滾動驗證效率、合計報酬率與每窗格挑了什麼, **so that** 判斷定期重新調參站不站得住。

```gherkin
Scenario: 完成的滾動驗證
  Given 一筆完成的滾動驗證，6 個窗格，效率 0.5、合計 +4.5%
  When 點開它
  Then 最上面顯示滾動驗證效率 0.5、驗證段合計報酬率 +4.5%
  And 下面一張 6 列的表格，每列有調參段起訖、驗證段起訖、挑中的旋鈕值、調參段選優數字、驗證段報酬率、最大回撤、勝率、開倉次數

Scenario: 效率無法計算
  Given 效率無法計算
  When 點開它
  Then 效率寫「無法計算」，並附「調參段平均沒賺」

Scenario: 沒有可選旋鈕值的窗格
  Given 窗格 3 沒有可選的旋鈕值
  When 點開它
  Then 窗格 3 那一列寫「沒有可選的旋鈕值」，其他欄位顯示 —

Scenario: 虧損的驗證段
  Given 窗格 2 驗證段報酬率 −5%
  When 點開它
  Then −5% 以虧損顏色顯示

Scenario: 列表上的摘要
  Given 一筆完成的滾動驗證，6 個窗格，效率 0.5
  When 看「我的回測」列表
  Then 那一筆標明滾動驗證，顯示 6 個窗格、效率 0.5
```

---

## 4. Business Flow & Logic

- 表單上的窗格數試算照交易服務的切法：第 k 格驗證段終點 = 起點 + 調參段 + k × 驗證段，不超過期間終點；試算次數 = 窗格數 × 每次掃描的格數。只是提示，最終以交易服務為準。
- 輪次狀態、進度、取消、列表自動更新照既有回測列表。

---

## 5. UI/UX Design & Interaction

- 表單：沿用參數掃描表單；滾動驗證是一個開關。
- 結果：兩張摘要卡＋一張表格，手機直立表格橫向捲動。
- 空、載入、失敗狀態照既有回測輪次畫面。

---

## 6. Non-Functional Requirements

- **Compatibility:** 不影響既有回測與參數掃描表單的行為。
- **Display language:** 新字串照既有顯示語言機制提供。

---

## 7. Dependencies & Risks

- 交易服務的滾動驗證與網頁的參數掃描須先上線。

---

## 8. Appendix

- `go-trading/.sdd/2026-12-18-walk-forward-validation/`
