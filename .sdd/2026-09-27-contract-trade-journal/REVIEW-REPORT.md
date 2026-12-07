# Review Report — 2026-09-27-contract-trade-journal (+ 2026-09-27-spot-trade-journal), 2026-12 performance revision

Rules: `.sdd/REVIEW.md` does not exist in this repository. It was **not** created: the skill requires the
user to approve that policy file, and this review ran unattended. Fail conditions were taken instead from
`CLAUDE.md` ("不可妥協的幾條" 1–13) and `.claude/rules/*`.
Design: `.sdd/2026-09-27-contract-trade-journal/ARCH.md` (Appendix "2026-12 效能修訂") and
`.sdd/2026-09-27-spot-trade-journal/ARCH.md` §10. Both features change in one branch, so this one report covers both.
Base branch: main
Wire contract checked against: `_swarm/s7-plan-backend.md` Commit D, `_swarm/decisions.md` S7-D1 / S7-D2, and the
backend worktree `s7-go-trading` (controllers, services, repositories at `7ba6ab5`).

Rounds are appended in order. Never edit a past round; record fixes and dismissals in
later rounds and in the Dismissals table.

---

## Round 1 — PASS

- Date: 2026-12-07
- Reviewer: Claude Opus 5.5 (Anthropic), agent `s7-review-fe` — fresh context: yes (did not write any of the code)
- Reviewed: `ca14c9ce..198a2e1f` · working tree clean
- Files reviewed: 49 (ignored: 0; `.sdd` docs read for scope only)
- Gates: `bun run verify` — eslint, stylelint, design tokens, translations, `nuxt typecheck`, vitest **382 files / 5838 tests passed**
- Scanners: none installed (built-in secret checks on added lines ran: 0 candidates) · KEV data: 2026-12-07
- Ceiling: no SAST / dependency scanner on this machine; no dependency was added or changed by the diff; 0 outside-diff candidates

### Wire contract (frontend ↔ backend Commit D and existing list/statistics routes)

| Item | Frontend | Backend | Match |
|---|---|---|---|
| New contract trade with several fills | `POST /contract-trade-records`, body adds `additionalFills: [fill…]` only when non-empty (`contract-trade-record-proxy.ts:826`) | `ContractTradeRecordRequest.AdditionalFills json:"additionalFills"`, same fill request shape as `firstEntryFill` | yes |
| New spot trade with several fills | `POST /spot-trade-records`, `firstBuyFill` + `additionalFills` (`spot-trade-record-proxy.ts:894`) | spot twin of the above | yes |
| Batch fills | `POST /{contract,spot}-trade-records/:id/fills/batch`, body `{ fills: [...] }`, response parsed as a trade (`:851`, `:921`) | `…/fills/batch`, `ContractTradeFillBatchRequest{Fills json:"fills"}`, 200 via `respondWithTrade` | yes |
| Batch bounds | the draft domain always sends ≥1 fill (non-empty tuple type) | 0 or >100 → 400 validation; whole batch rejected | yes; >100 shows the backend's message and the user's input stays in place |
| Open trade already exists | `TradeAlreadyOpenError` → "go to #N" link kept | still 409 even when the batch would close the new trade | yes |
| Contract list | `GET /contract-trade-records?status=&symbol=&limit=` + abort signal | `status` (open/closed/reviewed, exact match), `symbol`, `limit` capped at 200, `opened_at DESC`; returns `totalCount` | yes |
| Spot list | adds `market` (`crypto`/`taiwanStock`) | `market` is validated and filtered with an exact match | yes |
| Statistics | `GET …/statistics?period=` + signal | unchanged | yes |
| Notes on the list (S7-D2) | the list never reads notes | the list now leaves notes out, `notes: []` | yes |

### Focus areas checked

- **List vs statistics.** `loadJournal` reads the recent page and 30-day statistics once. `refineJournal` never
  calls `findStatistics`. It sends no request when `totalCount ≤ summaries.length`, or when the server part of the filter
  (status, symbol and, for spot, market) equals `rowsQuery`. `listTrades` is a pure projection: header figures, the
  pending-review count, symbol options and "no trades yet" come from the snapshot's summaries, and rows come from
  `rows` or `summaries`, then all filters are applied. With more than 200 trades, local re-filtering of server rows is
  a narrowing of a set the server has already narrowed, because the backend's status, symbol and market predicates
  are the same exact matches the frontend uses. No row the user asked for is dropped by the frontend.
- **Abort and races.** Each composable aborts the previous controller before starting a new request and aborts on
  `onScopeDispose`. Late answers are gated by `signal.aborted`, and `RequestAbortedError` is not shown as an error.
  `loading` is cleared only by the request that is still current.
  Interleavings traced:
  - a filter changes during `loadJournal`: `applyFilter` returns early, and `loadTrades` refines with the filter in force when the read returns;
  - a filter changes during the refine step inside `loadTrades`: the refine is aborted, and `applyFilter` refines the already-loaded snapshot;
  - retry during `applyFilter`: aborted, and the snapshot is reset.

  `BackendApiProxy` turns a caller abort into `RequestAbortedError`, and `tradingStrategyFailureOf` passes that error through unchanged.
- **Partial-save path removed.** `appendFills`, `submittedFillPositions`, `recordedTradeId` and `savedFillCount` are
  gone everywhere, and typecheck confirms no caller is left. On any failure the draft's `fills` are no longer
  filtered, so no user input is lost. `recordDraft` and `addDraftFills` each make exactly one request.
  `BackendApiProxy` retries only after a 401 session renewal, so a batch POST is never re-sent on a timeout.
- **Architecture.** No `any`, no `static`, and no `$fetch` outside proxies. Interfaces are in `domain/interface/`, and
  the composables import only Application, DTOs and sentinel errors.
  - **The snapshot-DTO-carries-entities exception:**
    `Contract/SpotTradeJournalSnapshotDto` holds `ContractTradeRecordSummary[]` / `SpotTradeRecord[]` and the
    statistics entity. It crosses into Application and the composable, which goes against the rule that entities are
    never handed to Application (architecture.md).
  - **Judgement: acceptable as a documented, contained exception (Nit R1-2).** The composable treats the snapshot as an
    opaque token: `import type` only, and it never reads a field. No `.vue` file receives it. Every view value still comes from
    `ContractTradeListDomain.toDto()`. The cleaner alternative, which data-access.md allows ("快取策略寫在 Application"),
    is for the Application to hold the snapshot. It is not required for correctness.
- **Security.** The diff adds no new routes and no new dependencies. Identity headers still come from
  `BackendApiProxy`, and ownership of `:id/fills/batch` is enforced server-side (Commit D T-C1: 404 for another
  owner's trade). Query parameters go through `$fetch`'s `query` encoding, never string concatenation. No secrets.

### Findings

| ID | Grade | Tags | Location | Failing scenario | Status |
|----|-------|------|----------|------------------|--------|
| R1-1 | Nit | release-gate | app/infrastructure/proxy/contract-trade-record-proxy.ts:826, app/infrastructure/proxy/spot-trade-record-proxy.ts:894 | If this frontend is deployed before backend Commit D, the old backend's `ShouldBindJSON` (`internal/controller/contract_trade_record_controller.go:34`, no `DisallowUnknownFields`) silently ignores `additionalFills`. A two-fill new trade then returns 201 with **only the first fill**, the form reports success, and the other fills are lost. The batch route would 404 (loud), but this path is silent. Decision S7-D1 already makes "backend merged **and deployed** first" a hard precondition, so this is not a code defect. **Merge only after the backend is live**, or make it fail loudly: compare the returned fill count with the submitted count. | open |
| R1-2 | Nit | architecture | app/domain/models/dto/contract-trade-journal-snapshot-dto.ts:11, app/domain/models/dto/spot-trade-journal-snapshot-dto.ts:11 | A DTO carrying entities into the Application/composable layer breaks the letter of architecture.md ("entity 絕不直接回傳給 application"). Today nothing reads its fields outside the domain. The risk is that a future composable or component reads `snapshot.summaries[i]` directly and binds an entity. Consider keeping the snapshot inside the Application (allowed cache location), or record the exception in ARCH. | open |
| R1-3 | Pre-existing | | app/domain/models/domains/contract-trade-list-domain.ts:40-53, app/domain/models/domains/spot-trade-list-domain.ts:35-54 | With more than 200 trades: (a) "持倉中 Y 筆", the pending-review count and the symbol options come from the 200 most recent trades only, so an open trade older than the 200th is not counted and its symbol cannot be picked; (b) the source filter (no backend parameter) only looks at the rows on hand; (c) a server-refined filter is capped at 200 with no "showing 200 of N" hint. The same limits existed before the diff (the list was already one 200-row page). ARCH documents (b). | recorded |
| R1-4 | Pre-existing | | app/domain/models/entities/contract-trade-record-page.ts:6 vs app/domain/models/entities/spot-trade-record-page.ts:6 | The total count is named `total` on contract and `totalCount` on spot. The diff reads each one correctly (`contract-trade-journal-service.ts:566`, `spot-trade-journal-service.ts:704`), but the inconsistency invites a mix-up. | recorded |

### Spec gaps

- none new. The 200-row ceiling in R1-3 is a product limit worth stating in the PRD if the team wants it visible.

---

## Dismissals

Human-only. A dismissed `Important` finding no longer blocks.

| ID | Dismissed by | Date | Reason |
|----|--------------|------|--------|
| | | | |

---

## Summary

- Current verdict: PASS (round 1 of max 3). The merge is conditional on S7-D1 ordering: backend Commit D merged **and deployed** first (R1-1).
- Open Important: none
- Security findings, all rounds: 0 found · 0 fixed · 0 dismissed
- Pre-existing recorded: 2
