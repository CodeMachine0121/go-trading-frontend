# Product Requirements Document (PRD) — 參數掃描（網頁）

**Status:** Finalized
**Version:** v1.0
**Owner:** James Hsueh
**Stakeholders:** Engineering, Design

---

## 1. Background & Goal (Why & Goal)

- **Problem Statement:** 交易服務能一次掃一到兩個參數、交回結果矩陣，但操作台只能送一組參數，也沒有地方看矩陣。
- **Expected Outcome:**
  - 既有回測區塊可展開「參數掃描」，加一到兩個掃描軸，即時顯示格數。
  - 回測紀錄列表看得出參數掃描與格數。
  - 完成的參數掃描在明細裡畫成熱度圖，可選數字、可切調參段與驗證段。
- **Out of Scope:** 標最佳、圈高原、展開一格、一鍵套用、三軸以上、匯出。

---

## 2. User Personas

- **Primary Role(s):** 已登入的使用者。
- **Usage Context:** 桌面瀏覽器為主；手機上熱度圖可橫向捲動。

---

## 3. User Stories & Acceptance Criteria

### US-01 — [priority: P0] 在回測區塊加上掃描軸
**As a** 使用者, **I want** 在填好的回測上加一到兩個掃描軸送出, **so that** 一次看到附近參數的結果。

```gherkin
Scenario: 填好兩軸顯示格數
  Given 我在策略腳本回測區塊展開參數掃描
  When 我加「均線週期」起點 10、終點 30、間距 10，再加止損距離列出 1、2
  Then 畫面顯示「共 6 格」
  And 送出按鈕寫「送出參數掃描」

Scenario: 沒有軸時與今天相同
  Given 參數掃描沒有任何軸
  When 我送出回測
  Then 按鈕寫「送出回測」，送出的內容與今天相同

Scenario: 送出後插進回測紀錄
  Given 兩軸已填好
  When 我按「送出參數掃描」
  Then 回測紀錄最上面多一筆「參數掃描 · 均線週期 × 止損距離 · 6 格」

Scenario: 起點大於終點不送出
  When 我把某一軸填成起點 30、終點 10 並按送出
  Then 沒有送出，那一軸標示「起點不能大於終點」

Scenario: 間距不是正數不送出
  When 我把某一軸間距填 0 並按送出
  Then 沒有送出，那一軸標示「間距要大於零」

Scenario: 兩軸同一個參數不送出
  When 我兩軸都選止損距離並按送出
  Then 沒有送出，標示「兩軸不能是同一個參數」

Scenario: 交易服務的拒絕原話顯示
  Given 交易服務以「上限 100 格、這次 110 格」拒絕
  When 我送出參數掃描
  Then 畫面顯示「上限 100 格、這次 110 格」

Scenario: 最多兩軸
  Given 我已加兩軸
  Then 「加一軸」不能按

Scenario: 現貨沒有槓桿與滑價可選
  Given 我在現貨策略腳本回測
  When 我打開掃描軸的參數選單
  Then 選單裡沒有槓桿與滑價

Scenario: 交易策略的腳本參數寫明信號來源
  Given 交易策略有信號來源「趨勢」宣告了「均線週期」
  When 我打開掃描軸的參數選單
  Then 有一項「趨勢 · 均線週期」

Scenario: 被掃的欄位標示由掃描決定
  Given 我選了止損距離當掃描軸
  Then 原本的止損距離那一格標示「由參數掃描決定」
```

### US-02 — [priority: P0] 回測紀錄看得出參數掃描
**As a** 使用者, **I want** 列表上一眼分出參數掃描, **so that** 不會把它當成一次普通回測。

```gherkin
Scenario: 列表的參數掃描
  Given 一筆完成的 6 格參數掃描
  When 我看回測紀錄
  Then 那一筆寫「參數掃描 · 均線週期 × 止損距離 · 6 格」
  And 沒有報酬率、最大回撤、交易筆數
```

### US-03 — [priority: P0] 熱度圖
**As a** 使用者, **I want** 把矩陣畫成可選數字的熱度圖, **so that** 一眼看出哪一片都穩、哪裡只是單一格突出。

```gherkin
Scenario: 點開完成的掃描
  Given 一筆「均線週期」10、20、30 × 止損距離 1、2 的參數掃描已完成
  When 我點開它
  Then 看到 3 列 2 欄的熱度圖，列是均線週期、欄是止損距離
  And 預設顯示總報酬率，每格寫出數字

Scenario: 換數字
  Given 熱度圖顯示總報酬率
  When 我選最大回撤
  Then 每格換成最大回撤的數字，底色依最大回撤重新深淺

Scenario: 一軸一列
  Given 一筆只掃槓桿 2、3、5、10 的參數掃描已完成
  When 我點開它
  Then 熱度圖只有一列 4 格

Scenario: 調參段與驗證段
  Given 掃描有驗證起點
  When 我點開它
  Then 可以切換調參段與驗證段，預設調參段

Scenario: 失敗的格子
  Given 「均線週期」20 那兩格失敗
  When 我點開它
  Then 那兩格顯示「失敗」，滑過去看得到原因
  And 底色深淺只依其他格計算

Scenario: 新的數字自動可選
  Given 成績單多了一個新數字且沒有翻譯
  When 我打開數字選單
  Then 多一項，顯示那個數字原本的名字

Scenario: 數字全部相同
  Given 每一格的總報酬率都一樣
  When 我點開它
  Then 每格同一個淺色，畫面沒有錯誤

Scenario: 不標最佳
  When 我點開任何完成的參數掃描
  Then 熱度圖沒有「最佳」標記也沒有圈出任何區域
```

---

## 4. Business Flow & Logic

- 掃描軸的輸入規則只檢查明顯填錯（起點 ≤ 終點、間距 > 0、至少一個值、列出值不重複、兩軸不同參數）；其餘以交易服務為準。
- 格數＝各軸取值個數相乘；取值展開與交易服務相同（十進位精確）。
- 熱度圖底色：同一張圖內以最小值到最大值線性對到單一色階；失敗格不計；全部相同時用最淺色。

---

## 5. UI/UX Design & Interaction

- 參數掃描區塊：預設收起；展開後一列一軸（參數選單、寫法切換「範圍／列出」、輸入格、移除）；下方「加一軸」與「共 N 格」。
- 熱度圖：明細視窗內，上方兩個選單（數字、段落），下方表格；表格超寬時橫向捲動；每格顯示數字（百分比數字以百分比格式）。
- Loading／empty／error 沿用回測紀錄明細既有狀態。

---

## 6. Non-Functional Requirements

- **Compatibility:** 與現有操作台相同；手機上熱度圖橫向捲動。
- **i18n:** 繁中與英文；數字名稱缺翻譯時顯示原名。

---

## 7. Dependencies & Risks

- **External Dependencies:** 交易服務的參數掃描欄位與矩陣形狀（`go-trading/.sdd/2026-12-18-backtest-parameter-sweep/ARCH.md`）。
- **Known Risks:** 後端先上線，網頁再開放掃描區塊（避免舊版後端分身把掃描當一般回測跑）。

---

## 8. Appendix

- 決策紀錄：同資料夾 `BRIEF.md`「Decisions & assumptions」。
