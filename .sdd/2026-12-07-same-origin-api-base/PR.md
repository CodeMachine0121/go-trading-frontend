<!-- Title (one line, Conventional Commit style, English):
feat(deploy): call the trading service through the console's own /api
-->

> **Merge is human-only, and only AFTER the deploy route is live.** Do not auto-merge. Merge this PR only once
> `go-trading-deploy` `perf/s8-same-origin-api-ingress` is merged, synced, and has passed **Phase A** of the S8
> operator runbook (`worktrees/_swarm/s8-runbook.md`, curl gate A.3 + soak A.4). This PR is runbook **Phase B**
> (B.0 record the rollback tag → B.1 merge → B.2 rollout → B.3/B.4 checks). Merged without the route, every
> console call to `/api` gets `502` from nginx.
>
> **Before merging: syntax-check `nginx.conf`.** No nginx binary or Docker daemon was available locally, so the new
> `location` blocks were reviewed by reading only, never executed. Run either:
> ```bash
> docker run --rm -v "$PWD/nginx.conf:/etc/nginx/nginx.conf:ro" nginxinc/nginx-unprivileged:1.27-alpine nginx -t
> # or a full image build (also proves the bundle bakes /api):
> docker build -t s8-frontend-check . && docker run --rm -d -p 18080:8080 --name s8fe s8-frontend-check
> curl -s -o /dev/null -w '%{http_code}\n' localhost:18080/api/trading-symbols   # 502
> curl -s -o /dev/null -w '%{http_code}\n' localhost:18080/health                # 200
> curl -s -o /dev/null -w '%{http_code}\n' localhost:18080/spot-trade-journal    # 200
> docker rm -f s8fe
> ```
>
> Other S8 PRs: `go-trading-deploy` `perf/s8-same-origin-api-ingress` (route, merge first) and `go-trading`
> `perf/s8-cors-preflight-max-age` (preflight cache 600 s → 7200 s for remaining cross-origin callers; independent).

## Risk: Medium

- Deployment/runtime configuration changes — `Dockerfile` (baked backend address default → `/api`), `nginx.conf`
  (new `/api` 502 locations)
- Size: 123 changed lines outside `.sdd/` (+123 / −4, of which 96 are new tests) — below the 300/800 thresholds
- Sensitive paths: none defined (`.sdd/REVIEW.md` does not exist in this repository; default thresholds applied)
- Owners required: none found (no code-owners file)
- Operational coupling (not a threshold rule, stated so it is not missed): this is the production cutover step and
  depends on a cluster route in another repository; ordering is enforced only by the human-only merge above.
- Spec conformance was not audited (`CONTRACT.md` absent).

## Summary

The deployed console now calls the trading service through its own site (`go-trading.coding-afternoon.com/api/...`)
instead of `trading-api.coding-afternoon.com`, so browsers stop sending a permission (CORS preflight) round trip
before almost every call — chart loads, live candle follow, journal filters and connector approval all become a single
trip. A trading address written with an extra trailing slash no longer produces doubled slashes. If the `/api` route
ever goes missing, the console's file server refuses those calls with a gateway failure instead of answering them
with the console page. Local development (`bun run dev` → `http://localhost:8080`) is unchanged, and no console page
may use an address beginning with `/api`.

## Changes

| Area | What changed | Lines |
|---|---|---|
| Image build | Default baked backend address `/api`; comment explains the Traefik route and the `--build-arg` override for a standalone `docker run` | +9 / −1 |
| Static file server (nginx) | `location = /api` and `location ^~ /api/` return 502; header comment updated; `/health`, `/_nuxt/`, SPA fallback unchanged | +15 / −2 |
| Composition root | Trailing slashes trimmed from the backend address at its single read | +3 / −1 |
| Proxy tests | New specs pin `/api/...` request addresses for `BackendApiProxy` subclasses (health, symbols, connector approval) and both live candle feeds | +96 / −0 |
| Docs | PRD/ARCH, project overview (infrastructure row, reserved `/api` prefix), review report | `.sdd/` only |

## Testing

- `NUXT_TELEMETRY_DISABLED=1 HOME=/tmp bun run verify` on `09d0b3bc` (run now): exit 0 — eslint, stylelint, design
  tokens, translations, `nuxt typecheck` green; Vitest **384/384 files, 5786/5786 tests passed**.
- Not run locally: `nginx -t`, `docker build` (no nginx / Docker daemon) — see the pre-merge note above.
- Spec conformance: not audited (`CONTRACT.md` absent).
- Independent review: 1 round, reviewer Claude Opus 5.5 (Anthropic), fresh context — **PASS**; 0 Important, 1 Nit
  (open, follow-up), 0 Pre-existing; security findings 0. No scanners installed (built-in secret check: 0 candidates).
- Post-deploy proof is runbook B.3/B.4: served bundle shows `backendBaseUrl:"/api"`, zero `OPTIONS` requests in
  DevTools, SSE `200` on `/api/.../live`, connector consent approve/deny works.

## How to revert

No schema or data change; no runtime flag (the address is baked at build time).
- **Fast (≈1–2 min):** in `go-trading-deploy`, set `go-trading-frontend/kustomization.yaml` `newTag` back to the tag
  recorded at runbook B.0 (quoted), push, hard-refresh the Argo app — runbook R1. The old bundle calls
  `trading-api.*`, which stays up with the console origin still allowed.
- **Durable:** revert this PR's merge commit (`git revert -m 1 <merge>`) on `main`, otherwise the next frontend merge
  re-ships `/api`. Keep frontend merges frozen until the revert lands.
- Never remove the deploy `/api` route while an `/api` build is being served (frontend first, route second).

## Where to look first

1. `nginx.conf:60-70` (~11 lines) — the two `/api` locations must not shadow `/health`, `/_nuxt/` or `location /`, and
   must be syntactically valid (never executed locally; run `nginx -t`).
2. `Dockerfile:27-35` (~9 lines) — the new default `/api` is the only source of the deployed address (CI passes no
   `build-args`), and the local override hint is correct.
3. `app/plugins/dependencies.ts:107-109` (~3 lines) — the trim happens at the single read of the config and feeds every
   proxy and both live feeds.

## Known issues (not introduced here)

- Nit R1-1 (open, **post-cutover follow-up**): `app/domain/errors/backend-unreachable-error.ts` and the
  `app/locales/*` copies still tell the operator to check `CORS_ALLOWED_ORIGINS`; after cutover the console calls its
  own origin, so that hint points at a setting no longer involved. Reword in a separate change after Phase B.
- Accepted edge: the backend's Gin `RedirectTrailingSlash` turns `/api/foo/` into `301 /foo`; no proxy path ends with `/`.
- A standalone `docker run` of the new image has no Traefik in front, so `/api` returns 502 by design; build with
  `--build-arg NUXT_PUBLIC_BACKEND_BASE_URL=http://localhost:8080` for local container use.
