# Contract Traceability Matrix — backtest-risk-adjusted-returns (go-trading-frontend)

Contract: PRD.md
Design map: ARCH.md
Implementation: `app/domain/models/domains/backtest-risk-adjusted-return-domain.ts`, `app/infrastructure/proxy/backtest-result-wire.ts`, `app/components/molecules/BacktestSummaryCard.vue`
Oracle: Acceptance Criteria (10 scenarios) + business rules (3) + edge cases (3)

## Clauses

DT = `tests/domain/models/domains/backtest-risk-adjusted-return-domain.spec.ts`, DLG = `tests/components/organisms/BacktestRunDetailDialog.spec.ts`, W = `tests/infrastructure/proxy/backtest-proxy-short-term.spec.ts`, DC = `app/domain/models/domains/backtest-risk-adjusted-return-domain.ts`, CARD = `app/components/molecules/BacktestSummaryCard.vue`, WIRE = `app/infrastructure/proxy/backtest-result-wire.ts`.

| ID | Clause | Spec-expected (oracle) | Impl | Test | Test audit | Code audit | Jev test | Jev code | Status | Route |
|----|--------|------------------------|------|------|------------|------------|----------|----------|--------|-------|
| AC-1 | 數字寫到兩位小數 | Sharpe 1.23456 → 「1.23」 | DC:21-29 | DT:6 | asserts-oracle | produces-oracle | asserts-oracle 0.99 | produces-oracle 0.95 | ✅ conforms | accept |
| AC-2 | 負值照寫負號 | −0.5 → 「-0.50」 | DC:21-29 | DT:6 | asserts-oracle | produces-oracle | asserts-oracle 0.99 | produces-oracle 0.99 | ✅ conforms | accept |
| AC-3 | 零是真的數字 | Calmar 0 → 「0.00」 | DC:21-29 | DT:6 | asserts-oracle | produces-oracle | asserts-oracle 0.99 | produces-oracle 0.99 | ✅ conforms | accept |
| AC-4 | 算不出來寫不適用 | Sortino n/a → 「不適用」 | DC:21-29 | DT:19 | asserts-oracle | produces-oracle | asserts-oracle 0.99 | produces-oracle 0.97 | ✅ conforms | accept |
| AC-5 | 三格下方的讀法說明 | note names daily returns, 252 / 365, risk-free 0, short periods unstable | CARD:188-215, traditional-chinese/backtest.ts:67 | DLG:209 | asserts-oracle | produces-oracle | asserts-oracle 0.97 | produces-oracle 0.81 | ✅ conforms | recheck |
| AC-6 | 三格全是不適用時說明照樣顯示 | note still shown | CARD:188-215 | DLG:226 | asserts-oracle | produces-oracle | asserts-oracle 0.99 | produces-oracle 0.21 | ✅ conforms | escalate (low confidence) |
| AC-7 | 三段各有自己的三格 | validation 「0.80」, whole 「1.50」 | WIRE:240, backtest-domain.ts:190 | DLG:188, W:187 | asserts-oracle | produces-oracle | asserts-oracle 0.99 | produces-oracle 0.52 | ✅ conforms | escalate (low confidence) |
| AC-8 | 合約重演也有 | Calmar 2.5 → 「2.50」 | WIRE:196 | DLG:237, W:204 | asserts-oracle | produces-oracle | asserts-oracle 0.99 | produces-oracle 0.59 | ✅ conforms | escalate (low confidence) |
| AC-9 | 從回測輪次打開也有 | Sharpe 1.1 → 「1.10」 | CARD:188-215 | DLG:209 | asserts-oracle | produces-oracle | asserts-oracle 0.99 | produces-oracle 0.81 | ✅ conforms | recheck |
| AC-10 | 舊的回測輪次寫不適用 | all three 「不適用」; other figures unchanged | WIRE:261-267 | DLG:226, W:229 | asserts-oracle | produces-oracle | asserts-oracle 0.99 | produces-oracle 0.97 | ✅ conforms | accept |
| BR-1 | 兩位小數 | as AC-1..3 | DC | DT:6 | asserts-oracle | produces-oracle | not run | not run | ✅ conforms | — |
| BR-2 | 不適用寫「不適用」 | as AC-4 | DC | DT:19 | asserts-oracle | produces-oracle | not run | not run | ✅ conforms | — |
| BR-3 | 交易服務沒回報視同不適用 | as AC-10 | WIRE:261-267 | W:229 | asserts-oracle | produces-oracle | not run | not run | ✅ conforms | — |
| EC-1..3 | 舊回測輪次 → 不適用；負值 → 負號；零 → 0.00 | as AC-10, AC-2, AC-3 | — | — | asserts-oracle | produces-oracle | not run | not run | ✅ conforms | — |

Notes:
- AC-7's first Jev pass returned `unclear 0.37`: the code references left out the section renderer. Rerun with `BacktestDomain` section building and `BacktestResultSections.vue`: `conforms` (low confidence, escalate). Both runs kept in the agent log.
- AC-5, AC-6, AC-7, AC-8, AC-9 rechecked by running the mapped tests: green. Each one was also mutation-checked (removing the note, the contract wire read, or the summary hand-off fails it).
- The web page computes nothing from the equity curve (ARCH "Do not"): no orphan code reads `equityCurve` for these figures.

## Orphans (code with no clause)

None.

## Summary

- Conforms: 16/16 clauses ✅ (100%)
- Violations / Mis-asserted / Partial / Gaps / Unclear: none
- Orphans: 0
- Jev: ran on 10 AC clauses (AC-7 rerun with complete code references)
- Needs James: AC-6, AC-7, AC-8: routed `escalate` only for Jev's low code confidence; no disagreement after the rerun

Ceiling: static conformance audit. Verdicts come from comparing tests and code against the PRD oracle, not from running the whole suite.
