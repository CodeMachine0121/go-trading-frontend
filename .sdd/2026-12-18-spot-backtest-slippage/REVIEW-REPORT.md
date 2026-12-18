# Review Report — 2026-12-18-spot-backtest-slippage

Rules: .sdd/REVIEW.md (last updated 2026-12-18)
Design: ARCH.md
Base branch: origin/main

Rounds are appended in order. Never edit a past round; record fixes and dismissals in
later rounds and in the Dismissals table.

---

## Round 1 — PASS

- Date: 2026-12-18
- Reviewer: Gemini 4 Neon (High) / Google Antigravity — fresh context: yes
- Reviewed: `c23a9b5..0ae0293` · working tree clean
- Files reviewed: 26 (ignored: 6)
- Scanners: built-in secret checks ran (0) · semgrep missing · osv-scanner missing · trivy missing · gitleaks missing · KEV data: fresh 2026-12-17
- Ceiling: no external SARIF code/dependency scanner installed; 0 outside-diff candidates not reviewed
- Actively exploited (KEV), anywhere in the repo: none

### Findings

| ID | Grade | Tags | Location | Failing scenario | Status |
|----|-------|------|----------|------------------|--------|
| R1-1 | Pre-existing | | app/domain/models/vo/backtest-rule-vo.ts:110-116 | User opens the spot replay rule guide (`backtest-rule-guide-button`) on a spot backtest form that accepts transaction costs and slippage → the guide still displays "這一版不算手續費、滑點與槓桿" ("This version does not count fees, slippage or leverage"), contradicting both the previously added fee fields and the newly added spot slippage field | recorded |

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
- Pre-existing recorded: 1
