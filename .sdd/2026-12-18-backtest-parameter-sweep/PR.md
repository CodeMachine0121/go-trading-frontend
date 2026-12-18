<!-- Title (one line, Conventional Commit style, English):
feat(backtest): add parameter sweep axes and result heatmap
-->

## Risk: High

- More than 800 changed lines outside Ignore paths — 3,226 changed lines (+3,200 / −26) across 52 files
- Wire contract changed — `app/infrastructure/proxy/backtest-run-wire.ts` (+84 / −3)
- Owners required: none found (no `CODEOWNERS` file; no Sensitive path touched)
- Contract note: `CONTRACT.md` flagged a wording contradiction in `PRD.md` on the no-axis submit button label (`AC-2`: PRD quotes 「送出回測」 while also requiring "與今天相同", whereas `main` uses 「執行回測」). The implementation preserves 「執行回測」 unchanged from `main`; update the PRD quote rather than renaming the button.

## Summary

Users can now expand a Parameter Sweep section inside both the Strategy Script and Trading Strategy backtest panes, add one or two sweep axes (by start/end/step range or explicit value list) with live cell-count feedback, and submit the sweep as a single backtest run. Condition fields chosen as sweep axes are disabled, marked as controlled by the sweep, and ignored during base-request validation; obvious axis input errors are blocked before submission while stale axes are automatically dropped if the underlying script parameters or signal sources change. Backtest history rows identify parameter sweeps with their axes and cell count (without single-run return, drawdown, or trade-count headlines), and opening a completed sweep renders a scrollable single-scale heatmap where users can switch metrics (including newly added backend metrics by raw name), toggle in-sample vs. validation segments, and inspect failed-cell reasons on hover without any "best" cell highlighted.

## Changes

| Area | What changed | Lines |
|---|---|---|
| Domain models (`app/domain/models/{vo,entities,dto,domains}`, `errors`) | Add parameter sweep field VO, axis/sweep validation and decimal expansion, offered-field options and pruning, dynamic heatmap matrix domain, and sweep metadata on backtest run models | +738 / −4 |
| Service & Application (`backtest-service.ts`, `backtest-application.ts`) | Expose offered sweep field listing, stale-axis pruning, and live sweep overview | +54 / −0 |
| Proxy & Wire (`backtest-proxy.ts`, `backtest-run-wire.ts`) | Attach `parameterSweep` to all four backtest submit endpoints only when axes are present; parse sweep metadata (including `null`) and matrix results on run details | +115 / −3 |
| Components, Pages & Locales (`ParameterSweepFields`, `ParameterSweepHeatmap`, backtest panes, `BacktestConditionFields`, `BacktestRunDetailDialog`, locales) | Add axis-builder molecule and heatmap organism; wire sweep state, disabled swept condition fields, and heatmap display into both backtest panes and detail dialog with zh-TW/en translations | +783 / −19 |
| Tests & Fixtures (`tests/**`) | Unit and component tests for sweep validation, field options/pruning, matrix/heatmap rendering, proxy wire payloads, and both backtest panes | +1,510 / −0 |

## Testing

- `bun run lint && bun run lint:style && bun run lint:tokens && bun run lint:translations && bun run typecheck && bun run test -- --maxWorkers=2` on `7df86153`: ESLint, stylelint, design tokens, translations (1,243 phrases), and `nuxt typecheck` passed; Vitest 393/393 test files, 6,052/6,052 tests passed
- Spec conformance (`.sdd/2026-12-18-backtest-parameter-sweep/CONTRACT.md`): 20/25 initially conformed; after post-audit resolution, `AC-12` and `AC-20` fixed, `AC-6` and `AC-14` confirmed conforming on re-read, `NFR-1` horizontal scroll verified in CSS (`overflow-x: auto`), and `AC-2` kept as 「執行回測」 (PRD wording mismatch)
- Independent review (`.sdd/2026-12-18-backtest-parameter-sweep/REVIEW-REPORT.md`): 2 rounds, reviewer Gemini 4 Neon (Antigravity); 2 Important found in round 1, 2 fixed in round 2, 0 dismissed by a human; 2 round-1 Nits fixed, 1 round-2 Nit left open

## How to revert

Revert the merge commit. This repository is a static frontend bundle with no schema or data migration. For rollout ordering, deploy the `go-trading` backend changes before releasing this frontend bundle so older backend replicas never receive a `parameterSweep` payload they would ignore.

## Where to look first

1. `app/components/organisms/StrategyScriptBacktestPane.vue:158-167,191-240` & `app/components/organisms/TradingStrategyBacktestPane.vue:133-190` (~110 lines total) — Confirm the round-1 Important fixes: stale sweep axes are pruned via `keepOfferedParameterSweepAxes` whenever script parameters, signal sources, or account mode change, and swept condition inputs pass `0` through `conditionNumber` so disabled fields cannot block submission.
2. `app/domain/models/domains/parameter-sweep-matrix-domain.ts:1-124` (~124 lines) — Core heatmap domain: verify dynamic scalar-metric discovery, min–max single-scale intensity calculation (excluding failed cells; all-equal yields 0), and segment switching.
3. `app/infrastructure/proxy/backtest-proxy.ts:117-136` & `app/infrastructure/proxy/backtest-run-wire.ts:63-152` (~105 lines) — Wire contract boundary: confirm `parameterSweep` is omitted when empty, decimals serialize as strings, and both `parameterSweep: null` and matrix `result` responses deserialize cleanly.

## Known issues (not introduced here)

- Open Nit `R2-1` (`app/components/organisms/ParameterSweepHeatmap.vue:64`): segment `<AppSelect>` binds `:model-value="segmentKey"` instead of `segment.segment`, which would show a blank selection if a mounted heatmap switched reactively from an unsplit matrix to a split matrix (not hit through `BacktestRunDetailDialog` today because `AppModal` unmounts on close and resets `detail` to `null`).
- PRD wording note (`CONTRACT.md` AC-2): `PRD.md` refers to the unchanged single-run submit button as 「送出回測」, whereas `main` uses 「執行回測」.
