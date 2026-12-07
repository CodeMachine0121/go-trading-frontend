# Product Requirements Document (PRD)

**Status:** Finalized
**Version:** v1.0 (2026-12-07)
**Owner:** James Hsueh
**Stakeholders:** Console users, the operator who runs the cutover

---

## 1. Background & Goal (Why & Goal)

- **Problem Statement:** The deployed console talks to the trading service on a different site
  (`trading-api.coding-afternoon.com`). Because of that, the browser first asks the trading service for
  permission before almost every call, and only then sends the real call — two trips across the internet
  where one would do. Panning a chart, switching symbols or filtering the journal all feel that extra trip.
- **Expected Outcome:** The deployed console talks to the trading service through its own site
  (`go-trading.coding-afternoon.com/api`, delivered by the deploy repository first). Every call becomes a single
  trip and the browser never needs to ask permission first.
- **Out of Scope:**
  - Local development: `bun run dev` keeps talking to `http://localhost:8080` exactly as today.
  - Screenshot script (`scripts/shots.mjs`) keeps its own backend default.
  - Wording of the "cannot reach the trading service" messages (they mention the allowed-origins setting; left
    unchanged during the cutover).
  - The route on the cluster (deploy repository) and anything in the trading service.

---

## 2. User Personas

- **Primary Role(s):** Console user; the operator.
- **Usage Context:** Every console screen after the next deployment.

---

## 3. User Stories & Acceptance Criteria

### US-01 — The deployed console calls the trading service through its own site [priority: P0]
**As a** console user, **I want** every call the console makes to go through the console's own site,
**so that** each action costs one trip instead of two.

```gherkin
Scenario: A chart load goes through the console's own site
  Given the deployed console is configured to reach the trading service through its own site
  When the user opens the market chart for BTCUSDT
  Then the candle request goes to the console's own site under the trading prefix
  And the browser does not ask for permission before sending it

Scenario: Following live candles goes through the console's own site
  Given the deployed console is configured to reach the trading service through its own site
  When the user follows BTCUSDT live on the market chart
  Then the live candle feed is opened on the console's own site under the trading prefix
  And the user's sign-in travels with it

Scenario: Approving a connector goes through the console's own site
  Given the deployed console is configured to reach the trading service through its own site
  When the user approves a connector on the connector consent screen
  Then the approval is sent to the console's own site under the trading prefix
```

### US-02 — A stray slash in the configuration does not break calls [priority: P1]
**As the** operator, **I want** the console to work whether the trading address is written with or without a
final slash, **so that** a one-character typo cannot break every call.

```gherkin
Scenario: The trading address is written with an extra slash at the end
  Given the operator wrote the trading address with an extra slash at the end
  When the console checks whether the trading service is up
  Then the check reaches the trading service's health answer
  And the address the console asks for contains no doubled slash
```

### US-03 — A missing route fails loudly instead of pretending to work [priority: P1]
**As the** operator, **I want** a trading call that wrongly lands on the console's file server to fail
visibly, **so that** a broken route is noticed at once instead of showing a blank or confusing screen.

```gherkin
Scenario: A trading call reaches the console's file server
  Given the route that carries trading calls on the console's site is missing
  When the console asks for the symbol list under the trading prefix
  Then the console's file server refuses the call as a gateway failure
  And it does not hand back the console page in its place

Scenario: Console screens are unaffected by that refusal
  Given the route that carries trading calls on the console's site is missing
  When the user opens the spot trade journal screen directly
  Then the spot trade journal screen is shown
  And only its trading calls fail, each shown as a trading service failure rather than as missing data
```

### US-04 — Local work is unchanged [priority: P1]
**As a** developer, **I want** local development to keep using the local trading service, **so that** nothing
about my daily workflow changes.

```gherkin
Scenario: Running the console locally
  Given the developer starts the console with the development server and no override
  When the console checks whether the trading service is up
  Then the check is sent to the local trading service on port 8080
```

---

## 4. Business Flow & Logic

The trading address is fixed when the deployable console is built. The deployable build now defaults to the
console's own site under `/api`; a local container build can still point elsewhere by passing a different value
at build time. Development runs never read the build default.

**Rule — reserved trading prefix:** no console screen address may begin with `/api` — not `/api/...`, and not
any address that merely starts with those four characters (such as `/apiary`). On the deployed site everything
that begins with `/api` is handed to the trading service before the console sees it, so such a screen could never
be opened. Any new page route must be checked against this rule.

---

## 5. Non-Functional Requirements

- Release order: the deploy repository's `/api` route must be live and verified before this change is merged.
- Already-open browser tabs keep working on the old address until they reload; the trading service keeps
  allowing the console's site, so both work during the switch and after a rollback.
