# Review Report — 2026-12-18-backtest-risk-adjusted-returns

Rules: .sdd/REVIEW.md (last updated 2026-12-18)
Design: ARCH.md
Base branch: origin/main

Rounds are appended in order. Never edit a past round; record fixes and dismissals in
later rounds and in the Dismissals table.

---

## Round 1 — PASS

- Date: 2026-12-18
- Reviewer: Google Gemini (Antigravity) — fresh context: yes
- Reviewed: `c23a9b5208f6a949fee917cc50b5c2d8810a4670..f72c5dc94d82a36afa15c951ef770cb244001099` · working tree clean
- Files reviewed: 13 (ignored: 5)
- Scanners: builtin-secrets ran (0) · semgrep missing · osv-scanner missing · trivy missing · gitleaks missing · KEV data: fresh 2026-12-17
- Ceiling: no external SAST or dependency scanner installed; manual Pass B only; 0 outside-diff candidates not reviewed
- Actively exploited (KEV), anywhere in the repo: none

### Findings

| ID | Grade | Tags | Location | Failing scenario | Status |
|----|-------|------|----------|------------------|--------|
| R1-1 | Nit | | app/domain/models/domains/backtest-risk-adjusted-return-domain.ts:23-25 | Given a small negative ratio such as `-0.001`, `ratio.toFixed(2)` produces `"-0.00"` (negative zero) rather than `"0.00"` | open |

Status values: `open` · `fixed in round {k}` · `dismissed (see Dismissals)` · `recorded` (Pre-existing).

### Spec gaps

Business rules a finding revealed that the PRD does not state. Add them to `PRD.md` as
scenarios.

- none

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
