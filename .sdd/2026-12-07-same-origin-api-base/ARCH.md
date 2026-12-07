# Same-Origin Trading Address for the Deployed Console — Architecture Design

**Status:** Confirmed
**Source PRD:** `.sdd/2026-12-07-same-origin-api-base/PRD.md`
**Tech context:** Nuxt 3 (`ssr: false`, `nuxt generate`) · nginx-unprivileged static image · Clean Architecture
(`.vue` = Controller → Application → Domain ← Infrastructure Proxy)
**Paired change:** `go-trading-deploy` `.sdd/2026-12-07-same-origin-api-route/` (must be live and verified first)

---

## 1. Design Goal & Guiding Principle

- **In one sentence:** Bake `/api` as the deployable image's default trading address, normalise a trailing slash
  once at the composition root, and make nginx refuse `/api` itself so a missing cluster route fails loudly.
- **Guiding principle:** The base URL is configuration, not behavior. Every proxy already builds
  `${baseUrl}${path}` and hands it to the browser's `fetch` / `$fetch`, both of which resolve a relative URL
  against `window.location.origin`. So no proxy logic changes; only the value and its single entry point do.

---

## 2. Change Scope

| Area | Action | What / Why |
| :--- | :--- | :--- |
| `Dockerfile:26` | **Modify** | `ARG NUXT_PUBLIC_BACKEND_BASE_URL=/api` (was `https://trading-api.coding-afternoon.com`); comment explains the Traefik route and the `--build-arg` override for a standalone `docker run` |
| `app/plugins/dependencies.ts:107` | **Modify** | `runtimeConfig.public.backendBaseUrl.replace(/\/+$/, '')` with a one-line why-comment |
| `nginx.conf` | **Modify** | Before `location /`: `location = /api { return 502; }` and `location ^~ /api/ { return 502; }`; header comment updated (API now arrives on this host but is routed by Traefik before nginx) |
| `tests/infrastructure/proxy/backend-api-proxy-same-origin.spec.ts` | **Add** | Relative base `/api` produces `/api/<route>` for `$fetch` (health, a GET with query, a POST, the consent approval) |
| `tests/infrastructure/proxy/live-k-candle-proxy-same-origin.spec.ts` | **Add** | Relative base `/api` produces `/api/k-candles/live?symbol=…` and `/api/contract-k-candles/live?symbol=…` with the bearer header |
| `.sdd/PROJECT.md` | **Modify (docs, lead)** | Infrastructure row and Known Technical Debt were stale (said no Docker / no CI) |
| `nuxt.config.ts` | **Not touched** | `backendBaseUrl: 'http://localhost:8080'` stays the dev default (PRD US-04) |
| `.github/workflows/ci.yml` | **Not touched** | CI passes no `build-args`; the Dockerfile default is the single source |
| `app/infrastructure/proxy/*.ts` | **Not touched** | Already relative-URL safe (`new URL()` is never applied to the base) |
| `app/domain/errors/backend-unreachable-error.ts` + locales | **Not touched** | Copy mentions `CORS_ALLOWED_ORIGINS`; reword later, not during cutover |
| `scripts/shots.mjs` | **Not touched** | Has its own `SHOTS_BACKEND` default |

New spec files instead of extending `backend-api-proxy.spec.ts` / `live-k-candle-proxy.spec.ts`: Squad 5 edits
`live-k-candle-proxy.ts` and its spec in parallel; separate files avoid merge conflicts. The suffix form follows
existing precedent (`backtest-proxy-contract.spec.ts`, `strategy-bot-proxy-directions.spec.ts`).

---

## 3. New Classes / Modules

None. No new production type is introduced; the trim is one expression at the composition root (no helper,
no `utils.ts`, no static — per `.claude/rules/code-style.md` and `architecture.md`).

---

## 4. Modified Components

| Component | Current role | Change needed |
| :--- | :--- | :--- |
| Composition root `app/plugins/dependencies.ts` | Reads `runtimeConfig.public.backendBaseUrl` once and passes it to all `BackendApiProxy` subclasses and both `LiveKCandleProxy` instances | Trim trailing slashes on that single read |
| `Dockerfile` builder stage | Bakes the public runtime config into the static bundle at `bun run generate` | Default value `/api` |
| `nginx.conf` server block | Serves `/health`, `/_nuxt/`, SPA fallback `/200.html` | Add the two `/api` 502 locations so the SPA fallback can never answer an API call with `200 text/html` |

---

## 5. Component Relationships

```mermaid
flowchart LR
    Build[Docker build ARG /api] --> Bundle[window.__NUXT__.config.public.backendBaseUrl = /api]
    Bundle --> Root[dependencies.ts trim trailing slash]
    Root --> BAP[BackendApiProxy subclasses: $fetch /api/...]
    Root --> LKP[LiveKCandleProxy x2: fetch /api/.../live]
    BAP --> Same[go-trading.coding-afternoon.com/api/*]
    LKP --> Same
    Same -- Traefik route present --> GT[go-trading]
    Same -- route missing --> NG[nginx 502]
```

---

## 6. Traceability (PRD scenario → component → proof)

| PRD scenario | Component(s) | Automated proof | Operator proof (runbook Phase B) |
| :--- | :--- | :--- | :--- |
| A chart load goes through the console's own site | `Dockerfile` default + `BackendApiProxy` (via `KCandleProxy`) | `backend-api-proxy-same-origin.spec.ts`: `$fetch` called with `/api/k-candles/series?...` | DevTools: series request on `go-trading.../api/...`, zero `OPTIONS` |
| Following live candles goes through the console's own site | `LiveKCandleProxy` | `live-k-candle-proxy-same-origin.spec.ts`: `fetch` called with `/api/k-candles/live?symbol=BTCUSDT` and `Authorization: Bearer …` (spot and contract routes) | DevTools: `/api/k-candles/live` 200 EventStream |
| Approving a connector goes through the console's own site | `ConnectorAuthorizationProxy` → `BackendApiProxy` | same-origin spec: approval POST to `/api/oauth/authorization-requests/<id>/approval` | Consent approve/deny on `/connector-authorization?request=…` |
| The trading address is written with an extra slash at the end | `dependencies.ts` trim | Review of the one-line change (the plugin has no unit harness); `NUXT_PUBLIC_BACKEND_BASE_URL=/api/ bun run generate` + runtime check is optional | — |
| A trading call reaches the console's file server | `nginx.conf` `/api` locations | Optional `docker build` + `curl -i localhost:8080/api/trading-symbols` → 502 | Rollback drills only |
| Console screens are unaffected by that refusal | `nginx.conf` `location /` unchanged | Optional `curl -I localhost:8080/spot-trade-journal` → 200 html | — |
| Running the console locally | `nuxt.config.ts` default untouched | `git diff` shows `nuxt.config.ts` unchanged; existing proxy specs keep `http://localhost:8080` | `bun run dev` smoke |

---

## 7. Rollout Constraint

Merge only after the deploy route passes runbook Phase A. Rollback is the frontend image tag in
`go-trading-deploy/go-trading-frontend/kustomization.yaml` (and a revert of this change on `main` so the next CI
run does not re-ship `/api`); never remove the cluster route while a `/api` build is served.
