<!-- Title (one line, Conventional Commit style, English):
perf(trade-journal): filter the journal list without refetching and save multi-fill drafts in one request
-->

## Risk: High

- **Release gate — do not merge until go-trading #125 is deployed.** This branch sends `additionalFills` on `POST /contract-trade-records` and `POST /spot-trade-records`, and calls `POST /{contract,spot}-trade-records/:id/fills/batch`. Both only exist from go-trading #125 on. Against an older backend, `additionalFills` is **silently ignored**: a new trade with several fills is saved with only its first fill and the form reports success (the batch route would fail loudly with 404, but the create path does not). Confirm #125 is live in production (`additionalFills` and `/fills/batch` answering) before merging.
- More than 800 changed lines — 2,044 changed lines (+1,543 / −501 over 44 files, `.sdd/` excluded); about 1,240 of them are tests.
- Public interface change — proxy contracts in `app/domain/interface/i-contract-trade-record-proxy.ts`, `i-spot-trade-record-proxy.ts`, `i-trading-strategy-proxy.ts` (optional `signal`, new `addFills`, `recordTrade` takes the extra fills) and the backend request bodies above.
- No Sensitive paths are defined for this repository (no `.sdd/REVIEW.md`); default thresholds applied.
- Owners required: none found (no CODEOWNERS file).
- **Contract gate override:** the feature's conformance matrix dates from the original journal release and still lists 1 violation (the "重演中" placement in the live-comparison panel) and 3 shallow assertions (redirect after save, delete confirmation, not-found page). None of those files is changed by this branch; the coordinator asked for this description anyway. They are listed under Known issues.

## Summary

Changing the status, source or symbol filter on the 合約／現貨交易日誌 list no longer reloads the list or the 30-day summary: the summary, the "已平倉 X 筆・持倉中 Y 筆" line, the pending-review count and the symbol choices stay put while only the rows below are filtered. Only a user with more than 200 trades triggers a list request, and only when a filter the server understands changes; the 30-day statistics are never reloaded by a filter. Returning to the list after recording, editing or deleting a trade shows fresh figures. Saving a trade form with several fills (開倉／加倉／減倉／平倉, or 買進／賣出) is now one request that saves all of them or none of them, so the "the first N fills were saved" partial state is gone. Switching statistics periods quickly can no longer show an older period's figures.

## Changes

| Area | What changed | Lines |
|---|---|---|
| Domain services & applications | `loadJournal` / `refineJournal` / `listTrades(snapshot, filter)`; `recordDraft` and `addDraftFills` send one request; optional cancellation on statistics and live comparison | +101 / −122 |
| Domain models, DTOs, errors | List domains build header figures from the snapshot and rows from the filtered set; journal snapshot DTOs; spot list query gains status / symbol / market; partial-save fields removed from the rejection error | +167 / −44 |
| Composables | Journal composables hold the snapshot and filter locally; journal and statistics composables cancel stale requests and ignore cancelled ones; draft composables keep every fill on rejection | +226 / −53 |
| Proxies | Filter and `signal` forwarding; `additionalFills`; `addFills` → `/fills/batch` | +48 / −27 |
| Components & translations | Form "go to trade" link only for the open-position conflict; one unused string removed from each locale | +7 / −11 |
| Tests | Proxy, domain, service, application, composable and component specs | +994 / −244 |

## Testing

- `NUXT_TELEMETRY_DISABLED=1 HOME=/tmp bun run verify` on `c94f0e77` (lint, lint:style, lint:tokens, lint:translations, typecheck, test): passed — 382 test files, 5,838/5,838 tests.
- Spec conformance: not re-audited for this change; the existing matrix covers the original release (see Risk).
- Independent review: 1 round, reviewer Claude Opus 5.5 (Anthropic), fresh context; 0 Important, 0 security findings; 2 Nits (release gate, snapshot design note), 2 Pre-existing recorded.
- Not run here: against a live backend. The release gate above covers the one behaviour that depends on it.

## How to revert

Revert the merge commit. No data or schema change. The backend (#125) keeps both the old single-fill route and the old create shape, so the reverted frontend works against it unchanged; there is no required order.

## Where to look first

1. `app/infrastructure/proxy/contract-trade-record-proxy.ts:229-240` and `:300-310` (~20 lines; spot twin in `spot-trade-record-proxy.ts`) — the request bodies that only a deployed #125 understands; confirm the field names `additionalFills` and `fills` match the backend.
2. `app/domain/models/domains/contract-trade-list-domain.ts:29-92` (~60 lines) — header figures from the snapshot, rows from the filtered set, and when `unfetchedRowsQuery` decides a request is needed (only past 200 trades and only for server-side filters).
3. `app/composables/use-contract-trade-journal.ts:43-120` (~75 lines) — abort and generation handling: a cancelled or stale load must neither show an error nor overwrite newer rows.

## Known issues (not introduced here)

- Release gate (review Nit): `contract-trade-record-proxy.ts:826`, `spot-trade-record-proxy.ts:894` — no client-side check that the saved fill count matches the submitted count; the deploy order is the safeguard.
- Design note (review Nit): the journal snapshot DTOs carry entities; recorded as a deliberate, contained exception in the design document (composables treat it as an opaque token and never hand it to a page).
- Pre-existing: with more than 200 trades the open count, pending-review count and symbol choices come from the 200 most recent trades; the source filter only looks at rows on hand; a refined list is capped at 200 with no "200 of N" hint (`contract-trade-list-domain.ts:40-53`, `spot-trade-list-domain.ts:35-54`).
- Pre-existing: the page total is named `total` on contract and `totalCount` on spot (`contract-trade-record-page.ts:6`, `spot-trade-record-page.ts:6`).
- Pre-existing (conformance matrix of the original release): live-comparison "重演中" shown for the whole panel instead of only the backtest column; redirect after saving from a link, delete confirmation copy and not-found copy are tested only shallowly.
