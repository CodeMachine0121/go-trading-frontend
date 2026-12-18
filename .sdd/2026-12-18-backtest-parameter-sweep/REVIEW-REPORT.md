# Review Report — backtest-parameter-sweep

Rules: .sdd/REVIEW.md (last updated 2026-12-18)
Design: ARCH.md
Base branch: origin/main

Rounds are appended in order. Never edit a past round; record fixes and dismissals in
later rounds and in the Dismissals table.

---

## Round 1 — BLOCKED

- Date: 2026-12-18
- Reviewer: Gemini 4 Neon (Antigravity) — fresh context: yes
- Reviewed: `c23a9b5208f6a949fee917cc50b5c2d8810a4670..88c8af13952ab6d125698590d34c64f9872d45b8` · working tree clean
- Files reviewed: 52 (ignored: 6)
- Scanners: builtin secret scan ran (0) · semgrep missing · osv-scanner missing · trivy missing · gitleaks missing · KEV data: fresh 2026-12-17
- Ceiling: no external SAST or dependency scanner installed on PATH; 0 outside-diff candidates not reviewed
- Actively exploited (KEV), anywhere in the repo: none (no dependency scanner installed)

### Findings

| ID | Grade | Tags | Location | Failing scenario | Status |
|----|-------|------|----------|------------------|--------|
| R1-1 | Important | | app/components/organisms/StrategyScriptBacktestPane.vue:153,179 (also app/components/organisms/TradingStrategyBacktestPane.vue:129,136 and app/components/molecules/ParameterSweepFields.vue:37-41) | On `/strategy-scripts`, user adds a parameter sweep axis for Script A's parameter `emaPeriod`, then switches to Script B (incrementing `workspaceGeneration`; Script B does not declare `emaPeriod`) or deletes `emaPeriod` from Script A: `parameterSweepAxes` is neither cleared nor pruned against `parameterSweepFieldOptions`, so `ParameterSweepFields` renders a blank `<select>` (`optionKeyOf` returns `''`), the submit button remains `"送出參數掃描"` (even when `<details>` is collapsed), and submitting sends `strategyScriptParameterName: "emaPeriod"` for Script B, causing a backend 400 rejection. The same happens on `/trading-strategies/:id` when a swept signal source or parameter is renamed/removed and saved (`savedGeneration` increments while `TradingStrategyBacktestPane` remains mounted under `v-show`) | open |
| R1-2 | Important | | app/components/organisms/StrategyScriptBacktestPane.vue:182-188,211-215 (also app/components/organisms/TradingStrategyBacktestPane.vue:139-144,164-168 and app/components/molecules/BacktestConditionFields.vue:309,343,383,401,435,453) | User enters an invalid value in a condition field (e.g. `-5` in `stopLossPercentage` or `0.5` in `leverage`), then adds that field as a parameter sweep axis with valid values (`1, 2, 3`): `BacktestConditionFields` disables the input and labels it `"由參數掃描決定"`, yet `buildRequest()` / `runContract()` still passes the disabled input's `-5` / `0.5` into `BacktestConditionsDomain.validate()` / `ContractBacktestTermsDomain`, blocking submission with an error on a disabled field the user cannot edit without first removing the sweep axis | open |
| R1-3 | Nit | | app/infrastructure/proxy/backtest-run-wire.ts:131-134 | If a backend response serializes `"parameterSweep": null` on a single-replay run instead of omitting the key, `wire.parameterSweep === undefined` is `false` and `wire.parameterSweep.axes` throws `TypeError: Cannot read properties of null` (not triggered by current `go-trading` because `BacktestRunDto.ParameterSweep` uses `omitempty`) | open |
| R1-4 | Nit | | app/components/organisms/ParameterSweepHeatmap.vue:17-25 | If `ParameterSweepHeatmap` stays mounted while its `matrix` prop changes reactively from a split sweep (`['inSample', 'validation']`) to an unsplit sweep (`['whole']`), `segmentKey` remains `'inSample'`/`'validation'`, `matrix.segments.find(...)!` returns `undefined`, and `segment.value.heatmaps` throws `TypeError` (not hit via `BacktestRunDetailDialog` today because `AppModal` unmounts on close and `useBacktestRunDetail.openRun` resets `detail` to `null` before loading) | open |

Status values: `open` · `fixed in round {k}` · `dismissed (see Dismissals)` · `recorded` (Pre-existing).

### Earlier findings re-checked this round

| ID | Was | Now | Evidence |
|----|-----|-----|----------|
| — | — | — | First review round |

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

- Current verdict: BLOCKED (round 1 of max 3)
- Open Important: R1-1, R1-2
- Security findings, all rounds: 0 found · 0 fixed · 0 dismissed
- Pre-existing recorded: 0
