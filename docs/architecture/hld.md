# High-level design — small-hotel PMS

Status: active (accepted direction per ADR-0001, accepted
2026-10-23; outlines, not build detail). Owned by `architect`. This
document describes subsystem boundaries and their responsibilities.
It states no schema detail (`docs/architecture/erd.md`), no state
detail (`docs/architecture/state-machine.md`), no endpoint detail
(`docs/technical/api-spec.md`); per-module runtime notes below are
planning envelopes under the accepted ADR-0001 mapping.

Source requirements: `docs/requirements/mvp-requirements.md` (43 FRs /
14 NFRs) and `docs/product/mvp-scope.md`. Nothing here adds product
behaviour; all behaviour stays owned by `product-owner` and
`business-analyst`.

## 1. Context view

Actors: front-desk staff, manager, and hotel owner (the three roles;
guests have no sign-in per `NFR-SEC-1`). The system runs as one
on-premise installation per property and keeps working without
internet (`NFR-AVL-1`). There are no external integrations in the MVP:
no OTA/channel manager, no payment provider, no accounting export
(product scope, out of scope). The only outward flows are printed or
messaged artefacts (confirmations, invoices, receipts, reports) and
on-premise data export/backup (`FR-ADM-5`).

## 2. Container view

The installation is composed of the modules in section 4, each a
separately deployable container (see
`docs/architecture/system-architecture.md` for the deployable
topology), plus one shared database engine holding one dedicated
schema per module, plus Nginx as the single entry point and
reverse proxy on the hotel premises. Modules never share a
store (never shared tables even inside the shared engine); they
interact only through the named contracts in section 4.

## 3. Component view (per module)

Each module exposes its contract (section 4), enforces its own data
ownership, records its audit entries (`NFR-AUD-1`), and reads hotel
configuration from the Admin module at startup and on change. Shared
cross-cutting rules:

- Identity/RBAC: a single identity component (inside the Admin
  module) issues sessions; every module enforces role checks per
  `FR-ADM-2` / `NFR-SEC-1`, and every record carries UTC-offset
  timestamps rendered in hotel-local time (`NFR-TZ-1`).
- Audit trail: the owning module of each change records actor and
  timestamp immutably (`NFR-AUD-1`); there is no on-screen audit log
  view in the MVP (Later product capability) — recording only.
- Reporting read model: the Reporting module keeps its own read
  model, fed by domain events from the owning modules; it never
  reads other modules' stores directly.
- Per-hotel workflow customisation boundary: configurable items
  (section 6) live as data in the owning modules, editable through
  the desk with no code changes; the lifecycle order itself is fixed
  and not configurable.

## 4. Module boundary table

Every module has exactly one owning side and one data-store
ownership statement. Contracts are named. Candidate technologies are
proposals only.

| Module | Responsibility (FRs served) | Data ownership (one store owner) | Exposed contract | Proposed runtime / footprint (envelope note, `proposed`) |
|---|---|---|---|---|
| Reservations | Direct reservations, modify/cancel, walk-in, calendar, no-show, check-out completion (`FR-RES-*`, `FR-DEP-1`) | Owns the reservation store: reservations, holds, cancellation records; no other module writes it | `ReservationService` (HTTP/gRPC); emits `ReservationEvents` | Go service (~30–50 MB RAM): static binary fits 2*4*50; goroutines serve the `NFR-CON-1` paired-booking guard; dedicated schema in the shared engine |
| Stay (front desk) | Check-in, check-out, room moves, early/late times, arrivals/departures (`FR-FDK-*`) | Owns the stay store: stays, room assignments, move history; no other module writes it | `StayService` (HTTP/gRPC); emits `StayEvents` | Node.js/TypeScript service (~100–150 MB): CRUD fit; shares one runtime with Rooms/Guests/Admin; dedicated schema in the shared engine |
| Rooms | Inventory, housekeeping states, out-of-order blocks, room setup (`FR-RMS-*`) | Owns the room store: rooms, room types, status history, blocks; no other module writes it | `RoomInventoryService` (HTTP/gRPC); emits `RoomStateEvents` | Node.js/TypeScript service (~100–150 MB): shared runtime with Stay; dedicated schema in the shared engine |
| Rates & Availability | Rate plans, availability counts, discounts, stay restrictions, price basis (`FR-RTE-*`) | Owns the pricing store: rate plans, restrictions, discount definitions, quoted price bases; no other module writes it | `PricingService` (HTTP/gRPC); emits `RateEvents` | Go service (~30–50 MB): quote latency for `NFR-PERF-1`; shares the Go toolchain; dedicated schema in the shared engine |
| Guests | Profiles, preferences, repeat-guest flag, confirmations (`FR-GST-*`) | Owns the guest store: guest profiles, preferences, stay links; no other module writes it | `GuestService` (HTTP/gRPC); emits `GuestEvents` | Node.js/TypeScript service (~100–150 MB): CRUD fit; shared runtime; dedicated schema in the shared engine |
| Billing | Folios, charges, payments, taxes/fees, day-close, settlement gate (`FR-BIL-*`) | Owns the folio store: folios, folio lines, payments, tax/fee rules, day-close totals; no other module writes it | `BillingService` (HTTP/gRPC); emits `FolioEvents` | Java 21 on Spring Boot, JVM mode (~350 MB RSS `estimate`): native `BigDecimal` money arithmetic in the team's main-stack framework; footprint math in `candidate-architectures.md` [section 8](candidate-architectures.md); Quarkus JVM-slim is the named footprint fallback; a second Spring-context service is explicitly out on 2*4*50; dedicated schema in the shared engine |
| Reporting | Occupancy, revenue, daily sheet, housekeeping reports (`FR-RPT-*`) | Owns the reporting read-model store, rebuilt from domain events; source records stay with their owning modules | `ReportingService` (HTTP read API) | Go service (~30–50 MB): event consumer + read API; no Python data stack needed at 50-room scale; own read-model schema in the shared engine |
| Admin & Config | Hotel profile, users/roles, room/rate setup, export/backup, per-hotel customisation values (`FR-ADM-*`, `FR-CUS-*`) | Owns the config store: hotel profile, users, roles, custom field/policy definitions, backup records; no other module writes it | `AdminService` (HTTP/gRPC); emits `ConfigChangedEvents` | Node.js/TypeScript service (~100–150 MB): config CRUD + identity sessions; shared runtime; dedicated schema in the shared engine |

Store note (shared engine, dedicated stores): the MVP uses one
shared database engine (accepted default PostgreSQL per ADR-0001,
accepted 2026-10-23; MySQL stays the named fallback) holding one
dedicated schema per module. Logical ownership is unchanged —
never shared tables, never cross-module reads — but a single
engine process (~256 MB) replaces eight engines to fit 2*4*50.
No new modules, no boundary changes: this section only records a
proposed runtime and footprint note per module.

## 5. Booking/availability path

A reservation request flows: desk client -> Reservations (validates
against Rates & Availability via `PricingService`: stay restrictions
and price basis; the sellable count is a desk-facing overview, not the
guard's ceiling since #631) -> derives the guard's ceiling from
`RoomInventoryService.CheckRoomTypeSellability` for the type and dates
(the date-ranged room inventory net of blocks, read server-side and
fail-closed, section 19) -> creates the reservation and emits
`ReservationEvents`. Simultaneous bookings for the last sellable unit
resolve in the Reservations store so exactly one succeeds
(`NFR-CON-1`); simultaneous check-ins into one room resolve in the
Stay store (`NFR-CON-2`). Overbooking refusal names the conflict
(error semantics: `docs/technical/error-handling.md`).

From #632 on, the price basis in that flow is not the caller's: the
frozen total and discount name are re-derived from a `QuotePrice` read
taken during the create or modify request, and a request asserting a
different total is refused rather than booked (section 18).

Only active bookings (`confirmed`, `checked-in`) hold a unit: a booking
completed by a check-out (`closed`, section 16) contributes nothing to
the count and blocks no overlap the moment the close commits, so a
same-day arrival is not refused because a departed guest's booking is
still on file (`FR-DEP-2`, Refs #646). The booking's recorded dates are
not rewritten on an early departure; the state is what releases the
remaining nights.

## 6. Per-hotel workflow customisation boundary

Configurable as data (no code changes): required guest fields,
check-in/out times, cancellation reasons and wording, no-show rules,
open-balance check-out approval, charge items, taxes/fees,
restrictions, discounts (`FR-CUS-*`, requirements section 3.1).
Fixed in the MVP and not configurable: lifecycle order, one folio per
stay, one property per installation, the three roles, no event-driven
automation, cash and card only (requirements section 3.2). The Admin
module stores the configuration; owning modules enforce it and record
each change with actor and timestamp (`NFR-AUD-1`).

## 7. On-premise single-property deployment topology (summary)

One property runs one instance: Nginx, one container per module,
one shared database engine with one dedicated schema per module,
and an on-premise backup target — all fitting a single 2*4*50
host by default (per-module resource budget in
`docs/architecture/system-architecture.md` [section 3](system-architecture.md)), with the
small-cluster variant spreading the same components across 2–3
such hosts. Detail — containers, stores, proxy, backup target,
and the chain-ready non-MVP direction — lives in
`docs/architecture/system-architecture.md`. `NFR-DEP-1` holds: one
installation serves exactly one property.

## 8. Monorepo CI strategy and versioning

- Layout: one top-level directory per module plus shared contract
  definitions; each module carries its own build/test/run
  instructions.
- CI: one pipeline with per-module jobs for its own stack (three
  toolchains in the primary mapping: Node.js, Go, and one Spring
  Boot Java), a
  contract-check stage (consumer contracts against provider
  modules), and a packaging stage that bundles the whole system
  into the release bundle installed by the canonical
  `script/install.sh` (the installer path CI proves on every run),
  with the Ansible playbook as the offline-friendly alternative
  implementing the same steps. No CI workflow
  files were added by the change that wrote this section (out of
  scope at the time); the strategy was recorded here for the later
  pipeline issue. Pipeline note (landed after this section was
  written): the pipeline has since landed as
  `.github/workflows/ci.yml` and gates merges (#121). The strategy
  text itself is unchanged.
- Versioning: one repository tag versions a system release for a
  property; per-module versions are recorded in the release notes
  for traceability. Contract changes are versioned and announced;
  breaking changes require a deliberate decision, never a side
  effect.

## 9. Development strategy (options, not decided)

The candidate structures, per-hotel customisation mechanisms,
walking-skeleton scope, contract-first sequencing, and trade-offs
live in `docs/architecture/candidate-architectures.md` (active). That
document decides nothing: it lays out options with a recommendation under the
accepted ADR-0001 direction. The CI/versioning approach in section 8
above describes the accepted Candidate A (polyglot) shape; the
per-stack CI jobs, packaging detail, and environment inventory it
implies are DevOps follow-up work. The stack direction is chosen
(ADR-0001 accepted 2026-10-23); only measurement validation (the
OQ-C12 spike) remains.

## 10. Owner-acceptance checklist

- [ ] The owner confirms the eight module boundaries and their single
  data-store owners in section 4.
- [ ] The owner confirms the named contracts are the only
  cross-module interaction (no shared stores).
- [ ] The owner confirms chain-scale stays a non-MVP direction.
- [ ] The owner confirms all candidate technologies remain
  `proposed` and none is treated as decided.
- [ ] The owner confirms the CI/versioning approach in section 8.
- [ ] The owner has read the candidate options in
  `docs/architecture/candidate-architectures.md`; no direction is
  chosen by this checklist — the stack choice is recorded through
  the ADR-0001 acceptance answers.

Retirement note (2026-10-23): ADR-0001 was accepted (recorded on
issue #28 and in `docs/project/decision-log.md` D-7), so this
checklist is retired as satisfied. The unchecked boxes above are kept
as history and are not re-voted here; the acceptance answers live in
`docs/architecture/decisions/adr-0001-monorepo-polyglot.md`
(Owner acceptance).

## 11. Desk UI migration shell (`/app/`) — scaffold (Refs #291)

Decision: ADR-0003 (accepted 2026-10-25) migrates the desk UI to
Vue 3 + Vite, CSR-only, static `dist/` served by the existing
Nginx. This section records the scaffold slice only (issue #291,
follow-up 1 of the ADR-0003 section 4 split plan): a placeholder shell
under `/app/` with no app routes. Real screen routes, the
catalogue layer, and decommission of the old pages are later
follow-ups and change nothing here.

Subsystem shape (parallel run throughout migration):

- New presentation subsystem: Vite + Vue 3 + Vue Router (history
  mode) + Pinia + TypeScript, built with Vite `base '/app/'` to a
  static `dist/` that is packaged into the Nginx image. No SSR
  runtime; no backend or contract change.
- Nginx serves the shell from a dedicated block alongside the
  untouched legacy pages: `location /app/` with `try_files $uri
  $uri/ /app/index.html;` (fallback is `/app/index.html`, NOT
  `/index.html` — owner-mandated correction carried from ADR-0003).
  Legacy static pages stay untouched at `/`; the `/docs` Swagger
  mirror stays intact.
- Shared Bearer API client plus one Pinia session store replace
  the per-page copy-pasted token blocks; single 401-to-sign-out
  path; token persistence is `sessionStorage` (survives reload,
  dies with the tab — see the delta in
  `docs/technical/security-threat-model.md` [section 4](../technical/security-threat-model.md) and ADR-0003
  Consequences).
- One new CI job (Node 22 + `npm ci` + build + test, matching the
  existing Node matrix) keeps the shell green; the change is
  purely additive.
- Placeholder route only: exactly one route renders; no app
  routes beyond the placeholder. Print routes are reserved to live
  under `/app/print/` (owner correction carried; no print route is
  implemented in this slice).

Flows with happy path + failure/rollback path (mermaid, with edge
traces to the intended `app/` files the implementation PR must
create) live in `docs/architecture/lld.md` [section 11](lld.md): placeholder
render, shared-client 401-to-sign-out, and offline
banner/manual retry (explicitly no write queueing — desk actions
are synchronous authoritative ops, per ADR-0003 criterion 9).

Rollback: revert the single implementation PR and remove the
`/app/` location block; the old static files remain in place, so
there is no data migration in either direction.

## 12. Desk UI styling pass (Refs #338) — presentation only

Phase 1 UI contract (product-owner contract comment on #338,
proposed tier T2 — reader-visible UI change, no behaviour change):
the Vue desk under `/app/` becomes MVP-usable for a non-technical
stand-in. The requirements delta lives in
`docs/requirements/mvp-requirements.md` [section 8](../requirements/mvp-requirements.md) (`FR-DSP-*`,
`NFR-DSP-*`, landed via #344); the build-ready decomposition and
per-flow diagrams live in `docs/architecture/lld.md` [section 12](lld.md). This
section records only the subsystem-boundary position.

No new subsystem, no boundary change, no contract change:

- Presentation only. The six existing routes (`/app/`,
  `/app/book`, `/app/stay`, `/app/folio`, `/app/print`,
  `/app/admin` — router in `app/src/router.ts:24-60`, plus the
  placeholder catch-all at :55-59) are the
  complete set; no screen or flow is added, removed, or renamed.
  All module boundaries (section 4), named contracts, and data-store
  ownership statements stand unchanged.
- Styled shell. One top-nav shell (Desk · Book · Stay · Folio ·
  Print · Admin, then the compact `VI | EN` locale pill and an
  account disclosure carrying the signed-in user name and Sign out;
  active-route highlight; single centred content column, max width
  1100px; shell-owned sign-in gate replacing the per-screen
  sign-in copies) wraps the existing screen SFCs. The disclosure
  keeps the bar a single 60px design row (Refs #564; edge trace in
  [section 12.3](lld.md)). The admin
  console additionally hides every management section from
  front-desk callers as a cosmetic layer over the server-side
  `FORBIDDEN` refusals (Refs #355); behaviour — who may do what —
  is unchanged. The offline
  banner and manual retry stay exactly as they are
  (`app/src/App.vue:1-28`, `app/src/api/client.ts:44-85`).
- Restyle pointer. Desk shell/nav chrome was later restyled
  pixel-faithful to the owner design tokens (1200px column;
  PrimeVue fills abandoned on desk surfaces where they diverge) —
  the 1100px/stock-preset wording above is the pre-restyle rollout
  record, and the restyle spec
  `docs/product/desk-ui-pixel-faithful-restyle.md` is authoritative
  (Refs #518).
- Styling mechanism. PrimeVue is added as a dependency with a
  stock preset theme fed by the contract section 1 tokens (colours,
  type, spacing, 2px focus ring); no custom design system beyond
  the tokens. The only stylesheets that exist today are the print
  isolation blocks (`.print-document` markup at
  `PrintView.vue:105,219,300` under `@media print` at
  `:1239` within the `:1233-1257` style block, and the book
  confirmation isolation at `BookView.vue:973-986`) —
  preserved byte-for-byte in behaviour.
- State wording. Loading/empty/error/refusal states render as
  plain non-technical sentences per `FR-DSP-3`; refusal
  conditions are unchanged — only the wording becomes
  stand-in readable. All user-visible strings stay in the
  catalogue (`NFR-I18N-1` holds): the default-locale `messages/en.json`
  beside the Vietnamese `messages/vi.json` for the pilot desk (Refs #356),
  resolved through `app/src/i18n/` with fallback to English.

Rollback: revert the single Phase 2 implementation PR; no data
migration exists in either direction (no contract or schema change
anywhere in this slice).

## 13. Desk UI design rollout (Refs #419) — six-screen Claude UI

Owner-supplied finished design of six static screens plus a canvas
manifest as the desk UI target (owner note 2026-10-28,
authoritative over conflicting parts of #412). Screens in
canvas-manifest order: Main desk board (#420), Stay check-in/out
(#422), Onboarding setup wizard (#425), Rooms visual map (#424),
Book (#421), Folio (#423). Tier T2 (reader-visible UI change;
the spec-reviewer verdict on PR #426 accepts T2 over T3 on the
no-new-subsystem analysis recorded here). The product-owner
contract and done-conditions live in
`docs/product/desk-ui-design-rollout.md` and
`docs/product/acceptance-criteria.md` [section 11](../product/acceptance-criteria.md)
(PR #426); the requirements delta lives in
`docs/requirements/mvp-requirements.md` [section 10](../requirements/mvp-requirements.md)
(`FR-DSK-*`, `NFR-DSK-*`, PR #427); guard mapping lives with
`qa-lead` (D1–D9, PR #428). This section records only the
subsystem-boundary position; the build-ready decomposition and
the four per-flow diagrams the T2 gate requires live in
`docs/architecture/lld.md` [section 13](lld.md).

No new subsystem, no boundary change, no contract change — hence
no ADR:

- Presentation plus narrowly-scoped screen behaviour only. The
  four restyles (Main board restyle part of #420, Book #421,
  Stay restyle part of #422, Folio #423) reuse the existing
  operations in call order; refusal conditions, payloads, and
  envelopes stand (`docs/technical/error-handling.md`,
  `docs/technical/integration.md` C1–C11 unchanged).
- The Rooms visual map (#424) is a read-only projection over
  the existing room store: it renders `RoomInventoryService.
  ListRoomsByState` output grouped by floor with a
  summary-counts-must-match-cards invariant computed from the
  same payload. It owns no store, emits no events, and adds no
  transition — per-card actions are explicitly not specified
  until the #424 owner decision lands, and none are invented.
- The Onboarding wizard (#425) is a first-run navigation gate,
  not a module: it launches on an empty database only and
  persists step 1 through the existing Admin hotel-config
  surface (`AdminService.GetHotelConfig` /
  `UpdateHotelConfig`, `FR-ADM-1`); steps 2–4 need the
  `product-owner` spec (and owner decision where the design is
  silent) before building beyond step 1.
- Shared shell. The six screens share one shell: teal header
  `#0F4C47` showing the configured hotel name (example content
  from the design files is never hardcoded), primary buttons
  `#0F766E`, page `#F4F6F5`, ink `#1B2B2A`, 44px minimum
  targets, card radius 12px, VI-primary copy, nav tabs in
  canvas-manifest order (Main, Stay, Onboarding, Rooms, Book,
  Folio) with the active screen highlighted, plus a locale
  toggle switching the whole screen EN/VI. Within this
  rollout's scope the manifest tab set and order supersede the
  `FR-DSP-1` destination list; print and admin stay reachable
  as today. The current shell (`app/src/App.vue`
  `NAV_ITEMS` at :215-220, brand at the `shell-brand` span,
  locale switcher beside it) is the base the screen PRs extend.
- Data-store ownership (section 4) stands unchanged: the map
  reads room state, the wizard writes hotel config through
  Admin — no store gains a second writer, no module reads
  another module's tables.

Rollback: revert the per-screen implementation PRs
independently (#420–#425); the design files themselves are
unchanged, and no data migration exists in either direction.

## 14. Desk UI pixel-faithful restyle (Refs #517) — presentation only

Owner decision B (2026-11-07, recorded in #517) restyles all
seven desk surfaces to the owner-supplied boards as closely as
possible (exact colors including the `#0F766E` primary, fonts,
spacing, radii, layout per the `docs/design/*.dc.html` inline
styles). Tier T2 (reader-visible UI change; no new subsystem,
no boundary change, no contract change — hence no new ADR:
the decision record is the partial-supersession section in
`docs/architecture/decisions/adr-0003-desk-ui-vue-vite.md`).
The product-owner scope, tokens, per-surface mappings, and UI
contract live in `docs/product/desk-ui-pixel-faithful-restyle.md`
(PR #525); the requirements delta lives with `business-analyst`
(`docs/requirements/mvp-requirements.md` section 13,
`FR-RST-*`/`NFR-RST-*`, PR #526); guard mapping lives with
`qa-lead`. This section records only the subsystem-boundary
position; the build-ready decomposition lives in
`docs/architecture/lld.md` [section 15](lld.md).

No new subsystem, no boundary change, no contract change:

- Presentation only. The shell (#518) plus the six screens
  (Main #519, Book #520, Stay #521, Folio #522, Rooms #523,
  Onboarding #524) are rebuilt markup-and-style to the board
  values; logic, hooks, stores, routers, API calls, request
  fields, state transitions, validation, copy, catalogue
  keys, and print output stay exactly as today. All module
  boundaries (section 4), named contracts, and data-store
  ownership statements stand unchanged.
- PrimeVue boundary. PrimeVue components stay as logic
  carriers (focus, keyboard, ARIA, validation states,
  dialogs, tables); only their rendered visual styling is
  replaced wherever it diverges from the design values. The
  single styling source is `app/src/theme/tokens.ts`
  (header `#0F4C47` at `:22`, primary `#0F766E` at `:23`,
  focus ring at `tokens.ts:47-50` pinned by
  `tokens.test.ts:43-58`); no per-surface token forks.
- Flows unchanged. No flow is added, removed, or reordered,
  so no new per-flow diagram is specified here: the standing
  diagrams in LLD sections 11.1–11.3 (shell render, 401
  sign-out, offline retry), 12.3–12.5 (navigation, sign-in
  gate, quote-then-confirm), and 13.1–13.4 (rollout flows)
  keep their happy paths and failure/rollback paths
  verbatim for this restyle.
- Non-desk surfaces out. Print routes and documents, the
  admin console, and the sign-in gate keep their current
  presentation and stay reachable as today. The
  owner-supplied `docs/design/*` files are never edited.

Rollback: revert the per-screen implementation PRs
independently in reverse merge order (#518–#524); the design
files themselves are unchanged, and no data migration exists
in either direction.

## 15. Check-out gate authority (Refs #601)

The desk browser is not a trust boundary for money facts. Billing owns
a folio's balance and its recorded open-balance approval; Stay owns the
`in-house -> closed` transition and, from #601 on, re-derives both facts
from Billing at the close instead of trusting the request's
`folioBalanceMinor` / `openBalanceApproval`. The change adds one
synchronous edge (Stay -> Billing `GetFolioBalance`, the caller's
session token forwarded, fail-closed on an unread folio), no new module,
no new store, and no data-model change; the contract change is additive
(advisory fields plus the registered `UPSTREAM_UNAVAILABLE` code). It
does not move the settlement decision into Billing: `RequestCheckoutGate`
stays deferred (integration F4). Decision record:
`docs/architecture/decisions/adr-0005-server-side-checkout-gate.md`
(proposed); flow detail and the verification plan:
`docs/architecture/lld.md` section 21; trust-boundary and residual-risk
deltas: `docs/technical/security-threat-model.md` sections 2 and 8.

## 16. Departure completion authority (Refs #646)

A committed check-out must also complete the booking behind the stay.
The layer that holds the owner-reported stale state (manual QA
2026-11-10) is the reservation lifecycle, not the room: `closed` is
already the accepted terminal booking state
(`docs/architecture/state-machine.md`), the reservations schema already
allows it and already carries the stay link
(`services/reservations/migrations/000002_schema.up.sql:29-33`), and the
availability guards already count only `confirmed` / `checked-in`
(`services/reservations/internal/store/store.go:194-196`). Nothing ever
wrote `closed` when a stay closed, so the departed booking kept a
sellable unit and the calendar kept naming it as active. This change
adds that write; it adds no module, no store, no lifecycle state, no
schema, and no migration.

Which service owns which fact:

| Fact | Owner | Written where | May a caller assert it? |
|---|---|---|---|
| The stay's close | Stay | Conditional `in-house -> closed` flip in the Stay store | No — `stayId` selects; the server decides |
| The booking's state | Reservations | Conditional `checked-in -> closed` flip in the Reservations store | No — the close triggers it; no client field carries it |
| Which booking belongs to the stay | Reservations | `stay_id` UNIQUE, set by `CheckInReservation`; resolution is by this link, never by guest name or dates | Only `stayId` |
| The active set for availability | Reservations | The existing create/modify guard filters (`activeState`) | No |
| Actor and time of the completion | Admin session actor forwarded by Stay | `updated_by` / `updated_at` plus a change-history row | Yes (`actor`), same residual as the #601 actor caveat |

One synchronous edge is added: Stay `CheckOut`, after its own
conditional flip commits, calls
`ReservationService.CheckOutReservation` with the closed `stayId` and the
caller's session token (2-second timeout, the same shape as the
Stay -> Billing read in section 15 below). Reservations resolves the
reservation by the stay link it already carries and flips
`checked-in -> closed` under a conditional write; a second call returns
the completed booking unchanged, so a replay or a double confirmation
completes once. The desk keeps its one confirmation and its existing
`ReleaseRoom` call, and the room half is untouched (`ReleaseRoom` ->
`vacant-dirty`, housekeeping -> `vacant-inspected`, assignment offers
inspected rooms only).

The close can commit while the completion cannot be recorded
(Reservations unreachable, or no booking resolves for the stay link).
That split is accepted as visible, never silent: the close response
carries the observed outcome, the desk reports the check-out without
claiming a completed booking, and the booking stays `checked-in` until a
replay of the idempotent completion records it. A `reservation.completed`
event for the reporting read model and a reconciliation tool for rows
stranded by the old behaviour are named follow-ups, not part of this
change.

Tier T2 (confirmed). The shape adds no lifecycle state and no migration;
a shape that adds either re-tiers the change to T3. Flow detail, contract
delta, and verification plan: `docs/architecture/lld.md` [section 22](lld.md).

Rollback: revert the single implementation PR. The state value and the
stay link already exist in the schema, so there is no migration in
either direction; bookings already completed keep reading completed
while new closes stop completing until the revert is itself reverted.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-946

## 17. Desk room reassignment authority (Refs #647)

A guest expected in room 101 who checks into 102 leaves room 101
reading occupied with a stale stay link, and the desk has no action to
correct it. The layer that holds the fix is the desk, not the services:
Rooms already owns assignment and release (`assignRoom` flips a ready
room to `occupied` and records the stay link; only an explicit
`releaseRoom` takes it back, `services/rooms/src/store.ts:361-405`,
`:407-436`), Stay already owns the move and its history (`moveRoom`
keeps the stay in house with `fromRoomId`, `toRoomId`, `movedAt`,
`services/stay/src/store.ts:332-376`), and the contract already says the
desk owns the assignment and release around a move
(`contracts/http/MoveRoom.json`). What was missing is an owner for the
sequence: the check-in commit assigns first and returns from every later
refusal without releasing the room it assigned
(`app/src/views/StayView.vue:1249-1336`), and nothing under `app/src`
called `MoveRoom`.

The desk therefore owns the ordering and the compensation, and no module
learns to compensate for another:

- **Order.** Arrival commit: assign the chosen room, read the booking,
  write the stay, link the reservation; a definitive refusal at the
  booking read or the stay write releases the room it assigned back to
  `vacant-inspected` in the same commit. Reassignment and mid-stay move:
  assign the target, move the stay, release the vacated room to
  `vacant-dirty` — in that order, so a taken target refuses before the
  stay moves and the old room frees only after the stay no longer names
  it.
- **Read the move before releasing.** The release targets the
  `move.fromRoomId` the `MoveRoom` reply carries, not the room the panel
  remembered, so two desks moving the same guest each release exactly
  the room their own move vacated.
- **Only definitive refusals compensate.** A `4xx` envelope answer
  proves the call wrote nothing, so the earlier write is taken back; an
  unreadable outcome (transport failure, `5xx`, non-envelope) releases
  nothing and is reported as an outcome to re-read, because a room the
  guest may be standing in must never be freed on a guess.

Which service owns which fact:

| Fact | Owner | Written where | May a caller assert it? |
|---|---|---|---|
| Which room a check-in names | Desk chooses, Rooms decides | `AssignRoom` conditional write, stay id as `stayLink` | No |
| A room's occupancy | Rooms | `assignRoom` / `releaseRoom` | No |
| The stay's current room and move history | Stay | `moveRoom` conditional in-house write + `stay_moves` row | Only `stayId` |
| The from-room of a move | Stay | `move {fromRoomId, toRoomId, movedAt}` in the reply | Yes — it is the release input |
| The sequence and the compensation | Desk | the click handler's ordered calls | Not applicable |

No module, store, lifecycle state, operation, schema, or event is added,
and no service-side rollback exists: the compensation is the desk's own
`ReleaseRoom`, not a distributed transaction or a saga. The residual risk
that follows is that a browser closed mid-action can leave a room
occupied with no stay behind it; the desk names the room and the
existing release clears it, which is where this change sits.

Tier T2 (confirmed). Flow detail, the per-flow diagrams, the contract
no-change statement, and the verification plan: `docs/architecture/lld.md`
[section 23](lld.md); the room-side lifecycle statement:
`docs/architecture/state-machine.md` [section 2.1](state-machine.md).

Rollback: revert the single implementation PR. The desk stops calling
operations that already exist, the two-panel Stay screen and its guards
return as they were, and no migration or data backfill exists in either
direction.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-961

## 18. Reservation price authority (Refs #632)

The desk browser is not a trust boundary for the booking price either.
Pricing owns what a stay costs; Reservations owns the price basis a
booking freezes and, from #632 on, re-derives that basis from
`PricingService.QuotePrice` at the moment of the write instead of
trusting the request's `priceBasis.totalMinor`. The finding is audit
R2 of the #625 class: the request total was only checked for presence
and `>= 0` before it was frozen, nothing on the booking path quoted a
price, and the #600 check-out review posts the room charge from that
frozen total — so a caller bypassing the desk chose the money a guest
is charged.

Which service owns which fact:

| Fact | Owner | Written where | May a caller assert it? |
|---|---|---|---|
| What a stay costs for a type, date range, and discount | Rates (`PricingService.QuotePrice`) | Rates price/plan/discount store; read at the booking write | No — re-read server-side |
| The frozen price basis of a booking | Reservations | `reservations.reservations.price_basis` | No — the request total is compared, never stored |
| The quoted total a refusal reports | Reservations (from the quote) | cancellation-free refusal envelope | Not applicable |
| Which room type, dates, and discount are booked | Desk chooses; Reservations validates them | the reservation row | Yes (inputs only) |
| The actor and time of a reprice on Modify | Admin session actor, as elsewhere | `reservation_changes` row, `updated_by`/`updated_at` | Yes (`actor`), same residual as the #601 caveat |

One synchronous edge is added, not one module: Reservations calls
`POST {RATES_BASE_URL}/v1/rates/QuotePrice` with the effective room
type, dates, and discount and the caller's session token forwarded
(5-second timeout), on both `CreateReservation` and
`ModifyReservation`, from the client that already performs the
restriction check. The read stands outside the guarded store write, so
no booking mutex is held across a network call. A request whose total
disagrees with the quote is refused with `PRICE_CHANGED` (409) naming
both totals and stores nothing; an unreadable Pricing service refuses
fail-closed with `UPSTREAM_UNAVAILABLE` (503); a definitive Rates
refusal (`NOT_FOUND` `no_rate_price`/`no_rate_plan`, `VALIDATION_FAILED`
for an unknown discount or an ambiguous plan set) is surfaced unchanged.
An already-stored booking is returned at its stored total on a replayed
idempotency key, never re-quoted. Stored `priceBasis` keeps its shape:
no schema, table, migration, or event changes, and the contract change
is additive (advisory request fields plus the registered
`PRICE_CHANGED` code).

Tier T3 (confirmed here; `architect` owns the T3 call and the product
spec proposed it): this is Reservations' first synchronous read of
Rates' pricing side and it makes Pricing the authority for a stored
money fact, the shape ADR-0005 records for the check-out gate. The owner
accepted the decision record on 2026-11-24 (`proposed -> accepted`,
recorded on #632 as issuecomment-7128035918), so the remaining start
condition is the T3 `SPEC-GATE PASS` re-run. Decision record:
`docs/architecture/decisions/adr-0007-server-side-reservation-price-authority.md`
(accepted 2026-11-24); flow detail, the per-flow implementation diagrams, the
contract delta, and the verification plan: `docs/architecture/lld.md`
[section 25](lld.md); trust-boundary and residual-risk deltas:
`docs/technical/security-threat-model.md` sections 2, 3, and 8; the
desk half (`AC-DSK-20`) stays with `product-owner`.

Rollback: revert the single implementation PR. The desk's
`PRICE_CHANGED` recovery is inert when the service never raises the
code, so the former desk-supplied price returns with no migration in
either direction; bookings already frozen at a caller-supplied total
keep it and are repriced only when staff next modify them.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-990
## 19. Reservation availability authority (Refs #631)

The desk browser is not a trust boundary for occupancy facts either.
Rooms owns how many units a room type can host for a date range;
Reservations owns which of those units a reservation holds; the desk
only chooses the type, the dates, the guest, and the idempotency key.
From #631 on, `CreateReservation` and `ModifyReservation` derive the
overbooking guard's ceiling from `CheckRoomTypeSellability` (the
date-ranged room inventory net of blocks) instead of from the request's
`sellableUnits`, which becomes advisory. The guard still counts the
overlapping `confirmed` / `checked-in` reservation rows itself, in one
critical section, so each unit is subtracted exactly once and two
simultaneous last-unit requests still yield one winner and one
`CONFLICT`. The change adds one synchronous fail-closed edge
(Reservations -> Rooms, caller token forwarded, `UPSTREAM_UNAVAILABLE`
503 on an unread ceiling), no new module, no new store, and no
data-model change; the contract change is additive (an advisory field
plus one error code). The Rates availability count is not the ceiling: its
`totalUnits` input is itself a request value and its fallback number is
not maintained. Decision record:
`docs/architecture/decisions/adr-0006-server-side-availability-derivation.md`
(accepted 2026-11-24); flow detail and the verification plan:
`docs/architecture/lld.md` section 26; trust-boundary and
residual-risk deltas: `docs/technical/security-threat-model.md`
sections 2 and 8; product conditions `AC-OVB-1`..`AC-OVB-3` and risk R-14.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-941

## 20. Folio write verification authority (Refs #634)

A stay id is not evidence. Billing creates the folio for any UUID it is
handed (`ensureFolio`,
`services/billing/src/main/java/com/hotel/billing/repo/BillingRepository.java:65-71`,
reached from the four folio routes at
`service/BillingService.java:121`, `:142`, `:176`, `:264`), so a charge,
a payment, or an open-balance approval can be written against a stay that
does not exist or is already closed — an orphan folio Stay's check-out
gate never reads, and money rows with no stay behind them. From #634 on,
Billing asks Stay before it writes: the stay's existence and lifecycle
state are Stay's facts, the folio's lines, balance, and approval are
Billing's, and the caller's `stayId` only selects which stay the write is
about.

Three properties define the change:

- **Verify before every write, and before creating a folio on a read.**
  `PostCharge`, `RecordPayment`, and `RecordOpenBalanceApproval` call the
  already-registered C8 read `GetStayRef` on every request, whether or not
  a folio exists, so nothing lands on a closed stay. `GetFolioBalance`
  verifies only when the stay carries no folio, so a folio Billing already
  holds stays readable and printable in every stay state — the departure
  invoice and its receipts never depend on the stay still being in house.
- **No new refusal vocabulary.** An unknown stay refuses with
  `NOT_FOUND` (404), a stay outside `in-house` with `STATE_ILLEGAL`
  (422) naming the state, a malformed id with `VALIDATION_FAILED` (400) —
  the codes the provider already answers with, surfaced by Billing.
- **Fail closed.** A Stay that cannot be read refuses the route with
  `UPSTREAM_UNAVAILABLE` (503) and writes nothing. The offline-first
  cached-config rule (`NFR-AVL-1`) does not extend to a fact that decides
  money, the same reading ADR-0005 took for the balance.

The change adds one synchronous edge and no module, store, lifecycle
state, operation, request field, event, or migration: Billing -> Stay
`GetStayRef` with `STAY_BASE_URL` (`http://stay:8084` on the compose
network), the caller's session token forwarded, a 2-second timeout inside
`NFR-PERF-1`'s 3-second action bound, and a fail-closed 503. `GetStayRef`
is a leaf read, so the Billing <-> Stay cycle is bounded at one hop and
the close path cannot recurse. The contract change is error-code additive
(four operations gain `NOT_FOUND`, `STATE_ILLEGAL`, and
`UPSTREAM_UNAVAILABLE`; `contracts/errors/envelope.json` registers the
503 code). Decision record:
`docs/architecture/decisions/adr-0008-folio-write-stay-verification.md`
(accepted 2026-11-26); flow detail, the per-flow diagrams, the contract
delta, and the verification plan: `docs/architecture/lld.md`
[section 27](lld.md#27-folio-writes-verify-the-stay-refs-634); seam and
error contracts: `docs/technical/integration.md` C8 and
`docs/technical/error-handling.md` section 5; the availability and
residual-risk deltas: `docs/technical/security-threat-model.md`
section 8 (R5, R8).

Tier T3 (confirmed by `architect`): a new fail-closed dependency edge on
the money path plus a new contract error set, with no data-model change.
ADR-0008 is accepted (owner, 2026-11-26); the T3 `SPEC-GATE PASS` on
#634 still gates the implementation PR.

Rollback: revert the single implementation PR. The previous
ensure-on-first-use behaviour returns, the new client and its
configuration go with the code, and no migration or backfill exists in
either direction; folios already written — orphaned ones included — stay
as they are.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-1046

## 21. Bounded request bodies and finite server timeouts (Refs #630)

The single on-premise host runs every backend service, and until #630 no
ingress path had a body ceiling or an explicit server timeout: one
oversized body could exhaust the host's memory and one stalled peer could
hold a connection and a worker indefinitely. From #630, every backend
service caps a request body at **65 536 bytes (64 KiB)** — a code
constant, never configuration (D-34) — refuses an oversized body with the
shared envelope (`VALIDATION_FAILED`, 400, `details` naming `body`, the
plain `error.transport.body_too_large` sentence), and runs with explicit
finite header-read, body-read, response-write, and idle bounds on the Go
`http.Server`, the four Node servers, and Billing's embedded Tomcat.

Three properties define the change:

- **Refuse before work.** The ceiling is enforced where each stack reads
  the body — Node `readBody`, Go `decodeBody` with `http.MaxBytesReader`,
  and a servlet filter ahead of Billing's `@RequestBody` — before parsing
  and before any store, provider, or folio call, so a refused request
  writes nothing.
- **No new vocabulary.** `VALIDATION_FAILED` is already in
  `contracts/errors/envelope.json`; no `PAYLOAD_TOO_LARGE` token, enum
  edit, or desk branch is added, and an under-ceiling payload behaves
  exactly as today (ADR-0004 D1).
- **Finite bounds sized above legitimate waits.** The 15-second response
  write bound clears the 5-second Reservations → Rates pricing read
  (`services/reservations/internal/pricing/client.go:33`) and Stay's
  2-second completion read (`services/stay/src/reservationsClient.ts:31`);
  no legitimate desk call is cut off.

The change adds no subsystem, dependency edge, data model, lifecycle
state, environment setting, deployment delta, or reader-visible surface;
it is a transport hardening of paths that already exist, so the container
and component views (sections 2 and 3) stand unchanged. Enforcement
points, the timeout table, and the per-flow diagram:
`docs/architecture/lld.md` [section 29](lld.md#29-bounded-request-bodies-and-finite-server-timeouts-refs-630);
per-service Operations notes: `docs/architecture/services/*.md`
section 7; the refusal in the taxonomy:
`docs/technical/error-handling.md` section 1.1; the pair-wise transport
note: `docs/technical/integration.md` section 10. Risk R-13 records that
the ceiling and the timeout values can be set too tight as well as too
loose; rollback is the single implementation PR.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-1078

## 22. Money amounts are whole, bounded, and refused in the adapter (Refs #635)

A money field that accepts any JSON number is not a money field. Billing's
adapter took any `Number` and truncated it with `longValue()`
(`services/billing/src/main/java/com/hotel/billing/web/BillingController.java:47-53`),
so `amountMinor: 12.99` posted 12 with no refusal and a magnitude beyond
anything the product can produce entered the stored `long`. From #635,
every money amount Billing accepts is a **whole number of minor units at
or below one declared ceiling of 1 000 000 000 000**, refused naming the
field otherwise.

Three properties define the change:

- **Whole, never truncated.** A value that is not a whole number of minor
  units refuses with the shared envelope (`VALIDATION_FAILED`, 400,
  `details` naming the field) instead of being rounded or truncated; a
  whole value written with a decimal point (`12.0`) stays accepted.
- **One ceiling, in code.** 1 000 000 000 000 minor units for every money
  field, a constant in the adapter, never configuration — the #630
  pattern — so this change carries no deployment, environment, runbook,
  or per-hotel delta. The magnitude is what is bounded, so a huge
  negative refuses here while an in-range negative keeps the existing
  service sign refusal.
- **No new vocabulary at the transport edge.** `VALIDATION_FAILED` is
  already in `contracts/errors/envelope.json`; no token, status, enum
  edit, or contract file changes, and no desk branch is added — both desk
  money inputs already send whole minor units
  (`app/src/views/FolioView.vue:441-451`). A tax-rule percent stays a
  number: fractional percents are still accepted and the 0–100 range
  stays the service's.

The change adds no subsystem, dependency edge, data model, lifecycle
state, operation, or reader-visible surface: it is a bound on four
existing operations (`PostCharge`, `RecordPayment`, `UpsertChargeItem`,
and the tax-rule percent adapter), so the container and component views
(sections 2 and 3) stand unchanged. Enforcement point, the refusal
contents, the per-flow diagram with the folio-write refusal frame, the
contract decision, and the verification plan:
`docs/architecture/lld.md` [section 30](lld.md#30-money-amount-bounds-on-the-billing-folio-write-adapter-refs-635);
per-service note: `docs/architecture/services/billing.md` section 10;
the refusal in the taxonomy:
`docs/technical/error-handling.md` section 1.2; the money convention with
its ceiling: `docs/technical/api-spec.md` section 1. Risk R-16 records
that the ceiling can be set too tight as well as too loose; rollback is
the single implementation PR.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-1117

## 23. Report date ranges are bounded by one declared span (Refs #641)

Reporting checked a report window's shape and order but never its span,
and both range reads then walk every date in the window under the store
mutex (`services/reporting/internal/store/store.go:440-453` for the
validation, the loops at `:460-534`), so a request such as
`0001-01-01`..`9999-12-31` looped over millions of dates while every
other report waited behind the same lock — a self-inflicted denial of
service on the single on-premise host. From #641, `OccupancyReport` and
`RevenueSummary` accept a window of **at most 730 nights between
`dateFrom` and `dateTo`** (731 inclusive dates), refused naming `dateTo`
otherwise.

Three properties define the change:

- **Refuse before work.** The span is checked where the window is
  already validated — the one `parseRange` helper both range reads call
  — so it runs after the session check and the presence checks and
  strictly before the store lock and before any per-date walk. A refused
  window takes no mutex, reads no projection, and changes nothing.
- **One number, in code, agreed across backends.** 730 nights is the
  two-year window `NFR-PERF-2` documents and the existing perf guard
  drives, and the same bound Rates already applies to a stay range
  (`services/rates/internal/store/store.go:254-256`), so the two
  backends stop disagreeing on the longest range they accept. It is a
  store constant, never configuration (D-36), so this change carries no
  deployment, environment, runbook, or per-hotel delta.
- **No new vocabulary and nothing moved inside the cap.** A wider window
  answers the existing caller-input code — `VALIDATION_FAILED`, 400,
  `details` naming `dateTo`, one new plain catalogue sentence
  `reporting.validation.date_range_span` — so no token, status, enum
  edit, or contract file changes (ADR-0004 D1), no desk screen calls
  either operation, and every window at or under the cap returns
  exactly today's rows, row order, zero-filled dates, and `asOf`.
  `DailySheet` and `HousekeepingReport` are not on this path.

The change adds no subsystem, dependency edge, data model, lifecycle
state, operation, or reader-visible surface: it is one guard on two
existing read operations, so the container and component views
(sections 2 and 3) stand unchanged. Enforcement point and the
nights-versus-dates arithmetic, the refusal contents, the per-flow
diagram with the happy and refusal edges, the contract decision, and the
verification plan: `docs/architecture/lld.md`
[section 31](lld.md#31-reporting-date-ranges-carry-a-declared-span-cap-refs-641);
per-service note: `docs/architecture/services/reporting.md` sections 4,
6, and 8; the refusal in the taxonomy:
`docs/technical/error-handling.md` section 1.3; the date-window
convention: `docs/technical/api-spec.md` section 1. Risk R-17 records
that the cap can be set too tight as well as too loose; rollback is the
single implementation PR.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-1130

## 24. Guest identity is disambiguated and guest payloads are bounded (Refs #640)

Guests answered a full-name lookup with the first matching profile, in
both stores (`services/guests/src/store.ts:308-326` walks the map and
returns the first hit; `services/guests/src/pgstore.ts:181-191` asks for
`LIMIT 1`), so two guests sharing a name handed the desk one guest's
profile, contact, preferences, notes, and stay links with no sign that a
choice was made. The same write accepted any `contact`/`preferences`
object and any `notes` string with no per-field bound, and the
confirmation snapshot's date check tested the shape of a date, not the
calendar, so `2026-13-45` was accepted where the Go services refuse it.
From #640, a name that matches more than one guest is refused, guest
payloads carry one declared shape and one declared length, and both
confirmation dates must exist on the calendar.

Three properties define the change:

- **Refuse before a profile is served or a row is written.** The
  ambiguity is decided in the one lookup helper both stores implement,
  and it counts every match before it answers, so no first row is ever
  assembled; the payload bounds and the calendar check run before the
  guest write and before the confirmation snapshot is stored. A refusal
  therefore returns one envelope, writes nothing, and leaves every stored
  profile readable exactly as it is.
- **One rule, one home, both stores.** Each rule lives once — the
  ambiguity constructor and the two validators in `store.ts` (which the
  Postgres twin already imports its shared helpers from), the calendar
  check inside the existing `requireDate` — so the in-memory and
  Postgres stores cannot answer the same request differently, which the
  done-conditions require. The bounds are fixed code constants, never
  configuration, so this change carries no deployment, environment,
  runbook, or per-hotel delta.
- **No new vocabulary and no data-model change.** Every refusal answers
  the existing caller-input code — `VALIDATION_FAILED`, 400 — with the
  offending field in `details` and one new plain catalogue sentence per
  rule (the date rule reuses the existing guests date sentence). No error
  code, envelope field, status mapping, endpoint, event, index, column,
  migration, or stored-row shape changes; reads stay unbounded, so no
  stored note is truncated and no profile is dropped. One caller-facing
  error-list line in `contracts/http/IdentifyGuest.json` gains the
  ambiguity clause, prose only; the request manifests publish no schema
  keyword for the bounds because no validator on the request path would
  read one (ADR-0004 D1).

The change adds no subsystem, dependency edge, data model, lifecycle
state, operation, or new surface: it is three guards on existing
operations plus one reader-visible refusal state on the existing Book
screen, so the container and component views (sections 2 and 3) stand
unchanged. Enforcement points, the refusal shapes, the exact bounds, the
per-flow diagrams for the three touched flows, the contract decision, the
verification plan, and the NFR disposition: `docs/architecture/lld.md`
[section 32](lld.md#32-guest-identity-lookups-refuse-an-ambiguous-name-and-guest-payloads-carry-declared-bounds-refs-640);
per-service note: `docs/architecture/services/guests.md` sections 4, 6,
and 8; the refusals in the taxonomy:
`docs/technical/error-handling.md` section 1.4; the payload convention:
`docs/technical/api-spec.md` section 1. Risk R-18 records both the
first-match refusal and an over-strict bound; rollback is the single
implementation PR.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-1141

## 25. Admin authenticates before parsing and config writes carry per-key shapes (Refs #639)

Admin parsed every request body before it checked the session
(`services/admin/src/server.ts:144` read the body, `:151-155` checked
the token only afterwards), so an unauthenticated caller got the parse
error — and the parse work — ahead of the auth answer; and
`UpdateHotelConfig` stored any key with any value, shape-checking only
`name` (`services/admin/src/store.ts:471-494`), so a malformed
`requiredGuestFields` write silently replaced the list the Guests
mandatory-field gate is specified to read. From #639, every
session-guarded operation resolves the session before it reads the
body, and the one config write is checked against one per-key shape
table before anything is stored. The service also stops re-implementing
the bearer parse and uses the same module-local helper the three other
Node services carry (`services/admin/src/auth.ts`, added by this
change; no caller-visible effect).

Three properties define the change:

- **One order, one place: session, then body, then role.** The order is
  the statement order in the one `handleRequest` function, not a
  middleware chain: route match, the `SignIn` branch (which keeps its
  own body read, because it is the one operation with no session),
  the bearer check and `store.authenticate`, then the body read, then
  the operation switch. An unauthenticated malformed or oversized body
  therefore answers exactly one 401 `UNAUTHENTICATED` with today's
  sentence and never a parse refusal, and its payload is never read,
  parsed, or measured; a resolved session still gets today's 400 for a
  malformed body, and the front-desk 403 follows a well-formed body, so
  the observed order is 401, then 400, then 403. `SignIn` keeps today's
  order in both directions, with its lockout.
- **One per-key table, one home, both stores, and nothing written on a
  refusal.** The table `name`, `timezone`, the two standard times,
  `requiredGuestFields`, `cancellationReasons`, `retentionFloorDays`,
  and the optional profile text is declared and applied once in
  `store.ts`, the module the Postgres twin already imports its shared
  helpers from, and both `updateConfig` implementations call it before
  their first write — in memory before the first `config.set`, in
  Postgres before the transaction opens. The first offending key
  refuses the whole write with `VALIDATION_FAILED` 400, `details`
  naming the key, and one plain catalogue sentence, so a valid key sent
  beside it is not stored either and no `config.updated` entry appears;
  a key outside the table is written as sent, and every conforming
  value is stored, read back, and audited exactly as today. The rules
  are fixed code constants derived from the keys the service already
  serves and the payloads the tree already sends, never configuration.
- **No new vocabulary, no reader-visible change, no data-model
  change.** Both statuses already exist (`UNAUTHENTICATED` 401 and
  `VALIDATION_FAILED` 400 in `contracts/errors/envelope.json`), so no
  error code, status mapping, envelope field, operation, route, header,
  migration, column, or stored-row shape changes; the request manifest
  publishes no schema keyword because no validator on the Admin request
  path would read one. Five new Admin sentences are the only user-visible
  strings, and the desk changes nowhere: the shared client already
  routes a 401 to the sign-in gate and an unexpected config refusal
  reads as the existing plain request-failed sentence, so no UI-contract
  section applies. One caller-facing `UpdateHotelConfig` error-list line
  gains the ordering and shape clauses, prose only.

The change adds no subsystem, dependency edge, data model, lifecycle
state, operation, or new surface: it is one moved statement on existing
operations plus two guards and one helper reuse. The container and
component views (sections 2 and 3) stand unchanged. Enforcement points,
the per-key table, the per-flow diagrams, the contract decision, the
verification plan, and the NFR disposition: `docs/architecture/lld.md`
[section 33](lld.md#33-admin-authenticates-before-parsing-and-refuses-a-malformed-config-write-refs-639);
per-service note: `docs/architecture/services/admin.md` sections 2, 4,
and 6; the refusals in the taxonomy:
`docs/technical/error-handling.md` section 1.5; the convention:
`docs/technical/api-spec.md` section 1. Risk R-19 records the
over-strict-shape and ordering risk; rollback is the single
implementation PR.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-1164

## 26. The audit actor is the authenticated session, not the request (Refs #643)

Every write in Stay, Guests, Rooms, Reservations, and Billing persisted
the `actor` string the request body carried
(`services/stay/src/store.ts:216` and its siblings;
`services/reservations/internal/handler/handler.go:176-342`;
`services/billing/src/main/java/com/hotel/billing/web/BillingController.java:39-42`),
and Admin's config write persisted the body's `updatedBy`
(`services/admin/src/store.ts:565`), so every outbox event, change row,
and state-history row attributed the change to a name the caller chose —
audit finding C6 against `NFR-AUD-1`. From #643, the recorded actor is
the authenticated session: Admin's resolved `signinIdentity`, and the
presented session token in the five services that authenticate presence
only, until the identity-hardening slice resolves it.

Three properties define the change:

- **One seam per service, at the server that authenticates.** The
  transport that already checks the token keeps it and hands it to the
  store beside the body; no store reads the body actor for the recorded
  value. Where the service resolves a caller (Admin), the resolved
  identity is used. No new lookup, round trip, verification step, or
  check order appears.
- **The request value is demoted, never refused.** `actor` and
  `updatedBy` keep their contract shape, required flag, and existing
  refusals, and their value is never the recorded actor. Where the write
  emits a JSON outbox payload, a disagreeing value is preserved
  additively as `requestActor`; column-only rows drop it and keep their
  shape. Refusing was rejected because the desk still sends its display
  name and the desk UI's actor field is out of scope, so a refusal would
  break every desk write.
- **No new vocabulary, no reader-visible change, no data-model change.**
  No error code, status mapping, envelope field, operation, route,
  header, contract shape, column, table, or migration changes; audit
  columns are already `TEXT` and outbox payloads JSONB. No desk surface
  renders an actor, so no UI-contract section applies. Two description
  sentences (`CheckOutReservation` and `UpdateHotelConfig`) are corrected
  to describe the demotion, prose only.

The change adds no subsystem, dependency edge, data model, lifecycle
state, operation, or new surface: it is one value source per service on
existing writes. The container and component views (sections 2 and 3)
stand unchanged. Enforcement points, the seam per service, the demotion
rule, the per-flow diagrams, the contract decision, the verification
plan, and the NFR disposition: `docs/architecture/lld.md`
[section 34](lld.md#34-the-audit-actor-comes-from-the-session-never-from-the-request-refs-643);
per-service notes: `docs/architecture/services/stay.md`,
`guests.md`, `rooms.md`, `reservations.md`, `billing.md`, and `admin.md`
planned deltas; the no-new-refusal rule:
`docs/technical/error-handling.md` section 1.6; the convention:
`docs/technical/api-spec.md` section 1; the audit-coverage note:
`docs/technical/security-threat-model.md` section 6. Risk R-20 records
the mis-attribution and interim-token risk; rollback is the single
implementation PR.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-1175

## 27. A failed Reporting rebuild keeps the last good read model (Refs #642)

Reporting's `Rebuild` emptied every projection, consumer offset, and
as-of stamp before it replayed the outbox slice
(`services/reporting/internal/store/store.go:225-241`), and its reads
never refuse by design
(`services/reporting/internal/handler/handler.go:1-8`), so a rebuild that
met an event it could not project part-way left the desk reading an empty
or partial read model whose `asOf` was the newest event that did apply —
occupancy and revenue reading as zero or short behind a freshness stamp
as plausible as a healthy rebuild's. From #642, a rebuild publishes only
a fully replayed projection set: it builds a candidate set aside and
installs it in one swap, and an aborted rebuild changes nothing the desk
can read.

Three properties define the change:

- **One publication seam, so a failure publishes nothing.** The seen
  record, the per-subscription offsets, the as-of stamp, and the six
  projection maps become one replaceable set behind the store mutex; a
  rebuild fills a private candidate — no lock held, unreachable from any
  read — and installs it in one critical-section assignment only after
  every event in the slice projects. On the first refused event the
  candidate is discarded and the published projections, offsets, and
  stamp keep their pre-rebuild values, so every report keeps answering
  the rows it answered before and a retry replays from the same offset
  record.
- **A read answers one complete set and is never refused.** A read issued
  during or after a failed rebuild answers the pre-rebuild set with its
  older `asOf`, and a read issued after the swap answers the post-rebuild
  set with its own `asOf`; no read observes a partial set, is refused for
  staleness, or waits for the replay. The failure stays observable to the
  operator through the rebuild call's returned `VALIDATION_FAILED`
  refusal and the unchanged last-good `asOf` — never through a read, so
  no status field joins a read contract.
- **Nothing else moves.** No new subsystem, dependency edge, data model,
  endpoint, route, error code, catalogue key, migration, desk surface, or
  print rule; the 730-night range cap and every existing refusal keep
  their behaviour, and a successful rebuild stays byte-identical to
  today's clear-and-replay output — same rows, row order, zero-filled
  dates, revenue totals, daily-sheet groups, housekeeping list, `asOf`,
  and per-subscription offsets — so the existing rebuild, range-cap, and
  report guards keep their expectations.

The change adds no subsystem, dependency edge, data model, lifecycle
state, operation, or reader-visible surface: it is one lifecycle change
inside an existing operation, so the container and component views
(sections 2 and 3) stand unchanged. The build-aside and swap mechanics,
what "publishes nothing" means per store, the as-of retention rule, the
per-flow diagram with the happy, mid-stream-refusal, and rollback edges,
the contract decision, and the verification plan:
`docs/architecture/lld.md`
[section 35](lld.md#35-a-failed-reporting-rebuild-keeps-the-last-good-read-model-refs-642);
per-service note: `docs/architecture/services/reporting.md` sections 3,
4, and 9; product conditions `AC-RPT-8`..`AC-RPT-10` in
`docs/product/acceptance-criteria.md` section 28; FR `FR-RPT-5`..`FR-RPT-7`
in `docs/requirements/mvp-requirements.md` section 36; business rule
BR-66. Risk R-21 records both the serving-stale and the wrong-swap
direction; rollback is the single implementation PR.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-1207

## 28. Room state counts in sellability (Refs #636)

A room's recorded state is part of whether it can be sold, and Rooms
owns that state. Until this change the sellability read counted only
date-ranged blocks: `checkSellability` took every room of the type and
subtracted the block-covered ones
(`services/rooms/src/store.ts:370-385`, Postgres twin
`services/rooms/src/pgstore.ts:382-410`), and the single-room branch
answered `sellableCount: 1` for any block-free room
(`services/rooms/src/store.ts:348-368`), so an `out-of-order` room taken
out of service for maintenance — or an `occupied` one — was advertised
as available to the desk and could be sold. From #636 on, a room reads
as sellable only when no block covers the range and its state is neither
`out-of-order` nor `occupied`, in both the aggregate reply and the
single-room reply.

Three properties define the change:

- **The non-sellable set is explicit, not derived.** Exactly two states
  are excluded — `out-of-order` and `occupied` — and every vacant state
  (`vacant-dirty`, `vacant-clean`, `vacant-inspected`) stays sellable, so
  a dirty room is still offered for a future stay and under-counting is
  bounded by two names rather than an open-ended "any non-vacant" rule.
  The list is a fixed rule in code, not per-hotel configuration, and no
  room state or state transition is added, removed, renamed, or moved.
- **Both replies answer the same predicate, without a new refusal.**
  The aggregate `sellableCount` counts only block-free rooms in a
  sellable state, subtracting each room once so the count never goes
  below `0`, while `totalCount` keeps every room of the type and
  `blockedRooms` keeps its content and order. The single-room path keeps
  today's 200 envelope with `totalCount: 1` and answers
  `sellableCount: 0` for a block-free non-sellable room, so the desk's
  Book confirm refuses the booking with its existing sold-out sentence.
  A block-covered room still refuses 422 `STATE_ILLEGAL` naming the
  block: the block refusal keeps priority over the state answer, so the
  desk's block note keeps its meaning.
- **Nothing else moves.** `BlockRoom` and `ReleaseBlock` keep their
  codes, statuses, details, and stored effect; the operation, route,
  response shape, required fields, statuses, and error list of
  `CheckRoomTypeSellability` stand, with only the `sellableCount`
  description line naming room state; no reader-visible surface changes,
  so no UI contract section applies. Above all, the merged #631
  reservation ceiling is neither raised nor lowered: Reservations still
  derives `totalCount - len(blockedRooms)` and reads neither
  `sellableCount` nor room state (ADR-0006 D2), so an `out-of-order` room
  stays inside that ceiling until the separate Reservations availability
  decision owns it.

The change adds no module, dependency edge, data model, lifecycle state,
or endpoint: it is arithmetic inside one existing read, so the container
and component views (sections 2 and 3) stand unchanged. Where the
predicate sits in each store, the single-room reply, the priority and
subtract-once rules, the per-flow diagram, the contract edit, and the
verification plan:
`docs/architecture/lld.md`
[section 36](lld.md#36-room-state-counts-in-sellability-refs-636);
per-service note: `docs/architecture/services/rooms.md` sections 3, 4, 5,
and 9; product conditions `AC-SEL-1`..`AC-SEL-4` in
`docs/product/acceptance-criteria.md` section 29; FR `FR-SEL-1`..`FR-SEL-4`
in `docs/requirements/mvp-requirements.md` section 37; business rule
BR-67. Risk R-22 records the under-counting and date-unaware directions;
rollback is the single implementation PR.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-1234

## 29. Rates refuses malformed restriction and availability input (Refs #633)

Rates was answering four questions it could not honour. A restriction's
`closedToArrival` was read with a type assertion whose failure silently
meant `false` (`services/rates/internal/handler/handler.go:234`), so a
manager's closed-to-arrival window sent as `"true"`, `1`, `"yes"`, or
`null` stored an open window and never applied. `UpsertRestriction`
stored any `roomTypeId` string (`services/rates/internal/store/store.go:198-214`;
`services/rates/internal/store/postgres.go:149-176`), so a typo created a
window that matched nothing. `CheckSellableCount` echoed the caller's
`totalUnits` as the sellable count and consulted the plan only when the
field was absent (`store.go:347-355`; `postgres.go:380-393`), so a caller
set the number the desk read. `QuotePrice` summed, multiplied, and
subtracted `int64` without an overflow check (`store.go:274-289`;
`postgres.go:289-308`), so an absurd stored price could wrap a total that
#632 then froze as the money the guest is charged and the check-out
review posted as a room charge. Rate-plan `name` and `description`
carried no bound, and a non-string description silently became empty
(`handler.go:158-163`).

From #633 on, the service refuses an input it cannot honour and never
answers a number the caller sets. Three properties define the change:

- **The refusal is decided before the write, and nothing is stored.** A
  present `closedToArrival` must be JSON `true` or `false`; anything else
  is refused `VALIDATION_FAILED` naming the field, never coerced, while an
  omitted field keeps the contract default `false`. A restriction binds
  only to a room type at least one plan already prices: a malformed id is
  refused `VALIDATION_FAILED` and an unpriced one `NOT_FOUND`, with no
  row stored and no `restriction-changed` event. A quote whose nightly
  sum, percent multiplication, or amount subtraction would leave the
  `int64` range is refused `STATE_ILLEGAL` with `details.reason`
  `total_overflow` and serves no total and no partial night list. Plan
  `name` is bounded at 64 characters and `description` at 2 000, counted
  in code points on write, and a present non-string is refused instead of
  becoming empty.
- **The availability count is the server's, and both stores answer the
  same way.** `totalUnits` is advisory: shape-checked when present and
  never honoured, so the count is the first plan in name order that
  prices the type and carries a `defaultUnits`, else `0`, and a type no
  price row mentions refuses `NOT_FOUND` whether or not the field is
  present. The value cannot even reach the store — the parameter leaves
  the `Repository` contract — so the field cannot come back by a later
  edit. The two stores share one rule, one set of refusal codes, and one
  set of sentences, where today they disagree on an unknown type and on a
  malformed identifier.
- **Nothing else moves.** No module, dependency edge, endpoint, request
  or response field, status, envelope token, schema table, lifecycle
  state, desk surface, or print rule is added or removed; every refusal
  uses a code already in the shared enum, and the new value joins the
  existing `details.reason` slot. Above all, the two merged decisions
  stand: the reservation ceiling is still the Rooms inventory derivation
  `totalCount - len(blockedRooms)` (ADR-0006 D2, `AC-OVB-1`), which
  `totalUnits` neither raises nor lowers, and the frozen price basis is
  still the Rates quote (`AC-PRC-1`/`AC-PRC-2`, ADR-0007), which the
  overflow guard protects rather than re-decides. The change narrows an
  input surface; it adds no trust boundary and no cross-service edge.

Where each check sits, the precedence rule for the availability count,
the overflow guard, the per-flow diagrams, the contract edits, and the
verification plan: `docs/architecture/lld.md`
[section 37](lld.md#37-rates-refuses-malformed-restriction-and-availability-input-refs-633);
per-service notes: `docs/architecture/services/rates.md` sections 3, 4,
and 6; product conditions `AC-RTE-6`..`AC-RTE-10` in
`docs/product/acceptance-criteria.md` section 30; FRs `FR-RTE-6`..`FR-RTE-10`
in `docs/requirements/mvp-requirements.md` section 38; business rule
BR-68. Risk R-23 records the over-refusal and the stored-value
directions; rollback is the single implementation PR, with no migration
or data repair in either direction.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-1248

## 30. Room and room-type capacity is a whole number of at least 1 (Refs #637)

Rooms was accepting a capacity it could not honour. Both inventory
writes kept `capacity` only when it was a `number`
(`services/rooms/src/store.ts:248` for `UpsertRoomType`, `:279` for
`UpsertRoom`; the Postgres twins at `services/rooms/src/pgstore.ts:146`,
`:207`), while the service's own contracts already declared the field
`{"type": "integer", "minimum": 1}`
(`contracts/http/UpsertRoom.json:19`,
`contracts/http/UpsertRoomType.json:16`) and this LLD already listed
`VALIDATION_FAILED` for both operations. So a negative or zero capacity
was stored, `2.5` was kept in memory and rounded by the Postgres `INT`
assignment cast, `1e999` — which `JSON.parse` turns into `Infinity` —
fails the driver and answers `INTERNAL_ERROR` 500 instead of a refusal,
`NaN` passes a direct store call, and a present non-number (`"2"`,
`null`, `true`, `[2]`) is silently dropped to the stored value and
reported as success. The two stores then disagree about the effect, and
neither refuses a value the declared contract forbids.

From #637 on, a present capacity must be a whole number of at least 1 or
the write is refused. Three properties define the change:

- **The rule is one shared check inside the module, before any write.**
  A single exported helper beside `requireDate`/`requireString`
  (`services/rooms/src/store.ts:118-128`) decides the capacity for both
  `RoomStore` and `PostgresRoomStore`, called at each store's capacity
  read before a record is built or a transaction opened, so both stores
  answer the same status, code, field, and sentence by construction and
  a value the service can name never becomes an `INTERNAL_ERROR` 500.
  It is module logic, not schema: no migration, `CHECK`, backfill,
  truncation, or read-time re-validation, so a capacity already stored
  outside the rule keeps reading exactly as stored.
- **An unusable value is refused by name and nothing is written.**
  A negative, zero, fractional, non-finite, `NaN`, or non-number value
  is refused `VALIDATION_FAILED` (400) with `details.field: "capacity"`
  and one plain catalogue sentence, in both operations and both stores;
  no row is created or overwritten, an existing room or type keeps every
  field and its state, and no `room-upserted` event is emitted, so a
  refused save can never be read as a successful one.
- **Nothing else moves.** No operation, route, request or response
  field, status, envelope token, schema table, lifecycle state, desk
  control, or print rule is added or removed; the contract's existing
  integer type and minimum stay the declaration, no upper bound is
  added (the manage form's `1..20` remains a client sanity bound), and
  an omitted capacity keeps today's create-none / update-keeps meaning.
  `features` stayed unbounded at #637 (its own decision, #774) — superseded
  by #774's option-B bound, which refuses a present `features` outside the
  declared object shape by name (see the supersede note below and
  [LLD section 42](lld.md#42-room-and-room-type-features-carry-a-declared-object-bound-refs-774))
  — and the `ReleaseRoom` path with its explicit `toState` and
  `ALLOWED_TRANSITIONS` is untouched (#647, state-machine section 2.1;
  `FR-REA-1`, `FR-REA-3`). The only reader-visible move is the
  onboarding wizard's capacity sentence, aligned with the same floor in
  both locales so the desk cannot reach the server refusal from its own
  screen.

The change adds no module, dependency edge, data model, lifecycle state,
or endpoint: it is one field rule inside two existing writes, so the
container and component views (sections 2 and 3) stand unchanged. Where
the check sits, the value classes it refuses, the refusal contract, the
per-flow diagrams, the contract edits, and the verification plan:
`docs/architecture/lld.md`
[section 38](lld.md#38-room-and-room-type-capacity-is-a-whole-number-of-at-least-1-refs-637);
per-service note: `docs/architecture/services/rooms.md` section 11;
product conditions `AC-CAP-1`..`AC-CAP-4` in
`docs/product/acceptance-criteria.md` section 31; FRs `FR-CAP-1`..`FR-CAP-4`
in `docs/requirements/mvp-requirements.md` section 39; business rule
BR-69. Risk R-24 records the over-refusal and stored-value directions,
including the pre-existing Postgres `INT` ceiling for a contract-admitted
value above 2147483647; rollback is the single implementation PR, with
no migration or data repair in either direction.

Supersede note (Refs #774, LLD section 42): the "`features` stays
unbounded" sentence in the paragraph above is history of the #637
decision and is superseded for `features` by
[LLD section 42](lld.md#42-room-and-room-type-features-carry-a-declared-object-bound-refs-774)
and D-47 in `docs/project/decision-log.md`
[the decision log](../project/decision-log.md). The owner picked option B
on 2026-12-15: a present `features` on `UpsertRoom` or `UpsertRoomType`
is one plain object within the #640 shape, and every other present value
is refused `VALIDATION_FAILED` naming `features` with nothing written; an
omitted `features` keeps create-`{}`/update-keeps meaning and stored
objects are never re-validated, migrated, or backfilled. The release-target
exclusion beside it is untouched.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-1262

## 31. Admin refuses to boot without its per-sale signing key and boot secret (Refs #638)

Admin was booting on published credentials. The session signing key fell
back to `"dev-only-change-me"` when `ADMIN_TOKEN_KEY` was unset
(`services/admin/src/store.ts:234`, the same expression at
`services/admin/src/pgstore.ts:72`), and the boot owner secret fell back
to `"change-me"` when `ADMIN_BOOT_SECRET` was unset
(`services/admin/src/server.ts:119-123`, seeded through `ensureBootUser`
at `services/admin/src/store.ts:262-281`). Nothing in the bundle
provisioned the signing key at all: `deploy/compose.yaml:141-149` passed
only the boot identity and the boot secret — the secret itself with the
fallback `change-me-dev-only` — the CI e2e jobs set the boot secret only
(`.github/workflows/ci.yml:500`, `:575`, `:676`), and both production
gates checked two secrets and never the key
(`script/preflight.sh:56-73`, `deploy/ansible/playbook.yaml:37-43`). So
every installation built from this bundle signed sessions with a key
printed in this repository, and a deployment that skipped the boot secret
created a live owner account whose password is public. The first matters
because the signature is what keeps a leaked token id useless once it
leaves the service (LLD
[section 39](lld.md#39-admin-refuses-to-boot-without-its-per-sale-signing-key-and-boot-secret-refs-638));
the second is a direct takeover of the booking, folio, and
user-administration functions.

Three properties define the change:

- **Fail closed is the default, and the refusal precedes every side
  effect and the port.** One resolver at the top of the boot decides both
  secrets before the store is built, before a database connection or a
  migration, before the owner seed, and before `listen`, so a refused
  boot writes nothing, creates no owner, serves no request, and never
  answers `/healthz` — a container that cannot boot reads unhealthy
  instead of healthy with published credentials. It exits non-zero and
  prints one plain operator line naming the variable and the two ways
  forward, never a value.
- **One explicit switch re-opens the dev fallbacks, and nothing else
  does.** `ADMIN_DEV_MODE=1` alone restores `dev-only-change-me` and
  `change-me` for a missing variable, a provided value still wins, and
  the boot logs one warning naming the switch; any other value of the
  switch fails closed. `NODE_ENV` decides nothing in either direction:
  the production image sets it (`services/admin/Dockerfile:13`) and a
  local run does not, so a gate on it would either re-open the hole for a
  host that forgets it or break the local path.
- **The signing key becomes the third per-sale secret in the same
  release, and no compiled-in default survives.** `ADMIN_TOKEN_KEY` is
  provisioned and gated like `DB_PASSWORD` and `ADMIN_BOOT_SECRET`; both
  Admin bundle fallbacks go, both production gates refuse a missing or
  published value and refuse the switch, and the five-value denylist the
  pre-flight already owns (`script/preflight.sh:56-61`) applies inside
  the service too — a published value is not a secret, so it is refused
  on the same terms as a missing one.

Tier **T4 confirmed** (recorded by `product-owner` in
`docs/product/acceptance-criteria.md`
[section 32](../product/acceptance-criteria.md)): a boot-time behaviour
change plus a deployment and environment contract change. No subsystem,
dependency edge, data model, lifecycle state, operation, contract field,
error code, schema, migration, desk surface, control, catalogue key, or
print rule moves, so **no ADR and no T3 record**: the signing key is
provisioned the way the two existing per-sale secrets already are, the
decision is recorded once in D-44
(`docs/project/decision-log.md`), and a second record would duplicate and
contradict it. The deployment topology (section 7) and the CI strategy
(section 8) stand as written; only the per-sale secret set they carry
grows by one.

Where the resolver sits, the mandatory and optional variables, the exact
failure, the switch and the denylist, the three boot diagrams, the
verification plan, and the residual risks: `docs/architecture/lld.md`
[section 39](lld.md#39-admin-refuses-to-boot-without-its-per-sale-signing-key-and-boot-secret-refs-638);
per-service operations: `docs/architecture/services/admin.md` section 7;
the security posture: `docs/technical/security-threat-model.md` sections
4, 5, and 8 (the new R12); the service precondition in the contract
outline: `docs/technical/api-spec.md` section 2. Product conditions
`AC-BOOT-1`..`AC-BOOT-5`; FRs `FR-BOOT-1`..`FR-BOOT-5` and business rule
`BR-70`; risk R-25. The deployment, environment, runbook, release-note,
and rollback documents are the `release-manager` handoff; the bundle
files, the resolver, and the boot guards are the `dev` handoff; guard
traceability is the `qa-lead` handoff. Rollback is the single
implementation PR: the two fallback expressions and the two boot defaults
return, no migration or backfill exists in either direction, and the
rollback note must state that reverting re-opens the fail-open boot for
that release (R-25).

## 32. A failed Rates rate-plan write is refused, never reported as success (Refs #767)

Rates was reporting a plan write it had not performed. Its Postgres store
built the request-shaped plan (`services/rates/internal/store/postgres.go:88`),
ran the single insert/update with `RETURNING id, default_units`
(`:95-103`), and on a driver error returned that plan with a `nil` error
(`:104-110`, the `return plan, nil` at `:109`) — the branch even carried
a comment naming the fault as #633's residual risk
(LLD [section 37.6](lld.md#376-residual-risks-and-re-tier-trigger)). The
handler then answered `200` with `id: ""`
(`services/rates/internal/handler/handler.go:226-231`) while nothing was
stored, no `rate-plan-changed` event was emitted, and the next
`UpsertRatePrice` for that name refused `NOT_FOUND`. Every other Postgres
operation in the module already answered a driver failure through
`storeFailure()` (`services/rates/internal/store/postgres.go:58-60`); the plan upsert was the only one
that answered fiction.

From #767 on, a failed plan write is a failure, and it never looks like a
stored plan. Three properties define the change:

- **The store returns the answer its siblings already give.** A driver
  failure on the plan insert/update or its `RETURNING` scan returns
  `(nil, storeFailure())` — the existing `VALIDATION_FAILED` at status
  500 with the plain `rates.store.unavailable` sentence and empty
  `details`, the same class `UpsertRatePrice` answers for a failed plan
  lookup or insert (`services/rates/internal/store/postgres.go:135`, `:150`) — and never a
  request-shaped plan, an empty `id`, or a partial record. No new code,
  status mapping, field, route, or catalogue sentence is added, and the
  store-failure token does not move: aligning it with `INTERNAL_ERROR`
  (`BR-59`, whose `FR-ERR-1` wording covers the four Node services) would
  change every Rates write's failure answer and is a separate change
  across all thirteen `storeFailure()` call sites, recorded as R-26's
  re-tier trigger rather than widened here.
- **Nothing is written and no event is emitted, so a retry is the whole
  recovery.** The plan write is one statement with no explicit
  transaction, and the `rate-plan-changed` outbox insert is a second,
  later statement (`services/rates/internal/store/postgres.go:118`) the failure branch never reaches;
  a refused request therefore leaves the stored plan set, its prices,
  and its events exactly as they were. The operation is an upsert on the
  plan name (`services/rates/internal/store/postgres.go:96-101`, `services/rates/migrations/000002_schema.up.sql:19`), so the
  same request repeated after the database recovers creates or updates
  the plan normally — no replay, repair, queue, or idempotency key — and
  the Manage screen already stays on its existing failure sentence
  instead of advancing to a nightly-price write
  (`app/src/views/ManageView.vue:1833`, `:1869`).
- **Nothing else moves.** No module, dependency edge, endpoint, request
  or response field, status set, envelope token, schema table, migration,
  lifecycle state, desk control, catalogue key, or print rule is added or
  removed. The healthy create and update keep their stored values
  (name as the key, the sent description, the stored `defaultUnits` when
  the request omits it), their one `rate-plan-changed` event, and their
  `200` body unchanged; the `Repository` interface, the in-memory store,
  and the handler's success branch are untouched, and the best-effort
  outbox helper (`services/rates/internal/store/postgres.go:70-79`) stays exactly as it is.

The change adds no container or component edge: it is one error branch
inside a write the service already serves, so the container and
component views (sections 2 and 3) stand unchanged. Where the branch
sits, exactly which `*OpError` it returns, the transaction and rollback
semantics, retryability, the per-flow diagrams, the contract and
verification plan, and the residual risks:
`docs/architecture/lld.md`
[section 40](lld.md#40-a-failed-rates-rate-plan-write-is-refused-never-reported-as-success-refs-767);
per-service note: `docs/architecture/services/rates.md` sections 3, 4,
and 6; product conditions `AC-PLN-1`..`AC-PLN-4` in
`docs/product/acceptance-criteria.md` section 33; FRs
`FR-PLN-1`..`FR-PLN-5` in `docs/requirements/mvp-requirements.md`
section 41; business rule BR-71. Risk R-26 records the fault, both
overshoot directions, and the mitigation; rollback is the single
implementation PR, with no migration, backfill, or data repair in either
direction.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-1279

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-1288

## 33. ReleaseRoom accepts exactly the two specified release targets (Refs #773)

`ReleaseRoom` published four targets while the state machine specifies
two. The manifest admitted `vacant-dirty`, `vacant-clean`,
`vacant-inspected`, and `out-of-order`
(`contracts/http/ReleaseRoom.json:16`), and both stores followed it
tolerantly: any string in `ROOM_STATES` was accepted, an absent or
unknown `toState` became `vacant-dirty`, and only the explicit
`occupied` target was refused
(`services/rooms/src/store.ts:495-501`; Postgres
`services/rooms/src/pgstore.ts:522-528`). The specified state machine
names exactly two release targets — `occupied -> vacant-dirty` (the
room a stay really held on check-out or a move) and
`occupied -> vacant-inspected` (the room an aborted desk action assigned
and nobody used) — and out-of-order is entered only from a vacant state,
never from `occupied` (`docs/architecture/state-machine.md:129-166`,
`:119-122`; `docs/technical/schema.md:120-122`). The drift was
caller-visible: a caller could send an occupied room straight to
housekeeping-clean or out of order and skip the specified release flows.

From #773 on, one operation accepts exactly the two specified release
targets. Three properties define the change:

- **Two explicit targets, and the absent default is preserved.** A
  present `toState` of `vacant-dirty` or `vacant-inspected` is accepted;
  a missing `toState` still means `vacant-dirty`. `vacant-clean` and
  `out-of-order` are refused because no flow specifies them:
  housekeeping reaches clean through `UpdateRoomState`, and out-of-order
  is entered only from a vacant state through a date-ranged block.
- **An out-of-set target is a caller mistake, refused
  `VALIDATION_FAILED` with nothing written.** Every other present value —
  another state name, any other string, a non-string value, or `null` —
  answers the shared envelope with `VALIDATION_FAILED` (400),
  `details.toState` carrying the received value, and one plain sentence
  naming the two accepted targets. A present value is never defaulted.
  The refusal writes no room state, no `room_status_history` row, and no
  `room.state-changed` event in either store, because it is decided
  before the first mutation. The room's own answers keep precedence: an
  unknown room stays `NOT_FOUND` and a room that is not `occupied` stays
  `STATE_ILLEGAL` (422) whatever target was sent, so a room-state
  conflict is never re-reported as a validation failure.
- **The accepted releases do not move, and the transition table is not
  the guard.** `ReleaseRoom` stays outside `ALLOWED_TRANSITIONS`, so the
  #647 compensating `occupied -> vacant-inspected` release
  (`FR-REA-1`, `FR-REA-3`) and the #588 check-out release keep their
  behaviour byte for byte. Routing the operation through the transition
  table would refuse the compensating release, because its `occupied`
  row admits only `vacant-dirty`
  (`services/rooms/src/store.ts:45-52`).

Nothing else moves: no module, dependency edge, container or component
edge, endpoint, request or response field, status set, envelope token,
schema table, migration, lifecycle state, desk control, catalogue token,
or print rule is added or removed. The change is one shared input check
inside a write the service already serves, so the container and
component views (sections 2 and 3) stand unchanged, and the desk's
two-target helper and the e2e default callers need no change
(`app/src/views/StayView.vue:1383`; `script/e2e-desk-loop.sh:358`).
Where the guard sits, the refusal shape and its nothing-written
semantics, the transition-table boundary, the per-flow diagram, the
contract and verification plan, and the residual risks:
`docs/architecture/lld.md`
[section 41](lld.md#41-releaseroom-accepts-exactly-the-two-specified-release-targets-refs-773);
per-service note: `docs/architecture/services/rooms.md` sections 4, 6, 8,
and 12; product conditions `AC-REL-1`..`AC-REL-5` in
`docs/product/acceptance-criteria.md` section 34; FRs
`FR-REL-1`..`FR-REL-5` in `docs/requirements/mvp-requirements.md`
section 42; business rule BR-72. Risk R-27 records the drift, both
overshoot directions, and the mitigation; rollback is the single
implementation PR, with no migration, backfill, or data repair in either
direction.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-1327

## 34. Desk UI 100% board parity (Refs #830) — presentation only

Owner directive D-48 (2026-12-20, issue #830) requires 100% parity
between the desk UI and the owner-supplied design boards after the
refreshed #563 audit at master `1195b9b`, closing the eight app-vs-board
gaps that were not owner-requested or decided: G-MG-1 (Manage numbered
`h2` section headings), G-MN-1 (Main separate `Chờ kiểm tra` card),
G-MN-2 (Main headerless two-cell stay rows), G-MN-3 (Main board copy
`Làm mới` / `Phòng ngừng sử dụng`), G-OB-1 (Onboarding slim setup header
`Thiết lập khách sạn`), G-RM-1 (Rooms bare chip labels), G-ST-2 (Stay
conditional check-in status paragraph), and G-AD-2 (Admin curated
three-row config summary). Tier T2 (reader-visible UI/copy/layout parity
only; no new subsystem, boundary, contract, schema, lifecycle, token, or
print change — hence no new ADR). The decision supersedes the #563
accepted-divergence dispositions recorded for those eight gaps only;
every other recorded decision and app-required extra stands (G-ST-1
reviewer role select #567, G-BK-1 DatePicker #581, G-SH-4/D-29 nav
spacing, G-BM-1/D-28 booking decisions, G-SH-5 read-only designs, the
sign-in gate and account disclosure, offline banner, app-only
Manage/Bookings tabs, DailySheet line, Move room card, the app-only
five-lane room board and Main room-map, unknown-floor group, wizard
steps 2–4, and the recorded flow states). The owner files under
`docs/design/*` stay read-only and byte-identical.

No new subsystem, no boundary change, no contract change:

- **Presentation only.** Templates, styles, catalogue strings,
  component/unit/browser tests, design-facts/DOM-diff assertions and
  allowlist entries, and the #563 living record/evidence change. Every
  operation, route, request and response field, status set, refusal
  condition, state transition, event, audit row, idempotency key,
  persistence path, and print output stays exactly as today.
- **One route-scoped presentation branch.** The onboarding setup header
  is a template branch inside the existing signed-in shell on the
  existing `/onboarding` route — no route, nav tab, guard, component
  family, or token is added or removed. Onboarding stays the tab-less
  screen; other routes keep the nine-tab shell and the D-29
  narrow-band rule.
- **Read-only Admin summary.** The configuration card keeps reading the
  same `GetHotelConfig` answer and writes nothing; it renders only the
  board's curated three rows (Config version, Check-in time, Check-out
  time) with `—` for an absent time and drops the raw key/value rows.
- **No service, schema, or technical-contract change.** No file under
  `services/` or `contracts/` changes; `docs/technical/api-spec.md`,
  `docs/technical/schema.md`, and
  `docs/technical/desk-ui-fact-schema.md` (schemaVersion 1) are
  untouched; no migration, stored value, lifecycle state, or token
  moves.

The build-ready decomposition, the two per-flow implementation diagrams
(Onboarding setup-header route branch and Admin config summary, happy
path plus failure/rollback path), the explicit no-change boundary, the
supersede pointers, and the verification plan live in
`docs/architecture/lld.md`
[section 43](lld.md#43-desk-ui-100-board-parity-refs-830);
product scope, UI contract delta, catalogue table, and guard/evidence
requirements are `docs/product/desk-ui-design-rollout.md` [section 6.23](../product/desk-ui-design-rollout.md);
done-conditions are `AC-PAR-1`..`AC-PAR-10` in
`docs/product/acceptance-criteria.md` [section 36](../product/acceptance-criteria.md);
FR/NFR wording is `FR-PAR-1`..`FR-PAR-10` in
`docs/requirements/mvp-requirements.md` [section 44](../requirements/mvp-requirements.md);
the decision is D-48 in `docs/project/decision-log.md`; guard mapping
and the DOM-diff allowlist are the `qa-lead` handoff.

Rollback: revert the single implementation PR; the previous markup and
copy return together with the catalogue keys, tests, design-facts/
DOM-diff pins, audit record, and evidence images. No schema, stored
data, migration, API compatibility surface, or print output exists to
undo.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-1427

## 35. Desk UI heavy-data layout robustness (Refs #831) — presentation only

Owner directive D-49 (2026-12-20, issue #831; owner directive after the
refreshed #563 audit, issue comment 6722330389) is the robustness half
of the same directive whose board-parity half was D-48 (#830): every
desk surface — shell/nav, Main, Stay, Onboarding, Rooms, Book, Folio,
Admin, Manage, and Bookings, with Print checked for shared-rule leakage
— must stay smooth, readable, and unbroken at 1200px content width under
the realistic and heavy data profile (about 50 rooms across floors in
all five display states, 60+ guests with long names including a long
unbroken token, long room-type and rate-plan names, at least 30 folio
lines, at least 39 audit entries, 60+ default-range bookings, 25+ staff
accounts, long lists and selects), seeded through the public contract
only into an isolated `hotel-lab-*` compose lab and torn down with
`down -v` after capture. Tier T2 (reader-visible layout/CSS robustness
only; no new subsystem, boundary, contract, schema, lifecycle,
operation, route, request or response field, status set, error code,
event, token, copy, or print rule — hence no new ADR). D-49 supersedes
no part of D-48 and no recorded divergence: every #830 parity closure
(`AC-PAR-1`..`AC-PAR-10`) and every recorded owner-requested/decided
divergence and app-required extra stands. The owner files under
`docs/design/*` stay read-only and byte-identical.

No new subsystem, no boundary change, no contract change:

- **Presentation only.** Screen-scoped layout CSS, a 1200px heavy-data
  Playwright guard, audit evidence under `docs/testing/evidence/831/`,
  and refreshed affected #563 living-record entries and images change.
  Every operation, route, request and response field, status set,
  refusal condition, state transition, event, audit row, idempotency
  key, persistence path, and print output stays exactly as today.
- **One screen-scoped stylesheet authority.** All desk screen layout
  CSS stays inside the single `@media screen` block in `app/src/App.vue`;
  the only view-scoped style blocks stay the `@media print` isolation
  rules in `BookView.vue` and `PrintView.vue`. Fixes are layout rules on
  existing components — zero-minimum grid/flex children, long-token
  wrapping inside cards/cells/rows/selects, non-shrinking 44px controls,
  bounded form controls, preserved column counts and board proportions —
  with no new component family, token, or visual redesign.
- **No service, schema, or technical-contract change.** No file under
  `services/` or `contracts/` changes; `docs/technical/api-spec.md`,
  `docs/technical/schema.md`, and the desk UI fact schema
  (`schemaVersion: 1`, with its layout-robustness boundary note) keep
  their contracts; no migration, stored value, lifecycle state, or token
  moves.

The normative layout-rule contract, the per-surface containment map and
preserved proportions, the render-under-heavy-data happy-path and
failure/rollback diagrams, the explicit no-change boundary, supersede
pointers, and the verification plan live in `docs/architecture/lld.md`
[section 44](lld.md#44-desk-ui-heavy-data-layout-robustness-refs-831);
product scope, data profile, UI contract delta, and guard/evidence
requirements are
`docs/product/desk-ui-heavy-data-robustness.md`;
done-conditions are `AC-ROB-1`..`AC-ROB-6` in
`docs/product/acceptance-criteria.md`
[section 37](../product/acceptance-criteria.md#37-desk-ui-heavy-data-layout-robustness-refs-831);
FR/NFR wording is `FR-ROB-1`..`FR-ROB-6` and `NFR-ROB-1` in
`docs/requirements/mvp-requirements.md`
[section 45](../requirements/mvp-requirements.md);
the decision is D-49 in `docs/project/decision-log.md`; guard mapping
and the evidence record are the `qa-lead` handoff.

Rollback: revert the single implementation PR; the previous layout CSS
returns together with the heavy-data guard, evidence record, refreshed
#563 images, and re-pinned guards. No schema, stored data, migration,
API compatibility surface, or print output exists to undo.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-1439
