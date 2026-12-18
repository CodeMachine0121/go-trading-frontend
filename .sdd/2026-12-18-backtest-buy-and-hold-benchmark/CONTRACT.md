# Contract Traceability Matrix — backtest-buy-and-hold-benchmark (go-trading-frontend)

Contract: PRD.md
Design map: ARCH.md
Implementation: wire → `BacktestBuyAndHoldBenchmark` entity → `BacktestDomain.summaryDto` → `BacktestBuyAndHoldBenchmarkDto` → `BacktestSummaryCard.vue`
Oracle: Acceptance Criteria (8 clauses)

Abbreviations: `W` = `app/infrastructure/proxy/backtest-result-wire.ts`, `BD` = `app/domain/models/domains/backtest-domain.ts`,
`CV` = `app/components/molecules/BacktestSummaryCard.vue`, `DT` = `tests/components/organisms/BacktestRunDetailDialog.spec.ts`,
`PS` = `tests/infrastructure/proxy/backtest-proxy-short-term.spec.ts`.

Bridge (ARCH §3): "−5 個百分點" is written `-5.00 個百分點` / `-5.00 pp` — two decimals and the ASCII minus, the same writing as the
total return rate (`-25.00%`); "+20%" is `+20.00%`.

Note: ARCH names the method `toSummaryDto`; in the code it is the existing private `BacktestDomain.summaryDto()` reached through
`toResultDto()`. The benchmark DTO is built inline there (single use → no private helper).

## Clauses

| ID | Clause | Spec-expected (oracle) | Impl | Test | Test audit | Code audit | Jev test | Jev code | Status | Route |
|----|--------|------------------------|------|------|------------|------------|----------|----------|--------|-------|
| AC-1 | 策略輸給買進持有 | benchmark +20% uncoloured; excess −5 pts red | BD:163-205, CV:55-85 | DT:335 (row 1), DT:346 | asserts-oracle | produces-oracle | asserts-oracle 0.85 | produces-oracle 0.87 | ✅ conforms | accept |
| AC-2 | 策略贏過買進持有 | excess +22 pts green | BD:163-205, CV:55-85 | DT:335 (row 2) | asserts-oracle | produces-oracle | asserts-oracle 0.99 | produces-oracle 0.91 | ✅ conforms | accept |
| AC-3 | 平手 | excess 0 pts uncoloured | BD:163-205, CV:55-85 | DT:335 (row 3) | asserts-oracle | produces-oracle | asserts-oracle 0.84 | produces-oracle 0.29 | ✅ conforms | escalate (low confidence) |
| AC-4 | 買進持有最大回撤 | 20% uncoloured | BD:202, CV:62-67 | DT:346 | asserts-oracle | produces-oracle | asserts-oracle 0.95 | produces-oracle 0.89 | ✅ conforms | accept |
| AC-5 | 說明對照線怎麼來 | the sentence shown beside the three | CV:78-83, locales/traditional-chinese/backtest.ts | DT:355 | asserts-oracle | produces-oracle | asserts-oracle 0.99 | produces-oracle 0.95 | ✅ conforms | accept |
| AC-6 | 給了驗證起點 | whole / tuning / validation each show their own three | W:206, W:251 (recursive), BD:163-205 | DT:362, PS:285 | asserts-oracle | produces-oracle | asserts-oracle 0.77 | produces-oracle 0.35 | ✅ conforms | escalate (low confidence) |
| AC-7 | 三個回測區塊一致 | spot script, trading strategy, contract script all show the three | W:206 (`toContractBacktest`), W:251 (`toBacktest`) | DT:384, PS:300 | asserts-oracle | produces-oracle | asserts-oracle 0.96 | produces-oracle 0.83 | ✅ conforms | recheck (mid confidence) |
| AC-8 | 這一刀之前完成的回測 | none of the three (nor the note); everything else unchanged | W:288-297, CV:55 (`v-if`) | DT:405, PS:325 | asserts-oracle | produces-oracle | asserts-oracle 0.93 | produces-oracle 0.81 | ✅ conforms | recheck (mid confidence) |

### Rechecks

- **AC-3:** `toneOfNumber(0)` is `neutral`, and the sign is added only when `> 0`, so 0 → `0.00 個百分點`, neutral. `DT:335` row 3 asserts both. A `>= 0` sign mutant was killed.
- **AC-6:** three separate figure sets per section asserted in `DT:362`; wire reads each part recursively (`PS:285`). Mapped tests green.
- Six mutants (sign rule, tone source, drawdown writing, two wire presence checks, card tone class) were all killed.

## Orphans (code with no clause)

| Code | Description | Verdict |
|------|-------------|---------|
| W:288-297 | A card with only one or two of the three figures shows none of them | undocumented in PRD, decided in ARCH ("三個一起有、一起沒有"); tested at PS:325 |
| locales/english/backtest.ts | English labels, note and `pp` unit | consistent with the app's two-language rule; tested at DT:418 |

## Summary

- Conforms: 8/8 clauses ✅ (100%)
- Violations / Mis-asserted / Partial / Gaps / Unclear: none
- Orphans: 2 (both decided in ARCH)
- Jev: ran on 8 clauses
- Needs James: AC-3, AC-6 (low confidence on the code side; both rechecked above)

Ceiling: static conformance audit against the PRD acceptance criteria; only the mapped tests were run as corroboration.
