# Review Report — walk-forward-validation

Rules: .sdd/REVIEW.md (last updated 2026-12-18)
Design: ARCH.md
Base branch: main

Rounds are appended in order. Never edit a past round; record fixes and dismissals in
later rounds and in the Dismissals table.

---

## Round 1 — PASS

- Date: 2026-12-22
- Reviewer: Google Gemini (Antigravity) — fresh context: yes
- Reviewed: `ac3c6ab79b53bd3f4d6f2ffa4a17800d6f57686f..2fd02399560ec3502d209f142b4d743fddbecad5` · working tree clean
- Files reviewed: 40 (ignored: 6)
- Scanners: built-in secret checks ran (0) · external SARIF/dependency scanners missing · KEV data: 2026-12-22
- Ceiling: no external SARIF or dependency scanner installed; security review relied on built-in secret checks plus manual pass; 0 outside-diff candidates
- Actively exploited (KEV), anywhere in the repo: none

### Findings

| ID | Grade | Tags | Location | Failing scenario | Status |
|----|-------|------|----------|------------------|--------|
| R1-1 | Nit | | app/domain/models/domains/backtest-request-domain.ts:76,129 (and trading-strategy-backtest-request-domain.ts:63,93) | Constructing `BacktestRequestDomain` or `TradingStrategyBacktestRequestDomain` programmatically with an out-of-range `validationStartTime` and an enabled `walkForwardValidation` rejects `validationStartTime` inside `BacktestConditionsDomain.validate()` before line 129/93 clears it to `null` (not reachable from the UI panes, which already pass `null` when walk-forward is enabled) | open |

Status values: `open` · `fixed in round {k}` · `dismissed (see Dismissals)` · `recorded` (Pre-existing).

### Earlier findings re-checked this round

None (round 1).

### Spec gaps

None.

---

## Dismissals

Human-only. A dismissed `Important` finding no longer blocks.

| ID | Dismissed by | Date | Reason |
|----|--------------|------|--------|
| | | | |

---

## Summary

- Current verdict: PASS (round 1 of max 3)
- Open Important: none
- Security findings, all rounds: 0 found · 0 fixed · 0 dismissed
- Pre-existing recorded: 0
