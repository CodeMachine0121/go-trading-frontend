# Review Rules

Project policy for `/review` and `/pr-prep`. Every reviewer reads this file, whichever
model or AI provider runs the review. Keep it short and concrete; add a rule when a
human finds a class of bug the review missed, or when the review keeps raising the same
false alarm.

**Last updated:** 2026-12-18

---

## Fail conditions

A hit on any of these is always `Important`, even if the code otherwise works.

- **Dependency direction broken:** `app/domain/` imports HTTP, `$fetch`, Vue, Nuxt, or any outer layer; `.vue` components import domain service/proxy directly or call `$fetch`, `useFetch`, or `localStorage`.
- **Component / Entity / Domain boundary broken:** Business rules or calculation methods placed in `.vue` components or entities (`app/domain/models/entities/`), or an entity / domain model returned across the domain → application → component boundary instead of a DTO.
- **Floating-point money:** Prices, amounts, or stop-loss monetary fields computed or stored with JavaScript `number` instead of `decimal.js`, or converted through `number` at the proxy boundary.
- **Untyped or unsafe TypeScript:** `any`, `as any`, `@ts-ignore`, `@ts-expect-error`, or `unknown`/`object`/`Record<string, any>` used for data polymorphism outside immediate narrowing boundaries or third-party SDK edges confined to `app/infrastructure/`.
- **Interface / model abstraction violations:** Data models declared as `interface` or `type` instead of `class` (outside unexported proxy wire types `XxxWire` in `app/infrastructure/proxy/` or finite string literal union types), `static` methods on models, or external service interfaces named after a provider instead of a capability (`I{Capability}Proxy`).
- **Swallowed or raw boundary errors:** Empty `catch` blocks, `catch (error: any)`, or raw `FetchError` leaked across proxy / domain service boundaries without wrapping into domain-recognizable named errors.
- **Invalid test doubles:** Hand-written fake/stub proxy classes instead of `vi.fn()` mocks typed to `I{Capability}Proxy`, or mocking Domain Service in Application tests.
- **Style / reserved-path violations:** Unscoped component styles, literal color/spacing values outside `app/assets/styles/`, or any page route starting with `/api`.

## Do not report

Never raised, at any grade. Usually what linters and formatters already enforce.

- Formatting and lint issues covered by `bun run lint` (ESLint) and `bun run lint:style` (stylelint).
- Type errors already caught by `bun run typecheck` (`nuxt typecheck`).
- Design-token or translation completeness issues already enforced by `bun run lint:tokens` and `bun run lint:translations`.
- Missing comments or docstrings on self-explanatory code.
- Naming taste or import ordering that does not violate `.claude/rules/naming.md` or `.sdd/UL-MAP.md`.

## Ignore paths

Excluded from the reviewed diff and from the size count in `/pr-prep`.

- `bun.lock`
- `.sdd/**`

## Evidence

- Every finding cites `file:line` and one concrete failing scenario (given this input or state → this wrong result).

## Sensitive paths

Any change under these paths makes the pull request `High` risk in `/pr-prep` and should
be covered by CODEOWNERS (or the platform's equivalent).

- `app/middleware/signed-in.global.ts`
- `app/pages/login.vue`
- `app/pages/pending-approval.vue`
- `app/pages/connector-authorization.vue`
- `app/application/user-session-application.ts`
- `app/application/password-change-application.ts`
- `app/application/connector-authorization-application.ts`
- `app/application/binance-trading-key-application.ts`
- `app/domain/service/user-session-service.ts`
- `app/domain/service/password-change-service.ts`
- `app/domain/service/connector-authorization-service.ts`
- `app/domain/service/binance-trading-key-service.ts`
- `app/infrastructure/proxy/user-proxy.ts`
- `app/infrastructure/proxy/session-storage-proxy.ts`
- `app/infrastructure/proxy/connector-authorization-proxy.ts`
- `app/infrastructure/proxy/binance-trading-key-proxy.ts`
- `app/infrastructure/proxy/backend-api-proxy.ts`
- `app/infrastructure/proxy/backend-request-hooks.ts`
- `app/plugins/dependencies.ts`
- `nuxt.config.ts`
- `nginx.conf`
- `.env.example`
- `.github/workflows/**`
- `Dockerfile`

## Security scanners

Scanners are configured in `.sdd/security-scanners.json` (see the review skill's
`references/security-scanners.example.json`). Without it, `/review` uses the common
scanners it finds installed plus built-in secret checks on added lines.

## Risk thresholds

Used by `/pr-prep`. Counted on changed lines outside Ignore paths.

| Level | Rule |
|---|---|
| High | Touches a Sensitive path, **or** more than 800 changed lines |
| Medium | Changes a domain interface (`app/domain/interface/**`), proxy wire contract (`app/infrastructure/proxy/**`), `package.json`, or configuration, **or** more than 300 changed lines |
| Low | Everything else |

---

## Lessons

One line per rule added after an escaped bug or a recurring false alarm, so the reason
survives.

| Date | Rule added or changed | Why |
|---|---|---|
| 2026-12-18 | Initial rules | Derived from `.sdd/PROJECT.md`, `CLAUDE.md`, `.claude/rules/`, `package.json`, and `.github/workflows/ci.yml` |
