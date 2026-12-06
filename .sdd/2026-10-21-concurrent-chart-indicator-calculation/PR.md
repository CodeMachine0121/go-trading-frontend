<!-- Title (one line, Conventional Commit style, English):
perf: add API cancellation, singleton proxy caching, and lazy panels
-->

## Risk: High

- **Large diff (> 800 changed lines)** — 97 files changed overall (+2,195 / −310); +2,110 / −309 across `app/` and `tests/` (+1,010 / −241 in `app/`).
- **Sensitive auth/session paths touched** — `app/infrastructure/proxy/backend-api-proxy.ts`, `app/infrastructure/proxy/session-storage-proxy.ts`, `app/infrastructure/proxy/user-proxy.ts`, and `app/plugins/dependencies.ts` (401 session recovery abort handling and reference-cache invalidation on all session transitions).
- **Public internal interfaces extended (backwards-compatible)** — optional trailing `signal?: AbortSignal` parameter added across proxy/service/application read methods and `listAllSignalSourceChoices` added to `StrategyScriptApplication`.
- Owners required: none found (no `CODEOWNERS` file in repository; sensitive auth/session proxy paths require explicit human review).

## Summary

Adds site-wide `AbortController` cancellation and request timeouts so switching symbols, changing timeframes, removing chart indicators, or leaving a page immediately aborts stale in-flight requests (freeing backend Yaegi sandbox slots) without flashing error banners. Consolidates backend proxies into singletons with short-TTL reference caching (30–60 s) and strict session/mutation invalidation so concurrent and repeated reads of trading symbols and strategy scripts share one request without risking cross-user data leakage. Eliminates redundant requests and hidden-tab background polling by lazily mounting backtest panes, pausing 3 s backtest polling while hidden (while keeping form inputs and results intact via `v-show`), fetching strategy scripts once in the trading strategy workbench, updating strategy bots and script library lists in-place after mutations, and deduplicating `focus` + `visibilitychange` drawing-board reloads.

## Changes

| Area | What changed | Lines |
|---|---|---|
| Proxies & DI (`app/infrastructure/proxy/`, `app/plugins/dependencies.ts`) | `BackendApiProxy` `AbortSignal` + 30 s default timeout (120–180 s overrides for heavy endpoints); refcounted `InFlightRequestSharing`; `ShortTtlCache` with generation guard for `/trading-symbols`, `/contract-trading-symbols` (60 s), and `/strategy-scripts` (30 s); singleton DI wiring and full session/cross-proxy cache invalidation | +469 / −122 |
| Domain, Application & Utilities (`app/domain/`, `app/application/`, `app/utilities/`) | `RequestAbortedError` and `BackendRequestTimeoutError` sentinel errors; `SignalSourceChoicesByKindDto` + single-fetch `listAllSignalSourceChoices`; optional `signal?: AbortSignal` passthrough; abort-aware `ConcurrencyLimiter` queue eviction | +185 / −47 |
| Composables (`app/composables/`) | Per-indicator & unmount cancellation in `useChartIndicators`; active-gated polling and deferred hidden-scope reload in `useBacktestRuns`; single-request load in `useTradingStrategyWorkbench`; 2-RTT in-place `runNow` in `useStrategyBots`; in-place save/delete updates in `useStrategyScriptLibrary`; 500 ms window-return dedup & read-abort in `useChartDrawingBoardSync`; timeout/abort handling in `useLatestRun` | +258 / −59 |
| Components & Pages (`app/components/`, `app/pages/`) | Lazy-mount (`backtestVisited` + `v-show`) and `:active` prop wiring on `IndicatorCalculationPanel.vue`, `pages/trading-strategies/[id].vue`, both backtest panes, and `BacktestRunPanel.vue`; viewport abort & timeout handling in `KCandleChartPanel.vue` / `KCandleContractChartPanel.vue`; unmount abort in `SymbolField.vue` / `ContractSymbolField.vue` | +98 / −13 |
| Tests (`tests/`) | Unit & component coverage for abort/timeout, refcounted sharing, short-TTL cache & multi-tab session-transition invalidation, lazy backtest panes & active polling, in-place bot/script updates, and drawing-board focus/visibility dedup; updated existing `$fetch` assertions for `signal` | +1,100 / −68 |
| Specs (`.sdd/`) | Updated `.sdd/PROJECT.md` and 8 feature `ARCH.md` files to record cancellation, caching, and lazy-panel refinements | +85 / −1 |

## Testing

- `NUXT_TELEMETRY_DISABLED=1 HOME=/tmp bun run verify` on `e2c2cd1`:
  - `eslint .`: PASS
  - `stylelint "app/**/*.{scss,vue}"`: PASS
  - `node scripts/check-design-tokens.mjs`: PASS
  - `bun scripts/check-translations.ts`: PASS (`1222 phrases, both languages complete`)
  - `nuxt typecheck`: PASS (`6140ms`)
  - `vitest run`: **382/382 test files passed, 5,780/5,780 tests passed** (`23.33s`)
- Spec conformance: existing feature `.sdd/*/ARCH.md` refinements updated and verified against new unit/component specs (standalone `/contract` audit was not re-run across the 8 multi-feature refinements).
- Independent review: 2 rounds (`s6-review`, VERDICT: PASS on `e2c2cd1`); 1 Important/Security finding (cross-user `ShortTtlCache` leakage across 401 `recoverSession`, `changePassword`, and `SessionStorageProxy` write/clear transitions) and 1 Nit (`loadInFlight` reset on symbol switch abort) — both fixed (`95bebd5`, `e2c2cd1`) and verified in Round 2, 0 dismissed.

## How to revert

No backend API contract changes, no schema/storage migrations, and no persistent client data format changes — reverting the merge commit is completely safe and atomic.

## Where to look first

1. `app/plugins/dependencies.ts:111-189` (~79 lines) — **Security review fix & singleton DI**: verify `invalidateReferenceCaches()` fires on every session transition (`SessionStorageProxy` write/clear, `onSignedOut`, `recoverSession`, `UserProxy` auth/password mutations) and cross-proxy writes (`KCandleProxy`, `StrategyScriptMarketplaceProxy`, `AssistantConversationProxy`) so User A's cached scripts can never leak to User B.
2. `app/infrastructure/proxy/backend-api-proxy.ts:163-248` (~86 lines) — **P0 cancellation & timeout engine**: verify caller abort (`RequestAbortedError`) vs timeout expiry (`BackendRequestTimeoutError`) distinction, `finally` timer/listener cleanup, internal option stripping before `$fetch`, and caller-abort re-check after 401 `recoverSession()`.
3. `app/composables/use-backtest-runs.ts:121-210` (~90 lines) — **Active-gated backtest polling**: verify 3 s polling stops and aborts in-flight refreshes when `active` flips `false`, scope changes while hidden defer reloading until re-activation, and `RequestAbortedError` is ignored silently.

## Known issues (not introduced here)

- None open from independent review (0 Important, 0 Security, 0 Nit remaining).
- Live K-candle SSE rendering and live-edge indicator recalculation triggers in `use-chart-indicators.ts` / `KCandleChart*.vue` are intentionally untouched here and scoped to Wave 2 (Squad 5).
