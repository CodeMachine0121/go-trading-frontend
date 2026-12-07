# Review Report — 2026-12-07-same-origin-api-base

Rules: .sdd/REVIEW.md — **missing**. Not created (project policy needs the user's consent). Fail conditions
were taken from `CLAUDE.md` "不可妥協的幾條" and `.claude/rules/*` instead.
Design: `.sdd/2026-12-07-same-origin-api-base/ARCH.md`
Base branch: main

Rounds are appended in order. Never edit a past round; record fixes and dismissals in
later rounds and in the Dismissals table.

---

## Round 1 — PASS

- Date: 2026-12-07
- Reviewer: Claude Opus 5.5 (Anthropic), agent `s8-review-fe` — fresh context: yes
- Reviewed: `ca14c9ce..1e31c83d` · working tree clean (HEAD `1e31c83d` landed mid-review; it only adds 5 lines to
  `PRD.md`, which is not a review input — the code under review is identical to `c1be7011`)
- Files reviewed: 7 (`Dockerfile`, `app/plugins/dependencies.ts`, `nginx.conf`, two new specs, `.sdd/PROJECT.md`,
  `ARCH.md`) · ignored: `PRD.md` (author framing)
- Verification: `bun run verify` green — eslint, stylelint, tokens, translations, `nuxt typecheck`,
  vitest 384 files / 5786 tests passed
- Scanners: none installed (sec_scan ran with defaults, built-in secret check only, 0 candidates) · KEV data: 2026-12-07
- Ceiling: no SAST / dependency scanner ran; no nginx binary locally, so nginx behaviour is reasoned from the
  config, not executed; the Docker image was not built
- Actively exploited (KEV), anywhere in the repo: none reported

### What was checked

- **Every backend-URL construction path.** `runtimeConfig.public.backendBaseUrl` is read in exactly one place
  (`app/plugins/dependencies.ts:109`) and handed to all `BackendApiProxy` subclasses and both `LiveKCandleProxy`
  instances. Both build by string concatenation (`backend-api-proxy.ts:168`, `live-k-candle-proxy.ts:69`) and pass
  the result to `$fetch` / `fetch`, which resolve a path-relative URL against the page origin. No `new URL(base)`
  exists; the only `new URL()` (`connector-return-address-vo.ts:31`) parses the backend's absolute `redirectTo`, not
  the base — unaffected. No `href`, `window.location`, download link or OAuth hand-off is built from the base.
- **Trailing-slash trim.** `.replace(/\/+$/, '')`: `/api/` → `/api`, `/` → `''` (root-relative, still same origin),
  absolute bases unchanged. Typed `string` (typecheck green).
- **SSE live proxy.** Same concatenation; specs pin `/api/k-candles/live?symbol=…` and the contract route with the
  bearer header. A 502 from nginx falls into the proxy's existing non-OK handling (no HTML parsed as a stream).
- **nginx precedence.** `location = /api` (exact) and `location ^~ /api/` (prefix, longer than `/`, `^~` suppresses
  regex — there are no regex locations). `/health` (exact) and `/_nuxt/` are untouched and do not overlap;
  `location /` is byte-identical. `/apiary` or `/api-docs` fall to the SPA fallback (and k8s `Prefix` matching is
  per path element, so Traefik will not steal them either). No page under `app/pages/` starts with `/api`.
- **Dockerfile / CI.** CI `build-push-action` passes no `build-args`, so the Dockerfile default is the single source.
  The default change alters the `ARG`/`ENV` instructions, so the GHA layer cache is invalidated from that point and
  `bun run generate` re-runs — no stale bundle with the old URL can be served from cache.
- **Rollback.** Rolling the image tag back yields the old absolute `trading-api` bundle; the deploy branch keeps the
  `trading-api` host and `CORS_ALLOWED_ORIGINS` includes the console origin, so old images keep working. The failure
  direction (route removed while an `/api` image is live) now returns 502 instead of `200 text/html` — documented in
  ARCH §7 and the Dockerfile comment.
- **Security.** Identity is a bearer header, not a cookie, so same-origin does not open CSRF. Traefik routes to the
  same backend that `trading-api` already exposes, so no new backend surface is reachable. The backend serves no
  HTML (`grep` for `c.HTML` / `text/html` / `c.Redirect` in `go-trading` finds none), so moving it onto the console
  origin does not create a script-execution surface there. CORS middleware never rejects same-origin requests.
  No secrets in the diff.
- **Repo rules.** No `any`/`@ts-ignore`, no new helper/static, `$fetch`/`fetch` only in proxies, tests use
  `vi.fn`/`vi.stubGlobal` (no hand-written fakes), specs live under `tests/` mirroring `app/`.

### Findings

| ID | Grade | Tags | Location | Failing scenario | Status |
|----|-------|------|----------|------------------|--------|
| R1-1 | Nit | | app/domain/errors/backend-unreachable-error.ts (+ `app/locales/*/strategy-script.ts`, `backtest.ts`) | After cutover the console calls its own origin, so an unreachable-backend message that points the operator at `CORS_ALLOWED_ORIGINS` sends them to a setting that is no longer involved. Declared out of scope in ARCH §2; reword after cutover | open |

### Spec gaps

- None.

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
