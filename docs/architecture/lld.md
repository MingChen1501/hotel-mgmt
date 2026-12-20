# Low-level design — small-hotel PMS

Status: active (Closes #97). Owned by `architect`. This document is
the build-ready decomposition of the accepted direction
(ADR-0001, accepted 2026-10-23; HLD; system architecture): per-module
responsibilities, interfaces with signatures, internal data flow,
outbox events, and error mapping, plus the monorepo codebase layout.
It adds no product behaviour: every responsibility traces to an FR/NFR
in `docs/requirements/mvp-requirements.md`, every payload field to an
entry in `docs/requirements/data-dictionary.md`, every rule to
`docs/requirements/business-rules.md` (BR-n), and every cross-module
need to `docs/requirements/integration-contract-needs.md` (BA needs,
section n below). Technical encodings decided here (transports, token
mechanics, atomicity mechanisms, delivery guarantees) are the
architect's answers to the BA open questions OQ-C1..OQ-C6; anything
the FRs leave undecided is marked deferred with a reason.

## 0. Cross-cutting decisions (apply to every module)

- Transport: synchronous calls are HTTP/JSON behind Nginx, base path
  `/v1/<contract-lowercase>/<operation>`, POST with a JSON body.
  gRPC stays a later optimisation, never a silent substitution: any
  move needs a versioned contract change (see
  `docs/technical/integration.md`).
- Identity: every call carries an opaque session token issued by
  Admin. Tokens are HMAC-signed by an Admin-held key and validated
  locally by each provider (signature + expiry); revocation is
  re-checked with Admin at least every 5 minutes and always on
  sensitive operations (user/role changes, open-balance approvals,
  day-close). Idle sessions end after 15 minutes without activity
  and identities lock after 5 consecutive wrong secrets
  (`NFR-SEC-2`; enforcement points in
  `docs/technical/security-threat-model.md`). This answers OQ-C4:
  cached-token validation with bounded revalidation, not per-call
  remote validation, so desk steps keep their 3-second bound
  (`NFR-PERF-1`).
- Errors: every refusal uses the envelope in
  `docs/technical/error-handling.md` (`code`, `message`, `details`,
  `traceId`). Session-expiry refusals use code `UNAUTHENTICATED`
  and locked-identity refusals use code `IDENTITY_LOCKED` (both
  assigned here and registered in
  `contracts/errors/envelope.json`). A provider that must be read to
  decide an operation but cannot be reached fails the operation closed
  with `UPSTREAM_UNAVAILABLE` (503; registered here, Refs #601 — the
  Reservations -> Rates check already emits it). All other codes are
  the existing ones.
- Time: `timestamptz` everywhere (carries the UTC offset,
  `NFR-TZ-1`); hotel-local rendering is a presentation concern fed
  by the hotel timezone from config.
- Money: BIGINT minor currency units, never floating point
  (`api-spec.md` [section 1](../technical/api-spec.md); Billing uses `BigDecimal`/exact decimal in
  memory and persists minor units).
- Audit: every creation, change, state transition, charge, and
  payment persists actor + timestamp on the owning row
  (`NFR-AUD-1`, recording only); each module writes only its own
  audit columns. The actor is the authenticated session, never the
  request-supplied string (section 34; Refs #643).
- Config: each module reads its section 3.1 values at startup via
  `AdminService.GetHotelConfig` and applies `ConfigChangedEvents`
  afterwards; if Admin is unreachable a module serves from its last
  cached values (offline-first, `NFR-AVL-1`) and reconciles on
  reconnect. Delivery is at-least-once, ordered per aggregate, with
  idempotent apply keyed by event id (answers OQ-C2).
- Outbox: every state change that other modules must see is written
  atomically with the change into a per-schema `outbox` table; a
  single dispatcher process relays rows to subscribers (Reporting
  read model, config consumers). No module reads another module's
  tables, ever.
- Reporting lag (answers OQ-C1): the read model trails the owning
  stores by at most 60 seconds in normal operation; every report
  carries its data-as-of timestamp; a stalled feed degrades report
  freshness and raises a monitoring alert but never blocks booking,
  check-in, or check-out.
- Export snapshot (answers OQ-C5): each owning module contributes
  its slice as of a run cut-timestamp recorded in a manifest;
  slices may skew by the run duration. A fully quiesced,
  point-in-time copy is a documented restore-point procedure in the
  runbook, not the daily path.
- Inventory co-editing: room and room-type setup is co-editable by
  the owner (`FR-ADM-3`) and the manager (`FR-RMS-4`) through the
  same `RoomInventoryService` setup operations; there is no primary
  editor and no separate inventory store.

## 1. Reservations (Go)

Responsibilities: direct reservations, modification, cancellation,
walk-in, calendar, no-show (`FR-RES-1..6`; BR-1..BR-8). Owns the
reservation store; emits `ReservationEvents`.

Interfaces (provider: `ReservationService`):

| Operation | Request | Response | Errors |
|---|---|---|---|
| `CreateReservation` | roomType, arrivalDate, departureDate, guestLink, priceBasis (advisory), discountName?, idempotencyKey; `sellableUnits` advisory (ignored since #631) | reservationRef, state=confirmed, quotedTotal | `CONFLICT` (type+dates), `STATE_ILLEGAL` (restriction), `VALIDATION_FAILED` (missing guest field), `NOT_FOUND` (type/rate), `PRICE_CHANGED` (request total disagrees with the quote; Refs #632), `UPSTREAM_UNAVAILABLE` (Pricing or capacity source unreadable; Refs #632, #631) |
| `ModifyReservation` | reservationRef, newDates?, newRoomType?, newGuest?, priceBasis (advisory), idempotencyKey; `sellableUnits` advisory (ignored since #631) | reservationRef, recalculatedTotal | as above + `STATE_ILLEGAL` (already checked-in) |
| `CancelReservation` | reservationRef, reason (from hotel list) | state=cancelled | `STATE_ILLEGAL` (already checked-in), `VALIDATION_FAILED` (reason missing) |
| `MarkNoShow` | reservationRef, reason | state=no-show | `STATE_ILLEGAL` (arrival date not passed / already in house) |
| `GetReservation` | reservationRef | full reservation incl. price basis, history | `NOT_FOUND` |
| `CheckInReservation` | reservationRef, stayId, actor | reservation state=checked-in with the stay link | `NOT_FOUND`, `STATE_ILLEGAL` (not confirmed) |
| `CheckOutReservation` | stayId, actor (STAY -> RES; resolved by the stay link) | reservationId, reservationRef, state=closed, stayId | `NOT_FOUND` (no booking carries the stay link), `STATE_ILLEGAL` (the booking behind the stay is not checked in) |
| `QueryCalendar` | dateFrom, dateTo, roomType? | reservations per date/type with state | — |
| `GetDueReservation` | reservationRef (STAY -> RES) | reservation with dates, type, guestLink, priceBasis | `NOT_FOUND`, `STATE_ILLEGAL` (not due/arrivable) |

Outbound calls (consumer): `PricingService.CheckRestrictions`,
`QuotePrice`; `RoomInventoryService.CheckRoomTypeSellability` (the
overbooking guard's ceiling from #631; the `CheckSellableCount` call
listed here earlier is the desk-facing availability overview, not the
ceiling — section 26); `GuestService.IdentifyGuest`,
`GetBookingContext` — all synchronous inside the booking step
(BA needs section 1).

Internal data flow (`CreateReservation`): validate token + role ->
load hotel config values (mandatory guest fields, restrictions) ->
call Pricing (restrictions, quote) and Guests (identify) -> derive the
overbooking ceiling from Rooms `CheckRoomTypeSellability` for the type
and dates (server-side, caller token forwarded, fail-closed; section 26)
-> atomically insert the reservation row guarded by the overbooking
check (one transaction: count overlapping confirmed and checked-in
reservation rows for the type/dates against the derived ceiling —
checked-in rows cover the in-house share, so the guard never reads
another store; insert only if capacity remains — answers OQ-C3 for
`NFR-CON-1`) -> write `ReservationEvents.created` to outbox in the same
transaction -> return ref. The request's `sellableUnits` is advisory and
never reaches the guard (ADR-0006). `ModifyReservation` re-runs the
guard for the new dates/type with a ceiling read for those effective
values and reprices from the rate plan in force (BR-2, BR-13).

Error mapping: restriction violated -> `STATE_ILLEGAL` naming the
restriction (`FR-RTE-4`); last-unit race lost -> `CONFLICT` naming
type+dates (`NFR-CON-1`); capacity source unreadable ->
`UPSTREAM_UNAVAILABLE` 503 (`Refs #631`); missing mandatory guest field ->
`VALIDATION_FAILED` naming the field (`FR-CUS-1`); unknown type/plan
-> `NOT_FOUND`.

`CheckOutReservation` (Refs #646, flow detail in
[section 22](#22-departure-completes-the-booking-and-releases-availability-refs-646)):
resolve the booking by `stay_id = stayId` (the unique stay link set at
check-in, `migrations/000002_schema.up.sql:33`) -> an already-`closed`
booking returns unchanged (`closed` is its own idempotency guard, so a
replayed close completes once) -> a `checked-in` booking flips to
`closed` in one transaction with its `reservation_changes` row
(`state`, `checked-in` -> `closed`, actor, timestamp, `NFR-AUD-1`) and
`updated_by`/`updated_at` on the row -> any other state is
`STATE_ILLEGAL` naming it, and an unmatched `stay_id` is `NOT_FOUND`.
No outbox row is written by this change (22.5); the dates are kept, so
an early departure releases the remaining nights by state, not by
rewriting the booking.

Outbox events (`ReservationEvents`): `created`, `modified`,
`cancelled`, `no-show` — each carrying ref, dates, roomType,
guestLink, priceBasis total, actor, timestamp.

Error mapping: restriction violated -> `STATE_ILLEGAL` naming the
restriction (`FR-RTE-4`); last-unit race lost -> `CONFLICT` naming
type+dates (`NFR-CON-1`); missing mandatory guest field ->
`VALIDATION_FAILED` naming the field (`FR-CUS-1`); unknown type/plan
-> `NOT_FOUND`.

## 2. Stay / front desk (Node.js/TypeScript)

Responsibilities: check-in, check-out, room moves, early/late times,
arrivals/departures (`FR-FDK-1..5`; BR-16..BR-20). Owns the stay
store; emits `StayEvents`.

Interfaces (provider: `StayService`):

| Operation | Request | Response | Errors |
|---|---|---|---|
| `CheckIn` | reservationRef, roomNumber, actualArrivalTime?, idempotencyKey | stayId, roomNumber, state=in-house | `CONFLICT` (room taken), `STATE_ILLEGAL` (room not ready / reservation not due), `VALIDATION_FAILED` (missing check-in field) |
| `GetStay` | stayId or reservationId | stay record | `NOT_FOUND`, `VALIDATION_FAILED` (neither identifier) |
| `QueryStays` | state? | stays, each exactly once | `VALIDATION_FAILED` (unknown state) |
| `CheckOut` | stayId, folioId, actor, idempotencyKey; `folioBalanceMinor` / `openBalanceApproval` accepted as advisory and ignored (Refs #601) | stay closed, invoiceRef, `bookingCompletion` (completed / not-recorded, Refs #646) | `SETTLEMENT_REQUIRED` (open balance, no provenanced approval), `CONFLICT` (presented folio is not the stay's), `UPSTREAM_UNAVAILABLE` (Billing unreadable), `STATE_ILLEGAL` (not in house) |
| `MoveRoom` | stayId, toRoomId, actor, idempotencyKey (Refs #647: the request shape the contract carries) | stayId, roomId, state=in-house, move (fromRoomId, toRoomId, movedAt) | `STATE_ILLEGAL` (not in house), `NOT_FOUND` (unknown stay), `VALIDATION_FAILED` (the guest is already in that room), `CONFLICT` (target room just taken — raised by `AssignRoom` before the move) |
| `RecordActualTimes` | stayId, actualArrival?, actualDeparture? | stayId, kept times | `VALIDATION_FAILED` (implausible values per hotel times) |
| `ListArrivalsDepartures` | businessDate | arrivals, in-house, departures, each exactly once | — |
| `GetStayRef` | stayId (BIL -> STAY) | stay link: guest, room, in-house state | `NOT_FOUND`, `STATE_ILLEGAL` (closed) |

Outbound calls (consumer): `ReservationService.GetDueReservation`;
`ReservationService.CheckOutReservation` (from #646 on, after the close
commits — LLD [section 22](#22-departure-completes-the-booking-and-releases-availability-refs-646));
`RoomInventoryService.FindReadyRoom`; the desk, not this service, calls
`RoomInventoryService.AssignRoom` and `ReleaseRoom` around check-in,
check-out, and room moves (Refs #647, as built
`app/src/views/StayView.vue:1249-1261`, `:1652-1690`; ownership table in
[section 23.1](#231-which-layer-owns-what)); `GuestService.GetGuest`;
`BillingService.GetFolioBalance` — the last
one is read by the service itself at the check-out gate from #601 on
(LLD [section 21](#21-server-side-check-out-gate-and-approval-provenance-refs-601)),
not only by the desk; `RequestCheckoutGate` stays deferred (F4) — all
synchronous inside desk steps (BA needs sections 2–3).

Internal data flow (`CheckIn`): validate token + role -> fetch due
reservation -> fetch guest (mandatory check-in fields) -> find/assign
room via `AssignRoom` (provider-side atomic guard, `NFR-CON-2`) ->
insert stay row + link reservation -> mark reservation checked-in via
own update -> emit `StayEvents.checked-in` via outbox. Check-out
additionally re-reads the folio through Billing and applies the gate
first, refusing with `SETTLEMENT_REQUIRED` unless settled or a
provenanced approval is recorded (BR-17; server-side read from #601,
LLD [section 21](#21-server-side-check-out-gate-and-approval-provenance-refs-601)),
then flips `in-house -> closed` and, before answering, completes the
booking through `CheckOutReservation` (section 22). A completion that
cannot be recorded does not undo or refuse the committed close: it is
reported in `bookingCompletion` instead (FR-DEP-5).

Outbox events (`StayEvents`): `checked-in`, `moved`, `actual-times-
recorded`, `checked-out` — stayId, guestLink, room links, times,
actor, timestamp.

Error mapping: room just taken -> `CONFLICT` naming the room
(`NFR-CON-2`); room not vacant/clean/inspected -> `STATE_ILLEGAL`
naming room+state (BR-16, BR-28); blocked date -> refusal naming the
block (`FR-RMS-3`); open balance without approval ->
`SETTLEMENT_REQUIRED` (`FR-BIL-7`). A booking completion that cannot be
recorded is not a close refusal: the close stays `200` with
`state: closed` and names the outcome in `bookingCompletion`
(section 22.2, FR-DEP-5).

## 3. Rooms (Node.js/TypeScript)

Responsibilities: inventory, housekeeping states, out-of-order blocks,
room/room-type setup (`FR-RMS-1..4`; BR-9, BR-12, BR-28, BR-29).
Owns the room store; emits `RoomStateEvents`.

Interfaces (provider: `RoomInventoryService`):

| Operation | Request | Response | Errors |
|---|---|---|---|
| `CheckRoomTypeSellability` | roomType, dateFrom, dateTo | `totalCount`, `blockedRooms`, derived `sellableCount` (block-free rooms in a sellable state; section 36) | `NOT_FOUND` (unknown type), `VALIDATION_FAILED` (missing field, reversed range) |
| `FindReadyRoom` | roomType, date | room candidates (number, floor, bed, capacity, features) | `NOT_FOUND` (no ready room) |
| `AssignRoom` | roomNumber, stayLink, idempotencyKey | assignment receipt | `CONFLICT` (just taken), `STATE_ILLEGAL` (not ready / blocked) |
| `ReleaseRoom` | roomNumber, toState, actor | new state | `STATE_ILLEGAL` (illegal transition); `VALIDATION_FAILED` (present `toState` outside the two accepted release targets — section 41) |
| `UpdateRoomState` | roomNumber, newState, actor | new state + history entry | `STATE_ILLEGAL` (e.g. dirty straight to inspected) |
| `ListRoomsByState` | stateFilter | rooms in state, each exactly once | — |
| `BlockRoom` / `ReleaseBlock` | roomNumber, dateRange, reason | block record / release | `STATE_ILLEGAL` (block of an occupied room) |
| `UpsertRoom`, `UpsertRoomType` | floor, bed, capacity, features | saved record | `VALIDATION_FAILED` (missing field, present `capacity` outside the whole-number-of-at-least-1 rule — section 38, or present `features` outside the declared object shape — section 42) |

Internal data flow (`AssignRoom`): single conditional atomic write —
update the room row to occupied only if its current state is
vacant-inspected and no block covers the date (one statement,
row lock; answers OQ-C3 for `NFR-CON-2`); on zero rows affected
return `CONFLICT`/`STATE_ILLEGAL` with the current state named.
Housekeeping advances dirty -> clean -> inspected, each step a row
update + history row + outbox event, enforced by a transition check
(BR-28).

Outbox events (`RoomStateEvents`): `state-changed`, `blocked`,
`block-released`, `room-upserted` — room number, old/new state,
block range+reason, actor, timestamp.

Error mapping: illegal transition -> `STATE_ILLEGAL` (BR-28); a
release `toState` outside `{vacant-dirty, vacant-inspected}` or a present `features` outside the declared shape (sections 41, 42) ->
`VALIDATION_FAILED` naming the field, before any write; blocked-date
use -> refusal naming the block (`FR-RMS-3`); occupied block attempt ->
`STATE_ILLEGAL` (Seq-13 precondition).

Consumed by the booking path from #631: Reservations reads
`CheckRoomTypeSellability` per booking attempt and derives the
overbooking ceiling from `totalCount - len(blockedRooms)` (LLD section
26; ADR-0006). The derived `sellableCount` stays the desk-facing
availability figure — the guard does not consume it, so #636's
room-state accounting can change that number without silently moving the
guard's ceiling.

## 4. Rates & Availability (Go)

Responsibilities: rate plans, availability counts, discounts, stay
restrictions, price basis (`FR-RTE-1..5`; BR-9, BR-10, BR-13..BR-15).
Owns the pricing store; emits `RateEvents`.

Interfaces (provider: `PricingService`):

| Operation | Request | Response | Errors |
|---|---|---|---|
| `CheckSellableCount` | roomType, dateFrom, dateTo | count per date | `NOT_FOUND` (unknown type) |
| `CheckRestrictions` | roomType, dateFrom, dateTo | pass/fail + violated restriction | `STATE_ILLEGAL` naming the restriction |
| `QuotePrice` | roomType, dates, discountName? | nightly breakdown, plan ref, total | `NOT_FOUND`, `VALIDATION_FAILED` (unknown discount) |
| `UpsertRatePlan`, `UpsertRatePrice`, `UpsertRestriction`, `UpsertDiscount` | (manager setup payloads: plans, nightly prices per type/date, restrictions, discounts) | saved record | `VALIDATION_FAILED`, `NOT_FOUND` (unknown plan/type) |

Internal data flow (`QuotePrice`): load plan prices for type+dates
-> apply named discount/special price if given (kept by name, BR-15)
-> return breakdown; the quoted basis is stored by Reservations, so
later rate changes never alter it unless explicitly recalculated
(BR-13). Availability counts report the pricing store's cached
inventory input per date (the first plan in name order that prices the
type and carries a `defaultUnits`, else `0`; the request's
`totalUnits` is advisory only and never sets the count since #633,
section 37) — a desk-facing overview, not the booking
guard's ceiling: the guard derives its ceiling from the Rooms room
inventory since #631 (section 26; ADR-0006), because this operation's
`totalUnits` input is itself a request value and its plan-default
fallback is not a maintained inventory figure. The authoritative guard
stays in the Reservations store transaction (section 1).

Outbox events (`RateEvents`): `rate-plan-changed`,
`restriction-changed`, `discount-changed` — availability-count inputs
per type/date for the Reporting read model.

Error mapping: restriction violated -> `STATE_ILLEGAL` (BR-10); no
sellable unit -> `CONFLICT` (raised by Reservations on the guard,
`NFR-CON-1`); unknown type/plan -> `NOT_FOUND`.

## 5. Guests (Node.js/TypeScript)

Responsibilities: profiles, preferences/notes, repeat-guest flag,
confirmation record (`FR-GST-1..4`). Owns the guest store; emits
`GuestEvents`.

Interfaces (provider: `GuestService`):

| Operation | Request | Response | Errors |
|---|---|---|---|
| `IdentifyGuest` | search keys (name/contact/ref) | profile + stay history + returning flag + past-stay count | `NOT_FOUND` |
| `GetBookingContext` | guestLink | preferences, notes | `NOT_FOUND` |
| `GetGuest` | guestLink | profile + mandatory-field status | `NOT_FOUND` |
| `UpsertGuest` | identifying/contact details, preferences, notes | guestLink | `VALIDATION_FAILED` (missing hotel-mandatory field) |
| `ProduceConfirmation` | reservationRef (record attached from the RES-side guest block) | confirmation record (hotel, guest, dates, type, price) | `NOT_FOUND` (no stored record for the ref) |

Internal data flow: single-guest-record CRUD; stay links appended on
stay lifecycle events consumed from `StayEvents` (link-only, no
stay data duplicated beyond the link + count inputs). Returning flag
derives from completed-stay count (`FR-GST-3`). Mandatory-field
enforcement reads the hotel's `FR-CUS-1` set from cached config.

Outbox events (`GuestEvents`): `profile-created`, `profile-updated`,
`stay-linked` — stay links for history/returning counts in
Reporting.

Error mapping: unknown guest -> `NOT_FOUND`; missing mandatory
field -> `VALIDATION_FAILED` naming the field (`FR-CUS-1`).

## 6. Billing (Java 21, Spring Boot)

Responsibilities: folios, charges, payments, taxes/fees, day-close,
settlement gate (`FR-BIL-1..7`; BR-17, BR-18, BR-21..BR-26). Owns the
folio store; emits `FolioEvents`. The one Spring-context service in
the budget (accepted mapping).

Interfaces (provider: `BillingService`):

| Operation | Request | Response | Errors |
|---|---|---|---|
| `GetFolioBalance` | stayLink | folio with every charge/payment line + running balance | `NOT_FOUND` (must not happen — one folio per stay, BR-21) |
| `RequestCheckoutGate` | — | — | NOT IMPLEMENTED (see D4 below): specified but never built; the settlement gate is enforced stay-side (`StayService.CheckOut` folio gate) fed by `GetFolioBalance` plus recorded approvals |
| `PostCharge` | stayLink, item (nightly room charge or defined charge item), amount, idempotencyKey | folio line + new balance | `VALIDATION_FAILED` naming undefined item (`FR-CUS-3`, BR-22) |
| `RecordPayment` | folioLink, method (cash|card — OQ-1 undecided, fixed until decided), amount, idempotencyKey | payment line + new balance | `VALIDATION_FAILED` (other methods, requirements section 3.2) |
| `ProduceInvoice` / `ProduceReceipt` | folioLink / paymentRef | printable record matching folio/payment exactly | `NOT_FOUND` |
| `RunDayClose` | businessDate | totals of charges + payments per method | — (no sign-off step until OQ-3 decided, BR-26) |
| `GetDayClose` | businessDate | stored day-close totals for the date | `NOT_FOUND` (no run for the date) |
| `UpsertChargeItem` | name, priceMinor | named hotel sellable for charge posting | `VALIDATION_FAILED` (blank name, negative price) |
| `UpsertTaxFeeRule` | name, percent (0–100) | named percentage rule applied to posted charges | `VALIDATION_FAILED` (blank name, out-of-range percent) |
| `RecordOpenBalanceApproval` | stayLink, approvedBy, role, reason? | folio with the recorded approval | `VALIDATION_FAILED` (missing approver/role) |

Outbound calls (consumer): `StayService.GetStayRef` (synchronous
read so every line matches its stay exactly, BA needs section 3b).

Internal data flow (`PostCharge`): validate token + role ->
`GetStayRef` (stay in house) -> resolve item against hotel charge
items (`FR-CUS-3`) and tax/fee rules (`FR-BIL-5`) -> derive tax/fee
amounts with exact decimal arithmetic -> append line, update running
balance, outbox `FolioEvents.charge-posted` — one transaction.
Folio creation is driven by `StayEvents.checked-in` (one folio per
stay, BR-21). Day-close aggregates posted lines per business date and
must agree with the folios (BR-26).

Outbox events (`FolioEvents`): `folio-opened`, `charge-posted`,
`payment-recorded`, `day-close-run` — posted charges/payments with
methods for revenue Reporting.

Error mapping: undefined charge item -> `VALIDATION_FAILED` naming
the item (assigned here per the BA suggestion); non cash/card
method -> `VALIDATION_FAILED` refusal (requirements section 3.2, OQ-1
pending); open balance without approval ->
`SETTLEMENT_REQUIRED` (`FR-BIL-7`).

## 7. Reporting (Go)

Responsibilities: occupancy, revenue, daily sheet, housekeeping
reports over its own read model (`FR-RPT-1..4`). Owns the
reporting read-model store; exposes a read API; emits no domain
events.

Interfaces (provider: `ReportingService`, synchronous read API):

| Operation | Request | Response | Errors |
|---|---|---|---|
| `OccupancyReport` | dateFrom, dateTo | per-date occupied/available counts + as-of timestamp | — |
| `RevenueSummary` | dateFrom, dateTo | room vs extra revenue totals + as-of | — |
| `DailySheet` | businessDate | arrivals, in-house, departures, open balances + as-of | — |
| `HousekeepingReport` | — | rooms needing cleaning/inspection right now + as-of | — |
| `HousekeepingReport` | — | rooms needing cleaning/inspection (inspected + out-of-order excluded) + as-of | — |

Internal data flow: event consumer subscribes to
`ReservationEvents`, `StayEvents`, `RoomStateEvents`,
`RateEvents`, `GuestEvents`, `FolioEvents`,
`ConfigChangedEvents` (hotel identity/times/wording for headers,
`FR-ADM-1`) and upserts read-model tables idempotently by event id;
reads serve from those tables only, never from other modules'
stores (HLD [section 3](hld.md)). Report targets: 2 years of 50-room data within
5 seconds (`NFR-PERF-2`) via pre-aggregated daily tables.

Outbox: none emitted (consumer only); maintains a consumer-offset
record per subscription for resume after restart.

Error mapping: none refuse at the desk — a lagging feed degrades
freshness (as-of timestamp shows it) but never blocks desk flows
(BA needs section 7).

## 8. Admin & Config (Node.js/TypeScript)

Responsibilities: hotel profile, users/roles, room/rate setup entry,
per-hotel customisation values, export/backup assembly
(`FR-ADM-1..5`, `FR-CUS-1..3`; BR-33..BR-42). Owns the config store;
emits `ConfigChangedEvents`; houses the identity component and the
export assembler.

Interfaces (provider: `AdminService`):

| Operation | Request | Response | Errors |
|---|---|---|---|
| `GetHotelConfig` | — (startup read) | full section 3.1 settings snapshot + schema version | — |
| `UpdateHotelConfig` | changed section 3.1 values | saved values + `ConfigChangedEvents` emitted | `VALIDATION_FAILED`, `FORBIDDEN` (role) |
| `CreateUser`, `UpdateUserRole`, `UnlockIdentity` | name, sign-in identity, role | account record | `FORBIDDEN`, `VALIDATION_FAILED` |
| `SignIn`, `SignOut` | identity, secret | session token / end | `UNAUTHENTICATED` (wrong secret / expired), `IDENTITY_LOCKED` (locked) |
| `ValidateSession` / `CheckRole` | token, required role | valid + role / refuse | `UNAUTHENTICATED` / `FORBIDDEN` |
| `CollectExportSlice` (fan-out to RES, STAY, BIL, GST, ROOM, RATE) | cut-timestamp | per-module slice + manifest entry | reported failure naming missing scope |
| `RunBackup` | — | success/failure report with time (`NFR-BKP-2`) | — (failures reported, never silent) |

Internal data flow (config update): validate role ->
validate against the versioned configuration schema ->
persist + audit (actor, timestamp) -> emit `ConfigChangedEvents`
(describes section 3.1 values; section 3.2 fixed items are never emitted as
configurable). Sign-in: verify secret (rate-limited, 5-strike
lockout), issue HMAC-signed token. Export: asynchronous job —
request slices from each owning module as of the cut-timestamp,
assemble, write to the on-premise target, report plain
success/failure with time (daily cadence until OQ-5 decided).

Outbox events (`ConfigChangedEvents`): hotel identity/contact,
local settings (timezone, standard times, retention floor),
required-field choices, cancellation wording + reason lists,
no-show rule, approval rule, charge items, tax/fee rules,
restrictions, discounts.

Error mapping: out-of-role -> `FORBIDDEN` (`NFR-SEC-1`); locked
identity -> `IDENTITY_LOCKED` (`NFR-SEC-2`); expired or signed-out
session -> `UNAUTHENTICATED` (`NFR-SEC-2`); incomplete
export slice -> reported failure naming the scope (`FR-ADM-5`).

## 9. Codebase layout (monorepo)

One top-level directory per deployable module plus shared contracts;
each module directory carries its own build, test, and run
instructions so one module can be worked without learning all
stacks (ADR-0001 consequences).

```text
services/
  reservations/        Go — module 1 (cmd/server, internal/..., migrations/)
  stay/                Node.js/TS — module 2
  rooms/               Node.js/TS — module 3
  rates/               Go — module 4
  guests/              Node.js/TS — module 5
  billing/             Java 21 Spring Boot — module 6 (src/main/..., flyway migrations)
  reporting/           Go — module 7 (consumer + read API)
  admin/               Node.js/TS — module 8 (incl. identity component)
contracts/             shared contract library (source of truth):
  events/              JSON Schemas for 5 of the 7 domain event families (Guest and Folio schemas pending — code is the source for those two until they land; see `docs/architecture/event-flow.md` section 2)
  http/                per-contract operation shapes (requests/responses)
  openapi.yaml         curated desk-loop OpenAPI subset (14 ops transcribed from `http/` shapes; byte-identical mirror at `frontend/docs/openapi.yaml`, checked by `script/openapi-route-check.sh`)
  errors/              the shared error envelope + code catalogue
  config-schema/       not landed as a `contracts/` tree — the versioned per-hotel configuration schema (section 3.1) lives as-built at `deploy/config/schema.json`
  messages/            no `contracts/messages/` tree — the catalogue lives as-built as per-service catalogues (`services/*/messages*`; NFR-I18N-1, no behaviour in wording)
frontend/              remainder static dir: `/docs` Swagger UI + byte-identical `docs/openapi.yaml` mirror (served by Nginx, no SSR runtime)
app/                   Vue 3 + Vite CSR desk UI (ADR-0003, accepted 2026-10-25; legacy static pages decommissioned in #299): Vite `base '/app/'`, static `dist/` into the Nginx image, `location /app/` + `try_files` fallback to `/app/index.html`; old `.html` paths return 301 redirects to the matching `/app/` routes; scaffold design in section 11 (Refs #291)
deploy/ansible/        offline packaging playbooks (release-manager owned; referenced, not added here)
```

Per-module directory (shape per stack, same obligations):

- build entry points: `services/reservations` (`go build ./...`),
  `services/stay|rooms|guests|admin` (`npm run build/test`),
  `services/billing` (`mvn package`), `services/reporting|rates`
  (`go build ./...`); each ships a `Dockerfile` and a README with
  build/test/run commands.
- `migrations/` per module holds that module's schema chain only
  (tools per stack: golang-migrate for Go, node-pg-migrate for
  Node.js, Flyway for Billing — see `docs/technical/schema.md`).
  Accepted exception: Billing's Flyway chain lives at the Spring
  Boot default `services/billing/src/main/resources/db/migration/`
  (`V<n>__` SQL), not `services/billing/migrations/`.
- `contract-tests/` per module holds its consumer/provider checks
  against `contracts/` (see `docs/technical/integration.md`).
- Shared code discipline: cross-cutting helpers (token validation,
  outbox writer, audit columns) are copied per stack, never a
  cross-stack runtime dependency; only `contracts/` is shared, as
  versioned schemas, never as executable business logic.

## 10. Deferred items (explicit, with reason)

- D1 — Conditional RES -> BIL operation for no-show charges (BA
  OQ-C6): no such operation exists in this LLD. Reason: the FRs do
  not decide whether a no-show keeps a charge (requirements OQ-1 /
  no-show rule, section 3.1), and one folio per stay is fixed with no stay
  for a no-show. Re-open when the product decision lands.
- D2 — Full OpenAPI (or equivalent) authorship per service
  (api-spec.md [section 3](../technical/api-spec.md)): still deferred to implementation slices; the
  operation/payload tables here plus `contracts/` schemas are the
  frozen input to it. Landed since: the curated desk-loop subset
  only (`contracts/openapi.yaml`, 14 ops, #240) — not full
  per-service authorship.
- D3 — gRPC adoption per pair: deferred optimisation; HTTP/JSON is
  the MVP transport and any move follows the versioning rules in
  `docs/technical/integration.md`.
- D4 — Billing `RequestCheckoutGate`: specified in section 6 above but
  never implemented (no code, no contract manifest as of master).
  Settlement is enforced stay-side instead: Stay `CheckOut` runs
  the folio gate against Billing `GetFolioBalance` plus the
  recorded `RecordOpenBalanceApproval` approval. Re-open only
  with a product decision that needs a provider-side gate op.
- D5 — `ReservationEvents.completed`: not emitted by the #646
  departure completion (section 22). Reason: no consumer needs the
  booking's completion today — availability is read synchronously from
  the reservations store, and Reporting's current projections take
  occupancy from `stay.*` events (`docs/architecture/event-flow.md`
  section 1) — so no outbox row and no event-schema change is added.
  Re-open with the reporting slice that projects completed bookings;
  it adds the event shape and its projection together.
- D6 — Reconciliation of bookings stranded before #646: the completion
  only runs on a close from this change onward, and no backfill is
  specified (requirements section 23.2). A tool that completes
  `checked-in` bookings whose stay is already `closed` is an operations
  follow-up owned by `release-manager` with the implementation team, not
  a silent data correction.

Coverage: 8/8 modules with responsibilities, signatures, data flow,
outbox events, and error mapping; every BA contract need (sections 1–7, section 9
error index) is encoded above or deferred here with reason.

## 11. Desk UI shell (`/app/`) — scaffold design (Refs #291)

Scaffold slice of ADR-0003 (accepted 2026-10-25): the placeholder
shell only. No app routes, no catalogue layer, no backend change.
Subsystem boundary is in `docs/architecture/hld.md` [section 11](hld.md); this
section is the build-ready decomposition the implementation PR
must follow, including the per-flow diagrams (happy path +
failure/rollback path) the T3 gate requires.

Intended tree (files the implementation PR must create; edge
traces below cite these intended paths):

```text
app/                     new Vite + Vue 3 + Router (history) + Pinia + TS shell
  package.json           deps: vue, vue-router, pinia; scripts: build, test
  vite.config.ts         `base: '/app/'` so all assets resolve under /app/
  src/main.ts            app bootstrap: pinia install, router mount
  src/router.ts          history router; exactly one placeholder route in this slice
  src/api/client.ts      shared Bearer fetch wrapper (connectivity state, single 401 path)
  src/stores/session.ts  Pinia session store (sessionStorage token, sign-in/out)
  src/views/Placeholder.vue  the one placeholder route view
```

Nginx contract (parallel run; legacy `/` pages untouched):

```text
location /app/ {
  try_files $uri $uri/ /app/index.html;
}
```

Fallback is `/app/index.html`, NOT `/index.html`
(owner-mandated correction). `/docs` Swagger mirror intact.

Shared-client contract (`src/api/client.ts` + `src/stores/session.ts`):

- Every API call carries `Authorization: Bearer <token>` from the
  session store; token persistence is `sessionStorage`
  (threat-model delta in
  `docs/technical/security-threat-model.md` [section 4](../technical/security-threat-model.md)).
- Any `401` / `UNAUTHENTICATED` response clears the store token
  and routes to sign-in — the single 401 path, replacing the
  former per-page copy-pasted blocks of the decommissioned
  static pages (#299).
- Connectivity state is owned by the client: `online`/`offline`
  events plus failed-fetch detection drive an offline banner with
  safe manual retry. Explicitly NO write queueing: desk actions
  are synchronous authoritative ops (charge, payment, check-in)
  and queueing risks double-charge; disconnect means clearly
  blocked, as with the former static pages.

CI contract: one new job (Node 22 + `npm ci` + build + test,
matching the existing Node matrix) builds `app/`; the
`openapi-route-check.sh` byte-identical mirror
(`contracts/openapi.yaml` vs `frontend/docs/openapi.yaml`) stays
green.

### 11.1 Placeholder-render flowchart

Staff browser loads any `/app/*` path (history-mode deep link or
reload included):

```mermaid
flowchart TD
    A[GET /app/* path] --> B[Nginx location /app/]
    B --> C{Static file matches $uri?}
    C -->|yes| D[Serve dist asset]
    C -->|no| E[try_files fallback /app/index.html]
    E --> F[Vite bundle boots: main.ts]
    F --> G[Router resolves placeholder route]
    G --> H[Placeholder view renders]
```

Edge trace (every edge cites the intended file the
implementation PR must create):

- A–B: `deploy/nginx/nginx.conf` gains the `location /app/`
  block; legacy `location /` is untouched.
- C–D: hashed Vite assets under `/app/assets/` served directly
  (`app/dist/` packaged into the Nginx image; `vite.config.ts`
  `base: '/app/'`).
- C–E: non-asset paths fall through to `/app/index.html`
  (`try_files $uri $uri/ /app/index.html;` — NOT `/index.html`).
- F–G: `src/main.ts` installs Pinia and mounts the router;
  `src/router.ts` holds exactly one route (placeholder only).
- G–H: `src/views/Placeholder.vue` renders using the session
  store (`src/stores/session.ts`).

Failure/rollback:

```mermaid
flowchart TD
    P[dist/ missing or stale in image] --> Q[Placeholder 404 or old bundle]
    Q --> R[Rollback: redeploy previous Nginx image]
    S[Bundle 404 on asset] --> T[Rebuild app/ and repack image]
    U[Router unknown path] --> V[Fallback serves index.html; router shows placeholder]
```

Edge trace:

- P–R: rollback is proxy-only (remove the redirect / redeploy
  the previous Nginx image); the static pages were already
  removed in #299, so no data migration either way.
- S–T: asset miss means the image packed a stale `dist/`;
  rebuild, never hand-edit.
- U–V: history-mode unknown paths still boot the placeholder in
  this slice (no app routes exist yet); real 404 semantics arrive
  with the first screen slice.

### 11.2 Shared-client 401-to-sign-out flowchart

Authenticated call from the placeholder through the shared client:

```mermaid
flowchart TD
    A[Placeholder calls api client] --> B[Attach Bearer token from session store]
    B --> C[Fetch /v1/* behind Nginx]
    C --> D{Response?}
    D -->|2xx| E[Return data to view]
    D -->|401 / UNAUTHENTICATED| F[Clear store token]
    F --> G[Route to sign-in]
    D -->|network failure| H[Raise offline banner; block action]
```

Edge trace:

- A–B: `src/api/client.ts` reads the token from
  `src/stores/session.ts` (never from page-local state).
- D–E: happy path returns parsed data; the placeholder needs no
  payload shape in this slice.
- D–F–G: single 401 path — clear + sign-in redirect, replacing
  the five per-page handlers of the decommissioned static pages
  (#299); a revoked or
  expired token takes the same path (revocation re-checked per
  LLD section 0).
- D–H: fetch rejection (LAN disconnect) is NOT treated as
  sign-out; it drives the section 11.3 banner and manual retry instead.

Failure/rollback: no compensation — clearing the store token is
a single local step; refusals precede any mutation, and the
server-side session rules (15-minute idle sign-out, 5-minute
revalidation bound, LLD section 0) are unchanged.

### 11.3 Offline banner / manual-retry flowchart

LAN disconnect during a desk session on `/app/`:

```mermaid
flowchart TD
    A[online/offline event or fetch rejects] --> B[Client sets connectivity down]
    B --> C[Offline banner shows; action blocked with reason]
    C --> D{Link back?}
    D -->|offline event| E[Banner clears; manual retry offered]
    D -->|still down| F[Banner stays; actions stay blocked]
    E --> G[Staff retries action manually]
    G --> H{Retry result?}
    H -->|2xx| I[Banner clears; data shown]
    H -->|fails| C
```

Edge trace:

- A–B: `src/api/client.ts` owns connectivity state
  (`online`/`offline` listeners + failed-fetch detection).
- B–C: banner + blocked action with reason; the desk never
  silently drops an op.
- E–G: retry is always staff-initiated (safe manual retry) —
  explicitly no automatic write queueing and no background
  replay, because desk writes are synchronous authoritative ops
  (ADR-0003 criterion 9: queueing risks double-charge).
- H–C: a retry that still fails returns to the blocked banner;
  reconnect alone clears nothing until the staff retries.

Failure/rollback: none compensating — blocked actions mutate
nothing, so there is nothing to roll back; the previous Nginx
image (without `/app/`) predates the desk UI entirely.

## 12. Desk UI styling design (Refs #338)

Presentation-only slice of the approved Phase 1 UI contract (the
`product-owner` contract comment on #338; proposed tier T2 —
reader-visible UI change, no behaviour change). Subsystem boundary
is in `docs/architecture/hld.md` [section 12](hld.md); requirements delta is in
`docs/requirements/mvp-requirements.md` [section 8](../requirements/mvp-requirements.md) (`FR-DSP-*`,
`NFR-DSP-*`, landed via #344). This section is the build-ready
decomposition the Phase 2 implementation PR must follow, including
the per-flow diagrams (happy path + failure/rollback path) the T2
gate requires. No backend, API, contract, schema, or error-code
change is specified anywhere in this section (see section 12.4).

Intended tree deltas (files the Phase 2 implementation PR must
touch or create; edge traces below cite the existing files):

```text
app/
  package.json           add PrimeVue (+ preset theme) as a dependency; no other new runtime dep
  src/main.ts            install PrimeVue + stock preset theme fed by the section 12.1 tokens (extends :10-20)
  src/App.vue            styled shell: top nav (six destinations + user + sign-out, active highlight),
                         centred content column, shell-owned sign-in gate; offline banner stays as-is (:1-28)
  src/router.ts          unchanged routes (the six paths + placeholder fallback stay exactly as at :24-60)
  src/theme/tokens.ts    NEW: contract section 1 tokens as preset-theme inputs (no custom design system)
  src/views/*.vue        per-screen restyle onto the section 12.2 component mapping; data-testid hooks kept;
                         per-screen sign-in copies removed (moved to the shell gate); print <style> blocks kept
```

### 12.1 Theme inputs (contract section 1 tokens, PrimeVue preset only)

The stock preset theme is fed exactly these values; nothing else
is a styling input. Money and dates render exactly as today
(hotel locale settings govern; presentation never changes values).

- Colours: surface `#FFFFFF`; page `#F4F2ED`; ink `#1F2933`;
  muted `#6B7280`; primary desk blue `#1D4ED8` (actions, active
  nav); success `#15803D`; warning `#B45309`; danger `#B91C1C`;
  borders `#E5E7EB`. One accent only (desk blue); state colours
  are used solely for status, never for branding.
- Type: system font stack; base 16px; headings 20/24/30px;
  tabular numerals for money and balances.
- Spacing/radius: 4px base unit (8/12/16/24px steps); card
  radius 8px; focus ring 2px desk blue on every interactive
  element (keyboard-visible, `NFR-DSP-2`).

### 12.2 PrimeVue component mapping (per pattern, no ad-hoc markup)

| Pattern (contract section 3) | PrimeVue component | Applied to (existing SFCs) |
|---|---|---|
| Forms (book, charge, pay, admin setup) | `InputText`, `Dropdown`/`Select`, `Calendar`/`DatePicker`, `Password` for secrets, `Button` for submits | Book form hooks `book-guest-name` (`BookView.vue:38-48`) through `book-confirm` (`:104-112`); guest lookup via `book-find-guest` / `book-register-guest` (`:49-64`); per-screen sign-in forms (removed to the shell gate, section 12.4) |
| Lists (reservations, stays, folios, rooms, guests) | `DataTable` with `Column`, paginator on long lists | Arrivals table `desk-arrivals-table` (`DeskView.vue:57-59` and siblings per screen) |
| Confirmations and destructive actions (cancel, check-out, day-close) | `Dialog` with explicit confirm/cancel buttons | Existing confirm buttons (e.g. `book-confirm` at `BookView.vue:104-112`) keep their hooks and call order |
| Feedback (success, validation, refusal, error) | `Message`/`Toast` for page-level notes, inline field errors under the field | Existing alert hooks (`book-quote-error`, `book-confirm-error`, `desk-dashboard-error`) keep their hooks; sign-in errors render only in the shell gate (`shell-signin-*` in `App.vue:67-109`); wording becomes plain sentences per `FR-DSP-3` |
| Print (receipt/invoice/confirmation) | existing print CSS preserved; screen shows a print preview card with one Print button | `.print-document` markup (`PrintView.vue:137,251,332`) under `@media print` (`PrintView.vue:1345` within the `:1334-1366` style block, `BookView.vue:1259` within `:1249-1270`) |

### 12.3 Shell navigation flowchart

Signed-in staff move between the six screens through the new top
nav (the nav itself is the only addition; routes are unchanged):

```mermaid
flowchart TD
    A[Staff loads any /app/* path] --> B[Shell boots: main.ts]
    B --> C[Router resolves existing route]
    C --> D[Top nav renders six destinations + locale pill + account trigger]
    D --> E[Active route highlighted: bold + desk-blue underline]
    E --> F[Content column renders the screen SFC]
    F --> G[Staff selects another destination]
    G --> C
    D --> H[Account disclosure opens: signed-in name + Sign out]
    H --> I[Escape, another route, or a locale change closes it]
    H --> J[Sign out clears the session, and the shell gate returns]
```

Edge trace (every edge cites code):

- A–B: Nginx `location /app/` fallback serves `/app/index.html`
  (LLD section 11 edge C–E); `src/main.ts:10-20` installs Pinia, the
  router, PrimeVue + preset theme (new), and the `$t` catalogue.
- B–C: `src/router.ts:24-60` — the six paths resolve to their
  existing SFCs; unknown paths fall through to the placeholder
  (`:56-58`); no route is added, removed, or renamed.
- C–D: `src/App.vue` gains the nav (extends the `:1-28` shell
  that today holds the offline banner, the shell gate, and
  `RouterView` at `:189`); each item links its existing path in
  contract section 2 order (Desk · Book · Stay · Folio · Print · Admin).
- D–E: active highlight is bold label + desk-blue underline
  (`#1D4ED8`, section 12.1) driven by the router's current route —
  the stand-in always knows the current screen (`FR-DSP-1`).
- D–H: the account trigger (`data-testid="shell-session-trigger"`,
  `src/App.vue:191-202`) reveals the disclosure
  (`shell-session-menu`, `:203-221`) carrying the signed-in name
  and Sign out. Since #564 the session controls sit behind this
  disclosure instead of inline, which is what lets brand, the seven
  tabs, and the locale pill hold the design's single 60px row.
- H–I: Escape (`src/App.vue:189` `@keydown.escape` →
  `closeSessionMenu`, `:420-430`, which also returns focus to the
  trigger) and a screen or locale change (`:457-461` watcher) close
  the disclosure.
- H–J: Sign out (`src/App.vue:214-220`) clears the session store and
  the shell gate renders again (`FR-DSP-2`).
- F–G: screen SFCs render inside the centred column (max
  1100px, one plain-words page heading each); existing
  `data-testid` hooks (`*-view`, `offline-banner`) are kept so
  characterization tests survive.

  Pointer: desk shell/nav chrome was later restyled pixel-faithful
  to the owner design tokens (1200px column; active-tab inversion
  instead of the desk-blue underline; PrimeVue fills abandoned on
  desk surfaces where they diverge) — the rollout record above is
  history, and the restyle spec
  `docs/product/desk-ui-pixel-faithful-restyle.md` is authoritative
  (Refs #518).

Failure/rollback:

```mermaid
flowchart TD
    P[Unknown path] --> Q[Placeholder renders; nav still shows]
    R[Theme fails to load] --> S[Unstyled but navigable shell; rebuild, never hand-edit]
    T[Markup changed] --> U[Characterization tests updated where markup changed; none deleted without replacement]
```

Edge trace:

- P–Q: router fallback (`src/router.ts:56-58`, LLD section 11.1 edge
  U–V); real 404 semantics stay a later screen concern.
- R–S: preset-theme failure is a build/packaging defect —
  rebuild `app/` and repack the image, same as LLD section 11.1 S–T.
- T–U: `FR-DSP-1` handoff (`router.test.ts:16`, per-view render
  suites) extended with nav + active-highlight assertions.

### 12.4 Sign-in gate flowchart

The shell owns the one sign-in form; per-screen sign-in copies
are removed (behaviour — token mechanics, lockout, idle
sign-out — is unchanged, LLD section 0):

```mermaid
flowchart TD
    A[Signed-out visitor on any /app/* path] --> B[Shell renders sign-in form only]
    B --> C[Visitor submits identity + secret]
    C --> D{SignIn result?}
    D -->|ok| E[Token to sessionStorage; route to requested screen]
    D -->|wrong secret| F[Plain sentence: sign-in did not work, try again]
    D -->|locked| G[Plain locked sentence naming unlock by owner/manager]
    F --> B
    G --> B
    H[Signed-in staff selects Sign out] --> I[Token cleared; shell back to sign-in form]
    J[Any API call answers 401 / UNAUTHENTICATED] --> I
```

Edge trace:

- A–B: the gate (`App.vue:32` shell-gate, sign-in form at
  `:67-109`) replaces the six per-screen copies, which were
  deleted with the legacy pages in #299 — no per-screen sign-in
  form remains in any view; the per-view sign-in tests moved to
  the gate without deleting coverage (`DeskView.test.ts:143-164`
  dashboard frame with no per-screen sign-in copy).
- C–E: `AdminService.SignIn` contract unchanged
  (`docs/technical/integration.md` [section 6](../technical/integration.md) C10); token persists in
  `sessionStorage` (`src/stores/session.ts:20-60`, key at
  `:20`, survives reload, dies with the tab).
- D–F–G: wrong-secret and locked-identity refusals keep their
  codes (`UNAUTHENTICATED`, `IDENTITY_LOCKED` per LLD section 0);
  only the wording becomes one plain sentence (`FR-DSP-3`).
- H–I: sign-out clears the store token as today
  (`session.test.ts:43` handoff; `NFR-SEC-2` holds).
- J–I: the single 401 path (`src/api/client.ts:89-110` handler
  plus the `:168-183` 401 branch, LLD section 11.2) is untouched —
  clear + route to sign-in; fetch rejection still drives the
  offline banner (section 11.3), never sign-out.

Failure/rollback: no compensation — clearing the store token is
a single local step; refusals precede any mutation; the
server-side session rules (15-minute idle sign-out, 5-minute
revalidation bound, LLD section 0) are unchanged. Rollback is reverting
the Phase 2 PR (per-screen copies return with it).

### 12.5 Representative form flow (book quote-then-confirm)

The book screen is the representative form pattern; charge, pay,
and admin-setup forms follow the same state machine with their
own hooks. Behaviour and call order are unchanged — only
presentation (PrimeVue inputs, plain-words states) changes: the
#421 restyle groups the same hooks into the two-column design
cards (guest card above quote card on the left,
dates/room/discount card on the right) with no hook, field, or
call-order change. The #423 restyle groups the charge/pay hooks
into the folio two-card layout (charges card with the lines
table plus the post-charge form on the left, payments card with
the balance due plus the post-payment form on the right), again
with no hook, field, or call-order change.

```mermaid
flowchart TD
    A[Staff fills guest + dates + type + plan] --> B[QuotePrice: nightly breakdown + total shown]
    B --> C[Staff confirms]
    C --> D{CreateReservation result?}
    D -->|ok| E[Reference + readback + confirmation record shown]
    D -->|CONFLICT / STATE_ILLEGAL / VALIDATION_FAILED| F[One plain sentence naming the cause]
    F --> A
    G[Loading] --> H[Affected region shows Loading; repeat-write buttons disabled]
    H --> D
```

Edge trace:

- A: form hooks `book-guest-name` (`BookView.vue:38-48`)
  through `book-discount-name` (`:214-224`); guest lookup via
  `book-find-guest` / `book-register-guest` (`:49-64`); the
  arrival/departure fields are PrimeVue DatePickers localized from
  the app locale — VI `dd/mm/yyyy`, EN `mm/dd/yyyy`, never the
  browser UI language — and keep the canonical ISO value in the
  form state (Refs #581; `BookView.vue:157-196`, picker locale
  bridge at `app/src/i18n/primevueLocale.ts`, ISO-to-`Date` bridge
  at `app/src/i18n/index.ts:261` / `:265`);
  mandatory-field refusals name the field (`FR-CUS-1`,
  wording only per `FR-DSP-3`).
- B: quote hooks `book-quote` (`:240-249`), breakdown
  `book-quote-nights` (`:94`), total `book-quote-total`
  (`:102`); `PricingService.QuotePrice` contract unchanged
  (integration [section 1](../technical/integration.md) C1); later rate changes still never alter the
  quoted basis (BR-13).
- C–D: confirm `book-confirm` (`:104-112`); `ReservationService.
  CreateReservation` contract unchanged (integration section 1);
  last-unit race still refuses the loser with `CONFLICT`
  (`NFR-CON-1` — condition unchanged, sentence plain).
- D–E: result hooks `book-result` (`:262-265`),
  `book-booking-reference` (`:267`), `book-booking-readback`
  (`:268`); confirmation record `book-confirmation` (`:289-307`)
  per `FR-GST-4`.
- D–F: every refusal keeps its code (`CONFLICT`,
  `STATE_ILLEGAL`, `VALIDATION_FAILED`,
  `SETTLEMENT_REQUIRED` on check-out) per
  `docs/technical/error-handling.md` [sections 1–2](../technical/error-handling.md); only the
  on-screen wording becomes one plain sentence naming the
  cause and the next step (`FR-DSP-3`).
- G–H: loading names the affected region while the rest stays
  visible; write buttons disable until the call returns
  (no double-charge from repeat taps).

Failure/rollback: refusals precede mutation (nothing to
compensate); a LAN disconnect mid-form drives the section 11.3 banner
+ manual retry (no queued writes). Rollback is reverting the
Phase 2 PR; characterization tests are updated where markup
changed, none deleted without replacement.

### 12.6 Technical no-change note (behaviour, APIs, contracts)

Nothing in section 12 changes behaviour, and the Phase 2
implementation PR must not change any of the following; each
item names its guard so drift is reviewable:

- Routes: the six `/app/` paths and the `/app/print/...`
  namespace stay exactly as routed (`src/router.ts:24-60`,
  placeholder catch-all at :56-58);
  Nginx `location /app/` fallback stays `/app/index.html`
  (LLD section 11); legacy redirects and `/docs` Swagger mirror stay
  intact (`FR-SHL-4`, `script/openapi-route-check.sh` green).
- APIs and contracts: every desk call keeps its operation,
  payload, and envelope (`docs/technical/api-spec.md` [sections 1–2](../technical/api-spec.md),
  `docs/technical/integration.md` [sections 1–6](../technical/integration.md) C1–C11,
  `contracts/openapi.yaml` + `frontend/docs/openapi.yaml`
  byte-identical mirror — 14 ops, unchanged).
- Error semantics: all codes and refusal conditions stand
  (`docs/technical/error-handling.md` [sections 1–2](../technical/error-handling.md), LLD sections 1–8 error
  mappings); only on-screen wording becomes plain sentences.
  Session rules (LLD section 0: HMAC token, 5-minute revalidation,
  15-minute idle sign-out, 5-strike lockout) are untouched.
- Catalogue: every new plain-words sentence ships in
  `messages/en.json` (beside the Vietnamese `messages/vi.json`
  for the pilot desk, Refs #356, resolved with English fallback
  through `app/src/i18n/`) and stays covered by
  `script/catalogue-coverage-check.sh` (`NFR-I18N-1` holds).
- Admin gating: the admin console hides every management section
  from front-desk callers (`canManage` in `AdminView.vue:482`,
  restricted notice at :12-18) as a cosmetic layer over the
  unchanged server-side `FORBIDDEN` refusals (Refs #355).
- Print: receipt, invoice, and confirmation output match folio
  lines and balance exactly (`FR-BIL-4` holds); print
  isolation CSS preserved (`PrintView.vue:1334-1366`,
  `BookView.vue:1249-1270` source-pinned by
  `PrintView.test.ts:724-751` and `BookView.test.ts:1452-1471`);
  screen styling must not leak into print.
- Tests: `data-testid` hooks kept; characterization suites
  extended where markup changed; no test deleted without
  replacement (`FR-DSP-1..4` handoffs in
  `mvp-requirements.md` [section 8.4](../requirements/mvp-requirements.md) cite the on-disk guards).

Out of scope (contract section 6, restated as build constraints): no
new screens or flows; no Figma mockups; no marketing-grade
visuals — the bar is MVP-usable, not pixel-perfect.

## 13. Desk UI design-rollout flows (Refs #419)

Build-ready decomposition for the owner-supplied six-screen
Claude desk UI rollout (tier T2; subsystem-boundary position in
`docs/architecture/hld.md` [section 13](hld.md)). The T2 UI
contract lives with `product-owner` (PR #426), the
`FR-DSK-*`/`NFR-DSK-*` delta with `business-analyst`
(`docs/requirements/mvp-requirements.md` [section 10](../requirements/mvp-requirements.md),
PR #427), and guard mapping with `qa-lead` (D1–D9, PR #428).
This section supplies SPEC-GATE FAIL finding 3 on PR #426: one
per-flow diagram (happy path + failure/rollback path) for each
touched flow, with edge traces citing code. All four flows keep
existing operations, payloads, envelopes, and refusal
conditions; only presentation and the narrowly-scoped
screen behaviours in `FR-DSK-2`, `FR-DSK-4`, `FR-DSK-6`, and
`FR-DSK-7` change (see section 13.5).

Intended tree deltas (files the screen implementation PRs must
create or extend; edge traces below cite them as `NEW` where
they do not exist yet on master):

```text
app/
  src/router.ts            extend: add /rooms (Rooms map, #424) and /onboarding (wizard, #425);
                           the 8-route set pinned at router.test.ts:17 grows by exactly one
                           more for the wizard, no rename/removal
  src/App.vue              extend: NAV_ITEMS to canvas-manifest-relative order
                           (Desk, Stay, Rooms, Book, Folio; #425 inserts Onboarding
                           ahead of Rooms to complete the tab order); brand span shows the
                           configured hotel name; locale switcher unchanged
  src/views/DeskView.vue   extend: two housekeeping action buttons on the need-cleaning card (#420)
  src/views/RoomsView.vue   NEW: read-only floor-grouped map with summary chips (#424)
  src/views/OnboardingView.vue NEW: wizard shell with progress + back/continue, step 1 hotel-name form (#425)
  messages/en.json + messages/vi.json  extend: desk.rooms.*, desk.onboarding.*,
                           stay.checkin.* hint, desk.empty.* keys in both locales, placeholders intact
```

### 13.1 Stay explicit empty placeholder blocking check-in (#422)

The shipped Stay check-in flow has three steps. The arrival
pick preloads the booking and its ready-room candidates
(#586, `AC-DSK-17`), so the room select is populated before
any Check in click. The select opens on an explicit empty
option with the pick-a-ready-room hint, and check-in stays
blocked until a ready room of the booked type is chosen: this
resolves the StayView check-in room preselection mismatch
(#411) by making unselected explicit instead of preselecting a
possibly wrong room. One Check in click then commits, reusing
the preloaded candidates (#594); on success the panel reset
invalidates any preload a pick started inside the commit
window (#596, PR #613), and the commit keeps its own in-flight
state when such a preload settles first (#614, fixed by
PR #616). Behaviour and call order are otherwise unchanged
(`StayService.CheckIn` provider-side guards stand). The #422
restyle hooks these steps into the design cards; the later
#541 v2 board renders the same hooks as two panels, check-in
and check-out, with the lists read still running underneath to
feed both selects.

```mermaid
flowchart TD
    A[Staff picks an arrival in the Stay check-in select] --> B[Preload the booking, then list the ready rooms and keep the booked type]
    B --> C{Ready rooms of the booked type?}
    C -->|zero| D[Plain no-ready-rooms line names the booked type; nothing bound]
    D --> R[Staff picks an arrival again or clicks Check in to retry the load]
    R --> B
    C -->|exactly one| E[Bind it directly; hint cleared, placeholder not shown]
    C -->|many| F[Select opens on the explicit empty option with the pick-a-ready-room hint and the need_room guard]
    F --> G{Staff picks a ready room?}
    G -->|no| F
    G -->|yes| H[Guard clears on the pick, no second click]
    E --> I[Staff clicks Check in once]
    H --> I
    I --> J{Preload still current for this pick?}
    J -->|no| B
    J -->|yes| K[AssignRoom, then CheckIn, then CheckInReservation]
    K --> L{Result?}
    L -->|ok| M[Commit success reset clears the pick and candidates, invalidating any preload started inside the commit window]
    L -->|CONFLICT room taken| N[One plain sentence; the bound booking ref is cleared so the next click reloads]
    L -->|CONFLICT already checked in / STATE_ILLEGAL| N2[One plain sentence for the refusal; the pick stays bound so a further click retries the commit]
    N --> R
    N2 --> I
    M --> O[Commit settles; a preload that settled first never releases the commit's busy state]
```

Edge trace (every edge cites code; `StayView` paths are
relative to `app/src/views/`):

- A–B: the arrival pick (`@change="onArrivalChange"`,
  `StayView.vue:30`) starts the preload itself
  (`onArrivalChange`, `StayView.vue:965-990`) — `GetReservation`
  for the picked booking (`:1037-1040`), then `ListRoomsByState`
  for `vacant-inspected` (`:1063-1066`) filtered to the booked
  type (`:1070-1072`). Booked-type status comes from
  `bookedTypeStatus` (`:688-701`), and each pick owns a load
  sequence so an earlier read paints nothing (`:966`, `:1042`,
  `:1060`, `:1067`, `:1104`). The preload is one click-free read
  pair, and the late-read case is pinned by
  `StayView.test.ts:332` and `StayView.test.ts:723`.
- B–C–D: zero candidates of the booked type sets the booked-type
  status and the plain no-ready-rooms line
  (`StayView.vue:1073-1081`) and leaves the explicit empty option
  bound (`StayView.test.ts:538`).
- B–C–E: exactly one candidate binds directly and clears the
  hint (`StayView.vue:1090-1096`); `StayView.test.ts:493`.
- B–C–F: many candidates open on the empty option
  (`StayView.vue:51-53` `<option value="">` with the
  `desk.stay.choose_room` key) with the amber hint (`:66-72`,
  `desk.stay.room_hint`) and `need_room` set (`:1097-1099`);
  `StayView.test.ts:332`.
- F–G–H: the room-pick watch clears the guard as soon as a valid
  candidate id is bound (`StayView.vue:992-1002`), so no second
  click is needed (`StayView.test.ts:402`).
- G–F (no pick): the commit-time guard rejects an empty or
  unknown id with `need_room` and calls no operation
  (`StayView.vue:1148-1152`); a click with no arrival pick keeps
  the `need_arrival` guard (`:1140-1143`). Guards pinned by
  `StayView.test.ts:453` and `StayView.test.ts:435`.
- D–R–B: a retry click reloads the booking and candidates
  instead of committing (`onCheckIn` retries when `checkinRef` no
  longer matches the pick, `StayView.vue:1144-1147`);
  `StayView.test.ts:538` and `StayView.test.ts:607`.
- I–J: the click re-tests that the preload is current for the
  picked arrival (`StayView.vue:1144-1147`) and is a no-op while
  a read or commit is in flight (`:1135-1137`).
- J–K: `AssignRoom` (`StayView.vue:1159-1171`,
  `RoomInventoryService.AssignRoom`, LLD section 3 atomic guard,
  `NFR-CON-2`) with `roomNumber`, the `stayLink` key, and one
  idempotency key, then `CheckIn` with the room id from the
  AssignRoom echo (`:1214-1217`), then `CheckInReservation` in
  legacy op order (`:1235-1238`), one idempotency key per
  contract op (`:1156`, `:1168`); one click commits once
  (`StayView.test.ts:332`, double-click guard `:1772`).
- K–L–M: happy path writes the status line and the stay-id
  reference (`StayView.vue:1247-1252`), then the commit success
  reset bumps the load sequence, drops the pending load, clears
  arrival, room, candidates, and booking ref (`:1260-1266`) and
  reloads the panel (`:1267`); `StayEvents.checked-in` (LLD
  section 2); the folio opens stay-side per BR-21.
- M–O: a pick taken inside the commit window starts a preload
  the reset invalidates, so its late read paints no candidate,
  status, or error and never re-locks the panel
  (`StayView.vue:1253-1266`). `commitInFlight` keeps the commit's
  busy state when that preload settles first
  (`StayView.vue:1154`, `StayView.vue:1116-1123`,
  `StayView.vue:1274-1283`). Both cases are pinned by
  `StayView.test.ts:1909` and `StayView.test.ts:2057`; this is
  the commit-window mirror race as fixed (#614, PR #616), with no
  part left open.
- K–L–N–R: room just taken -> `CONFLICT` naming the room and
  clearing the bound booking ref, so the next click finds the ref
  stale and reloads the booking and candidates instead of
  committing (`StayView.vue:1177-1185`, retry at `:1144-1147`);
  `StayView.test.ts:967`.
- K–L–N2–I: booking already checked in -> `CONFLICT` with its
  own line, and room not ready/blocked -> `STATE_ILLEGAL` naming
  room+state (LLD section 2 error mapping); neither clears the
  bound ref, so the pick stays and a further click retries the
  commit (`StayView.vue:1223-1230`); `StayView.test.ts:997`;
  only wording is new (`FR-DSP-3`).
- A pick cleared mid-load releases only the preload's half and
  never a commit the button owns (`StayView.vue:975-987`;
  `StayView.test.ts:665`).
- Checkout gating (Refs #588, re-pinned for #600; shown for
  completeness): `canCheckOut` gates the button and the dialog
  confirm together (`StayView.vue:668-673`, `:260`, `:282`);
  `GetFolioBalance` on review (`:1382-1387`) with
  `RecordOpenBalanceApproval` (`:1500-1513`); the confirm route
  re-reads the folio (`:1556-1563`) and refuses an unpaid or
  unprovenanced balance before `CheckOut` (`:1575-1590`,
  `:1602-1606`); a server `SETTLEMENT_REQUIRED` still refuses
  (`:1676-1684`) and the landed close releases the departed room
  once (`ReleaseRoom`, `:1622-1634`). `FR-BIL-7` holds; the gate
  pair and the server refusal are pinned by `StayView.test.ts:2213`
  and `StayView.test.ts:1532`. Amendment (Refs #600): the review now
  posts the stay's room charge before that gate reads the balance
  (section 20), so the gate governs a folio that carries the room
  it paid for; the gate conditions themselves are unchanged.

Failure/rollback:

```mermaid
flowchart TD
    P[AssignRoom loses the race] --> Q[CONFLICT names the room; no stay row written]
    Q --> R[Staff reloads candidates and picks again]
    S[LAN disconnect mid-check-in] --> T[Offline banner + manual retry; no queued writes]
    U[401 / UNAUTHENTICATED] --> V[Single 401 path: clear token, route to sign-in]
```

Edge trace:

- P–R: refusals precede mutation — nothing to compensate;
  the provider-side atomic guard (LLD section 3) means the
  loser never holds the room, and the `CONFLICT` branch clears
  the bound booking ref so the next click reloads the
  candidates (`StayView.vue:1177-1185`).
- S–T: a fetch rejection in either half surfaces as the plain
  panel error (`StayView.vue:1103-1112`, `:1268-1273`) and drives
  the section 11.3 banner and safe manual retry, never sign-out.
- U–V: shared-client 401 path (LLD section 11.2) unchanged; every
  catch in this flow routes `isSignedOut` to the one `expireToGate`
  call (`StayView.vue:951-954`, `:1045-1048`, `:1107-1110`,
  `:1173-1176`, `:1199-1202`, `:1219-1222`, `:1240-1243`,
  `:1269-1272`).
- Rollback: revert the #422 placeholder/hint/guard change, or
  the later #586 preload, #594 one-click commit, and
  #596/#614 reset-invalidation changes; each reverts on its own
  with no contract or schema change anywhere in this flow.

### 13.2 Main board housekeeping buttons with count refresh (#420)

Two action buttons on the need-cleaning card drive the
existing dirty-to-clean-to-inspected transitions; the board
counts refresh to match. No transition logic changes — the
buttons are callers of the existing state machine only
(`FR-RMS-2`, `NFR-AUD-1` hold).

```mermaid
flowchart TD
    A[Staff opens the Main board] --> B[Load arrivals + in-house + departures + room states + DailySheet]
    B --> C[Five cards render: arrivals, in-house, departures-or-empty, need-cleaning, out-of-service]
    C --> D[Staff presses clean on a dirty room, or inspect on a clean room]
    D --> E[UpdateRoomState with room, target state, actor]
    E --> F{Transition legal?}
    F -->|yes| G[State advances with history row + actor + timestamp; outbox RoomStateEvents]
    G --> H[Board reloads; counts match the rendered lanes]
    F -->|STATE_ILLEGAL| I[One plain sentence naming room and state; board unchanged]
    I --> C
```

Edge trace (every edge cites code):

- A–B: arrivals/in-house/departures via
  `ListArrivalsDepartures` (`DeskView.vue:744-747`), room
  lanes via `ListRoomsByState` (`DeskView.vue:758-759`),
  checkout dates via `QueryCalendar` (`:660-669`), block notes
  via `CheckRoomTypeSellability` (`:688-713`), cross-check via
  `DailySheet` (`:800-812`).
- B–C: the five design cards render at `DeskView.vue:51`
  (arrivals with room-type labels), `:76` (in-house with
  checkout dates), `:101` (departures), `:126`
  (need-cleaning), `:184` (out-of-service); departures renders
  its explicit empty state when there are no checkouts today;
  out-of-service shows reason plus date (`:184-203`); the
  five-lane board stays below at `:208`.
- D–E: the two buttons on the need-cleaning card call the LLD
  section 3 `UpdateRoomState` operation (`DeskView.vue:149`
  clean, `:170` inspect; call at `:588` with roomNumber,
  newState, actor) — clean maps dirty-to-clean, inspect maps
  clean-to-inspected; one idempotency key per contract op.
- E–G: provider-side transition check (BR-28) plus history
  row and outbox event in one transaction (LLD section 3).
- G–H: `refreshDashboard` (`DeskView.vue:734`,
  manual trigger `desk-refresh` at :24-28 via `onRefresh` at
  :874-877) reloads the same queries, so summary counts
  match the rendered lanes by construction.
- F–I: illegal transition (e.g. dirty straight to
  inspected) refuses `STATE_ILLEGAL` naming room+state;
  wording only is new.

Failure/rollback:

```mermaid
flowchart TD
    P[Second staffer advances the same room first] --> Q[STATE_ILLEGAL or CONFLICT names current state; board unchanged]
    Q --> R[Staff refreshes; board shows the current state]
    S[LAN disconnect during the transition] --> T[Offline banner + manual retry; staff re-presses after reconnect]
    U[401 / UNAUTHENTICATED] --> V[Single 401 path: clear token, route to sign-in]
```

Edge trace:

- P–R: the provider-side guard is the arbiter; the loser
  reloads — no client-side lock is invented.
- S–T: blocked action mutates nothing; retry is
  staff-initiated (no write queueing, LLD section 11.3).
- Rollback: revert the #420 screen PR; the buttons revert
  with it (no contract, transition, or schema change
  anywhere in this flow).

### 13.3 Rooms map counts-match-cards invariant (#424) with per-card housekeeping actions (#435)

Floor-grouped visual map whose summary chips always equal
the rendered room cards. The #424 screen shipped read-only
over existing room state; #435 adds per-card housekeeping
actions on top: dirty cards carry Mark cleaned (vacant-dirty
to vacant-clean) and clean cards carry Mark inspected
(vacant-clean to vacant-inspected) through the existing
`UpdateRoomState` transitions only — no transition logic
changes (`FR-RMS-2`, `NFR-AUD-1` hold). Success re-reads the
map so the chips match the cards again.

```mermaid
flowchart TD
    A[Staff opens the Rooms map] --> B[Fetch room state via ListRoomsByState]
    B --> C[Group the same payload by floor]
    C --> D[Render summary chips: ready, occupied, needs-cleaning, awaiting-inspection, out-of-service]
    D --> E[Render per-room cards: status chip, room type, live note, clean/inspect button where applicable]
    E --> F{Invariant check}
    F -->|counts equal cards| G[Map shown; refresh offered]
    F -->|mismatch| H[Plain-words error; staff retries manually]
    G --> J[Staff presses clean on a dirty card, or inspect on a clean card]
    J --> K[UpdateRoomState with room, target state, actor]
    K --> L{Transition legal?}
    L -->|yes| M[State advances; map reloads; chips match cards]
    L -->|STATE_ILLEGAL| N[One plain sentence naming the room; map unchanged]
    N --> G
    M --> G
    G --> I[Staff refreshes after housekeeping work]
    I --> B
```

Edge trace (every edge cites code):

- A–B: NEW `RoomsView.vue` reads the existing
  `RoomInventoryService.ListRoomsByState` operation (LLD
  section 3; same read the Main board uses at
  `DeskView.vue:758-759`); no new endpoint, no new store.
- B–D: chips derive from the one fetched payload — the
  invariant holds by construction, never by reconciling two
  sources. New catalogue keys `desk.rooms.*` (chips, card
  notes) land in both locales via the normal catalogue
  process (`NFR-DSK-1`).
- E: each card shows the one chip vocabulary shared with
  the Main board, the room type, and the live note
  (occupant + checkout date, out-of-service reason + date,
  or upcoming arrival) — `FR-DSK-6`. Dirty cards add a Mark
  cleaned button (`RoomsView.vue:96-105`) and clean cards a
  Mark inspected button (`:106-115`); other states carry no
  button (#435).
- A: NEW `/rooms` route in `src/router.ts` (the 8-route set
  pinned at `router.test.ts:17`, plus one more for the wizard in
  section 13.4); unknown
  paths still fall through to the placeholder (LLD
  section 11.1 edge U–V).
- F–H: a fetch failure renders one plain sentence
  (`FR-DSP-3`) with manual retry; the only writes are the
  two card buttons below (J–N), so every other refusal
  condition is untouched.
- J–K: the two card buttons call the LLD section 3
  `UpdateRoomState` operation via `markRoom`
  (`RoomsView.vue:615-656`; call at `:626` with roomNumber,
  newState, actor) — clean maps dirty-to-clean
  (`onMarkCleaned` at `:650-652`), inspect maps
  clean-to-inspected (`onMarkInspected` at `:654-656`); the
  per-room busy guard (`isBusy` at `:605-607`, set at
  `:620-623`) disables the button until the call returns.
- K–M: provider-side transition check (BR-28) plus history
  row and outbox event in one transaction (LLD section 3);
  success re-reads via `refreshMap` (`:634`, manual trigger
  `onRefresh` at `:601-603`), so summary chips match the
  rendered cards by construction.
- L–N: illegal transition (e.g. a room already advanced by
  another staffer) refuses `STATE_ILLEGAL`; one plain
  sentence names the room (`:640-644`) and the map is left
  untouched; a manual refresh clears a resolved banner.

Failure/rollback:

```mermaid
flowchart TD
    P[Room state changes mid-render] --> Q[Next refresh shows current state; chips recomputed from the new payload]
    S[LAN disconnect on the map] --> T[Offline banner; map keeps last good render marked stale until retry]
    U[401 / UNAUTHENTICATED] --> V[Single 401 path: clear token, route to sign-in]
```

Edge trace:

- P–Q: staleness resolves by re-fetch, never by client
  patching; the Reporting read-model lag bound (LLD
  section 0, 60 s) does not apply here — the map reads the
  owning store directly.
- Rollback: revert the #424 screen PR for the route, view,
  and keys, plus the #435 buttons PR for the card actions
  (additive only — existing screens are untouched).

### 13.4 Onboarding wizard gating with hotel-name persistence (#425) plus steps 2–4 (Refs #438)

New first-run surface: the wizard launches on an empty
database only, walks staff through setup with progress and
back/continue navigation, and persists step 1 (hotel name)
through the existing Admin config surface so the name
appears in the shell header and on printed documents. Steps
2–4 (Refs #438) extend the shipped #425/#437 shell with one
idea per step — step 2 remaining hotel profile
(`FR-DSK-8`), step 3 rooms/room-types seed (`FR-DSK-9`),
step 4 first owner account (`FR-DSK-10`) — each persisted
through its existing operation with no new endpoint, no new
entity, and no new error code. Scope and done-conditions live
with `product-owner`
(`docs/product/desk-ui-design-rollout.md` [section 10](../product/desk-ui-design-rollout.md),
`AC-DSK-9` through `AC-DSK-11`, PR #441); exact fields and
validation live with `business-analyst`
(`docs/requirements/mvp-requirements.md` [section 11](../requirements/mvp-requirements.md),
`FR-DSK-8` through `FR-DSK-10`, PR #442); guard mapping lives
with `qa-lead`. This section supplies the T2 per-flow
implementation diagram (happy path + failure/rollback path)
with edge traces citing code.

```mermaid
flowchart TD
    A[App boots on any /app/* path] --> B[Read hotel config: GetHotelConfig]
    B --> C{Configured hotel identity present?}
    C -->|yes| D[Normal shell; wizard never launches]
    C -->|no| E[Wizard launches at step 1 with 25 percent progress]
    E --> F[Staff enters the hotel name + example placeholder + invoice helper]
    F --> G[Staff continues]
    G --> H[Persist via UpdateHotelConfig; FR-ADM-1]
    H --> I[Header brand + printed documents show the configured name]
    I --> J[Steps 2 to 4 per the agreed product-owner spec, with back/continue]
    J --> K[Setup completes; wizard never shows again on a seeded database]
```

Edge trace (every edge cites code):

- A–B: boot check reuses the existing `GetHotelConfig`
  read (`AdminView.vue:586` call site; `AdminService.
  GetHotelConfig` contract unchanged, LLD section 8). No
  new endpoint decides emptiness; the exact
  empty-predicate (unconfigured hotel identity) is set by
  the #425 screen PR per the `product-owner` spec.
- B–D: seeded databases take the existing shell path
  unchanged (router `src/router.ts:24-60`, shell gate LLD
  section 12.4).
- E–H: NEW `OnboardingView.vue` wizard shell (progress
  indicator, back/continue navigation); step 1 matches the
  design (hotel-name input, example placeholder, helper
  noting the name appears on invoices and receipts, 25
  percent progress, continue action). Persistence goes
  through `UpdateHotelConfig` with actor + timestamp
  (`NFR-AUD-1`); new catalogue keys `desk.onboarding.*` in
  both locales (`NFR-DSK-1`).
- H–I: the shell brand span (`App.vue` `shell-brand`)
  reads the configured name; print output carries it via
  the preserved print isolation (section 13.5). The design
  example content is never hardcoded.
- E: NEW `/onboarding` route in `src/router.ts`
  (section 13.3 router note applies); deep-linking the
  wizard on a seeded database redirects to the shell.
- J: steps 2–4 flow (Refs #438) — the happy path below;
  per-step validation, back edges, and failure/rollback
  edges follow. Client state keeps already-entered values
  across back/continue; a failing step persists nothing.

Steps 2–4 happy path (extends the gate + step 1 diagram
above; node J expanded):

```mermaid
flowchart TD
    J1[Step 2 at 50 percent: remaining hotel profile per FR-DSK-8] --> J2[Staff enters contact + timezone + retention floor]
    J2 --> J3[Continue validates step 2]
    J3 -->|valid| J4[Persist via UpdateHotelConfig with actor + timestamp]
    J4 --> J5[Step 3 at 75 percent: rooms + room types per FR-DSK-9]
    J5 --> J6[Staff enters room types + rooms with numbers, floors, capacity]
    J6 --> J7[Continue validates step 3]
    J7 -->|valid| J8[Persist via UpsertRoomType then UpsertRoom with actor + timestamp]
    J8 --> J9[Step 4 at 100 percent: first owner account per FR-DSK-10]
    J9 --> J10[Staff enters display name + sign-in identity + secret, role fixed to owner]
    J10 --> J11[Finish validates step 4]
    J11 -->|valid| J12[Persist via CreateUser with creator recorded]
    J12 --> K[Setup completes to the desk; wizard never shows again on the seeded database]
    J3 -->|back| E[Step 1 with entered values kept]
    J7 -->|back| J1[Step 2 with entered values kept]
    J11 -->|back| J5[Step 3 with entered values kept]
```

Edge trace (every edge cites code):

- J1–J4: step 2 reuses the existing `UpdateHotelConfig`
  operation (LLD section 8 ops table; same
  `'/v1/admin/UpdateHotelConfig'` call shape the wizard
  already uses at `OnboardingView.vue:203` for step 1,
  mirroring the Admin read at `AdminView.vue:586`). The
  implementation PR extends `OnboardingView.vue` with the
  step-2 fields from `FR-DSK-8` (contact details optional
  verbatim, timezone required, retention floor blank-keeps-
  365 else integer >= 0); no new operation, no schema
  change (`docs/technical/schema.md` unchanged). Saved
  values surface through the existing reads (shell brand
  span at `App.vue:132-134`, fed by the `GetHotelConfig`
  read in `loadHotelName` at `App.vue:256-264`; print
  payloads per section 13.5).
- J5–J8: step 3 introduces the first desk-client calls to
  the existing `UpsertRoomType` / `UpsertRoom` operations
  (LLD section 3 ops table; contracts unchanged,
  `VALIDATION_FAILED` only). Order is types first, then
  rooms linked to the saved types; each room number unique
  within this step's batch — a repeated number is refused
  client-side before anything persists (wizard client-side
  validation: `UpsertRoom` updates on duplicate
  server-side, `services/rooms/src/store.ts:237-260`,
  `services/rooms/src/pgstore.ts:194-213`, and the wizard
  gates to an empty database, so only intra-batch
  duplicates can occur). Provider guards stand
  (`services/rooms/src/server.test.ts:70` type upsert,
  `:79` room upsert, `:137`–`:147` unknown-type
  `NOT_FOUND`). Saved rooms appear via the existing
  inventory, availability, and calendar reads
  (`FR-ADM-3` holds).
- J9–J12: step 4 introduces the first wizard-client call
  to the existing `CreateUser` operation (LLD section 8
  ops table; same `'/v1/admin/CreateUser'` call shape as
  `AdminView.vue:645`), with the role fixed to owner and
  the secret required hashed (`NFR-SEC-2`). Provider
  guards stand (`services/admin/src/server.test.ts:122`
  create, `:132` duplicate identity refused); the
  empty-secret rule is code-enforced at
  `services/admin/src/pgstore.ts:209`
  (`VALIDATION_FAILED` naming `secret`), and the
  front-desk refusal of `CreateUser` is code-enforced at
  `services/admin/src/pgstore.ts:204-205` (`FORBIDDEN`) —
  no on-disk guard test exercises either rule through
  `CreateUser`; the nearest on-disk `FORBIDDEN` guards
  cover the sibling operations (`:177`–`:185` config
  write, `:390`–`:398` role change). Completion
  routes to the desk; the gate predicate (A–B) then reads
  a seeded database, so the wizard never shows again
  (`FR-DSK-7` holds).
- Back edges: client-side only — no persist, no
  compensation; entered values are kept in the wizard
  view state while each completed step's saved values
  stay saved (per-step atomicity, never a cross-step
  transaction).

Failure/rollback:

```mermaid
flowchart TD
    P[Name fails validation] --> Q[VALIDATION_FAILED names the field; wizard stays on step 1]
    P2[Step 2 fails validation: blank timezone, or bad retention floor] --> Q2[Plain sentence names the field; wizard stays on step 2; nothing persisted for the step]
    P3[Step 3 fails validation: blank type name, blank number, repeated number in the batch, or unlinked type] --> Q3[Plain sentence names the field; wizard stays on step 3; nothing persisted for the step]
    P4[Step 4 fails validation: blank name, blank or taken identity, or empty secret] --> Q4[Plain sentence names the field; wizard stays on step 4; nothing persisted]
    R[Front-desk role attempts setup] --> S[FORBIDDEN; setup stays owner/manager only]
    T[LAN disconnect during persist] --> U[Offline banner + manual retry; nothing half-written]
    T3[Seed partially saved then a later room write fails] --> U3[Saved types and rooms stay saved; staff fixes the named field and retries the step; no cross-step compensation]
    V[401 / UNAUTHENTICATED] --> W[Single 401 path: clear token, route to sign-in]
```

Edge trace:

- P–Q: config-schema validation (LLD section 8) precedes
  persistence — nothing to compensate.
- P2–Q2: step-2 validation restates the server-enforced
  rules named in `FR-DSK-8` (required timezone,
  integer >= 0 retention floor) before the
  `UpdateHotelConfig` call; per-step atomicity means a
  refused step writes nothing.
- P3–Q3: step-3 validation restates the server-enforced
  rules named in `FR-DSK-9` (required type name/number,
  linked type) plus the intra-batch number-uniqueness rule
  (wizard client-side: `UpsertRoom` updates on duplicate
  server-side, `services/rooms/src/store.ts:237-260`,
  `services/rooms/src/pgstore.ts:194-213`) before the
  `UpsertRoomType` / `UpsertRoom` calls; a refused step
  writes nothing, and a mid-step partial save (T3–U3)
  needs no compensation because saved records are valid
  inventory the staff member completes by retrying the
  step — the seed path is retry-safe by number (a repeated
  number re-upserts in place).
- P4–Q4: step-4 validation restates the server-enforced
  rules named in `FR-DSK-10` (required name/identity/
  secret, unique identity, fixed owner role) before the
  `CreateUser` call; a refused finish creates no
  account, and the wizard stays completable — setup
  completes only when a working owner sign-in exists.
- R–S: server-side role enforcement is unchanged
  (`FORBIDDEN` per LLD section 8; the cosmetic admin
  gating note in HLD section 12 stands).
- Rollback: revert the #438 steps 2–4 screen PR; the
  steps are additive to the shipped #437 shell — seeded
  desks never saw them, and the config, seed, and admin
  surfaces are unchanged.

### 13.5 Technical no-change note (behaviour, APIs, contracts)

Nothing in section 13 changes behaviour below the screen
surface, and no screen implementation PR may change any of
the following; each item names its guard so drift is
reviewable. The requirements side of the same statements
lives with `business-analyst`
(`docs/requirements/mvp-requirements.md` [section 10.1](../requirements/mvp-requirements.md),
PR #427); the guard side lives with `qa-lead` (PR #428,
D1–D9):

- Routes: the six existing `/app/` paths stay exactly as
  routed (`src/router.ts:24-60`, placeholder catch-all);
  sections 13.3–13.4 add exactly two routes (`/rooms`,
  `/onboarding`) — no rename, no removal. Nginx
  `location /app/` fallback stays `/app/index.html` (LLD
  section 11); legacy redirects and `/docs` Swagger mirror
  stay intact.
- APIs and contracts: every desk call keeps its operation,
  payload, and envelope
  (`docs/technical/api-spec.md`,
  `docs/technical/integration.md` C1–C11,
  `contracts/openapi.yaml` + `frontend/docs/openapi.yaml`
  byte-identical mirror — 14 ops, unchanged). The map adds
  no operation; the wizard adds no operation.
- Data model and schema: no entity or field is added
  (`docs/technical/schema.md`,
  `docs/requirements/data-dictionary.md` unchanged); the map
  visualises room state, the wizard persists through
  `FR-ADM-1` config.
- Error semantics: all codes and refusal conditions stand
  (`docs/technical/error-handling.md`, LLD sections 1–8
  error mappings); checkout still requires a settled folio
  or a recorded approval (`FR-BIL-7`, `SETTLEMENT_REQUIRED`
  at `StayView.vue:1669`). Session rules (LLD section 0:
  HMAC token, 5-minute revalidation, 15-minute idle
  sign-out, 5-strike lockout) are untouched.
- Catalogue: every new string ships in `messages/en.json`
  beside `messages/vi.json` (both on disk; `desk.stay.
  need_room` precedent at `messages/en.json:468`) and stays covered
  by `script/catalogue-coverage-check.sh`
  (`NFR-I18N-1`, `NFR-DSK-1` hold); the hotel name shown is
  the configured value, never the design example content.
- Print: receipt, invoice, and confirmation output match
  folio lines and balance exactly (`FR-BIL-4` holds);
  print isolation CSS preserved
  (`PrintView.vue:1334-1366`, `BookView.vue:1249-1270`);
  screen styling must not leak into print (`NFR-DSK-2`).
- Tests: `data-testid` hooks kept; the D1–D9 guards (PR
  #428) are created by the screen PRs named there
  (#420–#425); characterization suites are extended where
  markup changed, none deleted without replacement.

Out of scope (restated as build constraints): print, admin,
and gate/sign-in screens (not in this design batch);
catalogue restructuring; backend or API changes beyond what
the screens need (filed as follow-ups if discovered).

## 14. Business-date display-only render mapping (Refs #503)

Build-ready decomposition for the S9 follow-up display-only
business-date change (issue #503, Phase 5 desk UI). Tier T2
(reader-visible UI on three screens, values unchanged). This
section supplies the T2 per-flow implementation diagram
(happy path + failure/rollback path) the spec gate requires
(SPEC-GATE FAIL on #503 routed this gap to `architect`).
The decision and rationale live with `business-analyst`
(`docs/requirements/mvp-requirements.md` [section 12](../requirements/mvp-requirements.md),
`FR-DSK-11`, PR #510); scope, UI contract, and
done-conditions live with `product-owner`
(`docs/product/desk-ui-design-rollout.md` [section 6.7](../product/desk-ui-design-rollout.md),
`AC-DSK-12`, PR #511); guard mapping lives with `qa-lead`.
This section records only the architect-owned flow detail:
the render mapping, its failure/rollback paths, and the
technical no-change boundary. No new subsystem, no boundary
change, no contract change — hence no ADR.

Intended tree deltas (files the downstream `dev`
implementation PR must touch; edge traces below cite the
existing lines):

```text
app/src/views/DeskView.vue    render site: header strong at :9 (data-testid="desk-business-date")
app/src/views/StayView.vue    render site: header strong at :14 (data-testid="stay-business-date")
app/src/views/RoomsView.vue    render site: header strong at :8 (data-testid="rooms-business-date")
```

The canonical `businessDate` ref stays ISO `YYYY-MM-DD`
everywhere (computed by `localBusinessDate()` —
`DeskView.vue:498`, `StayView.vue:640`,
`RoomsView.vue:202` — and sent verbatim as the
`businessDate` request field at `DeskView.vue:1060,1121`,
`StayView.vue:1042`, `RoomsView.vue:549`). The dev PR adds
one pure view-layer derivation per screen (canonical ISO
ref -> `Intl.DateTimeFormat` weekday-long locale form) and
binds the three header strongs to it; the refs themselves
are untouched.

### 14.1 Business-date render flowchart

Staff open any of the three screens; the already-loaded
canonical date renders in the design's locale long-weekday
form while every downstream use keeps ISO:

```mermaid
flowchart TD
    A[Staff opens Desk, Stay, or Rooms] --> B[Screen computes canonical businessDate via localBusinessDate]
    B --> C[Screen sends businessDate verbatim as the request field]
    C --> D[Screen derives the locale form at render time: Intl.DateTimeFormat weekday long]
    D --> E{Active locale?}
    E -->|VI| F[Header strong shows weekday long + dd/MM/yyyy: Thứ Tư, 28/10/2026 for 2026-10-28]
    E -->|EN| G[Header strong shows weekday long + MM/dd/yyyy: Wednesday, 10/28/2026 for 2026-10-28]
    F --> H[Arrival, sheet, calendar, and block-note reads proceed on the ISO ref unchanged]
    G --> H
```

Edge trace (every edge cites code):

- A–B: the canonical ref is client-computed ISO
  (`localBusinessDate()` at `DeskView.vue:498`,
  `StayView.vue:640`, `RoomsView.vue:202`; bound into
  `businessDate` refs at `DeskView.vue:518`,
  `StayView.vue:734`, `RoomsView.vue:222`).
- B–C: the same ref is sent verbatim as the
  `businessDate` request field (`DeskView.vue:1060,1121`
  `ListArrivalsDepartures` / `DailySheet`;
  `StayView.vue:1042`; `RoomsView.vue:549`) — the wire
  stays `{"type": "string", "format": "date"}` per
  `contracts/http/DailySheet.json`,
  `contracts/http/ListArrivalsDepartures.json`,
  `contracts/http/AssignRoom.json`, and
  `contracts/http/RunDayClose.json`.
- C–D: the locale form is a pure derivation of the
  canonical ref at render time (platform locale
  formatter — `weekday: 'long'`, `day: '2-digit'`,
  `month: '2-digit'`, `year: 'numeric'` — not catalogue
  strings, so no new catalogue keys land and
  `script/catalogue-coverage-check.sh` stays green;
  `desk.today.business_date` at `messages/en.json:371`
  keeps its label wording in both locales).
- E–F–G: normative examples for business date
  `2026-10-28` (a Wednesday): VI
  `Thứ Tư, 28/10/2026` (matches
  `docs/design/Main.dc.html` exactly), EN
  `Wednesday, 10/28/2026` (`FR-DSK-11`, `AC-DSK-12`).
- F–H / G–H: every downstream read keeps the ISO ref:
  arrival guest/date pairs (`DeskView.vue:882-883`,
  `RoomsView.vue:338-339` — e.g. `Arriving ${ISO}`),
  calendar maps (`DeskView.vue:1089`,
  `RoomsView.vue:577`), block notes
  (`DeskView.vue:1112`), checkout dates
  (`RoomsView.vue:581`), and expected-arrival fetches
  (`StayView.vue:957-976`); day-close totals still key on
  the ISO business date (`FR-BIL-6`, BR-26 holds).
- Load/error states are the existing `FR-DSP-3` paths
  (loading banners, empty states, refusal sentences,
  offline banner per LLD section 11.3) — unchanged, shown
  for completeness in section 14.2.

Failure/rollback:

```mermaid
flowchart TD
    P[Formatter throws or locale data missing] --> Q[Header falls back to the canonical ISO string; screen stays usable]
    R[Server refuses businessDate] --> S[VALIDATION_FAILED names the field; ISO wire unchanged so no new refusal path]
    T[LAN disconnect during lists load] --> U[Offline banner + manual retry; no queued writes]
    V[401 / UNAUTHENTICATED] --> W[Single 401 path: clear token, route to sign-in]
```

Edge trace:

- P–Q: the derived form must never break the screen —
  on any formatting failure the header renders the
  canonical ISO value (today's rendering), which is
  always a valid date because validation refuses
  anything else (`messages/en.json:51` —
  `error.validation.business_date` pins `YYYY-MM-DD`).
- R–S: refusal semantics stand (`FR-RTE-4`,
  `FR-CUS-1`, `FR-BIL-7` fire on exactly the same
  conditions); the e2e harness keeps building ISO dates
  (`script/e2e-desk-loop.sh:267-270,325-327,337-353`),
  so harness and contract checks stay green by
  construction.
- T–U: blocked loads mutate nothing; retry is
  staff-initiated (no write queueing, LLD section 11.3).
- V–W: shared-client 401 path (LLD section 11.2)
  unchanged.
- Rollback: revert the single downstream `dev` PR; the
  three strongs return to `{{ businessDate }}` ISO with
  it (no contract, schema, validation, catalogue, or
  harness change anywhere in this flow).

### 14.2 Technical no-change note (APIs, contracts, schemas)

Nothing in section 14 changes behaviour below the screen
surface, and the downstream implementation PR must not
change any of the following; each item names its guard so
drift is reviewable. The requirements side of the same
statements lives with `business-analyst`
(`docs/requirements/mvp-requirements.md` [section 12.2](../requirements/mvp-requirements.md),
PR #510); the acceptance side lives with `product-owner`
(`AC-DSK-12`, PR #511):

- Routes and shell: no route, nav, token, or layout
  change (LLD sections 11–12 hold, including the shell
  nav, `FR-DSP-1` destinations, and print isolation).
- APIs and contracts: every desk call keeps its
  operation, payload, and envelope
  (`docs/technical/api-spec.md`,
  `docs/technical/integration.md` C1–C11,
  `contracts/openapi.yaml` + `frontend/docs/openapi.yaml`
  byte-identical mirror — 14 ops, unchanged).
- Data model and schema: no entity or field is added
  (`docs/technical/schema.md`,
  `docs/requirements/data-dictionary.md` Business date
  entry unchanged — canonical ISO stored/transmitted,
  locale form derived at render).
- Error semantics: all codes and refusal conditions stand
  (`docs/technical/error-handling.md`, LLD sections 1–8
  error mappings; canonical-vs-display boundary BR-43
  holds). Session rules (LLD section 0) are untouched.
- Existing ISO pins stay green: the Desk display pin the
  dev PR updates (`DeskView.test.ts:240`) plus the
  standing payload pins it must keep green
  (`DeskView.test.ts:54,513,529,576,760,781,832`;
  `StayView.test.ts:64,142`; contract `format: date`
  guards); API-echoed card-note ISO assertions stay
  untouched (`RoomsView.test.ts:231`). The missing
  formatted-display assertion (fixed date, both locales,
  all three screens) is created by the dev PR per the
  `qa-lead` handoff — it is explicitly declared missing,
  never promised as existing.

Out of scope: implementation of the format change
(downstream `dev` issue/PR); S8 token drift (separate
follow-up); any API, validation, catalogue-key, or
allowlist change.

## 15. Desk UI pixel-faithful restyle decomposition (Refs #517)

Build-ready decomposition for owner decision B (2026-11-07,
Refs #517): the shell (#518) plus the six screens (Main
#519, Book #520, Stay #521, Folio #522, Rooms #523,
Onboarding #524) are rebuilt markup-and-style to the
owner-supplied boards. Subsystem boundary is in
`docs/architecture/hld.md` [section 14](hld.md); the T2 UI
contract, tokens, and per-surface mappings live with
`product-owner` (`docs/product/desk-ui-pixel-faithful-restyle.md`
sections 3–6, PR #525); the `FR-RST-*`/`NFR-RST-*` delta
lives with `business-analyst`
(`docs/requirements/mvp-requirements.md` [section 13](../requirements/mvp-requirements.md),
PR #526); guard mapping lives with `qa-lead`. This section
supplies SPEC-GATE FAIL finding 2 on PR #525 (the
architect-owned half): the ADR-0003 partial-supersession
record (kept in the ADR file itself) plus the flow-detail
refresh the rebuild needs — which is an explicit no-flow-change
statement with standing-diagram pointers, since no flow is
added, removed, or reordered. No backend, API, contract,
schema, catalogue-key, or error-code change is specified
anywhere in this section.

Intended tree deltas (files the seven child implementation
PRs must touch or extend; edge traces below cite the
existing files):

```text
app/
  src/theme/tokens.ts    extend: token values move to the restyle-spec section 3 set
                         (single source; already the mechanism at :22-23 header/primary,
                         :47-50 focus ring; no per-surface forks, NFR-RST-3)
  src/theme/presets      extend: preset scale re-anchored on the section 3 values
                         (same DeskPreset mechanism; no residual stock default,
                         pinned by tokens.test.ts:43-58)
  src/App.vue            rebuild shell chrome to restyle-spec section 4 (teal header,
                         tab inversion, locale pill); router table, NAV_ITEMS visible
                         set (:222-227), session store, 401 path, sign-in gate unchanged
  src/views/*.vue        rebuild per-screen markup/styling to restyle-spec sections 5.1-5.6;
                         hooks, call order, fields, flows, copy, print <style> blocks kept
  src/router.ts          unchanged (the eight paths at :47-96 stay exactly as-is)
  src/api/client.ts      unchanged (shared Bearer client, offline banner, manual retry)
  messages/*.json        unchanged (zero new keys expected; any needed key lands en + vi)
```

Re-skin-vs-rebuild rule (the ADR-0003 partial-supersession
mechanism): a PrimeVue component stays wherever it carries
behaviour (focus management, keyboard operation, ARIA
roles, validation states, dialogs, tables, date pickers)
and is re-skinned through the token-fed preset; where stock
markup cannot reach the board values, the surface is rebuilt
as plain markup carrying the same `data-testid` hooks, call
order, field order, and state semantics. Characterization
suites survive by hook, not by markup.

Standing flows (no new diagram — each flow below keeps its
happy path plus failure/rollback path verbatim):

- Shell boot, 401-to-sign-out, and offline banner/manual
  retry: LLD sections 11.1–11.3 hold (no write queueing —
  desk actions stay synchronous authoritative ops).
- Shell navigation, sign-in gate, and book
  quote-then-confirm: LLD sections 12.3–12.5 hold (routes,
  gate ownership, and call order unchanged).
- Rollout flows (Stay placeholder gate, Main housekeeping
  buttons with count refresh, Rooms counts-match-cards
  invariant with per-card actions, Onboarding gating with
  hotel-name persistence): LLD sections 13.1–13.4 hold
  (refusal conditions, payloads, envelopes unchanged).

Failure/rollback for the restyle work itself:

```mermaid
flowchart TD
    A[Child PR re-skins or rebuilds one surface] --> B{Tokens single-sourced?}
    B -->|No fork| C[Design-facts gate + screenshot evidence on the child PR]
    B -->|Fork found| D[Move the value into tokens.ts; surface reads the token]
    C --> E{Owner review per screen}
    E -->|Approved| F[Merge; next child PR]
    E -->|Divergence found| G[Record on the child issue; never change copy/flow silently]
```

Edge trace (every edge cites code):

- A–B: the child diff touches only `src/theme/tokens.ts`,
  the preset, `src/App.vue`, and its own
  `src/views/<Screen>.vue` (+ tests); `src/router.ts:47-96`,
  `src/api/client.ts`, and `messages/*.json` show no diff.
- B–C/D: `app/src/theme/tokens.test.ts:43-58` pins stay
  green; the no-fork audit (`qa-lead` handoff) resolves
  every rendered colour/radius/spacing through
  `tokens.ts`.
- C–E/F/G: each child issue (#518–#524) and PR carries
  before/after screenshots and the per-screen owner
  review; copy/flow divergences stay REPORTED on the
  issue for an owner decision.

## 16. Book quote and Folio money/date display-only render mapping (Refs #565)

Build-ready decomposition for the T2 display-only money and date
change (issue #565, Phase 5 desk UI; #563 audit gaps `G-BK-2` /
`G-FO-2`). This section supplies the T2 per-flow implementation
diagram (happy path + failure/rollback path) the spec gate
requires; SPEC-GATE FAIL on PR #574 routed this gap to
`architect`, because the "no diagram owed" call in
`docs/requirements/mvp-requirements.md` [section 14.6](../requirements/mvp-requirements.md)
belongs to the flow owner, not to `business-analyst`. Scope,
UI-contract delta, and done-condition live with `product-owner`
(`docs/product/desk-ui-design-rollout.md` [section 6.8](../product/desk-ui-design-rollout.md),
`AC-DSK-13` in
`docs/product/acceptance-criteria.md` [section 11](../product/acceptance-criteria.md));
FR/NFR wording lives with `business-analyst`
(`docs/requirements/mvp-requirements.md` [section 14](../requirements/mvp-requirements.md),
`FR-MNY-1`, `FR-MNY-2`); guard mapping lives with `qa-lead`
(`docs/testing/traceability-matrix.md` [section 5](../testing/traceability-matrix.md),
`docs/testing/desk-ui-rollout-test-traceability.md` [sections 3–4](../testing/desk-ui-rollout-test-traceability.md)).
This section records only the architect-owned flow detail: the
render mapping, its failure/rollback paths, and the technical
no-change boundary. No new subsystem, boundary, or contract —
hence no ADR.

Intended tree deltas (files the downstream `dev` implementation
PR touches; edge traces below cite the existing lines at this
head):

```text
app/src/i18n/index.ts        shared formatters: parseCalendarDate :117,
                             formatVnd :165, formatDeskDate :179
app/src/views/BookView.vue   quote rows and total: computed quoteNights :572,
                             quoteTotal :585 (formatDeskDate :578, formatVnd :579,592)
app/src/views/FolioView.vue  folio amount seam: formatAmount :404 (-> formatVnd :405)
```

### 16.1 Money/date render flowchart

Staff price a quote or open a folio; the already-loaded canonical
minor units and ISO dates render in the design shape, while every
stored, transmitted, and printed value keeps its canonical form:

```mermaid
flowchart TD
    A[Screen holds already-loaded canonical values: integer minor units and ISO YYYY-MM-DD nightDate] --> B{Render site?}
    B -->|Book quote night| C[formatDeskDate nightDate + formatVnd priceMinor]
    B -->|Book quote total| D[formatVnd totalMinor]
    B -->|Folio line, tax, fee, payment, due, balance| E[formatAmount minor delegates to formatVnd]
    C --> F[Label via unchanged catalogue key desk.book.quote_night]
    D --> G[Label via unchanged catalogue key desk.book.quote_total]
    E --> H[Labels via unchanged desk.folio catalogue keys]
    F --> I{Active locale?}
    G --> I
    H --> I
    I -->|VI| J[Grouping by dot, no decimals, dong suffix: 1.200.000 đ; date 08/12/2026]
    I -->|EN| K[Grouping by comma, no decimals, dong suffix: 1,200,000 đ; date 08/12/2026]
    J --> L[Locale switch re-runs the same pure derivation: no new QuotePrice or folio read]
    K --> L
```

Edge trace (every edge cites code):

- A–B: the canonical values are already on screen refs — the
  quote response binds to `quote` (`BookView.vue:825`) and the
  folio response to `folio` (`FolioView.vue:781`). Minor units
  are contract-validated integers (`contracts/http/QuotePrice.json:36`
  `priceMinor`, `:41` `totalMinor`;
  `contracts/http/PostCharge.json:32` `amountMinor`;
  `contracts/http/RecordPayment.json:30` `amountMinor`,
  `:32` `balanceMinor`) and the nightly date is an ISO
  `format: date` (`contracts/http/QuotePrice.json:35`).
- B–C: `quoteNights` is a computed row builder that maps each
  night to `formatDeskDate(night.nightDate)` and
  `formatVnd(night.priceMinor)`
  (`BookView.vue:619-631`; formatters at
  `app/src/i18n/index.ts:165` and `:179`).
- B–D: `quoteTotal` is a computed that maps `totalMinor`
  through `formatVnd` (`BookView.vue:632-642`, call at `:639`).
- B–E: every Folio amount flows through the single
  `formatAmount` seam, which delegates to `formatVnd`
  (`FolioView.vue:404-406`): folded tax/fee parts
  (`:456`, `:465`), charge rows and totals (`:712`, `:906`, `:909`),
  payment rows (`:733`, `:968`, `:971`), the due figure (`:741`), and
  the running-balance sentence (`:660`).
- C–F / D–G / E–H: only the placeholder *values* change; the
  catalogue labels and keys are untouched
  (`desk.book.quote_night` / `desk.book.quote_total` at
  `messages/en.json:434-435` with `messages/vi.json` parity;
  `desk.folio.folio_line` / `desk.folio.folio_balance` at
  `messages/en.json:536-537` with VI parity), so
  `script/catalogue-coverage-check.sh` and `NFR-DSK-1` stay
  green.
- F–I / G–I / H–I: the active locale is the single reactive
  source read at format time
  (`catalogueLocale()` — `app/src/i18n/index.ts:101-103`;
  `t()` re-renders on switch, `:93-99`).
- I–J / I–K: `formatVnd` uses
  `Intl.NumberFormat(catalogueLocale())` with
  `minimumFractionDigits: 0` / `maximumFractionDigits: 0` and
  appends the design `đ` suffix
  (`app/src/i18n/index.ts:165-171`): VI `1.200.000 đ`,
  EN `1,200,000 đ`. `formatDeskDate` zero-pads `dd/mm/yyyy`
  in both desk locales (`app/src/i18n/index.ts:179-187`:
  `08/12/2026` for `2026-12-08`, never a raw ISO string) —
  normative examples per `FR-MNY-1` / `FR-MNY-2` and
  `AC-DSK-13`.
- J–L / K–L: both row lists are `computed` off the `quote` /
  `folio` refs (`BookView.vue:619-642`,
  `FolioView.vue:649-663`, `:741-744`), so a mid-flow locale
  switch re-derives the shape with no new quote or folio read
  (`AC-DSK-8` holds).

Failure/rollback:

```mermaid
flowchart TD
    P[nightDate unparseable: empty, timestamp, or rollover like 2026-02-30] --> Q[formatDeskDate returns the canonical string it received; the line renders instead of blanking]
    R[Locale outside en and vi or non-integer minor units] --> S[Unreachable on the supported inputs: locale is a two-value union and minor units are contract integers, so NumberFormat cannot throw]
    T[Sub-dong minor remainder e.g. 1250] --> U[Display rounds to the nearest dong: 13 đ; stored and transmitted minor value unchanged]
    V[Quote or folio read refuses or drops] --> W[Existing FR-DSP-3 states: plain refusal sentence, offline banner with manual retry, 401 gate; no new failure path]
    X[Rollback: revert the single downstream dev PR] --> Y[Surfaces return to two-decimal figures and raw ISO quote dates; no contract, schema, catalogue, or harness change]
```

Edge trace:

- P–Q: `parseCalendarDate` accepts only the canonical
  `YYYY-MM-DD` shape and rejects rollover dates
  (`app/src/i18n/index.ts:117-135`); `formatDeskDate` returns
  the canonical value when the parse is `null`
  (`app/src/i18n/index.ts:179-187`), so the nightly line stays
  usable (`FR-MNY-2` fallback clause; pinned at
  `app/src/i18n/index.test.ts:203`).
- R–S: `catalogueLocale()` returns only `en` or `vi`
  (`app/src/i18n/index.ts:101-103`), and the money inputs are
  contract integers (A–B citations), so `Intl.NumberFormat`
  cannot receive an unsupported tag or a non-finite amount on
  this path. A future formatter change that introduced a throw
  owes the same canonical/plain fallback so the row never
  blanks.
- T–U: `formatVnd` divides minor units by 100 and formats with
  zero fraction digits (`app/src/i18n/index.ts:165-171`), so a
  sub-dong remainder rounds for display only; the stored and
  transmitted minor value is untouched (`FR-MNY-1` sub-dong
  clause; pinned at `app/src/i18n/index.test.ts:187`).
- V–W: refusals and transport failures keep their existing
  states — quote refusal sentence (`BookView.vue` `quoteError`
  path), folio notice/status (`FolioView.vue:649-663`), the
  shared offline banner and manual retry (LLD section 11.3), and
  the single 401-to-sign-in path (LLD section 11.2); the render
  mapping adds no error path (`FR-DSP-3` holds).
- X–Y: rollback is reverting the single downstream `dev` PR;
  no contract, schema, validation, catalogue, or harness change
  exists to unwind, and the surfaces return to their pre-#565
  render (two-decimal figures, raw ISO quote dates).

### 16.2 Technical no-change note (APIs, contracts, schemas)

Nothing in section 16 changes behaviour below the screen
surface, and the downstream implementation PR must not change
any of the following; each item names its guard so drift is
reviewable. The requirements side of the same statements lives
with `business-analyst`
(`docs/requirements/mvp-requirements.md` [section 14.2](../requirements/mvp-requirements.md));
the acceptance side lives with `product-owner` (`AC-DSK-13`):

- Routes and shell: no route, nav, token, or layout change
  (LLD sections 11–12 hold, including the shell nav,
  `FR-DSP-1` destinations, and print isolation).
- APIs and contracts: every desk call keeps its operation,
  payload, and envelope (`docs/technical/api-spec.md`,
  `contracts/http/QuotePrice.json`,
  `contracts/http/PostCharge.json`,
  `contracts/http/RecordPayment.json`; amounts stay integer
  minor units and dates stay ISO `format: date`; the
  `contracts/openapi.yaml` + `frontend/docs/openapi.yaml`
  byte-identical mirror is unchanged).
- Data model and schema: no entity or field is added
  (`docs/technical/schema.md`,
  `docs/requirements/data-dictionary.md` unchanged — the
  minor-unit amounts and ISO dates already exist).
- Error semantics: all codes and refusal conditions stand
  (`docs/technical/error-handling.md`, LLD sections 1–8 error
  mappings; `FR-RTE-4`, `FR-CUS-1`, `FR-BIL-7` fire on exactly
  the same conditions).
- Billing display invariants: the folio still shows every
  charge and payment with the same amounts and the same
  running balance (`FR-BIL-1`, `FR-BIL-2`, `FR-BIL-3` hold);
  the settlement gate is untouched.
- Print: printed documents keep their current render and still
  match the folio lines and balance exactly (`FR-BIL-4`,
  `FR-DSP-4`, `NFR-RST-2` hold; print isolation CSS preserved).
- Catalogue: zero new keys land — the `đ` suffix and the date
  digits are formatter output, not translatable copy
  (`NFR-I18N-1`, `NFR-DSK-1` hold;
  `script/catalogue-coverage-check.sh` stays green).
- Timezone rendering: the desk date derives from the canonical
  date on the hotel's local calendar day and never shifts a
  night across midnight (`NFR-TZ-1` holds).
- Tests: the guards `qa-lead` mapped stay green
  (`docs/testing/traceability-matrix.md` [section 5](../testing/traceability-matrix.md),
  D13 in
  `docs/testing/desk-ui-rollout-test-traceability.md` [sections 3–4](../testing/desk-ui-rollout-test-traceability.md));
  the change extends display assertions only, never payload,
  contract, or validation behaviour.

Out of scope: implementation of the format change (downstream
`dev` PR); widening the VND shape to the Book confirmation, the
Stay check-out amounts, or the printed documents (separate
decision, recorded as a follow-up in
`docs/requirements/mvp-requirements.md` [section 14.1](../requirements/mvp-requirements.md));
any API, validation, catalogue-key, or allowlist change.

## 17. Folio open-folio guest and room context (Refs #568)

Build-ready flow detail for the T2 reader-visible change (issue
#568): the Folio charges card names the open folio's guest and
room like the board (`Khoản phí · Lê Minh · P.201`,
`docs/design/Folio.dc.html:3`). This section supplies the
architect-owned per-flow implementation diagram (happy path plus
failure/rollback path) the spec gate requires; scope, the
UI-contract delta, and the done-condition live with
`product-owner` (`docs/product/desk-ui-design-rollout.md`
[section 6.9](../product/desk-ui-design-rollout.md), `AC-DSK-14`
in `docs/product/acceptance-criteria.md`
[section 11](../product/acceptance-criteria.md), D-17); the
FR/NFR no-change statement and the traceability inputs live with
`business-analyst`
(`docs/requirements/mvp-requirements.md` [section 15](../requirements/mvp-requirements.md));
guard mapping lives with `qa-lead`. The composition adds no
subsystem, endpoint, contract, schema, or stored value, so no ADR
is owed; this section records only the read path, its fallbacks,
and the technical no-change boundary.

Intended tree deltas (files the implementation commit on this PR
touches; edge traces cite the existing lines at this head):

```text
app/src/views/FolioView.vue  open path and title composition:
                             readFolio :812-819, loadStayContext :797-810,
                             readStayContext :599-615, readGuestName :565-574,
                             readRoomNumber :576-591, ROOM_STATES :549,
                             bestEffortText :554-563, stayContext + request
                             token :672-673, chargesHeading :752-768,
                             title hook :81, typed stay-ID input :33,
                             reference disclosure :783-786 (rendered :109),
                             clear on typed change :821-828, 401 gate :773-778
messages/en.json             one new key desk.folio.charges_context :535
messages/vi.json             the same key in VI :535
```

### 17.1 Open-folio context read flowchart

Staff open a folio; the existing balance read renders the card,
then the screen resolves the stay's guest and room through three
existing reads and the computed title composes
`heading · guest · room`:

```mermaid
flowchart TD
    A[Desk types a stay ID and activates Open] --> B[readFolio: GetFolioBalance with stayId plus actor]
    B --> C[renderFolio: folio ref, status, reference list with raw Stay ID / Folio ID]
    C --> D[loadStayContext bumps the request token]
    D --> E[readStayContext: GetStay for that stayId]
    E --> F[readGuestName: GetGuest for the stay guestId]
    E --> G[readRoomNumber: ListRoomsByState across the five lanes]
    F --> H[stayContext guest half]
    G --> I[stayContext room half]
    H --> J{Request token still the newest?}
    I --> J
    J -->|Yes| K[chargesHeading composes heading · guest · room via desk.folio.charges_context]
    J -->|No| L[Stale result dropped; the title keeps the newer stay]
    K --> M[Charges card title hook renders; a locale switch re-composes with no new read]
```

Edge trace (every edge cites code):

- A–B: the typed stay ID is the screen's existing input
  (`FolioView.vue:33`); `onOpen` calls `readFolio`, which issues
  the existing `GetFolioBalance` with `stayId` and `actor`
  (`FolioView.vue:830-867`, call at `:812-816`).
- B–C: `renderFolio` sets the `folio` ref, clears the notice, and
  fills the reference list with the raw `Stay ID` / `Folio ID`
  pairs (`FolioView.vue:780-787`) that render behind the existing
  disclosure (`:109`) — the #372 rule.
- C–D: `readFolio` then starts `loadStayContext(next.stayId || id)`
  without joining it, so the open / post / payment confirmation
  clears its own busy state on its response (product section 6.9);
  the call increments the `contextRequest` token before the read
  (`FolioView.vue:812-819`, `:797-799`; token declared `:672-673`).
- D–E: `readStayContext` issues the existing `GetStay` with the
  folio's `stayId` (`FolioView.vue:599-605`).
- E–F: the stay record's `guestId` feeds the existing `GetGuest`
  (`FolioView.vue:565-573`, call at `:612`); both fields exist on
  the contracts (`contracts/http/GetStay.json:20-26`,
  `contracts/http/GetGuest.json:20-23`).
- E–G: the stay's current room identifier feeds
  `ListRoomsByState` over the five housekeeping lanes, stopping at
  the first lane that lists the room
  (`FolioView.vue:576-590`, lanes at `:549`, call at `:613`;
  `contracts/http/ListRoomsByState.json:19-33`).
- F–H / G–I: the two halves land in one reactive `stayContext`
  object (`FolioView.vue:672`); both start empty, so neither half
  can fall back to an identifier (`:593-598`).
- H–J / I–J: the resolved result paints only when its request is
  still the newest (`FolioView.vue:799-803`).
- J–K: `chargesHeading` composes the heading through the existing
  `desk.folio.folio_heading`, the guest through
  `desk.today.unknown_guest`, the room through
  `desk.today.room_short`, and the whole title through the one new
  key `desk.folio.charges_context` (`FolioView.vue:752-768`;
  `messages/en.json:534-535`, `:388-390` with VI parity at
  `messages/vi.json:534-535`, `:388-390`).
- J–L: a superseded request never assigns
  (`FolioView.vue:801-803`), so a slow read for an earlier stay
  cannot name the wrong guest (pinned at
  `app/src/views/FolioView.test.ts:742-766`).
- K–M: the template binds the computed to the card title hook
  (`FolioView.vue:81`); the title reads `t()` and the locale, so a
  mid-flow locale switch re-composes with no new stay, guest, or
  room read (`:753`, `:758-766`; pinned at
  `app/src/views/FolioView.test.ts:682-724`).

### 17.2 Failure and rollback flowchart

Every partial failure keeps a plain, catalogue-worded title and
never a record ID; the only hard stop is the shared 401 gate:

```mermaid
flowchart TD
    P[GetStay refuses: NOT_FOUND, VALIDATION_FAILED, or transport] --> Q[Context stays empty; the plain Charges title stands]
    R[GetGuest or ListRoomsByState refuses, or no identifier] --> S[That half resolves empty through bestEffortText; the other half still names]
    T[Room not listed in any of the five lanes] --> U[Room half empty: Room number unavailable; the guest half still names]
    V[Would an identifier reach the title or balance line?] --> W[No: the title uses resolved name and number only; raw IDs stay in the reference disclosure]
    X[Desk edits the typed stay ID] --> Y[onStayIdInput clears folio, reference list, and context, and bumps the token]
    Z[401 or UNAUTHENTICATED on any context read] --> AA[isSignedOut rethrows; expireToGate clears the context and signs out]
    AB[Rollback: revert the screen commit on this PR] --> AC[Charges title returns to desk.folio.folio_heading; the key and reads go unused; no contract, schema, or service change to unwind]
```

Edge trace:

- P–Q: a refused stay read returns the empty context
  (`FolioView.vue:606-611`), and the computed returns the plain
  heading while both halves are empty (`:753-757`; pinned at
  `app/src/views/FolioView.test.ts:769-788`). The refusal itself
  never surfaces a new error state: the folio read owns the notice
  (`FolioView.vue:812-819`, `:835-867`).
- R–S: `bestEffortText` swallows signed-in failures and keeps the
  empty half (`FolioView.vue:554-563`, used at `:612-613`); the
  other half still names through the same computed
  (`:758-762`).
- T–U: `readRoomNumber` returns `''` when no lane lists the room
  (`FolioView.vue:580-590`), which renders the existing
  `desk.today.room_unknown` wording (`:760-762`;
  `messages/en.json:387`) while the guest half still names
  (`:758-759`).
- V–W: the title and the balance line receive only resolved text
  (`FolioView.vue:752-768`, `:650-663`, bound at `:216`); raw identifiers exist
  only in the reference list (`:783-786`, rendered at `:109`), and
  the guards assert no stay, folio, guest, or room ID in the title
  or balance line (`app/src/views/FolioView.test.ts:709-713`;
  `app/e2e/folio.spec.ts:121-128`).
- X–Y: `onStayIdInput` clears the folio, the notice, the reference
  list, and the context, and increments the token so any in-flight
  read is stale (`FolioView.vue:821-828`; pinned at
  `app/src/views/FolioView.test.ts:726-738`). Re-reads after a
  post or payment keep the current context steady instead of
  blanking it (`:789-810`).
- Z–AA: `isSignedOut` rethrows the signed-out error from both the
  stay read and the best-effort readers
  (`FolioView.vue:558-559`, `:607-609`); `expireToGate` clears the
  context and token before handing over to the one shared gate
  (`:773-778`, LLD section 11.2).
- AB–AC: rollback is reverting the screen commit on this PR;
  `desk.folio.charges_context` becomes unused, the three reads
  stop being issued by this screen, and the title returns to
  `desk.folio.folio_heading`. No contract, schema, validation,
  service, or harness change exists to unwind.

### 17.3 Technical no-change note (APIs, contracts, schemas)

Nothing in section 17 changes behaviour below the screen surface,
and the implementation commit must not change any of the
following; each item names its guard so drift is reviewable. The
requirements side of the same statements lives with
`business-analyst`
(`docs/requirements/mvp-requirements.md` [section 15](../requirements/mvp-requirements.md));
the acceptance side lives with `product-owner` (`AC-DSK-14`):

- APIs and contracts: the three reads already exist with the
  same operations, payloads, and envelopes — `GetStay`
  (`contracts/http/GetStay.json:20-26`), `GetGuest`
  (`contracts/http/GetGuest.json:20-23`), and `ListRoomsByState`
  (`contracts/http/ListRoomsByState.json:19-33`); no new
  endpoint, and the `contracts/openapi.yaml` +
  `frontend/docs/openapi.yaml` byte-identical mirror is unchanged
  (`script/contract-check.sh` stays green).
- Data model and schema: no entity or field is added
  (`docs/technical/schema.md`,
  `docs/requirements/data-dictionary.md` unchanged — the stay
  already carries its guest and room links).
- Read budget: one `GetStay`, one `GetGuest`, and one to five
  `ListRoomsByState` reads per open (three to seven on top of the
  existing `GetFolioBalance`), repeated per post-charge and
  record-payment refresh (`FolioView.vue:797-819`), with no read
  added to any other screen; `NFR-PERF-1` keeps its folio target.
- Error semantics: all codes and refusal conditions stand
  (`docs/technical/error-handling.md`, LLD sections 1–8; the
  context reads are best effort and add no refusal state —
  `FR-RTE-4`, `FR-CUS-1`, `FR-BIL-7` fire on exactly the same
  conditions), and the 401-to-sign-out path is the unchanged
  section 11.2 flow.
- Catalogue: one new key (`desk.folio.charges_context`) lands in
  both locales; the fallback halves are reused, not reworded
  (`messages/en.json:388-390`, `messages/vi.json:388-390`);
  `script/catalogue-coverage-check.sh` and `NFR-I18N-1` /
  `NFR-DSK-1` stay green, and the runtime mirrors stay
  byte-identical.
- Audit: reads only — opening a folio and resolving its context
  writes nothing and emits no event (`NFR-AUD-1` holds).
- Print: printed documents keep their current render and still
  match the folio lines and balance exactly (`FR-BIL-4`,
  `FR-DSP-4`, `NFR-DSK-2` hold; the title change is screen-only
  and print isolation CSS is preserved).
- Tests: the parity hook pin
  (`app/src/folio-restyle.test.ts:71`), the behaviour block
  (`app/src/views/FolioView.test.ts:644-789`), and the browser
  Folio assertion (`app/e2e/folio.spec.ts:121-128`) guard this
  path; `qa-lead` maps them in the traceability docs.

Out of scope: implementation of the context reads (the `dev`
commit on this PR); a server-side composed folio-context read
(separate follow-up, only if the request count ever matters);
adding the same context to any other screen title; any API,
validation, schema, catalogue-key beyond the one, audit, or
allowlist change.

## 18. Desk list-backed stay picker on the open-folio steps (Refs #582)

Build-ready flow detail for the T2 reader-visible change (issue
#582): the Folio and Print open steps lead with a select of the
business date's in-house stays, and the stay-ID text field stays
visible as the manual fallback. This section supplies the
architect-owned per-flow implementation diagram (happy path plus
failure/rollback path) the spec gate requires; scope, the UI
contract delta, and the done-condition live with `product-owner`
(`docs/product/desk-ui-design-rollout.md`
[section 6.11](../product/desk-ui-design-rollout.md), `AC-DSK-16`
in `docs/product/acceptance-criteria.md`
[section 11](../product/acceptance-criteria.md), D-19); the FR/NFR
delta and traceability inputs live with `business-analyst`
(`docs/requirements/mvp-requirements.md` [section 17](../requirements/mvp-requirements.md));
guard mapping lives with `qa-lead`. No subsystem, endpoint,
contract, schema, or stored value is added, so no ADR is owed; this
section records only the read path, its degradation path, and the
technical no-change boundary.

Intended tree deltas (files the implementation commit touches;
edge traces cite this head):

```text
app/src/stay-options.ts      shared read helper: localBusinessDate :44,
                             readGuestName :60, readOccupiedRoomNumbers :81,
                             loadInHouseStayOptions :121
app/src/views/FolioView.vue  select :31-41, notice :51-58, typed field :59-67,
                             picked/typed state and notice computed :678-700,
                             onPickStay :891, onManualStayInput :896,
                             loadStayOptions :905, onMounted :921-925
app/src/views/PrintView.vue  select :15-25, notice :35-42, typed field :43-51,
                             picked/typed state and notice computed :686-705,
                             onPickStay :1075, onManualStayInput :1080,
                             loadStayOptions :1088, onMounted :1104-1108
app/e2e/design-facts.ts      Folio decided inputs lead with the select :383
messages/en.json             four new desk.stay.* keys and the mirrors
messages/vi.json             the same keys in VI
```

### 18.1 Open-step flowchart

Staff enter Folio or Print; the screen reads the business date's
in-house stays and fills the select, while the typed stay-ID field
stays available. Picking or typing one identifier feeds the
existing open call unchanged.

```mermaid
flowchart TD
    A[Desk opens Folio or Print signed in] --> B[loadStayOptions on mounted]
    B --> C[loadInHouseStayOptions: localBusinessDate]
    C --> D[ListArrivalsDepartures businessDate]
    D -->|ok| E[ListRoomsByState occupied for room numbers]
    E --> F[GetGuest per in-house row]
    F --> G[select options guest · room]
    D -->|failed| H[stayListNotice: stay_list_failed]
    E -->|failed| F
    G --> I{Pick an option or type a stay ID}
    I -->|pick| J[pickedStayId set; typed field cleared]
    I -->|type| K[typedStayId set; select cleared]
    H --> K
    J --> L[Open: GetFolioBalance / PostCharge / RecordPayment carry the same stayId]
    K --> L
    L --> M[Existing folio reads and title context run unchanged]
```

Edge trace (every edge cites code):

- A–B: the shell gates the screens on sign-in; `onMounted` loads
  the list only when the session is signed in (`FolioView.vue:921-925`,
  `PrintView.vue:1104-1108`), the same pattern as the Stay panel.
- B–C: `loadStayOptions` calls the shared helper
  (`FolioView.vue:905-911`, `PrintView.vue:1088-1094`,
  `app/src/stay-options.ts:121`).
- C–D: the helper sends `localBusinessDate()` to the existing
  `ListArrivalsDepartures` (`app/src/stay-options.ts:44`, `:121-129`;
  `contracts/http/ListArrivalsDepartures.json:19-32`).
- D–E / D–H: a successful list read moves on to room numbers; a
  failed read returns `{ options: [], failed: true }`
  (`app/src/stay-options.ts:130-136`), which the view maps to
  `stayListState = 'failed'` and the plain notice
  (`FolioView.vue:686-700`, `:712-718`; `PrintView.vue:694-705`).
- E–F: occupied room numbers resolve through the existing
  `ListRoomsByState` (`app/src/stay-options.ts:81-103`); a failed
  room read keeps the stays pickable with the catalogue
  unavailable-room wording (`:105-111`).
- F–G: each in-house row's guest name comes from the existing
  `GetGuest` (`app/src/stay-options.ts:60-77`), and the option
  label composes `guest · room` through the existing
  `desk.today.name_detail` (`:133-141`).
- G–I: the options render in the select
  (`FolioView.vue:31-41`, `PrintView.vue:15-25`); the typed field
  stays directly below (`FolioView.vue:59-67`,
  `PrintView.vue:43-51`).
- I–J / I–K: the two controls are mutually exclusive
  (`FolioView.vue:891-903`, `PrintView.vue:1075-1086`), so exactly
  one identifier is held; the notice never blocks the typed path
  (`FolioView.vue:51-58`, `PrintView.vue:35-42`).
- J–L / K–L: the existing open, charge, and payment calls read the
  same `stayId` the typed path always sent
  (`FolioView.vue:870-877`, `:929-967`; `PrintView.vue:1016-1058`);
  no payload, contract, validation, print, or refusal shape moves.
- L–M: the existing folio reads and title context run unchanged
  (section 17.1 above).

Failure and rollback: an empty or failed list read is the
degradation path above — the notice shows and the typed stay-ID
field keeps the open action working. Rolling back the single PR
restores the text-input-only open step on both screens; no data
migration is owed because the change adds no stored value.

## 19. Rooms and rates management desk screen (Refs #590)

Build-ready flow detail for the T2 reader-visible change (issue
#590): one new desk route `/manage` reached from an eighth tab,
carrying three card groups that drive the existing rooms and rates
operations. This section supplies the architect-owned per-flow
implementation diagrams the spec gate requires — one diagram per
touched flow, happy path plus failure/rollback path — records the G2
and G6 decisions the gate routed to this role, and states the
technical no-change boundary. Scope, layout, the T2 UI contract and
`AC-MANAGE-1..11` live with `product-owner`
(`docs/product/rooms-rates-management.md`, `docs/design/RoomsRates.dc.md`;
D-22 and D-23); the FR/NFR delta lives with `business-analyst`
(`docs/requirements/mvp-requirements.md` [section 20](../requirements/mvp-requirements.md));
guard mapping lives with `qa-lead`. No subsystem, endpoint, contract,
schema, stored value, event, design token, or pricing semantic is
added, so no ADR is owed and the tier stays **T2** (section 19.8).

Intended tree deltas (files the section PRs create or touch; edge
traces cite this head plus the intended paths):

```text
app/src/views/ManageView.vue   new screen SFC: sections A/B/C, states, refusal path
app/src/router.ts              tenth route: /manage, name manage,
                               docTitleKey desk.shell.doc_title_manage
                               (route-block shape at :86-95, catch-all stays :96-99)
app/src/App.vue                NAV_ITEMS eighth tab after rooms (:261-268),
                               rendered by the shared nav (:125-145)
messages/en.json               desk.shell.nav_manage, desk.shell.doc_title_manage,
messages/vi.json               desk.manage.* — added per section PR, both locales
app/src/router.test.ts         9 -> 10 routes (:19-34), rewritten not deleted
app/src/shell-restyle.test.ts  8-tab EN/VI label arrays (:25-26) and tab position
app/src/shell-titles.test.ts   one title case for manage (:31-54)
app/e2e/design-facts.ts        app-only nav-tab allowance (schema section 8)
app/e2e/design-facts.spec.ts   expected-order comparison (:626-645) reads the allowance
app/src/views/ManageView.test.ts (new) per-section cases the qa-lead slice names
```

### 19.1 Flow A, happy path: one save writes one nightly row per night

The manager prices a room type across an inclusive date range; the
save is a client-side fan-out of the existing single-night write, not
a batch operation (`docs/requirements/mvp-requirements.md` FR-MGMT-7).

```mermaid
flowchart TD
    A[Manager picks type, types plan name, first night, last night, amount] --> B[Pre-send checks: type, plan, date order, at most 31 nights, whole dong amount 0 to 100 000 000]
    B -->|fails| B1[Plain field sentence naming the field, nothing sent]
    B -->|passes| C[Build inclusive night list on the hotel calendar day, amount to minor units]
    C --> D[Send UpsertRatePrice for the first pending night]
    D -->|200| E{More nights pending}
    E -->|yes| D
    E -->|no| F[Re-read visible grid: one QuotePrice per visible night]
    F --> G[Success line names the night count and the room type, grid shows stored rows]
```

Edge trace (every edge cites code):

- A–B: the controls are the section C row of the approved board
  (`docs/design/RoomsRates.dc.md` section 7.1); the 31-night cap and
  the whole-đồng bound are product decisions O-3 and the section 6
  write rules (`docs/product/rooms-rates-management.md`).
- B–B1: validation happens before any `apiFetch`, so an invalid range
  sends nothing (`FR-MGMT-7`).
- C–D: `UpsertRatePrice` carries `ratePlanName`, `roomTypeId`, the ISO
  `nightDate`, and integer `priceMinor`
  (`contracts/http/UpsertRatePrice.json`); the room type travels as
  the uuid from `ListRoomTypes` (`contracts/http/ListRoomTypes.json`),
  never the name, and money converts whole đồng to minor units on the
  `formatVnd` scale (`app/src/i18n/index.ts:165-171`).
- D–E: the write is single-night by contract; the store keys a row by
  plan, room type, and night and upserts on that key
  (`services/rates/internal/store/postgres.go:115-145`, `ON CONFLICT`
  at `:134-135`; in-memory `services/rates/internal/store/store.go:179-195`),
  so a per-night loop is safe to repeat.
- E–F: the read-back is the section C grid; it reads one night at a
  time through `QuotePrice` (`contracts/http/QuotePrice.json`), the G2
  decision in section 19.8.2.
- F–G: each `QuotePrice` reply carries the night's `priceMinor` in its
  `nights` array, which the grid renders in the desk money shape
  (`app/src/views/BookView.vue:626` is the existing formatter call
  site).

### 19.2 Flow A, failure and rollback: partial save, resume, plan creation

A save stops at the first failed night. Written nights stay written,
and the resume action starts at the first unsaved night — never from
the start (`FR-MGMT-10`).

```mermaid
flowchart TD
    A[UpsertRatePrice for night i fails] --> B[Classify the refusal]
    B -->|404 unknown plan: details carries ratePlanName and no reason| C[Stop the loop]
    B -->|other refusal or transport failure| D[Stop the loop]
    C --> E[Plan-missing state: saved of total, first unsaved night, explicit create action]
    E -->|manager chooses create| F[Send UpsertRatePlan with the name only]
    F -->|200| G[Retry the nights still pending, starting at the first unsaved night]
    F -->|fails| H[Plain sentence, nothing retried, form keeps its values]
    E -->|manager declines| I[No plan created, no further night written]
    D --> J[Partial state: saved of total, first unsaved night, resume action]
    J -->|manager resumes| G
    A -->|click replayed while in flight| K[No-op: save and read controls are disabled]
    G --> L[Flow A happy path read-back and success line]
```

Edge trace:

- A–B: the unknown-plan refusal is `NOT_FOUND` with
  `details.ratePlanName` and no `details.reason`
  (`services/rates/internal/store/store.go:188-191`; Postgres
  `services/rates/internal/store/postgres.go:123-126`). The two quote
  reasons are a different shape (`details.reason`), which is what
  keeps this classification unambiguous (section 19.8.2).
- B–E / B–J: already-written nights are in the store, so the screen
  reports the true saved count instead of claiming the whole range
  saved. Nights are written in date order, so "first unsaved night"
  is the failed index and resume is `i` onward.
- E–F: `UpsertRatePlan` carries the name only — no `description`, no
  `defaultUnits` (`contracts/http/UpsertRatePlan.json`) — because a
  name conflict overwrites the stored description
  (`services/rates/internal/store/postgres.go:92-95`); the screen
  therefore never sends it as a precaution and never twice for a plan
  that exists (owner decision O-4).
- F–G: the retry re-sends only the pending nights; a night that was
  actually written before the refusal is not resent, and a resent
  night is idempotent through the upsert key (`:134-135`).
- A–K: the in-flight state disables save and read, so a replayed click
  starts no second round (`FR-MGMT-7`).
- Rollback: none is owed. There is no delete operation for prices
  (G4), already-written rows stay valid, and the table records the
  screen's real end state (saved of total) instead of an implied
  all-or-nothing write. Reverting the prices PR removes the screen;
  the rows it wrote remain valid because they are ordinary
  `UpsertRatePrice` rows (`contracts/http/UpsertRatePrice.json`).

### 19.3 Flow B, happy path: move a room to another floor with read-back

The row save and the list reload are the existing `UpsertRoom` and
`ListRoomsByState` pair; nothing about the room's state moves
(FR-MGMT-5).

```mermaid
flowchart TD
    A[Manager edits a room row: floor text and type select] --> B[Build the payload: number, type name, actor, and floor only when the field is non-blank]
    B --> C[Send UpsertRoom, keyed by room number]
    C -->|200| D[Re-read ListRoomTypes and the five ListRoomsByState reads]
    D --> E[Merge by roomId, resolve type names by id]
    E --> F[Group by floor label, plus a no-floor group]
    F --> G[Room renders under its new floor, success line names the number]
```

Edge trace:

- A–B: the row shape is the approved board's floor-grouped list
  (`docs/design/RoomsRates.dc.md` section 6.2); a blank floor field
  omits the member entirely, the same rule the wizard follows
  (`app/src/views/OnboardingView.vue:928-933`, FR-MGMT-4).
- B–C: `UpsertRoom` requires `number`, `roomType`, `actor` and takes
  an optional `floor` (`contracts/http/UpsertRoom.json`); it is keyed
  by room number, so an existing number is an update
  (`services/rooms/src/store.ts:237-262`; Postgres
  `services/rooms/src/pgstore.ts:194-225`).
- C–D: an update keeps the stored state (`state: existing?.state ??
  "vacant-inspected"`, `services/rooms/src/store.ts:259`) and keeps
  the stored floor when the member is absent
  (`services/rooms/src/store.ts:246`; `COALESCE($3, floor)` at
  `services/rooms/src/pgstore.ts:213`). A setup write never
  transitions a room.
- D–E: five state reads are merged by `roomId`
  (`contracts/http/ListRoomsByState.json`); type names resolve through
  the shared `ListRoomTypes` read exactly as the Rooms map does
  (`app/src/views/RoomsView.vue:341-343`, `:604-613`).
- E–F: the grouping rule is the Rooms map's existing one — floor
  labels ordered, rooms without a floor in the no-floor group
  (`app/src/views/RoomsView.vue:461-495`), so an empty `floor` never
  drops a room.
- F–G: `ListRoomsByState` omits `floor` for a room without one
  (`services/rooms/src/server.ts:112-124`), which is what puts the
  room in the no-floor group until it is given a floor.

### 19.4 Flow B, failure: one unreadable state, an unknown type, a blank floor

```mermaid
flowchart TD
    A[Row save or list load] --> B{Outcome}
    B -->|UpsertRoom 404 unknown room type| C[Plain sentence: the type could not be found; the list is re-read, no state changes]
    B -->|one ListRoomsByState read fails| D[That state's group renders unavailable with a plain sentence and a retry]
    B -->|other reads succeed| E[Their groups render normally, rooms deduplicated by roomId]
    B -->|floor field blank| F[No floor member sent, stored floor kept, row keeps the current floor]
    C --> G[No room is dropped and no state is invented]
    D --> E
```

Edge trace:

- A–C: an unknown room type is refused before any write
  (`resolveRoomType` → `NOT_FOUND`, `services/rooms/src/store.ts:203-212`;
  contract `contracts/http/UpsertRoom.json`).
- A–D: the five reads are independent, so a failed one degrades only
  its own group (`FR-MGMT-5`); the merge is by `roomId` and a room
  appears once.
- A–F: the no-clear-floor rule (G5, section 19.8.5) is enforced at the
  payload: an empty string would be stored as an empty label
  (`services/rooms/src/pgstore.ts:198`, `:213`) and then omitted from
  inventory rows, so the screen never sends one.
- Rollback: none — `UpsertRoom` is a single guarded upsert and the
  read-back is a read; reverting the rooms PR removes the section and
  leaves every stored floor and state as the operation left it.

### 19.5 Flow C, happy path: create or edit a room type

```mermaid
flowchart TD
    A[Section A reads ListRoomTypes] --> B{Create or edit}
    B -->|create| C[Name, optional guests 1 to 20, optional bed type]
    B -->|edit| D[Row action pre-fills the card, name read-only]
    C --> E[Pre-send validation: name required, guest count in range]
    D --> E
    E -->|passes| F[Send UpsertRoomType with name, actor, and only the filled fields]
    F -->|200| G[Card returns to create state, list re-reads, saved row shows the new values]
    G --> H[Success line names the type; Book screen lists the same ListRoomTypes result]
```

Edge trace:

- A–B: the list read is `ListRoomTypes`
  (`contracts/http/ListRoomTypes.json`), the shared read the Book
  screen already uses, which is why a type created or edited here is
  quotable there with no further step (`FR-MGMT-2`).
- B–C: the create card carries name, capacity, bed type (approved
  board section 5.2; `FR-MGMT-3`).
- B–D: the name is read-only while editing because the operation is
  keyed by name (`services/rooms/src/store.ts:217-236`; Postgres
  `services/rooms/src/pgstore.ts:138-172`) — G1, section 19.8.1.
- E–F: `UpsertRoomType` requires `name` and `actor` and takes optional
  `capacity`, `bedType`, `features`
  (`contracts/http/UpsertRoomType.json`). The screen never sends
  `features`, so an edit preserves the stored object
  (`services/rooms/src/pgstore.ts:154-158`; in-memory
  `services/rooms/src/store.ts:226-229`).
- F–G: the contract answers the persisted row
  (`id`, `name`, `capacity`, `bedType`, `features`), so the screen can
  show the stored values instead of the typed ones.

### 19.6 Flow C, failure: invalid input, an existing name, a failed write

```mermaid
flowchart TD
    A[Section A save] --> B{Outcome}
    B -->|blank name or guests outside 1 to 20| C[Plain field sentence, nothing sent]
    B -->|name already exists in create mode| D[The operation updates that type: no duplicate row, the re-read shows one row]
    B -->|service refuses or transport fails| E[Plain sentence, form keeps its values, list unchanged]
    B -->|200| F[Card resets and the re-read shows the stored row]
    C --> G[Nothing is written]
    D --> F
```

Edge trace:

- A–C: the type name is the operation key, so validation happens
  before the call; the contract's only capacity limit is a minimum of
  1 (`contracts/http/UpsertRoomType.json`) and the `1..20` bound is
  the form's sanity range (`FR-MGMT-3`).
- A–D: there is no duplicate-name refusal on `UpsertRoomType`; a
  create whose name already exists is an update
  (`services/rooms/src/store.ts:222-225`). The screen states nothing
  it cannot know and the re-read shows one row, not two. This is the
  G1 constraint seen from the create side, recorded rather than
  papered over.
- A–E: any other refusal renders one plain sentence
  (`FR-MGMT-12`); a `401` follows the shell expiry path instead
  (section 19.7).
- Rollback: none — the operation is a single guarded upsert; reverting
  the room-types PR removes the section and leaves stored types as the
  operation left them.

### 19.7 Flow D: the refusal path for a non-manager role

The gate is the Admin console's cosmetic pattern: the signed-in role
decides what renders, and no role check is claimed at the operations
(G6, section 19.8.6).

```mermaid
flowchart TD
    A[Signed-in session: token, display name, role] --> B[Screen computes canManage from the role]
    B -->|owner or manager| C[Full screen: lists and actions enabled]
    B -->|front-desk| D[Lists render read-only, notice states only the owner or a manager can change rooms and prices]
    D --> E[Create and save actions disabled; a triggered write sends nothing]
    C --> F{Write reply}
    F -->|200| G[Normal success path]
    F -->|401 UNAUTHENTICATED| H[Existing shell expiry path: clear session, return to the gate]
    F -->|other refusal| I[Same plain refusal sentence, no envelope code, field name, or status number]
```

Edge trace:

- A–B: the role is carried by the shared session store
  (`app/src/stores/session.ts:50-75`, persisted beside the token); the
  cosmetic precedent is the Admin console
  (`app/src/views/AdminView.vue:482`).
- B–D / B–E: the read-only render and disabled actions are the product
  spec's refusal path (`docs/product/rooms-rates-management.md`
  section 8; FR-MGMT-11); the guard asserts zero write calls on that
  path, which is the Admin console's existing proof
  (`app/src/views/AdminView.test.ts:487-505`).
- F–H: `apiFetch` owns the single 401 path — expire the session and
  return to the gate (`app/src/api/client.ts:96-110`, `:143`).
- F–I: every other envelope is mapped to catalogue wording at the call
  site, never rendered (`app/src/api/client.ts:186-192`); because the
  rooms and rates operations check the token and no role today (G6),
  this mapping is defensive — it does not claim a server-side refusal
  that does not exist.
- Rollback: none — the refusal path is render-state only and adds no
  stored value or permission.

### 19.8 Decisions routed to this role (G1–G6)

The product spec carries these as gaps for `architect` to confirm or
convert (`docs/product/rooms-rates-management.md` section 14). Each
call below is binding for the implementation PRs; changing one needs a
new owner decision on #590.

**19.8.1 G1 — no rename; confirmed.** `UpsertRoomType` is keyed by
name with no id field (`contracts/http/UpsertRoomType.json`;
`services/rooms/src/store.ts:217-236`), so a rename would create a
second type. The screen locks the name while editing and the create
side shows the operation's real behaviour (section 19.6). A rename
operation is a separate product decision, not part of this change.

**19.8.2 G2 — no list reads for plans or prices; deferred as a
follow-up, keeping the change at T2.** The screen ships with:

- Rate plans as a free-text name created only through the explicit
  action on the first unknown-plan refusal (O-4). No `ListRatePlans`
  is added, and none is required before a save.
- Prices read one night at a time through `QuotePrice` with the plan
  named explicitly, `arrivalDate` = the night and `departureDate` =
  the night plus one day (`contracts/http/QuotePrice.json`), one call
  per visible night and none for nights off the paged window. The
  existing `noRateReason` classifier (`app/src/views/BookView.vue:518-524`)
  is the precedent for reading `details.reason`.

Why per night and not one multi-night quote: `QuotePrice` does return
a `nights` array, so a fully priced range would come back in one call,
but a single unpriced night fails the whole quote
(`services/rates/internal/store/store.go:265-274`) and the caller
cannot then show the other nights — which is exactly the grid's job
(`FR-MGMT-6`, `FR-MGMT-9`). One night per call keeps every column's
state independent: stored price, `no_rate_price`, `no_rate_plan`, plan
missing, or could-not-read. Cost bound: at most seven `QuotePrice`
calls per visible page, sequentially or in a small bounded batch, no
polling (`NFR-PERF-1` statement in requirements section 20.4).

`ListRatePrices` and `ListRatePlans` are additive read surfaces. Adding
either one now is a new operation plus contract, contract fixtures, and
an ADR/HLD delta — that is T3, so it is **not** part of this change.
When an owner request opens it, the grid swaps to one aggregate read
with no product change (the no-price, plan-missing, and per-night
states stay as specified). Until then, no document on this change may
promise either operation.

**19.8.3 G3 — rooms are listed by state; confirmed.** Five
`ListRoomsByState` reads per load, merged by `roomId`, the same shape
the Rooms map uses (`app/src/views/RoomsView.vue:461-495`). No
list-all-rooms operation is added.

**19.8.4 G4 — no deletes; confirmed.** No delete operation exists for
types, rooms, plans, or prices, so the screen offers none. An owner
request for deletion is a separate product and contract decision.

**19.8.5 G5 — no clear-floor action; confirmed.** An absent `floor`
member keeps the stored value (`services/rooms/src/pgstore.ts:213`;
`services/rooms/src/store.ts:246`), while an empty string is stored as
an empty label and then omitted from inventory rows
(`services/rooms/src/server.ts:112-124`). v1 therefore only moves a
room between non-blank floors; clearing a floor would need an explicit
operation and is out of scope.

**19.8.6 G6 — client-side role gate only; confirmed, server-side
enforcement deferred.** The refusal is a product-surface rule on
token-only operations: the role comes from the session store and
decides rendering, not permissions (`NFR-SEC-1` unchanged; threat
model unchanged). The screen and its specs must not claim
server-side role enforcement. When an owner request opens the
enforcement slice it is T3 (permissions/authorisation): ADR, HLD
delta, threat-model delta, and per-operation policy on the
`authed(operation, …)` seam the rates handler already threads
(`services/rates/internal/handler/handler.go:98-117`).

### 19.9 Technical no-change note

- **Route, nav, and shell.** One route is added (`/manage`, name
  `manage`) after the rooms route, and one tab
  (`desk.shell.nav_manage`) after `Rooms` in `NAV_ITEMS`
  (`app/src/App.vue:261-268`), rendered by the unchanged shared nav
  (`:125-145`). The catch-all placeholder, the sign-in gate, the
  session disclosure, the locale pill, and the print routes keep their
  behaviour; the shell's shrink rule still holds with eight tabs
  because the brand stays the only shrinkable item. Existing guards
  are rewritten, never deleted: route count 9 → 10
  (`app/src/router.test.ts:19-34`), the EN/VI tab arrays
  (`app/src/shell-restyle.test.ts:25-26`), and one title case
  (`app/src/shell-titles.test.ts:31-54`).
- **Design-facts contract delta.** The seven owner `.dc.html` boards
  draw seven tabs and must not be edited (`docs/design/README.md`
  rules), so the shared-nav comparison gains a documented app-only tab
  allowance: `docs/technical/desk-ui-fact-schema.md` section 8, with
  `manage` as its only entry (`Quản lý` / `Manage`, design source
  `docs/design/RoomsRates.dc.md`). No fact field is added or retyped,
  so `schemaVersion` stays 1; the assertion sites that read the
  expected order are `app/e2e/design-facts.spec.ts:626-645` and the
  order comparison in `app/e2e/design-facts.ts:964-971`.
- **Operations and contracts.** Seven existing operations, no new
  operation, field, error code, state value, event, or schema change:
  `ListRoomTypes`, `UpsertRoomType`, `UpsertRoom`,
  `ListRoomsByState` (rooms); `UpsertRatePlan`, `UpsertRatePrice`,
  `QuotePrice` (rates). `UpsertRatePrice` takes the room-type uuid, not
  the name, and the rates contracts carry no `actor`; that write is
  attributed to the service, unchanged by this screen (the
  audit-attribution gap that requirements section 20.4 records stays a
  gap).
- **Schema, ERD, state machine.** Unchanged: no table, column, index,
  state, or transition is added. The price row key
  (`rate_plan_id`, `room_type_id`, `night_date`) already exists
  (`services/rates/internal/store/postgres.go:134-135`).
- **Tokens and components.** Zero new design tokens;
  `app/src/theme/tokens.ts` is untouched. Cards, rows, buttons, inputs,
  selects, chips, and the app-locale date picker reuse the existing
  patterns under the PrimeVue-as-logic-carrier rule; the `44px` target
  and the label-above-input pattern hold (product UI contract, section
  10).
- **Localisation.** This change adds no catalogue key; each section PR
  adds only its own keys in both locales and keeps
  `script/catalogue-coverage-check.sh` green. The one shared phrase,
  "not open for booking", is reused, not re-worded
  (`messages/en.json:451-452`, `messages/vi.json:451-452`).
- **Performance and offline.** Entry reads at most one `ListRoomTypes`
  plus five `ListRoomsByState`; a price grid page reads at most seven
  single-night quotes; one save writes at most 31 rows sequentially.
  Nothing polls and no write is queued: a failed read renders the plain
  read-error state with a retry, and a failed write stays visible
  (`NFR-AVL-1`, `NFR-SHL-3`).
- **Rollback.** Revert the four section PRs (entry and refusal, room
  types, rooms and floors, nightly prices). No migration is owed: the
  screen writes through existing operations only, so every type, room,
  floor, plan, and price row it wrote stays valid after the revert, and
  no stored value was introduced by the UI.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-888

## 20. Desk check-out posts the stay room charge (Refs #600)

Tier T2 (desk-screen behaviour change; no new subsystem, no schema or
data-model change, no contract semantics change, no new route). This
section records the architect-owned flow detail the #600 acceptance
criteria ask for: the chosen posting point and its per-flow diagram.
Scope, acceptance criteria, the FR/NFR delta, and the guard mapping are
the sibling handoffs (`product-owner`, `business-analyst`, `qa-lead`);
this section decides only where the charge posts and how the flow
fails safe.

**Decision — the desk check-out review posts the charge.** The nightly
room charge for a stay the desk checked in is posted by the desk
check-out itself, at its review step, before the folio gate reads the
balance. Not a nightly job (the repo has no scheduler; adding one is a
T3 concern), and not the server-side close (the close stays a desk
orchestration, the same shape as the #588 gate: Billing is told nothing
the desk did not read). The review is on the only route to the close
(`checkoutCtx` gates the Check out button and the dialog confirm), so a
close always presents a folio that carries the room it paid for, and
the existing `BR-17`/`FR-BIL-7` gate then refuses an unpaid close
instead of passing a zero balance the desk never charged.

**Posting inputs.** The stay's booking, resolved through
`ReservationService.QueryCalendar` by the `stayId` the calendar links
(live stay rows carry no booking reference — the #349 pattern), then
`ReservationService.GetReservation` for the frozen quoted total
(`priceBasis.totalMinor`, `FR-RTE-5`). Rates repricing is out of scope:
the desk posts the quote the stay was booked at. Exactly one
`nightly-room-charge` line per stay, posted with the idempotency key
`room-charge:<stayId>`; a folio that already carries a
`nightly-room-charge` line (posted from the Folio screen or by the API
desk loop) is never charged twice; a zero quoted total posts nothing.
A stay whose booking cannot be resolved refuses the review with
`desk.stay.refused_room_charge` rather than closing uncharged.

### 20.1 Review flowchart (happy path plus failure/rollback)

```mermaid
flowchart TD
    A[Staff picks a departing stay and clicks Review folio] --> B[GetFolioBalance]
    B --> C{Folio already carries a nightly-room-charge?}
    C -->|yes| G[Review the read balance and approval]
    C -->|no| D[QueryCalendar by the stay actual arrival day, then GetReservation]
    D --> E{Booking resolved and quoted total known?}
    E -->|no| R[Plain refusal: the room charge could not be posted; no close route exists]
    E -->|yes, total zero| G
    E -->|yes| F[PostCharge nightly-room-charge, amount = frozen quoted total, idempotencyKey room-charge:stayId]
    F -->|refused or failed| R
    F -->|ok| B2[GetFolioBalance again]
    B2 --> G
    G --> H{Balance zero?}
    H -->|yes| I[Check-out clear; the close commits only for this settled folio]
    H -->|no| J{Provenanced recorded approval?}
    J -->|yes| K[Approved exception shown; the close commits]
    J -->|no| L[Open-balance refusal; approval form opens, no close]
```

Edge trace (every edge cites code; `StayView` paths are relative to
`app/src/views/`):

- A–B: the review reads the folio before anything else
  (`onReview`, `StayView.vue:1361`; read helper `:1382-1386`,
  first read `:1387`).
- B–C: the read's charge lines decide whether the room charge is
  already posted (`folioCarriesRoomCharge`, `StayView.vue:860-862`;
  `contracts/http/GetFolioBalance.json` types the `charges` array).
- C–G: a folio that already carries a `nightly-room-charge` line is
  never charged twice — the Folio screen and the API desk loop
  (`script/e2e-desk-loop.sh:365`) post through the same operation.
- C–D: the booking is resolved by the stay the calendar links
  (`resolveStayRoomCharge`, `StayView.vue:834-855`: `QueryCalendar`
  from the stay's actual arrival day (`:837-844`) to tomorrow
  (`nextDay`, `:474-480`), matched on `stayId` (`:845`), then
  `GetReservation` (`:849-852`)). The `stayId` link is emitted by the reservations
  handler (`services/reservations/internal/handler/handler.go:316`) and
  declared in `contracts/http/QueryCalendar.json`.
- D–E: a booking that does not resolve, or a quote that is not a
  non-negative integer, returns `null` (`StayView.vue:846-854`).
- E–R: the null path refuses the review with the folio line and
  reference details left cleared, and no check-out context, so the
  Check out button never renders (`StayView.vue:1393-1398`; wording
  `desk.stay.refused_room_charge`, `messages/en.json`).
- E–G: a zero quoted total posts nothing and the review proceeds on
  the read folio (`StayView.vue:1399`).
- E–F: the charge posts as one `nightly-room-charge` line for the
  frozen quoted total, named for the room the stay held, with the
  per-stay idempotency key (`StayView.vue:1399-1413`;
  `contracts/http/PostCharge.json`; Billing derives tax/fee per
  `BR-25` and moves the balance, `BillingService.postCharge`).
- F–R: a refused or failed `PostCharge` surfaces as the plain panel
  error with no check-out context (`onReview` catch,
  `StayView.vue:1460-1468`), so a charge that did not land never reads
  as reviewed.
- F–B2–G: the review re-reads the folio so the balance it shows
  includes the charge just posted (`StayView.vue:1414`).
- G–H–I: zero balance clears the review
  (`desk.stay.balance_zero`, `StayView.vue:1433-1439`); the close
  re-reads the folio on the confirm route and carries that fresh
  balance and any approval (`onCheckOut`, `StayView.vue:1538`,
  fresh read `:1556-1563`), so `AC-DSK-18` still governs.
- G–J–K–L: the open-balance branches are the #588 gate unchanged
  (`StayView.vue:1440-1459`; `canCheckOut` `:668-673`; every route to
  the close re-reads).

Failure/rollback:

```mermaid
flowchart TD
    P[Booking unresolved for the stay] --> Q[Review refused in plain words; no PostCharge, no close route]
    S[PostCharge refused or transport failure] --> T[Plain panel error; no check-out context, staff retries]
    U[Folio already carries the room charge] --> V[No second post; the review reads the stored lines]
    W[Rollback: revert this single PR] --> X[The desk stops posting; folio lines already written stay valid, no migration]
```

Edge trace:

- P–Q: the refusal names the charge as the blocker and clears the
  review state (`StayView.vue:1393-1398`), and the guard pins it
  (`app/src/views/StayView.test.ts` — "refuses the review when the
  stay booking cannot be resolved for its room charge").
- S–T: writes precede no lock-in — a failed `PostCharge` leaves
  `checkoutCtx` empty, so no close route exists until a review
  succeeds (`onReview` catch); the idempotency key makes the retry a
  replay, not a second line.
- U–V: the existing-line guard is pinned by
  `app/src/views/StayView.test.ts` — "leaves a folio that already
  carries a room charge untouched".
- W–X: the change writes through the existing `PostCharge` operation
  only, so reverting it stops new postings without invalidating the
  lines already stored (rollback note in the issue).

## 21. Server-side check-out gate and approval provenance (Refs #601)

Tier T3 (architectural: the check-out enforcement boundary moves from
the desk client into Stay and adds one synchronous module-to-module
read; no schema or data-model change; the contract change is additive
only). ADR-0005 (`docs/architecture/decisions/adr-0005-server-side-checkout-gate.md`,
proposed) records the decision. The finding this closes is the #588
lab record's symptom 2(d) "Server trust"
(`docs/testing/evidence/588/README.md`). Product acceptance criteria,
the FR/NFR delta, and the guard traceability are sibling handoffs
(`product-owner`, `business-analyst`, `qa-lead`); `BR-17`,
`FR-CKO-4`, `FR-CKO-5`, and `AC-DSK-18` already state the rule and the
desk behaviour, so this section records only the architect-owned delta.

### 21.1 Which service enforces what

| Fact | Authority | Enforced where | May the client assert it? |
|---|---|---|---|
| Folio balance | Billing (`billing.folios.balance_minor`) | Billing writes; Stay re-reads at the close | No — advisory field, ignored |
| Approval record (who, role, when) | Billing (`billing.folios.open_balance_approval`) | Billing refuses an out-of-set role and stamps the time at write; Stay re-validates on read | No — advisory field, ignored |
| Fixed role set | Requirements section 3.2 (`owner`, `manager`, `front-desk`) | Code constant in Billing and Stay; never config | No |
| Which of the three may approve; whether approval is needed | Hotel open-balance rule, requirements section 3.1 | Not enforced yet (config fan-out slice) | No |
| The stay's state transition | Stay (`stay.stays.state`) | Stay conditional write | No |
| Which stay is closing | Client chooses `stayId`; Stay validates it exists | Stay | Yes (`stayId`) |
| Which folio is presented as invoice | Billing returns the stay's folio; Stay binds the presented `folioId` to it | Stay | Yes (`folioId`), must match |
| Actual departure | Client | Stay | Yes (`actualDeparture`) |
| Idempotency key | Client | Stay | Yes (`idempotencyKey`) |
| Session actor | Admin session token | Body `actor` today; token-bound validation is residual risk R6 | Yes (`actor`), today |

### 21.2 Gate algorithm (target)

1. Validate `stayId` / `folioId` UUIDs and `actor` (unchanged,
   `services/stay/src/store.ts:261-264`).
2. Re-read the folio: `POST {BILLING_BASE_URL}/v1/billing/GetFolioBalance`
   with `{stayId, actor}` and the caller's Bearer token forwarded,
   5-second timeout. `BILLING_BASE_URL` defaults to
   `http://billing:8087` (compose service `billing`, `deploy/compose.yaml:113`)
   and is wired on the `stay` service (`deploy/compose.yaml:77`) the way
   Reservations wires `RATES_BASE_URL` (`deploy/compose.yaml:46`).
3. Fail closed on an unread folio: transport error, timeout, 5xx, or an
   unwired client -> `UPSTREAM_UNAVAILABLE` 503
   `{upstream: "billing", operation: "GetFolioBalance"}`, stay in house.
   A 4xx provider envelope is surfaced unchanged (a rejected session
   stays `UNAUTHENTICATED`).
4. Bind the folio: the returned `folioId` must equal the request's
   `folioId`, else `CONFLICT` 409 `{folioId, actualFolioId}`.
5. Use the returned `balanceMinor`. A zero balance passes.
6. A non-zero balance needs the returned `openBalanceApproval` to be a
   provenanced approval: an object with a non-blank string `approvedBy`,
   a `role` in the fixed three (`owner`, `manager`, `front-desk`), and a
   non-blank, parseable ISO-8601 `approvedAt`. Anything else — absent,
   free-form, incomplete, or out-of-set — is refused with
   `SETTLEMENT_REQUIRED` 409 `{folioId, reason}` where `reason` is
   `no_approval` or `approval_incomplete`, and the stay remains in
   house.
7. Ignore the request's `folioBalanceMinor` and `openBalanceApproval`
   entirely (no shape validation, no comparison): the server value is
   the decision.
8. Keep the existing order — gate before the idempotency replay — so
   every close route is gated; a replay still returns the stored close
   after the gate passes. Then the unchanged conditional
   `in-house -> closed` flip and outbox event.

Billing's write-side delta: `RecordOpenBalanceApproval` keeps the
non-blank `approvedBy` check, refuses a `role` outside the fixed three
with `VALIDATION_FAILED` naming `role`, keeps stamping `approvedAt`
server-side (`service/BillingService.java:302-313`), and keeps recording
the session actor as the audit `updated_by`
(`repo/BillingRepository.java:143-146`).

### 21.3 Happy path (settled or provenanced close)

```mermaid
flowchart TD
    A[Bearer token present, body parsed] --> B[Validate stayId folioId actor]
    B --> C[GetFolioBalance stayId with the caller token]
    C -->|read ok| D{Returned folioId equals presented folioId?}
    D -->|yes| E{balanceMinor zero?}
    E -->|yes| H[Gate passes]
    E -->|no| F{Approval has identity, role in the fixed three, recorded time?}
    F -->|yes| H
    H --> I[Conditional in-house to closed flip]
    I --> J[200 closed with invoiceRef]
```

Edge trace:

- A–B: Bearer presence at the transport (`services/stay/src/server.ts:110-112`);
  UUID and actor checks (`services/stay/src/store.ts:261-264` via
  `requireUuid`/`requireString` at :39-51).
- B–C: the gate read (target `services/stay/src/billing.ts`, injected
  into `StayStore`; pattern
  `services/reservations/internal/pricing/client.go:48-90` — POST,
  Bearer forward at :57-59, 5 s timeout at :33).
- C–D: `GetFolioBalance` returns `folioId`, `balanceMinor`,
  `openBalanceApproval` (`contracts/http/GetFolioBalance.json`;
  `services/billing/.../BillingService.java:120-124`).
- D–E: the presented invoice reference must be the folio the balance
  came from (one folio per stay, BR-21).
- E–H: a zero balance passes (BR-17).
- F–H: provenance check on the read object (BR-17; target helper
  alongside `checkFolioGate`, `services/stay/src/store.ts:148-168`).
- H–I–J: unchanged conditional flip, outbox event, and response
  (`services/stay/src/store.ts:272-293`; `src/server.ts:131-135`).

### 21.4 Failure and rollback paths

```mermaid
flowchart TD
    A[Gate read GetFolioBalance] -->|unreachable, timeout, 5xx, unwired| U[503 UPSTREAM_UNAVAILABLE, stay in house]
    A -->|4xx envelope| P[Surface the provider refusal unchanged]
    A -->|ok| B{Folio matches?}
    B -->|no| K[409 CONFLICT naming both folios, stay in house]
    B -->|yes| C{Balance zero?}
    C -->|no, no approval| S[409 SETTLEMENT_REQUIRED, reason no_approval]
    C -->|no, incomplete or out-of-set approval| T[409 SETTLEMENT_REQUIRED, reason approval_incomplete]
    C -->|no, provenanced| G[Gate passes, close commits]
    S --> X[Stay remains in house; no state flip, no event]
    T --> X
    U --> X
    K --> X
```

Edge trace:

- A–U: fail closed on an unread folio (D4 of ADR-0005; the
  Reservations -> Rates precedent returns the same code,
  `services/reservations/internal/pricing/client.go:217-224`). The stay
  remains in house because the gate precedes the state read.
- A–P: a provider refusal keeps its code and details so the desk acts
  on the same envelope (for example `UNAUTHENTICATED`).
- B–K: presented folio is not the stay's current folio.
- C–S/T: `SETTLEMENT_REQUIRED` is the only refusal for an unpaid close,
  whether the approval is missing or malformed (BR-17, `FR-CKO-5`).
- X: no state flip, no `stay.checked-out` event, no idempotency record
  (`services/stay/src/store.ts:272-292` is only reached after the gate).

Rollback: revert the single implementation PR. The desk keeps the #588
client-side gate, the additive contract fields stay valid for the desk
build that still sends them, and no data migration exists in either
direction.

### 21.5 Contract delta

| File | Change | Version effect |
|---|---|---|
| `contracts/http/CheckOut.json` | `folioBalanceMinor` required -> optional and advisory ("ignored; the server re-reads the folio"); `openBalanceApproval` advisory ("ignored; provenance is read from Billing"); errors add `CONFLICT` (folio mismatch) and `UPSTREAM_UNAVAILABLE` (Billing unreadable) | minor (1.0 -> 1.1; relaxed requirement plus new error codes, ADR-0004 D1) |
| `contracts/http/GetFolioBalance.json` | unchanged shape; now also consumed server-side by Stay (C7) | none |
| `contracts/errors/envelope.json` | add `UPSTREAM_UNAVAILABLE` to the enum and `503` to `statusMapping` (already emitted by Reservations; the omission was drift) | minor |
| `contracts/openapi.yaml` + `frontend/docs/openapi.yaml` mirror | mirror the `CheckOut` delta byte-identically (`script/openapi-route-check.sh`) | minor |

No schema, table, migration, or event change. The desk build that still
sends the two advisory fields is unaffected.

### 21.6 Verification plan

Stay service guards (the implementation PR creates them; the existing
check-out block is `services/stay/src/server.test.ts:128-238` and the
Postgres parity block at `:378-460`):

- **Forged balance low** — client sends `folioBalanceMinor: 0` while
  Billing reads `6000` with no approval: 409 `SETTLEMENT_REQUIRED`, stay
  in house, no `stay.checked-out` event.
- **Forged balance high** — client sends `6000` while Billing reads `0`:
  200 closed, proving the client claim is ignored in both directions.
- **Forged approval** — client sends a well-formed approval object while
  Billing holds none: 409 `SETTLEMENT_REQUIRED`.
- **Incomplete approval** — Billing's record has no `approvedBy`, no
  `role`, or no `approvedAt`: 409 `SETTLEMENT_REQUIRED`
  (`approval_incomplete`).
- **Out-of-set role** — Billing's record carries `night-auditor`: 409
  `SETTLEMENT_REQUIRED`.
- **Free-form note** — a string or non-object approval: 409
  `SETTLEMENT_REQUIRED`.
- **Provenanced approval** — identity + `owner`/`manager`/`front-desk` +
  recorded time: 200 closed.
- **Folio mismatch** — Billing returns a different `folioId`: 409
  `CONFLICT`, stay in house.
- **Billing unreachable / timeout / unwired client** — 503
  `UPSTREAM_UNAVAILABLE`, stay in house.
- **Replay** — the same `idempotencyKey` returns the original close and
  the gate is evaluated before the replay (documented order).

Billing guards (unit, no Spring context): an out-of-set `role` returns
400 `VALIDATION_FAILED` naming `role`; `approvedAt` is stamped
server-side and a body-supplied `approvedAt` is ignored.

Desk guards stay green unchanged: `app/src/views/StayView.test.ts`
(#588 gate, approval, role select), `app/e2e/stay.spec.ts`, and the
`CheckOut` step of `script/e2e-desk-loop.sh`, tracing to `AC-DSK-18`,
`FR-CKO-4`, and `FR-CKO-5`.

Stack gates: `cd services/stay && npm ci && npm run build && npm test &&
npm run lint`; `cd services/billing && mvn verify`;
`script/contract-check.sh`; `script/openapi-route-check.sh`;
`script/markdown-link-check.sh`. The qa-lead traceability row for #601
is a sibling handoff and must cite the guards above by `file:line` at
the merged head.

### 21.7 Residual risks

- **R5 — a charge races the close.** The balance is read, then the stay
  flips; a charge that lands in between is not seen. Billing has no
  conditional close operation (`RequestCheckoutGate` stays deferred,
  integration F4) and does not call `GetStayRef` today, so a post-close
  charge is a separate BR-18 gap. Mitigation: read immediately before
  the flip; the #600 review-step charge posting narrows the window;
  single-desk, single-property scale.
- **R6 — the actor is asserted, not token-bound.** `actor` still travels
  in the body until HMAC token validation lands
  (`docs/technical/security-threat-model.md` section 4). Out of scope
  here; recorded so the gate's audit trail is read for what it is.
- **R7 — offline-first does not cover the gate.** Billing unreachable
  means check-out refuses (fail closed). Accepted for a money path; an
  availability alert, not a cached value, is the mitigation
  (`NFR-AVL-1` does not extend to an unverified balance).

## 22. Departure completes the booking and releases availability (Refs #646)

Tier **T2 confirmed** (behaviour change inside existing module
boundaries: one additive provider operation and one additive response
field; no new subsystem, no lifecycle state, no data-model change, no
schema, no migration, no desk flow change). The owner-reported defect
(manual QA 2026-11-10) is the missing terminal effect of check-out on
the booking: the room half already works (`ReleaseRoom` ->
`vacant-dirty`, housekeeping -> inspected, assignment offers inspected
only), and the availability guards already ignore everything except
`confirmed` / `checked-in`; nothing ever wrote the terminal `closed`
state. This section records the architect-owned delta: the lifecycle
shape, the state diagram (maintained in
`docs/architecture/state-machine.md` section 1.1), the per-flow
implementation diagrams (22.3, 22.4), the additive contract delta
(22.5), and the verification plan (22.6). Acceptance criteria, FR/NFR
wording, guard mapping, and the operational note for already-stranded
rows are sibling handoffs.

Explicit no-change statements for this change:

- **Room lifecycle.** `docs/architecture/state-machine.md` section 2
  stands: the close releases `occupied -> vacant-dirty`, housekeeping
  walks dirty -> clean -> inspected, and only inspected vacant rooms are
  assignable (`FR-RMS-2`, `BR-16`, `BR-28`). No room state, transition,
  or control is added.
- **Availability guards.** No guard rewrite: the create and modify
  guards already count only `confirmed` / `checked-in`
  (`services/reservations/internal/store/store.go:243-245`, `:258-267`,
  `:466-475`; Postgres `services/reservations/internal/store/postgres.go:173`,
  `:572`), so a `closed` booking already contributes nothing once it
  exists.
- **Calendar and read-back.** `QueryCalendar` keeps returning every
  overlapping row with its stored state
  (`services/reservations/internal/store/store.go:338-355`; Postgres
  `services/reservations/internal/store/postgres.go:333-355`), so the
  completed booking stays visible in history; the desk's arrival pick
  filters `confirmed` itself (`app/src/views/StayView.vue:928-941`).
  `GetReservation` returns the stored state unchanged.
- **The desk flow.** One confirmation, no second user-facing action and
  no new control. The only desk delta is rendering the split sentence
  when `bookingCompletion.state` is `not-recorded` (product UI contract
  `docs/product/desk-ui-design-rollout.md` section 6.16; a catalogue key
  addition in both locales if the implementation names it).

### 22.1 Which service owns what

| Fact | Owner | Written where | May a caller assert it? |
|---|---|---|---|
| The stay's close | Stay | Conditional `in-house -> closed` flip (`services/stay/src/store.ts:282-290`; Postgres `services/stay/src/pgstore.ts:161-206`) | No — `stayId` selects; the server decides |
| The booking's state | Reservations | Conditional `checked-in -> closed` flip (`services/reservations/internal/store/store.go:361-389` is the check-in shape; `services/reservations/internal/store/postgres.go:369-414`) | No — no request field carries a booking state |
| Which booking belongs to the stay | Reservations | `stay_id` UUID UNIQUE set at check-in (`services/reservations/migrations/000002_schema.up.sql:33`); resolution is by this link, never by guest name or dates | Only `stayId` |
| The active set for availability | Reservations | The existing guard filters (`activeState`, `services/reservations/internal/store/store.go:243-245`) | No |
| Actor and time of the completion | Admin session actor, forwarded by Stay | `updated_by` / `updated_at` plus a `reservation_changes` row | Yes (`actor`), same residual as #601 R6 |
| Whether the close committed | Stay | The conditional flip's outcome | No |

### 22.2 Algorithm (target)

**Stay `CheckOut`** (keeps the as-built order and adds one step at the
end):

1. Validate `stayId` / `folioId` / `actor` and run the folio gate the
   #601 slice installs (as-built shape:
   `services/stay/src/store.ts:148-168`, called at `:263`).
2. Idempotency replay: a seen key returns the stored close.
3. Conditional `in-house -> closed` flip, `actualDeparture` stamp, and
   the `stay.checked-out` outbox row in one transaction
   (`services/stay/src/store.ts:282-290`;
   `services/stay/src/pgstore.ts:161-206`, outbox write at `:201`).
4. After the flip commits and before replying, call
   `POST {RESERVATIONS_BASE_URL}/v1/reservations/CheckOutReservation`
   with `{stayId, actor}` and the caller's Bearer token forwarded,
   2-second timeout. `RESERVATIONS_BASE_URL` defaults to
   `http://reservations:8081` and is wired on the `stay` service
   (`deploy/compose.yaml:77-87`, the way Reservations wires
   `RATES_BASE_URL` at `:37-50`); the client follows the Reservations ->
   Rates pattern (`services/reservations/internal/pricing/client.go:48-90`).
   The bearer is threaded from the transport into the store the way the
   Reservations handler threads it
   (`services/reservations/internal/handler/handler.go:208`, `:236`);
   today the Stay transport only checks presence
   (`services/stay/src/server.ts:110-112`).
5. `200` -> `bookingCompletion: {state: "completed", reservationRef}`.
6. Any outcome that does not record the completion — transport error,
   timeout, 5xx, unwired client, or a provider `4xx` — becomes
   `bookingCompletion: {state: "not-recorded", reason: <observed code>}`.
   The reply stays `200` with `state: closed`: the close committed, and
   the split is reported, never hidden (`FR-DEP-5`).
7. Replay (step 2 hit): return the stored close and re-attempt the
   completion, which is idempotent, so a retry after a split repairs the
   booking instead of stranding it; the booking still transitions once.

**Reservations `CheckOutReservation`** (new provider operation):

1. Require a session token, a non-blank `stayId`, and a non-blank
   `actor` (`VALIDATION_FAILED` naming the field otherwise).
2. Resolve the booking by `stay_id = stayId` — the unique stay link, so
   the booking of the stay that closed is the one completed, never a
   guest-name or date match.
3. `checked-in` -> one conditional write
   (`UPDATE ... SET state = 'closed', updated_by = $actor,
   updated_at = now() WHERE stay_id = $1 AND state = 'checked-in'`) plus
   its `reservation_changes` row (`state`, `checked-in` -> `closed`,
   actor, timestamp) in the same transaction; respond `200` with
   `state: "closed"`. No outbox row (22.5, D5). The dates, room type,
   price basis, and stay link are kept.
4. Already `closed` -> `200` with the same body, no second change and no
   second history row (`closed` is its own exactly-once guard, so a
   replayed close completes once; `FR-DEP-1`).
5. Any other state -> `STATE_ILLEGAL` naming the state, nothing written.
6. No row with that `stay_id` -> `NOT_FOUND` `{stayId}`.
7. No `idempotencyKey` field: the state transition is the guard, the
   `MarkNoShow` precedent (`services/reservations/internal/handler/handler.go:267-285`).

Shapes considered and rejected:

| Shape | Verdict | Reason |
|---|---|---|
| Complete from the `stay.checked-out` outbox event (async consumer) | rejected | Availability would stay blocked until the dispatcher ran, so the desk's very next action could still be refused; the close could not report a completion it never attempted; and no consumer owns reservations writes today (`Reservations` owns its store). |
| The desk sends a second completion call after the close | rejected (FR-DEP-1) | The second call can be skipped or fail after the close stands, with nothing in the close knowing — the split becomes routine instead of exceptional; the close itself must be the trigger. |
| Complete the booking before the stay flip | rejected | A completion that commits and is then followed by a refused close (folio gate, wrong state) would leave the booking `closed` while the guest is still in house — the opposite divergence, on a money path that is already gated before the flip. |
| Store the completion outcome on the stay row | rejected | A new column and migration (T3) for no product gain: the completion is idempotent, so a replay re-derives the truth, and the close response carries it to the desk. |
| The close writes the booking row directly | impossible | Modules never read or write another module's store (HLD section 4); the write must travel the `ReservationService` contract. |

### 22.3 Happy path

```mermaid
flowchart TD
    A[Staff confirm the close in the desk panel  StayView.vue:1538, :1603] --> B[Stay validates stay, folio, actor]
    B --> C{Folio gate passes?}
    C -->|no| Z[Existing refusal: stay in house, booking checked-in, no release  FR-DEP-5]
    C -->|yes| D[Conditional in-house to closed flip and checked-out event  store.ts:282-290]
    D --> E[POST CheckOutReservation stayId, actor, caller token, 2 s]
    E -->|200 closed| F[bookingCompletion completed plus reservationRef]
    F --> G[200 closed; desk says checked out]
    G --> H[Desk releases the room vacant-dirty  StayView.vue:1624-1634]
    H --> I[Housekeeping clean then inspected; assignment offers the room]
    I --> J[Next guest books and checks in the same day]
    G --> K[Availability guard counts the closed booking as nothing  store.go:243-245]
```

Edge trace:

- A–B: the desk confirm calls `CheckOut` with the freshly re-read folio
  and a client idempotency key (`app/src/views/StayView.vue:1538`,
  `:1603`).
- B–C: gate before any state read (as-built `services/stay/src/store.ts:148-168`,
  call site `:263`; the #601 slice replaces the request claim with the
  Billing read, LLD section 21).
- C–Z: a gate refusal never reaches the flip, so the booking keeps
  `checked-in` (`FR-DEP-5`).
- D: conditional flip + `actualDeparture` + outbox row
  (`services/stay/src/store.ts:282-290`;
  `services/stay/src/pgstore.ts:161-206`).
- D–E: target client call after commit, caller token forwarded
  (`services/reservations/internal/pricing/client.go:48-90` is the
  pattern; wiring target `deploy/compose.yaml:77-87`).
- E–F: target `CheckOutReservation` handler beside
  `CheckInReservation` (`services/reservations/internal/handler/handler.go:185-206`)
  and the store transition beside `CheckIn`
  (`services/reservations/internal/store/store.go:361-389`;
  Postgres `services/reservations/internal/store/postgres.go:369-414`);
  response shape in 22.5.
- F–G: the close reply carries `bookingCompletion` (22.5).
- G–H: the desk releases the departed room once the close stands
  (`app/src/views/StayView.vue:1624-1634`; Rooms
  `services/rooms/src/store.ts:407-436`).
- H–I: housekeeping advances dirty -> clean -> inspected
  (`app/src/views/RoomsView.vue:168`, `:182`); the assignment list loads
  `vacant-inspected` (`app/src/views/StayView.vue:1139-1140`).
- I–J: check-in refuses a non-ready room (`FR-RMS-2`, `BR-16`, `BR-28`).
- G–K: the guard sees only `confirmed` / `checked-in`
  (`services/reservations/internal/store/store.go:243-245`), so the
  completed booking consumes nothing; the calendar still returns it with
  state `closed` for history (`:338-355`).

### 22.4 Failure and rollback paths

```mermaid
flowchart TD
    A[Stay close committed: closed, departed, checked-out event written] --> B{CheckOutReservation call}
    B -->|200 closed| C[completed: desk claims the completed booking]
    B -->|already closed| D[Same 200, no second change]
    B -->|transport, timeout, 5xx, unwired| E[not-recorded, reason UPSTREAM_UNAVAILABLE]
    B -->|404 no link| F[not-recorded, reason NOT_FOUND]
    B -->|422 wrong booking state| G[not-recorded, reason STATE_ILLEGAL]
    C --> H[Booking leaves the active set]
    D --> H
    E --> I[Plain split sentence; booking still reads checked-in; no claim]
    F --> I
    G --> I
    I --> J[Replay of the close re-attempts the idempotent completion; manager/operations follow-up repairs the row]
```

Edge trace:

- A: the flip already committed; nothing below can undo it
  (`services/stay/src/store.ts:282-290`).
- B–C / B–D: `200 closed` and the idempotent already-closed return
  (22.2 steps 3–4).
- B–E: fail-soft, not fail-closed — the close is a money-and-stay fact
  that already committed; an unread Reservations must not turn a
  committed close into a client-visible failure. Reason code reused from
  the #601 precedent (`services/reservations/internal/pricing/client.go:217-224`).
- B–F / B–G: provider refusals reported as the split reason; the booking
  is not touched.
- E–I: the desk renders plain words and claims no completion (product UI
  contract section 6.16, `FR-DEP-5`).
- I–J: the technical repair is a replay of the same close — the
  idempotent completion runs again and records the row — or the
  operations follow-up (D6). The desk-generated key differs on a fresh
  click, so staff-facing recovery is the operational note, not a new
  control.

Rollback: revert the single implementation PR. The `closed` state and
the `stay_id` link already exist (`migrations/000002_schema.up.sql:29-33`),
so no migration exists in either direction and no data backfill runs.
Bookings already completed keep reading completed (a valid state the
desk already renders as history); new closes stop completing and return
to the pre-change behaviour until the revert is itself reverted.

### 22.5 Contract delta

| File | Change | Version effect |
|---|---|---|
| `contracts/http/CheckOutReservation.json` | new file: operation `CheckOutReservation`, contract `ReservationService`; request `{stayId, actor}`; response `{reservationId, reservationRef, state: "closed", stayId}`; errors `UNAUTHENTICATED`, `NOT_FOUND`, `STATE_ILLEGAL`, `VALIDATION_FAILED` | new operation -> `1.0` (ADR-0004 D1: new operations are additive/minor) |
| `contracts/http/CheckOut.json` | response gains the required `bookingCompletion` object: `state` (`completed` / `not-recorded`), optional `reservationRef`, optional `reason` (the observed envelope code, for support; the desk never renders it); `traces` gains `FR-DEP-1` and `FR-DEP-5`; request unchanged, no new error code | minor, `1.0` -> `1.1` (additive field) |
| `contracts/events/reservation-events.json` | unchanged — no event in this change (D5) | none |
| `contracts/errors/envelope.json` | unchanged — the completion reuses `NOT_FOUND`, `STATE_ILLEGAL`, `VALIDATION_FAILED`, `UNAUTHENTICATED`, and `UPSTREAM_UNAVAILABLE` for an unread provider | none |
| `contracts/openapi.yaml` + `frontend/docs/openapi.yaml` | mirror the `CheckOut` response delta; add `CheckOutReservation` only if the curated desk-loop subset carries it (`script/openapi-route-check.sh`) | minor |
| `services/reservations/contract-tests/` + `services/stay/contract-tests/` | provider fixture for the new operation and consumer fixtures for the completion outcomes | new fixtures |
| schema and migrations | none: `state` CHECK already includes `closed` (`services/reservations/migrations/000002_schema.up.sql:29-31`), `stay_id` is UUID UNIQUE (`:33`), and the change-history table exists (`:38-45`) | none |
| `docs/architecture/rest-resource-surface.md` | the row for `CheckOutReservation` and the coverage count (61 -> 62 `contracts/http/*.json` files) land in the implementation PR, because that document maps files on disk | docs, with the code |

No new error code, no new state, no new field on any other operation,
and no event-schema change. The `bookingCompletion` field is required in
the response so the contract states the close's full truth; a desk build
that ignores it keeps working (it reads `stayId` / `invoiceRef`).

### 22.6 Verification plan

Reservations guards (the implementation PR creates them; existing
patterns: `services/reservations/internal/store/store_test.go:31-85`,
`internal/handler/handler_test.go:185-271`, Postgres parity
`postgres_test.go:106-138`):

- **Completed on the close** — seed a `checked-in` booking with a
  `stay_id`, call `CheckOutReservation`: `closed`, stay link and dates
  kept, `reservation_changes` row naming `state` with the actor and time;
  the booking read-back returns `closed`.
- **Completed once** — a second call returns `200 closed` with no second
  change row; the idempotent replay of the whole close also completes
  once.
- **Wrong state** — the `stay_id` of a booking not in `checked-in`
  (`confirmed` or `cancelled`) returns `STATE_ILLEGAL` and writes
  nothing; an unknown `stayId` returns `NOT_FOUND`.
- **Availability after completion** — a `closed` booking overlapping a
  new same-type booking does not consume the unit and a same-day booking
  is accepted; the negative case (a `checked-in` booking still consumes
  it) proves the fix is the state and not a wider rule.
- **Early departure** — a booking whose recorded departure is later than
  the close releases the remaining nights with no date rewrite.
- **Terminal reads and refusals** — the calendar row shows `closed`
  while remaining in history; check-in, modify, cancel, and no-show on a
  completed booking are refused by the existing state checks; no reopen
  operation exists.

Stay guards (existing check-out block
`services/stay/src/server.test.ts:128-238`, Postgres parity `:406-460`):

- **Completion is called** — a committed close sends `stayId` and the
  actor to `CheckOutReservation` with the caller token forwarded (stub
  client), and the reply carries `bookingCompletion.state =
  completed`.
- **Split is reported** — each failure mode (transport, timeout, 5xx,
  unwired, `NOT_FOUND`, `STATE_ILLEGAL`) still returns `200`, `state:
  closed`, `bookingCompletion.state = not-recorded`, with the stay
  closed and the `checked-out` event written exactly once, and no
  refusal code invented.
- **Replay repairs** — a replayed key returns the stored close and
  re-attempts the idempotent completion; the booking transitions once.
- **Refusals untouched** — the folio gate, the #588 release, and the
  #600 room charge keep their refusal paths: no flip, no completion
  call, no release.

Desk guards (the implementation PR extends them): the arrival pick never
offers a completed booking (`app/src/views/StayView.test.ts:394-463`
is the ready-room precedent); the split sentence renders plain words and
never the envelope code; the one same-day chain (departed `vacant-dirty`
-> clean -> inspected -> offered -> assigned -> checked in) is pinned
end to end.

Stack gates: `cd services/reservations && go build ./... && go vet ./...
&& go test ./... && test -z "$(gofmt -l .)"`; `cd services/stay && npm ci
&& npm run build && npm run lint && npm test`;
`script/contract-check.sh` (new contract + fixtures);
`script/openapi-route-check.sh`; `script/markdown-link-check.sh`. The
`qa-lead` traceability rows for #646 are a sibling handoff and must cite
these guards by `file:line` at the merged head.

### 22.7 Residual risks and re-tier trigger

- **R8 — the close can commit and the completion fail.** Accepted by
  `FR-DEP-5`/`AC-DEP-5` as a visible split: the reply names it, the desk
  never claims the completion, the replay re-attempts it, and D6 is the
  reconciliation follow-up. Path cost: the call runs synchronously
  before the reply and adds its 2-second cap only when Reservations is
  unreachable; on the normal local-network path it is milliseconds, and
  the #601 gate's own bound (LLD section 21.2) is unchanged.
- **R9 — already-stranded bookings are not repaired.** Bookings whose
  stay closed before this change keep `checked-in` until the D6
  operations follow-up; there is no backfill (requirements section 23.2).
- **R10 — no `reservation.completed` event.** No consumer needs it
  today (D5); the reporting slice that projects completed bookings adds
  the event and projection together.
- **R11 — the actor is forwarded, not token-bound.** Same residual as
  #601 R6 (`docs/technical/security-threat-model.md` section 8), so the
  completion's audit trail is read for what it is until token-bound
  actors land.
- **Re-tier trigger.** A shape that adds a lifecycle state, a stored
  completion-outcome column, or a migration is T3: it would need an ADR,
  the owner's `proposed -> accepted` flip, and its rollback note in the
  implementation PR. The decided shape needs none of these.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-946

## 23. Desk room reassignment and vacated-room release (Refs #647)

Tier **T2 confirmed** (a reader-visible desk action over room and stay
state, delivered with operations that already exist). The owner-reported
defect (manual QA 2026-11-10) is that a guest expected in room 101 who
checks into 102 leaves room 101 reading occupied with a stale stay link,
and the desk has no action to correct it. Read-only trace: the rooms
half already works (`assignRoom` flips a ready room to `occupied` and
records the stay link; only an explicit `releaseRoom` takes it back,
`services/rooms/src/store.ts:361-405`, `:407-436`), the stay half
already works (`moveRoom` keeps the stay in house with `fromRoomId`,
`toRoomId`, `movedAt`, `services/stay/src/store.ts:332-376`), and the
contract already states that the desk owns the assignment and release
around a move (`contracts/http/MoveRoom.json`). What is missing is the
desk's ordering: the check-in commit assigns first and returns from
every later refusal without releasing the room it assigned
(`app/src/views/StayView.vue:1249-1336`), and nothing under `app/src`
calls `MoveRoom` (`app/src/stay-restyle.test.ts:120-151` records that
absence on purpose). This change therefore adds no capability, no
operation, no state, and no schema: it names the layer that owns the
sequence and the compensation, and it draws the two flows.

This section records the architect-owned delta: which layer owns which
fact (23.1), the rule that decides when a failed action is compensated
(23.2), the two target algorithms (23.3, 23.4), the per-flow
implementation diagrams with their edge traces (23.5, 23.6), the
contract no-change statement (23.7), the verification plan (23.8), and
the residual risks with the re-tier trigger (23.9). Acceptance criteria
are `AC-REA-1`..`AC-REA-5` in `docs/product/acceptance-criteria.md`
[section 16](../product/acceptance-criteria.md); FR/NFR wording is
`docs/requirements/mvp-requirements.md` [section 24](../requirements/mvp-requirements.md);
the UI contract and the EN+VI copy are
`docs/product/desk-ui-design-rollout.md` [section 6.17](../product/desk-ui-design-rollout.md);
guard mapping is the `qa-lead` handoff; the verdict is the
`spec-reviewer` gate.

Explicit no-change statements for this change:

- **Operation surface.** No new operation, path, field, or parameter:
  `AssignRoom` (`roomNumber`, `businessDate`, `stayLink`, `actor`,
  `idempotencyKey`), `MoveRoom` (`stayId`, `toRoomId`, `actor`,
  `idempotencyKey`), and `ReleaseRoom` (`roomNumber`, `toState`,
  `actor`) are used exactly as contracted. No version bump, no new error
  code (`contracts/http/AssignRoom.json`, `MoveRoom.json`,
  `ReleaseRoom.json`, `contracts/errors/envelope.json`).
- **Lifecycle.** No room or stay state is added. Both release targets
  already exist (`vacant-inspected`, `vacant-dirty`), and the move never
  changes the stay's state: it stays in house with its folio link
  (`FR-FDK-3`, `BR-19`). The lifecycle statement for the two release
  targets is maintained in `docs/architecture/state-machine.md`
  [section 2.1](state-machine.md).
- **Schema, events, migrations.** None. `rooms.room_status_history`
  and `stay_moves` already record what this change produces, and the
  existing `room.state-changed` / `stay.moved` outbox events already
  carry the facts, so no consumer contract changes.
- **Services.** Stay and Rooms keep their code. `assignRoom` keeps the
  atomic conditional write and the idempotent receipt
  (`services/rooms/src/store.ts:361-405`), `releaseRoom` keeps its
  occupied-only guard and its explicit `toState`
  (`:407-436`; Postgres parity `services/rooms/src/pgstore.ts:499-544`),
  and `moveRoom` keeps the in-house conditional write, the same-room
  refusal, and the idempotent replay (`services/stay/src/store.ts:332-376`).
- **Booking.** Untouched: no room number, date, price basis, room type,
  or guest field is read or written by a reassignment, and the booking
  keeps its state through the move (booking modification is a separate
  flow).
- **The desk's other flows.** The #586/#596/#614 preload and
  commit-window guards stand and keep running
  (`app/src/views/StayView.vue:1054-1090`, `:1121-1222`, `:1244`,
  `:1369`); #588/#600/#601/#646 check-out behaviour is untouched
  (`:1553-1700`).
- **No service-side rollback and no saga.** The modules never
  compensate for each other
  (`docs/architecture/services/rooms.md` [section 4](services/rooms.md)),
  and this change keeps that: the compensation is the desk's own
  `ReleaseRoom`, there is no distributed transaction, no queue, no retry
  worker, and no state machine spanning two services. Section 23.1
  names the desk as the owner of the sequence, which is the whole
  architectural decision here.
- **No new integration edge.** The desk already calls Stay and Rooms
  directly (`docs/architecture/c4-containers.md`), so no container or
  dependency edge is added.

### 23.1 Which layer owns what

| Fact | Owner | Written where | May a caller assert it? |
|---|---|---|---|
| Which room a check-in names | Desk chooses, Rooms decides | `assignRoom` conditional write, stay id passed as `stayLink` (`services/rooms/src/store.ts:361-405`; `app/src/views/StayView.vue:1246-1261`) | No — the desk names a room; the service decides whether it may be taken |
| A room's occupancy | Rooms | `assignRoom` / `releaseRoom` (`:361-405`, `:407-436`; Postgres `:499-544`) | No — state is derived by the service, never written by a caller |
| The stay's current room | Stay | `moveRoom` conditional in-house write + `stay_moves` row (`services/stay/src/store.ts:332-376`) | Only `stayId`; the target is a room id |
| The from-room of a move | Stay | `move.fromRoomId` in the `MoveRoom` reply (`contracts/http/MoveRoom.json`) | Read it from the echo — never from the panel's remembered row (see below) |
| The sequence and the compensation | Desk | the click handler's ordered calls; no service orchestrates another | Not applicable — this is the layer this delta names |
| Whether a failed action is compensated | Desk | definitive-refusal rule over `apiFetch`'s `status` / `code` (23.2; `app/src/api/client.ts:143-197`) | Not applicable |
| Actor and time of each write | Each owning service | state history / change rows / outbox payloads (`NFR-AUD-1`) | Yes (`actor`), same residual as #601 R6 |

As-built drift corrected in this delta: section 2's `MoveRoom` request
row named `newRoomNumber`, which no contract carries, and its consumer
sentence listed `AssignRoom` / `ReleaseRoom` among Stay's outbound
calls. As built the desk makes those calls and Stay makes neither (the
service stores room ids as logical references); the two rows now say
so.

Two load-bearing consequences of that ownership:

1. **The release follows the echo, not the panel's row.** A move
   releases the room named by `move.fromRoomId` in the `MoveRoom`
   reply, not the room the in-house row showed when the guest was
   picked. If two desks move the same guest at once, each releases
   exactly the room its own move vacated (the second move's from-room
   is the first move's target), so no action frees a room a live stay
   still names and no action strands the room it actually vacated.
2. **An arrival assignment names a stay that does not exist yet.** The
   desk generates the stay id at the start of the commit and passes it
   as `stayLink` (`app/src/views/StayView.vue:1246-1253`); `CheckIn`
   later stores the same id. A room assigned by a commit that never
   becomes a stay therefore holds a link no stay row answers, which is
   exactly the reported stale hold — and the only correct end state for
   it is the compensating release back to ready, which the room history
   keeps (`services/rooms/src/store.ts:398-402`, `:428-432`).

### 23.2 Definitive refusals and unreadable outcomes

One rule decides compensation on both flows, so the two flows cannot
drift apart:

- **A definitive refusal** is a `4xx` envelope answer to the call
  itself: `VALIDATION_FAILED` (400), `NOT_FOUND` (404), `CONFLICT`
  (409), or `STATE_ILLEGAL` (422). Every target operation validates and
  guards before it mutates, so a definitive answer proves this call
  wrote nothing, and the desk may and must take back what it wrote
  earlier in the same action.
- **An unreadable outcome** is every other failure: a transport failure
  or offline state (`apiFetch` throws `code: "OFFLINE"` with no status,
  `app/src/api/client.ts:160-168`), a `5xx` (`UPSTREAM_UNAVAILABLE`
  included), a non-envelope reply, or a `401` (which routes to the
  sign-in gate and is never read as a business outcome,
  `app/src/api/client.ts:108-140`, `:168-172`). The write may have
  landed, so the desk releases nothing and names the rooms to re-read.
- **A refusal speaks only for its own call.** A `NOT_FOUND` from the
  booking read after a successful assignment is definitive for the
  read; it says nothing about the assignment, which is why the
  compensation is chosen by the step that failed, not by the last error
  code the panel saw.
- **One compensation per action.** Each action generates its write keys
  once at the start (`newIdempotencyKey`, `app/src/views/StayView.vue:571`)
  and the in-flight flag makes a second click a no-op
  (`commitInFlight`, `:624-631`, `:1244`, `:1369`), so the
  compensating release is attempted at most once. The shared client's
  manual retry replays the same request body, so a replayed
  `AssignRoom` / `MoveRoom` key returns the stored receipt instead of a
  second write (`services/rooms/src/store.ts:365-369`,
  `services/stay/src/store.ts:337-345`); a release replayed after it
  already ran answers `STATE_ILLEGAL` (not occupied), which the desk
  reads as the room already being free, the #588 precedent
  (`app/src/views/StayView.vue:1674-1685`).
- **The two release targets are not interchangeable.** A room a
  committed stay left goes to `vacant-dirty` (housekeeping, the same
  release a check-out performs). A room this action assigned and nobody
  used goes back to `vacant-inspected`. Sending an unused room to
  housekeeping loses a ready room and misstates what happened; leaving a
  used room reading ready would offer it to the next guest.

### 23.3 Arrival check-in commit (target algorithm)

As built, steps 1-8; the delta is the compensation in step 9 and the
outcome classification that chooses it.

1. The arrival pick preloads the booking and the booked type's ready
   rooms and assigns nothing (`app/src/views/StayView.vue:1121-1222`),
   so a room changed after the preload is the room the commit assigns.
2. `Check in` guards: a commit or read in flight is a no-op
   (`:1224-1247`, `commitInFlight` at `:624-631`).
3. The stay id and the per-write keys are generated once (`:1246`).
4. `AssignRoom {roomNumber: <chosen>, businessDate, stayLink: <stayId>,
   actor, idempotencyKey}` (`:1249-1261`).
5. `GetReservation {reservationRef}` (`:1281-1295`) — `reservationId`,
   `guestId`.
6. `CheckIn {stayId, reservationId, guestId, roomId: <assigned room>,
   actor}` (`:1304-1323`). `CheckIn` is idempotent by `stayId`
   (`services/stay/src/store.ts:223-225`) and refuses an
   already-checked-in reservation before writing (`:217-221`).
7. `CheckInReservation {reservationRef, stayId, actor}` (`:1325-1336`).
8. The success reset clears the picker and reloads the panel
   (`:1337-1368`).
9. **New:** the outcome table below decides the compensation and the
   sentence shown.

| Failure at | Room / stay state | Desk action | Wording |
|---|---|---|---|
| Step 4, `CONFLICT` / `STATE_ILLEGAL` / `VALIDATION_FAILED` | Nothing assigned, nothing written | No release (as built today) | Plain refusal naming the room; picker reloads |
| Step 5 or 6, definitive | Room occupied by this commit, no stay row | One `ReleaseRoom {roomNumber: <chosen>, toState: "vacant-inspected", actor}` in the same commit; a `STATE_ILLEGAL` answer means the room is already free again | Plain refusal plus "the room is free again"; if the release itself fails or is unreadable, name the room that still reads occupied |
| Step 7 after step 6 committed | Room occupied, and a live stay names it | Release nothing — the stay is the truth | Say the guest is in the room and the reservation link is not recorded; name the room; next step is the manager (see 23.9 for the copy gap) |
| Any step, unreadable (offline, `5xx`, non-envelope) | Unknown — possibly assigned and possibly checked in | Release nothing | Name the room and ask staff to reload and check before acting again |
| Any step, `401` | Unknown | Release nothing | The shared client routes to sign-in; the gate owns the rest |

Why the split matters: a definitive `CheckIn` refusal proves no stay was
written, so the assignment must be taken back; an unreadable `CheckIn`
proves nothing, so releasing could free a room the guest is standing in.
A `CheckInReservation` refusal after the stay landed is the case
`FR-REA-1` words as "stay recorded, reservation check-in refused": the
room stays occupied because the stay names it.

### 23.4 Reassignment and mid-stay move (target algorithm)

One path serves the switch after a committed check-in and the mid-stay
move; there is no second mechanic and no separate screen.

1. The card's inputs are the reads the panel already runs: in-house rows
   carry `roomId` (`app/src/views/StayView.vue:981-1002`) and the ready
   pool is the `vacant-inspected` list loaded with the panel
   (`:1004-1042`, `readyRooms` at `:597`). No new read is added.
2. `Move guest` guards: in flight is a no-op, a guest and a room must be
   picked. The guest's own room is not offered, because an
   `occupied` room is never in the ready pool.
3. Keys are generated once (`:571`).
4. `AssignRoom {roomNumber: <target>, businessDate, stayLink: <stayId>,
   actor, idempotencyKey}` — the target is occupied under this stay
   before the stay moves. Assignment first is what makes a target that
   was just taken, is not ready, or is blocked refuse before anything
   moves (`NFR-CON-2`).
5. `MoveRoom {stayId, toRoomId: <assigned room id>, actor,
   idempotencyKey}` (`services/stay/src/store.ts:332-376`); the reply
   carries `move {fromRoomId, toRoomId, movedAt}`. The stay stays in
   house with its folio link and keeps the row in `stay_moves`.
6. `ReleaseRoom {roomNumber: <number of move.fromRoomId>,
   toState: "vacant-dirty", actor}` — last, so the room only becomes
   free once the stay no longer names it.
7. The receipt names the guest, both rooms, and `move.movedAt` in the
   hotel's local time; the panel then reloads so the board and the Rooms
   map agree.

| Failure at | Room / stay state | Desk action | Wording |
|---|---|---|---|
| Step 4, definitive | Target not assigned, stay unchanged | Nothing to release; reload the ready pool | One plain refusal naming the cause |
| Step 5, definitive (`STATE_ILLEGAL` not in house, `VALIDATION_FAILED` same room, `NOT_FOUND`) | Target occupied by this action, stay unchanged | One `ReleaseRoom {target, "vacant-inspected"}`; a `STATE_ILLEGAL` answer means the target is already free | Refusal plus "the target is free again"; if the compensation fails, name the target that still reads occupied |
| Step 5, unreadable | The move may have landed | Release nothing | Name both rooms and ask staff to reload before acting again |
| Step 6, `STATE_ILLEGAL` (old room no longer occupied) | Stay in the new room; the old room is already free | Claim no release; say the old room is free | Reuse the #588 already-free sentence |
| Step 6, unreadable or another refusal | Stay in the new room; the old room may still read occupied | Do not roll the move back (a rollback would need a second stay write and a second assignment — a saga this change rejects); name the old room | Say the guest is in the new room and the old room still reads occupied |
| Any step, `401` | Unknown | Release nothing | The shared client routes to sign-in |

Why the ordering is architectural, not cosmetic: releasing first would
leave the stay naming a free room — sellable to the next guest while
someone is in it — and moving before assigning would let a taken target
refuse after the stay already moved. The chosen order makes every
refusal happen before the guest's record changes, and every remaining
failure visible instead of silent.

### 23.5 Per-flow diagram — arrival check-in commit

```mermaid
flowchart TD
    A[Arrival pick preloads booking and ready rooms; assigns nothing  StayView.vue:1121-1222] --> B[Staff pick the room and click Check in  StayView.vue:1224-1247]
    B --> C[Generate stay id and keys once  StayView.vue:1246]
    C --> D[AssignRoom chosen room, stayLink is the stay id  StayView.vue:1249-1261; store.ts:361-405]
    D -->|definitive refusal| Z1[Nothing assigned; plain refusal; picker reloads  StayView.vue:1262-1280]
    D -->|assigned| E[GetReservation  StayView.vue:1281-1295]
    E -->|definitive refusal| R1[ReleaseRoom to vacant-inspected  store.ts:407-436; FR-REA-1]
    E -->|unreadable| R2[No release; name the room; reload before acting  FR-REA-1]
    E --> F[CheckIn with the assigned room id  StayView.vue:1304-1323; store.ts:210-229]
    F -->|definitive refusal| R1
    F -->|unreadable| R2
    F --> G[CheckInReservation  StayView.vue:1325-1336]
    G -->|refusal after the stay committed| X[Stay in house in the room; say the link is not recorded; release nothing  FR-REA-1]
    G -->|recorded| H[Stay in house; the room reads occupied; panel reloads  StayView.vue:1337-1368]
    R1 --> H1[Room free again, named in plain words  FR-REA-1]
    R1 -->|release fails or is unreadable| R2
```

Edge trace:

- A–B: the preload reads the booking and the booked type's ready rooms
  and assigns nothing (`app/src/views/StayView.vue:1121-1222`); the click
  guard is the in-flight no-op (`:1224-1247`, `commitInFlight` at
  `:624-631`).
- C: one stay id and one key per write (`:1246`, `newIdempotencyKey` at
  `:571`).
- D: `AssignRoom` with `stayLink: stayId` (`:1249-1261`;
  `services/rooms/src/store.ts:361-405`). A `CONFLICT` here means no
  room was taken (`:1272-1278`).
- D–E / E–F: the booking read and the stay write as built (`:1281-1295`,
  `:1304-1323`); `CheckIn` is idempotent by `stayId` and refuses a
  double check-in before writing (`services/stay/src/store.ts:217-225`).
- F–G: the reservation link (`:1325-1336`); this is the step that can
  fail after the stay landed.
- R1: the compensating release with the explicit target
  (`services/rooms/src/store.ts:407-436`), which records the pair in
  `room_status_history` and emits `room.state-changed`.
- R1–R2: a compensation that is itself refused or unreadable is named,
  never hidden; the desk never claims a free room it did not see freed.

### 23.6 Per-flow diagram — reassignment and mid-stay move

```mermaid
flowchart TD
    A[Staff pick a guest in house and a ready room; Move guest  rollout 6.17] --> B[Generate keys once  StayView.vue:571]
    B --> C[AssignRoom target, stayLink is the stay id  store.ts:361-405]
    C -->|just taken, not ready, blocked| Z1[One plain refusal; nothing moved; ready list reloads  FR-REA-3]
    C -->|assigned| D[MoveRoom target room id  stay store.ts:332-376]
    D -->|definitive refusal| Z2[ReleaseRoom target to vacant-inspected  store.ts:407-436; FR-REA-3]
    Z2 -->|release fails or is unreadable| Z3[Name the target that still reads occupied; claim no move  FR-REA-3]
    D -->|unreadable| Z5[Nothing released; name both rooms; reload before acting  FR-REA-3]
    D -->|moved| E[ReleaseRoom echo move.fromRoomId to vacant-dirty  store.ts:407-436; FR-REA-2]
    E -->|old room already free| Z6[Say the old room is free; the stay keeps the new room  FR-REA-2]
    E -->|release fails or is unreadable| Z4[Stay names the new room; name the old room as still occupied  FR-REA-2]
    E -->|released| F[Board and Rooms map show only the new room occupied  FR-REA-2]
    F --> G[Receipt names both rooms and the move time; stay_moves keeps from, to, time  FR-REA-5]
```

Edge trace:

- A–C: the guest and room picks come from the panel's existing reads
  (`app/src/views/StayView.vue:981-1042`); the target is occupied under
  this stay before the move (`services/rooms/src/store.ts:361-405`), so a
  taken target refuses first (`NFR-CON-2`).
- C–Z1: a `CONFLICT` / `STATE_ILLEGAL` answer proves no write, so
  nothing is compensated.
- D: `MoveRoom` keeps the stay in house, refuses a closed stay and a
  same-room move, and records `fromRoomId`, `toRoomId`, `movedAt`
  (`services/stay/src/store.ts:332-376`).
- D–Z2: a definitive lead refusal means the stay did not move, so the
  target is released back to the state it held.
- D–E: the release target is the echo's `move.fromRoomId`, not the
  panel's remembered room (23.1 consequence 1), and it is the last call
  so the guest is recorded in the new room before the old one frees.
- E–Z6: `STATE_ILLEGAL` from the release means the old room is not
  occupied — the intended end state already holds, so the desk says it
  is free and claims no housekeeping state it did not set (the #588
  precedent, `app/src/views/StayView.vue:1674-1685`).
- E–Z4: a release that fails or cannot be read leaves the move standing
  and names the old room; there is no rollback path, by decision.
- F–G: the receipt and the durable row come from the same echo
  (`contracts/http/MoveRoom.json`).

Failure/rollback summary: every refusal before the target assignment
changes nothing; a refusal after it runs exactly one compensating
release back to ready; an unreadable outcome releases nothing and is
reported as an outcome to re-read; a release that fails after the move
committed leaves the stay in the new room and names the old room.
Rolling the change back is the single implementation PR: the desk stops
calling operations that already exist, the two-panel Stay screen and its
guards return as they were, and any room left stranded by a move in the
reverted build is cleared through the existing desk release. No schema
migration and no data backfill exists in either direction.

### 23.7 Contract delta

None. The change uses the three operations in the shapes the contract
already carries:

| File | Change | Version effect |
|---|---|---|
| `contracts/http/AssignRoom.json` | unchanged — `roomNumber`, `businessDate`, `stayLink`, `actor`, `idempotencyKey` as contracted; the desk passes the stay id (arrival) or the in-house stay id (move) as `stayLink` | none |
| `contracts/http/MoveRoom.json` | unchanged — `stayId`, `toRoomId`, `actor`, `idempotencyKey`; the reply's `move {fromRoomId, toRoomId, movedAt}` is the release input | none |
| `contracts/http/ReleaseRoom.json` | unchanged — `toState` already accepts `vacant-inspected` and defaults to `vacant-dirty`; no new field, no new error code | none |
| `contracts/errors/envelope.json` | unchanged — no new code; the desk's definitive/unreadable split reads the existing codes and statuses, not new ones | none |
| `contracts/events/*.json` | unchanged — `room.state-changed` and `stay.moved` already carry room, state, actor, and time | none |
| `contracts/openapi.yaml` + `frontend/docs/openapi.yaml` | unchanged — no operation is added, removed, or reshaped | none |
| schema and migrations | none — `rooms.room_status_history` and `stay_moves` already store what this change emits | none |

If the implementation PR finds the contract lacking anything the desk
needs (for example a client-visible move read), that finding is recorded
and a follow-up is filed instead of widening this change (issue scope,
"Out").

### 23.8 Verification plan

The implementation PR creates the desk guards and re-pins the ones this
change retires; the service tests are unchanged and must stay green.

Desk guards (`app/src/views/StayView.test.ts`; existing patterns:
`:394-463` ready-room load and one-click commit, `:2253-2279`
double-clicked check-in, `:2390-2666` the #586/#596/#614 commit-window
guards):

- **Switch after preload** — the preload calls no `AssignRoom`; a room
  changed after the preload is the room the commit assigns, and exactly
  one `AssignRoom` leaves the panel.
- **Switch after commit (arrival compensation)** — a definitive refusal
  at the booking read, and again at the stay write, issues exactly one
  `ReleaseRoom` with `toState: "vacant-inspected"` and shows the plain
  refusal plus the freed-room sentence; an unreadable failure issues no
  `ReleaseRoom`; a failed compensating release names the room and claims
  no free room; a reservation-link refusal after the stay committed
  issues no release.
- **Reassignment after a committed check-in** — the card assigns the
  target, moves the stay, releases the echo's from-room to
  `vacant-dirty`, in that order, and shows the receipt with both numbers
  and the time.
- **Mid-stay move** — the same path on an earlier-day in-house stay
  keeps the stay's state and folio link, and the release follows the
  echo even when the panel's row is stale.
- **Partial-failure ordering** — a lead refusal changes nothing; a
  stay-side refusal compensates the target once; a release that fails
  after the move names the old room and rolls nothing back; a replayed
  action performs one compensation at most.
- **Retired-pin re-pin** — `app/src/stay-restyle.test.ts:120-151` keeps
  every retired v1 hook absent except the two this change decides
  (`data-testid="stay-move-card"`, `stay-move-room` / the `MoveRoom`
  call), which are re-pinned as decided additions.

Browser/lab guards (existing placement: `app/e2e/stay.spec.ts`,
`app/e2e/design-facts.spec.ts`, the design-facts extractor job and
Playwright step in `.github/workflows/ci.yml`, and
`script/e2e-desk-loop.sh:338-349` for the assign/move/release chain):

- **Arrival commit and compensation** — one switch-after-preload
  scenario and one switch-after-commit scenario in the browser suite,
  asserting the desk board and the Rooms map show only the room the
  guest is in.
- **Isolated-lab reproduction record** — which path leaves the stale
  hold (switch after a preload, switch after a committed check-in, or a
  mid-stay move) recorded in the implementation PR body or an issue
  comment, per the issue's scope.
- **Catalogue coverage** — `script/catalogue-coverage-check.sh` green
  with every new move/check-in string in `messages/en.json` and
  `messages/vi.json`, placeholders intact.
- **Design facts** — the one additive card recorded as a decided fact in
  the design-facts comparison rather than silencing the Stay screen
  (`app/e2e/design-facts.spec.ts`).

Stack and repo gates: `cd app && npm ci && npm run build && npm run lint
&& npm test`; the Playwright E2E job (`npm run test:e2e` in `app`);
`script/contract-check.sh`; `script/openapi-route-check.sh`;
`script/markdown-link-check.sh`. Service suites stay unchanged:
`services/rooms/src/server.test.ts:328-381`, `:455-500` and
`services/stay/src/server.test.ts:240-292` must pass untouched.

### 23.9 Residual risks, gate points closed at the stack base, and re-tier trigger

- **R12 — the compensation lives in the browser.** A desk closed
  between the target assignment and the release leaves the target
  occupied with a stay link that no stay answers (arrival) or a stale
  link (move). Accepted for this change: there is no server-side saga,
  queue, or retry worker, and building one is a different change. The
  next panel load shows the room `occupied`, and the operator clears it
  with the existing desk release; naming the room in the refusal is what
  makes it findable rather than silent.
- **R13 — a reservation link can fail after the stay landed.** The stay
  and the room agree (guest in house, room occupied) but the booking
  keeps `confirmed`. That split is reported, not hidden; the technical
  repair is the same idempotent `CheckInReservation` call, and the #646
  split is the precedent for accepting it as visible.
- **R14 — closed at the stack base: the `AC-REA-1` release list is
  scoped.** The criterion already words the condition as a later step of
  the same commit not landing "while no stay was recorded (the booking
  read or the stay write)", and states the post-stay split explicitly:
  a reservation-link failure after the stay write releases nothing and
  keeps the room occupied
  (`docs/product/acceptance-criteria.md:1229-1247`). This delta adds no
  wording of its own; LLD 23.2, 23.3 (step 7 row), 23.6, and
  `FR-REA-1` follow that text unchanged, so no residual discrepancy
  remains for the implementation to resolve.
- **R15 — closed at the stack base: both copy points are keyed.** The
  UI contract table keys the arrival-compensation sentence
  (`desk.stay.checkin_compensated`) and the post-stay reservation-link
  sentence (`desk.stay.checkin_link_not_recorded`) in both locales with
  matching placeholders (`docs/product/desk-ui-design-rollout.md:2171-2172`).
  No copy work is outstanding for the implementation, which must still
  not invent wording. The move path needs no new key for "the old room
  is already free": `desk.stay.room_already_free` already exists
  (`messages/en.json:497`, `messages/vi.json:497`).
- **R16 — the owner board gains one card.** The additive `Move room`
  card is a decided UI fact beyond `docs/design/Stay.dc.html`; the
  design-facts and dom-diff records must carry it as a decision, not as
  an exemption that hides the screen.
- **Re-tier trigger.** A shape that needs a new operation or field, a
  lifecycle state, a stored compensation record, a server-side saga or
  retry worker, or a migration is T3: it needs an ADR, the owner's
  `proposed -> accepted` flip, and its rollback note in the
  implementation PR. The decided shape needs none of these, which is why
  the tier stays T2 and the risk stays `risk-medium`.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-961

## 24. Booking register read for the desk (Refs #648)

Tier **T2 confirmed** (a reader-visible desk screen that only reads).
Owner manual QA (2026-11-10) found that the desk has no place to read
existing bookings: `BookView` creates one and shows its confirmation,
and no screen lists bookings across dates
(`app/src/router.ts:49-104`; `app/src/App.vue:255-272`). The data and
the requirement already exist: `QueryCalendar` returns the bookings
overlapping a range (`contracts/http/QueryCalendar.json`),
`GetReservation` the full record with the guest snapshot and the frozen
price basis (`contracts/http/GetReservation.json`), and `ListRoomTypes`,
`ListArrivalsDepartures` and `ListRoomsByState` name the type and the
room (`contracts/http/ListRoomTypes.json`,
`contracts/http/ListArrivalsDepartures.json`,
`contracts/http/ListRoomsByState.json`). Every one of those reads is
already made from another desk screen
(`app/src/views/DeskView.vue:996`, `:1025`, `:1112`, `:1125`;
`app/src/views/BookView.vue:693`, `:1026-1039`;
`app/src/views/PrintView.vue:788`, `:1208`;
`app/src/stay-options.ts:88`, `:125`), so no integration edge is new.

This section records the architect-owned delta: the screen boundary and
the route/nav entry (24.1), the load composition, the range mapping and
the cap that bounds it (24.2), the failure classes and what an empty
cell means (24.3), the target algorithm (24.4), the two per-flow
implementation diagrams with their edge traces (24.5, 24.6), the
contract no-change statement plus the G2 decision (24.7), the
verification plan (24.8), and the residual risks, the closed copy gap,
and the re-tier trigger (24.9). Acceptance criteria are
`AC-BMV-1..7` in `docs/product/acceptance-criteria.md`
[section 17](../product/acceptance-criteria.md); FR/NFR wording is
`docs/requirements/mvp-requirements.md` [section 25](../requirements/mvp-requirements.md);
the screen spec and its UI contract are
`docs/product/booking-management-view.md`; the app-only nav allowance is
`docs/technical/desk-ui-fact-schema.md` [section 8](../technical/desk-ui-fact-schema.md);
guard mapping is the `qa-lead` handoff; the verdict is the
`spec-reviewer` gate.

Explicit no-change statements for this change:

- **Route and shell, additive only.** One route (`bookings`, path
  `/bookings`, under the existing `/app/` history base) and one tab
  between `book` and `stay`. The router shape, the document-title meta
  pattern, and the shell's brand-only shrink rule are unchanged
  (`app/src/router.ts:44-112`, the app-only `manage` route at `:85-89`
  is the precedent; `app/src/App.vue:255-272`). Onboarding keeps no
  tab; every other destination, the locale pill, the session control,
  the sign-in gate, and the `1200px` content column keep their
  behaviour. One shell value is the decided exception, not an incidental
  one (R19): the sub-`1280px` nav-spacing rule from D-29.
- **Operation surface.** No new operation, path, field, parameter, or
  error code: the five reads above are used exactly as contracted, and
  the view calls no write operation at all. `ModifyReservation`,
  `CancelReservation`, `MarkNoShow`, check-in/out, and room assignment
  stay with their own flows (issue #648 scope, "Out").
- **Schema, events, migrations.** None. The register persists nothing:
  the range, the selection, and the rows live in the view's own state
  only.
- **Services.** Reservations, Rooms, Stay, and Guests keep their code.
  In particular the calendar read keeps its in-memory iteration and its
  `ORDER BY`-free query (24.2), because ordering is a screen concern.
- **Lifecycle.** No state is added. The register renders the existing
  reservation lifecycle (`confirmed`, `checked-in`, `closed`,
  `cancelled`, `no-show`) plus a catalogue fallback for anything else,
  and it never derives a state from dates
  (`docs/architecture/state-machine.md` [section 1.1](state-machine.md)).
- **The desk's other screens.** No change to the board, Stay, Book,
  Folio, Print, Rooms, or Manage behaviour. The shared helpers the
  register reuses keep their current callers' contracts (24.1).
- **No role gate.** The view writes nothing, so it adds no client-side
  role gate and every signed-in hotel role sees it. That is the opposite
  of the Manage screen's refusal path
  (section 19.7), which exists because Manage writes.

### 24.1 Which layer owns what

| Fact | Owner | Read / written where | May the screen assert it? |
|---|---|---|---|
| The bookings overlapping the range | Reservations | `QueryCalendar`; overlap predicate `arrival < dateTo && departure > dateFrom` (`services/reservations/internal/store/store.go:239-241`; Postgres `services/reservations/internal/store/postgres.go:336`) | No — it renders the entries the read returned |
| Row order and the 50-row cap | Desk | sort by `arrivalDate` then `reservationRef`, then slice 50 (`docs/product/booking-management-view.md` sections 3 and 5) | Yes, and it must: the read guarantees no order (map iteration `services/reservations/internal/store/store.go:338-355`; no `ORDER BY` at `services/reservations/internal/store/postgres.go:333-355`) |
| Guest name and quoted total | Reservations (frozen at booking) | `GetReservation` — the stored snapshot `guest.fullName` and `priceBasis.totalMinor` / `discountName` (`services/reservations/internal/handler/handler.go:173-182`; `contracts/http/GetReservation.json`) | Read-back only — never re-derived, never repriced |
| Room-type name | Rooms | `ListRoomTypes` (`contracts/http/ListRoomTypes.json`) | Read only |
| Assigned room | Stay, then Rooms | `ListArrivalsDepartures.inHouse` for `stayId -> roomId` (`services/stay/src/server.ts:42-60`, `services/stay/src/store.ts:432-439`), then `ListRoomsByState("occupied")` for `roomId -> number` | Read only; a row shows a room only when both reads agree (24.3) |
| The business date the in-house read uses | Desk | `localBusinessDate()` (`app/src/stay-options.ts:50-54`), the same value Main and Stay send | Yes — it is the desk business date, never the chosen range |
| The range's inclusive-nights mapping | Desk | `dateFrom` = first night, `dateTo` = last night + 1 day | Yes — the contract window is `[dateFrom, dateTo)` |
| Money and date rendering | Desk i18n | `formatVnd` (`app/src/i18n/index.ts:165-171`), `formatDeskDate` (`:179-187`) | Presentation only; the stored and wire values never change |
| The ninth tab's comparison allowance | This project's contract | `docs/technical/desk-ui-fact-schema.md` section 8 (committed text) | Yes |

Four load-bearing consequences of that ownership:

1. **The range mapping is one-way and must be applied in one place.** In
   product words the range is inclusive of both nights; the calendar
   window is half-open. A screen that sends the last night as `dateTo`
   silently loses that night, and a screen that sends `dateFrom` = first
   night - 1 silently adds the previous one. The view computes the pair
   once per apply from the two picked nights.
2. **The order and the cap are the screen's, and the cap bounds the
   read.** `QueryCalendar` returns every overlapping booking with no
   order guarantee, so the view sorts and slices before it issues the
   per-row reads; slicing after them would leave the fan-out unbounded.
   The same range therefore always reads the same 50 bookings.
3. **The assigned-room resolution is a point-in-time read, not a range
   read.** `inHouse` is the current in-house set for the business date
   (`services/stay/src/store.ts:432-439`), so it answers a booking that
   is in house now. A `closed` booking has no room to show because no
   list read exposes the room a departed guest held (G4), and a
   `confirmed` booking never has one because assignment is the desk's
   room-state write (section 23). Both read `—`.
4. **An empty in-house read is a legitimate answer, not a failure.** The
   calendar may still return `checked-in` rows for a range in the past,
   or for a stay that ended between the two reads. The row reads `—` and
   is not counted as a partial row; only a failed read is a failure
   (24.3).

### 24.2 The load composition, the range mapping, and the cap

- **One apply = one calendar read + one shared-map load + at most 50
  row reads.** The cap is the issue's bound on the per-row fan-out
  (risk register R-12), not pagination.
- **Shared maps, one read each per apply.** `ListRoomTypes` once per
  load (`app/src/views/DeskView.vue:996` is the precedent);
  `ListArrivalsDepartures { businessDate: localBusinessDate() }` and
  `ListRoomsByState { state: "occupied" }` as one pair, ordered stay
  first (the room id comes from the stay row, the number from the room
  read). That pair is the one the Folio/Print stay picker already reads
  (`app/src/stay-options.ts:85-153`), so the register consumes the
  committed path instead of a second copy: extract the pair into one
  exported helper returning the `stayId -> room number` map and the
  failed flag, and have `loadInHouseStayOptions` keep its guest-label
  loop on top of it. The register reads the map only: it must not call
  `loadInHouseStayOptions`, because that helper resolves one `GetGuest`
  per in-house stay (`app/src/stay-options.ts:63-82`, `:144`) for
  labels the register already has from its row reads — a per-stay guest
  fan-out the register would pay for nothing. One read pair, one
  degradation rule, and no new guest read.
- **Default range.** On entry, the business date through six nights
  after it (`localBusinessDate()`, `app/src/stay-options.ts:50-54`), so
  `dateFrom` = business date and `dateTo` = business date + 7 days. The
  screen reads on entry; it never lands on a blank page waiting for
  input.
- **Validation.** Both fields are required and the last night must not
  be before the first; an invalid range sends nothing
  (`desk.bookings.range_invalid`).
- **Order of work.** Validate, clear the selection and the detail (a
  detail read back for a row the new range no longer lists would
  contradict the list), read the calendar, then sort and cap, then issue
  the shared-map reads and the ≤50 row reads in parallel. The calendar
  read decides whether there is a list at all; the remaining reads are
  independent of each other and a failure in one degrades only the
  cells it owns.
- **In-flight.** The apply action and both fields are disabled while a
  list load runs, and a second click is a no-op; a row selection while a
  detail read is in flight is a no-op in the same way.
- **No polling and no queue.** One read per apply and one per row
  selection. Nothing retries in the background: a failed read renders
  the plain read-error state with an explicit retry (FR-DSP-3,
  NFR-SHL-3).

### 24.3 Failure classes and what an empty cell means

Four failure classes, each owned by the read that failed:

| Class | Trigger | Rendering | Does the list survive? |
|---|---|---|---|
| List read failure | `QueryCalendar` fails: transport or offline (`code: "OFFLINE"`, `app/src/api/client.ts:159-168`), `5xx`, or a non-envelope reply | One plain sentence naming what could not be read plus one retry action (`desk.bookings.read_failed`, `desk.bookings.retry`); no row is invented, no zero-filled row is shown | No rows, but the shell and the rest of the desk stay usable |
| Shared-map failure | `ListRoomTypes`, `ListArrivalsDepartures`, or the occupied-room read fails | The affected column reads `cell_unreadable` and one notice above the list names that column (`desk.bookings.column_partial`, `{column}`, filled from the failed read's own heading `desk.bookings.col_room_type` / `desk.bookings.col_room`); every other cell still renders | Yes |
| Row read failure | `GetReservation` for one listed booking fails | The row keeps its calendar fields (reference, type id resolved from the map, dates, nights, state); the guest-name and total cells read `cell_unreadable`; the row is counted in the partial notice (`desk.bookings.row_partial`, `{count}`); the booking is never dropped | Yes |
| Detail read failure | `GetReservation` on selection fails | One sentence naming the booking (`detail_failed`, `{ref}`) plus one retry action; the list stays exactly as it was and the previous detail is not kept as if it were current | Yes |

A `401` is not one of these classes: the shared client signs the session
out and rethrows `UNAUTHENTICATED` (`app/src/api/client.ts:113-140`,
`:169`), the view rethrows instead of degrading
(`app/src/stay-options.ts:40-46` is the pattern), and the sign-in gate
takes over.

**An empty cell has exactly two meanings, and the view must pick one
deliberately:**

- **`—` — absent by rule.** The fact does not exist for this row and the
  screen says so with the plain glyph. `confirmed` (a type, not a room),
  `closed` (G4: no read exposes the departed guest's room), and a
  `checked-in` row whose `stayId` is missing from the in-house read or
  whose `roomId` is missing from the occupied read. Never an invented
  room, never an id.
- **`cell_unreadable` — absent by failure.** The read that owns the cell
  failed. The cell says so, the row stays, and the notice above the list
  states the count.

Two absences that are neither, with their rule:

- A successful row read whose snapshot carries no usable
  `guest.fullName` is a data defect, not a failed read. It renders the
  already catalogue-backed `desk.today.unknown_guest` wording
  (`app/src/stay-options.ts:56-58`) and never the `guestId` (the #372
  rule: no raw record id reaches the desk). It is not counted in the
  partial notice because nothing failed.
- A successful `ListRoomTypes` read that does not contain the row's
  `roomTypeId` cannot happen while room types have no delete (the Manage
  screen offers none, section 19.7), so it is treated as
  `cell_unreadable` rather than printing a UUID.

### 24.4 Target algorithm

1. On entry, default the range from the business date (24.2) and load.
2. Apply: validate the range; on failure show `range_invalid` and send
   nothing.
3. Clear the selection and the detail card.
4. `QueryCalendar { dateFrom: firstNight, dateTo: lastNight + 1 day }`.
   On failure, render the list read-error state with its retry and stop
   this load.
5. Sort the entries by `arrivalDate` then `reservationRef`; slice to 50;
   keep the entry count only to decide the `capped` sentence.
6. In parallel: `ListRoomTypes`; the
   `ListArrivalsDepartures { businessDate: localBusinessDate() }` ->
   `ListRoomsByState { state: "occupied" }` pair; one
   `GetReservation { reservationRef }` per capped entry.
7. Build one row per capped entry: reference from the calendar entry,
   guest and total from its row read, type name from the type map, room
   from the stay/room maps, nights from the dates, state chip from the
   catalogue. Resolve every absent value by 24.3.
8. On row selection, read `GetReservation { reservationRef }` fresh and
   render the detail card under the list. The read-back is authoritative
   over the row it came from; a failure renders the detail-error state
   and leaves the list untouched.
9. Nothing else: no write call, no second range, no refresh timer, no
   re-derivation of price or state.

### 24.5 Per-flow diagram — list read, happy path

```mermaid
flowchart TD
    A[Staff open the bookings screen; range defaults to business date + six nights  stay-options.ts:50-54] --> B[Apply validates the two nights  product spec section 4]
    B -->|missing or inverted| B1[Plain range sentence; nothing sent  desk.bookings.range_invalid]
    B -->|valid| C[QueryCalendar dateFrom first night, dateTo last night + 1  contracts/http/QueryCalendar.json; DeskView.vue:1025-1032]
    C -->|entries| D[Sort by arrival then reference; slice 50  product spec section 5]
    D --> E[ListRoomTypes once  DeskView.vue:996]
    D --> F[ListArrivalsDepartures businessDate, then ListRoomsByState occupied  stay-options.ts:85-153]
    D --> G[One GetReservation per capped row  BookView.vue:1026-1039]
    E --> H[One row per booking; cells resolved by 24.3]
    F --> H
    G --> H
    H --> I[Row chosen: fresh GetReservation and the detail card  product spec section 6]
```

Edge trace:

- A–B: `localBusinessDate()` is the same desk business date Main and
  Stay send (`app/src/stay-options.ts:50-54`); the pickers carry the
  Book screen's app-localized treatment (`app/src/views/BookView.vue:161-194`,
  `:539-575`).
- B–C: the half-open mapping of 24.2; the calendar read is the one
  `DeskView` already makes (`app/src/views/DeskView.vue:1025-1032`).
- C–D: ordering is mandatory because the read is unordered
  (`services/reservations/internal/store/store.go:338-355`,
  `services/reservations/internal/store/postgres.go:333-355`).
- D–E/F/G: the cap is applied before the reads, so the fan-out is
  bounded (24.2, G2 decision in 24.7).
- E/F–H: the maps are read once per apply, not once per row.
- G–H: the per-row read supplies the guest and the frozen total
  (`services/reservations/internal/handler/handler.go:173-182`).
- H–I: the detail is a second, fresh read of the same operation, never a
  copy of the row.

### 24.6 Per-flow diagram — failure and partial paths

```mermaid
flowchart TD
    A[Apply or entry load] --> B{QueryCalendar readable?}
    B -->|no: offline, 5xx, non-envelope| Z1[Plain read-error sentence with retry; no rows invented  desk.bookings.read_failed; api/client.ts:159-196]
    B -->|yes| C[Sort, cap, then read the maps and the rows]
    C --> D{Shared map readable?}
    D -->|no| E1[Affected column reads cell_unreadable; one notice names that column  desk.bookings.column_partial; product spec section 7]
    D -->|yes| E2[Column resolves from the map]
    C --> F{Row read readable?}
    F -->|no| G1[Row keeps calendar fields; guest and total read cell_unreadable; counted in the notice  desk.bookings.row_partial; product spec section 7]
    F -->|yes| G2[Row completes full]
    E1 --> H[List renders; no booking dropped]
    E2 --> H
    G1 --> H
    G2 --> H
    H --> I{Row chosen and detail read}
    I -->|read fails| J1[Detail-error sentence with retry; list unchanged  desk.bookings.detail_failed; product spec section 6]
    I -->|read succeeds| J2[Detail card renders the read-back]
    Z1 --> K[Retry re-runs the same apply]
```

Edge trace:

- B–Z1: the list failure is one state for the whole list; it never
  produces rows. The classification matches the shell's plain-words rule
  (`app/src/api/client.ts:186-196`).
- D/E1, F/G1: the two partial classes of 24.3. A partial row keeps its
  calendar facts, so the desk can still act on the booking.
- C–H: no booking in the capped set is ever silently dropped.
- H–J1: a detail failure never rewrites the list, and the previous
  detail is cleared rather than left as if current.
- K: the retry re-runs the same apply with the same range; it is a staff
  action, never an automatic poll.

### 24.7 Contract delta and the G2 decision

None. The change reads the five existing operations in the shapes the
contracts already carry:

| File | Change | Version effect |
|---|---|---|
| `contracts/http/QueryCalendar.json` | unchanged — `dateFrom`, `dateTo`, optional `roomTypeId`; the reply's `reservations[]` carries reference, type, dates, state, stay id | none |
| `contracts/http/GetReservation.json` | unchanged — the reply carries `guest`, `priceBasis`, state, `stayId` | none |
| `contracts/http/ListRoomTypes.json` | unchanged | none |
| `contracts/http/ListArrivalsDepartures.json` | unchanged — `inHouse[]` carries `stayId` and `roomId` (`services/stay/src/server.ts:42-60`) | none |
| `contracts/http/ListRoomsByState.json` | unchanged — `state: "occupied"`, `rooms[]` carries `roomId` and `number` | none |
| `contracts/errors/envelope.json` | unchanged — no new code; the view uses the existing statuses and codes | none |
| schema and migrations | none — nothing is persisted | none |

**G2 decision: keep the per-row `GetReservation` fan-out for v1.** The
register completes each row through one row read, bounded by the 50-row
cap (at most 54 reads per apply: one calendar, one type list, the two
calls of the in-house pair, ≤50 row reads). A `ListReservations` read
that returned guest, total, type, and assigned room in one call would
remove the fan-out, but it is a new operation with its own contract,
versioning, service work, and spec — T3, not this change. The trigger
for revisiting it is measured latency on the lab stack: if a full
50-row apply is noticeably slower than the other desk lists, the
follow-up is filed
against the Reservations contract with those measurements, and the
screen's cap stays the interim bound. Nothing in this delta pre-empts
that read: the view consumes the row fields through one small
"reservation summary" seam, so a future single-read backend can replace
the fan-out without touching the row rendering.

### 24.8 Verification plan

The implementation PRs create the register guards and re-pin the shell
guards the ninth tab moves. No service test changes: the five operations
are untouched.

Desk unit guards (`app/src/views/BookingsView.test.ts`, new; patterns:
`app/src/views/ManageView.test.ts` for a read/write screen's state
matrix, `app/src/views/DeskView.test.ts` for calendar reads):

- **Range mapping** — the apply sends `dateFrom` = first night and
  `dateTo` = last night + 1 day; the default range is the business date
  through six nights after it; an inverted or missing range sends no
  request and shows `range_invalid`.
- **One load, bounded reads** — exactly one `QueryCalendar`, one
  `ListRoomTypes`, one in-house pair, and one `GetReservation` per
  capped row; a second click while a read is in flight issues nothing;
  applying a new range clears the selection and the detail.
- **Row fields** — guest, reference, type name, assigned room for an
  in-house row, arrival, departure, nights, quoted total through
  `formatVnd`, and the state chip; a `confirmed` and a `closed` row read
  `—` for the room; a `checked-in` row whose stay is absent from the
  in-house read reads `—`, not a guessed room.
- **Ordering and cap** — rows sort by arrival then reference whatever
  order the read returned; a range with 51+ bookings renders 50 and the
  `capped` sentence; the 51st booking issues no row read.
- **Empty and failures** — the empty sentence names the range; a
  calendar failure renders `read_failed` plus a working retry; a failed
  map read marks the column `cell_unreadable` and counts it; a failed
  row read keeps the calendar cells and counts the row; a failed detail
  read renders `detail_failed {ref}` and leaves the list; a `401`
  rethrows to the gate and renders no local error.
- **Read-only** — the suite's fetch stub accepts only the five read
  paths; any write call fails the test, which is the `AC-BMV-7`
  no-write guard.
- **Catalogue parity** — every visible string resolves from
  `messages/en.json` and `messages/vi.json` with matching placeholders;
  `script/catalogue-coverage-check.sh` is the gate.

Shell and route guards to extend, never delete:

- `app/src/App.test.ts:179-207` — the rendered tab list moves from eight
  to nine with `Bookings` between `Book` and `Stay`, in the same VI and
  EN labels.
- `app/src/shell-restyle.test.ts:26-27` — the `EN_NAV` / `VI_NAV`
  arrays follow the same nine-tab order.
- `app/src/router.test.ts:155-175` — the `bookings` route carries
  `desk.shell.doc_title_bookings` with its fallback, and the route
  registry test sees the new path.
- `app/src/shell-restyle.test.ts` — new case for the narrow band (D-29):
  the suite reads the `@media screen and (max-width: 1279px)` block
  through its own band-scoped reader, because the existing assertion
  reads only the first matching rule body and would keep passing on the
  design value. It asserts the base `gap: 8px` / `padding: 10px 16px`
  still holds for the design band and `gap: 4px` / `padding: 10px 12px`
  inside the band, with the label, `10px` vertical padding, `44px`
  target, `8px` radius, inversion, pill, session control, and brand-only
  shrink rule unchanged. A first-match read of the narrow block is the
  negative control that fails it.
- `docs/product/desk-ui-pixel-faithful-restyle.md`'s 1200px rule — the
  first implementation PR carries the nine-tab measurement in both
  locales at the `1200px` band and the narrow band either side of the
  breakpoint (`1279px` and `1280px`), so the record shows the row
  fitting, nothing truncating or wrapping, and the design values
  returning at and above `1280px` (product spec section 3; risk
  register R-12; D-29).

Browser/lab guards (`app/e2e/bookings.spec.ts`, new; the
`app/e2e/manage.spec.ts:73` flow is the shape): a created booking is
found again on `/app/bookings` with its guest, type, dates, and total;
its row opens and the detail re-reads the same booking; an empty range
shows the plain empty sentence; a failed read is triggered by route
interception and renders plain catalogue words; the tab count, label,
and active pill are asserted; VI and EN screenshots of the screen are
recorded against the boards it borrows from
(`docs/product/booking-management-view.md` section 13).

Design facts: the schema entry is committed here; its consumer entry in
`app/e2e/design-facts.ts` (`NAV_TAB_ALLOWANCES`) lands in the
implementation PR that first renders the tab, because the gate diffs
against the running DOM and an allowance for an unrendered tab fails
`nav.order` and `nav.labels.bookings` (`app/e2e/design-facts.spec.ts:643-662`).
That split is the #590 precedent (schema in the spec PR #607, consumer
entry with the screen in #609). Until it lands, the gate keeps
asserting the seven boards and the `manage` allowance unchanged.

Stack and repo gates: `cd app && npm ci && npm run build && npm run lint
&& npm test`; the Playwright browser suite; `script/catalogue-coverage-check.sh`;
`script/markdown-link-check.sh`; `script/harness-conventions-check.sh`;
`git diff --check`.

### 24.9 Residual risks, closed copy gap, and re-tier trigger

- **R15 — the assigned room is a point-in-time reading.** The in-house
  pair is read once per apply, so a move made on another desk after the
  load shows the room the row read, not the room after the move, until
  the range is applied again or the page reloads. Accepted: the view is
  read-only and the next load corrects it; the cell never guesses, and
  the Stay screen remains the place where a move is seen immediately.
- **R16 — the register cannot show a departed guest's room.** No read
  exposes the room a `closed` booking held (G4), so the cell and the
  detail read `—` for it. Adding that fact is a new read and a separate
  change, not a widening of this one.
- **R17 — the fan-out is bounded, not removed.** ≤50 row reads per apply
  is accepted for v1 with the cap as the bound (24.7). The G2 trigger is
  measured latency; a single-read list operation would be T3.
- **R18 — closed: the partial-column notice is worded, and the row
  sentence keeps its scope.** The earlier gap was that the catalogue
  named only `desk.bookings.row_partial` (guest name and total) while
  24.3 asks a failed `ListRoomTypes` / in-house / occupied read to be
  stated in the same notice; using the row sentence there would
  misreport what failed. The copy now landed in
  `docs/product/booking-management-view.md` section 9 as
  `desk.bookings.column_partial` ("The {column} column could not be
  read."), with `{column}` filled from the failed read's own column
  heading (`desk.bookings.col_room_type`, `desk.bookings.col_room`), so
  the two classes stay distinct. The implementation therefore cites
  both keys and never merges them: the row class is one
  `row_partial` count, each failed column is its own `column_partial`
  sentence. The screen's full copy set is 41 new keys: 39
  `desk.bookings.*` plus `desk.shell.nav_bookings` and
  `desk.shell.doc_title_bookings`.
- **R19 — closed: the ninth tab at `1200px` (D-29).** Measured in the
  `1200px` desk band, the nine-tab row does not fit at the boards' nav
  spacing, and the owner decided on #648 to tighten that spacing below a
  `1280px` viewport instead of shortening the label. The decided shell
  change is one `@media screen and (max-width: 1279px)` block in
  `app/src/App.vue`: the inter-tab `gap` goes `8px` -> `4px` and each
  tab's side padding `10px 16px` -> `10px 12px`, which returns `8px` of
  width per tab to the row, so `1280px` and wider keep every design
  value byte for byte. Nothing else moves in that band: the label, the
  `10px` vertical padding, the `44px` target, the `8px` radius, the
  active-tab inversion, the locale pill, the session control, and the
  brand-only shrink rule all hold, and the tab never truncates or wraps
  silently. This is the one deliberate departure from the boards on the
  shell; because the boards stay read-only (D-12/D-15) the divergence is
  recorded in the specs rather than in a board file — product spec
  section 3 and
  `docs/product/desk-ui-pixel-faithful-restyle.md` section 4
  ("Narrow-width nav overrides"), with D-29 in
  `docs/project/decision-log.md`. The shorter-label alternative stays
  reserved to the owner and was declined for this change, and the
  overflow rule survives for a row that still overflows at the narrow
  spacing. The guard that keeps this decided value from drifting is the
  narrow-block assertion in 24.8.
- **Re-tier trigger.** A shape that needs a new operation or field, a
  stored register row, a paginated read, a server-side join, a new
  lifecycle state, or a migration is T3: it needs an ADR, the owner's
  `proposed -> accepted` flip, and its rollback note in the
  implementation PR. The decided shape needs none of these, which is why
  the tier stays T2 and the risk stays `risk-medium`.

## 25. Server-side reservation price authority (Refs #632)

Tier **T3 confirmed** (architectural: Reservations gains its first
synchronous read of Rates' pricing side and Pricing becomes the
authority for a money fact the booking stores; no schema, data-model,
lifecycle, or operation-shape change, and the contract change is
additive plus one new envelope code). ADR-0007
(`docs/architecture/decisions/adr-0007-server-side-reservation-price-authority.md`,
accepted 2026-11-24 on owner approval) records the decision; the
remaining start condition is the T3 `SPEC-GATE PASS` re-run. The finding is audit R2 of the #625
class (`#632`): `priceBasis.totalMinor` reached the booking from the
request body, was only checked for presence and `>= 0`, and the #600
room charge posts that frozen total. Product scope and done-conditions
are `docs/product/acceptance-criteria.md` section 18
(`AC-PRC-1`..`AC-PRC-5`) with D-30 in
`docs/project/decision-log.md`; the desk half is `AC-DSK-20` and
`docs/product/desk-ui-design-rollout.md` section 6.19. FR/NFR wording,
guard traceability, and release notes are sibling handoffs, so this
section records only the architect-owned delta.

Pre-implementation trace (`master` `5ecc9be`, kept as the finding's
evidence; its bullets name the code by symbol rather than by line, so
the trace stays readable after the implementation below moved it):

- The two write routes read the total out of the body:
  `priceBasis.totalMinor` plus a top-level `discountName` fallback on
  Create, the same pair on Modify, decoded by `nestedPrice`/`nestedDiscount`.
- Presence and `>= 0` were the only checks, on Create and on Modify; the
  validated value was handed to the store.
- The store persisted it verbatim and re-froze it on Modify under an
  unchanged-total comparison, writing the `priceBasis` change-history
  row with the actor.
- Nothing on the booking path quoted: the wired Rates client had one
  operation, `Check` for `CheckRestrictions` (5-second timeout), and
  boot wired only `svc.CheckRestrictionsHook`.
- `docs/architecture/lld.md` section 1 already listed
  `PricingService.QuotePrice` among Reservations' outbound calls and
  `docs/technical/integration.md` C1 already listed the operation; the
  call was never built. This section closes that drift rather than
  opening a new one.

### 25.1 Authority and scope

| Fact | Authority | Enforced where | May the client assert it? |
|---|---|---|---|
| What the stay costs | Rates `QuotePrice` | Rates price/plan/discount store, read at the booking write | No |
| The frozen price basis | Reservations (`reservations.reservations.price_basis`) | Reservations store write | No — the request total is compared and ignored |
| The discount name a booking keeps | Rates quote response | Reservations store write | No — the quote's applied name is stored |
| Room type, dates, discount selected | Desk | Validated by Reservations | Yes (inputs only) |
| Actor and time of a reprice | Admin session actor, as elsewhere | `reservation_changes` row, `updated_by`/`updated_at` | Yes (`actor`), residual R6-class |
| Availability / sellable units | Rates + the Reservations guard | unchanged (out of scope) | Yes (`sellableUnits`), unchanged |

Unchanged by this section, explicitly: the request and response field
shapes (the two price fields keep their names and types and simply
become advisory); the stored `priceBasis` shape (no per-night
breakdown, no plan name, no currency); the reservation schema and
migrations; the overbooking guard and `sellableUnits`; the desk's
matching path, which already quotes before it books
(`app/src/views/BookView.vue:806-829`, `:1012-1025`); and the #600
room-charge posting, which keeps posting the now-verified frozen total.

### 25.2 Write-step algorithm (as built)

Both write routes gain the same three pieces: a quote hook, a replay
pre-read, and one comparison. The capacity read landed with the sibling
availability change (#631, section 26) and keeps its place between the
replay pre-read and the quote. Order, and why each step sits where it
does:

1. **Field/date/price-shape validation** — unchanged
   (`internal/service/service.go:200-230` on Create, `:300-349` on
   Modify). A missing or negative total is still `VALIDATION_FAILED`
   naming `priceBasis`, so `PRICE_CHANGED` is only ever about an
   asserted total that disagreed.
2. **Effective inputs** (Modify only) — the post-change type and dates,
   an omitted field keeping the stored value, come from the existing
   computation (`internal/service/service.go:354-365`, reading the row
   at `:350`); the discount is the request's
   `priceBasis.discountName`, where omitted or null means no discount
   (the price basis is a full assertion of the new quote, and the desk
   already sends `discountName ?? null`,
   `app/src/views/BookView.vue:1012-1025`).
3. **`CheckRestrictions`** — unchanged, with the effective values
   (`internal/service/service.go:231-236`, `:366-371`). It keeps its place because a restriction
   refusal means re-quoting cannot help, and it keeps its
   `STATE_ILLEGAL` terms.
4. **Replay pre-read** — a new `Replay(key)` repository read
   (`internal/store/store.go:124-140` interface) resolving a
   non-empty `idempotencyKey` to its stored reservation with the same
   key-only lookup both stores already perform
   (`internal/store/store.go:250-257`,
   `internal/store/postgres.go:156-169`, `:515-525`). A hit returns the
   stored booking unchanged — no quote, no comparison, no
   `PRICE_CHANGED` for a booking that exists. The store's own replay
   check inside the guarded step stays exactly as it is, so a
   concurrent double submit still books once.
5. **`CheckRoomTypeSellability`** — the capacity read landed with #631
   (`docs/architecture/services/reservations.md` section 2) and keeps
   its place here, between the replay pre-read and the quote: the
   ceiling is `totalCount - len(blockedRooms)` for the effective type
   and dates (`internal/availability/client.go:56-86`), an unreadable
   answer refuses `UPSTREAM_UNAVAILABLE` (503) naming
   rooms/`CheckRoomTypeSellability` and writes nothing
   (`internal/availability/client.go:154-161`, nil hook
   `internal/service/service.go:141-146`), and a rooms 4xx passes
   through unchanged. A sold-out stay therefore never spends a Rates
   quote, and the quote step below costs nothing when the guard will
   refuse anyway.
6. **`QuotePrice`** — `POST {RATES_BASE_URL}/v1/rates/QuotePrice`
   with `{roomTypeId, arrivalDate, departureDate, discountName}` (no
   `ratePlanName`, matching the desk's own quote) and the caller's
   Bearer token forwarded, 5-second timeout, reusing the existing
   client and its configuration (`internal/pricing/client.go:110-143`,
   with the reused client and its 5-second timeout at `:27-40`;
   `cmd/server/main.go:49-51` — one client instance wired for two
   operations). The read stays outside the guarded store write: the
   store step is one mutex- or transaction-held critical section
   (`internal/store/store.go:250-252`), and holding it across a
   network call would stall every booking during a Rates outage.
7. **Compare** — `requestedTotalMinor` (the request's
   `priceBasis.totalMinor`, which presence validation has already
   required) against `quotedTotalMinor`. Equal: continue, storing the
   quote's `totalMinor` and `discountName`. Different: refuse
   `PRICE_CHANGED` (25.5) and write nothing.
8. **Unreadable Prices** — transport failure, timeout, 5xx, non-envelope
   reply, or an unwired hook refuses `UPSTREAM_UNAVAILABLE` (503)
   `{upstream: "rates", operation: "QuotePrice"}` and writes nothing.
   A definitive 4xx envelope is surfaced unchanged (25.5).
9. **Guarded store write** — unchanged: the overbooking count over
   active overlapping bookings under one mutex
   (`internal/store/store.go:258-267`), insert or update with the
   server total and discount name, the `priceBasis` change row on
   Modify, and the outbox event. The response reports the stored total
   (`quotedTotal` on Create, `recalculatedTotal` on Modify,
   `internal/handler/handler.go:209`, `:322`).

Service-side shape: the `Service` struct gains a `QuotePriceHook` next
to `CheckRestrictionsHook`
(`internal/service/service.go:59-73`), wired from the same client at
boot (`cmd/server/main.go:49-51`); a nil hook takes the fail-closed
branch like the restriction hook does today.

### 25.3 Create — happy path

```mermaid
flowchart TD
    A[Bearer token present, body decoded] --> B[Validate fields, dates, price shape]
    B --> C[CheckRestrictions with type and dates]
    C -->|pass| D{Idempotency key already stored?}
    D -->|no| N[CheckRoomTypeSellability: totalCount minus blockedRooms]
    N -->|read ok| E[QuotePrice type, dates, discount, caller token]
    N -->|unreadable| U3[503 UPSTREAM_UNAVAILABLE rooms/CheckRoomTypeSellability, nothing written]
    E -->|read ok| F{Request total equals quoted total?}
    F -->|yes| G[Store the quoted total and discount name]
    G --> H[200 reservationRef, quotedTotal]
    D -->|yes| R[200 the stored booking, its stored total]
```

Edge trace:

- A–B: Bearer presence and JSON decode (`internal/handler/handler.go:148-165`,
  `:62-110`); the same validation list as today
  (`internal/service/service.go:200-230`).
- B–C: the restriction call (`internal/service/service.go:231-236`;
  `internal/pricing/client.go:48-90`).
- C–D: the new replay pre-read (25.2 step 4) sits after the restriction
  check so a replay is gated like any other request, exactly as today,
  but is never re-priced.
- D–N: the capacity read landed with #631 (25.2 step 5); a replay
  returns before it, and an unreadable ceiling refuses 503 naming
  rooms/`CheckRoomTypeSellability` before any Rates quote is spent.
- N–E: the quote read with the caller's token forwarded
  (`internal/pricing/client.go:48-90` is the transport to mirror;
  `contracts/http/QuotePrice.json` is the shape).
- E–F: the comparison this section adds.
- F–G: `store.Create` receives the quote's `totalMinor` and
  `discountName` instead of `req.TotalMinor`/`req.DiscountName`
  (`internal/service/service.go:260-271`;
  `internal/store/store.go:281-282`).
- G–H: unchanged insert, `created` event, and response
  (`internal/store/store.go:273-305`;
  `internal/handler/handler.go:208-210`).
- D–R: a replayed key returns the stored record with its stored total
  (`internal/store/store.go:253-257`; the new pre-read narrows the same
  result to "Pricing is not consulted").

### 25.4 Create — refusal and failure path

```mermaid
flowchart TD
    A[Create attempt] --> B{Restriction check}
    B -->|refused| S[422 STATE_ILLEGAL, nothing written]
    B -->|unreadable| U[503 UPSTREAM_UNAVAILABLE, nothing written]
    B -->|pass| V{CheckRoomTypeSellability}
    V -->|unreadable| U3[503 UPSTREAM_UNAVAILABLE rooms/CheckRoomTypeSellability, nothing written]
    V -->|read ok| C{QuotePrice}
    C -->|unreadable, timeout, 5xx, unwired| U2[503 UPSTREAM_UNAVAILABLE rates/QuotePrice, nothing written]
    C -->|definitive refusal| P[Surface NOT_FOUND no_rate_price/no_rate_plan or VALIDATION_FAILED unchanged, nothing written]
    C -->|ok| D{Request total equals quoted total?}
    D -->|no| K[409 PRICE_CHANGED with both totals, nothing written]
    D -->|yes| G[Guarded store step]
    G -->|no unit left| O[409 CONFLICT naming type and dates, nothing written]
    G -->|stored| W[200 the server total]
```

Edge trace:

- B: unchanged restriction refusals (`internal/service/service.go:231-236`).
- V–U3: the capacity read (25.2 step 5, #631) keeps its fail-closed
  503 `UPSTREAM_UNAVAILABLE` naming rooms/`CheckRoomTypeSellability`
  (`internal/availability/client.go:56-86`, `:154-161`).
- C–U2: the fail-closed branch uses the existing
  `UPSTREAM_UNAVAILABLE` shape and the same 5-second-bounded transport
  (`internal/pricing/client.go:217-224` is the precedent; the new branch
  names `QuotePrice` in `details.operation`).
- C–P: a definitive Rates envelope keeps its code, message, and details
  (`services/rates/internal/store/store.go:271-279`, `:400-402`) —
  `NOT_FOUND` with `reason` `no_rate_price` or `no_rate_plan`, and
  `VALIDATION_FAILED` for an unknown discount or an ambiguous plan set.
- D–K: the disagreement refusal (25.5). Nothing is written: no row, no
  availability consumed, no `created` event, no idempotency record, so
  the key can be reused for the re-quoted attempt.
- G–O: the unchanged overbooking guard
  (`internal/store/store.go:258-267`).
- Rollback: none to run inside the service — every refusal happens
  before the store step, so there is no compensation path and no
  partial write (the same property section 4 records for today's
  refusals).

### 25.5 Modify — happy path and reprice

```mermaid
flowchart TD
    A[Body decoded, validation passes] --> B[Read the stored booking]
    B --> C[Effective type, dates, discount]
    C --> D[CheckRestrictions for the effective stay]
    D -->|pass| E{Idempotency key already stored?}
    E -->|no| N[CheckRoomTypeSellability for the effective stay]
    N -->|read ok| F[QuotePrice effective type, dates, discount]
    F -->|ok| G{Request total equals quoted total?}
    G -->|yes| H[Conditional store write with the quoted total]
    H --> I{Frozen total differs from the stored one?}
    I -->|yes| J[priceBasis change row with actor and time]
    I -->|no| K[No price row; dates/type/guest rows unchanged]
    J --> L[200 recalculatedTotal, the server total]
    K --> L
    E -->|yes| R[200 the stored booking unchanged]
```

Edge trace:

- A–B: handler decode plus validation
  (`internal/handler/handler.go:288-298`;
  `internal/service/service.go:300-349`), then the existing
  `store.Get` (`internal/service/service.go:350`).
- B–C: the existing effective-value computation
  (`internal/service/service.go:354-365`).
- C–D: the existing restriction call with those values
  (`internal/service/service.go:366-371`).
- E–F: the new pre-read plus the capacity read and quote (25.2 steps
  4–6), with the effective
  discount: the request's `priceBasis.discountName` when the object
  carries one, otherwise no discount — the price basis is a full
  assertion of the new quote, and the desk's own send already uses
  `discountName ?? null` (`app/src/views/BookView.vue:1012-1025`).
- G–H: the comparison, then `store.Modify` with the quote's total and
  the quote's applied discount name instead of the request's
  (`internal/service/service.go:392-404`).
- H–I–J: the existing change-history write, now fed by the server
  values (`internal/store/store.go:497-501`;
  `internal/store/postgres.go:619-623`), with the request actor.
- I–K: a total that does not move writes no price row, as today; a
  discount-name change that leaves the total identical also writes no
  row (recorded, not changed, by this section).
- L: `recalculatedTotal` reports the stored total
  (`internal/handler/handler.go:321-323`).
- E–R: a replayed key returns the stored booking unchanged
  (`internal/store/store.go:442-446` in-memory replay;
  `internal/store/postgres.go:515-528` Postgres replay).

### 25.6 Modify — refusal and failure path

```mermaid
flowchart TD
    A[Modify attempt] --> B{Booking found and confirmed?}
    B -->|no| N[404 NOT_FOUND or 422 STATE_ILLEGAL, nothing written]
    B -->|yes| C{Restriction check}
    C -->|refused or unreadable| S[422 STATE_ILLEGAL or 503, nothing written]
    C -->|pass| V{CheckRoomTypeSellability for the effective stay}
    V -->|unreadable| U3[503 UPSTREAM_UNAVAILABLE rooms/CheckRoomTypeSellability, nothing written]
    V -->|read ok| Q{QuotePrice for the effective stay}
    Q -->|unreadable| U[503 UPSTREAM_UNAVAILABLE rates/QuotePrice, nothing written]
    Q -->|definitive refusal| P[Surface the Rates refusal unchanged, nothing written]
    Q -->|ok| D{Request total equals quoted total?}
    D -->|no| K[409 PRICE_CHANGED with both totals, nothing written]
    D -->|yes| G[Conditional store write]
    G -->|no unit left| O[409 CONFLICT, nothing written]
    G -->|stored| W[200 recalculatedTotal]
```

Edge trace: the same branches as 25.4, with the Modify-specific
difference that every refusal leaves the stored dates, type, guest,
discount, and total untouched, because the quote and comparison run
before the store step (`internal/store/store.go:439-515` collects the
changes inside the guarded step only). A replayed key on a repetition
of the same change returns the stored booking instead of re-quoting
(25.5, E–R).

### 25.7 Contract delta

| File | Change | Version effect |
|---|---|---|
| `contracts/http/CreateReservation.json` | `priceBasis` stays required for the deprecation window but becomes advisory ("compared with the Rates quote, never stored"); `priceBasis.discountName` likewise advisory; the error set gains `PRICE_CHANGED` (409, details `roomTypeId`, `arrivalDate`, `departureDate`, `requestedTotalMinor`, `quotedTotalMinor`); `UPSTREAM_UNAVAILABLE` (503) is already listed (`:136`) for the availability read, so only its `when` sentence extends to name `rates`/`QuotePrice` | none — the file already carries `1.2` (`:4`), bumped by the availability delta (section 26, landed as #716); `PRICE_CHANGED` is additive and rides that version, so no second bump, the same convention as `CheckOut` (21.5 and 22.5 both stated `1.0 -> 1.1`, and one bump landed) |
| `contracts/http/ModifyReservation.json` | same delta on `priceBasis` and its `discountName`, with the note that an omitted or null `discountName` means the new quote carries no discount (the price basis asserts the whole new quote); same error delta, `UPSTREAM_UNAVAILABLE` already listed at `:129` | none — already `1.1` (`:4`), bumped by the same availability delta |
| `contracts/http/QuotePrice.json` | unchanged shape (still `1.0`); now also consumed server-side by Reservations (C1) instead of only by the desk | none |
| `contracts/errors/envelope.json` | add `PRICE_CHANGED` to the code enum (`:9`) and `409` to `statusMapping`; `UPSTREAM_UNAVAILABLE` (503) is already registered (`:9` in the `code` enum, `:27` in `statusMapping`) by #627, so no code or mapping is added for it here; the file carries no version field | none |
| `contracts/openapi.yaml` + `frontend/docs/openapi.yaml` mirror | mirror the two operation deltas byte-identically (`script/openapi-route-check.sh`) | follows the two operation versions (`1.2` / `1.1`); no separate bump |
| Service messages (`services/reservations/internal/messages/en.json`) | the refusal sentence for `error.price.changed`; user-visible strings come from the catalogue (`NFR-I18N-1`) | none |

No schema, table, column, migration, or event change. The stored
`priceBasis` keeps its shape, so `GetReservation`, the calendar, the
#600 room-charge posting, and the reporting read model read the same
fields they read today.

### 25.8 Verification plan

Reservations service guards (the implementation PR creates them; the
existing create/modify blocks are
`services/reservations/internal/service/service_test.go` and
`services/reservations/internal/store/store_test.go`):

- **Forged low** — request total `0` while the quote returns `6000`:
  409 `PRICE_CHANGED` with `requestedTotalMinor: 0`,
  `quotedTotalMinor: 6000`, no row stored, no availability consumed, no
  `created` event.
- **Forged high** — request total above the quote: the same 409.
- **Matching** — request total equals the quote: 200; the stored
  `priceBasis` equals the quote's `totalMinor` and its `discountName`.
- **Legitimate zero** — a complimentary discount quotes `0` and the
  booking is stored at `0` (proving zero is a quote value, not a
  missing one).
- **Replay** — the same `idempotencyKey` for a stored booking returns it
  at its stored total and the quote hook is never called again.
- **Unreadable Pricing** — transport failure, timeout, 5xx, non-envelope
  reply, and an unwired hook each refuse 503 `UPSTREAM_UNAVAILABLE` with
  `details.upstream: rates`, `details.operation: QuotePrice`, and store
  nothing.
- **Definitive refusals** — `NOT_FOUND` with `reason: no_rate_price`,
  `NOT_FOUND` with `reason: no_rate_plan`, `VALIDATION_FAILED` for an
  unknown discount, and `VALIDATION_FAILED` naming `ratePlanName` for an
  ambiguous plan set each pass through unchanged and store nothing.
- **Modify reprice** — a date change that moves the price stores the new
  quote total and writes one `priceBasis` change row carrying the
  actor; a forged total on the same change refuses 409 and leaves the
  stored row untouched; an unreadable Pricing refuses 503 with the row
  untouched.
- **Unchanged pins** — the overbooking guard still refuses `CONFLICT`,
  the restriction refusal stays `STATE_ILLEGAL`, and the postgres parity
  block keeps the in-memory and row-store behaviour identical.

Desk and downstream pins that stay green: `app/src/views/BookView.test.ts`
(the existing quote flow; the `PRICE_CHANGED` recovery is `AC-DSK-20`
and ships with the desk half), the #600 room-charge guards, and the
`AC-RES-1`, `AC-RES-2`, `AC-DSK-13`, `AC-DSK-19`,
`AC-CKO-1`/`AC-CKO-2` pins.

Stack gates: `cd services/reservations && go build ./... && go vet ./... && go test ./... && test -z "$(gofmt -l .)"`;
`script/contract-check.sh`; `script/openapi-route-check.sh`;
`script/markdown-link-check.sh`; `script/catalogue-coverage-check.sh`.
The qa-lead traceability row for #632 is a sibling handoff and must
cite the guards above by `file:line` at the merged head.

### 25.9 Residual risks and rollback

- **R9 — booking availability now depends on Rates.** A Rates outage
  refuses every create and modify while it lasts; bookings already
  stored stay readable, cancellable, and checkable-in. Accepted for a
  money path: the offline-first cached-value rule (`NFR-AVL-1`) does not
  extend to an unverified price, and the mitigation is an availability
  alert rather than a cached total (the ADR-0005 D4 shape).
- **R10 — an ambiguous plan set refuses booking.** When several rate
  plans price the type and no `ratePlanName` is named, `QuotePrice`
  answers `VALIDATION_FAILED` naming `ratePlanName`
  (`services/rates/internal/store/store.go:402`), and a reservation
  cannot carry a plan name, so the booking is refused. This is not a
  new failure mode: the desk's own quote omits `ratePlanName` too
  (`app/src/views/BookView.vue:806-829`), so such a hotel already
  cannot quote on the desk; re-open when a reservation records a plan.
- **R11 — the quote and the write are one request apart.** A rate edit
  landing between the quote and the store write is not seen by that
  booking; bounded by reading immediately before the write on a
  single-desk installation, and `BR-13` freezes whatever was quoted
  either way.
- **Actor provenance** — the reprice row's `actor` is the request's
  actor, asserted rather than token-bound, the same residual R6 that
  ADR-0005 records; not widened by this change.
- **Rollback**: revert the single implementation PR. No schema, column,
  migration, or stored shape is involved in either direction; the desk's
  `PRICE_CHANGED` branch is inert when the service never raises the
  code, and bookings frozen at a caller-supplied total keep their totals
  and are repriced only when staff next modify them.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-990

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-1017

## 26. Server-side reservation availability (Refs #631)

Tier T3 (architectural: the overbooking decision's ceiling moves from a
request field to another module's recorded inventory, adding one
synchronous module-to-module read with a fail-closed refusal; no schema
or data-model change; the contract change is additive only). ADR-0006
(`docs/architecture/decisions/adr-0006-server-side-availability-derivation.md`,
accepted 2026-11-24) records the source choice and the seam. The finding
is audit item R1: `sellableUnits` reached the guard from the request
body and was the guard's only ceiling, so a caller that sent a large
number overbooked. Product conditions
`AC-OVB-1`..`AC-OVB-3` (`docs/product/acceptance-criteria.md` section
19) and decision D-31 are sibling artefacts, as are the FR/NFR wording
(`business-analyst`), guard traceability (`qa-lead`), and the release and
rollback note (`release-manager`); this section records only the
architect-owned delta.

### 26.1 Which service decides what

| Fact | Authority | Enforced where | May the client assert it? |
|---|---|---|---|
| Units of a room type for a date range | Rooms (`rooms.rooms` + `rooms.blocks`) | Rooms answers `CheckRoomTypeSellability`; Reservations reads it | No |
| Which units a reservation holds | Reservations (`reservations.reservations`) | The store's overlapping-row count (section 26.2 step 6) | No |
| The booking decision | Reservations | One critical section: count + insert | No |
| Which room type, dates, guest | Client | Reservations validates shape and existence | Yes |
| Idempotency key | Client | The store's replay lookup | Yes |
| Session actor | Admin session token | Body `actor` today; token binding is residual risk R6 | Yes (`actor`), today |

### 26.2 Guard algorithm (target)

1. Validate the request as today — room type, dates, price basis,
   mandatory guest fields, hotel-mandatory guest fields
   (`services/reservations/internal/service/service.go:197-227`).
2. Resolve the effective room type and dates: the request's value where
   supplied, otherwise the stored row's
   (`services/reservations/internal/service/service.go:354-365`).
3. Consult the Rates stay-restriction check first, unchanged
   (`service.go:231-236` on Create, `:366-371` on Modify), so a
   restricted stay still refuses as `STATE_ILLEGAL` naming the
   restriction before capacity is consulted.
4. Read the ceiling:
   `POST {ROOMS_BASE_URL}/v1/rooms/CheckRoomTypeSellability` with
   `{roomType: <effective type id>, dateFrom: <effective arrival>,
   dateTo: <effective departure>}` and the caller's Bearer token
   forwarded, five-second timeout
   (`services/reservations/internal/availability/client.go:36-42`,
   `:56-86`). `ROOMS_BASE_URL` defaults to `http://rooms:8085` (compose
   service `rooms`, `deploy/compose.yaml:96-106`) and is wired at boot
   beside `RATES_BASE_URL`
   (`services/reservations/cmd/server/main.go:45-56`; compose env
   `deploy/compose.yaml:46`, `:50`).
5. Fail closed on an unread ceiling: transport error, timeout, 5xx,
   unparseable body, a reply whose `totalCount` / `blockedRooms` are not
   as specified, or an unwired client -> `UPSTREAM_UNAVAILABLE` 503 with
   `{upstream: "rooms", operation: "CheckRoomTypeSellability"}` and
   nothing written (`availability/client.go:154-161`;
   `service.go:141-146`). A Rooms 4xx envelope is surfaced unchanged (a
   rejected session stays `UNAUTHENTICATED`, an unknown type stays
   `NOT_FOUND`). No earlier ceiling is reused and the request's number
   is never a fallback.
6. Derive and guard: ceiling `= totalCount - len(blockedRooms)`; pass it
   to the store, which counts overlapping `confirmed` + `checked-in`
   rows for the type and dates **excluding the reservation itself on
   Modify** and inserts only when the count is below the ceiling
   (`services/reservations/internal/store/store.go:258-267` and `:466-475`;
   the Postgres transaction twins at
   `services/reservations/internal/store/postgres.go:145-276` and
   `:504-671`). A ceiling of `0` is a sold-out answer: `CONFLICT` 409
   naming the type and dates (`store.go:267-272`, `:475-480`), never a 5xx.
7. Ignore the request's `sellableUnits` for the decision. It is
   shape-validated only when present (integer `>= 0`, otherwise
   `VALIDATION_FAILED` naming the field) and does not reach the store
   (`services/reservations/internal/handler/handler.go:437-449`;
   `service.go:191-196`): the store's `input.SellableUnits < 1`
   validation and the handler's absent-means-zero default are gone, and
   the ceiling arrives as `CreateInput.Ceiling` / `ModifyInput.Ceiling`
   (`store.go:71-85`, `:105-118`).
8. Keep the idempotency replay inside the store (no second unit
   consumed) and keep the read before the store call, so the ceiling is
   evaluated on every attempt, replay included.

**Counted states stay as built.** The guard counts `confirmed` and
`checked-in` rows and nothing else (`activeState`, `store.go:243-245`;
`postgres.go:173`, `:572`), so a cancelled, no-show, or closed
reservation releases its unit while an in-house guest keeps holding its
own. `AC-OVB-1` words that same set — a cancelled, no-show, or closed
reservation "releases its held unit exactly as today", a checked-in one
"keeps holding its unit exactly as today, because the in-house share of
a room type must not be subtracted from the recorded capacity twice"
(`docs/product/acceptance-criteria.md` section 19; `BR-47`) — so the
criterion, `FR-OVB-1`, and this design read the same at the gate. The
state set stands because the consumed inventory reply carries no
date-ranged occupancy fact — room state is current-state, blocks are
date-ranged (`services/rooms/src/store.ts:345-405`) — so letting room
state deduct the in-house share would subtract it twice and shrink every
future date range until release.

### 26.3 Happy path (create or modify with a readable ceiling)

```mermaid
flowchart TD
    A[Bearer token present, body parsed] --> B[Validate fields, dates, guest, price basis]
    B --> C[Restriction check passes]
    C --> D[Read ceiling: Rooms CheckRoomTypeSellability for the effective type and dates]
    D -->|read ok| E[Ceiling = totalCount - blockedRooms, taken plus block holds]
    E --> F{Overlapping confirmed and checked-in rows below the ceiling?}
    F -->|yes| G[Insert confirmed row plus created event in one critical section]
    F -->|no| H[409 CONFLICT naming type and dates, nothing written]
    G --> I[200 reservationRef and quotedTotal]
```

Edge trace:

- A–B: Bearer presence
  (`services/reservations/internal/handler/handler.go:141-152`); field,
  date, price, and guest validation
  (`services/reservations/internal/service/service.go:200-230`).
- B–C: restriction check (target unchanged, `service.go:231-236`).
- C–D: the ceiling read
  (`services/reservations/internal/availability/client.go:56-95`,
  patterned on `services/reservations/internal/pricing/client.go:38,52-59`);
  request and response shape `contracts/http/CheckRoomTypeSellability.json`.
- D–E: `totalCount` and `blockedRooms` are the date-ranged facts
  (`services/rooms/src/store.ts:343-356`); the derived `sellableCount`
  is not consumed (ADR-0006 D2).
- E–F–G: the guarded store step (`internal/store/store.go:250-305`;
  Postgres `internal/store/postgres.go:145-276`).
- F–H: `booked >= Ceiling` -> `CONFLICT` naming type and dates
  (`store.go:267-272`, `:475-480`), no row, no event.
- G–I: response fields (`internal/handler/handler.go:208-210`).

### 26.4 Failure and rollback paths

```mermaid
flowchart TD
    A[Capacity read CheckRoomTypeSellability] -->|unreachable, timeout, 5xx, unparseable, unwired| U[503 UPSTREAM_UNAVAILABLE, nothing written]
    A -->|4xx envelope| P[Surface the provider refusal unchanged]
    A -->|ok| B{Ceiling above zero?}
    B -->|no| S[409 CONFLICT sold out, nothing written]
    B -->|yes| C{Count below ceiling?}
    C -->|no| S
    C -->|yes| G[Insert plus event]
    D[Request sellableUnits large or absent] -.->|ignored| A
```

Edge trace:

- A–U: fail closed on an unread ceiling (ADR-0006 D4; the
  Reservations -> Rates precedent returns the same code,
  `internal/pricing/client.go:217-224`; this seam's refusal is
  `internal/availability/client.go:99-160`). Nothing is written because
  the read precedes the store call.
- A–P: a provider refusal keeps its code and details, so the desk acts
  on the same envelope (for example `UNAUTHENTICATED`).
- A–B–S: a type with no sellable unit for those dates is a legitimate
  sold-out answer, not an outage — `CONFLICT`, never 503.
- D–A: the request's number never raises or lowers the ceiling; an
  inflated value cannot add a unit and a low or absent one cannot
  refuse a bookable stay.
- Rollback: revert the single implementation PR. The previous guard
  behaviour returns with the request's number; the desk still sends the
  field, and no data migration exists in either direction.

### 26.5 Contract delta

| File | Change | Version effect |
|---|---|---|
| `contracts/http/CreateReservation.json` | `sellableUnits` required -> optional and advisory ("ignored; the server derives the ceiling from Rooms"); errors add `NOT_FOUND` (404, an unknown room type refused by Rooms and surfaced unchanged) and `UPSTREAM_UNAVAILABLE` (503) | minor (1.1 -> 1.2, ADR-0004 D1) |
| `contracts/http/ModifyReservation.json` | same delta for the new type and dates; its existing `NOT_FOUND` row now also covers an unknown new room type | minor (1.0 -> 1.1) |
| `contracts/http/CheckRoomTypeSellability.json` | shape unchanged; gains a server-side consumer (integration C2 becomes live) | none |
| `contracts/errors/envelope.json` | unchanged — `UPSTREAM_UNAVAILABLE` (503) is already in the enum and `statusMapping` (#627), so no contract file edit comes from this change | none |

No schema, table, migration, or event change; the reservation row, its
state set, the change history, and the outbox payloads are untouched.

### 26.6 Verification plan

Reservations guards (as built in the #631 implementation PR: the
suites are `services/reservations/internal/store/store_test.go`,
`internal/store/postgres_test.go`, `internal/service/service_test.go`,
`internal/handler/handler_test.go`,
`internal/handler/handler_availability_test.go`,
`internal/availability/client_test.go`, and
`internal/pricing/client_test.go`):

- **Inflated input, create** — request `sellableUnits: 999` against a
  ceiling of 1 held by one confirmed row: 409 `CONFLICT`, nothing
  written, so the client number buys no unit.
- **Inflated input, modify** — the same on `ModifyReservation` into
  sold-out dates or a sold-out type: 409 `CONFLICT`, the reservation
  keeps its dates, type, guest, and price, and no change-history row is
  written.
- **Low input** — request `sellableUnits: 1` with two units free: 200,
  so a small number refuses nothing.
- **Absent input** — no `sellableUnits` in the body: 200 (an advisory
  field never decides), and `sellableUnits: -1` or a non-integer: 400
  `VALIDATION_FAILED` naming the field.
- **Zero capacity** — Rooms answers `totalCount` 2 with both rooms
  blocked: 409 `CONFLICT`, not 503.
- **Unreadable source** — Rooms unreachable, timing out, answering 5xx,
  answering a body without integer `totalCount`/`blockedRooms`, and an
  unwired client: 503 `UPSTREAM_UNAVAILABLE` with
  `{upstream: "rooms", operation: "CheckRoomTypeSellability"}`, nothing
  written.
- **Provider 4xx** — Rooms answers `NOT_FOUND` for an unknown type and
  `UNAUTHENTICATED` for a rejected session: both surfaced unchanged,
  and a `Create`/`Modify` naming an unknown room type answers the
  contract's `NOT_FOUND` 404 (`TestUnknownRoomTypeSurfacesNotFound`).
- **Atomicity** — two simultaneous last-unit creates (and two
  simultaneous modifies into the last unit): exactly one 200 and one
  409 `CONFLICT`.
- **Replay** — the same `idempotencyKey` returns the original record and
  consumes no second unit (the read order is documented above).
- **Cancelled / no-show / closed rows** — a cancelled, no-show, or
  closed row stops counting against the ceiling (its unit is sellable
  again); a checked-in row keeps counting (the counted state set above).

Desk guards stay green unchanged: `app/src/views/BookView.test.ts`
(the sold-out refusal and the sent `sellableUnits` assertions),
`app/src/book-restyle.test.ts`, `app/e2e/book.spec.ts`,
and the booking step of `script/e2e-desk-loop.sh`, tracing to
`AC-OVB-3`.

Stack gates: `cd services/reservations && go build ./... && go test ./...
&& go vet ./... && gofmt -l .`; `cd services/rooms && npm ci && npm run
build && npm test && npm run lint`; `script/contract-check.sh`;
`script/markdown-link-check.sh`. The qa-lead traceability row for #631 is
a sibling handoff and must cite the guards above by `file:line` at the
merged head.

### 26.7 Residual risks

- **R-OVB-1 — a fail-closed dependency in the booking path.** A Rooms
  outage refuses new bookings and modifications. Accepted by product risk
  R-14 (`docs/project/risk-register.md`): a booking against a capacity
  nobody verified is worse than a refused booking, the desk shows its
  existing plain request-failed sentence, and the runbook's restart
  order (release-manager handoff) covers the source. An alert or a
  capacity-specific sentence is a follow-up, never a silent fallback.
- **R-OVB-2 — range-wide ceiling, not per night.** The ceiling is a
  scalar for the whole stay and the guard counts overlapping rows, so a
  stay is judged on the range-wide net-of-blocks count: a block on any
  night removes that room from the whole range (the same conservatism as
  today's `sellableCount`, `services/rooms/src/store.ts:343-356`).
  Per-night precision needs per-date inventory and a per-night guard —
  a separate change, not this one.
- **R-OVB-3 — the desk figure and the ceiling can differ.** The desk
  pre-check consumes `sellableCount` while the guard consumes
  `totalCount - blockedRooms`. After #636 the displayed number can be
  lower than the guard's ceiling (room state excluded from the display,
  not from the ceiling). The guard's number is the ceiling on held
  units; the desk's is a pointer for staff. #636 must keep
  `blockedRooms` semantics as its own conditions state.
- **R-OVB-4 — a replay during an outage.** Because the read precedes the
  store call, an idempotent replay of an already-committed booking
  refuses 503 while Rooms is unreachable instead of returning the stored
  record. Nothing is written and no unit is consumed; the retry after
  recovery returns the original.
- **R-OVB-5 — an ignored field still in the contract.** A future consumer
  could mistake `sellableUnits` for authoritative. Removal is the
  follow-up #631 names; until then the field's contract description says
  it is advisory.
- **R-OVB-6 — a block created after the read.** A block recorded between
  the capacity read and the insert does not retro-refuse that booking.
  Bounded by reading immediately before the guarded write and by
  single-desk, single-property scale; the same class as ADR-0005 R5.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-941

## 27. Folio writes verify the stay (Refs #634)

Tier **T3 confirmed**: Billing gains its first runtime outbound read of
Stay and a new fail-closed dependency edge on the money path, with a new
contract error set; no data-model change, no new operation, no schema,
no migration, and no event change. ADR-0008
(`docs/architecture/decisions/adr-0008-folio-write-stay-verification.md`,
accepted 2026-11-26) records the decision; the implementation PR starts
after the T3 `SPEC-GATE PASS` on #634. Product done-conditions
are `docs/product/acceptance-criteria.md` section 20
(`AC-FWV-1`..`AC-FWV-7`) with D-32 in
`docs/project/decision-log.md`; FR/NFR wording is the
`business-analyst` handoff, guard traceability the `qa-lead` handoff, and
the release and availability notes the `release-manager` handoff. This
section records only the architect-owned delta.

### 27.1 Which layer owns what

| Fact | Authority | Enforced where | May the client assert it? |
|---|---|---|---|
| Whether a stay exists, and its lifecycle state | Stay (`stay.stays.state`) | Stay `GetStayRef` (`services/stay/src/store.ts:406-423`) | No — `stayId` selects the stay, it does not prove it |
| A folio's existence, lines, and balance | Billing (`billing.folios`, folio lines) | Billing inserts | No |
| Whether a folio write may land at all | Billing, from Stay's read | The verify-before-write guard (27.2) | No |
| The recorded open-balance approval | Billing (`billing.folios.open_balance_approval`) | Billing write; the #601 provenance rule is unchanged | No — #625 owns who may approve |
| The stay's close | Stay | Conditional `in-house -> closed` flip | No |
| A well-formed stay id | Billing | `stayUuid` before any call (`service/BillingService.java:86-92`) | Yes (`stayId`) |
| The session actor | Admin session token | Body `actor` today; token binding is residual risk R6 | Yes (`actor`), today |

### 27.2 Target algorithm

Per route, in order — shape validation, stay verification, idempotency
claim, then the writes:

| Route | Shape checks first (unchanged) | Stay read | Writes that follow |
|---|---|---|---|
| `GetFolioBalance` (`web/BillingController.java:74`) | `stayId` UUID, `actor` (`service/BillingService.java:174-184`) | only when the stay carries no folio (`findFolioByStayOrNull` miss, `repo/BillingRepository.java:81-84`) | `ensureFolio` for a verified in-house stay |
| `PostCharge` (`web/BillingController.java:81`) | `itemKind`, `itemName`, `amountMinor`, defined charge item (`service/BillingService.java:186-205`) | every request | key claim (`service/FolioWriter.java:64-70`), charge insert, balance movement, `folio.charge-posted` (`:71-83`) |
| `RecordPayment` (`web/BillingController.java:89`) | `method`, positive `amountMinor` (`service/BillingService.java:208-219`) | every request | key claim (`service/FolioWriter.java:93-98`), payment insert, balance movement, `folio.payment-recorded` (`:99-104`) |
| `RecordOpenBalanceApproval` (`web/BillingController.java:141`) | `approvedBy`, `role` (`service/BillingService.java:286-295`) | every request | key claim (`service/FolioWriter.java:118-125`), `recordApproval`, `folio.approval-recorded` (`:126-131`) |

The verification call:

- `POST {STAY_BASE_URL}/v1/stay/GetStayRef` with `{"stayId": "<uuid>"}`,
  `Content-Type: application/json`, and the caller's `Authorization`
  header forwarded verbatim — the established shape
  (`services/reservations/internal/pricing/client.go:48-80`;
  `docs/technical/integration.md` C8).
- `STAY_BASE_URL` defaults to `http://stay:8084` on the compose network
  (the port Stay publishes, `deploy/compose.yaml:81`) and is wired on the
  `billing` service the way Stay wires `RESERVATIONS_BASE_URL`
  (`deploy/compose.yaml:84-85`, `:116-121`).
- Timeout 2 seconds, so a stuck Stay cannot push a charge posting or a
  payment past `NFR-PERF-1`'s 3-second bound; it matches the #646
  completion timeout and leaves the local write inside the remainder.
- The call runs **outside** the route's database transaction. Holding a
  Hikari connection open across a call that may take the full timeout
  would starve the 10-connection billing pool
  (`config/DatabaseConfig.java:55`) under the `NFR-PERF-1` load of five
  signed-in staff, and rolling back a transaction that never wrote is
  noise. Implementation shape: the existing transactional body moves to
  a transactional writer bean and `BillingService` keeps the step order
  (validate, verify, delegate); the bean's name is the implementer's
  choice, and the seam the guards mock is the stay-verification client
  interface.

Answer classification (ADR-0008 D3/D4), applied to every route the same
way:

| Stay's answer | Billing's answer | Writes |
|---|---|---|
| `200` stay link, state `in-house` | continue the route | the route's own writes |
| `404` `NOT_FOUND` whose `details.stayId` equals the requested id | `404 NOT_FOUND`, details `{upstream: "stay", stayId}` | none |
| `422` `STATE_ILLEGAL` | `422 STATE_ILLEGAL`, details `{upstream: "stay", stayId, state}` | none |
| `404` `NOT_FOUND` naming a different stay, or with no `stayId` | `503 UPSTREAM_UNAVAILABLE` (wiring fault, not a stay fact) | none |
| `401` / `403` / any other `4xx` envelope | surfaced unchanged, code and details | none |
| transport failure, timeout, `5xx`, non-envelope body, unreadable JSON, unwired client | `503 UPSTREAM_UNAVAILABLE`, details `{upstream: "stay", operation: "GetStayRef"}` | none |

`UPSTREAM_UNAVAILABLE` messages come from the message catalogue like
every other refusal (`docs/technical/error-handling.md` section 1;
`NFR-I18N-1`), never a hard-coded English sentence.

Where the product conditions overlap, this is the reading the
implementation follows, and `product-owner` confirms it at the spec
gate: `AC-FWV-5` settles the read of an **existing** folio — it is
served from Billing in every stay state, so a Stay outage never blocks
the departure invoice or a receipt — and `AC-FWV-3`'s "open the folio
balance" clause therefore binds the **folio-creating** read, which does
fail closed for a stay with no folio. Serving an existing folio can
never produce an unverified folio, which is the outcome `AC-FWV-3`
exists to prevent, and the alternative — refusing a departed guest's
invoice because Stay is briefly down — would fail `AC-FWV-5` and the
print path the desk depends on (`app/src/views/PrintView.vue:1028`,
`:1120`, `:1157`). If the owner wants the stricter reading instead, that
is a product change to both conditions and re-tiers this delta.

### 27.3 Per-flow diagram — happy path

The three writes and the folio-creating read, on a stay Stay confirms is
in house:

```mermaid
flowchart TD
    A[Desk calls a folio route] --> B{Bearer present and fields valid}
    B -->|no| R400[400 VALIDATION_FAILED naming the field]
    B -->|yes| C{GetFolioBalance and the stay already has a folio}
    C -->|yes| S[200 the folio Billing holds, in any stay state]
    C -->|no| D[Stay verifier asks GetStayRef with the caller token]
    D -->|200 in-house| E{Which route}
    E -->|GetFolioBalance| G[Create the folio at zero balance]
    G --> S2[200 empty folio, zero balance]
    E -->|PostCharge, RecordPayment, Approval| F{Idempotency key already claimed}
    F -->|yes| H[Return the original line, no second write]
    F -->|no| I[Insert line or approval, move balance, emit outbox event, commit]
    I --> J[200 view of the line and the fresh balance]
```

Edge trace:

- A–B: Bearer presence at the transport
  (`web/BillingController.java:117-122`); UUID, actor, item, method, and
  amount checks in the service (`service/BillingService.java:86-92`, `:186-205`,
  `:208-219`, `:286-295`).
- B–C: an existing folio is served without a stay read, so a departed
  stay's invoice and receipts keep reading and printing (product
  `AC-FWV-5`; the print path is `app/src/views/PrintView.vue:1028`,
  `:1120`, `:1157`).
- C–D: the verification read (as built `client/StayClient.java`, patterned
  on `services/reservations/internal/pricing/client.go:48-80` — POST,
  Bearer forward, 2-second timeout).
- D–E–G–S2: a verified in-house stay with no folio still gets its folio on
  the first balance read, exactly as today (product `AC-FWV-4`; the desk
  check-out review and the Folio screen both depend on it).
- E–F–H: the claim precedes the insert today
  (`service/FolioWriter.java:64-70`); the verification now precedes
  the claim, so a replay on a closed stay refuses instead of returning a
  line (27.9).
- F–I–J: unchanged writes — insert, `addToBalance`, `outbox`, response
  (`repo/BillingRepository.java:108-115`;
  `service/FolioWriter.java:71-83`).

Rollback: revert the single implementation PR. The previous
ensure-on-first-use behaviour returns with the client that made the read,
and no data migration exists in either direction (ADR-0008).

### 27.4 Per-flow diagram — unknown stay

```mermaid
flowchart TD
    A[Stay verifier asks GetStayRef] -->|404 NOT_FOUND| B{details.stayId equals the requested stay}
    B -->|no, or absent, a wiring fault| U[503 UPSTREAM_UNAVAILABLE, nothing written]
    B -->|yes| C[404 NOT_FOUND naming the stay]
    C --> D[No folio row, no line, no balance move, no approval, no outbox event]
    D --> E[Desk says no stay matches that ID and nothing was recorded]
```

Edge trace:

- A–B: Stay's own refusal carries the id it could not find
  (`services/stay/src/store.ts:413-415`); comparing it keeps a
  misconfigured base URL from reading as a product refusal on a money
  path.
- B–C: the definitive answer, surfaced with its own code and status — no
  new vocabulary (ADR-0008 D3).
- C–D: the verification runs before the claim and before any insert, so
  nothing is written; a repeated request, with or without an idempotency
  key, answers the same (product `AC-FWV-1`).
- D–E: the desk sentence is product section 6.21
  (`desk.folio.refused_unknown_stay`).

### 27.5 Per-flow diagram — closed stay

```mermaid
flowchart TD
    A[Stay verifier asks GetStayRef] -->|422 STATE_ILLEGAL| B{Does the stay already carry a folio}
    B -->|no| C[422 STATE_ILLEGAL naming stay and state, no folio created]
    B -->|yes| D[422 STATE_ILLEGAL, the existing folio keeps every line and its balance]
    C --> E[Nothing written, no outbox event]
    D --> F[Nothing written, the invoice still presents what Billing holds]
```

Edge trace:

- A–B: Stay refuses anything outside `in-house` and names the state
  (`services/stay/src/store.ts:416-421`).
- B–C: a write against a closed stay that never had a folio creates none,
  so no new orphan folio exists for a stay Billing cannot verify (product
  `AC-FWV-5`).
- B–D–F: a closed stay that does have a folio keeps it readable and
  printable — the read path serves it without a stay read at all (27.3
  edge B–C); only writes refuse. The document still matches the folio
  (`BR-24`).
- E: no line, no approval, no balance movement, no `folio.*` event.

### 27.6 Per-flow diagram — unreadable Stay

```mermaid
flowchart TD
    A[Stay verifier makes one call with a 2 second timeout] --> B{What came back}
    B -->|transport failure, timeout, 5xx, unwired client, non-envelope| U[503 UPSTREAM_UNAVAILABLE, upstream stay, operation GetStayRef]
    B -->|4xx envelope other than the stay answers| P[Surface the provider refusal unchanged, UNAUTHENTICATED stays UNAUTHENTICATED]
    B -->|404 naming another stay| U
    U --> X[No folio created or written, no balance move, no approval, no outbox event]
    P --> X
    X --> R[Desk says the stay could not be checked and nothing was recorded, retry offered]
```

Edge trace:

- A–U: fail closed on an unread stay (ADR-0008 D4; the Reservations ->
  Rates precedent returns the same code and detail shape,
  `services/reservations/internal/pricing/client.go:216-224`). The
  offline-first cached-config rule does not extend here (product
  `AC-FWV-3`).
- A–P: a rejected session is a session problem, not an outage, and must
  not be reported as one.
- U/P–X: the refusal precedes every write, so no unverified folio is ever
  created and no write is half-recorded; once Stay answers, the retried
  call commits once because the claim still guards the insert (27.3 edge
  E–F).
- X–R: the desk sentence is product section 6.21
  (`desk.folio.refused_unreadable_stay`).

### 27.7 Contract delta and error codes

| File | Change | Version effect |
|---|---|---|
| `contracts/http/GetFolioBalance.json` | errors add `NOT_FOUND` (folio-less read of an unknown stay), `STATE_ILLEGAL` (stay not in house), `UPSTREAM_UNAVAILABLE` (Stay unreadable) | minor (`1.0 -> 1.1`, ADR-0004 D1: new error codes are additive) |
| `contracts/http/PostCharge.json` | errors add the same three | minor (`1.0 -> 1.1`) |
| `contracts/http/RecordPayment.json` | errors add the same three | minor (`1.0 -> 1.1`) |
| `contracts/http/RecordOpenBalanceApproval.json` | errors add the same three | minor (`1.0 -> 1.1`) |
| `contracts/errors/envelope.json` | add `UPSTREAM_UNAVAILABLE` to the `code` enum and `503` to `statusMapping` — the drift ADR-0005 already names | minor |
| `contracts/http/GetStayRef.json` | unchanged — the provider already answers `NOT_FOUND` and `STATE_ILLEGAL` | none |

Detail shapes carried on the refusals, so a desk or a log can act on them:
`{upstream: "stay", stayId}` on `NOT_FOUND`;
`{upstream: "stay", stayId, state}` on `STATE_ILLEGAL`;
`{upstream: "stay", operation: "GetStayRef"}` on `UPSTREAM_UNAVAILABLE`.
`VALIDATION_FAILED` keeps today's `{field: "stayId"}` for a malformed id.

No new operation, request field, response field, schema, table, column,
migration, or event exists. `contracts/openapi.yaml` and its
`frontend/docs/openapi.yaml` mirror list no Billing folio operation, so
neither gains an entry; `script/contract-check.sh` and
`script/openapi-route-check.sh` must both stay green on the
implementation PR.

### 27.8 Verification plan

Billing guards (the implementation PR creates them; the existing service
suite is
`services/billing/src/test/java/com/hotel/billing/service/BillingServiceTest.java`
and the transport suite is `web/BillingControllerTest.java`, both
database-free so `mvn test` stays offline):

| Product condition | Guard (target) |
|---|---|
| `AC-FWV-1` unknown stay | `PostCharge`, `RecordPayment`, and `RecordOpenBalanceApproval` against an id Stay answers `404` for: `404 NOT_FOUND`, and the repository mock records no `ensureFolio`, no insert, no `addToBalance`, no `recordApproval`, no `outbox` — with and without an idempotency key, and on a repeated call |
| `AC-FWV-2` closed stay | the same three writes against a stay Stay answers `422` for, with and without an existing folio: `422 STATE_ILLEGAL` naming the state, nothing written |
| `AC-FWV-3` unreadable Stay | transport failure, timeout, `5xx`, non-envelope body, and an unwired client each answer `503 UPSTREAM_UNAVAILABLE` with `{upstream, operation}`; a `401` envelope surfaces as `UNAUTHENTICATED`; a `404` naming another stay answers `503`, not `NOT_FOUND` |
| `AC-FWV-4` fresh check-in regression | `GetFolioBalance` on a verified in-house stay with no folio creates exactly one folio at zero balance; the three writes then commit with the same line, balance movement, and `folio.*` event as today |
| `AC-FWV-5` departed-stay reads | `GetFolioBalance` on a stay with an existing folio answers it and makes no Stay call, so `ProduceInvoice` / `ProduceReceipt` still match; a closed stay with no folio answers `STATE_ILLEGAL` and creates nothing |
| `AC-FWV-7` bounded close path | a guard pins that `GetStayRef` is the only outbound call on the folio path and that the verification is not made from inside the transactional writer (an ordering assertion on the mocked client and repository) |

Client guards: the stay client's answer classification (27.2 table) is
unit-tested against a JDK `HttpServer` stub — JDK-only, so the suite stays
database-free — covering `200`, an unknown-stay `404`, a wrong-id `404`,
a `422`, a `503`, a malformed body, and a connection refusal. Existing
desk guards stay green unchanged: `AC-DSK-18`, `AC-DSK-19`, `AC-CKO-1`,
`AC-CKO-2`, `AC-DEP-1`..`AC-DEP-5`, plus the `app/src/views/FolioView.test.ts`
refusal mapping once the three catalogue keys land.

Stack gates: `cd services/billing && mvn verify`;
`cd services/stay && npm ci && npm run build && npm test && npm run lint`;
`script/contract-check.sh`; `script/openapi-route-check.sh`;
`script/catalogue-coverage-check.sh`; `script/markdown-link-check.sh`.
The qa-lead traceability row for #634 is a sibling handoff and must cite
the guards above by `file:line` at the merged head.

### 27.9 Residual risks, the post-departure consequence, and the re-tier trigger

- **R5 mirror — the verify-then-write window.** The stay is verified, then
  the line is written; a stay that closes in between still takes the line.
  It is not atomic across services and not fixable without a Billing-side
  conditional write (`RequestCheckoutGate` stays deferred, integration
  F4). Bounded by the 2-second timeout, single-desk scale, and the #601
  close re-reading the balance immediately before its flip. The threat
  model records the pairing in
  `docs/technical/security-threat-model.md` section 8 (R5, R8).
- **R8 — folio writes fail closed while Stay is unreadable.** A Stay
  outage now blocks charge posting, payment recording, approval
  recording, and a folio-less balance read, where before it blocked
  nothing. Accepted for a money path: the mitigation is an availability
  alert and the existing offline desk banner, never a cached stay state
  (`NFR-AVL-1` does not extend to a fact that decides money).
- **Post-departure settlement — named consequence, out of scope.** An open
  balance approved at check-out can no longer be settled by a
  `RecordPayment` once the stay is closed, because every write verifies
  the stay. Product records it as a named consequence and explicitly out
  of scope (D-32, product section 6.21): a late-settlement flow is its own
  decision and its own issue. Nothing already recorded moves — a payment
  taken before departure still records, still receipts, and still prints —
  and the desk can still print the departure invoice and every receipt.
- **A replay on a closed stay refuses.** A charge whose first attempt
  committed and whose retry arrives after the close now answers
  `STATE_ILLEGAL` instead of replaying the stored line. The recorded line
  is untouched and the folio still shows it; the retry is simply refused,
  which is the honest answer for a stay that may no longer take money.
- **Orphan folios already written stay.** This change prevents new ones;
  it does not delete, migrate, or repair existing rows.
- **The actor is still asserted, not token-bound** (R6, unchanged), and
  the approval-role rule stays with #625.
- **Re-tier trigger.** Any of these re-tiers the change to a new ADR and
  the owner's `accepted` flip before implementation: caching or mirroring
  stay state inside Billing (Option F in ADR-0008), a late-settlement
  operation or any new operation on the money path, a Billing-side
  conditional close (`RequestCheckoutGate`), a schema or migration for
  folio or stay links, or a retry/backoff policy beyond the single
  2-second call. The decided shape needs none of them, which is why the
  tier stays T3 and the risk stays `risk-medium`.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-1046

## 28. Backend faults answer INTERNAL_ERROR (Refs #627)

Tier **T2 confirmed**: a caller-visible wire-vocabulary change — a new
`code` on the `5xx` path plus a grown contract enum — with no new
subsystem, dependency edge, data model, lifecycle state, or
reader-visible surface. ADR-0004 D1 already covers additive error
codes, so no new ADR and no T3 record. Product done-conditions are
`docs/product/acceptance-criteria.md` section 21 (`AC-ERR-1`..`AC-ERR-5`)
with D-33 in `docs/project/decision-log.md`; FR/NFR wording is the
`business-analyst` handoff (`docs/requirements/mvp-requirements.md`
section 29), guard traceability the `qa-lead` handoff
(`docs/testing/traceability-matrix.md` section 21), the release note the
`release-manager` handoff, and implementation the `dev` handoff. This
section records only the architect-owned delta: the contract enum, the
technical taxonomy
(`docs/technical/error-handling.md` [section 1](../technical/error-handling.md)),
and the per-flow diagram below.

### 28.1 What the contract registers

One edit owns the vocabulary — `contracts/errors/envelope.json` (`code`
enum plus `statusMapping`). The technical taxonomy
(`docs/technical/error-handling.md` section 1) describes the same three
tokens; the four Node `errors.ts` maps follow in the implementation
change, so the enum and the served maps cannot drift.

| Code | Status | Raised when | Emitting change |
|---|---|---|---|
| `INTERNAL_ERROR` | 500 | an unexpected exception reaches a Node service's catch-all: a store or driver failure, a wiring fault, or a crash — never the caller's input | #627 (Stay, Guests, Rooms, Admin) |
| `UPSTREAM_UNAVAILABLE` | 503 | a provider that must be read to decide the operation cannot be read, so the operation fails closed | already emitted: Reservations -> Rates (`services/reservations/internal/service/service.go:117-124`, Refs #601); Billing -> Stay (LLD [section 27](#27-folio-writes-verify-the-stay-refs-634), Refs #634) |
| `METHOD_NOT_ALLOWED` | 405 | a wrong method on a known route: a caller-conformance answer, not a product refusal | #628 (Go) and #629 (Billing) conformance changes; no desk action sends or can receive it |

Why one edit and not three: the Admin contract-sync guard walks every
`statusMapping` entry and constructs the matching code
(`services/admin/src/errors.test.ts:25-29`), and `script/contract-check.sh`
gates the file itself. A code added to the contract without its map (or
a map entry without the contract) turns a gate red, so the enum, the
taxonomy, and the four maps move together. `UPSTREAM_UNAVAILABLE` was
documented at `docs/technical/error-handling.md` section 1 and emitted
by Reservations while absent from the enum; the D-32 clause that assigned
its registration to the #634 change is superseded by D-33, and section 5
of the taxonomy now points at this change instead.

### 28.2 The unexpected-exception path, per Node service

Four services, one shape. The catch-all already distinguishes a product
refusal (`HttpError`, answered with its mapped code and status) from
anything else; only the `else` arm changes, from
`code: "VALIDATION_FAILED"` to `code: "INTERNAL_ERROR"`. The envelope
shape, its plain `error.transport.unexpected` sentence, an empty
`details`, and a fresh `traceId` stay exactly as they are.

```mermaid
flowchart TD
    A[POST /v1/MODULE/Operation] --> B[handleRequest: route, session, body, store call]
    B -->|success| C[200 operation payload]
    B -->|HttpError product refusal| D[4xx code and status from the map, unchanged]
    B -->|unexpected throw: not an HttpError| S1[Stay catch-all]
    B -->|unexpected throw: not an HttpError| S2[Guests catch-all]
    B -->|unexpected throw: not an HttpError| S3[Rooms catch-all]
    B -->|unexpected throw: not an HttpError| S4[Admin catch-all]
    S1 --> E[writeJson 500]
    S2 --> E
    S3 --> E
    S4 --> E
    E --> F[code INTERNAL_ERROR, plain unexpected-failure sentence, empty details, traceId]
    F --> G[desk reads a 5xx as an unreadable outcome: nothing released, rooms named to re-read]
```

Edge trace (every edge cites code at this spec head):

- B–D: product refusals are `HttpError` instances whose status comes from
  the service's map (`services/stay/src/errors.ts:31-41`; Guests, Rooms,
  and Admin carry the same shape, Admin at `:31-41`), and the catch-all
  answers `errorEnvelope(err)` (`services/stay/src/server.ts:77-78`).
- B–S1: Stay's catch-all — `services/stay/src/server.ts:76-87`, the
  `else` arm at `:79-85`, the `500` body at `:80-85`, the
  `INTERNAL_ERROR` literal at `:81`.
- B–S2: Guests' catch-all — `services/guests/src/server.ts:47-58`, the
  `else` arm at `:50-56`, the `500` body at `:51-56`, the
  `INTERNAL_ERROR` literal at `:52`.
- B–S3: Rooms' catch-all — `services/rooms/src/server.ts:47-58`, the
  `else` arm at `:50-56`, the `500` body at `:51-56`, the
  `INTERNAL_ERROR` literal at `:52`.
- B–S4: Admin's catch-all — `services/admin/src/server.ts:55-66`, the
  `else` arm at `:58-65`, the `500` body at `:59-64`, the
  `INTERNAL_ERROR` literal at `:60`.
- S1–S4–E: the four arms write the same four-field envelope with
  `writeJson(res, 500, ...)` and a fresh `traceId`
  (`services/stay/src/server.ts:80-85` and the three siblings above).
- F–G: the desk already applies the unreadable-outcome rule to every
  `5xx` (`docs/technical/error-handling.md` section 4, Refs #647) and
  renders a failed read with the shell's plain request-failed sentence
  (`app/src/views/RoomsView.vue:669-681`); the code token is never
  rendered (`app/src/views/desk-edge-guards.test.ts:42`).

Which throws reach S1–S4: only an `HttpError` is a product refusal. A
store or driver failure is an ordinary exception, so it lands in the
`else` arm — for example Stay's Postgres store calls the pool and its
clients directly (`services/stay/src/pgstore.ts:207-219`, `:302-306`,
`:344-362`) and throws `HttpError` only for a product refusal
(`:212-219`, `:300`, `:352-362`). That is why the wrong token reached
the desk for a database fault.

An unknown operation on a Node service keeps its answer: the route match
fails, so a non-`POST` method or an unknown operation answers
`404 NOT_FOUND` (`services/stay/src/server.ts:101-107`, the operation
`default` arm at `:167-174`). Node emits no `405`; the token exists for
the Go and Billing conformance changes (#628, #629), and the four maps
accept it so the enum and the maps stay aligned (AC-ERR-2).

### 28.3 Failure, rollback, and what does not change

- **No rollback per answer.** The catch-all writes one envelope and
  mutates nothing; there is no earlier write of that call to take back.
  A multi-call desk action that receives the `5xx` applies the existing
  unreadable-outcome rule (taxonomy section 4): it releases nothing and
  names the rooms to re-read.
- **Every existing refusal is untouched.** `VALIDATION_FAILED` (400),
  `UNAUTHENTICATED` (401), `IDENTITY_LOCKED` (401), `FORBIDDEN` (403),
  `NOT_FOUND` (404), `CONFLICT` (409), `SETTLEMENT_REQUIRED` (409),
  `STATE_ILLEGAL` (422), and `UPSTREAM_UNAVAILABLE` (503) keep the code
  and status they answer today (AC-ERR-3).
- **No descriptor leaks.** The `5xx` message stays the plain
  `error.transport.unexpected` catalogue sentence (no driver, SQL, host,
  path, or stack text) and `details` stays empty; `traceId` links the
  answer to the audit entry (`NFR-I18N-1`, `NFR-AUD-1`).
- **No desk, copy, route, or print change.** No catalogue key, layout,
  or print rule moves; the desk renders the same sentences it does today
  (AC-ERR-5).
- **Change-level rollback** is one revert: the four literals fall back to
  `VALIDATION_FAILED`-on-500 and the enum loses the three tokens.
- **Out of scope here.** Deduplicating the four `errors.ts` copies into a
  shared module is a repo-layout decision with its own issue; retry and
  backoff policy is not set by this change; and the Go/Java services'
  own `5xx` mappings are their issues (#628, #629).
- **Maintain-with-code.** The implementation change updates the four
  literals and the four maps, adds one `5xx`-path guard per Node service
  (AC-ERR-4), and refreshes this diagram and its line pins if any cited
  line moves; `qa-lead`'s traceability section 21 cites those guards.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-1061

## 29. Bounded request bodies and finite server timeouts (Refs #630)

Tier **T2 confirmed**: a caller-visible refusal for a request body above
one declared ceiling plus an explicit server-settings change on every
ingress path, with no new subsystem, dependency edge, data model,
lifecycle state, reader-visible surface, or code token. ADR-0004 D1 keeps
the envelope and its status mapping byte-identical, so no ADR and no T3
record. Product done-conditions are `docs/product/acceptance-criteria.md`
section 22 (`AC-BND-1`..`AC-BND-5`) with D-34 in
`docs/project/decision-log.md` and R-13 in
`docs/project/risk-register.md`; FR/NFR wording is the `business-analyst`
handoff (`docs/requirements/mvp-requirements.md` section 30, the
`NFR-BND-*` family, and business rule BR-60), guard traceability the
`qa-lead` handoff (`docs/testing/traceability-matrix.md` section 22), the
release note the `release-manager` handoff, and implementation the `dev`
handoff. This section records only the architect-owned delta: the ceiling
and its enforcement point in each of the eight services, the server
timeout table with its sizing rule, the per-flow diagram, the per-service
Operations notes (`docs/architecture/services/*.md` section 7), and two
cross-cutting spec edits (`docs/technical/error-handling.md` section 1.1
and `docs/technical/integration.md` section 10).

### 29.1 One ceiling, and where each service enforces it

**65 536 bytes (64 KiB)** is the request-body maximum for all eight
backend services, declared once per service as a named constant
(`MAX_BODY_BYTES` in the four Node services and in Billing,
`maxBodyBytes` in the three Go services). It is a code constant, not
configuration: no environment variable, deployment file, runbook step, or
per-hotel setting carries or overrides it (D-34). The value is 18.6 times
the largest request schema the contracts hold —
`contracts/http/ModifyReservation.json` at 3 530 bytes, then
`CreateReservation.json` at 3 153, `AttachReservation.json` at 3 118, and
`CheckOut.json` at 3 093 — so every desk payload and contract fixture
sits far below it.

One constant per service rather than one shared module: the eight services
are separate build and deploy units (ADR-0001) with no cross-service
import, and the four Node services already repeat `readBody` and
`errors.ts` (section 28 records that deduplication as its own repo-layout
decision). Copying one literal is smaller than a shared package no
service can import today.

The ceiling is enforced in the one place each stack reads a request body,
before JSON parsing and before any store, provider, or folio call:

| Service | Stack | Enforcement point | Mechanism |
|---|---|---|---|
| Stay, Guests, Rooms, Admin | Node | `readBody`: `services/stay/src/server.ts:25-77`, `services/guests/src/server.ts:25-77`, `services/rooms/src/server.ts:25-77`, `services/admin/src/server.ts:24-76`, beside the `MAX_BODY_BYTES` constant (`stay:14`, `guests:14`, `rooms:14`, `admin:13`) | count the bytes as chunks arrive, refuse at byte 65 537 and stop accumulating; a declared `content-length` above the ceiling refuses before the first `data` event |
| Reservations, Rates, Reporting | Go | `decodeBody`: `services/reservations/internal/handler/handler.go:62-104`, `services/rates/internal/handler/handler.go:60-102`, `services/reporting/internal/handler/handler.go:64-106`, beside the `maxBodyBytes` constant (`:49`, `:47`, `:51`) and the `writeTooLarge` refusal (`:53`, `:51`, `:55`) | refuse when `r.ContentLength` exceeds the ceiling, then wrap `r.Body` in `http.MaxBytesReader(w, r.Body, maxBodyBytes)` before `json.NewDecoder` (`:75`, `:73`, `:77`) and drain the bounded reader after the decode, so a body that under-declares cannot slip its surplus past the decoder |
| Billing | Spring Boot | a servlet `Filter` on `/*`, ahead of dispatch (`services/billing/src/main/java/com/hotel/billing/web/MaxBodySizeFilter.java:36`, `doFilterInternal` `:43`) | refuse when `Content-Length` exceeds the ceiling; otherwise wrap the body in a counting stream that refuses at byte 65 537 and buffers at most the ceiling, then hand Spring that bounded stream |

Why Billing's filter sits ahead of its controller while Node and Go refuse
after their route and session check: Billing has no ingress session layer
— Spring resolves the `@RequestBody` argument
(`services/billing/src/main/java/com/hotel/billing/web/BillingController.java:76`
and every sibling operation) before the controller's `requireToken` body
runs (`:67-71`), so a filter is the only place that can precede Jackson.
Node and Go answer an unknown path
(`services/stay/src/server.ts:150-158`) and a missing token (`:159-162`;
`services/reservations/internal/handler/handler.go:140-158`) before
touching the body, and that order stays: the ceiling governs every request
whose body the service reads, and every earlier refusal keeps its existing
answer (AC-BND-4).

Both enforcement shapes refuse before work: no store row, folio line,
balance, outbox event, or state transition is written, and no operation
handler runs.

### 29.2 What the refusal carries

- **Code and status: `VALIDATION_FAILED`, 400.** The existing code and the
  existing status mapping. `contracts/errors/envelope.json` is untouched,
  so the enum, the four Node maps
  (`services/stay/src/errors.ts:17-29`, the three siblings carrying the
  same shape), and Billing's handler keep exactly what they serve today
  (ADR-0004 D1).
- **Message: a new plain catalogue sentence,
  `error.transport.body_too_large`** ("Request body is too large.") added
  to all eight catalogues:
  `services/{stay,guests,rooms,admin}/src/messages.en.json`,
  `services/{reservations,rates,reporting}/internal/messages/en.json`, and
  `services/billing/src/main/resources/messages/en.json`. It joins the
  existing `error.transport.*` family; the sentence names no byte count,
  field path, or internal name.
- **Details: `{"field": "body"}`** — the established `details.field` shape
  (`services/admin/src/store.ts:210` is one of many), naming the whole
  body. `body` matches none of the field names a desk refusal branches on
  (`stayId`, `folioId`, `paymentId`), so no desk branch changes.
- **Trace: a fresh `traceId`**, as every refusal carries
  (`services/stay/src/errors.ts:44-51`; Go `writeJSON`,
  `services/reservations/internal/handler/handler.go:28-32`; Billing
  `services/billing/src/main/java/com/hotel/billing/web/ApiExceptionHandler.java:36-42`).
- **One complete answer, no partial write.** The refusal is one response
  with `Content-Type: application/json`; the surplus is never
  concatenated, no truncated JSON is parsed, and no status line or body is
  written twice. Node stops reading and destroys the unread surplus after
  the answer; Go's `http.MaxBytesReader` marks the connection to close
  after the reply; Billing's `server.tomcat.max-swallow-size=65536` bounds
  how much of the abandoned body the connector discards, so a larger
  surplus closes the connection instead of being drained in full.
- **Nothing under the ceiling changes.** Same codes, statuses, messages,
  and stored effect; a body at exactly 65 536 bytes is served and one byte
  more is refused (AC-BND-4).

### 29.3 Server timeouts, per stack

Every server the bundle runs declares four finite bounds; no zero,
disabled, or unset value remains. `0` is not used for any of them.

| Server (services) | Header read | Body read | Response write | Idle |
|---|---|---|---|---|
| Go (Reservations, Rates, Reporting) | `ReadHeaderTimeout` 5 s | `ReadTimeout` 10 s | `WriteTimeout` 15 s | `IdleTimeout` 60 s |
| Node (Stay, Guests, Rooms, Admin) | `headersTimeout` 5 000 ms | `requestTimeout` 10 000 ms | `timeout` 15 000 ms | `keepAliveTimeout` 10 000 ms |
| Billing (embedded Tomcat) | `server.tomcat.connection-timeout` 5 s | the same connector timeout, 5 s | the same connector timeout, 5 s | `server.tomcat.keep-alive-timeout` 10 s |

Where each server sets them:

- Go: the three `main`s build an `http.Server` carrying `ReadHeaderTimeout`,
  `ReadTimeout`, `WriteTimeout`, and `IdleTimeout`, then call its
  `ListenAndServe`, instead of the bare
  `http.ListenAndServe(addr, newHandler(mux))` at
  `services/reservations/cmd/server/main.go:61` (constructor at
  `:70`), `services/rates/cmd/server/main.go:43` (constructor at
  `:52`), and `services/reporting/cmd/server/main.go:35` (constructor at
  `:44`).
- Node: `createServiceServer` sets `headersTimeout`, `requestTimeout`,
  `timeout`, and `keepAliveTimeout` on the server it returns
  (`services/stay/src/server.ts:118-138`,
  `services/guests/src/server.ts:89-109`,
  `services/rooms/src/server.ts:89-109`, and
  `services/admin/src/server.ts:97-117`) before `listen` runs
  (`services/stay/src/index.ts:34`, `services/guests/src/index.ts:21`,
  `services/rooms/src/index.ts:21`, `services/admin/src/index.ts:34`).
- Billing: `services/billing/src/main/resources/application.properties`
  carries the three properties at `:18-20`, below the unchanged port,
  datasource, and Flyway block. Tomcat's connector timeout is the socket `SO_TIMEOUT`
  applied to both blocking reads and writes, so the one 5-second value
  covers header read, body read, and response write on that embedded
  server; it bounds I/O only, never handler execution, so it cannot cut a
  handler that waits on a provider.

Sizing rule: every bound is above the largest wait a legitimate desk call
can make. The longest is the Reservations → Rates pricing read, whose
client carries a 5-second budget
(`services/reservations/internal/pricing/client.go:38`); next is Stay's
completion read at 2 seconds
(`services/stay/src/reservationsClient.ts:31`). The 15-second
response-write bound clears the 5-second pricing wait with 10 seconds to
spare for the store work around it, and the 10-second body-read bound is a
stall bound, not a throughput target: 64 KiB over the compose network
arrives in milliseconds. The idle bounds only reclaim a keep-alive socket
whose peer has gone; they never bound a handler.

A timeout is not a refusal: a peer that stalls mid-body or mid-response
gets no envelope, because the server cannot answer a request it never
finished reading or a peer that stopped reading. The connection is freed,
no operation ran, and the desk sees the request fail the same way it does
for any dropped connection (AC-BND-3).

### 29.4 Per-flow diagram — body read: served, refused, timed out

```mermaid
flowchart TD
    A[POST /v1/MODULE/Operation carrying a body] --> B{route and session answer first, unchanged}
    B -->|unknown path or wrong method| X1[404 NOT_FOUND, no body read]
    B -->|missing or invalid session| X2[401 UNAUTHENTICATED, no body read]
    B -->|route and session accepted| C[read the body under the 65 536-byte ceiling]
    C -->|declared content-length above the ceiling| R1[refuse before the first chunk]
    C -->|whole body is 65 536 bytes or fewer| P[parse JSON after the read ends]
    C -->|streamed byte 65 537 arrives| R2[stop reading, never parse]
    R1 --> R3[one envelope: 400 VALIDATION_FAILED, details field body, error.transport.body_too_large, fresh traceId]
    R2 --> R3
    R3 --> E[no store, provider, folio, or state call ran]
    P -->|readable object| O[run the operation]
    P -->|unreadable JSON or not an object| V[existing 400 VALIDATION_FAILED bad_json or body_not_object, unchanged]
    O --> W[payload written inside the response-write bound]
    C -->|no byte arrives inside the body-read bound| T1[server closes the connection]
    T1 --> T2[no operation ran and no envelope is promised: the peer stopped sending]
    W -->|peer stops draining past the write bound| T3[server abandons the write and frees the connection]
```

Edge trace (every edge cites code at this spec head; the ceiling and the
two timeout edges are the guards `AC-BND-5` requires the implementation to
add):

- A–B: the Node route match is
  `services/stay/src/server.ts:150-158` (the operation `default` arm at
  `:216-222` answers an unknown operation with the same 404), the session
  check `:159-162`; the Go equivalent is the `authed` wrapper
  `services/reservations/internal/handler/handler.go:140-158`, reached
  through the envelope chain in
  `services/reservations/cmd/server/main.go:85-87`.
- B–X1–X2: the existing `NOT_FOUND` and `UNAUTHENTICATED` answers, and
  every other existing refusal, are untouched (AC-BND-4); none of them
  reads a body.
- B–C: Node `readBody`
  (`services/stay/src/server.ts:25-77`; Guests and Rooms the same range,
  Admin `:24-76`); Go `decodeBody`
  (`services/reservations/internal/handler/handler.go:62-104`; Rates
  `:60-102`, Reporting `:64-106`); Billing's body-bounding filter
  (`services/billing/src/main/java/com/hotel/billing/web/MaxBodySizeFilter.java:43`)
  ahead of
  `services/billing/src/main/java/com/hotel/billing/web/BillingController.java:76`.
- C–R1 and C–R2: the ceiling check the implementation adds in those
  functions; the refusal stops the read, so the surplus is never
  accumulated (AC-BND-1).
- R1–R3 and R2–R3: one `writeJson`/`writeJSON`/`ResponseEntity` answer.
  Node builds the envelope from `HttpError`
  (`services/stay/src/errors.ts:44-51`, written by the catch-all at
  `services/stay/src/server.ts:120-131` and the three siblings); Go writes
  the same four fields through `writeJSON`
  (`services/reservations/internal/handler/handler.go:30-34`, the refusal
  built by `writeTooLarge` at `:53-60`); Billing
  through `ApiExceptionHandler`'s `envelope`
  (`services/billing/src/main/java/com/hotel/billing/web/ApiExceptionHandler.java:36-42`).
- R3–E: the refusal returns before the operation switch
  (`services/stay/src/server.ts:163-165`) or before the Go handler body
  runs (`services/reservations/internal/handler/handler.go:152-156`), so
  no store, provider, or folio call is reached.
- P–O and P–V: the existing parse path — `JSON.parse`
  (`services/stay/src/server.ts:63`), the Go decoder
  (`services/reservations/internal/handler/handler.go:75-92`), the Spring
  `@RequestBody` binding — and its existing `bad_json` and
  `body_not_object` refusals are unchanged.
- O–W: the existing success write (`services/stay/src/server.ts:166-169`;
  Go `writeJSON`; the Billing controller's return value).
- C–T1–T2: the body-read bound in the timeout table; Go `ReadTimeout`,
  Node `requestTimeout`, Tomcat `connection-timeout`.
- W–T3: the response-write bound in the same table; Go `WriteTimeout`,
  Node `timeout`, Tomcat's connector timeout.

### 29.5 Contract delta and what does not change

- **No contract file changes.** `contracts/` is untouched:
  `VALIDATION_FAILED` is already in `contracts/errors/envelope.json` and
  its status mapping, no operation schema, request field, or response
  shape changes, and `script/contract-check.sh` stays green with every
  fixture resolving (AC-BND-4).
- **No new dependency.** `http.MaxBytesReader` is Go's standard library;
  the Node counter and the Billing filter use only the runtime and
  `spring-boot-starter-web` the service already declares.
- **No deployment, environment, or runbook delta.** The ceiling and the
  timeout values are constants (for Billing, fixed properties in the
  packaged `application.properties`, not environment placeholders), so
  `deploy/`, the compose file, and the runbooks are untouched; T4 would
  begin only if a limit moved into configuration, which D-34 forbids.
- **No desk surface, route, catalogue key other than the one sentence, or
  print rule changes.** The desk never sends a body near the ceiling and
  the refusal's `body` field matches no desk branch (AC-BND-4).
- **No change to any earlier refusal or to a payload under the ceiling.**
  The `NOT_FOUND`, `UNAUTHENTICATED`, `bad_json`, and `body_not_object`
  answers keep their code, status, message, and `details`.

### 29.6 Verification plan

`qa-lead` owns the traceability rows (`docs/testing/traceability-matrix.md`
section 22); this is the architecture-side check the implementation must
satisfy, one guard per service (AC-BND-5):

- **Boundary, per service (eight guards).** A body at exactly 65 536 bytes
  is served, one byte more is refused with HTTP 400, `VALIDATION_FAILED`,
  `details.field` `body`, the `error.transport.body_too_large` sentence,
  and a `traceId`, with "no operation ran" evidence (no store row, folio
  line, or balance changed). Landed in the four `services/*/src/bodyBound.test.ts` files (beside the
  existing suite each reuses), the three
  `services/*/internal/handler/body_bound_test.go` files, and
  `services/billing/src/test/java/com/hotel/billing/web/BillingControllerTest.java`
  (`BND1`–`BND8`).
- **Timeout guards (eight).** Each Go `main`'s `http.Server` carries the
  four non-zero fields (`services/*/cmd/server/main_test.go`,
  `BND13`–`BND15`); each Node server reports the four non-zero properties
  after `createServiceServer` (`BND9`–`BND12`); Billing's packaged
  `application.properties` carries the three settings
  (`config/ServerTimeoutPropertiesTest.java`, `BND16`). A guard that reads
  the value is enough — no sleeping test.
- **Catalogue guards (eight).** Each service's message-catalogue test
  pins `error.transport.body_too_large` to its plain sentence, the way the
  existing `messages.test.ts` / `messages_test.go` / `MessagesTest.java`
  tests pin their keys.
- **Gate commands, per stack** (from the service docs section 7):
  `go build ./... && go vet ./... && go test ./...` (Go);
  `npm ci && npm run build && npm run lint && npm test` (Node);
  `mvn verify` (Billing); plus `script/contract-check.sh` and
  `script/catalogue-coverage-check.sh` from the repo root.
- **No fixture drift.** Every existing contract fixture and request schema
  keeps its answer, because each is under the ceiling (the largest is
  3 530 bytes).

### 29.7 Residual risks and re-tier trigger

- **The ceiling can be wrong in either direction.** Too small refuses a
  legitimate desk payload; too large buffers more than the host should
  hold. R-13 records both. The 18.6-times headroom is the mitigation, and
  the boundary guard pins it so a future ceiling change is a deliberate
  edit.
- **Tomcat has no separate response-write property.** Its connector
  timeout is the socket read and write timeout, so Billing's one 5-second
  value serves both; the desk's response envelopes are a few hundred
  bytes, far inside any socket buffer, so a write stall is a non-issue in
  practice. If a future Billing response grows, that value is the one to
  re-check.
- **Timeouts are not a load control.** Connection limits and rate
  limiting stay out of scope here; a peer that sends many small requests
  is bounded per connection, not per volume.
- **The four Node `readBody` copies and the three Go `decodeBody` copies
  stay duplicated**, like the four `errors.ts` copies in section 28.
  Deduplicating them is a repo-layout decision with its own issue; this
  change adds one constant and one refusal branch per copy.
- **Re-tier trigger:** moving the ceiling or a timeout into configuration
  (an environment variable, deployment setting, or per-hotel override) is
  a T4 change with its own release, deployment, and runbook delta.

### 29.8 Maintain-with-code

The implementation change adds the ceiling, the two refusal branches, the
eight catalogue keys, the three Go server structs, the four Node server
properties, and Billing's three settings and filter; it also refreshes this
section's line pins and the per-service Operations notes if any cited line
moves (AC-BND-5, `qa-lead`'s traceability section 22). `dev-peer-review`
treats a stale pin or a missing timeout field as a review finding, the
same as any drifted spec.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-1078

## 30. Money amount bounds on the Billing folio-write adapter (Refs #635)

Tier **T2 confirmed**: a caller-visible refusal on four Billing
operations, with no new subsystem, dependency edge, data model,
lifecycle state, endpoint, reader-visible surface, or error-code token.
ADR-0004 D1 keeps the envelope and its status mapping byte-identical, so
no ADR and no T3 record. Product done-conditions are
`docs/product/acceptance-criteria.md` section 23 (`AC-AMT-1`..`AC-AMT-5`)
with D-35 in `docs/project/decision-log.md` and R-16 in
`docs/project/risk-register.md`; FR/NFR wording is the `business-analyst`
handoff (`docs/requirements/mvp-requirements.md` section 31, the
`NFR-AMT-1`..`NFR-AMT-4` family, and business rule BR-61), guard
traceability the `qa-lead` handoff (`docs/testing/traceability-matrix.md`
section 23), the release note and rollback pointer the `release-manager`
handoff, and implementation the `dev` handoff. This section records only
the architect-owned delta: the ceiling and its enforcement point in the
adapter (30.1), what the refusal carries (30.2), the percent adapter's
actual delta (30.3), the per-flow diagram with the folio-write refusal
frame (30.4), the contract decision on the request schemas (30.5), the
verification plan (30.6), and the residual risks with the re-tier
trigger (30.7).

### 30.1 One ceiling, enforced in the one helper every money field already uses

As found (audit B2, at the spec head): `amountOf` took any `Number` and
returned `number.longValue()`
(`services/billing/src/main/java/com/hotel/billing/web/BillingController.java:47-53`
at that head, the conversion at `:50`), so `12.99` posted 12 and a
magnitude beyond anything the product can produce entered the stored
`long` with no bound. One helper serves all three money fields —
`PostCharge.amountMinor` (`:136`), `RecordPayment.amountMinor` (`:143`),
and `UpsertChargeItem.priceMinor` (`:179`) — and no caller checks the
magnitude. This PR closes it in that one helper (`:63-96`, the ceiling
at `:33`, the whole-number check at `:83-87`, the magnitude bound at
`:91-94`, the exact conversion at `:95`).

The decided mechanism:

- **One constant: `MONEY_CEILING_MINOR = 1_000_000_000_000L`,** declared
  once in `BillingController`, the same value for all three fields. It is
  a code constant, never configuration — no environment variable,
  deployment file, runbook step, or per-hotel entry carries or overrides
  it (D-35), exactly the `MAX_BODY_BYTES` pattern of section 29
  (`services/billing/src/main/java/com/hotel/billing/web/MaxBodySizeFilter.java:38`).
  It is declared `static final` with package visibility, so the guard in
  `BillingControllerTest` reads the declared value instead of repeating
  the literal.
- **Enforcement point: `amountOf`**
  (`BillingController.java:63-96`), the single place every money field
  already passes through before its service call. The presence check
  already lives there (`:65-67`), so presence, type, whole-ness, and
  bound stay in one helper and the rule has no second copy to drift
  from.
- **Why not bean validation on a request DTO:** the routes bind
  `@RequestBody Map<String, Object>` (`:126` and every sibling) and read
  fields by hand, so there is no typed request object to annotate.
  Introducing one DTO per money operation to reach `@Min`/`@Max` would
  be a wider refactor than the bound it would carry, and it would still
  need a custom constraint for "whole number of minor units".
- **Why not rely on the published schema:** the service runs no OpenAPI
  validator on the request path, so a `maximum` in the schema would be a
  promise nothing enforces (30.5).
- **Read shape and the whole-number test.** The value is read as a
  `BigDecimal` built from `number.toString()` — the same conversion
  `percentOf` already uses (`:111`) — so a JSON integer arrives exact
  (`Integer`/`Long` render as `"12000"`) and a JSON double's decimal
  spelling decides whole-ness. The test is on the value, not the Java
  type: strip the trailing zeros and require a scale of at most zero, so
  `12.0` is the whole amount 12 and is accepted exactly as `12` is,
  while `12.99` is refused instead of truncated (AC-AMT-3).
- **The bound is on the magnitude.** The absolute value is compared with
  `BigDecimal.valueOf(MONEY_CEILING_MINOR)`, so a huge negative amount is
  refused by the ceiling rule while an in-range negative amount passes
  the adapter and keeps the service's existing sign refusal. After the
  two checks the conversion is `longValueExact()`, so no residual value
  can wrap or truncate.
- **A value that cannot be read as a decimal number** (`NaN`, `Infinity`
  if a caller's serialiser writes them) is not a whole number of minor
  units and refuses with the whole-number sentence, not a fault.

The ladder a money request walks, with each step's owner and answer:

| Step | Where | Answer | Spec |
|---|---|---|---|
| 1. body ceiling | `MaxBodySizeFilter` (`:38`, `:43`), ahead of Spring binding | `VALIDATION_FAILED` 400, `details.field` `body`, `error.transport.body_too_large` | section 29 |
| 2. session | `requireToken` (`BillingController.java:117-122`), before any field is read (`:134`, `:142`, `:179`) | `UNAUTHENTICATED` 401 | unchanged |
| 3. field absent | `amountOf` (`:65-67`) | `VALIDATION_FAILED` 400, `error.validation.field_required` | unchanged |
| 4. present, not a JSON number | `amountOf` (`:68-70`) | `VALIDATION_FAILED` 400, `error.validation.field_number` | new (30.8 shape note) |
| 5. present, not a whole number of minor units | `amountOf` (`:83-87`) | `VALIDATION_FAILED` 400, `details.field` the field, `error.validation.amount_not_integer` | new |
| 6. magnitude above the ceiling | `amountOf` (`:91-94`) | `VALIDATION_FAILED` 400, `details.field` the field, `error.validation.amount_above_ceiling` | new |
| 7. service rules | `BillingService` (`:126-146`, `:168-190`, `:319-324`) | item kind, item defined, method, sign refusals — unchanged | unchanged |
| 8. write | `ensureFolio`, idempotency claim, insert, balance, outbox (`:142-160`, `:176-190`, `:324`) | success payload | unchanged |

The ceiling is a per-request-field bound, not a folio-balance bound: a
folio's running total may exceed it and is settled by more than one
payment. D-35 records that as a named consequence, not a gap.

### 30.2 What the refusal carries

- **Code and status: `VALIDATION_FAILED`, 400** — the existing caller-input
  code and its existing status mapping. `contracts/errors/envelope.json`
  is untouched, so the enum and `ApiExceptionHandler`'s rendering keep
  what they serve today (ADR-0004 D1).
- **Messages: two new plain catalogue sentences** in
  `services/billing/src/main/resources/messages/en.json`, beside the
  existing `error.validation.*` family (`:23-62`):
  `error.validation.amount_not_integer` ("{field} must be a whole number
  of minor units.") and `error.validation.amount_above_ceiling` ("{field}
  must be at most {max} minor units."). `{max}` is rendered through
  `Messages.formatNumber(MONEY_CEILING_MINOR)` — the same formatter call
  the percent-range sentence already makes
  (`services/billing/src/main/java/com/hotel/billing/service/BillingService.java:341`),
  so the sentence shows the ceiling with the active locale's digit
  grouping instead of a pasted literal. Neither sentence names a stack
  trace, SQL, host, or internal class.
- **Details: `{"field": "amountMinor"}` or `{"field": "priceMinor"}`** —
  the established `ApiException.validation(field, message)` shape the
  service's sign refusals already use (`BillingService.java:134-136`,
  `:172-174`, `:321-323`). Neither name matches a field a desk refusal
  branches on (`stayId`, `folioId`, `paymentId`).
- **Trace: a fresh `traceId`**, as every envelope carries
  (`services/billing/src/main/java/com/hotel/billing/web/ApiExceptionHandler.java:37`).
- **One complete answer, nothing written.** The refusal is thrown in the
  adapter, so the service is never invoked: no folio row is ensured
  (`BillingService.java:121`, `:142`), no idempotency key is claimed
  (`:146`, `:180`), no charge line, payment, or charge item is inserted,
  no balance moves, and no outbox event is written. A refused request
  therefore consumes no idempotency key, and the caller's retry with a
  corrected amount is a first attempt, not a replay.
- **Nothing inside the ceiling changes:** same status, code, message,
  `details`, and stored effect for every whole amount at or below
  1 000 000 000 000 minor units — including `0` for
  `PostCharge.amountMinor` and `UpsertChargeItem.priceMinor`, an
  idempotent replay, and the tax/fee derivation (AC-AMT-3).

### 30.3 The percent adapter bounds the number, not the money

A tax rate is not a money amount. `percentOf` builds a `BigDecimal` from
`number.toString()` (`BillingController.java:102-115`, the conversion at
`:111`) and maps an unreadable conversion to
`error.validation.field_number` naming the field (`:112-113`); the 0–100
range stays the service's (`BillingService.java:340-342`,
`error.validation.percent_range`), and a fractional percent such as `8.5`
stays accepted and drives the derivation exactly as today. No ceiling and
no whole-number rule apply to `percent`.

The one shape change: before this PR the `value instanceof Number` test
doubled as the presence test, so a *present* percent that is not a JSON
number (a string, an object) fell through to
`error.validation.field_required` — the missing-field sentence for a
field the caller sent. After the change an absent percent keeps
`field_required` (`:104-106`), and a present value that is not a number
answers `field_number` naming `percent` (`:107-109`). No key is added:
the sentence and its key already exist and are already pinned by the
catalogue guard.

Product rule 5 in `docs/product/acceptance-criteria.md` section 23 and
`AC-AMT-1` name `error.validation.field_number` for a present non-number
money value, and `AC-AMT-5` requires its gating guard: the adapter
answers that sentence naming the field instead of the missing-field one
and writes nothing, and `BillingControllerTest` drives a present
non-number value on each of the three money adapters. This section
states the adapter's shape; it adds no acceptance condition.

### 30.4 Per-flow diagram — folio-write refusal frame (amount served, refused, rolled back)

```mermaid
flowchart TD
    A[POST /v1/billing/PostCharge, RecordPayment, or UpsertChargeItem carrying a money field  BillingController.java:131 / :139 / :175] --> B{MaxBodySizeFilter: body within 65 536 bytes  MaxBodySizeFilter.java:38}
    B -->|over-limit body| X1[existing 400 VALIDATION_FAILED, details field body, error.transport.body_too_large]
    B -->|within the ceiling| C{requireToken: Bearer session present  BillingController.java:117-122}
    C -->|missing or blank| X2[401 UNAUTHENTICATED, no field read]
    C -->|accepted| D{amountOf reads the money field  BillingController.java:63-96}
    D -->|absent| R1[existing 400 VALIDATION_FAILED field_required]
    D -->|present, not a JSON number| R2[new 400 VALIDATION_FAILED field_number, details field]
    D -->|present, not a whole number of minor units| R3[new 400 VALIDATION_FAILED amount_not_integer, details field]
    D -->|present, magnitude above 1 000 000 000 000| R4[new 400 VALIDATION_FAILED amount_above_ceiling, details field]
    R1 --> E[nothing written: no folio ensure, no idempotency claim, no line, no payment, no balance move, no outbox event]
    R2 --> E
    R3 --> E
    R4 --> E
    D -->|whole amount at or inside the ceiling| F[service rules unchanged: item kind and item defined, payment method, sign  BillingService.java:126-146 / :168-190 / :319-324]
    F -->|sign or kind refused| V[existing 400 VALIDATION_FAILED amount_negative, amount_positive, price_negative, item_kind, item_undefined, or method]
    V --> E
    F -->|accepted| G[ensure folio, claim idempotency key, insert line or payment or charge item, move the balance, write the outbox event  BillingService.java:142-160 / :176-190 / :324]
    G --> H[200 operation payload]
    E --> E2[rollback frame: a refusal is the whole outcome of its call, so nothing is compensated and no retry key was consumed]
```

Edge trace (every edge cites code as implemented at this head; the two
new refusal branches are the guards `AC-AMT-2` and `AC-AMT-5` require,
added by this PR):

- A–B: Billing's body-bounding filter
  (`services/billing/src/main/java/com/hotel/billing/web/MaxBodySizeFilter.java:38`,
  `doFilterInternal` `:43`) runs ahead of Spring's `@RequestBody`
  binding (`BillingController.java:126` and every sibling), so the
  transport refusal of section 29 answers first and keeps its answer.
- B–X1: the existing `error.transport.body_too_large` envelope (LLD
  section 29.2), untouched by this change.
- B–C: `requireToken`
  (`services/billing/src/main/java/com/hotel/billing/web/BillingController.java:117-122`),
  called before any field is read on the three money routes (`:134`,
  `:142`, `:179`) and on the percent route (`:187`).
- C–X2: the existing `UNAUTHENTICATED` 401, unchanged — a money rule is
  never reached without a session (AC-AMT-5's no-change clause).
- C–D: `amountOf`
  (`BillingController.java:63-96`), called at `:136`, `:143`, and `:179`.
- D–R1: the existing presence refusal (`:65-67`), unchanged.
- D–R2: the new presence-versus-type split (30.3's rule, applied to the
  money fields too).
- D–R3 and D–R4: the two checks the implementation adds inside
  `amountOf` (`:83-87`, `:91-94`); both refuse before the service call,
  so nothing is written (`AC-AMT-1`, `AC-AMT-2`).
- R1–R4–E: one `ApiException` answered by
  `ApiExceptionHandler`'s envelope
  (`services/billing/src/main/java/com/hotel/billing/web/ApiExceptionHandler.java:30-40`),
  carrying `details` and a fresh `traceId`; the service is mocked in
  `BillingControllerTest` (`:47-48`), which is how the guards prove no
  call ran.
- D–F: the service call itself (`BillingService.java:126-146`,
  `:168-190`, `:319-324`); the sign refusals at `:134-136`, `:172-174`,
  and `:321-323` stay in this layer by decision (30.1).
- F–V: the existing refusal set, unchanged.
- F–G: `ensureFolio` and the idempotency claim, then the insert, the
  balance movement, and the outbox event (`:142-160`, `:176-190`,
  `:324`).
- G–H: the operation payload the controller returns.
- E–E2: the rollback frame. A refusal raised in the adapter has no
  earlier write of its own to take back — no folio row, no claimed
  idempotency key, no line, no balance delta, no outbox event — so there
  is nothing to release and no compensating call exists or is needed.
  The whole change reverts with the single implementation PR: the two
  checks and the two catalogue sentences fall back to today's truncating
  `amountOf`, and no stored amount, migration, or backfill exists in
  either direction.

### 30.5 Contract decision: the three request schemas declare no `maximum`

The three money request schemas already declare the field as an integer
with a `minimum` only
(`contracts/http/PostCharge.json:18`, `RecordPayment.json:17`,
`UpsertChargeItem.json:16`), so a fractional value already violates the
contract the service publishes and the adapter's whole-number rule is
conformance to it, not a new constraint. The **ceiling stays out of the
schemas**:

- **Nothing would enforce it.** No validator runs on Billing's request
  path; the refusal is the adapter's. A `maximum` in the schema would
  state a bound the service does not read, which is exactly the drift
  `script/contract-check.sh` cannot detect.
- **One number, one home.** A schema `maximum` plus the adapter constant
  is two copies of the ceiling that must be kept equal by hand. The
  constant is the authoritative one, and the refusal sentence carries
  the value to the caller (`30.2`), so the caller learns the ceiling from
  the answer rather than from a schema it may never read.
- **No contract file, fixture, or `openapi.yaml` change.** The desk-loop
  OpenAPI subset and every `contracts/` fixture keep their bytes, so
  `script/contract-check.sh` and `script/openapi-route-check.sh` stay
  green without an edit, which is the `AC-AMT-5` condition.

What documents the bound instead: the money convention in
`docs/technical/api-spec.md` section 1 (a whole number of minor units,
bounded by one declared ceiling wherever a service accepts one), the
refusal in `docs/technical/error-handling.md` section 1.2, BR-61 in the
requirements set, and this section. Deciding later to add a `maximum` to
a schema is a contract change with its own fixture and gate work; it
would not move the enforcement point, and the ceiling value would then
have to be held equal to the adapter constant in the same change.

### 30.6 Verification plan

`qa-lead` owns the traceability rows (`docs/testing/traceability-matrix.md`
section 23); this is the architecture-side check the implementation must
satisfy. Every guard lives in
`services/billing/src/test/java/com/hotel/billing/web/BillingControllerTest.java`
(MockMvc, service mocked at `:47-48`) unless noted.

- **Constant guard.** The declared `MONEY_CEILING_MINOR` equals
  1 000 000 000 000 and the same value bounds all three fields.
- **Fractional guard, per money field (three).** `amountMinor` on
  `PostCharge`, `amountMinor` on `RecordPayment`, `priceMinor` on
  `UpsertChargeItem`: send `12.99`, assert HTTP 400, the four-key
  envelope, `code: "VALIDATION_FAILED"`, `details.field` the field, the
  `error.validation.amount_not_integer` sentence, a non-empty `traceId`,
  and `verifyNoInteractions(service)` so nothing was written.
- **Over-ceiling guard, per money field (three) plus the negative case.**
  Send 1 000 000 000 001 and −1 000 000 000 001; assert the same
  envelope with `error.validation.amount_above_ceiling`. An in-range
  negative still reaches the service and keeps the sign refusal.
- **Boundary pair.** 1 000 000 000 000 is accepted (the service is
  called) and one minor unit more is refused.
- **Whole value spelled with a decimal point.** `12.0` is served exactly
  as `12` is.
- **In-range regression, per field.** The existing amounts
  (`BillingControllerTest.java:53`, `:68`) keep their answer, and
  `RecordPayment`/`UpsertChargeItem` gain an in-range success case
  because no controller test drove them before this PR.
- **Percent guards.** A present non-numeric `percent` answers
  `field_number` naming `percent`; `8.5` is accepted and derives as
  today; the existing 0–100 and absent-field refusals
  (`services/billing/src/test/java/com/hotel/billing/service/BillingServiceTest.java:104`)
  stay unedited.
- **Catalogue guards.** One assertion per new key pins its sentence with
  the placeholders rendered
  (`services/billing/src/test/java/com/hotel/billing/util/MessagesTest.java:24`
  carries the same sample-guard shape), and
  `script/catalogue-coverage-check.sh` stays green.
- **Existing suites pass unedited** — no success or refusal assertion
  moves for an in-ceiling amount (`BillingControllerTest.java:111`,
  `:301`, `:331`, `:356`; `BillingServiceTest.java:55`, `:87`, `:104`,
  `:154`) — and `script/contract-check.sh` stays green with no contract
  file change.
- **Gate commands** (from `docs/architecture/services/billing.md`
  section 7): `mvn verify` in `services/billing`, plus
  `script/contract-check.sh` and `script/catalogue-coverage-check.sh`
  from the repo root.

### 30.7 Residual risks and re-tier trigger

- **The ceiling can be wrong in either direction.** Too small refuses a
  legitimate 730-night charge; too large admits a value the folio cannot
  meaningfully hold. R-16 records both. The 15×-plus headroom over the
  largest legitimate charge and the boundary guard are the mitigation,
  and a future ceiling change is a deliberate, guarded edit.
- **Value semantics follow the JSON spelling.** Because whole-ness is
  read from the decimal spelling, a caller that writes an amount as a
  rounded float can only be admitted when its spelling is whole
  (`12.0`); a caller that writes `12.000000000000001` is refused, which
  is the honest answer for an amount that is not a whole minor unit.
- **Per field, not per folio.** A folio's running total may exceed the
  ceiling and is settled by more than one payment (D-35's named
  consequence). Bounding a total is a separate decision.
- **The published schema is silent about the ceiling** (30.5). A
  contract reader learns it from the docs and from the refusal sentence,
  not from the schema.
- **Re-tier trigger.** Moving the ceiling into configuration (an
  environment variable, deployment setting, or per-hotel override) is a
  T4 change with its own release, deployment, and runbook delta. Adding
  a `maximum` to a request schema is a contract change with its own
  fixture and gate work. Changing a money field's wire type (to a string
  or a decimal) is a contract change across every caller.

### 30.8 Maintain-with-code

The implementation change adds the ceiling constant, the two checks and
the presence/type split in `amountOf`, the presence/type split in
`percentOf`, and the two catalogue sentences; it also refreshes this
section's line pins, `docs/architecture/services/billing.md` section 10,
and the `VALIDATION_FAILED` row of that page's section 6 if any cited
line moves (AC-AMT-5, `qa-lead`'s traceability section 23).
`dev-peer-review` treats a stale pin, a missing guard, or a refusal whose
`details.field` is absent as a review finding, the same as any drifted
spec.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-1117

## 31. Reporting date ranges carry a declared span cap (Refs #641)

Tier **T2 confirmed**: a caller-visible refusal on two Reporting read
operations, with no new subsystem, dependency edge, data model,
lifecycle state, endpoint, reader-visible surface, or error-code token.
ADR-0004 D1 keeps the envelope and its status mapping byte-identical, so
no ADR and no T3 record. Product done-conditions are
`docs/product/acceptance-criteria.md` section 24 (`AC-RPT-5`..`AC-RPT-7`)
with D-36 in `docs/project/decision-log.md` and R-17 in
`docs/project/risk-register.md`; FR/NFR wording is the `business-analyst`
handoff (`docs/requirements/mvp-requirements.md` section 32, NFR
`NFR-RPT-1`, and business rule BR-62), guard traceability the `qa-lead`
handoff (`docs/testing/traceability-matrix.md` section 24), the release
note and rollback pointer the `release-manager` handoff, and
implementation the `dev` handoff. This section records only the
architect-owned delta: where the check sits and why (31.1), the
night-versus-date arithmetic and its boundary (31.2), what the refusal
carries (31.3), the per-flow diagram with the happy and refusal edges
(31.4), the contract decision (31.5), the verification plan (31.6), and
the residual risks with the re-tier trigger (31.7).

As found (audit finding P1, at this spec head): `parseRange` parses both
ends, refuses a malformed one naming the field, and refuses `dateTo`
before `dateFrom` (`services/reporting/internal/store/store.go:440-453`,
the format refusals at `:441-449`, the order refusal at `:450-452`), but
nothing compares the distance between the two ends. Both range reports
then take the store mutex and walk every date in the window inclusively:
`Occupancy` locks at `:465` and loops at `:480`, scanning every active
reservation for every room type on every date; `Revenue` locks at `:520`
and walks the same loop at `:523`. One `0001-01-01`..`9999-12-31` window
is millions of iterations holding a mutex every other report read needs,
so a single caller stalls all reporting on the single on-premise host.
Rates already refuses a stay range longer than 730 nights
(`services/rates/internal/store/store.go:254-256`), so the two backends
currently disagree on the longest range they accept.

### 31.1 Where the check sits: in `parseRange`, before the lock, after auth

The refusal is added inside `parseRange`
(`services/reporting/internal/store/store.go:448-467`), as the fourth
and last of its window checks, after both format refusals and after the
order refusal. That position is the whole design:

- **It is the one helper both range reports already share.**
  `Occupancy` calls it at `:475` and `Revenue` at `:530`, and no other
  read does, so the span rule has exactly one home and no second copy to
  drift from — the same "one helper, one rule" reasoning as the Billing
  money adapter (section 30.1). `Sheet` (`:556`) and `Housekeeping`
  (`:632`) never call it, which keeps the one-date read and the
  no-range read untouched by construction rather than by a second
  condition.
- **It runs after authentication and after the presence checks.** The
  handler's `authed` wrapper answers `UNAUTHENTICATED` before any field
  is read (`services/reporting/internal/handler/handler.go:116-134`),
  and the route bodies refuse a missing `dateFrom`/`dateTo` before the
  service call (`:137-145`, `:163-170`). A span rule is therefore never
  reached without a session, and a missing field keeps its existing
  sentence instead of being reinterpreted as an over-wide window.
- **It runs before the store mutex.** Both call sites take `s.mu.Lock()`
  only after `parseRange` returns (`Occupancy` `:475` then `:479`,
  `Revenue` `:530` then `:534`), and the per-date loops start after the
  lock (`:494`, `:537`). A refused window therefore takes no lock, walks
  no date, reads no projection, and never holds up another report — the
  property `AC-RPT-5` states and the only reason the cap is worth having.
- **Why not the handler.** The handler is transport: it tests presence
  with `strField` and never parses a window date, so a span check there
  would either parse both dates a second time per route (two copies,
  two calendars) or need a new shared date helper above the store. It
  would also put a cross-field calendar rule in the layer that answers
  before the service exists, where the `DailySheet` and
  `HousekeepingReport` routes sit beside it with no window to bound.
- **Why not the service.** `service.Service` is a declared pass-through
  that "validates nothing itself beyond delegating"
  (`services/reporting/internal/service/service.go:31-41`, the package
  doc at `:1-5`), and every window rule the service has today lives in
  the store. Moving one rule up would split the window contract across
  two layers while the other three stay put.
- **Why not the request schema.** The cap is a cross-field constraint —
  `dateTo` bounded relative to `dateFrom` — and the two request
  manifests declare two independent `string`/`date` properties
  (`contracts/http/OccupancyReport.json:13-16`,
  `contracts/http/RevenueSummary.json:13-16`). No JSON Schema keyword in
  those hand-written manifests can express "at most 730 days after the
  other field", and no validator runs on Reporting's request path, so a
  published bound would be a promise nothing reads (31.5).

The constant: **`maxReportRangeNights = 730`**, one unexported integer
constant in the store package, declared beside `dateLayout` (`:34`) and
read by both operations through `parseRange`. It is a code constant, not
configuration — no environment variable, deployment file, runbook step,
or per-hotel entry carries or overrides it (D-36), the same rule the
body ceiling and the money ceiling follow (sections 29.1, 30.1). It is
named, not inlined, so the guard that proves the boundary reads the same
value the refusal renders.

`730` is not chosen here: `NFR-PERF-2` documents two years of a 50-room
hotel's data as the reporting need (`docs/requirements/mvp-requirements.md`
section 2), the guard that measures it drives exactly that window — 731
dates, 2024-01-01..2025-12-31
(`services/reporting/internal/service/perf_test.go:96-101`) — and Rates
already applies the same 730-night bound to a stay range
(`services/rates/internal/store/store.go:254-256`, documented in
`docs/architecture/services/rates.md` section 3). Adopting that number
keeps the backends in agreement and cuts no documented look-back.

### 31.2 The arithmetic: 730 nights is 731 inclusive dates

Both reports treat their window as inclusive at both ends — the loops
advance one calendar day at a time and stop only when the day is after
`dateTo` (`store.go:494`, `:537`) — so the cap is stated in **nights
between the ends** and the accepted row count is one more than that:

| `dateFrom` | `dateTo` | nights | inclusive dates | answer |
|---|---|---|---|---|
| 2024-01-01 | 2025-12-31 | 730 | 731 | served — today's rows (the perf guard's window) |
| 2024-01-01 | 2026-01-01 | 731 | 732 | refused, naming `dateTo` |
| 2024-06-01 | 2024-06-01 | 0 | 1 | served |
| 0001-01-01 | 9999-12-31 | ≈3.65 M | ≈3.65 M | refused without walking a date |

The comparison is calendar arithmetic on the two parsed values, not a
duration assumption:

- Both ends come from `time.Parse(dateLayout, …)` (`store.go:449`,
  `:453`), so both are UTC midnights and neither carries an offset or a
  DST transition.
- The check refuses when `to.After(from.AddDate(0, 0,
  maxReportRangeNights))`, i.e. when the far end is more than 730
  calendar days after the near end. Using the same `AddDate(0, 0, n)`
  form the loops advance by (`:494`, `:537`) means the bound and the
  walk count dates the same way: month lengths and the leap day are the
  calendar's problem in both places, so 2024-02-28..2024-03-01 (two
  nights in a leap year) and 2023-02-28..2023-03-01 (one night) are each
  counted correctly without a special case.
- Order still answers first. A reversed window has a negative span; the
  existing order refusal (`:457-459`) fires before the span comparison,
  so it keeps `error.validation.date_range_order` naming `dateTo` and
  never borrows the span sentence.

### 31.3 What the refusal carries

- **Code and status: `VALIDATION_FAILED`, 400** — the code a bad window
  already answers, through the existing constructor
  `validation(field, message)` (`store.go:30-32`), which sets
  `Code`, `Status: 400`, and `Details: {"field": field}`.
  `contracts/errors/envelope.json` is untouched, so the enum and the
  handler's rendering keep what they serve today (`writeOpError`,
  `services/reporting/internal/handler/handler.go:38-45`).
- **Details: `{"field": "dateTo"}`.** The far end is the offending one,
  which matches the existing order refusal (`:457-459`) and the field
  Rates names for its own bound (`departureDate`,
  `services/rates/internal/store/store.go:254-256`), so a caller reads
  one field name for every "your window is too long" answer.
- **Message: one new plain catalogue sentence.** Key
  `reporting.validation.date_range_span`, pattern "dateTo must be at
  most {max} nights after dateFrom.", sitting beside the existing
  window sentence `reporting.validation.date_to_order`
  (`services/reporting/internal/messages/en.json:175`). `{max}` is
  rendered from the constant — `messages.Num(int64(maxReportRangeNights))`
  (`services/reporting/internal/messages/messages.go:129-131`) — so the
  sentence shows `730` with the active locale's digit grouping instead
  of a pasted literal, exactly the `{max}` pattern the money-ceiling
  sentence uses (section 30.2). One key, one sentence, English source
  unchanged elsewhere (`NFR-I18N-1`), and
  `script/catalogue-coverage-check.sh` stays green because the key
  exists in the catalogue and its sample assertion pins the rendered
  sentence.
- **Trace: a fresh `traceId`**, as every envelope carries
  (`handler.go:38-45`).
- **One complete answer, no work done.** The refusal returns from
  `parseRange`, so the caller's read is over: no mutex is taken
  (`:479`, `:534`), no date is walked (`:494`, `:537`), no projection is
  read, no `asOf` is sampled, and no other report waits. Nothing is
  written — the reports are read-only projections — so there is no
  partial state to unwind.
- **Nothing inside the cap changes.** Every accepted window keeps its
  rows, row order, zero rows for dates without data, and `asOf`; the
  missing, malformed, and out-of-order refusals keep their code, status,
  field, and sentence; `DailySheet` (`:556`) and `HousekeepingReport`
  (`:632`) are not on this path and answer exactly as before
  (`AC-RPT-6`).

### 31.4 Per-flow diagram — range read: served, refused, and why nothing waits

```mermaid
flowchart TD
    A[POST /v1/reporting/OccupancyReport or RevenueSummary  handler.go:136 / :162] --> B{Bearer session present  handler.go:116-134}
    B -->|missing or blank| X1[401 UNAUTHENTICATED, no field read]
    B -->|present| C{dateFrom and dateTo present  handler.go:137-145 / :163-170}
    C -->|absent| X2[existing 400 VALIDATION_FAILED, field dateFrom or dateTo, error.validation.date_from_required / date_to_required]
    C -->|present| D[parseRange  store.go:448]
    D -->|malformed end| X3[existing 400 VALIDATION_FAILED naming the field, error.validation.date_from_format / date_to_format  store.go:449-456]
    D -->|dateTo before dateFrom| X4[existing 400 VALIDATION_FAILED naming dateTo, error.validation.date_range_order  store.go:457-459]
    D -->|dateTo more than 730 nights after dateFrom| R[new 400 VALIDATION_FAILED, details field dateTo, reporting.validation.date_range_span with 730  new check]
    D -->|span at or under 730 nights| E[Take the store lock  Occupancy store.go:479 / Revenue store.go:534]
    E --> F[Walk each inclusive date  Occupancy store.go:494 / Revenue store.go:537]
    F --> G[200 rows, asOf]
    R --> N[no lock taken, no date walked, no projection read, no state written]
    X1 --> N2[nothing read, nothing written]
    X3 --> N2
    X4 --> N2
    N2 --> N3[rollback frame: read-only path, nothing to compensate; the whole change reverts with the single implementation PR]
```

Edge trace (every edge cites code as implemented at this head; the one
new branch is the guard `AC-RPT-5` requires and the implementation PR
adds):

- A–B: `authed` (`services/reporting/internal/handler/handler.go:116-134`)
  wraps both range routes (`:136`, `:162`).
- B–X1: the existing `UNAUTHENTICATED` 401 (`:118-127`), unchanged — a
  span rule is never reached without a session.
- B–C: the presence checks that read `dateFrom` and `dateTo` with
  `strField` (`:137-145`, `:163-170`), unchanged.
- C–D: `svc.OccupancyReport` / `svc.RevenueSummary`
  (`services/reporting/internal/service/service.go:31-41`), which
  delegate straight to `store.Occupancy` (`store.go:474`) and
  `store.Revenue` (`:529`); each calls `parseRange` first (`:475`,
  `:530`).
- D–X3 and D–X4: the existing format and order refusals (`:449-456`,
  `:457-459`), unchanged — order answers before span, so a reversed
  window keeps the order sentence.
- D–R: the new span comparison against `from.AddDate(0, 0,
  maxReportRangeNights)` (31.2), raised through `validation("dateTo",
  messages.Text("reporting.validation.date_range_span", …))`
  (`store.go:30-32`).
- D–E: the lock is taken only after `parseRange` returns (`:479`,
  `:534`); a refusal never reaches it, which is the difference between
  this change and the finding.
- E–F–G: the per-date walk (`:494`, `:537`) and the handler's response
  rendering (`handler.go:147-159`, `:173-185`), unchanged.
- R–N and X1/X3/X4–N2: `writeOpError` renders one envelope with
  `code`, `message`, `details`, and a fresh `traceId` (`handler.go:38-45`);
  no lock, no walk, no projection read (`Occupancy` `:479-494`,
  `Revenue` `:534-537` are all below the refusal).
- N2–N3: the rollback frame. The reports are reads over the rebuilt
  projection, so a refusal has no earlier write of its own to take back
  and no compensating call exists or is needed. The whole change reverts
  with the single implementation PR — the constant, the comparison, the
  catalogue key, and the guards disappear together, and every window the
  service accepted before is accepted again. No migration, backfill, or
  stored row exists in either direction.

### 31.5 Contract decision: no token, no schema, no fixture, no version change

The two request manifests keep their bytes:

- **The bound is cross-field, so the schema cannot carry it.**
  `dateFrom` and `dateTo` are independent `string`/`date` properties
  (`contracts/http/OccupancyReport.json:13-16`,
  `contracts/http/RevenueSummary.json:13-16`). A `maximum` bounds a
  value, not a distance to a sibling field, so no keyword in these
  manifests expresses "at most 730 nights after `dateFrom`"; adding one
  would need a schema expression the format does not have.
- **Nothing would enforce a published bound.** No validator runs on
  Reporting's request path; the refusal is `parseRange`'s. A bound in
  the manifest would state a rule the service does not read, which is
  the drift `script/contract-check.sh` cannot detect (the same reasoning
  as section 30.5).
- **`VALIDATION_FAILED` is already published.** Both manifests already
  enumerate it for a bad window (`contracts/http/OccupancyReport.json:43`,
  `contracts/http/RevenueSummary.json:42`), so the refusal adds no code,
  no status, no operation, and no error enum entry.
- **The `when` prose stays as written.** Each manifest's
  `errors[].when` sentence enumerates the window refusals it had at
  authorship. Two precedents leave that prose alone when a new refusal
  joins the same code: `contracts/http/PostCharge.json:40` still lists
  only the item-kind, undefined-item, and negative-amount cases although
  the adapter now also refuses fractional and over-ceiling amounts
  (section 30), and the #630 body ceiling likewise added no `when`
  clause anywhere. The authoritative enumeration of what
  `VALIDATION_FAILED` covers for a report window is
  `docs/technical/error-handling.md` section 1.3 plus this section, so a
  manifest edit would be a third copy to keep in step. Address the
  caller-facing prose separately if the owner wants every refusal listed
  there; it is not part of this change and changes none of its
  conditions.

What documents the bound instead: the new error-handling subsection
(1.3), the date-window convention in `docs/technical/api-spec.md`
section 1, BR-62 in the requirements set, the `ReportingService` row in
that spec's section 2, and this section. Because no contract file,
fixture, or `openapi.yaml` copy moves, `script/contract-check.sh` and
`script/openapi-route-check.sh` stay green without an edit — the
condition `AC-RPT-7` states. Deciding later to publish the span in a
schema is a contract change with its own fixture and gate work; it would
not move the enforcement point.

### 31.6 Verification plan

`qa-lead` owns the traceability rows (`docs/testing/traceability-matrix.md`
section 24); this is the architecture-side check the implementation must
satisfy.

- **Constant guard.** The declared `maxReportRangeNights` is 730 and both
  range reports reach it through `parseRange` — one value, not two.
- **Over-cap refusal, per operation.** `OccupancyReport` and
  `RevenueSummary` with a 731-night window and with
  `0001-01-01`..`9999-12-31` each answer `VALIDATION_FAILED`, status
  400, `details.field` `dateTo`, the `reporting.validation.date_range_span`
  sentence carrying `730`, and no rows — at store level beside
  `TestReportWindowsAreValidated`
  (`services/reporting/internal/service/service_test.go:33-44`) and at
  HTTP level beside `TestReportingAuthAndValidation`
  (`services/reporting/internal/handler/handler_test.go:108-125`), which
  asserts the four envelope keys and a non-empty `traceId`.
- **Boundary pair, per operation.** The at-cap window
  (2024-01-01..2025-12-31, 731 inclusive dates) is served and returns
  today's rows, and one night more is refused. The existing
  `TestPerfTwoYearReportsRecordTimings`
  (`services/reporting/internal/service/perf_test.go:96`) keeps running
  unedited: it is the acceptance evidence that the documented two-year
  window is inside the cap.
- **The finding's own window.** A `0001-01-01`..`9999-12-31` request
  returns the refusal with no rows. The position rule is guarded
  directly: `TestSpanCheckRunsBeforeTheStoreLock`
  (`services/reporting/internal/store/store_test.go:413`) holds `s.mu`
  and requires both over-cap reads to answer within the failure-path
  timeout, so a check placed below the lock fails the guard rather than
  passing on status. The guard asserts placement, not latency; the
  unchanged perf guard remains the latency evidence.
- **Existing window guards unchanged.** The missing, malformed, and
  out-of-order refusals keep their code, status, field, and sentence
  with no assertion edit (`service_test.go:33-44`,
  `handler_test.go:108-125`, `messages_test.go:28-51`); a reversed window
  still answers the order sentence, not the span sentence.
- **One-date and no-range reads unchanged.** `DailySheet` and
  `HousekeepingReport` guards stay green with no edit
  (`service_test.go:46`, `handler_test.go:131`, the perf reads at
  `perf_test.go:226-291`).
- **Catalogue guards.** One sample assertion pins the new sentence with
  `{max}` rendered through `messages.Num`
  (`services/reporting/internal/messages/messages_test.go:28-51`), and
  `script/catalogue-coverage-check.sh` stays green.
- **Gate commands** (from `docs/architecture/services/reporting.md`
  section 7): `go build ./...`, `go test ./...`, `go vet ./...`, and
  `gofmt -l .` in `services/reporting`, plus `script/contract-check.sh`
  and `script/catalogue-coverage-check.sh` from the repo root.

### 31.7 Residual risks and re-tier trigger

- **The cap can be wrong in either direction.** Too tight refuses a
  legitimate long look-back; too loose leaves a window whose per-date
  walk still stalls every other report. R-17 records both. The
  mitigation is that 730 is the documented two-year need and the
  existing perf window, plus the boundary pair that fails if the number
  drifts.
- **The cap bounds the date walk, not the per-night scan.** Inside the
  cap, `Occupancy` still scans every active reservation per room type per
  date (`store.go:494-516`), so the measured 505 ms over 731 dates
  (`docs/testing/test-report.md:297-298`) grows with booking volume
  regardless of this change. `NFR-PERF-2` keeps that target; bounding
  the scan is a separate change.
- **A refusal answers 400, not 422 or 403.** A window the caller asked
  for and the product cannot serve is a caller-input refusal in this
  codebase's vocabulary (a bad window already answers
  `VALIDATION_FAILED`), and `AC-RPT-5` names that code. A distinct token
  would be a contract change.
- **Reads only.** No write path, stored row, event, or idempotency
  record is touched, so there is no partial-failure story beyond "the
  read did not run".
- **Re-tier trigger.** Making the cap configurable (environment
  variable, deployment setting, per-hotel override) is a T4 change with
  its own release, deployment, and runbook delta. Changing the number
  itself is a deliberate, guarded edit of the constant plus the
  sentence's rendered value, with the boundary pair updated in the same
  change. Publishing the span in a request schema is a contract change
  with fixture and gate work. Bounding `HousekeepingReport`,
  `DailySheet`, or adding pagination is a separate feature, not this
  guard.

### 31.8 Maintain-with-code

The implementation change adds the constant, the comparison in
`parseRange`, and the catalogue key, and it creates the guards of 31.6.
It also refreshes this section's line pins and
`docs/architecture/services/reporting.md` sections 4, 6, and 8 to the
as-built `file:line` at the merged head (`AC-RPT-7`, `qa-lead`'s
traceability section 24). `dev-peer-review` treats a stale pin, a missing
over-cap or at-cap guard, a refusal whose `details.field` is not
`dateTo`, and a span check placed below the store lock as review
findings, the same as any drifted spec.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-1130

## 32. Guest identity lookups refuse an ambiguous name and guest payloads carry declared bounds (Refs #640)

Tier **T2 confirmed** (recorded by `product-owner` in
`docs/product/acceptance-criteria.md` section 25): caller-visible
refusals on one read operation (`IdentifyGuest`), one write operation
(`UpsertGuest`), and one snapshot ingestion (`AttachReservation`), plus
one reader-visible desk state on the existing Book screen — no new
subsystem, dependency edge, data model, lifecycle state, endpoint, token
family, or error code. ADR-0004 D1 keeps the envelope and its status
mapping byte-identical, so no ADR and no T3 record. Product
done-conditions are `AC-GID-1`..`AC-GID-7`
(`docs/product/acceptance-criteria.md` section 25) with D-37 in
`docs/project/decision-log.md` and R-18 in
`docs/project/risk-register.md`, plus the Book-screen UI contract delta
in `docs/product/desk-ui-design-rollout.md` section 6.22; FR wording is
the `business-analyst` handoff (`docs/requirements/mvp-requirements.md`
section 33, `FR-GID-1`..`FR-GID-3`, and business rule BR-63); guard
traceability the `qa-lead` handoff (`docs/testing/traceability-matrix.md`
section 25); the release note and rollback pointer the `release-manager`
handoff; and implementation the `dev` handoff. This section records only
the architect-owned delta: where each check sits and why (32.1), the
ambiguity refusal shape (32.2), the payload bounds (32.3), the calendar
date rule (32.4), the per-flow diagrams (32.5), the contract decision
(32.6), the verification plan (32.7), the NFR disposition (32.8),
the residual risks and re-tier triggers (32.9), and maintain-with-code
(32.10).

As found at the pre-change head (audit findings G1, G2, G3; the
as-built pins follow this list):

- **G1 — a name lookup serves the first match.** The in-memory
  `findGuest` walks the map and returns the first record whose
  `fullName` equals the wanted name
  (`services/guests/src/store.ts:308-326`, the loop and return at
  `:318-322`), and the Postgres twin asks for one row
  (`services/guests/src/pgstore.ts:169-194`, the `LIMIT 1` query at
  `:183-187`). Two guests sharing a name therefore hand the desk one
  guest's profile, contact, preferences, notes, and stay links with no
  sign that a choice was made — the wrong-profile (PII) read the finding
  names. The name branch is reachable only through `IdentifyGuest`
  (`store.ts:242-245`, `pgstore.ts:87-90`); `GetGuest` and
  `GetBookingContext` pass `guestId` only (`store.ts:247-264`,
  `pgstore.ts:92-109`) and never reach it.
- **G2 — the guest write stores any object and any note.** `asObject`
  turns any non-object into `{}` and passes any object through
  (`store.ts:166-168`); `upsertGuest` uses it for `contact` and
  `preferences` with no shape, field-count, key, or value check, and
  accepts `notes` as any string with no bound (`store.ts:220-240`, the
  three fields at `:231-233`; the Postgres twin at `pgstore.ts:63-85`,
  the fields at `:70-72`). The 64 KiB body ceiling (LLD
  [section 29](#29-bounded-request-bodies-and-finite-server-timeouts-refs-630))
  bounds the request, not one guest field.
- **G3 — a confirmation date is shape-checked, not calendar-checked.**
  `requireDate` tests `^\d{4}-\d{2}-\d{2}$` only (`store.ts:170-175`); it
  is reached from `toConfirmationRecord` for `dates.checkIn` and
  `dates.checkOut` (`store.ts:191-212`, the dates at `:208`), so
  `2026-13-45` and `2026-02-31` are accepted where the Go services'
  `time.Parse` refuses them.

As built by the #640 implementation PR (this section's pins below are
the merged-head `file:line`):

- The counted name branch is `findGuest` at `store.ts:407-438` (count
  loop `:421-428`, shared refusal at `:432-434`) and `pgstore.ts:173-206`
  (`count(*) OVER ()` query `:190-195`, refusal `:199-202`); the one
  shared constructor is `ambiguousGuestName` at `store.ts:240-246`.
- The four bound constants are `store.ts:173-176`, the shared
  validators `:183-218` (object shape) and `:224-235` (notes), called at
  `:323-325` in memory and `pgstore.ts:71-76` in Postgres.
- The calendar round-trip is in `requireDate` `store.ts:248-268`
  (shape `:249-251`, UTC round-trip `:256-266`), reached from
  `toConfirmationRecord` `:301` and the snapshot writes `:386-390` /
  `pgstore.ts:143-147`.
- The catalogue keys are `guests.validation.ambiguous_name`,
  `guests.validation.contact_shape`, and `guests.validation.notes_length`
  (`messages/en.json:211-213`, mirrored to
  `services/guests/src/messages.en.json` and `messages/vi.json`), and the
  desk branch is `isAmbiguousGuestName` at
  `app/src/views/BookView.vue:484-490`, used in `onFindGuest`
  (`:757-767`).

### 32.1 Where each check sits: in the shared store helpers, before any profile read or write

- **The ambiguity check goes in `findGuest`, in both stores, on the name
  branch only.** The match set is store-specific (a map scan against a
  SQL read), so each store counts its own matches, but the refusal itself
  is built by one shared constructor in `store.ts` (32.2), so code,
  status, details, and sentence cannot drift between the twin
  implementations — the precedent is `requireUuid`, `requireString`, and
  `toConfirmationRecord`, all exported from `store.ts` and imported by
  `pgstore.ts:5-26`. It counts every match before it answers, which is
  the whole finding: a `LIMIT 1` or a `return` on the first hit is
  exactly the regression the guard must catch. The `guestId` branch stays
  first and untouched (`store.ts:408-414`, `pgstore.ts:174-184`), so a
  caller holding an id always reads the profile it asked for — including
  one of two same-named guests — and the blank/absent-identifier refusal
  stays where it is (`store.ts:437`, `pgstore.ts:205`).
- **The payload checks go in a shared validator pair in `store.ts`,
  called at the top of both `upsertGuest` implementations** — after
  `guestId`/`fullName`/`actor` are validated and before the first store
  access: in the in-memory store before `this.guests.get(id)`
  (`store.ts:326`) and therefore before the record write and the outbox
  push (`:336-337`); in the Postgres store before either object is
  serialised and before the `INSERT ... ON CONFLICT` (`pgstore.ts:70-85`).
  They validate the request fields, never the stored rows.
- **The date check goes inside `requireDate`** (`store.ts:248-268`),
  which both stores already reach through `toConfirmationRecord`
  (`store.ts:284`, called from `attachReservation` at `:386-390` and
  `pgstore.ts:143-147`) — one home, one calendar, no second parser.
- **Why not the handler.** `server.ts` reads the body and dispatches by
  operation label (`server.ts:121-198`; `UpsertGuest` `:136`,
  `IdentifyGuest` `:149`, `AttachReservation` `:182`) and performs no
  field validation; the store layer is where `requireUuid`,
  `requireString`, `requireDate`, and `requirePriceMinor` already live.
  A handler rule would sit above the `GuestStoreAPI` interface both
  stores implement and leave the other store free to disagree — the
  drift `AC-GID-1` and `AC-GID-7` forbid ("both stores refuse the same
  values").
- **Why not the request schema.** No validator runs on the Guests request
  path, and the manifests declare open objects
  (`contracts/http/UpsertGuest.json:14-21`, `additionalProperties: true`).
  A `maxLength`/`maxProperties` published there would be a promise
  nothing reads (32.6), the same decision the money ceiling records in
  `docs/technical/api-spec.md` section 1.
- **Why not the Postgres schema.** The bounds are write-time guards on
  one request, not column constraints: stored rows may already hold a
  longer note or another object shape, and `AC-GID-7` forbids a
  migration, backfill, or repair. `guests.guests` keeps its columns
  (`services/guests/migrations/002_schema.sql:22-34`).

### 32.2 The ambiguity refusal: count, refuse, serve nothing

- **Code and status: `VALIDATION_FAILED`, 400**, raised through the
  existing `HttpError` (`services/guests/src/errors.ts:31-42`) — the code
  a bad lookup field already answers. No enum entry, status mapping, or
  envelope field changes (`contracts/errors/envelope.json` untouched).
- **Details:
  `{"field": "fullName", "fullName": <the trimmed name searched>, "matches": <exact match count>}`.**
  The field name is what the desk branches on (below), the searched name
  is what staff typed, and the count is the real number of matching
  guests — not "2 or more" — carried in `details.matches`.
- **Message: one new plain catalogue sentence `guests.validation.ambiguous_name`**
  beside today's guests keys (`messages/en.json:211`, mirrored in
  `services/guests/src/messages.en.json`),
  exactly "The name {fullName} matches more than one guest; identify the
  guest by id." — the product and requirements copy
  (`docs/product/acceptance-criteria.md` section 25 rule 2;
  `docs/requirements/mvp-requirements.md` section 33.1 `FR-GID-1`) — with
  `{fullName}` the searched name. The match count appears in
  `details.matches` only: the sentence carries no second placeholder, so
  the key keeps one exact string and one placeholder set in both
  locales. It names no envelope code, status, SQL, host, path, or stack
  trace (`NFR-I18N-1`).
- **One shared constructor** (for example `ambiguousGuestName(fullName,
  matches)` in `store.ts`) builds the refusal for both stores, so the
  details shape and the sentence have exactly one home; counting the
  matches is the only store-specific part.
- **Nothing is served.** The refusal returns from `findGuest`, so
  `identifyGuest` never assembles the profile-with-links object
  (`store.ts:341-344`, `pgstore.ts:91-94`): no `guestId`, `fullName`,
  `contact`, `preferences`, `notes`, `returningFlag`, `pastStayCount`,
  or `stayLinks` appears in the body, the links read is never issued
  (`pgstore.ts:92-93`), and nothing is written on this path.
- **Precedence inside the name branch.** Exact equality on the trimmed
  name (today's rule, unchanged) resolves the set: zero matches keep
  `NOT_FOUND` with `guests.notfound.guest_by_name` (`store.ts:429-430`,
  `pgstore.ts:196-197`); one match serves exactly as today; two or more
  refuse. An absent or blank name keeps `guests.validation.guest_or_name`
  naming `guestId` (`store.ts:437`, `pgstore.ts:205`) before the branch
  runs.
- **The desk distinguishes the refusal by code and field, never by
  wording.** `code === "VALIDATION_FAILED"` together with
  `details.field === "fullName"` selects the Book screen's
  `desk.book.guest_ambiguous` sentence (`isAmbiguousGuestName`,
  `app/src/views/BookView.vue:484-490`, used in `onFindGuest`
  `:757-767`); every other failure keeps the generic fallback
  (`errorMessage` `:493-499`). `details` is already read this way at
  `:501-508`). `IdentifyGuest` has exactly one other
  `VALIDATION_FAILED` today and it names `guestId` (`store.ts:437`), so the pair is unambiguous for this
  operation; switching on resolved wording is forbidden by the catalogue rule
  (`docs/product/desk-ui-design-rollout.md` section 7).
- **Postgres read shape.** The count must be exact, so the statement
  returns the total beside at most the rows needed — for example
  `count(*) OVER ()` beside `LIMIT 2` in one statement — because a bare
  `LIMIT 1` can answer neither the zero case nor the count without a
  second query. Reading at most two profile rows keeps the refused case
  from materialising every matching profile; the count scan itself is a
  residual cost recorded in 32.9.

### 32.3 The payload bounds: one declared shape, one declared length

Four named code constants in `services/guests/src/store.ts`, shared by
both stores:

| Constant | Value | Field(s) | Rule |
|---|---|---|---|
| `MAX_GUEST_PAYLOAD_FIELDS` | 16 | `contact`, `preferences` | at most 16 own fields |
| `MAX_GUEST_PAYLOAD_KEY_LENGTH` | 64 | `contact`, `preferences` | every key non-empty and at most 64 UTF-16 code units |
| `MAX_GUEST_PAYLOAD_STRING_LENGTH` | 256 | `contact`, `preferences` | a string value at most 256 UTF-16 code units |
| `MAX_GUEST_NOTES_LENGTH` | 2000 | `notes` | at most 2 000 UTF-16 code units |

- **Accepted:** `contact` and `preferences` are plain JSON objects with
  at most 16 own fields; every key is non-empty and at most 64 code
  units; every value is a string of at most 256 code units, a finite
  number, or a boolean. `notes` is a string of at most 2 000 code units.
- **Refused, naming the field, one envelope, nothing written:** a
  present `contact`/`preferences` that is an array, a string, a number,
  or a boolean; an object with more than 16 fields, an empty or
  over-64-character key, a nested object, an array entry, a `null`
  entry, a string entry longer than 256 characters, or a number entry
  that is not finite; a present `notes` that is not a string (including
  an explicit `null`) or is longer than 2 000 code units.
- **Sentences:** `guests.validation.contact_shape` — "{field} must be an
  object of at most 16 fields whose values are text up to 256 characters,
  numbers, or true/false." — the exact product and requirements copy
  (`docs/product/acceptance-criteria.md` section 25 rule 3;
  `docs/requirements/mvp-requirements.md` section 33.1 `FR-GID-2`) — and
  `guests.validation.notes_length` — "{field} must be at most {max}
  characters." — with `{max}` rendered from `MAX_GUEST_NOTES_LENGTH`
  through `formatNumber`, so the sentence shows `2,000` in the `en`
  locale instead of a pasted literal. Both carry the field name, and
  neither names a code, status, or stack trace (`NFR-I18N-1`).
  **Details:** `{"field": "contact" | "preferences" | "notes"}`.
- **Order:** `contact`, then `preferences`, then `notes`, in both
  stores, so a request with several offending fields answers exactly one
  envelope naming the first offender in declaration order.
- **Present, absent, and explicit null.** An absent field
  (`undefined`) keeps today's per-store behaviour: the in-memory store
  resets `contact` to `{}` and keeps the stored `preferences`, while a
  Postgres update keeps the stored `contact` as well as the stored
  `preferences` (`COALESCE` on insert and `CASE ... IS NULL` on update,
  `pgstore.ts:77-83`, the `contact` `CASE` at `:81`); `notes` keeps the
  stored value on update and is `""` on create in both stores
  (`store.ts:320-332`; `pgstore.ts:73-88`). Only a present value is
  validated, so no absent field is refused and no store is changed. An
  explicit `null` for `contact` or `preferences` keeps today's coercion
  (both stores store `{}`; the shared validator returns `{}` at
  `store.ts:183-190`, consumed at `:330-331` and `pgstore.ts:74-75`), so
  no validator runs on a null object field; an
  explicit `null` for `notes` is refused, because `AC-GID-4` and
  `FR-GID-2` refuse a present non-string `notes` and today's
  invalid-value-means-keep path accepted it silently. No desk caller
  sends `notes` as null today: the Book screen's register sends
  `fullName` and `actor` only (`app/src/views/BookView.vue:787-790`).
- **Bound provenance.** The largest fixtures in the tree are a
  28-character note (`services/guests/src/server.test.ts:128-147`) and a
  one-field preference object
  (`services/guests/contract-tests/UpsertGuest.json:5-9`), so 2 000 code
  units is more than seventy times the only note fixture, and 16 fields,
  64-character keys, and 256-character values sit far above one field.
  The whole request also stays under the 64 KiB body ceiling (LLD
  section 29), so these bounds shape one field rather than police body
  size.
- **Reads are unchanged, and no migration exists.** No re-validation
  happens in `toGuest` (`pgstore.ts:42-60`) or on an in-memory record,
  so a stored longer note or differently shaped object keeps reading
  through `GetGuest`, `IdentifyGuest`, and `GetBookingContext` exactly as
  stored; no truncation, backfill, or repair is attempted
  (`AC-GID-7`).
- **Constants, not configuration.** No environment variable, deployment
  file, runbook step, or per-hotel entry carries or overrides any of the
  four values — the same rule the body ceiling and the money ceiling
  follow (LLD sections 29.1 and 30.1).

### 32.4 The confirmation date rule: the date must exist on the calendar

- **Shape first, then the calendar.** `requireDate` keeps its
  `YYYY-MM-DD` shape test and trim (`store.ts:248-251`), then parses the
  three components and requires them to round-trip through a UTC date:
  build the date with `setUTCFullYear(y, m - 1, d)` (which treats a year
  such as `0099` literally, unlike `Date.UTC`, whose 0-99 mapping is
  1900+n) and require `getUTCFullYear() === y`,
  `getUTCMonth() === m - 1`, and `getUTCDate() === d` (`:256-266`). An
  overflowing day or month fails the round-trip; the real leap day
  `2024-02-29` passes; `2026-13-45`, `2026-02-31`, and `2026-00-10` fail.
- **The refusal keeps today's kind and sentence.** `VALIDATION_FAILED`,
  400, `details` naming `dates.checkIn` or `dates.checkOut`, and the
  existing `guests.validation.date_format` sentence
  (`store.ts:249-251`, catalogue `messages/en.json:206`) — no new
  catalogue key for the date rule, per `AC-GID-5`.
- **One home, before the snapshot is stored.** `requireDate` is called
  only by `toConfirmationRecord` (`store.ts:301`), which both
  `attachReservation` implementations call before the confirmation write
  (`store.ts:387-388`, `pgstore.ts:144-145`), so an invalid date refuses
  before the map write and a later `produceConfirmation` still answers
  `NOT_FOUND` (`store.ts:392-400`, `pgstore.ts:149-157`).
- **Nothing else moves.** No other operation calls `requireDate`; a
  `checkIn` after `checkOut` stays as accepted as it is today (no
  ordering rule is added, per `AC-GID-5`); and the value stays a
  hotel-local calendar-day string (`NFR-TZ-1`, BR-43), with no timestamp
  form or display rule touched.

### 32.5 Per-flow implementation diagrams

Three touched flows. Each diagram is the specified shape; the
implementation PR refreshes the code pins and keeps the edges.

**(a) `IdentifyGuest` — served, ambiguous, and not found.**

```mermaid
flowchart TD
    A[POST /v1/guests/IdentifyGuest  server.ts:149] --> B{Bearer session present  server.ts:130-132}
    B -->|missing| X1[401 UNAUTHENTICATED, no field read]
    B -->|present| C{guestId given  store.ts:408 / pgstore.ts:174}
    C -->|yes| D[Read the one record by id  store.ts:409-414 / pgstore.ts:175-184]
    C -->|no, fullName given| E[Count every record whose fullName equals the trimmed name  store.ts:415-428 / pgstore.ts:185-195]
    C -->|neither| X2[existing 400 VALIDATION_FAILED naming guestId, guests.validation.guest_or_name  store.ts:437 / pgstore.ts:205]
    E -->|0 matches| X3[existing 404 NOT_FOUND, guests.notfound.guest_by_name  store.ts:429-430 / pgstore.ts:196-197]
    E -->|1 match| F[Serve the profile with its stay links  store.ts:341-344 / pgstore.ts:91-94]
    E -->|2 or more matches| R[new 400 VALIDATION_FAILED, details field fullName, fullName, matches, guests.validation.ambiguous_name  store.ts:432-434 / pgstore.ts:199-202]
    D --> F
    F --> O[200 profile exactly as today]
    R --> N[no profile, contact, preferences, notes, returningFlag, pastStayCount, or stayLinks returned; no links read; nothing written]
    X1 --> N2[rollback frame: read-only path, nothing to compensate; the whole change reverts with the single implementation PR]
    X2 --> N2
    X3 --> N2
    N --> N2
```

Edge trace (as built; the one new branch is the refusal `AC-GID-1`
requires):

- A–B: the shared Bearer check (`services/guests/src/server.ts:130-132`),
  unchanged.
- B–C: `IdentifyGuest` dispatch (`server.ts:149`) into
  `identifyGuest` (`store.ts:341`, `pgstore.ts:91`), which calls
  `findGuest` first (`store.ts:342`, `pgstore.ts:92`).
- C–D: the `guestId` branch (`store.ts:409-414`,
  `pgstore.ts:175-184`), unchanged; an unknown id keeps `NOT_FOUND`
  naming `guestId`.
- C–E: the name branch (`store.ts:415-428`, `pgstore.ts:185-195`);
  the first-match loop and `LIMIT 1` are replaced by the count.
- E–X3 and E–F: the existing not-found and served outcomes
  (`store.ts:429-430` vs `:341-344`; `pgstore.ts:196-197` vs `:91-94`),
  with the profile assembled only after the branch returns.
- E–R: the new refusal, built by the shared constructor at
  `store.ts:240-246` (32.2) and raised before any profile is assembled.
- R–N: no read of `contact`, `preferences`, `notes`, or `stayLinks`
  happens below the refusal in either store; `stayLinksFor` is only
  called after a record is returned (`pgstore.ts:92-93`).
- X1/X2/X3–N2 and N–N2: the rollback frame. The operation is a read, so
  a refusal has no earlier write of its own and no compensating call
  exists or is needed; the change reverts with the single implementation
  PR.

**(b) `UpsertGuest` — inside the declared shape, or nothing written.**

```mermaid
flowchart TD
    A[POST /v1/guests/UpsertGuest  server.ts:136] --> B[Validate guestId, fullName, actor  store.ts:313-319 / pgstore.ts:62-68]
    B --> C{contact, then preferences, then notes inside their declared bound  store.ts:323-325 / pgstore.ts:71-76}
    C -->|yes| D[Write the row and, in the in-memory store, the guest-upserted event  store.ts:336-337 / pgstore.ts:77-88]
    C -->|no| R[new 400 VALIDATION_FAILED naming the field, guests.validation.contact_shape or guests.validation.notes_length]
    R --> N[no row, no stay link, no guest-upserted event; the stored profile is untouched]
    D --> O[200 profile as today]
    R --> N2[rollback frame: refusal precedes the write, so there is no partial row or event to unwind]
    N --> N2
```

Edge trace:

- A–B: dispatch (`server.ts:136`) into `upsertGuest`
  (`store.ts:313`, `pgstore.ts:62`); the three existing field checks run
  exactly as today (`store.ts:314-319`, `pgstore.ts:63-68`).
- B–C: the new validators, shared from `store.ts:183-235` (32.3), run in
  the declared order before the first store access (`store.ts:323-325`),
  before either object is serialised (`pgstore.ts:71-76`), and before
  the insert (`pgstore.ts:77`).
- C–D: the record write and the in-memory outbox push
  (`store.ts:336-337`) or the `INSERT ... ON CONFLICT` with its
  `RETURNING` (`pgstore.ts:77-88`), unchanged below the guard.
- C–R: the two new sentences and the `details` field (32.3).
- R–N: every write in both implementations sits below the guard, so a
  refusal leaves the previous row — including its previously stored
  note and objects — exactly as it was.
- R–N2: the rollback frame; the refusal is decided before any write, so
  there is no partial state to compensate.

**(c) `AttachReservation` — a real calendar date, or nothing stored.**

```mermaid
flowchart TD
    A[POST /v1/guests/AttachReservation  server.ts:182] --> B[toConfirmationRecord  store.ts:284]
    B --> C{dates.checkIn and dates.checkOut shape and calendar  store.ts:248-268}
    C -->|valid| D[Store the confirmation snapshot  store.ts:386-390 / pgstore.ts:143-147]
    C -->|invalid or non-existent| R[existing 400 VALIDATION_FAILED naming the field, guests.validation.date_format]
    R --> N[no confirmation stored; ProduceConfirmation still answers NOT_FOUND  store.ts:392-400 / pgstore.ts:149-157]
    D --> O[200 confirmation record as today]
    R --> N2[rollback frame: nothing written, nothing to compensate]
    N --> N2
```

Edge trace:

- A–B: dispatch (`server.ts:182`) into `attachReservation`
  (`store.ts:386`, `pgstore.ts:143`), which validates the whole snapshot
  through `toConfirmationRecord` (`store.ts:387`, `pgstore.ts:144`).
- B–C: the existing shape test plus the new calendar round-trip in
  `requireDate` (`store.ts:248-268`), reached from the dates line
  (`store.ts:301`).
- C–D: the confirmation write (`store.ts:388`, `pgstore.ts:145`),
  unchanged.
- C–R: the existing sentence and `details` naming the offending field
  (`store.ts:249-251`), reused without a new key.
- R–N: the store write is below the validator, so a refused snapshot is
  never cached and the later read still misses.
- R–N2: the rollback frame; confirmations are ephemeral local copies
  (schema.md section 5), so a refusal has no stored row to undo.

### 32.6 Contract decision: no new token, one error-list line, no schema keyword

- **`VALIDATION_FAILED` is already published for both operations**
  (`contracts/http/IdentifyGuest.json:32-36`,
  `contracts/http/UpsertGuest.json:36-39`), so no code, status, enum
  entry, operation, request or response field, or contract version
  changes; `contracts/errors/envelope.json` is untouched (ADR-0004 D1).
- **One caller-facing line moves: the `IdentifyGuest` error list.** The
  existing `VALIDATION_FAILED` entry gains the ambiguity clause —
  "Neither guestId nor fullName is given, or fullName matches more than
  one guest." Prose only: the code, status, and operation are unchanged,
  and this is the line `product-owner` assigned to the architect handoff
  (`docs/product/acceptance-criteria.md` section 25); this spec PR
  carries the edit. #641 left every `when` sentence as written because no
  owner had assigned an edit (section 31.5); here the assignment is
  explicit, so the sentence moves and
  `docs/technical/error-handling.md` section 1.4 stays the authoritative
  enumeration. The `UpsertGuest` error list keeps its `when` prose
  ("Missing fullName or actor."), the PostCharge precedent section 31.5
  records: the bounds are documented in section 1.4 of the taxonomy and
  in this section, and a third copy is not kept in step.
- **The `UpsertGuest` request manifest keeps its bytes.** `contact`,
  `preferences`, and `notes` stay unconstrained
  (`contracts/http/UpsertGuest.json:14-21`). JSON Schema could express
  these bounds (`maxProperties`, `propertyNames`, an
  `additionalProperties` union, `maxLength`) — unlike the cross-field
  report span — but no validator runs on the Guests request path, so a
  published bound would be documentation the service never reads; the
  money ceiling follows the same rule (`docs/technical/api-spec.md`
  section 1). Publishing them later is a contract change with fixture
  and gate work of its own and would not move the enforcement point.
- **No route or generated surface moves.** The desk-loop
  `contracts/openapi.yaml` carries no Guests operation (its paths are
  SignIn, QuotePrice, the reservation reads, AssignRoom, the billing
  writes, and the stay transitions), so `script/openapi-route-check.sh`
  and `script/contract-check.sh` stay green without an edit.
- **Documented instead:** `docs/technical/error-handling.md` section 1.4
  (the taxonomy entry), one `docs/technical/api-spec.md` section 1 bullet
  for guest payloads and the `GuestService` row in section 2, one
  `docs/technical/schema.md` section 5 note that the columns stay
  unbounded and the bounds are write-time, `docs/architecture/services/guests.md`
  sections 4 and 6 plus its section 8 delta, and this section.

### 32.7 Verification plan

`qa-lead` owns the traceability rows
(`docs/testing/traceability-matrix.md` section 25); this is the
architecture-side check the implementation must satisfy.

- **Ambiguity refusal, both stores, with the count proven.** Two guests
  with one `fullName`, `IdentifyGuest` by that name → 400
  `VALIDATION_FAILED`, `details.field` `fullName`, the searched name,
  the exact match count, the `guests.validation.ambiguous_name`
  sentence, a non-empty `traceId`, and no profile keys in the body. The
  guard must hold a store that contains both guests, so an early
  `return` or a `LIMIT 1` regression fails it rather than passing on
  status.
- **Placement.** A refused name lookup leaves both profiles readable by
  `guestId` afterwards, and the in-memory store's outbox and row count
  are unchanged by the refusal — the check runs on the read path and
  writes nothing.
- **Unchanged outcomes.** The unique-name guard
  (`services/guests/src/server.test.ts:94-126`), the unknown-guest and
  missing-name guard (`:149-172`), the full-profile-by-id guard
  (`:174-214`), and the Postgres round-trips (the describe at `:947`,
  round-trips `:948-963` and `:965-984`) stay green without an assertion
  change; a `guestId` read of each of two same-named guests returns its
  own profile.
- **Payload refusals, one case per refused shape**, each asserting 400
  `VALIDATION_FAILED`, `details.field` `contact` or `preferences`, the
  shape sentence, a `traceId`, and nothing written: array, string,
  number, and boolean in place of the object; 17 fields; an empty key; a
  65-character key; a nested object; an array entry; a `null` entry; a
  257-character string entry; a non-finite number. The at-bound case
  (16 fields, a 64-character key, a 256-character string) is stored as
  sent.
- **`notes` refusals and the boundary pair.** A 2 000-code-unit note is
  stored as sent; 2 001 is refused naming `notes` with the length
  sentence; a number and an explicit `null` are refused; each refusal
  leaves a previously stored note intact on update.
- **Calendar dates.** `2026-13-45`, `2026-02-31`, and `2026-00-10` are
  refused naming `dates.checkIn`/`dates.checkOut` with the existing
  `guests.validation.date_format` sentence and no stored confirmation
  (`ProduceConfirmation` still `NOT_FOUND`); `2024-02-29` is accepted;
  the existing confirmation guards (`:259-288`, `:290-319`, `:350-373`)
  keep passing unchanged.
- **Catalogue and desk.** One sample assertion per new key
  (`guests.validation.ambiguous_name`, `guests.validation.contact_shape`,
  `guests.validation.notes_length`) beside
  `services/guests/src/messages.test.ts:28-38`, with `{max}` rendered
  from the constant; the Book-screen ambiguity state renders
  `desk.book.guest_ambiguous` in both locales, resolves no guest, keeps
  the name and the Find/Register controls, and never renders the
  not-found or request-failed sentence; the unique-name and not-found
  states keep today's wording.
- **No migration and no read-side rule.** A profile already holding a
  longer note or a differently shaped object still reads through all
  three reads exactly as stored, and no migration file is added
  (`services/guests/migrations/002_schema.sql:22-34`).
- **Gate commands** (from `docs/architecture/services/guests.md`
  section 7): `npm ci`, `npm run build`, `npm test`, and `npm run lint`
  in `services/guests`; `npm test` in `app` for the desk row; plus
  `script/contract-check.sh` and `script/catalogue-coverage-check.sh`
  from the repo root.

### 32.8 The NFR disposition: no new NFR, and no existing NFR changes

Decision recorded for the spec set: **this change adds no NFR and changes
no existing one; there is no guest-identity NFR family.**

- The `business-analyst` handoff states it explicitly: "No new NFR is
  added and no existing NFR changes"
  (`docs/requirements/mvp-requirements.md` section 33.4), which is why
  the requirements tree carries `FR-GID-1`..`FR-GID-3` and no
  guest-identity NFR id.
- The binding NFR citations for this change are the existing ones:
  `NFR-I18N-1` (the three catalogue sentences, both locales), `NFR-AUD-1`
  (a refusal records and emits nothing), `NFR-PERF-1` (the desk guest
  find keeps its budget), `NFR-CON-1`/`NFR-CON-2`, `NFR-SEC-1`/`NFR-SEC-2`,
  `NFR-AVL-1`, `NFR-TZ-1`, and `NFR-DSK-2` — all unchanged. `AC-GID-7`
  traces exactly to `NFR-I18N-1` and `NFR-AUD-1`.
- A new NFR would need a measurable target this change does not
  introduce: the four bounds are fixed code constants, not a service
  level, latency, or ceiling that a test could measure against a budget.
  The refusals reuse `VALIDATION_FAILED` and existing NFR budgets, so
  writing an NFR would state a promise nothing distinct measures.
- **Disposition:** the product half dropped its earlier citation of a
  guest-identity NFR family at its head `2045134` ("Cite only the
  `FR-GID` family in the guest identity ACs"), so
  `docs/product/acceptance-criteria.md` section 25 now cites
  `FR-GID-1`..`FR-GID-3` only and states the no-change NFR disposition. No
  product or requirements edit is outstanding: this subsection is the
  architectural record that the change carries no NFR delta, and section
  33.4 is the authoritative no-change statement.

### 32.9 Residual risks and re-tier triggers

- **A stricter identity read refuses a flow that relied on first match**
  (R-18, accepted by D-37). A name shared by two guests can no longer be
  resolved on the Book screen at all: staff must hold a `guestId` (which
  the Stay, Folio, and Print flows already carry) or the manager must
  distinguish the records. There is no desk search by id today; that
  consequence is the accepted product decision, not an architecture
  gap. A merge or distinguish flow is a separate T2/T3 change.
- **The count is a fuller read than the lookup it replaces.**
  `guests.guests` has no index on `full_name`
  (`services/guests/migrations/002_schema.sql:22-34`), and today's
  `LIMIT 1` stops at the first match, so an exact count scans the
  matching rows and, without an index, the table. At the pilot's
  guest-table size this stays inside `NFR-PERF-1`; adding an index is a
  separate change that carries a migration, which `AC-GID-7` forbids
  here. Re-tier if the guest table outgrows the desk budget.
- **A wrong bound can refuse a legitimate note or object** (R-18). The
  mitigation is that the constants sit far above the largest fixtures,
  every bound has an at-bound and a one-over guard, and a refusal writes
  nothing, so a retry with a shorter value is lossless. Changing a bound
  is one deliberate edit of the constant, the catalogue's `{max}`, and
  the boundary guards in the same PR.
- **Stored rows stay unbounded and are never re-validated.** A profile
  written before this change with a longer note or another object shape
  keeps reading as stored; no truncation, backfill, or repair is
  attempted.
- **A caller that sent `notes: null` loses its silent keep.** Today that
  value fell through the non-string path and kept the stored note; after
  this change it is refused, per `AC-GID-4`. The desk does not send it
  (`app/src/views/BookView.vue:787-790`), and omitting the field keeps
  today's update semantics exactly.
- **The Postgres store writes no outbox event on guest upsert today.**
  That is an existing gap, not something this change introduces or
  closes; the Postgres guard can therefore assert no row and no link,
  while the in-memory guard asserts the outbox too. Closing the gap is a
  separate change.
- **Re-tier triggers.** Making any bound configurable (environment,
  deployment, per-hotel) is T4. A uniqueness constraint, a merge or
  distinguish flow, or enforcing the bounds on stored rows with a
  backfill is T3. Publishing the bounds in the request manifest or
  adding a distinct error code is a contract change. An index on
  `full_name` is a migration.

### 32.10 Maintain-with-code

The implementation PR adds the four constants, the two shared
validators, the counted name branch with its shared refusal constructor,
the calendar round-trip in `requireDate`, the three catalogue keys, the
desk branch on code and field, and the guards of 32.7. It also refreshes
this section's line pins and
`docs/architecture/services/guests.md` sections 3, 4, 6, and 8 to the
as-built `file:line` at the merged head (`AC-GID-7`, `qa-lead`'s
traceability section 25). `dev-peer-review` treats a stale pin, a name
branch that still returns a first row, a bound without its at-bound and
one-over pair, a refusal whose `details.field` is not the offending
field or whose match count is not exact, a refusal that writes, a
re-validation on the read path, and a desk branch that switches on
message text as review findings, the same as any drifted spec.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-1141

## 33. Admin authenticates before parsing and refuses a malformed config write (Refs #639)

Tier **T2 confirmed** (recorded by `product-owner` in
`docs/product/acceptance-criteria.md` section 26): caller-visible
refusals on one operation family — every session-guarded `POST
/v1/admin/<Operation>`, plus the one config write — with no new
subsystem, dependency edge, data model, lifecycle state, endpoint,
token family, or error code, and no reader-visible desk change. ADR-0004
D1 keeps the envelope and its status mapping byte-identical, so no ADR
and no T3 record. Product done-conditions are `AC-CFG-1`..`AC-CFG-5`
(`docs/product/acceptance-criteria.md` section 26) with D-38 in
`docs/project/decision-log.md` and R-19 in
`docs/project/risk-register.md`; FR wording is the `business-analyst`
handoff (`docs/requirements/mvp-requirements.md` section 34,
`FR-CFG-1`..`FR-CFG-3`, and business rule BR-64 with its per-key shape
table); guard traceability is the `qa-lead` handoff
(`docs/testing/traceability-matrix.md` section 26); the release note and
rollback pointer are the `release-manager` handoff; and implementation
is the `dev` handoff. This section records only the architect-owned
delta: the request order (33.1), the bearer helper (33.2), the per-key
config write rule (33.3), the per-flow diagrams (33.4), the contract
decision (33.5), the verification plan (33.6), the NFR disposition
(33.7), the residual risks and re-tier triggers (33.8), and
maintain-with-code (33.9).

As found at the pre-change head (audit findings A2, A3, and A5; the
as-built pins follow this list):

- **A2 — the body is read and parsed before the session is checked.**
  `handleRequest` matches the route (`services/admin/src/server.ts:135`),
  reads the body at `:144` (`const body = await readBody(req, res)`),
  and only then branches on `SignIn` (`:146-150`) and on the bearer
  token (`:151-155`). Every parse refusal therefore runs first: invalid
  JSON answers `VALIDATION_FAILED` 400 with `error.transport.bad_json`
  (`:68-70`), a non-object body `error.transport.body_not_object`
  (`:63-66`), and an over-ceiling body `error.transport.body_too_large`
  (`:15-17`, `:30-34`, `:38-50`) — all before the missing-token refusal
  at `:151-155` can fire. An unauthenticated `UpdateHotelConfig` with a
  malformed body learns that the body was malformed, and the parse work
  is spent on a caller who is not signed in. The nearest auth guard
  proves only the well-formed case: `services/admin/src/server.test.ts:105-111`
  posts `{}` with no token and asserts 401; no guard sends a malformed
  body while unauthenticated, and none proves the parse did not run.
- **A3 — `UpdateHotelConfig` stores any key with any value.**
  `AdminStore.updateConfig` requires `values` to be an object
  (`services/admin/src/store.ts:478-480`), `updatedBy` to be a non-blank
  string (`:481`), and a present `name` to be non-blank (`:483-487`,
  through `requiredString` at `:106-111`), then stores every entry
  exactly as sent (`:488-492`). The Postgres twin repeats those checks
  and additionally refuses a `retentionFloorDays` that is not a
  non-negative integer (`services/admin/src/pgstore.ts:500-535`, the
  coercion at `:538-553`), so the two stores already disagree on one
  key. A malformed `requiredGuestFields` write is stored silently: the
  key is seeded as a one-entry array (`store.ts:166`, `pgstore.ts:50`),
  the deployment schema declares it an array with at least one entry
  (`deploy/config/schema.json:92-96`), and the deployment apply writes
  it through this operation (`script/apply-hotel-config.sh:90-112`, the
  call at `:115-116`). The Guests mandatory-field gate is specified to
  read the hotel's list (`FR-CUS-1`) while the Guests store still
  enforces a hard-coded `["fullName"]` baseline
  (`services/guests/src/store.ts:26-28`, used by `mandatoryFieldStatus`
  at `:35-38`), so the malformed write corrupts the configured value
  with no refusal and no audit signal.
- **A5 — Admin re-implements the bearer parse.** `bearerToken`
  (`services/admin/src/server.ts:83-90`) duplicates the
  `extractBearer` helper the three sibling Node services each carry in
  their own `src/auth.ts` (`services/guests/src/auth.ts:1-14`,
  byte-identical under `services/stay/src` and `services/rooms/src`).
  Admin has no `src/auth.ts` today, and the monorepo has no shared
  library package: every service is a private npm package with its own
  `tsconfig.json` (`services/admin/package.json`), so "reuse the module
  helper" means the same module-local file, not an import across service
  boundaries (33.2).

### 33.1 The request order: route, then `SignIn`, then session, then body

The Admin transport is one `handleRequest` function, not a middleware
chain (`services/admin/src/server.ts:125-215`); the order this section
fixes is its statement order. As built by #639 it is:

1. `GET /healthz` answers 200 (`:131-134`), unchanged.
2. The `POST /v1/admin/<Operation>` match runs (`:135`); a path or
   method the match does not accept answers today's 404 (`:136-143`)
   without reading a body or a token.
3. The `SignIn` branch keeps its own body read and sign-in call
   (`:145-151`), unchanged in both directions: `SignIn` is the one
   operation with no session to resolve, so its body is read, parsed,
   and refused exactly as today (including the 65 536-byte ceiling).
4. Every other operation resolves the session **before** the body is
   read: the shared bearer helper yields the token (33.2), a missing
   token answers `UNAUTHENTICATED` 401 with today's
   `error.auth.missing_token` sentence (`:158-161`), and
   `store.authenticate(token)` answers the existing invalid, expired,
   revoked, idle, or orphan `UNAUTHENTICATED` sentence on refusal
   (`:164`; `services/admin/src/store.ts:320-339`).
5. Only a resolved session reaches `readBody` (`:169`, after `:164`),
   so the ceiling, the JSON parse, and the object check run in today's
   order, with today's sentences, for an authenticated caller.
6. The operation switch (`:170-214`) then dispatches with the resolved
   caller and the parsed body exactly as today; the default branch
   answers today's 404 (`:207-213`).

Consequences, stated so the implementation cannot blur them:

- **The order is 401, then 400, then 403.** A request that is both
  unauthenticated and malformed answers one 401 `UNAUTHENTICATED`
  envelope and never a parse refusal. A resolved session with a
  malformed body still answers today's 400 `VALIDATION_FAILED` with
  the existing transport sentence. The role checks stay inside the
  stores, after the body read (`store.ts:550-552`; `requireUserManager`
  in `pgstore.ts:27-31`), so a front-desk caller with a well-formed
  body still answers `FORBIDDEN` 403 and 400 precedes 403.
- **No new middleware layer, route table, or check order.** The only
  moved statement is the body read; `extractBearer`, the
  `authenticate` call, and the body read take the places of today's
  inline `bearerToken` and single read. Route matching, the
  unknown-path 404, and the default-branch 404 do not move. A
  consequence worth naming: an unauthenticated `POST` whose label
  matches the route but names no operation (for example
  `/v1/admin/CheckIn`) now answers 401 before the parse instead of
  today's 404/400, because BR-64 states the rule for every operation
  except `SignIn`; no acceptance condition pins the label-404 case, and
  the path-level 404 and `/healthz` are unchanged.
- **The unread surplus is never buffered.** The 401 is answered
  without consuming the stream, and — as the ceiling refusal already
  does (`server.ts:84-90`) — the connection is closed rather than
  reused when a body may be pending, so an unauthenticated caller's
  payload is neither buffered whole nor measured. The caller therefore
  cannot learn the body's size, shape, or fields.
- **The session lookup is today's lookup.** `store.authenticate` is
  the same call the post-parse path already made, so no desk action
  gains a round trip, a scan, or a poll (`NFR-PERF-1`); an
  unauthenticated request now skips the parse work it used to pay for.
  `SignIn`'s 5-failure lockout and its `IDENTITY_LOCKED` refusal
  (`services/admin/src/store.ts:291-296`, BR-42) are untouched, and the
  ceiling guards that drive `SignIn`
  (`services/admin/src/bodyBound.test.ts:13-18`, `:106-144`) keep
  their behaviour.

### 33.2 The bearer helper: one module-local `src/auth.ts`, no cross-service import

- **Add `services/admin/src/auth.ts` carrying the same `extractBearer`
  helper the three siblings carry** (`services/guests/src/auth.ts:1-14`,
  byte-identical under `services/stay/src` and `services/rooms/src`),
  and import it from `server.ts`; delete the inline `bearerToken`
  (`server.ts:83-90`). This is the established per-module pattern: each
  Node service owns a copy because each is a separate private package
  with its own TypeScript build, and the repo has no shared library or
  workspace package.
- **Why not an import from a sibling service.** Importing
  `services/guests/src/auth.ts` from Admin would cross a module
  boundary ADR-0001/ADR-0002 keep separate and would make one service's
  build depend on another service's source tree. Extracting a shared
  package is a cross-cutting change of its own, out of this issue's
  scope.
- **No caller-visible effect.** The helper's rule is byte-for-byte
  today's: a non-string or absent `authorization` header and a header
  that is not `Bearer <token>` yield `null` (the missing-token 401); a
  present token is trimmed and returned unchanged, then checked by
  `store.authenticate` exactly as today. No response field, code,
  sentence, or status moves because of A5, which is why the acceptance
  conditions pin the ordering, never the helper's code shape.

### 33.3 The config write: one per-key table checked before the first write

- **One shared validator in `store.ts`, both stores call it.** Export a
  per-key rule table and a `validateConfigValues` function from
  `services/admin/src/store.ts` (the module the Postgres twin already
  imports its shared helpers from, `pgstore.ts:4-21`), and call it at
  the top of both `updateConfig` implementations — in `AdminStore`
  after the existing `values`/`updatedBy` checks and before the first
  `this.config.set` (`store.ts:562` before `:566-568`; the table and
  validator live at `store.ts:113-186`); in `PostgresAdminStore` after
  the same checks and **before** `this.withTx` opens the transaction
  (`pgstore.ts:516` before `:518`), so no `UPDATE`/`INSERT` (`:519-535`)
  can run for a refused write. One
  home means the in-memory and Postgres stores refuse the same values,
  which `AC-CFG-4` and BR-64 require, and it stops the Postgres
  `retentionFloorDays` rule (`pgstore.ts:551-558`) from being the odd
  one out.
- **The table is the one BR-64 publishes** (`docs/requirements/business-rules.md`
  section 8, "Config write shapes (BR-64)"):

| Key | Declared shape | Refusal (code 400, `details.field` = key) |
|---|---|---|
| `name` | non-empty text after trimming — today's rule | `error.validation.field_required` (existing) |
| `timezone` | non-empty text after trimming | `error.validation.config_text` (new) |
| `standardCheckinTime` | 24-hour `HH:MM`, `^([01][0-9]\|2[0-3]):[0-5][0-9]$` | `error.validation.config_time` (new) |
| `standardCheckoutTime` | the same rule | `error.validation.config_time` (new) |
| `requiredGuestFields` | an array with at least one entry; every entry non-empty text after trimming; no two entries equal after trimming | `error.validation.config_required_fields` (new) |
| `cancellationReasons` | an array whose every entry is non-empty text after trimming; `[]` allowed | `error.validation.config_list` (new) |
| `retentionFloorDays` | a whole JSON number at or above 0 | `error.validation.retention_floor` (existing) |
| `cancellationWording` | text; `""` allowed | `error.validation.config_optional_text` (new) |
| `address` | text; `""` allowed | `error.validation.config_optional_text` (new) |
| `phone` | text; `""` allowed | `error.validation.config_optional_text` (new) |
| `email` | text; `""` allowed | `error.validation.config_optional_text` (new) |

- **The sentences are fixed product and requirements copy.** The five
  new catalogue keys carry exactly the sentences the acceptance
  conditions state — `config_text` "{field} must be non-empty text.",
  `config_time` "{field} must be a 24-hour HH:MM time.",
  `config_required_fields` "{field} must list at least one guest field,
  each a non-empty entry, without duplicates.", `config_list` "{field}
  must be a list of non-empty text entries.", and
  `config_optional_text` "{field} must be text." — with `{field}`
  rendered from the key, and the existing `retention_floor` sentence
  ("retentionFloorDays must be a non-negative integer.") reused without
  a placeholder. The implementation PR adds all five to the canonical
  `messages/en.json` and `messages/vi.json` and to the runtime mirror
  `services/admin/src/messages.en.json` with matching placeholders
  (`NFR-I18N-1`); the desk never switches on the resolved wording.
- **Whole-write atomicity, and no audit entry on a refusal.** The
  validator inspects every present table key before the first write.
  The first offending key in the request's own entry order answers
  exactly one envelope (`VALIDATION_FAILED` 400, `details`
  `{"field": <key>}`, that key's sentence, a fresh `traceId`). Nothing
  is written: in the memory store no `config.set` has run, so the
  offending key and a valid key sent beside it both keep their stored
  values; in Postgres no statement has run because the check precedes
  `withTx`. `config.updated` entries are derived from the stored rows
  when the audit log is read (`store.ts:510-519`; `pgstore.ts:436`), so
  a refused request leaves the audit trail unchanged as well
  (`NFR-AUD-1`). The existing refusals keep their first place and their
  sentences: `values` not an object (`error.validation.values_object`,
  `store.ts:553-555`), a missing or blank `updatedBy`
  (`error.validation.field_required`, `:556`), and a blank `name`
  (`error.validation.field_required`, now inside the table at
  `store.ts:161` with the same code, sentence, and `details`).
- **A whole number means a JSON number.** The shared rule requires
  `typeof value === "number"`, `Number.isInteger(value)`, and
  `value >= 0`. Today's Postgres branch coerces with `Number(value)`
  (`pgstore.ts:552`), so `"30"` would pass there while the memory store
  would store the text; `FR-CFG-2` names "a text number" as a refusal,
  so both stores now refuse it. No writer in the tree sends a text
  number (`script/apply-hotel-config.sh:108` sends the JSON number).
  This is the one deliberate narrowing of today's Postgres behaviour,
  recorded with the other shape risks in 33.8 and R-19.
- **No normalisation.** Trimming is used only to decide emptiness and
  duplicate equality, never to rewrite a stored value: a value is
  stored exactly as sent, list entries keep their order and their
  surrounding whitespace, and a text key keeps its text. An absent key
  is untouched; a present `null` is refused for every table key
  (it is not text, not an array, not a number) — today it would be
  stored. A key outside the table keeps today's behaviour exactly,
  including the deployment-set keys the apply path sends
  (`propertyCode`, `currency`, `noshowRule`, `openBalanceCheckoutRule`,
  `chargeItems`, `taxAndFeeRules`, `restrictions`, `discounts`,
  `ratePlans`, `roomTypes`; `script/apply-hotel-config.sh:90-110`).
- **Reads are unchanged.** `GetHotelConfig` re-validates nothing
  (`store.ts:538-544`, `pgstore.ts:477-499`), so a value stored before
  this change — including a malformed `requiredGuestFields` — keeps
  reading as stored; no migration, backfill, or repair exists, and the
  `admin.hotel_profile` columns and `admin.hotel_config_values` rows
  keep their shape (`docs/technical/schema.md` section 8).
- **Rules are code, not configuration.** No environment variable,
  deployment file, runbook step, or per-hotel entry carries a shape or
  a sentence — the same rule the body ceiling and the money ceiling
  follow (LLD sections 29.1 and 30.1), recorded as fixed in
  `docs/requirements/business-rules.md` section 9.

### 33.4 Per-flow implementation diagrams

Four views of the touched flows as built by #639. Each diagram keeps
the specified edges and carries the as-built `file:line` pins.

**(a) Happy path — a resolved session, a well-formed body, a valid
write.**

```mermaid
flowchart TD
    A[POST /v1/admin/UpdateHotelConfig  server.ts:135] --> B[extractBearer  src/auth.ts:1-14, server.ts:157]
    B --> C[store.authenticate token  server.ts:164]
    C --> D[readBody: ceiling, JSON object, no refusal  server.ts:169]
    D --> E[dispatch UpdateHotelConfig  server.ts:175]
    E --> F{Caller role front-desk  store.ts:550-552}
    F -->|no| G{values object, updatedBy non-blank  store.ts:553-556}
    G -->|yes| H{Every present table key inside its shape  store.ts:178}
    H -->|yes| I[Store every entry as sent  store.ts:566-568 / pgstore.ts:518-535]
    I --> J[200 schemaVersion and values; config.updated entries with updatedBy  store.ts:510-519]
```

**(b) Unauthenticated — no token, or a refused session, before any
parse.**

```mermaid
flowchart TD
    A[POST /v1/admin/UpdateHotelConfig with a malformed or oversized body] --> B{Authorization header present  src/auth.ts}
    B -->|no| N1[401 UNAUTHENTICATED, error.auth.missing_token  server.ts:158-161]
    B -->|yes| C[store.authenticate  server.ts:164]
    C -->|invalid, expired, revoked, idle, or orphan| N2[401 UNAUTHENTICATED, existing error.auth.* sentence  server.ts:165-168, store.ts:320-339]
    N1 --> R[no body read, no JSON parse, no ceiling check, no store mutation]
    N2 --> R
    R --> RF[rollback frame: nothing written, no config.updated entry; the whole change reverts with the single implementation PR]
```

**(c) Malformed body after authentication — today's 400 keeps its
place, 400 precedes 403.**

```mermaid
flowchart TD
    A[POST /v1/admin/UpdateHotelConfig with a resolved session] --> B[readBody  server.ts:169]
    B -->|invalid JSON, non-object, or above 65 536 bytes| M1[400 VALIDATION_FAILED, existing transport sentence  server.ts:15-17, :61-70]
    B -->|well formed| C{Caller role front-desk  store.ts:550-552}
    C -->|yes| M2[403 FORBIDDEN, error.forbidden.config_change]
    C -->|no| D[Per-key config validation  store.ts:178]
    M1 --> RF[rollback frame: nothing written; no stored value or audit entry moves]
    M2 --> RF
```

**(d) Invalid config value — the whole write is refused, nothing is
written.**

```mermaid
flowchart TD
    A[Authenticated UpdateHotelConfig  server.ts:175] --> B{values object, updatedBy non-blank  store.ts:553-556}
    B -->|no| X1[existing 400 VALIDATION_FAILED, values_object or field_required  store.ts:553-556]
    B -->|yes| C{Every present table key in request order  store.ts:178}
    C -->|first offending key| X2[400 VALIDATION_FAILED, details.field is the key, the key's sentence  store.ts:113-172]
    X2 --> N[Nothing written: no key of that request, no config.updated entry  store.ts:510-519]
    C -->|all inside their shape| D[Store every entry as sent  store.ts:566-568 / pgstore.ts:518-535]
    D --> O[200 as today]
    N --> RF[rollback frame: the refusal precedes the first write in both stores, so there is no partial row, value, or audit entry to unwind]
```

Edge traces:

- **(a) A–B–C:** the route match (`server.ts:135`) into the shared
  bearer helper (33.2) and `store.authenticate` (`:164`); the session
  lookup is today's. **C–D:** the moved body read (`:169`) now follows
  a resolved session. **D–E:** `UpdateHotelConfig` dispatch (`:175`)
  into `store.updateConfig` (`store.ts:546`, `pgstore.ts:501`).
  **E–F:** the front-desk refusal stays in the store (`store.ts:550-552`).
  **F–G–H:** today's `values`/`updatedBy` checks, then the shared
  table. **H–I:** the write loop (`store.ts:566-568`) or the
  profile/values statements inside the transaction
  (`pgstore.ts:518-535`), unchanged below the guard. **I–J:** the
  `config.updated` entries derived at read time (`store.ts:510-519`).
- **(b) A–B:** only the `authorization` header is inspected; no body
  byte is read. **B–N1:** today's missing-token sentence
  (`error.auth.missing_token`, `services/guests/src/messages.en.json:15`). **B–C–N2:** the
  five existing session refusals (`store.ts:320-339`, sentences at
  `services/guests/src/messages.en.json:17-21`). **N1/N2–R:** no parse, no ceiling, no
  store call, so the payload stays unobservable. **R–RF:** nothing to
  compensate; the change reverts with the single implementation PR.
- **(c) A–B:** the body read runs only after `authenticate` resolved.
  **B–M1:** today's three transport refusals keep their code, status,
  and sentences (`server.ts:15-17`, `:61-70`), so an authenticated
  caller sees no change. **B–C–M2:** the front-desk refusal follows a
  well-formed body, preserving 400 before 403. **M1/M2–RF:** refusals
  write nothing; the audit trail and stored values are untouched.
- **(d) A–B:** today's `values`/`updatedBy` refusals keep their first
  place (`store.ts:553-556`). **B–C–X2:** the shared validator
  (`store.ts:178`), with `details.field` the offending key and the
  key's sentence. **X2–N:** no `config.set` has run in memory and the
  Postgres check precedes `withTx` (`pgstore.ts:516`), so a valid key
  sent beside the offending one is not stored and no `config.updated`
  entry appears (`store.ts:510-519`). **C–D–O:**
  every conforming value is stored and read back exactly as today.
  **N–RF:** the refusal is decided before the first write in both
  stores, so there is no partial state to compensate.

### 33.5 Contract decision: no new token, one error-list line, no schema keyword

- **Both tokens already exist.** `UNAUTHENTICATED` (401) and
  `VALIDATION_FAILED` (400) are in the shared enum and the status
  mapping (`contracts/errors/envelope.json:9`, `:16-28`), and Admin
  already maps both (`services/admin/src/errors.ts:18-31`), so this
  change adds no code, status, enum entry, envelope field, operation,
  contract version, or route. `contracts/errors/envelope.json` is
  untouched (ADR-0004 D1).
- **One caller-facing line moves: the `UpdateHotelConfig` error list.**
  The existing `UNAUTHENTICATED` entry gains the ordering clause — the
  session is checked before the body is read, so a malformed body never
  answers a parse error ahead of it — and the existing
  `VALIDATION_FAILED` entry gains the config-shape and
  authenticated-parse clauses, naming `details` as the key for a shape
  refusal. Prose only: code, status, and operation are unchanged, and
  the line is the one the acceptance conditions and requirements assign
  to this handoff; this spec PR carries the edit.
  `docs/technical/error-handling.md` section 1.5 stays the
  authoritative enumeration.
- **The request manifest keeps its bytes.** `values` stays an open
  object (`contracts/http/UpdateHotelConfig.json:14-19`,
  `additionalProperties: true`): the per-key shapes are a cross-field
  rule applied in the store, and no validator runs on the Admin request
  path, so a `properties`/`minItems`/`pattern` promise would be
  documentation nothing reads — the same rule the money ceiling and the
  guest payload bounds follow (`docs/technical/api-spec.md` section 1;
  LLD sections 30.6 and 32.6). Publishing it later is a contract change
  of its own and would not move the enforcement point.
- **No generated surface moves.** The curated desk-loop
  `contracts/openapi.yaml` carries no Admin operation, so
  `script/openapi-route-check.sh` and `script/contract-check.sh` stay
  green without an edit.
- **Documented instead:** `docs/technical/error-handling.md` section
  1.5 (the taxonomy entry), one `docs/technical/api-spec.md` section 1
  bullet plus the `AdminService` row in section 2, and
  `docs/architecture/services/admin.md` sections 2, 4, and 6, with this
  section as the design source. The Admin page and this section's
  diagrams carry the as-built pins from the implementation PR
  (maintain-with-code).

### 33.6 Verification plan

`qa-lead` owns the traceability rows
(`docs/testing/traceability-matrix.md` section 26); this is the
architecture-side check the implementation must satisfy.

- **Unauthenticated malformed body, one case per shape.** No
  `Authorization` header on `UpdateHotelConfig` with invalid JSON, a
  JSON non-object, and a 65 537-byte body → each answers exactly one
  401 `UNAUTHENTICATED` with the `error.auth.missing_token` sentence, a
  fresh `traceId`, and none of the `bad_json`, `body_not_object`, or
  `body_too_large` sentences; an invalid-token variant answers the
  matching existing session sentence; the store operation is never
  called (the `countingStore` pattern,
  `services/admin/src/bodyBound.test.ts:36-51`). The shared `request`
  helper JSON-stringifies its body (`server.test.ts:9-26`), so the
  guard needs a raw-string form.
- **Authenticated malformed body keeps today's 400, and 400 precedes
  403.** A resolved session with a malformed body answers today's 400
  and the existing transport sentence with no config change; a
  front-desk caller with a well-formed body answers 403; a front-desk
  caller without a session answers 401 first; `SignIn` with a malformed
  body still answers 400 and its lockout still answers
  `IDENTITY_LOCKED`.
- **One refusal per table rule, each naming the key.** `timezone`
  blank; `standardCheckinTime`/`standardCheckoutTime` as `24:00`,
  `8:00`, `0800`, or a number; `requiredGuestFields` as a string in
  place of the array, an empty array, an empty or whitespace-only
  entry, and a duplicate entry (the audit's A3 case first);
  `cancellationReasons` with a number entry and with an empty entry;
  `retentionFloorDays` fractional, negative, and as a text number; and
  `cancellationWording`/`address`/`phone`/`email` non-text — each
  asserting 400 `VALIDATION_FAILED`, `details.field` equal to the key,
  the key's sentence, and a non-empty `traceId`.
- **Whole-write refusal is proven, not assumed.** A request that sends
  a valid key beside an offending key stores neither; `GetHotelConfig`
  and `QueryAuditLog` are unchanged afterwards, with no
  `config.updated` entry for that request; `values` not an object and a
  blank `updatedBy` keep their existing refusals and their place ahead
  of the per-key checks.
- **Accepted boundaries and store parity.** A one-entry
  `requiredGuestFields`, `00:00` and `23:59` times, `0` retention days,
  an empty `cancellationReasons` array, and empty
  `cancellationWording`/`address`/`phone`/`email` text are stored and
  read back as sent; a key outside the table is written as sent; one
  Postgres parity case (skipped unless `TEST_PG_URL`/`DATABASE_URL` is
  set, as `services/admin/src/pgstore.test.ts:32` skips today) proves
  both stores refuse the same value and store the same accepted value.
- **Catalogue and unchanged suites.** One sample assertion per new key
  beside `services/admin/src/messages.test.ts:16-50`; the five keys
  exist in both canonical locales and the runtime mirror with matching
  placeholders; `script/catalogue-coverage-check.sh` stays green; the
  existing identity, audit, body-ceiling, and internal-error suites
  stay green with no assertion edit.
- **No contract token added.** `script/contract-check.sh` passes with
  the amended `UpdateHotelConfig` error-list prose and no enum, status,
  or schema edit; `script/markdown-link-check.sh` resolves every link
  added here.
- **Gate commands** (from `docs/architecture/services/admin.md`
  section 7): `npm ci`, `npm run build`, `npm test`, and `npm run lint`
  in `services/admin`; plus `script/contract-check.sh` and
  `script/catalogue-coverage-check.sh` from the repo root.

### 33.7 The NFR disposition: no new NFR, and no existing NFR changes

The `business-analyst` handoff states it explicitly
(`docs/requirements/mvp-requirements.md` section 34.4): this change
adds no NFR and changes no existing one. The binding citations are the
existing ones and all hold:

- `NFR-SEC-1`/`NFR-SEC-2` — no role, reach, or session behaviour
  changes; the session check simply precedes the parse, and the
  missing-token, invalid, expired, revoked, idle, and orphan sentences
  and the 5-failure lockout stay exactly as today.
- `NFR-BND-1`..`NFR-BND-3` — the 65 536-byte ceiling, the parse and
  ceiling sentences, the refusal while the body is read, and the four
  finite server bounds are unchanged; the ceiling now applies to every
  request that reaches the body read, and a session-guarded request
  without a session is refused before the read.
- `NFR-AUD-1` — a refused config write records nothing and leaves no
  `config.updated` entry; a committed write keeps the acting
  `updatedBy` and its time.
- `NFR-PERF-1` — no desk action gains a round trip, a scan, or a poll;
  the session lookup is the one the post-parse path already made.
- `NFR-I18N-1` — the five new sentences resolve through the catalogue
  in both locales with matching placeholders, and no sentence renders
  an envelope code, status number, or stack trace.
- `NFR-AVL-1`, `NFR-TZ-1`, `NFR-CON-1`, `NFR-CON-2`, and `NFR-DSK-2` —
  every refusal is decided on-premise, no timestamp form changes, no
  new concurrent write path appears, and no print document changes.

The ordering, the shapes, and the sentences are fixed rules and code
constants, never an owner setting, environment variable, deployment
file, or per-hotel entry (`docs/requirements/business-rules.md`
section 9). A new NFR would need a measurable target this change does
not introduce; writing one would state a promise nothing distinct
measures.

### 33.8 Residual risks and re-tier triggers

- **A wrong shape rule refuses a legitimate hotel setting** (R-19,
  accepted by D-38). The mitigation is that every rule is derived from
  the keys the service already serves and the payloads the tree already
  sends (the onboarding wizard, `script/apply-hotel-config.sh` after
  `deploy/config/schema.json`, and the existing config tests), every
  boundary has an accepted guard, and a refusal writes nothing, so a
  retry with a conforming value is lossless. Changing a rule is one
  deliberate edit of the shared table, its sentence, and its guards in
  the same PR.
- **Two deliberate narrowings of today's behaviour.** A present `null`
  for a table key is refused where it used to be stored, and a text
  number for `retentionFloorDays` is refused by both stores where
  Postgres alone used to coerce it (`pgstore.ts:552`). No writer in the
  tree sends either (`script/apply-hotel-config.sh`, the onboarding
  wizard, and the existing tests send a number and omit empty optional
  text), and `FR-CFG-2` names both shapes as refusals.
- **An empty `cancellationReasons` list is accepted by the API while
  the deployment schema asks for one or more** (`deploy/config/schema.json:97-101`,
  `script/validate-hotel-config.sh:144-150`). That split is deliberate:
  the Admin seed already serves `[]` (`store.ts:242`), and the
  installer's one-or-more floor stays the deployment check, so the API
  cannot refuse the value it already serves.
- **The unauthenticated ordering changes the answer for an unknown
  operation label.** A `POST` whose label matches the route but names
  no operation now answers 401 before the parse instead of today's
  body-first 404/400; BR-64 states the rule for every operation except
  `SignIn`, no acceptance condition pins the label-404 case, and the
  path-level 404 and `/healthz` do not move. If a label-404-before-auth
  answer is wanted later, it is a route-table change of its own.
- **A5 adds a fourth copy of a fourteen-line helper.** Accepted: the
  per-module copy is the existing pattern across Guests, Stay, and
  Rooms, and no shared package exists. Extracting one is a cross-cutting
  change, not part of this fix.
- **An unread body is closed, not drained.** The 401 is answered
  without consuming the stream, so the connection is closed rather than
  reused when a body may be pending; this keeps an unauthenticated
  surplus from being buffered at the cost of one connection per such
  request, which is the safe direction for `NFR-BND-1`.
- **Re-tier triggers.** Making any shape, sentence, or the ordering
  configurable (environment, deployment, per-hotel) is T4. A new error
  token, a published request schema, or an envelope/status change is a
  contract change. A middleware framework, a route table, or moving the
  role check ahead of the body read is T3. Surfacing a config refusal
  on a desk screen is a T2 UI change and needs its UI-contract section.

### 33.9 Maintain-with-code

The implementation PR adds `services/admin/src/auth.ts` and removes the
inline `bearerToken`, moves the body read below `store.authenticate`
for every operation except `SignIn` (and above the `SignIn` call, as
today), adds the shared per-key table and validator, adds the five
catalogue keys to both canonical locales and the runtime mirror, and
creates the guards of 33.6. It also refreshes this section's line pins
and `docs/architecture/services/admin.md` sections 2, 4, and 6 to the
as-built `file:line` at the merged head (the #639 rows in
`docs/testing/traceability-matrix.md` section 26). `dev-peer-review`
treats a stale pin, a body read still above the session check, a parse
refusal reachable before the 401, a refusal that writes, a per-key rule
enforced in only one store, a text number accepted for
`retentionFloorDays`, a normalised or trimmed stored value, a new error
token, a contract schema keyword, a moved role check, and an
unauthenticated request whose payload is measured as review findings,
the same as any drifted spec.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-1164

## 34. The audit actor comes from the session, never from the request (Refs #643)

Tier **T2 confirmed** (recorded by `product-owner` in
`docs/product/acceptance-criteria.md` section 27): only the value recorded
as the audit actor moves, on writes that already exist, with no new
subsystem, dependency edge, data model, lifecycle state, endpoint, token
family, or error code, and no reader-visible desk change. Product
done-conditions are `AC-SEC-1`..`AC-SEC-5` with D-39 in
`docs/project/decision-log.md` and R-20 in
`docs/project/risk-register.md`; FR wording is the `business-analyst`
handoff (`docs/requirements/mvp-requirements.md` section 35,
`FR-SEC-1`..`FR-SEC-4`, business rule BR-65); guard traceability is the
`qa-lead` handoff (`docs/testing/traceability-matrix.md` section 27); the
release note and rollback pointer are the `release-manager` handoff; and
implementation is the `dev` handoff. This section records only the
architect-owned delta: the actor-resolution seam per service (34.1), the
demotion rule (34.2), the recorded value (34.3), the per-flow diagrams
(34.4), the contract decision (34.5), the verification plan (34.6), the
NFR disposition (34.7), the residual risks and re-tier triggers (34.8),
and maintain-with-code (34.9).

As built at this head (audit finding C6; every pin below is the read-only
trace of the landed implementation PR, and `qa-lead` re-pins the
traceability rows against it):

- **The Node transports keep the checked token and hand it to the store.**
  `extractBearer` returns the trimmed token (`services/stay/src/auth.ts:7-14`,
  byte-identical under `services/guests/src/auth.ts` and
  `services/rooms/src/auth.ts`), and each server keeps it after the
  missing-token 401 (`services/stay/src/server.ts:159-163`,
  `services/guests/src/server.ts:130-134`,
  `services/rooms/src/server.ts:130-134`). Stay passes it to `CheckIn`,
  `CheckOut`, `MoveRoom`, and `RecordActualTimes` (`:169`, `:186`,
  `:191`, `:199`); Guests to `UpsertGuest` (`:140`); Rooms to all seven
  writes (`:140`, `:151`, `:161`, `:198`, `:202`, `:206`, `:210`).
- **Every Node store records the session and annotates a disagreement.**
  Stay `src/store.ts:222-259` (CheckIn), `:306-354` (CheckOut),
  `:361-406` (MoveRoom), `:418-445` (RecordActualTimes), with the shared
  `requestActorAnnotation` helper at `:59-64`; the Postgres twin at
  `src/pgstore.ts:71-119`, `:185-238`, `:263-337`, `:366-408`. Guests
  `src/store.ts:324-353`, Postgres `src/pgstore.ts:62-90` (the Postgres
  guest store writes no `guest-upserted` outbox row, an existing gap
  this change leaves as it is). Rooms `src/store.ts:101-109` (helper),
  `:228-249`, `:255-281`, `:287-316`, `:392-431`, `:441-468`,
  `:474-505`, `:516-546`; Postgres `src/pgstore.ts:139-262`, `:269-315`,
  `:413-453`, `:508-552`, `:559-609`, `:616-657` with the outbox helper
  at `:57-69`. The body `actor` keeps its `requireString`/`actorOf`
  refusal and is only ever the annotation.
- **Reservations derives the token from the bearer it already holds.**
  The authed wrapper keeps the raw header
  (`services/reservations/internal/handler/handler.go:148-166`), the
  module helper strips the prefix (`:110-112`), and each write passes
  the session plus the body actor: Create `:200-201`, CheckIn `:248`,
  CheckOutReservation `:271` (the required-actor refusal at `:267-270`
  stands), Modify `:313-314`, Cancel `:336`, MarkNoShow `:357`. The
  stores carry `RequestActor` beside `Actor`
  (`internal/store/store.go:80-84`, `:115-117`) and add the annotation
  through `actorPayload` (`:154-160`), used by the in-memory events
  (`:292-296`, `:354`, `:479-484`, `:521`, `:565`) and the Postgres
  outbox writes (`internal/store/postgres.go:259-263`, `:380`,
  `:619-623`, `:712`, `:789`).
- **Billing returns the token from the gate and passes it on.** The
  controller helper keeps the exact 401 and returns the token
  (`services/billing/src/main/java/com/hotel/billing/web/BillingController.java:120-130`);
  every adapter binds the session before any body rule and passes it
  beside the body actor (`:143`, `:150`, `:158`, `:166`, `:194`, `:203`,
  `:211`); the three presence-only reads keep the check (`requireToken`
  at `:134-136`; `GetDayClose` `:173`, `ProduceInvoice` `:180`,
  `ProduceReceipt` `:187`). `BillingService`
  validates the request actor and records the session
  (`service/BillingService.java:163-164`, `:184-185`, `:219-220`,
  `:242-243`, `:310-311`, `:372-373`, `:392-393`), and the four JSON
  payloads pass through `payloadOf` (`:128-149`, sites `:205`, `:233`,
  `:247`, `:324`). The repository records the session in
  `created_by`/`updated_by` and the outbox `created_by`
  (`repo/BillingRepository.java:65-71`, `:100-111`, `:135-137`,
  `:143-145`, `:154-160`, `:176-191`, `:237-239`, `:269-286`).
- **Admin records the resolved caller.** The session is resolved before
  the body (`services/admin/src/server.ts:157-169`) and passed to
  `updateConfig` (`:176`); the in-memory store records
  `caller.signinIdentity` (`src/store.ts:560-571`) and the Postgres
  store the same (`src/pgstore.ts:513-514`, `:525-535`), while the body
  `updatedBy` keeps its `requiredString` refusal and is dropped (no JSON
  payload). The boot seed records `boot` with no request
  (`src/store.ts:262-281`; `src/pgstore.ts:90-100`).
- **The write contracts keep their bytes.** `actor` is required in the
  write requests (`contracts/http/CheckIn.json:13`, `UpsertGuest.json:13`,
  `CheckOutReservation.json:19`) and `updatedBy` in
  `UpdateHotelConfig.json:13`; the two description sentences corrected by
  the spec set (`CheckOutReservation.json:22`, `UpdateHotelConfig.json:20`)
  now state that the session is recorded and the field is validated but
  not authoritative. Audit columns are `TEXT` and outbox payloads are
  JSONB (`services/stay/migrations/001_boot.sql:9-16`,
  `002_schema.sql:31-33`), so no migration was added.
- **Rates and Reporting are outside this rule.** Rates' write operations
  take no request actor and its outbox writer falls back to `system`
  (`services/rates/internal/store/postgres.go:70-77`); Reporting is a
  read model over other modules' events. Neither is a caller-choosable
  attribution, so neither changed.

### 34.1 The seam: the server that authenticates hands the session to the store

One seam per service, at the transport that already checks the token. No
store reads the body actor for the recorded value on any operation.

**Node — Stay, Guests, Rooms.** The module-local `extractBearer` already
returns the trimmed token (`services/stay/src/auth.ts:8-15`). Each server
keeps the token instead of discarding it — `const sessionActor =
extractBearer(req)` where the missing-token 401 stands today
(`services/stay/src/server.ts:159-163`,
`services/guests/src/server.ts:130-134`,
`services/rooms/src/server.ts:130-134`) — and passes it as a second
argument beside the body on every write call: Stay `:169`, `:186`,
`:191`, `:199`; Guests `:140`; Rooms `:140`, `:151`, `:161`, `:198`,
`:202`, `:206`, `:210`. Stay's `checkOut(input, callerToken)` already
takes exactly this argument (`services/stay/src/store.ts:306`); the other
operations gain the same parameter on the store interface and both stores
implement it (`src/store.ts` and `src/pgstore.ts`). The store keeps
today's body validation (`requireString(input.actor, "actor")` at
`services/stay/src/store.ts:228` and its siblings) so every existing
refusal keeps its code, status, and sentence, and uses the session value
for the recorded actor.

**Go — Reservations.** The authed wrapper already holds the caller's
trimmed `Authorization` header in its `bearer` argument
(`services/reservations/internal/handler/handler.go:148-166`, the
`"Bearer "` prefix included). The recorded actor is that header with
the prefix removed and the remainder trimmed — the same shape the
pricing and capacity clients already forward. Each write handler passes
that token, not `body["actor"]`, as the recorded actor, and the body
value travels beside it for the annotation (34.2).
`CheckOutReservation` keeps its required-actor `field_required` refusal
(`:267-270`); the five writes that accept `actor` optionally (Create
`:184`, CheckIn `:247`, Modify `:300`, Cancel `:334`, MarkNoShow `:355`)
add no new refusal. The in-memory and Postgres stores take the session
actor in `Actor` and the request value in `RequestActor`
(`internal/store/store.go:80-84`, `:115-117`; the change rows at
`internal/store/postgres.go:252-253`, `:373-374`, `:568-569`, `:696-697`,
`:782-783`).

**Billing.** One module-local helper (`sessionActor`) resolves the
recorded actor; it keeps
the exact 401 (`UNAUTHENTICATED`, `error.auth.missing_token`,
`BillingController.java:120-130`, throw at `:127`) and returns the token
after `Bearer `, trimmed. Every adapter binds that value before any body
rule and passes it as the recorded actor beside the request actor; the
three presence-only reads keep `requireToken`, which delegates to the
same helper. `BillingService.actorOf`
(`service/BillingService.java:110-115`) keeps refusing a missing, blank,
or non-string request `actor` with its existing `VALIDATION_FAILED`
naming `actor`, so the refusal survives even though the value is no
longer recorded. The two presentation reads (`produceInvoice` at
`BillingService.java:266`, `produceReceipt` at `:279`) record nothing and
keep the request rule; `GetFolioBalance` creates the folio and records
the token on `created_by`/`updated_by`
(`repo/BillingRepository.java:65-71`).

**Admin.** The caller is already resolved before the body is read
(`services/admin/src/server.ts:164`) and passed to `updateConfig`
(`:176`). The store records `caller.signinIdentity` on the config row
instead of `input.updatedBy` (`src/store.ts:569-571`,
`src/pgstore.ts:514`, `:525-535`), while `updatedBy` stays required with
today's refusal (`src/store.ts:560`, `src/pgstore.ts:513`). The
`config.updated`
audit entries derive from those rows (`src/store.ts:510-519`), so the
audit view changes with the row. The boot seed keeps `boot`
(`src/store.ts:262-281`).

### 34.2 The request value is demoted, never refused

- **The recorded value is never the request value.** No store, service,
  or repository reads `actor`/`updatedBy` from the body into an audit
  column, an outbox `created_by`, or a payload `actor`.
- **The body rules stay where they are.** A body that breaks a rule is
  still refused with its existing code, status, `details`, and sentence
  and still writes nothing (the no-change statement in
  `docs/requirements/mvp-requirements.md` section 35.2). The demotion is
  never a refusal path.
- **One additive annotation, JSON outbox payloads only.** Where a write
  emits a JSON outbox payload, that payload gains exactly one optional
  key, `requestActor`, carrying the request value when the value is
  present, non-blank, and differs from the recorded session actor (exact
  string comparison; no new trimming is introduced). When the value
  equals the session actor, is absent, or is blank, no key is added, so
  an honest caller's payloads stay byte-identical. An existing payload
  `actor` key, where one exists, carries the session actor. The payload
  sites are Stay `store.ts:253`, `:341`, `:400`, `:439`; Guests
  `store.ts:353`; Rooms `:249`, `:281`, `:316`, `:431`, `:468`, `:505`,
  `:546`; Reservations
  `postgres.go:265`, `:407`, `:650`, `:743`, `:820`
  and `store.go:299-303`, `:379`, `:506-510`, `:546-550`, `:590-594`; Billing
  `BillingService.java:205`, `:233`, `:247`, `:324`.
- **Column-only rows drop it.** Change rows, state-history rows,
  folio/folio-line/balance `created_by`/`updated_by`, and Admin config
  rows gain no key and keep their shape: Rooms history
  `recordHistory` at `store.ts:556-558` / `pgstore.ts:307-308`,
  `:445-446`, `:544-545`, Reservations change rows
  `changeEntry` at `store.go:169-171` / `postgres.go:252-253`,
  `:398-399`, `:593-594`, `:721-722`, `:807-808`, Billing
  columns `BillingRepository.java:101-102`, `:137`, `:145`,
  Admin `store.ts:569-571` / `pgstore.ts:514`, `:525-535`.
- **Nothing else moves.** The write's status, answer, stored business
  effect, refusal set, and contract shape are unchanged; the annotation
  is not read by any consumer.

### 34.3 The recorded value: the resolved identity in Admin, the session token elsewhere

- **Admin records `caller.signinIdentity`.** Its transport verifies the
  token into an `AuthenticatedUser` before the body is read
  (`services/admin/src/server.ts:162-168`), and that resolved value is
  what the account writes already record (`src/store.ts:366-368`,
  `:403`, `:425`, `:466`). The config write joins them.
- **Stay, Guests, Rooms, Reservations, and Billing record the presented
  session token**, the text after the `Bearer ` prefix trimmed — the
  value `extractBearer` already returns
  (`services/stay/src/auth.ts:8-15`), the header the Go wrapper holds
  (`handler.go:148-166`) with the prefix removed and trimmed (`:110-112`),
  and the value Billing's new helper returns. One session therefore
  records one identical string in every service, and a Stay close and the
  Reservations completion it forwards agree.
- **No token resolution, no second check.** The recorded value is a
  by-product of the presence check that already runs; it is not verified
  here, grants nothing, and adds no lookup, round trip, or scan.
  Resolving the token to a human identity on those five services is the
  identity-hardening slice (section 0), which replaces the value at this
  same seam; it is explicitly out of scope for this change.
- **The forwarded completion carries both values.** Stay's
  `completeBooking` (`services/stay/src/store.ts:211-220`) keeps sending
  the caller Bearer token (`src/reservationsClient.ts:31-44`) and
  forwards the request's actor as the body `actor`, so the response
  shape and the required field hold; Reservations records its own
  session token and treats the forwarded string as the annotation, so
  both rows carry the same session string.

### 34.4 Per-flow implementation diagrams

Three views of the touched flows, as they land with the implementation
PR. Edge traces follow each diagram.

**(a) Happy path — a write with a session and an honest request actor.**

```mermaid
flowchart TD
    A[POST /v1/... write  stay server.ts:150, guests/rooms server.ts:121] --> B{Authorization header present}
    B -->|no| N1[401 UNAUTHENTICATED, error.auth.missing_token, no body read  stay server.ts:159-163; guests/rooms server.ts:130-134; handler.go:148-161; BillingController.java:124-130]
    B -->|yes| C[Body read and today's field rules  requireString store.ts:47-52, actorOf BillingService.java:110-115, handler.go:267-270]
    C -->|refused| N2[400 VALIDATION_FAILED, existing sentence, nothing written]
    C -->|accepted| D{Service family}
    D -->|Stay, Guests, Rooms| E[Server keeps the extracted token and hands it beside the body  stay server.ts:169-199; guests server.ts:140; rooms server.ts:140-210]
    E --> F[Store records the token in the audit column and payload actor  stay store.ts:222-259; guests store.ts:324-353; rooms store.ts:255-281, 556-558]
    D -->|Reservations| G[Handler derives the token from the bearer and passes it to the write  handler.go:148-166 into service and store]
    G --> H[Change row created_by and outbox created_by = token  postgres.go:252-253, 259-263; store.go:169-171, 292-296]
    D -->|Billing| I[Adapter passes the token as the recorded actor  BillingController.java:138-214]
    I --> J[Repository created_by, updated_by, outbox created_by = token  BillingRepository.java:65-71, 100-111, 237-239]
    D -->|Admin UpdateHotelConfig| K[Caller resolved before the body  server.ts:157-176]
    K --> L[Config row updated_by = caller.signinIdentity  store.ts:569-571; pgstore.ts:514, 525-535]
    F --> Z[200: today's status, answer, and business effect]
    H --> Z
    J --> Z
    L --> Z
```

**(b) Spoof attempt — a request actor that disagrees with the session.**

```mermaid
flowchart TD
    A[Write with Bearer token T and body actor mallory] --> B[Existing body rules accept mallory: non-blank text  requireString store.ts:47-52, actorOf BillingService.java:110-115, strField handler.go:114-117]
    B --> C[Recorded actor = T, not mallory  stay store.ts:222-259; handler.go:184-355; BillingController.java:138-214; admin store.ts:569]
    C --> D{Write emits a JSON outbox payload}
    D -->|yes| E[payload actor, where present, = T; requestActor = mallory  stay store.ts:253; guests store.ts:353; rooms store.ts:281; postgres.go:650; BillingService.java:205]
    D -->|no| F[No key added: change row, history row, or column only  store.go:169-171; pgstore.ts:307-308; BillingRepository.java:101-102]
    E --> G[200: identical status, answer, and business effect, no refusal]
    F --> G
    B -->|blank, wrong type, or absent where required| R[400 VALIDATION_FAILED, existing actor sentence, nothing written  requireString store.ts:47-52; actorOf BillingService.java:110-115; handler.go:267-270]
    R --> RF[rollback frame: no row, no outbox event, no history row]
    G --> RF2[rollback frame: the single implementation PR reverts the seam and the annotation; the request-supplied actor returns; no migration or backfill]
```

**(c) No session, the boot seed, and the forwarded completion.**

```mermaid
flowchart TD
    A[Write with no Authorization header] --> B[401 UNAUTHENTICATED, error.auth.missing_token  stay server.ts:159-163; guests/rooms server.ts:130-134; handler.go:148-161; BillingController.java:124-130; admin server.ts:157-161]
    B --> C[No body read on the Node, Go, and Admin paths; no store, provider, or write call]
    C --> RF[rollback frame: nothing written; the actor never falls back to the body]
    D[Stay CheckOut with desk token T] --> E[Close row and stay.checked-out payload record T  store.ts:306-354; pgstore.ts:185-238]
    E --> F[completeBooking forwards the request actor and the same Bearer T  store.ts:211-220; reservationsClient.ts:31-44]
    F --> G[Reservations records T on its change row; the forwarded actor is an annotation only  handler.go:259-275; postgres.go:398-405]
    G --> H[Both rows carry one session string; no refusal, no shape change]
    I[Admin boot seed, no request] --> J[Records boot  store.ts:262-281; pgstore.ts:90-100]
```

Edge traces:

- **(a) A–B:** the route match into the presence check; the token is
  read from the header only. **B–N1:** today's 401 sentence, before any
  body byte on the Node, Go, and Admin paths. **B–C:** the body read and
  the unchanged field rules. **C–D:** the operation switch, unchanged.
  **D–E–F:** the Node seam (34.1): the transport keeps the token and the
  store records it; **D–G–H:** the Go seam: the handler derives the
  token from the bearer and hands it into the write; **D–I–J:** the Billing seam: the
  adapter hands the token, the repository records it; **D–K–L:** the
  Admin seam: the already-resolved caller becomes the config actor.
  **F/H/J/L–Z:** the write's status, answer, and stored effect are
  today's.
- **(b) A–B–C:** a non-blank string passes the existing rule and is
  never consulted for the recorded value. **C–D–E:** the write emits a
  payload, so the disagreeing value is preserved as `requestActor` and
  the payload's `actor`, where present, is the session. **C–D–F:** a
  column-only write drops the value and keeps its shape. **E/F–G:** no
  refusal is introduced; the spoof cannot change the recorded actor.
  **B–R–RF:** the pre-existing refusal path is unchanged, so a body
  that breaks a rule still writes nothing.
- **(c) A–B–C–RF:** no session means no write and no fallback to the
  body. **D–E–F–G–H:** Stay and Reservations record the same session
  string across the forwarded call; the forwarded body actor is an
  annotation only. **I–J:** the one writer with no request session keeps
  its server-side `boot` actor.

### 34.5 Contract decision: no new token, no shape change, two description sentences

- **No token, status, enum entry, envelope field, route, or operation.**
  `UNAUTHENTICATED` (401) and `VALIDATION_FAILED` (400) already exist and
  already map in every stack; the change adds no refusal and no code
  (`contracts/errors/envelope.json` is untouched).
- **Every request manifest keeps its bytes.** `actor` and `updatedBy`
  keep their type, their required flag, and their existing refusals
  (`contracts/http/CheckIn.json:13`, `UpsertGuest.json:13`,
  `CheckOutReservation.json:19`, `UpdateHotelConfig.json:13`); the body
  value is validated exactly as today and only its recording changes.
  No request schema gains a `pattern`, `enum`, or `maxLength`: no
  validator runs on these paths, so a keyword would be a promise
  nothing reads (the rule the money and guest bounds follow, LLD
  sections 30.5 and 32.6).
- **Two description sentences are corrected.**
  `contracts/http/CheckOutReservation.json:22` says the body actor is
  recorded on the change history, and
  `contracts/http/UpdateHotelConfig.json:20` says `updatedBy` is the
  actor recorded on the config audit trail; after this change both
  fields stay required but are not the recorded actor, and the recorded
  actor is the authenticated session (the resolved caller's sign-in
  identity in Admin). The CheckOut value is an annotation only (the
  change row keeps no annotation column); the config write emits no JSON
  payload, so `updatedBy` is dropped rather than annotated. Prose only:
  no type, required list, error list, or version moves. The other
  `actor` properties carry no description and need none.
- **Outbox payloads stay additive.** `requestActor` is the only key any
  payload gains, and only when the request value disagrees; outbox
  tables and payload schemas are not contract files, so no manifest
  changes for the annotation.
- **No generated surface moves.** The curated desk-loop
  `contracts/openapi.yaml` carries no Admin or outbox schema, so
  `script/openapi-route-check.sh` and `script/contract-check.sh` stay
  green without an edit.
- **Documented instead:** `docs/technical/error-handling.md` section 1.6
  (no new refusal; the request rules and the demotion), one
  `docs/technical/api-spec.md` section 1 bullet,
  `docs/technical/integration.md`'s transport rule and the C4
  completion note, `docs/technical/schema.md` section 0 (the audit
  columns keep their shape and now carry the session value), the threat
  model's audit-coverage note, and the six service design pages'
  planned deltas, with this section as the design source.

### 34.6 Verification plan

`qa-lead` owns the traceability rows
(`docs/testing/traceability-matrix.md` section 27); this is the
architecture-side check the implementation must satisfy.

- **One spoofed-actor guard per write.** Every write listed in 34.1 is
  sent with a session token and a body actor that differs from it, and
  each asserts the recorded value equals the token: Stay's outbox
  payload and Postgres columns (`src/store.ts:222-259`, `:306-354`,
  `:361-406`, `:418-445`; `src/pgstore.ts:71-119`, `:185-238`, `:263-337`,
  `:366-408`), Guests' payload and columns (`src/store.ts:324-353`;
  `src/pgstore.ts:62-90`), Rooms' history and outbox (`src/store.ts:249`,
  `:281`, `:316`, `:431`, `:468`, `:505`, `:546`, `:556-558`;
  `src/pgstore.ts:307-308`, `:445-446`, `:544-545`), Reservations'
  change rows and outbox (`internal/store/store.go:169-171`, `:299-303`,
  `:379`, `:506-510`, `:546-550`, `:590-594`; `internal/store/postgres.go:252-253`,
  `:265`, `:398-399`, `:407`, `:593-594`, `:650`, `:721-722`,
  `:743`, `:807-808`, `:820`), Billing's repository calls and columns
  (`BillingController.java:138-214`, `BillingService.java:110-115`,
  `BillingRepository.java:65-71`, `:100-111`, `:135-137`, `:143-145`,
  `:154-160`, `:176-191`), and Admin's config row and derived audit
  entry (`src/store.ts:569-571`, `:510-519`; `src/pgstore.ts:514`,
  `:525-535`).
- **The annotation appears exactly when it should.** A differing,
  non-blank value adds `requestActor` with that value; an equal value, an
  absent value, and a blank value add no key; a column-only write never
  gains a key. Assert the payload key set and the unchanged response.
- **The existing refusals keep their place.** A missing or blank `actor`
  still answers `VALIDATION_FAILED` naming `actor` in Stay, Guests,
  Rooms, `CheckOutReservation`, and Billing, and writes nothing; a
  missing token still answers 401 before the body on the Node, Go, and
  Admin paths; `SignIn`'s ordering and lockout are untouched.
- **Two existing assertions re-pinned, not drifted.**
  `services/reservations/internal/store/store_test.go` now asserts the
  change actor is the session token (`sessionToken`, `:11-17`), and the
  request string appears only in the payload annotation where the write
  emits one.
- **The forwarded completion agrees.** A Stay `CheckOut` records the
  desk token; the completion call carries the same Bearer token and the
  request actor as the body annotation, and the Reservations change row
  records the same token (`services/stay/src/reservationsClient.test.ts`,
  the completion path in `services/stay/src/server.test.ts`).
- **Admin keeps both rules.** An owner config save whose body
  `updatedBy` names another person records the caller's
  `signinIdentity` on every row and in the derived `config.updated`
  entry, while a missing or blank `updatedBy` still refuses; both stores
  agree (the `TEST_PG_URL` parity case).
- **No shape drift.** `script/contract-check.sh` passes with the one
  description edit and no enum, status, or schema change; a scan of the
  outbox payload key sets shows only `requestActor` added; no migration
  file appears; `script/markdown-link-check.sh` resolves every link
  added here.
- **Gate commands** (from each service design's Operations section):
  `npm ci`, `npm run build`, `npm test`, and `npm run lint` in
  `services/stay`, `services/guests`, `services/rooms`, and
  `services/admin`; `go build ./...`, `go test ./...`, and
  `go vet ./...` in `services/reservations`; `mvn -B verify` in
  `services/billing`; plus `script/contract-check.sh` and
  `script/catalogue-coverage-check.sh` from the repo root.

### 34.7 The NFR disposition: no new NFR, and no existing NFR changes

The `business-analyst` handoff states it explicitly
(`docs/requirements/mvp-requirements.md` section 35.4): this change adds
no NFR and changes no existing one. The binding citations are the
existing ones and all hold:

- `NFR-AUD-1` — the 100% target stands and now has a decided source; a
  refused write records nothing and a committed write keeps its actor
  and time.
- `NFR-SEC-1`/`NFR-SEC-2` — no role, reach, session, token-validation,
  lockout, or idle-sign-out rule changes; the recorded value is a
  by-product of the check that already runs and grants nothing.
- `NFR-PERF-1` — no desk action gains a round trip, scan, or poll.
- `NFR-I18N-1` — no sentence is added or changed.
- `NFR-AVL-1`, `NFR-TZ-1`, `NFR-CON-1`, `NFR-CON-2`, `NFR-BND-1`..`3`,
  `NFR-RET-1` — no outbound wait, no timestamp form change, no new
  concurrent path, no transport bound change, and the stored value stays
  an attributable string in the same `TEXT` columns.

The provenance rule is a fixed rule in code, never an owner setting,
environment variable, deployment file, or per-hotel entry
(`docs/requirements/business-rules.md` section 9). A new NFR would need
a measurable target this change does not introduce.

### 34.8 Residual risks and re-tier triggers

- **The interim actor is a bearer token stored in the audit trail**
  (R-20). Until the identity-hardening slice resolves tokens to people,
  Stay, Guests, Rooms, Reservations, and Billing record the presented
  token, so a reader of those schemas sees a value that the services
  currently accept as a session. This is a real widening, not a
  cosmetic one: those five services check presence only, so the stored
  value is a replayable bearer string until the identity slice lands.
  Mitigations: it is never rendered on a desk surface and never written
  to a log line, the audit columns sit behind the per-module database
  credentials on the on-premise host, its normal desk lifetime is the
  15-minute idle window (the services do not verify expiry yet), and the
  identity slice replaces the value at the same seam with a resolved,
  non-replayable identity. A database backup that copies the audit
  columns, or a future export snapshot over them, therefore carries the
  token too; backups are already encrypted and treated as secret-bearing
  (threat model section 5), no report renders an actor, and the identity
  slice bounds the exposure window. This is the accepted cost of fixing
  the source now instead of after the identity slice (D-39, R-20).
- **The trail loses the human name until the identity slice.** The desk
  sends its display name, and after this change that name is an
  annotation, not the actor. An investigator reading only the actor
  column sees a token with no human label; the payload `requestActor`
  and the Admin audit view preserve what the caller claimed. Accepted in
  R-20; resolving it is the identity slice, not a second source.
- **An annotation could be mistaken for the authoritative value.** The
  key is named `requestActor`, is absent for an honest caller, is never
  read by a service, and is never rendered; a future consumer that wants
  to display a name must read it as a claim, not as attribution.
- **Equality is exact, so a differently-spaced duplicate is annotated.**
  A request value that differs only by whitespace from the session token
  is preserved as `requestActor`. No writer in the tree sends the token
  in `actor`, and the annotation is additive, so the cost is a redundant
  key, never a changed record.
- **The admin config `updatedBy` is now an ignored required field.** Its
  refusal and its contract shape stay, and a caller that sends a
  different name still gets 200; the field is a compatibility remnant
  until the identity slice removes or re-purposes it, which is a
  contract change of its own.
- **Rates and Reporting are not covered.** Rates' writes take no request
  actor and record `system`; Reporting is a read model. If Rates later
  accepts a caller actor, it joins this seam in its own change.
- **Re-tier triggers.** Resolving a token to a human identity in the
  five presence-only services is the identity-hardening slice (a T3
  change with its own token/session tests). Making the provenance rule,
  the annotation, or the recorded value configurable (environment,
  deployment, per-hotel) is T4. Removing or making optional
  `actor`/`updatedBy`, adding a refusal for a disagreement, or
  publishing a request-schema bound is a contract change. Surfacing an
  audit actor on a desk screen is a T2 UI change with its own UI
  contract.

### 34.9 Maintain-with-code

As built, the change adds the session parameter at each server seam
(34.1), the store/service/repository changes that record it, the
`requestActor` annotation at the payload sites (34.2), the Billing token
helper, and the Admin config-actor change; it also creates the guards of
34.6 and re-pins the two Go assertions. This section's line pins and the
six service design pages' deltas were refreshed to the as-built
`file:line` at this head, and `docs/technical/error-handling.md`
section 1.6 and `docs/technical/api-spec.md` section 1 keep their
promises. `dev-peer-review` treats a store still reading the body actor
for the recorded value, a payload missing `requestActor` when the value
differs, a refusal introduced for a disagreement, a changed response or
stored business effect, a new error token, a schema or migration change,
a resolved identity invented locally, or a stale pin as review findings,
the same as any drifted spec.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-1175

## 35. A failed Reporting rebuild keeps the last good read model (Refs #642)

Tier **T2 confirmed**: one internal lifecycle for one existing operation
— a rebuild publishes its result all at once instead of in place — with
no new subsystem, dependency edge, data model, endpoint, status field,
reader-visible surface, or error-code token, so no ADR and no T3 record.
Product done-conditions are `docs/product/acceptance-criteria.md` section
28 (`AC-RPT-8`..`AC-RPT-10`) with D-40 in
`docs/project/decision-log.md` and R-21 in
`docs/project/risk-register.md`; FR/NFR wording and the all-or-nothing
publication rule BR-66 are the `business-analyst` handoff
(`docs/requirements/mvp-requirements.md` section 36,
`docs/requirements/business-rules.md`); guard traceability is the
`qa-lead` handoff (`docs/testing/traceability-matrix.md` section 28); the
release note and rollback pointer are the `release-manager` handoff, and
implementation is the `dev` handoff. This section records only the
architect-owned delta: where the publication seam sits and why (35.1),
what "publishes nothing" means per store (35.2), what a reader keeps
seeing and how a failure stays observable (35.3), the per-flow diagram
with the happy, mid-stream-refusal, and rollback edges (35.4), the
contract decision (35.5), the verification plan (35.6), the residual
risks with the re-tier trigger (35.7), and the maintain-with-code rule
(35.8).

As found (audit finding P2, at this spec head): `Rebuild` takes the
mutex, replaces `seen`, `offsets`, `asOf`, and all six projection maps
with empty values (`services/reporting/internal/store/store.go:225-235`),
releases the mutex (`:236`), and only then replays the slice through
`Apply` (`:237-241`), returning the first refused event unchanged
(`:239`). Reads take the same mutex per call and never refuse
(`services/reporting/internal/handler/handler.go:1-8`; `Occupancy` locks
at `:479`, `Revenue` at `:534`, `Sheet` at `:560`, `Housekeeping` at
`:633`), so a read issued between two replay steps sees the half-built
model rather than the previous one: after an abort the desk reads an
empty or partial set whose `asOf` is the newest event that did apply
(`:215-217`). The consumer-offset record, which is the job's resume
position, is cleared too (`:228`) and re-advanced only per applied event
(`:212-214`), so the offsets of a failed rebuild name a set the model no
longer holds.

### 35.1 One publication seam: build the candidate aside, swap it in

As built (Refs #642 implementation): the pins below were refreshed to the
landed `file:line`, and the "as found" paragraph above keeps the
pre-change head it cited.

The published read model becomes one replaceable value: the seen record,
the per-subscription offsets, the as-of stamp, and the six projection
maps move into a private set (`snapshot`) that `Store` holds behind its
mutex (`services/reporting/internal/store/store.go:143-153`, the shape
`newSnapshot` builds at `:157-168`), and `Store` keeps only `mu` plus the
current set (`:174-177`, published by `New` at `:180-182`). That is the
whole shape of the change:

- **The rebuild builds a fresh set, never the published one.**
  `Rebuild` constructs an empty candidate and projects every event of the
  slice into it (`:262-273`). The candidate is unreachable from every read
  while it is being built, so the per-event work holds no lock and no read
  can observe a half-built state; the projection code stays the existing
  per-event `project` (`:275-472`), so a row the rebuild produces is the
  row it produced before.
- **One assignment publishes it.** After the last event projects, the
  candidate is installed as the current set inside one critical section
  (`:269-271`). The published set therefore changes exactly once per
  rebuild, from one complete state to another, and no read can see the new
  set's maps beside the old set's stamp.
- **`Apply` keeps its in-place semantics.** `Apply` is the live ingest
  path and its guards drive it directly; it keeps taking the mutex and
  folding one event into the published set (`:218-222`, the one per-event
  fold `fold` at `:230-248`). The rebuild drives that same fold against the
  candidate rather than calling `Apply` — which would either re-enter the
  mutex or need a second unlocked copy of the fold — so there is one
  projection implementation, not two.
- **A refused event leaves a discarded candidate, not state.** Every
  `project` branch validates its fields before its first write (for
  example `reservation.created` at `:281` and
  `rate.availability-set` at `:369`), so a refusal cannot leave the
  published set changed; the candidate is dropped whole and the refusal is
  returned to the caller unchanged (`validation(field, message)`, `:30-32`).

Rejected alternatives, and why the single seam is the answer:

- **Snapshot, clear, replay, restore on error.** Copying the published set
  before clearing keeps the fields where they are, but it needs a full
  copy on every rebuild, a restore path that can itself fail, and it still
  publishes an empty or partial set for the whole replay — exactly the
  desk-visible defect.
- **A "rebuilding" flag or generation counter read by every report.** That
  puts a rebuild state into the read path: every report would have to
  interpret a flag, and the flag becomes a second thing the publication
  must move atomically. The one assignment needs neither.
- **Staging tables or an out-of-process rebuild.** Both add a store, a
  migration, and a failure surface for a projection set that lives in
  memory today (`cmd/server/main.go:1-6` states that persistence lands in
  a later slice); 35.2 records the rule the persisted store must meet.

Two concurrency properties follow, and both are unchanged or improved:

- **Reads still never refuse and still take the mutex per call** (the four
  read locks at `:479`, `:534`, `:560`, `:633`, and the two accessors at
  `Offsets` `:649-658` and `AsOf` `:661-666`). A read issued during a
  rebuild answers the complete pre-rebuild set; a read issued after the
  swap answers the complete post-rebuild set. No read waits for the
  replay: the candidate build holds no lock, and the only rebuild-held
  lock is the constant-time swap, which queues behind a read that is
  already running exactly as any report read queues behind another today.
- **The rebuild stays a single writer, and the swap does not order two
  concurrent rebuilds.** Two calls at once each build their own candidate,
  and the last swap to land wins. That is no weaker than today, where two
  concurrent rebuilds interleave their `Apply` calls into one set; it
  removes the interleaving but does not sequence the slices. Serialising
  or bounding concurrent rebuild calls is named out of scope (35.7).

### 35.2 What "publishes nothing" means per store

The rule is stated store-independently — an aborted rebuild changes
nothing a read can see — and this module has one store that implements
it today plus one persisted shape it must keep when persistence lands.

- **The in-memory Go store (`Store`, the only implementation at this
  head).** "Publishes nothing" is literal: the current set is never
  touched while the candidate is built, so an aborted rebuild leaves the
  maps, the offsets, and the stamp exactly as they were and the candidate
  becomes unreachable garbage. Nothing is written to a file, a table, a
  queue, or a header, so there is no residual artefact to clean up and no
  compensating action to take. `Offsets()` (`:683-692`) and `AsOf()`
  (`:696-701`) answer the pre-rebuild values for the same reason: they
  take the mutex and read the current set.
- **The migrated read-model schema is not yet the store.** The read-model
  tables and the consumer-offset table exist in
  `services/reporting/migrations/000002_schema.up.sql:19-56`
  (`reporting.rpt_occupancy_daily`, `rpt_revenue_daily`,
  `rpt_daily_sheet`, `rpt_housekeeping_current`, `consumer_offsets`), but
  nothing under `services/reporting/` imports a SQL driver and the package
  doc says persistence hardens in a later slice
  (`services/reporting/internal/store/store.go:1-8`,
  `cmd/server/main.go:1-6`). There is therefore no `postgres.go` and no
  `pgstore` in this module at this head — unlike the Node services, which
  pair `src/store.ts` with `src/pgstore.ts` — so this change has one store
  to guard, not two.
- **The rule the persisted store must meet, recorded now so the delta is
  not lost.** When the read model is persisted, "publishes nothing"
  becomes "commits nothing": the candidate rows and the candidate offset
  rows are staged and written in one transaction, and that transaction
  commits only after every event in the slice projects. A refused event
  rolls the transaction back, so the previously committed rows and offsets
  stay readable and the resume record still names them. That is the same
  all-or-nothing property expressed as one transaction instead of one
  pointer assignment; it needs no new table, column, or migration, only
  the commit boundary.
- **No row, offset, or stamp is repaired on either path.** The read model
  is derived from the event log, so a failed rebuild has nothing to
  repair: the next successful rebuild replaces the set wholesale, and a
  retry replays from the offset record the abort left untouched.

### 35.3 Last-good retention, the as-of stamp, and the reads that never refuse

The last good set is what the desk keeps reading, and its freshness stamp
is the point of the change:

- **The stamp belongs to the set.** `asOf` advances only when an event
  projects (`:243-246`), and it moves with the set it belongs to, so a
  failed rebuild leaves the desk reading the pre-rebuild rows with the
  pre-rebuild `asOf` — an older stamp over rows that are internally
  consistent, instead of a fresh-looking stamp over rows that are not.
- **Zero means "never applied".** A store on which no rebuild has ever
  succeeded keeps serving its empty pre-rebuild state — zero rows and a
  zero `asOf` on all four reports — because that is the state it had. A
  failed rebuild never invents a fresher stamp.
- **A read is never refused, and never carries a rebuild state.** The four
  reads keep answering 200 with their rows and their set's `asOf`
  (`services/reporting/internal/handler/handler.go:1-8`, the routes at
  `:136`, `:162`, `:188`, `:218`; the responses at `:160`, `:185`,
  `:210-214`, `:228-231`); no response gains a field, no route appears,
  and no read blocks for longer than the swap.
- **The failure stays observable to the operator through the call
  itself.** `Rebuild` returns today's `*OpError` unchanged — same code
  `VALIDATION_FAILED`, same status 400, same message, same
  `details.field` naming the offending field — and the unchanged
  last-good `asOf` is the visible second signal: the slice's newest event
  is later than the stamp the reports carry. That pair is the decided
  observation channel; a read-endpoint status field is explicitly out of
  the issue's scope and would be a T3 contract change (35.5).
- **A successful rebuild is byte-identical to today's.** The candidate is
  filled by the same `project` code in the same slice order, so `seen`,
  the per-subscription offsets, and `asOf` match the clear-and-replay
  result; and every report's row order comes from its own sort, not from
  map iteration (`Occupancy` `:548-553`, `Sheet` `:629-640`,
  `Housekeeping` `:676`), with `Revenue` walking the requested dates in
  order (`:560-579`). The rows, row order, zero-filled dates, revenue
  totals, daily-sheet groups, housekeeping list, and stamp are therefore
  the values today's path produces for the same slice.
- **Idempotency survives the swap.** Duplicate ids are still skipped
  before projection (`:234-236`), so re-applying an event from the
  replayed slice stays a no-op against the published set.

### 35.4 Per-flow diagram — rebuild: happy path, mid-stream refusal, rollback

```mermaid
flowchart TD
    A[Rebuild called by the rebuild job wiring, no HTTP route  main.go:30-32, service.go:25] --> B[Build a private candidate set with its own seen, offsets, asOf, and six projection maps  snapshot :143-153, newSnapshot :157-168]
    B --> C{Event left in the slice}
    C -->|yes| D[Project the event into the candidate  project :275-472]
    D -->|refused| X[Return today's VALIDATION_FAILED naming the field and drop the candidate  validation :30-32]
    D -->|projected| C
    C -->|no| S[Swap the candidate in as the published set inside one critical section  Rebuild :269-271]
    X --> X1[Published maps, seen, offsets, and asOf keep their pre-rebuild values  Rebuild :262-273]
    X1 --> X2[All four reports answer the pre-rebuild rows with the older asOf, never a refusal  locks :509 / :565 / :592 / :666]
    X2 --> X3[Rollback frame: nothing was published, so nothing is compensated; a retry replays from the same offsets  Offsets :683-692]
    S --> G[Reports answer the complete new set with its own asOf  responses handler.go:160 / :185 / :210-214 / :228-231]
    S --> H[Offsets and AsOf name the new last-applied ids and stamp  :683-701]
    G --> G1[Rollback frame: the event log is the source, so the next successful rebuild replaces the set again; no migration or backfill exists in either direction]
```

Edge trace (every edge cites code as implemented at this head; the
build-aside set and the swap are the one new mechanism the change adds,
at the `Rebuild` seam):

- A–B: `Rebuild` has no HTTP operation. `cmd/server/main.go:30-32` mounts
  only `GET /healthz` and the read prefix, and the store is exposed to the
  rebuild job through `service.Store()`
  (`services/reporting/internal/service/service.go:25-27`). The candidate
  carries the same nine members the published set carries
  (`services/reporting/internal/store/store.go:143-153`, built by
  `newSnapshot` at `:157-168`), so a swap can install it without changing
  any read's field set.
- B–C–D: the per-event fold is `project` (`:275-472`), which `Apply`
  drives through `fold` at `:237`; the rebuild drives the same function
  against the candidate.
- D–X: a refusal is built by `validation(field, message)` (`:30-32`) and
  names the field that stopped the replay, one branch per event family
  (`:281`, `:313`, `:337`, `:369`, `:383`, `:411`, `:425`, `:435`, `:449`,
  `:463`). The code, status, message, and `details` are today's, so the
  operator's error channel does not change.
- D–C: a projected event advances only the candidate — the seen record,
  its subscription offset, and the stamp (`:240-246`) applied to the
  candidate rather than to the published set.
- C–S: the swap is one assignment of the current set under `s.mu`
  (`:269-271`), after the loop ends. Because the build never held the
  mutex, no read was blocked while it ran.
- X–X1: the candidate is unreachable, so the published maps, seen record,
  offsets, and stamp keep their values; nothing is restored because
  nothing was changed.
- X1–X2: the reads take the same mutex (`:509`, `:565`, `:592`, `:666`)
  and render 200 with their rows and `asOf` (`handler.go:160`, `:185`,
  `:210-214`, `:228-231`), which is the never-refuse rule the handler
  package states at `:1-8`.
- X2–X3: the resume record is untouched, so `Offsets()` (`:683-692`)
  hands the retry the position it held before the failed rebuild.
- S–G–H: after the swap the same read paths serve the new complete set,
  and `Offsets()`/`AsOf()` (`:683-701`) name the new last-applied ids and
  stamp.
- G–G1 and X3: the rollback frame. The read model is rebuilt from the
  event log, so neither path leaves a stored row, offset row, or stamp to
  repair, and the whole change reverts with the single implementation
  PR — the candidate build, the swap, and the guards disappear together
  and the clear-and-replay path returns. No migration, backfill, or data
  repair exists in either direction.

### 35.5 Contract decision: no token, no field, no status surface, no schema change

- **The refusal is today's, so no error vocabulary moves.**
  `VALIDATION_FAILED` is already the code a bad event answers
  (`:30-32`), and `contracts/errors/envelope.json` is untouched, so the
  shared enum, the status mapping, and the handler's rendering
  (`writeOpError`, `services/reporting/internal/handler/handler.go:38-45`)
  keep what they serve today. `docs/technical/error-handling.md` is
  therefore not touched — there is no new token, status, or field to
  record.
- **No operation, route, or response field changes.** `Rebuild` has no
  HTTP operation (`cmd/server/main.go:30-32`), the four read responses
  keep their shapes (`handler.go:160`, `:185`, `:210-214`, `:228-231`),
  and `docs/technical/api-spec.md` keeps its `ReportingService` row
  unchanged.
- **No status field joins a read contract, by decision.** Surfacing a
  rebuild failure or state through the read endpoints is out of the
  issue's scope: it would add a field or a route to a versioned read
  contract and become a T3 decision with an ADR, a diagram delta, and a
  contract fixture. The observation channel this change keeps is the
  rebuild call's returned error plus the unchanged last-good `asOf`
  (35.3).
- **No schema, migration, or catalogue change.** The read model keeps its
  in-memory shape, the migrated tables in
  `services/reporting/migrations/000002_schema.up.sql:19-56` are
  unchanged, no catalogue key is added because the refusal reuses today's
  per-field sentences, and `script/contract-check.sh`,
  `script/openapi-route-check.sh`, and
  `script/catalogue-coverage-check.sh` stay green without an edit.
- **The rule is fixed in code, not configuration.** The publication
  boundary is one behaviour of `Rebuild`; no environment variable,
  deployment file, or per-hotel setting carries it (BR-66, the same
  fixed-not-configurable rule the body ceiling and the report span cap
  follow — sections 29.1, 31.1).

### 35.6 Verification plan

`qa-lead` owns the traceability rows (`docs/testing/traceability-matrix.md`
section 28); this is the architecture-side check the implementation must
satisfy.

- **`R1` — an aborted rebuild keeps the pre-rebuild rows.** Rebuild
  `seedEvents()` to completion, capture all four reports' rows, row
  order, and `asOf` plus `Offsets()`, then call `Rebuild` on a slice whose
  middle event is malformed. The returned `OpError` keeps
  `Code == "VALIDATION_FAILED"`, `Status == 400`, the same field in
  `Details`, and the same message, and every report and `Offsets()` still
  answers the captured values. This is the issue's own acceptance test
  and sits beside the existing rebuild guards
  (`services/reporting/internal/store/store_test.go:63`, `:142`, `:192`,
  `:273`).
- **`R2` — a retry replays from the same offset record.** After `R1`'s
  failure, `Offsets()` equals the pre-rebuild record per subscription, and
  a clean rebuild afterwards names the same last-applied ids a
  never-failed store would hold. The existing clean-slice offset guard is
  `TestConsumerOffsetsAdvancePerSubscription` (`:192`).
- **`R3` — a read answers one complete set.** A read issued while a
  rebuild runs answers either the complete pre-rebuild or the complete
  post-rebuild row set with that set's `asOf`, never a partial set, under
  `go test -race` so the swap's critical section is exercised.
- **`R4` — the whole-slice snapshot equality.** One guard asserts the four
  report row sets, row order, zero-filled dates, and `Offsets()` equal
  what the clear-and-replay path produced for the same fixture, so a row
  or order change fails visibly (`TestRebuildMatchesSourceRows` `:63`
  pins occupancy at `:69` and revenue at `:90`; `:273` pins housekeeping;
  `services/reporting/internal/service/perf_test.go:97` drives the
  two-year window).
- **`R5` — no read reports rebuild state.** After `R1`'s failed rebuild
  the four reads still answer 200 with their rows, and no route, response
  field, or status field exists to report a rebuild (`cmd/server/main.go:30-32`;
  the four read-envelope guards in
  `services/reporting/internal/handler/handler_test.go`, for example
  `:59`, `:108`, `:131`).
- **`R6` — the rule is fixed, not configurable.** A diff gate asserts the
  publication rule is one code behaviour with no environment variable,
  `deploy/` file, compose file, or per-hotel setting, matching BR-66's
  fixed-row entry in `docs/requirements/business-rules.md`.
- **Existing guards unchanged.** The four rebuild guards
  (`store_test.go:63`, `:142`, `:192`, `:273`), the range-cap guards
  (`:365`, `:383`, `:413`, `:457`), the service guards
  (`services/reporting/internal/service/service_test.go:18`, `:46`,
  `:105`, `:127`, `:160`), and the perf guard (`perf_test.go:97`) stay
  green with no assertion edit, because the successful path is
  byte-identical (35.3).
- **Gate commands** (from `docs/architecture/services/reporting.md`
  section 7): `go build ./...`, `go test ./...`, `go vet ./...`, and
  `gofmt -l .` in `services/reporting`, plus `script/contract-check.sh`
  and `script/catalogue-coverage-check.sh` from the repo root.

### 35.7 Residual risks and re-tier trigger

- **A stale last-good set now reads confidently.** Keeping the previous
  set is the point of the change, but it also means a read model that no
  longer matches the event log keeps answering rows instead of failing
  loudly. R-21 records this direction. The mitigations are the older
  `asOf` the reports carry and the error the rebuild call returns; a
  status surface that alerts on a stale stamp is the out-of-scope
  follow-up (35.5), not a silent gap this change introduces.
- **A wrong swap is the new failure mode.** Installing a partially built
  or stale candidate would serve wrong rows confidently. The mitigation
  is structural — one assignment, made only after the loop ends, of a
  candidate no read can reach — plus `R1`, `R3`, and `R4`, which fail if
  the build and the swap are ever separated.
- **Two concurrent rebuilds are unordered.** Each builds privately and the
  last swap wins, so the served set may be the earlier slice if the later
  call swaps first. That is not a new class of error (today the two
  interleave into one set) but it is not fixed either; serialising or
  bounding rebuild calls is out of scope.
- **Peak memory doubles while a rebuild builds.** The candidate is a
  second complete projection set for the duration of the rebuild, bounded
  by the data volume the two-year report window already drives
  (`perf_test.go:97`). On the single on-premise host this is a new, if
  modest, peak; it is the cost of not touching the published set.
- **The future persisted store must keep the rule.** Persisting the read
  model without the staging-plus-one-transaction shape of 35.2 would
  reintroduce exactly this finding in the database. That is a
  requirement on the persistence slice, recorded here so the delta is not
  lost.
- **Re-tier trigger.** Serialising or bounding concurrent rebuild calls,
  publishing a rebuild status field on a read contract or a separate
  status surface, changing the read model's persistence, or storing a
  rebuild marker row are each a T3 change with an ADR, a diagram delta,
  and (for a contract field) fixture and gate work. Changing the
  projection logic itself is not re-tiered by this change.

### 35.8 Maintain-with-code

The implementation change moves the published members into the replaceable
set, builds the candidate in `Rebuild`, swaps it once, and creates the
guards of 35.6. It also refreshes this section's line pins and
`docs/architecture/services/reporting.md` sections 3, 4, and 9 to the
as-built `file:line` at the merged head (`AC-RPT-10`, `qa-lead`'s
traceability section 28). `dev-peer-review` treats a rebuild that clears
the published set before it replays, a read path that interprets a
rebuild state, a new status field, route, or error token, a changed
`OpError` on the failure path, a successful path whose rows or offsets
differ from the clear-and-replay output, and a stale pin as review
findings, the same as any drifted spec.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-1207

## 36. Room state counts in sellability (Refs #636)

Tier **T2 confirmed**: the arithmetic behind one existing read changes,
so its caller-visible answer moves, while the operation, its request and
response fields, its statuses, its refusal vocabulary, every desk layout,
token, component, state, and copy, and every print rule stay as they are.
No new subsystem, dependency edge, data model, lifecycle state, or code
token appears, so no ADR and no T3 record. Product done-conditions are
`docs/product/acceptance-criteria.md` section 29 (`AC-SEL-1`..`AC-SEL-4`)
with D-41 in `docs/project/decision-log.md` and R-22 in
`docs/project/risk-register.md`; FR/NFR wording and business rule BR-67
are the `business-analyst` handoff (`docs/requirements/mvp-requirements.md`
section 37, `docs/requirements/business-rules.md`); guard traceability is
the `qa-lead` handoff (`docs/testing/traceability-matrix.md` section 29);
the release note and rollback pointer are the `release-manager` handoff,
and implementation is the `dev` handoff. This section records only the
architect-owned delta: where the non-sellable set is computed in each
store (36.1), the single-room reply shape (36.2), the block-refusal
priority and the subtract-once rule (36.3), the unchanged #631 ceiling
(36.4), the per-flow diagram (36.5), the contract edit and verification
plan (36.6), the residual risks with the re-tier trigger (36.7), and the
maintain-with-code rule (36.8).

As found (audit finding M1, at this spec head): `checkSellability`
resolves the type and both dates and refuses a reversed range
(`services/rooms/src/store.ts:334-347`), then branches. The single-room
branch answers any block-free room with `totalCount: 1` and
`sellableCount: 1` (`:348-368`, reply `:361-368`), refusing only a
covering block with `STATE_ILLEGAL` (`:350-360`). The aggregate branch
takes every room of the type (`:370`), builds `blockedRooms` from the
covering blocks (`:371-377`), and reports
`ofType.length - blockedRooms.length` (`:382-383`). No branch reads
`room.state`, though the five states and their transitions are in the
same file (`:17-30`, `:34-40`). The Postgres twin answers the same
block-only way: single room (`services/rooms/src/pgstore.ts:355-381`),
aggregate `count(*)` / `count(*) FILTER (WHERE NOT EXISTS …)` over
`rooms.rooms` (`:382-392`, reply `:403-410`), `blockedRooms` query
(`:393-402`). One route serves both branches
(`services/rooms/src/server.ts:193-196`), and the aggregate number is the
desk's availability figure the Book confirm re-reads before it creates a
reservation (`app/src/views/BookView.vue:977-1011`), so a room out of
order for maintenance, or one with a guest in it, is offered for sale.

### 36.1 One explicit non-sellable set, applied inside each store's existing read

The change adds one named constant — the non-sellable states,
`out-of-order` and `occupied` — beside the state vocabulary
(`src/store.ts:17-30`) with the one-line helper `isSellableState` (`:39-41`), used in
every branch of both stores. It is a fixed rule in code, not per-hotel configuration:
`docs/requirements/business-rules.md` section 9 records the list as
fixed, so no owner setting, deployment file, or environment variable
carries it. Every vacant state (`vacant-dirty`, `vacant-clean`,
`vacant-inspected`) stays sellable, so a dirty room is still offered for
a future stay and the under-counting risk is bounded by exactly those two
names rather than by an open-ended "any non-vacant" rule.

- **In-memory aggregate.** The room set is the same `ofType`
  (`src/store.ts:404`) and `blockedRooms` is built exactly as today
  (`:405-414`). `sellableCount` becomes one predicate over that same set
  — a room counts when it is block-free and its state is not in the
  non-sellable set (`:420-422` new) — so `totalCount` stays
  `ofType.length` (`:419`) and `blockedRooms` keeps its membership and
  order (`:423`).
- **Postgres aggregate.** The existing `count(*)` / `count(*) FILTER
  (WHERE NOT EXISTS …)` query grows one conjunct in the filter: the
  room's state is not in the two-name list (`src/pgstore.ts:387-398`
  new). The `blockedRooms` query is untouched (`:399-408`), and
  `sellableCount` still comes from the same `counted` row (`:413-414`),
  so neither branch adds a round trip.
- **Both stores agree.** The predicate is the same two names in both
  files — a status set in TypeScript and a `state NOT IN (...)`
  predicate in SQL. The requirements guard `S5`
  (`docs/requirements/mvp-requirements.md` section 37.5) drives the same
  recorded-state fixture through both stores and asserts identical
  `totalCount`, `sellableCount`, and `blockedRooms`.
- **Empty type.** A type with no rooms keeps answering
  `totalCount: 0` and `sellableCount: 0`; counting the same empty set
  with the new predicate changes nothing.

### 36.2 The single-room reply keeps its envelope and answers `sellableCount: 0`

For a named `roomNumber`, after the block check (36.3), the branch
answers success with today's six fields and `totalCount: 1`; only
`sellableCount` moves to `0` — and `blockedRooms` stays `[]` — when the
room's state is in the non-sellable set (`src/store.ts:395-402` new;
`src/pgstore.ts:376-385` new). A block-free vacant room still answers
`sellableCount: 1` exactly as today.

Decided over a refusal because it reuses today's status (200), envelope,
fields, and copy: no error code joins the contract enum, no sentence is
added, and the Book confirm's existing sold-out path already refuses a
zero count (`app/src/views/BookView.vue:1004-1011`), so no desk file
changes. A refusal would have added a caller-visible answer the contract
does not carry and would have moved `RoomsView`'s read (36.3).

### 36.3 Block refusal outranks the state answer, and a room is subtracted once

- **`STATE_ILLEGAL` keeps priority.** Both stores test the covering
  block before they look at state (`src/store.ts:381-391`,
  `src/pgstore.ts:360-374`), so a block-covered `out-of-order` room still
  refuses 422 `STATE_ILLEGAL` naming the room and carrying the block's
  dates and reason (`rooms.state.room_blocked`) — never a 200 with
  `sellableCount: 0`. The ordering is a desk-visible contract:
  `RoomsView` renders its covering-block note only from that refusal
  (`app/src/views/RoomsView.vue:549-593`), and `DeskView`'s room cards
  read it the same way (`app/src/views/DeskView.vue:1056-1100`); both
  treat any 200 as "no covering block", so the new state-aware 200 for a
  block-free non-sellable room leaves their note behaviour unchanged.
  The implementation must not hoist the state test above the block test.
- **Subtract once, never twice.** The aggregate `sellableCount` is a
  count of the rooms that pass one combined predicate, not the arithmetic
  `ofType.length - blockedRooms.length - nonSellable.length`. A room that
  is both block-covered and `out-of-order` fails the one predicate and is
  counted zero times, so it is subtracted exactly once, `sellableCount`
  never goes below `0`, and `blockedRooms` still names that room exactly
  once. `totalCount` never moves with state.
- **`blockedRooms` is block-only.** Room state never adds a room to
  `blockedRooms`: its membership, order, and the `BlockRoom` /
  `ReleaseBlock` codes, statuses, details, and stored effect stay as they
  are (`src/store.ts:513-589`; `src/pgstore.ts:565-668` same semantics),
  and releasing a block returns a room to sale only when its state is
  sellable.

### 36.4 The merged #631 ceiling is unchanged in both directions

Reservations derives the overbooking guard's ceiling as
`totalCount - len(blockedRooms)` from this same read and consumes neither
`sellableCount` nor room state
(`services/reservations/internal/availability/client.go:44-53`;
ADR-0006 D2; `docs/architecture/services/rooms.md` section 9). This
change therefore neither raises nor lowers that ceiling: an
`out-of-order` room stays inside it until the separate Reservations
availability decision owns the question, and a blocked room leaves it
exactly as it does today. The desk figure and the ceiling may therefore
differ after this change — the display excludes room state, the guard
does not — which LLD section 26 already records as residual risk
R-OVB-3; it is a recorded split, not one introduced silently, and the
implementation edits no Reservations client, fixture, or guard. The
`CheckRoomTypeSellability` operation, route, response shape, required
fields, statuses, and error list also stay as today (36.6).

### 36.5 Per-flow diagram

One read operation, one route, two branches — the happy aggregate path,
the sold-out single-room path, and the block refusal:

```mermaid
flowchart TD
    A[POST /v1/rooms/CheckRoomTypeSellability  server.ts:193-196] --> B{roomNumber supplied}
    B -- no, aggregate --> C[Rooms of the type and block-covered numbers for the range  store.ts:404-414, pgstore.ts:387-408]
    C --> D[sellableCount counts the rooms that are block-free and whose state is neither out-of-order nor occupied, once each  store.ts:420-422 new, pgstore.ts:387-398 new]
    D --> E[200 totalCount N, sellableCount, blockedRooms unchanged  store.ts:415-424, pgstore.ts:409-416]
    E --> K[Desk availability figure, the booking ceiling stays totalCount minus len blockedRooms  ADR-0006 D2, availability client.go:44-53]
    B -- yes, single room --> F{Room covered by a block for the range?}
    F -- yes --> G[422 STATE_ILLEGAL naming the room, block dates and reason  store.ts:381-391, pgstore.ts:360-374]
    G --> G1[RoomsView renders the covering-block note  RoomsView.vue:549-593]
    F -- no --> H{Room state in the non-sellable set?}
    H -- out-of-order or occupied --> I[200 totalCount 1, sellableCount 0, blockedRooms empty  store.ts:395-402 new, pgstore.ts:376-385 new]
    I --> I1[Book confirm refuses with desk.book.refused_soldout, no reservation created  BookView.vue:1004-1011]
    H -- vacant-dirty, vacant-clean, or vacant-inspected --> J[200 totalCount 1, sellableCount 1, as today  store.ts:395-402, pgstore.ts:376-385]
```

Edge trace:

- A–B: one route answers both branches
  (`services/rooms/src/server.ts:193-196`); the type and both dates
  resolve first, and a reversed range refuses `VALIDATION_FAILED`
  (`src/store.ts:376-378`; `src/pgstore.ts:355-357`).
- B–C–D–E: the aggregate branch keeps `ofType` and `blockedRooms`
  (`src/store.ts:404-414`; `src/pgstore.ts:387-408`) and replaces the
  subtraction with one block-free-and-sellable-state predicate
  (`:420-422` new; `:387-398` new), so `totalCount` and `blockedRooms`
  are byte-identical to today while `sellableCount` can only fall
  (`src/store.ts:415-424`; `src/pgstore.ts:409-416`).
- E–K: the number the desk reads; the guard reads the other two fields,
  so the ceiling does not move (36.4).
- B–F–G: the block test runs first in both stores
  (`src/store.ts:381-391`; `src/pgstore.ts:360-374`) and keeps its
  `STATE_ILLEGAL` shape and its `RoomsView` consumer
  (`app/src/views/RoomsView.vue:549-593`).
- F–H–I: after a block-free check, a non-sellable state answers 200 with
  `sellableCount: 0` (`src/store.ts:395-402` new; `src/pgstore.ts:376-385`
  new), and the Book confirm's existing sold-out refusal is what refuses
  the booking (`app/src/views/BookView.vue:977-1011`); a booking that
  loses the last-room race is refused through the same sentence on
  `CONFLICT` (`:1110-1117`).
- H–J: a block-free vacant room of any vacant state answers
  `sellableCount: 1` exactly as today, so the dirty-room control (`S4`)
  stays green.

Failure/rollback path: a covering block still refuses before any state
test, so a blocked room's answer and the desk block note do not change.
An unknown type or room still refuses `NOT_FOUND`
(`src/store.ts:239-252`), a reversed range `VALIDATION_FAILED` before
either branch runs, and a type with no rooms answers `0`/`0`. The read
mutates no row, emits no event, and holds no lock across another module,
so a refusal writes nothing. Rollback is the single implementation PR:
removing the predicate and the single-room state test returns the
block-only arithmetic with no migration, backfill, or data repair in
either direction, because no stored row changes shape.

### 36.6 Contract edit and verification plan

One prose line moves: `sellableCount`'s description in
`contracts/http/CheckRoomTypeSellability.json` becomes "Rooms of the
type with no overlapping out-of-order block and a sellable recorded
state (not `out-of-order` or `occupied`)." The `traces` list gains this
section and BR-67 beside the existing LLD pointers. The operation name,
route, auth, request properties, response properties and their types,
required lists, statuses, and error list are unchanged, so the contract
stays backward-compatible, every fixture keeps naming a known operation,
and no catalogue key, UI contract section, schema, or migration is
involved.

Verification (commands from `docs/architecture/services/rooms.md`
section 7 and the repo root):

- `services/rooms`: `npm run build`, `npm test`, `npm run lint` — the new
  state guards (`S1`..`S8` in requirements section 37.5) plus the existing
  sellability and block guards. The Postgres guards run when `TEST_PG_URL`
  is set and skip otherwise; the in-memory twin carries the same
  assertions.
- Repo root: `script/contract-check.sh` (every JSON file parses and every
  fixture resolves to a known operation), `script/markdown-link-check.sh`,
  and `script/catalogue-coverage-check.sh` (no key moved).
- Diff gate (`S9`): no change under `services/reservations/`, and no new
  field, status, error token, migration, or desk assertion.

### 36.7 Residual risks and re-tier trigger

- **Under-counting if the state list is wrong.** Excluding a state the
  hotel can sell refuses real availability; R-22 records the direction.
  The mitigation is structural: exactly two names, every vacant state
  sellable, and the `S4` control guard that asserts each vacant state
  counts.
- **`occupied` is not date-aware.** A room whose guest departs before the
  stay's arrival date still reads unsellable for that later range. This
  is deliberately the conservative side of the trade and is a named
  follow-up (date-aware treatment needs a departure read from
  Stay/Reservations), not decided here.
- **The desk figure and the guard ceiling can differ.** After this change
  `sellableCount` can be lower than `totalCount - len(blockedRooms)`
  (R-OVB-3). The guard's number is the ceiling on held units and the
  desk's is a pointer for staff; making the guard consume `sellableCount`
  is a separate decision, not this change.
- **The two stores can drift.** The in-memory predicate and the SQL
  predicate name the same two states; the `S5` guard is what keeps them
  equal for the same recorded state.
- **Re-tier trigger.** Changing the non-sellable list beyond those two
  names, making the state treatment date-aware, using `sellableCount` as
  the booking ceiling (a T3 change with an ADR like ADR-0006), or adding
  a field, status, or error token to the read is a new decision, not this
  delta. Adding, removing, or renaming a room state is already T3 work
  outside this issue.

### 36.8 Maintain-with-code

The implementation adds the two-name set beside `ROOM_STATES`, applies
the predicate in both branches of both stores, answers
`sellableCount: 0` on the single-room branch after the block check,
creates the guards of 36.6, and refreshes this section's line pins plus
the sellability edges of `docs/architecture/services/rooms.md` sections 3
and 4 to the as-built `file:line` at the merged head (`qa-lead` re-pins
its traceability rows). `dev-peer-review` treats these as findings the
same as any drifted spec: a state test placed before the block test, a
subtraction over two lists instead of one predicate, a state-derived
entry in `blockedRooms`, a moving `totalCount`, a single-room refusal
instead of the 200 envelope, an open-ended non-sellable rule, the state
list becoming configuration, Reservations consuming `sellableCount`, or
a stale pin.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-1234

## 37. Rates refuses malformed restriction and availability input (Refs #633)

Tier **T2 confirmed**: four existing operations gain a refusal (and one
read stops answering a caller value) where they previously coerced,
trusted, or stored something they could not honour. No operation, route,
request or response field, status, envelope token, schema table,
lifecycle state, desk surface, label, or print rule is added or removed,
so no ADR and no T3 record: the change narrows an existing input surface.
Product done-conditions are `docs/product/acceptance-criteria.md`
[section 30](../product/acceptance-criteria.md) (`AC-RTE-6`..`AC-RTE-10`)
with D-42 in `docs/project/decision-log.md`
[the decision log](../project/decision-log.md) and R-23 in
`docs/project/risk-register.md` [the risk register](../project/risk-register.md);
FR/NFR wording and business rule BR-68 are the `business-analyst` handoff
(`docs/requirements/mvp-requirements.md` [section 38](../requirements/mvp-requirements.md),
`docs/requirements/business-rules.md` [BR-68](../requirements/business-rules.md));
guard traceability is the `qa-lead` handoff
(`docs/testing/traceability-matrix.md` [section 30](../testing/traceability-matrix.md));
the release note and rollback pointer are the `release-manager` handoff,
and implementation is the `dev` handoff. This section records only the
architect-owned delta: where each check sits (37.1), the availability
count and its precedence (37.2), the quote overflow guard (37.3), the
per-flow diagrams (37.4), the contract edits and verification plan
(37.5), the residual risks with the re-tier trigger (37.6), and the
maintain-with-code rule (37.7).

As found (audit findings T1–T3, at this spec head):

- **The restriction flag is coerced, never checked.** The handler reads
  `closed, _ := body["closedToArrival"].(bool)`
  (`services/rates/internal/handler/handler.go:234`) and hands the result
  to the store (`:235`), which appends it as sent
  (`services/rates/internal/store/store.go:210`,
  `services/rates/internal/store/postgres.go:168`). `CheckRestrictions`
  refuses only a stored `true` (`store.go:320-322`), so a window written
  through a JSON `"true"`, `1`, `"yes"`, or `null` stores `false` and
  never applies, and nothing says so.
- **A restriction binds to any `roomTypeId` string.** The handler checks
  presence only (`handler.go:209-213`); the in-memory store appends the
  row verbatim (`store.go:198-214`) while Postgres relies on the column
  type and surfaces the driver's `22P02` answer as `VALIDATION_FAILED`
  naming `roomTypeId` (`postgres.go:170-172`), so the two stores already
  disagree, and a well-formed UUID no price row mentions is accepted by
  both and creates a window that matches nothing.
- **The availability count is whatever the caller sent.** The handler
  shape-checks `totalUnits` (`handler.go:315-322`) and the store takes it
  as the answer (`store.go:347-355`; `postgres.go:380-393`), searching
  the plans only when the field is absent. The unknown-type answer
  differs by the field's presence: `NOT_FOUND` when absent
  (`store.go:364-366`; `postgres.go:402-404`), `VALIDATION_FAILED`
  `rates.validation.no_inventory` when present (`store.go:367-369`;
  `postgres.go:405-407`).
- **The quote arithmetic is unchecked.** `quoted.TotalMinor +=
  price.PriceMinor` (`store.go:274`), the percent multiplication
  (`:284`), and the amount subtraction (`:286-289`) carry no guard; the
  Postgres twin is the same (`postgres.go:289`, `:303`, `:305-308`).
  Stored prices are any `int64` at or above zero (`store.go:180-183`;
  `postgres.go:116-119`; `CHECK (price_minor >= 0)` at
  `services/rates/migrations/000002_schema.up.sql:35`), and the
  730-night cap bounds the number of nights, not their amount
  (`store.go:254`).
- **Rate-plan text is unbounded and untyped.** `name` is required and
  non-empty with no length, `description` is coerced to the empty string
  when it is not a string (`handler.go:158-163`), and neither store nor
  schema bounds either (`store.go:162-176`; `postgres.go:83-113`;
  `000002_schema.up.sql:19-20`, `name TEXT`, `description TEXT`).

Two merged decisions stand and this delta does not reopen them. The
reservation ceiling is still `totalCount - len(blockedRooms)` derived
from the Rooms sellability read (ADR-0006 D2; `AC-OVB-1`; LLD
[section 26](lld.md#26-server-side-reservation-availability-refs-631)),
and the desk figure the room-state accounting lowered is a separate
number (LLD [section 36](lld.md#36-room-state-counts-in-sellability-refs-636)):
making `totalUnits` inert neither raises nor lowers the ceiling, and no
Reservations client, fixture, or guard is edited. The
frozen price basis is still the Rates quote (`AC-PRC-1`/`AC-PRC-2`;
ADR-0007; LLD [section 25](lld.md#25-server-side-reservation-price-authority-refs-632)):
the overflow guard refuses a total the service cannot represent instead
of serving one the consumer would freeze as the money the guest is
charged, and it adds no ceiling on stored prices.

### 37.1 Where each check sits: the value check in the handler, the state checks in both stores

- **The boolean check replaces the coercion in place**
  (`handler.go:290-299`). The handler is the only layer that sees the raw
  JSON value, and the store signature already takes a Go `bool`
  (`store.go:311`; `postgres.go:159`), so no store method can receive an
  untyped value; keeping the check at the read site also keeps every
  existing field check in today's order (required `roomTypeId`,
  `dateFrom`, `dateTo`, then `minStay` at `handler.go:264-289`).
  "Present" is the two-value map read (`raw, present :=
  body["closedToArrival"]`), never a `nil` test: a JSON `null` decodes to
  an untyped nil and is refused like `"true"` or `1`, while only an
  omitted key keeps the contract default `false` (FR-RTE-6). The refusal
  uses the shared constructor (`store.go:31-33`) with `details.field`
  `closedToArrival` and one canonical sentence in the
  `{field} must be …` family beside `error.validation.must_be_uuid`
  (`messages/en.json:27` in the repo-root catalogue), added
  byte-identically to the eight runtime mirrors and at parity in
  `messages/vi.json` (`NFR-I18N-1`).
- **The room-type shape and priced-type checks live in each store, after
  the existing date checks and before the write.** The priced test needs
  store state, and the shape answer must equal the one Postgres already
  gives through the driver's `22P02` mapping (`postgres.go:177-181`), so
  the in-memory store gains that refusal rather than the handler gaining
  a rule the Postgres store could contradict. Both checks run after the
  date and range refusals (`store.go:312-320`; `postgres.go:160-168`)
  and before the append or insert (`store.go:330`; `postgres.go:187-197`),
  so a refused restriction stores no row and emits no
  `restriction-changed` event (`store.go:331`; `postgres.go:198`).
  - **One "priced" helper per store.** In memory, a scan of `s.prices`
    for the type — the same loop today's `known` test runs
    (`store.go:337-344`); in Postgres, the existing indexed
    `SELECT count(*) … WHERE room_type_id = $1` (`postgres.go:177`).
    "Priced" means a rate-price row, never a plan `defaultUnits`
    (`BR-44`), so a plan that carries an inventory default but no price
    does not satisfy the check.
  - **`NOT_FOUND` reuses today's sentence and details.** The constructor
    at `store.go:35-37` with `rates.notfound.room_type`
    (`messages/en.json:161`) and `details {"roomTypeId": …}`; the
    malformed shape reuses `error.validation.must_be_uuid`
    (`messages/en.json:27`), so only the boolean sentence is new for
    this operation.
- **The plan text checks sit at both entry points, because there are
  two.** The handler checks the JSON type and the bound where each field
  is read — `name` immediately after its required check
  (`handler.go:179-199`) and `description` in place of the coercion
  (`:200-210`) — and both stores re-check the same two code constants on
  write. That is the one interface change in this delta:
  `UpsertRatePlan` returned `*RatePlan` and could not refuse; it now
  returns `(*RatePlan, *OpError)` in the interface and in both
  implementations (`store.go:243`, `:270`, `postgres.go:84`), and the
  handler propagates the refusal (`handler.go:226-230`). The
  store-side check is not redundant: the Postgres guards call the store
  directly, so a handler-only rule would leave the second entry point
  open.
  - **Bounds are code constants counted in code points.** 64 for `name`
    and 2 000 for `description`, counted on the value as stored
    (`utf8.RuneCountInString`), never configuration; a refused write
    stores, overwrites, and truncates nothing. The two catalogue
    sentences carry the bound through `{max}` in the existing
    `… must be at most {max} characters.` shape
    (`messages/en.json:216` is the same family).
  - **Ordering note.** The new `name` check runs before `defaultUnits` is
    read (`handler.go:215-225`), so a plan request that is wrong in both
    fields now receives the name refusal. Requirements section 38.6
    forbids any guard from depending on cross-field refusal precedence,
    and none does: each guard sends exactly one invalid field.
- **Refusal precedence overall is unchanged.** The boolean check
  replaces line `handler.go:290` in place, so every refusal that existed
  above it still answers first; the store-side checks sit below every
  existing store refusal. No new cross-field ordering is introduced.

### 37.2 The availability count is the plan default, and `totalUnits` never reaches the store

The decision the issue asked for is the stricter of its two options:
`totalUnits` is accepted and shape-checked and is never honoured — not
"only when no plan default exists". The precedence rule is therefore
unconditional, which is what makes it testable:

1. The handler keeps today's shape check unchanged
   (`handler.go:379-387`, sentence `rates.validation.total_units`,
   `messages/en.json:151`): a present value that is not an integer at or
   above zero refuses `VALIDATION_FAILED` naming `totalUnits` before the
   store is called (`:388`).
2. The store ignores the value structurally: the parameter leaves
   `Repository.CheckSellableCount` (`store.go:251`) and both
   implementations (`store.go:477`; `postgres.go:405`), and the handler
   drops it after validating it. Keeping the parameter and not reading it
   would leave the hole one edit away; a value that cannot reach the
   store cannot be honoured.
3. The count is the first plan in name order that prices the type and
   carries a `defaultUnits` (`store.go:495-500` over `sortedPlans`
   `store.go:542-549`; `postgres.go:432-438` over the name-sorted plan
   load), else `0` for a priced type (`store.go:494`;
   `postgres.go:427`). That scan is now the only path.
4. An unknown type answers one thing whichever way the field is sent:
   404 `NOT_FOUND` naming the type (`store.go:491-493`;
   `postgres.go:424-426`). The removed second branch — 400
   `rates.validation.no_inventory` when the field was present — was what
   made the two stores disagree. That catalogue key stays
   (`messages/en.json:157`) with no call site: the coverage gate asserts
   call site to key, not key to call site, and deleting a key is a copy
   decision of its own.

The response shape, the per-date list, and the date-order refusal are
untouched (`handler.go:391-397`; `store.go:486-488`;
`postgres.go:414-416`). The booking ceiling is not read here at all
(37, intro): the field was already advisory in application terms — no
application calls this operation, and the two e2e scripts that do
(`script/e2e-desk-loop.sh:290`, `script/e2e-perf-check.sh:179`) assert
status only.

### 37.3 An unrepresentable quote refuses; it never wraps

- **One helper set in the package, used by both stores.** `store.go` and
  `postgres.go` are one Go package with two `Repository`
  implementations, so three small package-level helpers beside the error
  constructors (`store.go:31-41`) — a checked add, multiply, and
  subtract — keep the two quote bodies on one rule instead of two
  hand-written comparisons (`store.go:403-431`;
  `postgres.go:312-341`). Operands are non-negative by construction:
  prices are checked at write (`store.go:291-293`;
  `postgres.go:124-126`) and the schema holds
  `CHECK (price_minor >= 0)` (`000002_schema.up.sql:35`), and the
  discount percent is capped at 100 (`store.go:354`), so the percent
  factor is 0..100.
- **Which steps can actually leave the range.** The nightly sum over at
  most 730 arbitrary non-negative prices can overflow. The percent
  multiplication overflows once the running total exceeds
  `MaxInt64/100`, which is reachable with a valid sum. The amount
  subtraction cannot leave `int64` while both operands are non-negative
  (`total - value ≥ -MaxInt64`), so its guard is defensive: it must not
  change today's clamp at zero (`store.go:429-431`;
  `postgres.go:341-343`) and exists so that a later sign change cannot
  silently reopen the hole. A guard on all three steps is what FR-RTE-9
  names, and a guard that is reachable only in principle is still
  cheaper than an unreviewed hole.
- **The refusal.** `stateIllegal` (`store.go:39-41`) with
  `details {"roomTypeId": …, "reason": "total_overflow"}` and one new
  canonical sentence; `reason` joins the two #589 values
  (`no_rate_price` at `store.go:401` / `postgres.go:307`, `no_rate_plan`
  at `store.go:528`) in the same `details` slot the desk already reads.
  Both quote bodies return `nil, err` before an unrepresentable value can
  leave, so no total and no partial nights list are served — the method
  shape already carries that, because the `Quote` value is returned only
  on success.
- **Why `STATE_ILLEGAL`, and why not widening.** The token is already
  registered and already means "a recorded state makes this request
  impossible" in this service (`store.go:39`); the request is
  well-formed, so `VALIDATION_FAILED` would blame the caller, and
  `INTERNAL_ERROR` would call legitimate stored data a fault. No enum
  edit (`contracts/errors/envelope.json`). Widening is not an option
  either: `totalMinor` is a JSON integer and an `int64` in both stores,
  and the consumer freezes it as the price basis (#632), so a refusal is
  the only answer that preserves the money.
- **Non-overflowing arithmetic is byte-identical.** Same truncated
  integer percent result (`store.go:422`), same clamp at zero
  (`:429-431`), same 730-night cap (`:384`), same details on the #589
  refusals. The guard adds no write, lock, transaction, or configuration,
  and it sets no ceiling on a stored price: a stored price above the
  guard's range is legitimate data that refuses quotes for its type until
  it is corrected (R-23).

### 37.4 Per-flow implementation diagrams

Four outcomes on four operations: the accepted input, the refused input,
the unrepresentable quote, and the unknown type. First the two write and
read paths:

```mermaid
flowchart TD
    A[UpsertRestriction  handler.go:263-306] --> B{closedToArrival present}
    B -- present, not a JSON boolean --> R1[400 VALIDATION_FAILED, details.field closedToArrival, must_be_boolean  handler.go:290-299]
    B -- true, false, or omitted --> C{roomTypeId a UUID}
    C -- no --> R2[400 VALIDATION_FAILED, details.field roomTypeId, must_be_uuid  store.go:321-323, postgres.go:177-181]
    C -- yes --> D{Any rate price row for the type}
    D -- no --> R3[404 NOT_FOUND, details.roomTypeId, rates.notfound.room_type  store.go:326-328, postgres.go:183-185]
    D -- yes --> E[Append the row and emit restriction-changed  store.go:330-331, postgres.go:188-198]
    E --> F[CheckRestrictions applies the stored window as today  store.go:462-467]
    R1 --> N[Nothing stored, no restriction-changed event, stored set unchanged]
    R2 --> N
    R3 --> N
    G[CheckSellableCount  handler.go:363-398] --> H{totalUnits present and an integer at or above zero}
    H -- no --> R4[400 VALIDATION_FAILED, details.field totalUnits, rates.validation.total_units  handler.go:379-387]
    H -- yes or absent --> I{Any rate price row for the type}
    I -- no --> R5[404 NOT_FOUND naming the type, with or without the field  store.go:491-493, postgres.go:424-426]
    I -- yes --> J[count is the first plan in name order that prices the type and carries defaultUnits, else 0  store.go:495-500, postgres.go:432-438]
    J --> K[200 with today's counts; totalUnits never read  handler.go:391-397]
```

Then the quote and the plan write:

```mermaid
flowchart TD
    A[QuotePrice  handler.go:332-361] --> B[Every night priced, 730-night cap  store.go:384]
    B --> C{Nightly sum inside int64  store.go:403-406, postgres.go:312-316}
    C -- no --> R1[422 STATE_ILLEGAL, details roomTypeId and reason total_overflow, no total, no nights]
    C -- yes --> D{Percent multiplication inside int64  store.go:417-421, postgres.go:330-334}
    D -- no --> R1
    D -- yes --> E{Amount subtraction inside int64, zero clamp unchanged  store.go:423-431, postgres.go:336-341}
    E -- no --> R1
    E -- yes --> F[200 nights and totalMinor byte-identical to today  handler.go:353-360]
    G[UpsertRatePlan  handler.go:178-232] --> H{name a string of at most 64 code points}
    H -- no --> R2[400 VALIDATION_FAILED, details.field name, bound sentence through max  handler.go:178-199 new, both stores new]
    H -- yes --> I{description absent, or a string of at most 2000 code points}
    I -- no --> R2
    I -- yes --> J{defaultUnits absent or a non-negative integer  handler.go:215-225 unchanged}
    J -- no --> R3[400 VALIDATION_FAILED naming defaultUnits, as today]
    J -- yes --> K[Store and emit rate-plan-changed  store.go:283-286, postgres.go:110-119]
    R2 --> N[Nothing stored, overwritten, or truncated]
    R3 --> N
```

Edge trace:

- A–B–R1: the boolean test at the read site (`handler.go:290`) refuses
  in place, so the field never reaches the store as `false`; an omitted
  key still means `false` and `CheckRestrictions` keeps its meaning
  (`store.go:462-467`).
- B–C–R2: the store-side shape check reproduces the `22P02` answer the
  Postgres store already gives (`postgres.go:177-181`), so the two
  stores refuse the same request.
- C–D–R3: "priced" is a rate-price row for the type, in memory
  (`store.go:337-344` helper, reused) and in Postgres
  (`postgres.go:177` query, reused); a plan `defaultUnits` does not
  satisfy it.
- D–E–F: an accepted window is stored and applied exactly as today
  (`store.go:330-331`, `:462-467`; `postgres.go:188-198`, `:379-395`).
- G–H–R4: the handler's existing shape check (`handler.go:379-387`); the
  store no longer receives the value.
- H–I–R5: one unknown-type answer, `NOT_FOUND`, replacing the
  field-presence split (`store.go:491-493`; `postgres.go:424-426`).
- I–J–K: the plan scan that already answers today's absent-field read
  (`store.go:495-500`; `postgres.go:432-438`) becomes the only path, and
  the reply shape is unchanged (`handler.go:391-397`).
- A–C–D–R1 (quote): one checked add in the night loop, one checked
  multiply at the percent step, one checked subtract at the amount step,
  all inside the existing bodies (`store.go:403-431`;
  `postgres.go:312-341`); the refusal is returned before the value leaves
  the method.
- G–H–R2: the new bound checks at `handler.go:178-199` and in both
  stores, with the `UpsertRatePlan` signature carrying the refusal.

Failure/rollback path: every refusal is decided before any write, so a
refused restriction, plan, or quote leaves no row appended, overwritten,
or truncated, no `restriction-changed` or `rate-plan-changed` event, and
no total served. `CheckRestrictions` still applies the windows it
applied before, and `CheckSellableCount` still answers the same counts
for the same priced type. The whole change reverts with the single
implementation PR — the boolean check, the two store checks, the inert
`totalUnits`, the overflow helpers, the two bounds, the catalogue
sentences, and the guards disappear together — and every request the
service accepted before is accepted again, with the coercion and the
unchecked arithmetic returning. No migration, backfill, or data repair
is needed in either direction, because no stored value is rewritten.

### 37.5 Contract edits and verification plan

Three contract files carry the change, and no code token moves:

- `contracts/http/CheckSellableCount.json`: the `totalUnits`
  description becomes advisory-only ("Shape-checked when present; never
  sets the answer — the count is the plan `defaultUnits` for the type,
  else 0"), the `NOT_FOUND` line drops the "and no plan default"
  qualifier so it names a missing rate-price row only, and `traces` gains
  this section, FR-RTE-8, and BR-68.
- `contracts/http/UpsertRestriction.json`: a `NOT_FOUND` (404) error
  entry for a room type no rate-price row mentions, the
  `VALIDATION_FAILED` when-line gains the non-boolean `closedToArrival`
  and the malformed `roomTypeId`, and `traces` gains this section,
  FR-RTE-6, FR-RTE-7, and BR-68.
- `contracts/http/QuotePrice.json`: a `STATE_ILLEGAL` (422) error entry
  with `details.reason` `total_overflow`, one sentence on the `totalMinor`
  description stating that a total outside the `int64` range is refused
  rather than served, and `traces` gains this section, FR-RTE-9, and
  BR-68.
- **Not edited, deliberately.** `contracts/errors/envelope.json` gains no
  token (all three codes exist). `contracts/http/UpsertRatePlan.json`
  gains no `maxLength` and no other schema keyword: the two bounds are
  code constants, and putting them in the schema would make the contract
  the enforcement point and drift from the code rule (requirements
  section 38.2). No field, required list, response property, or status
  changes in any contract, so every fixture still resolves to a known
  operation and the surface stays backward-compatible.

Verification (commands from `docs/architecture/services/rates.md`
section 7 and the repo root):

- `services/rates`: `go build ./...`, `go test ./...`, `go vet ./...`,
  `gofmt -l .` (must print nothing) — the new refusal guards in
  `internal/handler/handler_test.go` and `internal/store/store_test.go`,
  plus the Postgres twins in `internal/store/postgres_test.go`, which run
  when `TEST_PG_URL` is set and skip otherwise. The existing quote and
  restriction guards must stay green byte-identically.
- Repo root: `script/contract-check.sh` (every contract JSON parses and
  every fixture resolves), `script/markdown-link-check.sh`,
  `script/catalogue-coverage-check.sh` (new sentences present in both
  locales and in every runtime mirror), and
  `script/harness-conventions-check.sh`.
- Diff gate: no change under `services/reservations/` or `app/`, no
  migration under `services/rates/migrations/`, no new envelope token,
  and no new required request or response field.

### 37.6 Residual risks and re-tier trigger

- **Over-refusal on a fresh type.** A restriction for a room type no plan
  prices yet is refused `NOT_FOUND`, where before it was stored and did
  nothing. That is the intended direction — a window that matches nothing
  is worse than a refusal — but it makes the price setup a precondition
  for a restriction, and the message names the type so the operator can
  act. R-23 records the direction.
- **A client that trusted `totalUnits` now sees the plan default.** The
  number it reads changes. No application calls the operation, and the
  two scripts that do assert status only, so no desk decision moves; an
  external integrator would see the change, which single-property
  deployment bounds.
- **A stored price above the guard's range refuses quotes for its type.**
  There is no write-time ceiling by decision, so a price near `int64` max
  is accepted on write and refuses every quote for that type until it is
  corrected. Accepted over a wrapped total; a stored-price ceiling is a
  separate decision.
- **A previously "working" wrapped total becomes a refusal.** A quote
  that wrapped to a small positive number could be frozen by #632 as a
  price basis; it is now refused. The desk's existing plain
  request-failed sentence renders it, and no code changes for that.
- **`rates.validation.no_inventory` loses its call site.** It stays in
  the catalogue; deleting a message key is a copy change of its own.
- **Two stored values keep their old meaning.** A restriction stored with
  a coerced `false` is not re-read or rewritten, so the manager must
  re-save it with a real boolean; a price above the guard's range stays
  as stored. Both are named in R-23 and neither is migrated here.
- **A Postgres plan-write fault was out of #633's scope.** At the #633
  head the Postgres plan upsert returned the request-shaped plan and no
  refusal when the driver failed (`postgres.go:104-110`). Adding a
  store-side return value makes that branch visible, but turning it into
  `storeFailure()` is a behaviour change #633 does not name, so it stayed
  out of #633 and is a separate issue (#767), now decided in
  [section 40](#40-a-failed-rates-rate-plan-write-is-refused-never-reported-as-success-refs-767);
  a reviewer must not accept it silently inside this change.
- **Re-tier trigger.** Removing `totalUnits` from the contract, requiring
  it, or changing its shape is a contract change; adding a write-time
  price ceiling or migrating stored prices or restrictions is a data
  change; adding a new envelope token, changing the `total_overflow`
  reason value, applying the same shape check to `UpsertRatePrice`,
  making any of the five rules configuration, or letting a store read
  `totalUnits` again is a new decision, not this delta.

### 37.7 Maintain-with-code

The implementation adds the boolean check at the read site, the
shape-and-price check in both stores, the inert `totalUnits` (parameter
dropped, scan unconditional, one `NOT_FOUND`), the checked add, multiply,
and subtract helpers used by both quote bodies, the two plan bounds with
the `UpsertRatePlan` signature carrying its refusal, and the catalogue
sentences in both locales and every runtime mirror; it creates the guards
of 37.5 and refreshes this section's line pins plus the #633 edges of
`docs/architecture/services/rates.md` sections 3 and 4 and its error-
mapping rows in section 6 to the as-built `file:line` at the merged head
(`qa-lead` re-pins its traceability rows). `dev-peer-review` treats these
as findings the same as any drifted spec: a `closedToArrival` coercion
left behind, a `null` treated as absent, a restriction written before the
shape and price tests, a handler-only priced-type or bound check, a store
that reads `totalUnits` or counts it as the answer, a wrapped or partial
total served, a non-overflowing quote that is not byte-identical, a
`maxLength` or other schema keyword added, a migration, an event emitted
on a refusal, a bound made configuration, or a stale pin.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-1248

## 38. Room and room-type capacity is a whole number of at least 1 (Refs #637)

Tier **T2 confirmed**: two existing operations gain a caller-visible
refusal for a value they used to store, round, or silently drop, and one
reader-visible onboarding sentence changes. No operation, route, request
or response field, status, envelope token, schema table, lifecycle
state, desk control, migration, or print rule is added or removed, so no
ADR and no T3 record: the change narrows an input surface inside two
writes the service already serves. Product done-conditions are
`docs/product/acceptance-criteria.md`
[section 31](../product/acceptance-criteria.md) (`AC-CAP-1`..`AC-CAP-4`)
with D-43 in `docs/project/decision-log.md`
[the decision log](../project/decision-log.md) and R-24 in
`docs/project/risk-register.md` [the risk register](../project/risk-register.md);
FR/NFR wording, BR-69, and the data-dictionary capacity entry are the
`business-analyst` handoff (`docs/requirements/mvp-requirements.md`
[section 39](../requirements/mvp-requirements.md),
`docs/requirements/business-rules.md` [BR-69](../requirements/business-rules.md));
guard traceability is the `qa-lead` handoff
(`docs/testing/traceability-matrix.md` section 31); the release note and
rollback pointer are the `release-manager` handoff, and implementation
is the `dev` handoff. This section records only the architect-owned
delta: where the rule sits (38.1), the field rule and its value classes
(38.2), the refusal contract with the nothing-written/no-event proof
(38.3), the per-flow diagrams (38.4), the contract edits and
verification plan (38.5), the residual risks with the re-tier trigger
(38.6), and the maintain-with-code rule (38.7).

Rescope note (the issue's two other audit findings are not this
delta). The release half (M2) is dropped: `ReleaseRoom`'s explicit
`toState` is the specified compensating-release path under #647 — an
assignment aborted before any stay exists releases its room to
`vacant-inspected`, a step `UpdateRoomState`'s `ALLOWED_TRANSITIONS`
deliberately cannot express (`docs/architecture/state-machine.md`
section 2.1; `FR-REA-1`, `FR-REA-3`) — so this section does not touch
`releaseRoom`, its accepted targets, or the transition table, and the
`vacant-clean`/`out-of-order` release-target narrowing stays its own
contract-tightening issue. The `features` bound is dropped as well: no
product or business rule bounds the object (`additionalProperties: true`
in both manifests), so a concrete bound is a product/business wording
decision first and gets its own issue (#774), with the 65 536-byte body
ceiling (#630) staying its only bound.

Supersede note (Refs #774, LLD section 42): the `features` exclusion in
the paragraph above is superseded for `features` by
[section 42](#42-room-and-room-type-features-carry-a-declared-object-bound-refs-774).
The owner picked option B on 2026-12-15: a present `features` on
`UpsertRoom` or `UpsertRoomType` is one plain object within the #640
shape, and every other present value is refused `VALIDATION_FAILED`
naming `features` with nothing written; an omitted `features` keeps
create-`{}`/update-keeps meaning and stored objects are never
re-validated. The original sentence stays as the history of the #637
decision; the release-target exclusion beside it is untouched.

As found (at this spec head, read-only):

- **The check is a type assertion, not a rule.** `upsertRoomType` keeps
  the capacity only when it is a `number`
  (`services/rooms/src/store.ts:248`) and `upsertRoom` does the same
  (`:279`); the Postgres twins repeat the assertion
  (`services/rooms/src/pgstore.ts:146`, `:207`). So `0`, `-1`, `2.5`,
  `Infinity`, and `NaN` all pass in both stores. `NaN` only arrives
  through a direct store call (JSON cannot carry it), but `JSON.parse`
  turns `1e999` into `Infinity`, so the HTTP surface reaches a
  non-finite value too (`services/rooms/src/server.ts:25-73`, with
  `JSON.parse` at `:63`).
- **Each store then does something different with an unusable value.**
  The in-memory store saves it verbatim (`store.ts:248`, `:279`); the
  Postgres store writes it into an `INT` column with no `CHECK`
  (`services/rooms/migrations/002_schema.sql:20`, `:38`), so a negative
  or zero is stored, `2.5` is rounded by the assignment cast
  (`pgstore.ts:166-168`, `:220-222`), and `Infinity` fails the driver
  and surfaces through the catch-all as `INTERNAL_ERROR` 500
  (`server.ts:91-100`) instead of a refusal.
- **A present non-number is silently answered as "no change".** A
  `capacity` of `"2"`, `null`, `true`, or `[2]` fails the `typeof` test
  and falls through to the stored value (`store.ts:248`, `:279`; the
  Postgres type merge keeps `capacity ?? current.capacity` at
  `pgstore.ts:160`, the room update uses `COALESCE($5, capacity)` at
  `:221`, and a create binds `null` at `:185` for a type and `:255` for
  a room), so the caller's unusable value is reported as success with
  the old or null capacity.
- **The contracts and the LLD already declare the rule.** `capacity` is
  `{"type": "integer", "minimum": 1}` in
  `contracts/http/UpsertRoom.json:19` and
  `contracts/http/UpsertRoomType.json:16`, and this LLD already lists
  `VALIDATION_FAILED` for both operations (section 3, the operation
  table). What the service answers today is the assertion's outcome, and
  each manifest's `VALIDATION_FAILED` `when` line names only the
  missing-required-field case, so the manifest understates its own
  declared field rule — the edit 38.5 closes.
- **No desk surface offers an unusable value, except one.**
  `ManageView` refuses anything outside its `1..20` form range before it
  sends (`app/src/views/ManageView.vue:1071-1085`, `:1300-1309`), and
  the fixtures, the e2e scripts, and the deployment set send whole
  numbers (`services/rooms/contract-tests/UpsertRoom.json`,
  `UpsertRoomType.json`; `script/e2e-desk-loop.sh:271`;
  `deploy/config/hotel.example.json:23-25`). The exception is the
  onboarding wizard, whose capacity rule accepts any run of digits —
  `0` included (`app/src/views/OnboardingView.vue:857-864`) — and posts
  `Number(...)` of it (`:915-917`), so a manager who types `0` there
  would newly meet a server refusal.
- **No guard drives an unusable capacity.** The Rooms suites send whole
  capacities only (`services/rooms/src/server.test.ts:268-303`,
  `:355-368`; `services/rooms/src/pgstore.test.ts:25-31`, `:232`), so
  today's suite cannot tell a refusal from a value silently kept or
  dropped; the guards `C1`..`C5` in requirements section 39.5 are the
  `dev` handoff and do not exist yet.

### 38.1 Where the rule sits: one exported check beside `requireString`, called by both stores before any write

As built by the implementation PR (the "as found" list above keeps the
pre-change head it cited; every pin below is the landed `file:line`).

- **One module-level helper in `store.ts`, exported, used by both
  stores.** `requireCapacity(value: unknown): number | null` joins
  `requireDate` and `requireString` (`store.ts:98-128`), throwing one
  `HttpError` and returning the accepted value; `pgstore.ts` imports it
  from `./store.js` exactly as it already imports `requireString`
  (`pgstore.ts:5-27`). Because the two stores call the same function,
  they refuse the same value classes with the same code, field, and
  sentence by construction (AC-CAP-3, FR-CAP-3), and no second copy of
  the rule can drift.
- **Absent and present are distinguished before the helper's value
  test.** `undefined` — the field omitted — returns `null`, which keeps
  today's fallback meaning: the in-memory record takes the existing
  value (`store.ts:267`, `:299`), the Postgres type merge keeps
  `capacity ?? current.capacity` (`pgstore.ts:161`), and the room update
  keeps `COALESCE($5, capacity)` (`:222`). A JSON `null` is *present*
  and is refused: a caller that sends the key with `null` has made a
  mistake, not asked to leave the field alone (requirements 39.1 part
  2).
- **The call sites are the two capacity reads, and nothing else moves.**
  `upsertRoomType` calls it immediately after the existing `name` and
  `actor` checks and before the record is built
  (`store.ts:258-260`; `pgstore.ts:143-145`), and `upsertRoom` calls it
  at its capacity read after the room type resolves
  (`store.ts:286-291`; `pgstore.ts:201-206`), so today's
  `NOT_FOUND` for an unknown room type keeps its precedence and the
  check sits exactly where its field is read — the cross-field
  precedence the requirements leave undecided (section 39.6) does not
  move.
- **In Postgres the check runs before any transaction opens.** Both
  helpers are computed before `this.withTx` (`pgstore.ts:153`, `:213`),
  so a refused request opens no transaction, takes no lock, issues no
  write statement, and reaches neither the `UPDATE`/`INSERT`
  (`:166`, `:183`, `:221`, `:246`) nor the outbox insert
  (`:172-178`, `:188-194`, `:236-242`, `:261-267`). A non-finite value
  therefore stops at the shared check instead of reaching the `INT`
  parameter binding that answers today's 500 (AC-CAP-2, AC-CAP-3).
- **In the in-memory store the check runs before the record is
  built.** The refusal precedes `rooms`/`roomTypes` mutation
  (`store.ts:274-275`, `:308`) and the `emit` call (`:276-282`,
  `:309-315`), so no row object is created, no map entry is replaced,
  and no `room-upserted` event is appended (AC-CAP-2, AC-CAP-3).

### 38.2 The field rule: one accepted value class, five refusal classes

The rule is the contract's own minimum with no ceiling invented
(product 31, `FR-CAP-1`/`FR-CAP-2`):

| `capacity` as received | `requireCapacity` | Answer |
|---|---|---|
| omitted (the key is not in the body) | returns `null` | today's meaning: a create stores none, an update keeps the stored one |
| an integer at or above `1` — `1`, `2`, `21`, and any larger whole value — including `2.0` (which `JSON.parse` already yields as `2`) | returns the value | stored verbatim, read back unchanged; no upper bound added, so the manage form's `1..20` stays a client sanity bound (`AC-MANAGE-3`) |
| zero or negative — `0`, `-1`, `-2147483648` | throws | `VALIDATION_FAILED` 400 |
| fractional — `2.5`, `0.5`, `1e-1` | throws | `VALIDATION_FAILED` 400 |
| non-finite — `Infinity`, `-Infinity`, `NaN`, and `1e999` over HTTP (which `JSON.parse` yields as `Infinity`) | throws | `VALIDATION_FAILED` 400 |
| present but not a JSON number — `"2"`, `null`, `true`, `[2]`, `{}` | throws | `VALIDATION_FAILED` 400 |

The rule is therefore four tests on one value — `typeof value ===
"number"`, `Number.isFinite(value)`, `Number.isInteger(value)`, and
`value >= 1` — evaluated in one place on the numeric value only, with no
string coercion, no `parseInt`, and no rounding. A fractional value is
never rounded into the column, because it no longer reaches the column.

### 38.3 The refusal contract: 400, field named, nothing written, no event, never a 500

- **The envelope.** `HttpError("VALIDATION_FAILED", …)` carries status
  400, the shared `{code, message, details, traceId}` envelope
  (`services/rooms/src/errors.ts`; `docs/technical/error-handling.md`
  section 1), and `details.field: "capacity"`, the same shape the
  existing field refusals already answer (`store.ts:100`, `:107`). The
  handler's `HttpError` branch writes it (`server.ts:91-94`); it never
  reaches the non-`HttpError` catch-all (`:95-101`) that answers
  `INTERNAL_ERROR`, so a value the service can name is never a 500.
- **The sentence.** One new catalogue key `rooms.validation.capacity`
  in the existing `{field} must be …` family
  (`messages/en.json:181`, the `rooms.validation.date_format` shape):
  `"{field} must be a whole number of guests of at least 1."`, called
  with `field: "capacity"`. It is added to the canonical catalogue, to
  all eight byte-identical runtime mirrors, and at parity in
  `messages/vi.json` (`NFR-I18N-1`; `script/catalogue-coverage-check.sh`
  asserts mirrors and parity). The wizard's own sentence reuses the
  existing `desk.onboarding.capacity_invalid` key (`messages/en.json:701`)
  rather than a second key.
- **Nothing written, no event.** Refusal precedes every mutation on both
  paths (38.1), so no row is created, an existing room or type keeps
  every field and its state, and no `room-upserted` outbox row or
  in-memory event exists for the request. The guard asserts the full row
  and the outbox, not only the status (`C2`, `C3` in requirements
  39.5).
- **Same answer from both stores, and the store is not observable.** One
  shared function decides, so status, code, field, and sentence are
  identical whichever store booted; an accepted value is stored verbatim
  by both (AC-CAP-3).
- **No read-time rule.** No migration, `CHECK`, backfill, truncation, or
  read path changes, so a capacity already stored outside the rule — a
  `0`, a negative, a fraction an earlier driver rounded, or a value
  outside the current rule that a driver let through — keeps reading
  exactly as stored (R-24).
  `ListRoomsByState` and `ListRoomTypes` are untouched.

### 38.4 Per-flow diagrams

Server write path — `UpsertRoomType` and `UpsertRoom`, both stores:

```mermaid
flowchart TD
    A[POST UpsertRoomType or UpsertRoom  server.ts:139-159] --> B[Token present and JSON body parsed  server.ts:130-159]
    B --> C[Store method  store.ts:257 or :285, pgstore.ts:142 or :200]
    C --> D[Existing required-field checks: name or number, then actor  store.ts:258-259 or :286-287, pgstore.ts:143-144 or :201-202]
    D --> E{capacity key omitted?}
    E -->|yes| F[Today's meaning: create stores none, update keeps the stored one  store.ts:267 or :299, pgstore.ts:161 or :222]
    E -->|no| G[requireCapacity, one shared exported check  store.ts:118-128]
    G -->|not a number: text, null, true, array, object| R1[400 VALIDATION_FAILED naming capacity  server.ts:91-94]
    G -->|fractional: 2.5| R1
    G -->|non-finite: 1e999 to Infinity, Infinity, NaN| R1
    G -->|integer below 1: 0 or negative| R1
    G -->|integer at least 1: 1, 2, 21| H[Build the record or open the transaction  store.ts:264-275 or :293-308, pgstore.ts:153 or :213]
    H --> I[Write the row verbatim, then emit room-upserted  store.ts:274-282 or :308-315, pgstore.ts:166 or :183, :221 or :246]
    I --> J[200 with today's response fields  server.ts:139-159]
    R1 --> N[Nothing built, written, or emitted; no driver call, so a non-finite value can no longer become a 500]
```

Onboarding wizard — the reader-visible move:

```mermaid
flowchart TD
    A[Step 3 capacity input  OnboardingView.vue:857-867] --> B{Empty, or digits and value at least 1}
    B -->|empty| C[Send no capacity member  OnboardingView.vue:917-920]
    B -->|0, fractional, negative, or non-digits| R[Plain desk.onboarding.capacity_invalid sentence, nothing sent  messages/en.json:701, messages/vi.json:701]
    R --> S[Manager corrects the field on step 3; no UpsertRoomType or UpsertRoom call is made]
    B -->|whole number of at least 1| D[Post the types, then the rooms  OnboardingView.vue:917-920]
    D --> E{Server requireCapacity refuses}
    E -->|no| F[200; the saved capacity reads back unchanged]
    E -->|yes| G[The existing plain failure sentence; no technical code shown]
```

Failure/rollback path: every refusal is decided before any write, so a
refused upsert creates no row, overwrites no field, and emits no
`room-upserted` event; a non-finite value that used to reach the driver
now stops at the shared check instead of answering an `INTERNAL_ERROR`
500. The wizard refuses below `1` in plain words and sends nothing, so
the desk cannot reach the server refusal from its own screens
(`AC-CAP-4`). The whole change reverts with the single implementation
PR — the shared check, its two call sites, the catalogue sentence, the
wizard rule, and the guards disappear together, the type assertion
(`typeof input.capacity === "number"`) and the `0`-accepting wizard
sentence return, and every request the service accepted before is
accepted again. No migration, `CHECK`, backfill, or data repair exists
in either direction, so a capacity already stored outside the rule keeps
reading exactly as stored (R-24).

### 38.5 Contract edits and verification plan

Two manifests carry the change, and no code token moves:

- `contracts/http/UpsertRoom.json`: the `VALIDATION_FAILED` `when` line
  becomes "Missing number, roomType, or actor; or a capacity that is not
  a whole number of at least 1." and `traces` gains this section,
  `FR-CAP-1`..`FR-CAP-4`, and BR-69.
- `contracts/http/UpsertRoomType.json`: the same edit on its
  `VALIDATION_FAILED` line ("Missing name or actor; or a capacity that
  is not a whole number of at least 1.") and the same `traces` addition.
- **Not edited, deliberately.** No error entry and no status is added
  (`VALIDATION_FAILED` 400 already exists for both, and `NOT_FOUND` 404
  for an unknown room type keeps its precedence). No request schema
  keyword changes: `capacity` already declares `"type": "integer",
  "minimum": 1`, and no `maximum` is added, because no validator runs on
  the request path and a ceiling keyword would promise a server rule the
  decision explicitly does not make (api-spec section 2, this section's
  note). No response property moves, so every fixture still resolves and
  the surface stays backward-compatible. `contracts/errors/envelope.json`
  gains no token.
- **`docs/technical/api-spec.md` section 2** gains the capacity note on
  the `RoomInventoryService` row: a present `capacity` on `UpsertRoom`
  and `UpsertRoomType` is a whole number of at least 1 stored as sent
  with no ceiling added, every other present value refused
  `VALIDATION_FAILED` naming `capacity` with nothing written, and an
  omitted value keeping today's create-none/update-keeps meaning.

Verification (commands from `docs/architecture/services/rooms.md`
section 7 and the repo root):

- `services/rooms`: `npm ci`, `npm run build`, `npm test`,
  `npm run lint` — the new guards `C1`..`C4` in `src/server.test.ts` and
  `src/pgstore.test.ts` (the Postgres twins run when `TEST_PG_URL` is
  set and skip otherwise), with the existing sellability, state,
  release, block, and audit guards green byte-identically.
- `app/`: `npm run build`, `npm test`, `npm run lint` — guard `C5` in
  `app/src/views/OnboardingView.test.ts` (the wizard refuses `0`,
  fractional, negative, and non-digits in both locales and sends no
  request; an empty field sends no `capacity`), with the manage-screen
  `1..20` guards unchanged.
- Repo root: `script/contract-check.sh` (every manifest parses and every
  fixture resolves), `script/markdown-link-check.sh` (every link and
  anchor in this section resolves), `script/catalogue-coverage-check.sh`
  (the new key and the updated wizard sentence in both locales and all
  eight mirrors), and `script/harness-conventions-check.sh`.
- Diff gate: no change under `services/rooms/migrations/`, no new
  envelope token, no request or response property moved, no
  `ReleaseRoom`/`ALLOWED_TRANSITIONS`/state-machine edit, no `features`
  bound, and no upper capacity bound.

### 38.6 Residual risks and re-tier trigger

- **A contract-admitted value above the Postgres `INT` range still ends
  in a 500.** The decided rule has no upper bound (product 31), while
  `capacity` is an `INT` column (`services/rooms/migrations/002_schema.sql:20`,
  `:38`, 32-bit) and no migration is in scope. A whole capacity such as
  `3000000000` passes `requireCapacity`, the in-memory store keeps it,
  and Postgres answers a driver range error that surfaces as
  `INTERNAL_ERROR` 500. This is a pre-existing storage ceiling, not a
  refusal the change introduces; it is named in R-24 and a fix is its
  own decision — either a declared server maximum (a product rule) or a
  `BIGINT` migration (a data change), not something an implementation PR
  may invent. No guard in this change may assert that such a value is
  refused.
- **Values already stored outside the rule keep their value.** A stored
  `0`, negative, or rounded fraction is neither rewritten nor repaired
  and keeps reading as today; a manager corrects it by re-saving the
  room or type, which now carries a valid capacity. R-24 records the
  direction.
- **The wizard is the only desk surface that newly refuses a value.**
  Every other desk path already sends whole numbers at or above `1`; the
  wizard's sentence ships in the same release bundle, so no desk action
  that works today starts failing without the copy that explains it.
- **`1e999` becomes a named refusal instead of a 500** — the intended
  direction, but a caller that used to receive `INTERNAL_ERROR` now
  receives `VALIDATION_FAILED` with `details.field`, which is the
  contract's declared answer.
- **Re-tier trigger.** Adding an upper capacity bound, migrating the
  column, adding a `CHECK`, backfilling or truncating stored values, or
  reading/re-validating a stored capacity is a data or product change;
  routing `ReleaseRoom` through `ALLOWED_TRANSITIONS`, narrowing its
  target enum, or bounding `features` is the excluded scope above
  (superseded for `features` by [section 42](#42-room-and-room-type-features-carry-a-declared-object-bound-refs-774),
  Refs #774: bounding `features` is now the decided rule, so an
  implementation that omits the bound is a finding, not an excluded
  scope); adding a new envelope token, a new request or response field,
  or a new catalogue surface outside the two keys named here is a new
  decision, not this delta.

### 38.7 Maintain-with-code

The implementation adds the exported `requireCapacity` helper beside
`requireDate`/`requireString`, calls it at the two capacity reads in
both stores before any record build or transaction, adds
`rooms.validation.capacity` to the canonical catalogue and all eight
runtime mirrors plus its Vietnamese twin, and updates
`desk.onboarding.capacity_invalid` in both locales; it creates the
guards of 38.5 and refreshes this section's line pins plus the #637
edges of `docs/architecture/services/rooms.md` sections 3, 4, and 6 and
its new section 11 diagram to the as-built `file:line` at the merged
head (`qa-lead` re-pins its traceability rows). `dev-peer-review` treats
these as findings the same as any drifted spec: a `typeof`-only capacity
check left in either store, a second copy of the rule, a `null` treated
as absent, a fractional or non-finite value reaching a store, a check
placed after a write or inside the transaction, a refusal that writes a
row or emits `room-upserted`, a 500 for a value the rule names, a
`CHECK`/migration/upper bound invented, a `ReleaseRoom` or
`ALLOWED_TRANSITIONS` edit, a `features` bound (superseded for
`features` by [section 42](#42-room-and-room-type-features-carry-a-declared-object-bound-refs-774),
Refs #774: the `features` bound is now required, so a missing bound or a
second copy of the rule is a finding), or a stale pin.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-1262

## 39. Admin refuses to boot without its per-sale signing key and boot secret (Refs #638)

Tier **T4 confirmed** (recorded by `product-owner` in
`docs/product/acceptance-criteria.md` section 32): a boot-time behaviour
change plus a deployment and environment contract change — one new
per-sale secret, one removed bundle fallback, one explicit dev switch, and
the pre-flight/install/upgrade deltas that keep the gates honest. No new
subsystem, dependency edge, data model, lifecycle state, operation,
contract field, error code, schema, migration, desk surface, control,
catalogue key, or print rule is added or removed, so **no ADR and no T3
record**: the signing key is provisioned the way the two existing
per-sale secrets (`DB_PASSWORD`, `ADMIN_BOOT_SECRET`) already are, the
decision is recorded once in D-44 (`docs/project/decision-log.md`), and
an ADR would duplicate and contradict that record. This section is the
T4 deployment-shaped delta on top of the applicable T2 set. Product
done-conditions are `AC-BOOT-1`..`AC-BOOT-5` with D-44 and R-25; FR
wording, `BR-70`, and the requirements-side per-flow diagram are the
`business-analyst` handoff (`docs/requirements/mvp-requirements.md`
section 40); guard traceability is the `qa-lead` handoff
(`docs/testing/traceability-matrix.md`, the #638 section added by the
sibling QA spec); the deployment, environment, runbook, release-note, and
rollback documents are the `release-manager` handoff; the bundle files,
the boot resolver, and the boot guards are the `dev` handoff. This
section records only the architect-owned delta: where the check sits
(39.1), the mandatory and optional variables with the exact failure
(39.2), the switch and the one denylist (39.3), the three boot diagrams
(39.4), the configuration and verification plan (39.5), the residual
risks with the re-tier trigger (39.6), and maintain-with-code (39.7).

As built at this change (the pre-change fail-open expressions are kept
as history in the release note and D-44, not cited as live pins here):

- **Both store constructors take the signing key as a required
  argument.** `new AdminStore(boot.tokenKey)` stores it at
  `services/admin/src/store.ts:233-234`, and `PostgresAdminStore` at
  `services/admin/src/pgstore.ts:68-73`; neither reads the environment
  and neither carries a fallback literal. The key is load-bearing:
  `signSessionToken` and `verifySessionToken` HMAC with it
  (`services/admin/src/store.ts:79-98`), and every authenticated call verifies through them
  (`services/admin/src/store.ts:320-322`, `services/admin/src/pgstore.ts:163-165`).
- **One resolver owns both secrets.** `resolveBootConfig`
  (`services/admin/src/bootConfig.ts:91`) reads the environment once and
  either returns the whole boot configuration or throws
  `BootConfigError` (`:46`) with the fixed one-line refusal (`:56`);
  no other module reads `ADMIN_TOKEN_KEY` or `ADMIN_BOOT_SECRET`.
- **The boot seed takes the resolved values.** `bootStoreFromEnvironment`
  (`services/admin/src/server.ts:119-124`) receives the identity and
  secret from the resolver and seeds that account, storing only the
  secret's hash (`services/admin/src/store.ts:262-281`). No boot default exists on this
  path.
- **The bundle provisions the key and the gates refuse the switch.**
  `deploy/compose.yaml` passes both Admin secrets with a required
  `:?` interpolation and never sets `ADMIN_DEV_MODE`; the three CI e2e
  jobs set an explicit non-default `ADMIN_TOKEN_KEY` beside the boot
  secret; `script/preflight.sh` owns the five-value denylist
  (`change-me`, `change-me-dev-only`, `password`, `hotel`,
  `hotel-dev-only`) and applies it to `DB_PASSWORD`, `ADMIN_TOKEN_KEY`,
  and `ADMIN_BOOT_SECRET`; the Ansible pre-check mirrors the same five
  values and refuses the switch.
- **The refusal precedes every side effect.** `main`
  (`services/admin/src/index.ts:17`) calls the resolver at `:25`, before
  the store (`:38`), the pool and migrations (`:41-50`), the boot seed
  (`:52`), and the listen (`:54-60`); `PORT` is read at module load
  (`:8`) with no side effect. A refusal at the top of `main` therefore
  has nothing to undo and no port to close.
- **The suites never depend on the fallbacks.** Every Admin suite passes
  an explicit key or seeds the owner directly
  (`services/admin/src/server.test.ts:28-32`, `auth.test.ts:44-47`,
  `pgstore.test.ts:33-38`, `bodyBound.test.ts:112`,
  `migrate.test.ts:38-39`), so removing the fallbacks breaks no existing
  assertion and the no-environment test path survives without the
  switch.
- **`NODE_ENV` cannot be the switch.** The production image sets
  `NODE_ENV=production` (`services/admin/Dockerfile:13`) and a local run
  does not, so a gate on it would either re-open the hole for a host that
  forgets it or break the local path; the resolver never reads it.

### 39.1 Where the check sits: one resolver at the top of `main`, before the store, every side effect, and the port

As built:

- **One resolver, one call site.** `resolveBootConfig` in
  `services/admin/src/bootConfig.ts` reads the environment once and
  returns the whole boot configuration —
  `{ tokenKey, bootIdentity, bootSecret, devMode, devFallbacks }` — or
  throws one `BootConfigError` carrying the unusable variable name.
  `main` calls it as its first statement (`services/admin/src/index.ts:25`),
  before `new AdminStore()`, before the `DATABASE_URL` branch, before
  `applyAdminMigrations`, before `bootStoreFromEnvironment`, and before
  `listen`. Because the resolver is a pure function over a passed-in
  `ProcessEnv`, the guards can call it directly with a constructed
  environment and need no child process; the boot-order guards still
  spawn the real entry point (`BOOT1`..`BOOT3`, requirements 40.5).
- **The compiled-in defaults are deleted, not shadowed.** Both store
  constructors take the key as a required argument and no longer read
  `ADMIN_TOKEN_KEY` or contain the `dev-only-change-me` literal
  (`services/admin/src/store.ts:233-234`,
  `services/admin/src/pgstore.ts:68-73`); `main` passes
  `boot.tokenKey` to whichever store it builds. The
  `createServiceServer` default parameter is gone
  (`services/admin/src/server.ts:97`, store required), so the module
  holds no keyless construction path. `bootStoreFromEnvironment` stops
  reading the environment and takes the resolved `identity` and `secret`
  (`services/admin/src/server.ts:119-124`), so the dev fallback values can
  only enter from the resolver's switch branch. After the change,
  `grep -rn ADMIN_TOKEN_KEY services/admin/src` names the resolver and its
  guards only; no other production module reads either secret.
- **The refusal is a boot outcome, not an HTTP answer.** No request
  exists at that point, so the failure is not an envelope, status, or
  catalogue sentence: `main` catches `BootConfigError`, writes one plain
  line to stderr, sets `process.exitCode = 1`, and returns. Any other
  error keeps today's behaviour. The process never constructs a server,
  so `/healthz` never answers and a container reads unhealthy.
- **The store stays store-agnostic.** The resolver returns the key, and
  the same key reaches both `AdminStore` and `PostgresAdminStore`, so
  sign-in and verification behave identically whichever store booted; no
  migration, column, or stored value changes.

### 39.2 The variables: two mandatory secrets, five optional settings, one exact failure

| Variable | Required outside the switch | Default | Refused when | Effect |
|---|---|---|---|---|
| `ADMIN_TOKEN_KEY` | yes | none — the fallback is deleted | unset, empty, or exactly one of `change-me`, `change-me-dev-only`, `password`, `hotel`, `hotel-dev-only` | HMAC key for every issued and verified session token; the third per-sale secret |
| `ADMIN_BOOT_SECRET` | yes | none — the fallback is deleted | the same test | the one-time owner secret the boot seeds, stored hash-only |
| `ADMIN_BOOT_IDENTITY` | no | `owner` when undefined, exactly as today's `??` | never | the boot owner's sign-in identity |
| `ADMIN_DEV_MODE` | no | off | — | the switch of 39.3; exact string `1` |
| `PORT` | no | `8088` | never | listen port |
| `DATABASE_URL` | no | in-memory store | never | selects the Postgres store and the startup migration chain |
| `NODE_ENV` | inert | — | never read for this decision | set to `production` by the image; decides nothing |

Two rules make the check deterministic: unset and empty (`""`) are the
same failure, and the denylist is an exact, case-sensitive string match
on the value as received — the same comparison
`script/preflight.sh:58-63` performs. There is no trimming and no
minimum length or strength rule: a short but unpublished value is
accepted, because inventing a strength policy is its own decision
(product section 32, requirements 40.6). `ADMIN_BOOT_IDENTITY` keeps
today's semantics untouched — only `undefined` falls back to `owner`.

The exact failure, fixed by this section:

- **Order.** `ADMIN_TOKEN_KEY` is checked first, then `ADMIN_BOOT_SECRET`;
  the first unusable one refuses, so a boot with both missing names the
  key. The second failure surfaces on the next boot, after the first is
  provisioned.
- **One line, plain English, on stderr, never a value.**
  `admin: refusing to boot: <VARIABLE> is unset, empty, or a published default; provision the per-sale secret or set ADMIN_DEV_MODE=1 for dev/test.`
  The line names the variable and the two ways forward and cannot reveal
  which failure class fired or what value was presented.
- **Exit code `1`.** Non-zero is the operator contract; `1` rather than
  `2`, because a boot is not a command-line usage error and the
  supervisor only distinguishes zero from non-zero. No stack trace and no
  envelope are printed.
- **Nothing else happens.** No store, no pool, no migration, no owner
  account, no session token, no listen, no `/healthz` — the guards prove
  the absence, not only the exit code (`BOOT1`, `BOOT2`).

### 39.3 The switch and the one denylist: one explicit dev path, no drift between service and gate

- **Only `ADMIN_DEV_MODE`, only the exact value `1`.** `1` enables both
  dev fallbacks; absent, empty, `0`, `01`, `true`, `yes`, or any other
  value leaves the fail-closed rules of 39.2 unchanged. No other
  variable — `NODE_ENV` included — enables a fallback. When the switch is
  on, a provided value still wins over the fallback and the boot logs one
  warning line naming the switch and each fallback in use, for example
  `admin: warning: ADMIN_DEV_MODE=1 is set; using the dev session key and the dev boot secret where a per-sale secret is not provisioned.`
  The denylist check is skipped under the switch, because that path is
  explicitly the dev path; the production gates refuse the switch itself
  (39.5), so it cannot travel into a sale.
- **One list, two homes, one parity guard.** The service needs the five
  values in code; `script/preflight.sh:58-63` holds them in shell, and
  the two are separate build units (ADR-0001) with no import edge. The
  list is therefore a fixed code constant in `bootConfig.ts` with the
  same five exact values, and the bundle guard `BOOT5` (requirements
  40.5) asserts the two lists are equal, so a future edit to one without
  the other fails a gate rather than silently accepting a published
  value in one place and refusing it in the other.
- **The switch is refused where it would become production.**
  `script/preflight.sh` and the Ansible pre-check refuse an install or
  upgrade with `ADMIN_DEV_MODE` set, alongside refusing a missing or
  published `ADMIN_TOKEN_KEY`; the Ansible pre-check extends its current
  three-value subset to the same five values, so one list governs the
  service, the pre-flight, and the install. That is the bundle half the
  `dev` and `release-manager` handoffs carry (39.5). The service keeps
  its own rule, so a hand-set switch still logs loudly rather than
  silently restoring both defaults.

### 39.4 Per-flow diagrams

Boot with the two per-sale secrets provisioned — the happy path:

```mermaid
flowchart TD
    A[Bundle or local run starts dist/index.js, main at services/admin/src/index.ts:17] --> B[resolveBootConfig at the top of main  new, bootConfig.ts]
    B --> C{ADMIN_DEV_MODE is exactly 1}
    C -->|no| D{ADMIN_TOKEN_KEY present, non-empty, not on the five-value denylist}
    D -->|yes| E{ADMIN_BOOT_SECRET present, non-empty, not on the denylist}
    E -->|yes| F[DATABASE_URL set]
    F -->|yes| G[Connect, apply the migrations, select PostgresAdminStore with the resolved key  services/admin/src/index.ts:41-50, services/admin/src/pgstore.ts:68-73]
    F -->|no| H[Build AdminStore with the resolved key  services/admin/src/index.ts:38, services/admin/src/store.ts:233-234]
    G --> I[Seed the owner with the resolved identity and secret, hash only  services/admin/src/server.ts:119-124, services/admin/src/store.ts:262-281]
    H --> I
    I --> J[Listen on PORT  services/admin/src/index.ts:54-60]
    J --> K[Answer /healthz and serve every operation  services/admin/src/server.ts:133-136]
    K --> L[Sign and verify with the resolved key  services/admin/src/store.ts:79-98, services/admin/src/store.ts:320-322, services/admin/src/pgstore.ts:160, services/admin/src/pgstore.ts:163-165]
    C -->|yes| M[Dev profile, third diagram below]
```

Boot without a usable variable — the fail-closed path:

```mermaid
flowchart TD
    A[Start with ADMIN_DEV_MODE absent, empty, 0, or any value other than 1] --> B{ADMIN_TOKEN_KEY unset, empty, or exactly a denylisted value}
    B -->|yes| R1[BootConfigError names ADMIN_TOKEN_KEY  new]
    B -->|no| C{ADMIN_BOOT_SECRET unset, empty, or exactly a denylisted value}
    C -->|yes| R2[BootConfigError names ADMIN_BOOT_SECRET  new]
    R1 --> E[main catches it and writes one stderr line naming the variable and the two ways forward, never a value  new]
    R2 --> E
    E --> X[Exit code 1; no store, no pool, no migration, no owner account, no session token, no listen, no healthz  new]
```

Dev profile — the only path back to the fallbacks:

```mermaid
flowchart TD
    A[ADMIN_DEV_MODE is exactly 1  new] --> B{ADMIN_TOKEN_KEY provided}
    B -->|yes| C[Use the provided key]
    B -->|no| D[Use dev-only-change-me  new]
    A --> E{ADMIN_BOOT_SECRET provided}
    E -->|yes| F[Use the provided secret]
    E -->|no| G[Use change-me  new]
    C --> H[Log one warning naming the switch and each fallback in use  new]
    D --> H
    F --> H
    G --> H
    H --> I[Continue into the happy-path boot: same store, migration, seed, and listen order]
    J[NODE_ENV, production or not] --> K[Decides nothing in either direction  new]
```

Edge trace for the three diagrams:

- **Happy path.** The resolver call is the first statement of `main`
  (`services/admin/src/index.ts:25`); the store is built at `services/admin/src/index.ts:38`
  (in memory) or `services/admin/src/index.ts:50` (Postgres, after the migration chain at
  `:48`, which itself follows the pool at `:41` and only runs when
  `DATABASE_URL` is set at `:13-15`); the seed runs at `:52` through
  `bootStoreFromEnvironment` (`services/admin/src/server.ts:119-124`,
  `services/admin/src/store.ts:262-281`); the server is built at `services/admin/src/index.ts:53` and the listen
  is `services/admin/src/index.ts:54-60`; `/healthz` is `services/admin/src/server.ts:133-136`; signing and verification
  are `services/admin/src/store.ts:79-98`,
  `services/admin/src/store.ts:589-590`, `services/admin/src/store.ts:320-322`,
  and `services/admin/src/pgstore.ts:160`, `services/admin/src/pgstore.ts:163-165`.
- **Fail-closed path.** `BootConfigError` is raised before any of those
  edges runs; `main` writes the one line to stderr and sets
  `process.exitCode = 1`. Because no server is constructed, the
  `/healthz` edge (`services/admin/src/server.ts:133-136`) is unreachable and the
  container's health check fails, which is the intended unhealthy
  signal.
- **Dev profile.** The switch branch returns the same boot-configuration
  shape the happy path uses, so every later edge is byte-identical; the
  only additional output is the one warning line. `NODE_ENV` is never
  read by the resolver, which is why `services/admin/Dockerfile:13`
  cannot open the fallbacks.

Failure/rollback path: every refusal is decided by the resolver at the
top of `main`, before the store, the pool, the migration chain, the
owner seed, and the port, so a refused boot writes no row, seeds no
owner, mints no token, serves no request, and never answers `/healthz` —
a container that cannot boot reads unhealthy instead of healthy with
published credentials. A deployment that skips `ADMIN_TOKEN_KEY` stops at
start-up rather than signing sessions with a published key; one that
skips `ADMIN_BOOT_SECRET` never creates an owner whose password is
public. The whole change reverts with the single implementation PR: the
two fallback expressions, the keyless `createServiceServer` default, and
the two boot defaults return, no migration or backfill exists in either
direction, and a deployment that keeps the extra `ADMIN_TOKEN_KEY` in its
env file is unaffected because the old code ignores it. Reverting
re-opens the fail-open boot for that release, so rollback is an emergency
measure until a corrected release ships (R-25; threat model R12). The
first boot with a real key invalidates session tokens minted with the old
default, so staff sign in again once.

### 39.5 Configuration and verification plan

This change adds no HTTP contract surface, so no `contracts/` file moves:

- **No `contracts/` edit, deliberately.** A boot refusal has no request,
  response, status, envelope, or code token; it is a deployment
  precondition of the service. `contracts/errors/envelope.json` gains no
  token, every existing fixture keeps its answer, and
  `script/contract-check.sh` stays green without a fixture change.
- **`docs/technical/api-spec.md` section 2** gains one sentence on the
  `AdminService` row: the service refuses to boot, before it opens its
  port, when `ADMIN_TOKEN_KEY` or `ADMIN_BOOT_SECRET` is unset, empty, or
  a published default outside the explicit `ADMIN_DEV_MODE=1` dev switch,
  and no request, response, status, or envelope changes (Refs #638).
- **`docs/technical/security-threat-model.md`**: section 4 records that
  the HMAC key is resolved at boot with no compiled-in default; section 5
  item 2 names `ADMIN_TOKEN_KEY` as the provisioned signing key and item
  4 records that the boot seed itself refuses a missing or published
  secret; section 8 adds R12 (fail-closed Admin boot availability); this
  section is the design pointer.
- **`docs/architecture/services/admin.md` section 7** gains the secret
  table and the boot-refusal delta (39.1/39.2), so an operator reads the
  failure and the variables in the service's own operations section.
- **Bundle files (`dev` handoff).** `deploy/compose.yaml` passes
  `ADMIN_TOKEN_KEY` and stops supplying a fallback for either Admin
  secret (a required-variable interpolation), and never sets
  `ADMIN_DEV_MODE`; the three CI e2e jobs set an explicit non-default
  key beside the existing boot secret and boot with no switch, while the
  Admin unit job exports neither variable; `script/preflight.sh`, the
  Ansible pre-check, `script/test-preflight-fail-closed.sh`,
  `script/install.sh`, `script/demo-poc.sh`, `script/e2e-desk-loop.sh`,
  and `script/e2e-perf-check.sh` carry the key and refuse the switch.
- **Documents (`release-manager` handoff).**
  `docs/devops/deployment.md` section 2 and
  `docs/devops/local-dev-setup.md` section 3 add the third per-sale
  secret and the dev-switch usage; `docs/operations/runbook.md` gains the
  "Admin refuses to boot" symptom with its two causes and fix;
  `docs/release/release-notes.md` names the new required variable and the
  one-time re-sign-in; `docs/release/rollback.md` states that reverting
  re-opens the fail-open boot.

Verification (commands from `docs/architecture/services/admin.md`
section 7 and the repo root):

- `services/admin`: `npm ci`, `npm run build`, `npm test`, `npm run lint`
  — with neither `ADMIN_TOKEN_KEY` nor `ADMIN_BOOT_SECRET` exported, which
  is itself `BOOT4`. The new guards: `BOOT1` (unset key, provisioned
  secret, no switch → exit 1, one line naming the key, no store call, no
  migration, no listen, no token signed), `BOOT2` (provisioned key,
  absent/empty/denylisted boot secret → exit 1, one line naming the
  secret and never the value, no owner in either store, `/healthz`
  refused), `BOOT3` (switch with both absent → boot, dev key and dev
  secret in use, one warning; switch absent/empty/`0` refuses;
  `NODE_ENV=production` without the switch refuses; a provided value
  wins), `BOOT4` (suite green with neither variable exported), and
  `BOOT5` (bundle assertions: compose passes the key with no Admin-secret
  fallback, both gates refuse a missing/default key and the switch, the
  e2e jobs carry explicit values, and the code denylist equals
  `script/preflight.sh:58-63`). Requirements 40.5 owns the guard names
  and `qa-lead` re-pins them at the merged head.
- Repo root: `script/contract-check.sh` (no contract file changed and
  every fixture still resolves), `script/markdown-link-check.sh`,
  `script/harness-conventions-check.sh`,
  `script/catalogue-coverage-check.sh` (no catalogue key is added), and
  `script/test-preflight-fail-closed.sh` with its new key and switch
  cases.
- Deployment shape: the e2e path boots with explicit non-default values
  and no switch, proving the fail-closed contract is satisfiable.

### 39.6 Residual risks and re-tier trigger

- **The fail-closed boot is an availability change, not only a security
  one.** An upgrade that does not provision `ADMIN_TOKEN_KEY` stops
  Admin, the sign-in service, so the desk cannot sign in at all until the
  variable is set (product R-25; threat model R12). Accepted: a boot that
  would sign sessions with a published key is worse than a refused boot.
  The mitigation is the same-release bundle, pre-flight, and Ansible
  delta plus the release note and runbook entry, not a fallback.
- **The denylist is duplicated between the service and the pre-flight.**
  A shell script cannot be imported by the Node build unit, so the five
  values live twice; `BOOT5` asserts equality, and a divergence is a
  review finding. Moving either list to configuration would be a new
  decision, not an edit.
- **The switch can travel into a sale only by deliberate action.** A
  bundle or operator that sets `ADMIN_DEV_MODE=1` restores both defaults;
  the two production gates refuse the switch, and the service logs a
  warning when it is on. The residual case is a gate-bypassed install,
  which is outside the service's control.
- **The first boot with a real key invalidates existing sessions.** No
  token migration exists or is wanted; staff sign in again once, bounded
  by the 15-minute idle rule. Expected, not a defect.
- **A short but unpublished key is accepted.** No length or strength
  policy exists in the tree; inventing one would refuse a value a hotel
  already provisioned and is out of scope. The existing gates still
  refuse the five published values.
- **`DB_PASSWORD` keeps its compose fallback.** The same pre-flight
  already refuses that default on a provisioned install, and the issue
  does not name it; changing it is its own decision.
- **Re-tier trigger.** Adding a key-length or strength policy, rotation,
  a secret store or manager, changing what `NODE_ENV` means, moving the
  denylist or the switch into configuration, or touching the identity
  hardening slice that replaces the token with a resolved identity is a
  new decision (a T3/ADR case, not this delta). No ADR is written here
  for the reasons in the introduction; if the owner later wants the
  posture recorded as an ADR, it supersedes D-44 rather than sitting
  beside it.

### 39.7 Maintain-with-code

As built, `services/admin/src/bootConfig.ts` carries
`resolveBootConfig` and `BootConfigError`, the resolver is the first
statement of `main`, both `dev-only-change-me` expressions and the
`createServiceServer` default store are deleted,
`bootStoreFromEnvironment` takes the resolved identity and secret, the
resolved key reaches whichever store boots, and the bundle and
pre-flight deltas of 39.5 are in place; the guards `BOOT1`..`BOOT5` are
created and this section's line pins plus the #638 operations delta in
`docs/architecture/services/admin.md` section 7 are refreshed to the
as-built `file:line` (`qa-lead` re-pins its traceability rows).
`dev-peer-review` treats these as findings the same as any drifted
spec: a fallback literal or `process.env` read of either secret left
outside the resolver, a store or `createServiceServer` construction path
without a key, a check placed after the store, a migration, the seed, or
the listen, a failure that prints a secret value or a stack trace, an
`ADMIN_DEV_MODE` comparison other than the exact string `1`, a denylist
that diverges from `script/preflight.sh:58-63`, `NODE_ENV` deciding
anything, a catalogue key or envelope token invented for a boot failure,
a contract fixture change, or a stale pin.

<!-- ao-role: dev -->
Role: dev · AO session hotel-mgmt-1312

## 40. A failed Rates rate-plan write is refused, never reported as success (Refs #767)

Tier **T2 confirmed**: one existing operation changes a caller-visible
answer — a store failure where a fabricated success was returned — and
nothing is added or removed: no operation, route, request or response
field, status set, envelope token, schema table, migration, lifecycle
state, desk surface, catalogue key, or print rule. Product
done-conditions are `docs/product/acceptance-criteria.md`
[section 33](../product/acceptance-criteria.md) (`AC-PLN-1`..`AC-PLN-4`)
with D-45 in `docs/project/decision-log.md`
[the decision log](../project/decision-log.md) and R-26 in
`docs/project/risk-register.md` [the risk register](../project/risk-register.md);
FRs `FR-PLN-1`..`FR-PLN-5`, BR-71, and the no-change NFR statement are
the `business-analyst` handoff (`docs/requirements/mvp-requirements.md`
[section 41](../requirements/mvp-requirements.md),
`docs/requirements/business-rules.md` [BR-71](../requirements/business-rules.md));
guard traceability is the `qa-lead` handoff
(`docs/testing/traceability-matrix.md` section 33); the release note and
rollback pointer are the `release-manager` handoff, and implementation
is the `dev` handoff. This section records only the architect-owned
delta: which answer the store returns and where the branch sits (40.1),
the transaction and rollback semantics (40.2), retryability (40.3), the
per-flow diagrams (40.4), contract edits and the verification plan
(40.5), residual risks with the re-tier trigger (40.6), and the
maintain-with-code rule (40.7).

Numbering note: the LLD slot reserved for the Admin fail-closed boot
spec in flight is section 39 (#638, PR #783), and section 40 is this
change's agreed slot; the gap closes when that spec lands. The section
narrows one existing write; it adds no module, dependency edge, data
model, lifecycle state, or endpoint, so the container and component
views stand unchanged.

As found (at this spec head, read-only):

- **The plan upsert used to discard its only write error.** Before this
  fix, `UpsertRatePlan` built the request-shaped plan
  (`services/rates/internal/store/postgres.go:88`), ran the single
  insert/update with `RETURNING id, default_units` (`:95-103`), and on a
  driver error returned that plan with a `nil` error (`:104-110`). The
  branch now returns `nil, storeFailure()` at `:109`, the answer the
  sibling writes already give; the #633 residual-risk comment is gone.
- **The returned record is the request, not the row.** On that branch
  `plan.ID` is still the zero string, the returned row's id and
  `default_units` are never read (`:111-117`), the `rate-plan-changed`
  outbox write never runs (`:118`), and the success return (`:119`)
  hands the caller a record the database never accepted.
- **The handler propagates only a non-nil error.** It calls the store at
  `services/rates/internal/handler/handler.go:226`, writes the envelope
  when `oerr != nil` (`:227-230`), and otherwise answers `200` with the
  returned record (`:231`); a swallowed error therefore becomes a
  success envelope whose `id` is `""` — a value the operation's response
  schema forbids, because it requires `id` as a UUID
  (`contracts/http/UpsertRatePlan.json`, response
  `required: ["id", "name"]`, `"format": "uuid"`).
- **Every other Postgres operation already refuses, through one helper.**
  `storeFailure()` (`services/rates/internal/store/postgres.go:58-60`) answers `VALIDATION_FAILED` at
  status 500 with the plain `rates.store.unavailable` sentence
  (`services/rates/internal/messages/en.json:166`) and empty `details`;
  fourteen call sites across seven methods use it — `UpsertRatePlan`
  (`services/rates/internal/store/postgres.go:109`), `UpsertRatePrice`
  (`:135`, `:150`), `UpsertRestriction` (`:181`, `:196`),
  `UpsertDiscount` (`:222`), `Quote` (`:286`, `:309`, `:325`),
  `CheckRestrictions` (`:374`, `:382`, `:395`), and
  `CheckSellableCount` (`:422`, `:430`).
- **The refused shape is already in the interface and the in-memory
  store, so no signature moves.** `UpsertRatePlan` is
  `(*RatePlan, *OpError)` in the `Repository` interface
  (`services/rates/internal/store/store.go:243`) and in both
  implementations (`services/rates/internal/store/store.go:270`; `services/rates/internal/store/postgres.go:84`). The in-memory
  store has no driver to fail: it writes under its mutex
  (`services/rates/internal/store/store.go:274-284`), emits `rate-plan-changed` on create only
  (`:285`), and its update path returns the stored plan without an event
  (`:276-281`); all three behaviours stay.
- **The desk already treats a rejected write as a failure.** The
  Manage screen's two plan-create paths render their existing generic
  failure sentence on a rejected write
  (`app/src/views/ManageView.vue:1833`, `:1869`) and return, while a
  resolved write stores the plan name and re-reads prices (`:1838`) or
  retries the pending nights (`:1874-1875`)
  (`app/src/views/ManageView.vue:1816-1840`, `:1852-1876`).
- **The failure path now has guards.** `TestPostgresDeskLoop`
  (`services/rates/internal/store/postgres_test.go:58-98`) writes a plan
  against the real schema and asserts its success; the failure half is
  the guard registry `PLN-1`..`PLN-9` (requirements section 41.5 and the
  `qa-lead` traceability), created by this implementation PR, so a
  refusal can no longer regress to a fabricated success. The closed-pool
  and stubbed-driver halves run without a database.

### 40.1 Where the refusal sits, and exactly which answer it returns

- **One branch becomes a return, where the driver error is already
  read.** The branch at `services/rates/internal/store/postgres.go:104-110`
  now answers `return nil, storeFailure()` at `:109` inside the
  existing `if err != nil` (`:104`). No new check, no re-ordered
  validation: the plan-text bounds keep their store-side precedence
  (`services/rates/internal/store/postgres.go:85-87`), and the handler's field checks keep theirs
  (`services/rates/internal/handler/handler.go:179-225`), so the failure answer applies only after every
  existing refusal has passed.
- **Exactly the sibling write's answer, not a new one.** The `*OpError`
  is the one `UpsertRatePrice` returns for a failed plan lookup and a
  failed insert (`services/rates/internal/store/postgres.go:135`, `:150`): `Code`
  `VALIDATION_FAILED`, `Status` 500, the plain
  `rates.store.unavailable` sentence, `Details` an empty map. The
  handler adds a fresh `traceId` in `writeOpError` (`services/rates/internal/handler/handler.go:34-41`),
  so the wire answer is `{code: "VALIDATION_FAILED", status: 500,
  message: "Pricing store unavailable.", details: {}, traceId: <fresh>}`.
  The failure class is "the store could not perform the write", not a
  caller-input refusal: the request is valid, and the same request
  succeeds once the database can write (40.3).
- **The token stays where it is, deliberately.** `BR-59`
  (`docs/requirements/business-rules.md`) and
  `docs/technical/error-handling.md` section 1 reserve `INTERNAL_ERROR`
  for "a store or driver failure", while `storeFailure()` answers
  `VALIDATION_FAILED` at 500; `FR-ERR-1` words the `INTERNAL_ERROR` rule
  for the four Node services
  (`docs/requirements/mvp-requirements.md`), so the Go services' token
  is a pre-existing Rates-wide question. Moving it would change every
  one of the fourteen call sites' wire answer, not this branch alone, so
  the plan upsert answers exactly as its siblings and the alignment is
  R-26's re-tier trigger (40.6), never a silent widening here.
- **Why the store, and not the handler.** The store is the only layer
  that sees the driver error, and the Postgres guards call the store
  directly, so a handler-side mapping would leave the second entry point
  answered by a swallowed error. The refusal sits where the error is
  read, in the same helper family the other six methods use, which is
  also what makes the two stores provably agree: the in-memory store has
  no driver failure to report, and its create/update answers are
  unchanged (40.2).
- **Nothing new on the wire.** No code token, status mapping, catalogue
  key, `details` field, response field, or route is added: the answer is
  the one the sibling write already produces, with the shared envelope
  the service already writes (`services/rates/internal/handler/handler.go:34-41`).

### 40.2 Transaction and rollback semantics: nothing stored, no event

- **The plan write is one statement, so there is no partial write to
  roll back.** `UpsertRatePlan` issues a single
  `INSERT … ON CONFLICT (name) DO UPDATE … RETURNING id, default_units`
  through `QueryRow(...).Scan` (`services/rates/internal/store/postgres.go:95-103`) with no
  `BeginTx`, no multi-statement sequence, and no application-side lock.
  The statement is its own transaction in PostgreSQL, so a driver error
  leaves no committed row and no half-applied update: there is nothing
  to compensate, and the store keeps no per-request state that a later
  request could see.
- **The event is a second statement, reached only on success.**
  `p.outbox(...)` (`services/rates/internal/store/postgres.go:118`) runs after the scan and after the
  returned row is copied onto the plan (`:111-117`); the failure branch
  returns at `:104-110`, before both. So on any error the
  `rate-plan-changed` row cannot be written, and the stored plan set,
  its prices, and its events are exactly what they were before the
  request (`AC-PLN-1`, `FR-PLN-2`).
- **The row and its event are not atomic, and this change does not make
  them so.** The outbox `INSERT` is a separate statement through a
  best-effort helper that ignores its own `Exec` error
  (`services/rates/internal/store/postgres.go:70-79`), so a committed plan can still miss its event
  today. #767 changes only which branch reaches the helper: a failed
  plan statement never gets there, and a successful one behaves exactly
  as today. Wrapping both statements in one explicit transaction (or
  checking the helper's outcome) is a transaction-semantics change
  across every Rates write and is out of scope (40.6).
- **Rollback in the running system needs no data repair.** No
  migration, backfill, or repair exists in either direction: a plan the
  fault previously "created" was never stored, so there is no row to
  migrate, and the plan name the Manage screen remembers after a create
  is a browser-local value written by `writeStoredPlan`
  (`app/src/views/ManageView.vue:1838`) that no service reads. Reverting
  the single implementation PR restores the discarded error branch and
  the fabricated success together.
- **What a refused request leaves behind.** No plan row, price row,
  outbox row, restriction, or discount; the pooled connection that saw
  the failure returns to `database/sql` exactly as for any other failed
  query, and no later request reads anything from the attempt.

### 40.3 Retryability: the same request is the ordinary upsert

- **The operation is idempotent by key.** `name` is the table's unique
  key (`services/rates/migrations/000002_schema.up.sql:19`) and the
  write is an upsert on it, with `COALESCE` keeping the stored
  `default_units` when the request omits the field
  (`services/rates/internal/store/postgres.go:96-101`). Repeating the same request after the database
  recovers creates the plan (first success) or updates it (later
  success); it cannot create a second row, and each successful write
  emits exactly one `rate-plan-changed` row.
- **No replay, no repair, no queue.** The failure is answered
  synchronously; the service keeps no record of the attempt and offers
  no automatic retry, background reconciliation, or idempotency key
  (`contracts/http/UpsertRatePlan.json` declares none). The retry is a
  new request from the caller — the desk's create action or an
  integration script — and it passes the same checks as the first
  attempt.
- **The desk's retry is safe because it does not advance on failure.**
  The read-path create sets its failure sentence and returns before
  `writeStoredPlan` and the price re-read
  (`app/src/views/ManageView.vue:1833`, `:1838-1839`), and the explicit
  create keeps `planMissing` set until the write resolves
  (`:1874-1875`), so a retry resumes the same pending nights rather than
  a phantom plan.
- **What a caller must not read into the refusal.** A 500 from
  `storeFailure()` is not a judgement on the request: the same body can
  succeed later with no change, and the plan-text refusals (400, naming
  the field) are the caller-input answers. Clients must not cache or
  rewrite a body in response to the store-failure answer; retrying the
  same request is the specified recovery (`FR-PLN-4`, `AC-PLN-2`).
- **The retry also converges the ambiguous-commit case.** If the
  database committed the statement and the acknowledgement was lost
  with the connection, the row exists while the caller saw the failure;
  the retry's upsert converges the row and writes the event (40.6
  records this class, and the best-effort outbox miss above, as
  unchanged pre-existing directions).

### 40.4 Per-flow diagrams

Three outcomes on one operation: the healthy write (create or update),
the driver failure, and the retry after recovery.

```mermaid
flowchart TD
    A[POST /v1/rates/UpsertRatePlan  services/rates/internal/handler/handler.go:178-232] --> B{Handler field checks: name, description, defaultUnits  services/rates/internal/handler/handler.go:179-225}
    B -- refused --> V[400 VALIDATION_FAILED naming the field, nothing written  services/rates/internal/handler/handler.go:180-198]
    B -- pass --> C[Repository.UpsertRatePlan  services/rates/internal/store/store.go:243]
    C --> D[planText bounds re-checked in the store  services/rates/internal/store/postgres.go:85-87]
    D --> E[Build the request-shaped plan  services/rates/internal/store/postgres.go:88]
    E --> F{Insert/update and RETURNING scan succeed  services/rates/internal/store/postgres.go:95-103}
    F -- no --> G[return nil, storeFailure  services/rates/internal/store/postgres.go:104-110, the return at :109]
    G --> H1[500 VALIDATION_FAILED, rates.store.unavailable, empty details  services/rates/internal/store/postgres.go:58-60]
    H1 --> H2[Failure envelope with a fresh traceId, never 200  services/rates/internal/handler/handler.go:34-41, :227-230]
    H2 --> N[Nothing stored, no event: the branch returns before the outbox write  services/rates/internal/store/postgres.go:118]
    N --> D1[Desk shows its existing failure sentence and does not advance  ManageView.vue:1833, :1869]
    F -- yes --> I[Copy id and stored default_units onto the plan  services/rates/internal/store/postgres.go:111-117]
    I --> J[Emit rate-plan-changed  services/rates/internal/store/postgres.go:118]
    J --> K[200 id, name, description  services/rates/internal/handler/handler.go:231]
    K --> D2[Desk stores the plan name or retries the pending nights  ManageView.vue:1838, :1874-1875]
    D1 --> R[Same request repeated after the database recovers]
    R --> C
    D2 --> R2[Later plan update: same name key, same upsert  services/rates/internal/store/postgres.go:96-101]
    R2 --> F
```

Edge trace (as-built pins, refreshed with the implementation per
maintain-with-code):

- A–B–V: the handler's existing checks and their 400 answers are
  untouched; only the store's failure branch changes, so no existing
  refusal is re-ordered (40.1).
- B–C–D–E: the store re-checks the two text bounds and then builds the
  request-shaped plan exactly as today (`services/rates/internal/store/postgres.go:85-88`); the
  interface signature (`services/rates/internal/store/store.go:243`) does not move.
- F–G–H1–H2: the only edit. `storeFailure()` is the answer the sibling
  write already gives (`services/rates/internal/store/postgres.go:135`, `:150`); the
  handler's `oerr != nil`
  branch writes it with a fresh `traceId` (`services/rates/internal/handler/handler.go:227-230`,
  `:34-41`) instead of falling through to the `200` at `:231`.
- H2–N–D1: the failure branch returns before the row is copied onto the
  plan and before `p.outbox` (`services/rates/internal/store/postgres.go:111-118`), so no row and no
  `rate-plan-changed` row exist for the request; the desk's catch block
  renders its existing sentence and returns before
  `writeStoredPlan`/`readPrices` (`ManageView.vue:1828-1839`) or keeps
  `planMissing` set (`:1864-1875`).
- F–I–J–K–D2: the success path is byte-identical — the returned row's
  id and `default_units` are copied as today (`services/rates/internal/store/postgres.go:111-117`),
  one `rate-plan-changed` row is written (`:118`), and the `200` body
  carries the stored values (`services/rates/internal/handler/handler.go:231`).
- D1–R–C: the retry re-enters the same handler and store path with the
  same body; the upsert's `name` key (`services/rates/migrations/000002_schema.up.sql:19`) makes
  it a create on the first success and an update afterwards
  (`services/rates/internal/store/postgres.go:96-101`), with no replay of the failed attempt.
- D2–R2–F: a later update from the desk reaches the same statement with
  the same conflict handling, so the healthy update path needs no
  separate edge.

Failure/rollback path: every driver failure returns before the outbox
write and before the success response, so a refused write leaves the
stored plan set, its prices, and its events exactly as they were; no
phantom plan can be read, priced, or quoted, and the desk stops on its
existing failure sentence instead of advancing to price writes that
cannot succeed. The whole change reverts with the single implementation
PR — the error branch, the refusal, and the guards disappear together —
and no migration, backfill, or data repair exists in either direction,
because no stored value is rewritten and a plan the fault previously
"created" was never stored.

### 40.5 Contract edits and verification plan

- **No contract file is edited.** The refusal reuses the answer class
  the service already produces for a store failure, so
  `contracts/http/UpsertRatePlan.json` keeps its request schema,
  required lists, response schema, and its two error entries
  (`UNAUTHENTICATED` 401, `VALIDATION_FAILED` 400), and
  `contracts/errors/envelope.json` gains no token. Two reasons:
  `UpsertRatePrice` already answers the same 500 without a manifest
  entry, so adding a 500 line to one of the pair would make the two
  writes declare different answers for the same failure class; and the
  issue's Out list excludes contract changes. The manifests' error lists
  are therefore already an understatement of the store-failure answer
  for both writes; recording it on both is a contract-completeness
  change of its own (40.6), not this fix.
- **No schema, migration, data-dictionary, or index change.** The
  tables, the `name` unique key, the outbox columns, and the
  `default_units` column stay exactly as they are
  (`services/rates/migrations/000002_schema.up.sql:19`, `services/rates/migrations/000003_default_units.up.sql:13`), and no
  data-dictionary field moves, so the ERD and `docs/technical/schema.md`
  need no delta.
- **LLD section 4 and 37.6.** The operation table in LLD section 4
  keeps its error codes (they do not move), and section 37.6's
  residual-risk bullet — where #633 recorded this fault — keeps its
  text and gains a pointer to this section as the decided follow-up it
  named. No other LLD section changes.
- **Rates service design (`docs/architecture/services/rates.md`).**
  Sections 3 and 4 gain the plan-write flow (healthy, driver failure,
  retry) with as-built pins, and section 6 gains the store-failure row
  the sibling writes already answer — the documentation of a
  pre-existing answer, not a new one. The implementation PR refreshes
  the pins to the merged head per maintain-with-code (40.7).
- **Verification plan** (commands from `docs/architecture/services/rates.md`
  section 7 and the repo root):
  - `services/rates`: `go build ./...`, `go vet ./...`,
    `gofmt -l .`, and `go test ./...` both without and with
    `TEST_PG_URL`; the new guards `PLN-1`..`PLN-9` (requirements section
    41.5 and the `qa-lead` registry — the store halves `PLN-1`..`PLN-5`,
    the handler `PLN-3`, and the desk cases `PLN-8`) run without the
    variable, and the existing healthy-path guards — `TestPostgresDeskLoop`
    (`services/rates/internal/store/postgres_test.go:58-98`) and the
    handler's plan-create guard
    (`services/rates/internal/handler/handler_test.go:34-45`) — pass
    unchanged.
  - Repo root: `script/contract-check.sh` (every manifest and fixture
    still resolves; the diff adds no error entry or token),
    `script/markdown-link-check.sh` (this section's links and anchors
    resolve), `script/harness-conventions-check.sh`, and
    `script/doc-pin-check.sh --keywords <map>` over the touched doc set.
  - Diff gate: no file under `services/rates/migrations/`, no
    `contracts/` change, no change to the in-memory store's create or
    update behaviour, no change to the success body, and no edit to the
    best-effort outbox helper (`services/rates/internal/store/postgres.go:70-79`).

### 40.6 Residual risks and re-tier trigger

- **The store-failure token contradicts the shared error vocabulary.**
  `storeFailure()` answers `VALIDATION_FAILED` at 500 while
  `docs/technical/error-handling.md` section 1 and `BR-59` reserve
  `INTERNAL_ERROR` (500) for a store or driver failure. Keeping the
  token here means a 500 whose code says "validation", which is the
  answer every other Rates write already gives the desk. R-26 records
  the direction; aligning all fourteen call sites and their manifests is
  its own change (the re-tier trigger below), not this fix.
- **The plan row and its event cannot share a transaction in this
  change.** The outbox helper stays best-effort (`services/rates/internal/store/postgres.go:70-79`),
  so a committed plan can miss its `rate-plan-changed` row for a reason
  this change never observes. Only the failure branch is closed; the
  committed-write gap is unchanged and named.
- **An ambiguous commit can leave a plan without its event.** If the
  server committed the statement and the acknowledgement was lost, the
  caller sees the refusal while the row exists; a retry converges the
  row and writes the event, but an operator who never retries can leave
  a stored plan whose event was skipped — the same class as the
  best-effort miss above, not a new failure mode, and no repair or
  backfill is added here.
- **A driver failure on a healthy database is now a 500 where it used to
  be a 200.** That is the intended direction: the 200 was fiction, no
  desk flow that worked before starts failing, and the next price write
  for the phantom name already refused `NOT_FOUND` (R-26).
- **The failure cannot be shown by the in-memory store.** A guard must
  force it on the Postgres store (a closed pool, a cancelled context, or
  a stubbed `*sql.DB`); a guard that needs `TEST_PG_URL` can silently
  skip and let the regression return, which requirements section 41.5
  forbids.
- **Re-tier trigger.** Adding an envelope token or changing the
  store-failure code or status; wrapping the plan statement and its
  outbox insert in one explicit transaction; checking, retrying, or
  queueing the outbox write; adding an idempotency key or automatic
  retry; changing another `storeFailure()` call site's answer; adding an
  error entry or status to a manifest; adding a schema constraint,
  trigger, migration, or backfill; or making any of this per-hotel
  configuration is a new decision, not this delta.

### 40.7 Maintain-with-code

The implementation replaced `services/rates/internal/store/postgres.go:109`'s `return plan, nil` with
`return nil, storeFailure()`, deleted the #767 comment above it, left
the success path (`:88`, `:95-103`, `:111-119`), the in-memory store,
the `Repository` interface, the handler's success branch, and the
best-effort outbox helper untouched, and created the guards of
requirements section 41.5 (`PLN-1`..`PLN-9`); this section's line pins
were refreshed to the as-built `file:line` here, while the #767 edges of
`docs/architecture/services/rates.md` sections 3, 4, and 6 were
refreshed by the spec PR #793 (`qa-lead` re-pins its traceability rows
at the merged head). `dev-peer-review` treats these as findings the same
as any drifted spec: the error still discarded or mapped to any answer
other than `storeFailure()`; a new code, status mapping, catalogue key,
detail field, manifest entry, or response change invented; an explicit
transaction, `CHECK`, migration, rollback, or compensating action added;
an event emitted on the failure branch or the outbox helper's error
checked inside this change; a success-path value, event, or body that is
not byte-identical; a guard that needs `TEST_PG_URL` to observe the
failure; a plan-write answer that differs from its sibling writes; or a
stale pin.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-1279

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-1288

## 41. ReleaseRoom accepts exactly the two specified release targets (Refs #773)

Tier **T2 confirmed**: one existing operation gains a caller-visible
refusal while nothing is added or removed — no state, transition,
operation, route, request or response field, status set, envelope
token, schema table, migration, desk surface, catalogue token, or print
rule. Product done-conditions are `docs/product/acceptance-criteria.md`
[section 34](../product/acceptance-criteria.md) (`AC-REL-1`..`AC-REL-5`)
with D-46 in `docs/project/decision-log.md`
[the decision log](../project/decision-log.md) and R-27 in
`docs/project/risk-register.md` [the risk register](../project/risk-register.md);
FRs `FR-REL-1`..`FR-REL-5`, BR-72, and the no-change NFR statement are
the `business-analyst` handoff (`docs/requirements/mvp-requirements.md`
[section 42](../requirements/mvp-requirements.md),
`docs/requirements/business-rules.md` [BR-72](../requirements/business-rules.md));
guard traceability is the `qa-lead` handoff
(`docs/testing/traceability-matrix.md` section 34); the release note and
rollback pointer are the `release-manager` handoff, and implementation
is the `dev` handoff. This section records only the architect-owned
delta: the accepted set and where the guard sits (41.1), the refusal
shape and nothing-written semantics (41.2), the compensating release and
the `ALLOWED_TRANSITIONS` boundary (41.3), the per-flow diagrams (41.4),
contract edits and the verification plan (41.5), residual risks with the
re-tier trigger (41.6), and the maintain-with-code rule (41.7).

As found (at this spec head, read-only):

- **The contract admits four targets.** `contracts/http/ReleaseRoom.json:16`
  lists `vacant-dirty`, `vacant-clean`, `vacant-inspected`, and
  `out-of-order`, defaulting an absent value to `vacant-dirty`.
- **Both stores follow the contract tolerantly.** At the pre-change
  commit `0b602f3`, the in-memory store resolved `toState` as "any string
  in `ROOM_STATES`, otherwise `vacant-dirty`" in
  `services/rooms/src/store.ts` (`releaseRoom`) and refused only the
  explicit `occupied` target; the Postgres twin repeated the same
  resolution before it opened its transaction
  (`services/rooms/src/pgstore.ts`).
- **The specified state machine admits two.**
  `docs/architecture/state-machine.md:129-166` names
  `occupied -> vacant-dirty` (the room a stay really held) and
  `occupied -> vacant-inspected` (the room an aborted desk action
  assigned and nobody used); out-of-order is entered only from a vacant
  state, never from `occupied`
  (`docs/architecture/state-machine.md:119-122`,
  `docs/technical/schema.md:120-122`).
- **No caller uses either extra target.** The desk helper is typed to the
  pair (`app/src/views/StayView.vue:1383`, used at `:1415`, `:1738`,
  `:1786`, and the check-out body at `:2101`), and the e2e scripts omit
  `toState` and take the default (`script/e2e-desk-loop.sh:358`, `:464`;
  `script/e2e-perf-check.sh:247`, `:258`); the contract fixture covers
  only `vacant-dirty` (`services/rooms/contract-tests/ReleaseRoom.json`).
- **The stores disagree on check order.** At the pre-change commit
  `0b602f3`, the in-memory store read the room and its occupancy before
  the target (`services/rooms/src/store.ts`, `releaseRoom`); the
  Postgres store resolved the target before its transaction read the
  room (`services/rooms/src/pgstore.ts`, `releaseRoom`), so a free room
  sent the `occupied` target answered `VALIDATION_FAILED` on Postgres
  but `STATE_ILLEGAL` in memory. 41.1 closes that difference.
- **The transition table cannot express the pair.**
  `ALLOWED_TRANSITIONS`'s `occupied` row admits only `vacant-dirty`
  (`services/rooms/src/store.ts:45-51`, the row at `:49`), so routing
  `releaseRoom` through it would refuse the compensating
  `occupied -> vacant-inspected` release #647 shipped (`FR-REA-1`,
  `FR-REA-3`).

### 41.1 The accepted set and where the guard sits

- **Exactly two explicit targets.** A present `toState` of
  `vacant-dirty` or `vacant-inspected` is accepted and becomes the
  target; every other present value — another state name, any other
  string, a non-string value, or `null` — is refused with the shape in
  41.2. An absent `toState` (missing or `undefined`) still resolves to
  `vacant-dirty`. A present value is never defaulted, the fail-closed
  rule #633/#637/#640 already apply to a present-but-unusable value.
- **One shared exported check beside the existing field checks.** One
  function — `releaseTarget(value: unknown): RoomState`
  (`services/rooms/src/store.ts:139-147`) — sits beside `requireCapacity`
  (`services/rooms/src/store.ts:118-128`) and both stores call it. It
  returns `"vacant-dirty"` for `undefined`, returns the value for the
  pair, and throws `HttpError("VALIDATION_FAILED", …)` with
  `details.toState` otherwise. The pair and the refusal sentence
  therefore cannot drift between the two implementations, exactly as
  `requireCapacity` keeps the capacity rule in one place.
- **The room's own answers precede the target check in both stores.**
  The in-memory store reads the room (`services/rooms/src/store.ts:548`)
  and tests its occupancy (`:552-557`) before the target (`:558`). The
  Postgres store judges the target after the `NOT_FOUND` block
  (`services/rooms/src/pgstore.ts:522-525`) and the `STATE_ILLEGAL`
  block (`:527-532`), immediately before the `UPDATE` (`:538-542`). A
  free room then answers `STATE_ILLEGAL` for every target and an unknown
  room answers `NOT_FOUND` for every target, in both stores, and a
  room-state conflict is never re-reported as a validation failure.
- **Why the store, not the handler.** The route is one dispatch line
  (`services/rooms/src/server.ts:201-202`), and the Postgres guards call
  the store directly, so a handler-side check would leave the store entry
  point unanswered. The check sits where the operation already validates
  its inputs and where both stores can share it.
- **No cost beyond one comparison.** The in-memory check is an
  in-process comparison; the Postgres check adds no query, lock, or
  transaction — it reuses the transaction the operation already opens —
  so `NFR-PERF-1`, `NFR-PERF-2`, and `NFR-CON-1` keep their bounds.

### 41.2 The refusal shape and nothing-written semantics

- **The refusal reuses the shared envelope and the operation's existing
  `VALIDATION_FAILED` vocabulary.** `HttpError("VALIDATION_FAILED", …)`
  answers HTTP 400 through the same branch every store refusal uses
  (`services/rooms/src/server.ts:91-94`; `STATUS_BY_CODE` in
  `services/rooms/src/errors.ts:17-29`), with the shared
  `code`/`message`/`details`/`traceId` body, `details.toState` carrying
  the received value, and one plain catalogue sentence naming
  `vacant-dirty` and `vacant-inspected`. No new code token, status, or
  envelope field is added; the contract already words this case under
  `VALIDATION_FAILED` (`contracts/http/ReleaseRoom.json:33`).
- **An explicit `occupied` target is one instance, not a separate
  path.** It is outside the pair and takes the same refusal, so the
  older single-purpose branch and its retired
  `rooms.validation.release_occupied` key no longer describe this
  answer; the replacement `rooms.validation.release_target` sentence
  names both accepted targets for every out-of-set value, in EN and VI
  (`messages/en.json`, `messages/vi.json`), with
  `script/catalogue-coverage-check.sh` green.
- **Nothing is written in either store.** In memory the throw precedes
  the state assignment (`services/rooms/src/store.ts:558-559`), so no
  `room_status_history` row (`:560`) and no `room.state-changed` event
  (`:561-566`) exists for the request. In Postgres the throw precedes
  the `UPDATE` (`services/rooms/src/pgstore.ts:537-542`) inside the
  transaction, so the transaction commits no room row, no
  `room_status_history` row (`:543-547`), and no outbox row
  (`:548-554`). The room keeps its `occupied` state, its history, and
  its events.
- **A retry is an ordinary release.** The refusal is synchronous and
  records no attempt, so the same request with one of the two targets —
  or with no target at all — is judged from scratch and succeeds if the
  room is still occupied. No replay, queue, idempotency key, or repair
  exists in either direction.

### 41.3 The compensating release and the ALLOWED_TRANSITIONS boundary

- **`occupied -> vacant-inspected` keeps working through the same
  call.** The #647 compensating release is an explicit
  `toState: "vacant-inspected"`; it is one of the two accepted targets,
  so it passes the shared check and keeps today's write: the room
  reaches `vacant-inspected`, one history row records
  `occupied -> vacant-inspected`, and one `room.state-changed` event
  carries it (`services/rooms/src/store.ts:559-566`; Postgres
  `services/rooms/src/pgstore.ts:537-555`; the existing guard is
  `services/rooms/src/pgstore.test.ts:187`).
- **`ReleaseRoom` stays outside `ALLOWED_TRANSITIONS`, deliberately.**
  Do not route `releaseRoom` through the transition table. Its
  `occupied` row admits only `vacant-dirty`
  (`services/rooms/src/store.ts:45-51`, the row at `:49`), so routing the
  operation through it would refuse the compensating
  `occupied -> vacant-inspected` release and regress `FR-REA-1` /
  `FR-REA-3`. The transition table also keeps its role: `UpdateRoomState`
  still cannot make the `occupied -> vacant-inspected` step
  (`docs/architecture/state-machine.md:129-166`).
- **No lifecycle change.** The two targets already exist, no state or
  transition is added or removed, and section 2.1 of the state machine
  keeps its substance; it only records the accepted explicit set and
  refreshes its line pins.
- **The check-out release is unchanged.** #588's close releases with the
  absent default (or an explicit `vacant-dirty`), which stays accepted
  and byte-identical (`app/src/views/StayView.vue:2101`;
  `script/e2e-desk-loop.sh:358`, `:464`).

### 41.4 Per-flow diagram

One operation, three outcomes: the accepted targets (including the
compensating release), the out-of-set refusal, and the preserved absent
default.

```mermaid
flowchart TD
    A[POST /v1/rooms/ReleaseRoom  services/rooms/src/server.ts:201-202] --> B[Resolve the room and the actor  services/rooms/src/store.ts:548-549]
    B --> C{Room known?  services/rooms/src/store.ts:548; Postgres services/rooms/src/pgstore.ts:519-525}
    C -- no --> Z1[NOT_FOUND 404, nothing written  services/rooms/src/pgstore.ts:522-525]
    C -- yes --> D{Room occupied?  services/rooms/src/store.ts:552-557; Postgres services/rooms/src/pgstore.ts:527-532}
    D -- no --> Z2[STATE_ILLEGAL 422, nothing written  services/rooms/src/store.ts:552-557]
    D -- yes --> E{toState absent, or one of the two targets?}
    E -- absent or undefined --> T1[vacant-dirty, the preserved default  services/rooms/src/store.ts:558]
    E -- vacant-dirty or vacant-inspected --> T2[that target, including the compensating release  services/rooms/src/pgstore.test.ts:187]
    E -- vacant-clean, out-of-order, another string, non-string, or null --> R[VALIDATION_FAILED 400, details.toState, one sentence naming the pair]
    R --> N[Nothing written: no room-state change, no room_status_history row, no room.state-changed event]
    T1 --> W[room.state = target, one history row, one room.state-changed event  services/rooms/src/store.ts:559-566; Postgres services/rooms/src/pgstore.ts:538-555]
    T2 --> W
    W --> OK[200 roomNumber, oldState occupied, newState target]
```

Edge trace (as-built pins; the implementation PR refreshed them per
maintain-with-code, 41.7):

- A–B–C: one route answers the operation (`services/rooms/src/server.ts:201-202`);
  the in-memory store resolves the room through `findRoom`
  (`services/rooms/src/store.ts:548`) and the Postgres store through its
  `SELECT` (`services/rooms/src/pgstore.ts:519-525`). An unknown room
  keeps `NOT_FOUND` with the room number in `details`, whatever target
  was sent.
- C–D–Z2: the existing not-occupied refusal is untouched — today's
  sentence and `details` (`services/rooms/src/store.ts:552-557`;
  Postgres `services/rooms/src/pgstore.ts:527-532`). It runs before the
  target check, so a free room sent `vacant-clean`, `out-of-order`, or
  `null` never becomes `VALIDATION_FAILED`.
- D–E: the one operation edit. The shared `releaseTarget` check
  (`services/rooms/src/store.ts:139-147`) replaces the tolerant
  resolution; it runs at `services/rooms/src/store.ts:558` after the
  room answer, and at `services/rooms/src/pgstore.ts:537` after the room
  checks (`:527-532`) and before the `UPDATE` (`:538-542`), so both
  stores judge the target after the room answers.
- E–R–N: the throw precedes every mutation; the in-memory store has
  assigned nothing at `services/rooms/src/store.ts:558-559`, and the
  Postgres transaction has written nothing before
  `services/rooms/src/pgstore.ts:538-542`. The refusal therefore leaves
  the room row, its history, and its outbox exactly as they were.
- E–T1–W and E–T2–W: an absent target still resolves to `vacant-dirty`
  exactly as today (`services/rooms/src/store.ts:140-142`, called at
  `:558`), and both accepted targets keep the current write, history
  row, and event (`services/rooms/src/store.ts:559-566`; Postgres
  `services/rooms/src/pgstore.ts:538-555`). The existing default
  guard is `services/rooms/src/server.test.ts:741-751`; the explicit
  `vacant-inspected` guard is `services/rooms/src/pgstore.test.ts:187`;
  the #773 guards are `services/rooms/src/server.test.ts:1469-1627`
  (`REL-1`–`REL-4`, `REL-7`, `REL-9`, `REL-12`) and
  `services/rooms/src/pgstore.test.ts:536-734` (`REL-5`–`REL-8`).
- W–OK: the receipt keeps `roomNumber`, `oldState: "occupied"`, and the
  target, with no field added or removed
  (`contracts/http/ReleaseRoom.json` response).

Failure/rollback path: an out-of-set target is refused before any write,
so the room keeps its state, its history, and its events, and the desk's
own compensation rules (section 4 of
`docs/technical/error-handling.md`) treat the 400 as a definitive
refusal of that call. The whole change reverts with the single
implementation PR: the shared check, its two call sites, the guards, the
contract enum, and the doc alignment disappear together, and every
request the service accepted before is accepted again. No migration,
backfill, or data repair exists in either direction; a room released to
`vacant-clean` or `out-of-order` before the change sits in a state the
housekeeping walk and the block path can both legitimately produce, so
nothing is stranded.

### 41.5 Contract edits and verification plan

- **`contracts/http/ReleaseRoom.json` narrows to the pair.** The
  `toState` enum becomes `["vacant-dirty", "vacant-inspected"]` and keeps
  its `"default": "vacant-dirty"`; the `VALIDATION_FAILED` row's `when`
  names a present target outside the pair, and the `STATE_ILLEGAL` row
  records that the not-occupied check precedes the target check. The
  response schema, required lists, transport, and version do not move,
  no new error entry or code token is added, and the `traces` list gains
  LLD section 41, `FR-REL-1`, `FR-REL-2`, and `BR-72`. The contract
  edit landed with the spec set; the stores now answer exactly what it
  advertises.
- **No schema, migration, data-dictionary, or index change.** The room
  state vocabulary, `rooms.room_status_history`, `room_blocks`, the
  history columns, and the outbox shape stay exactly as they are, and no
  stored row is rewritten, so `docs/technical/schema.md` section 3 and
  the ERD need no delta.
- **`docs/technical/api-spec.md` section 2** gains the release-target
  note on the `RoomInventoryService` row: exactly two accepted targets,
  the absent default, the `VALIDATION_FAILED` refusal naming `toState`
  with nothing written, and the operation's place outside the transition
  table (Refs #773).
- **`docs/architecture/state-machine.md` section 2.1** records the
  accepted explicit pair and refreshes its stale line pins to the current
  `releaseRoom` (`services/rooms/src/store.ts:543-568`,
  `services/rooms/src/pgstore.ts:510-557`) and the current
  `ALLOWED_TRANSITIONS` (`services/rooms/src/store.ts:45-51`).
- **`docs/architecture/services/rooms.md`** sections 4 and 6 record the
  target refusal in the release flow and the error map, section 8
  refreshes the release pin and names the pair, and section 12 records
  the as-built delta with the same diagrams.
- **Verification plan** (commands from
  `docs/architecture/services/rooms.md` section 7 and the repo root):
  - `services/rooms`: `npm run build`, `npm run lint`, and `npm test`
    both without and with `TEST_PG_URL`. The shipped guards (`REL-1`-
    `REL-4`, `REL-7`, `REL-9`, `REL-12` in
    `services/rooms/src/server.test.ts:1469-1627`; `REL-5`-`REL-8` in
    `services/rooms/src/pgstore.test.ts:536-734`) cover the refused
    targets (`vacant-clean`, `out-of-order`, another string, a number, a
    boolean, an array, an object, `null`) asserting 400 /
    `code: "VALIDATION_FAILED"` / `details.toState`, the room still
    `occupied`, no new history row, and no `room.state-changed` event in
    both stores; the preserved absent default; the unchanged
    `occupied -> vacant-inspected` release; and the precedence cases.
  - Existing guards that must stay green: the absent default
    (`services/rooms/src/server.test.ts:741-751`), the explicit
    `vacant-inspected` release (`services/rooms/src/pgstore.test.ts:187`),
    the contract fixture `services/rooms/contract-tests/ReleaseRoom.json`,
    and the desk/e2e callers named above.
  - Repo root: `script/contract-check.sh` (the narrowed enum parses and
    every fixture still names a known operation),
    `script/markdown-link-check.sh`, `script/catalogue-coverage-check.sh`
    (the new sentence resolves in EN and VI),
    `script/harness-conventions-check.sh`, and
    `script/doc-pin-check.sh` over the touched doc set,
    with every new pin content-verified by reading the cited line.
  - Evidence: the before/after pair, the both-stores nothing-written
    proof, the accepted pair and default, the precedence pair, the
    `TEST_PG_URL` parity run, and the suite row are recorded in
    `docs/testing/evidence/773/README.md` and
    `docs/testing/test-report.md` (`REL-E1`).
  - Diff gate: no edit to `ALLOWED_TRANSITIONS`, `UpdateRoomState`,
    `assignRoom`, the state vocabulary, a migration, or the desk; no
    contract field, status, or code token added; no change to the
    accepted paths' body, history row, or event.

### 41.6 Residual risks and re-tier trigger

- **A caller that sent an extra target now gets a 400 where it used to
  succeed.** That is the intended direction: no specified flow used
  `vacant-clean` or `out-of-order`, the desk helper is typed to the pair,
  and the e2e scripts take the default. A room already released to
  either extra state stays valid and readable. R-27 records both
  overshoot directions.
- **The nothing-written half rests on ordering, not on rollback, in
  memory.** The in-memory store is not transactional, so the guard must
  stay ahead of the first mutation; a future re-order of
  `releaseRoom` that assigns `room.state` before the check would break
  the guarantee, which is why the guard's position is a review point.
  The Postgres half is guaranteed by the transaction: the throw happens
  before the first write, and the empty transaction rolls back.
- **The refusal sentence is new copy in the shared catalogue.** It must
  name both accepted targets, carry no envelope code, status number, or
  driver text (`NFR-I18N-1`), and keep EN/VI key parity;
  `script/catalogue-coverage-check.sh` is the guard.
- **The stores' field-order difference is narrowed, not erased.**
  `roomNumber` and `actor` presence still resolve in their existing
  order in each store; only the target-versus-room precedence is
  specified here. A full field-order parity pass is its own change.
- **Re-tier trigger.** Routing `releaseRoom` through
  `ALLOWED_TRANSITIONS`; adding or removing a state or transition;
  changing the accepted pair, the default, or the `VALIDATION_FAILED`
  mapping; adding a new error code or status; adding a migration,
  backfill, or repair; changing `UpdateRoomState` or `assignRoom`;
  adding a desk surface or copy change; or making the pair per-hotel
  configuration is a new decision, not this delta.

### 41.7 Maintain-with-code

The implementation replaced the tolerant resolution with the shared
`releaseTarget` check (`services/rooms/src/store.ts:139-147`), called
after the room answer in memory (`:558`) and inside the Postgres
transaction after the room checks (`services/rooms/src/pgstore.ts:527-532`)
and before the `UPDATE` (`:538-542`), kept the not-occupied refusals,
`ALLOWED_TRANSITIONS`, `UpdateRoomState`, the accepted write paths, and
the desk untouched, and created the guards of requirements section
42.5; this section's line pins are refreshed to the as-built
`file:line`, and `qa-lead` re-pins its traceability rows at the merged
head. `dev-peer-review` treats these as findings the
same as any drifted spec: a present out-of-set target defaulted or
accepted; a non-string or `null` defaulted to `vacant-dirty`; the target
check judged before the room's own `NOT_FOUND`/`STATE_ILLEGAL` answers
in either store; a refusal that writes a state change, history row, or
event; `releaseRoom` routed through `ALLOWED_TRANSITIONS` or that table
edited; the compensating `vacant-inspected` release, the check-out
release, or an accepted path's body/history/event changed; a new code
token, status, envelope field, or contract entry invented; a migration,
backfill, or repair added; or a stale pin.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-1327

## 42. Room and room-type features carry a declared object bound (Refs #774)

Tier **T2 confirmed**: two existing write operations gain one
caller-visible field refusal while nothing is added or removed — no
operation, route, request or response field, status set, envelope
token, schema table, migration, lifecycle state, desk surface,
catalogue-visible copy, or print rule. Product done-conditions are
`docs/product/acceptance-criteria.md`
[section 35](../product/acceptance-criteria.md) (`AC-FEA-1`..`AC-FEA-3`)
with D-47 in `docs/project/decision-log.md`
[the decision log](../project/decision-log.md) and R-28 in
`docs/project/risk-register.md` [the risk register](../project/risk-register.md);
FRs `FR-FEA-1`..`FR-FEA-4`, BR-73, and the no-change NFR statement are
the `business-analyst` handoff (`docs/requirements/mvp-requirements.md`
[section 43](../requirements/mvp-requirements.md),
`docs/requirements/business-rules.md` [BR-73](../requirements/business-rules.md));
guard traceability is the `qa-lead` handoff
(`docs/testing/traceability-matrix.md` section 35, cases FEA-1..FEA-8);
the release note and rollback pointer are the `release-manager`
handoff, and implementation is the `dev` handoff. This section records
only the architect-owned delta: where the rule sits (42.1), the accepted
shape and refusal classes (42.2), the refusal contract with the
nothing-written/no-event proof (42.3), the per-flow diagrams (42.4),
the contract/API/schema edits and verification plan (42.5), the residual
risks with the re-tier trigger (42.6), and the maintain-with-code rule
(42.7).

Before this change (at the spec head commit `29fd9a0`, pre-change):

- **Both request manifests declared `features` as an open object.** They
  carried `{"type": "object", "additionalProperties": true}` with no key
  count, key shape, value type, or size. Both manifests now declare the
  bounded shape and the `features` refusal in the `VALIDATION_FAILED`
  `when` lines (42.5), and the room-type response keeps the open object
  deliberately (42.5). Before this change the `errors[].when` lines named
  only missing fields and the #637 capacity rule.
- **Both stores kept any non-null object and silently dropped a present
  non-object.** The `typeof input.features === "object" &&
  input.features !== null` guard in both `store.ts` and `pgstore.ts`
  selected the sent object and anything else fell through to the stored
  object or `{}`, then merged with
  `features ?? current.features` and `COALESCE($6::jsonb, features)`.
  An array passed the in-memory test; a string, number, boolean, or
  explicit `null` was reported as success with the stored value or `{}`.
  Both stores now call the shared `requireFeatures` check (42.1).
- **The columns are plain JSONB with no value rule.** `features` is
  JSONB on `rooms.room_types` and `rooms.rooms`
  (`docs/technical/schema.md:109` <!-- pin: features -->,
  `:113` <!-- pin: features -->; the columns at
  `services/rooms/migrations/002_schema.sql:22` <!-- pin: features -->
  and `:39` <!-- pin: features -->), with no `CHECK` or migration rule
  for it; the only declared ceiling today is the 65 536-byte request
  body (`BR-60`, #630).
- **No desk surface sends `features`.** The manage screen posts only
  the fields the manager filled and never `features`
  (`app/src/views/ManageView.vue:1113` <!-- pin: features -->; the
  product spec records the same at
  `docs/product/rooms-rates-management.md:126` <!-- pin: features -->),
  so the new refusal cannot refuse a desk action.
- **The shape precedent already exists in Guests.** `BR-63` and
  `FR-GID-2` bound guest `contact`/`preferences` with the same
  constants (`services/guests/src/store.ts:173-176` <!-- pin: MAX_GUEST_PAYLOAD_FIELDS -->,
  `validGuestPayloadObject` at `:183-218` <!-- pin: validGuestPayloadObject -->);
  the one deliberate difference is that a present `null` is refused
  here rather than coerced to `{}` (Guests coerces at `:187-189` <!-- pin: value === null -->),
  and the guest helper and its guards do not move.

### 42.1 Where the rule sits: one shared check beside `requireCapacity`, called by both stores before any write

- **One exported helper in `store.ts`.** A single shared check
  (`requireFeatures` beside `requireCapacity` at
  `services/rooms/src/store.ts:118-128` <!-- pin: requireCapacity -->
  and `releaseTarget` at `:139-147` <!-- pin: releaseTarget -->, defined
  at `:163-195` <!-- pin: requireFeatures -->) validates
  a present `features` value and returns it; both `RoomStore` and
  `PostgresRoomStore` import and call it, exactly as they already share
  `requireCapacity` and `releaseTarget`
  (`services/rooms/src/pgstore.ts:12` <!-- pin: requireCapacity -->,
  `:14` <!-- pin: requireFeatures -->).
  One function decides the answer, so status, code, field, and sentence
  are identical whichever store booted (AC-FEA-2, AC-FEA-3).
- **Absent and present are distinguished first.** `undefined` — the key
  omitted — keeps today's meaning: a create stores `{}` and an update
  keeps the stored object, in both stores. A present `null` is refused,
  not coerced to `{}`, because coercion would silently wipe a stored
  object (the Guests helper's coercion is not copied).
- **The call sites are the two `features` reads, before any mutation.**
  In memory `upsertRoomType` and `upsertRoom` call the shared check
  before the record is built and before `this.emit`
  (`services/rooms/src/store.ts:328` <!-- pin: requireFeatures -->,
  `:357` <!-- pin: requireFeatures -->). In Postgres both operations
  compute the validated value (`services/rooms/src/pgstore.ts:151` <!-- pin: requireFeatures -->,
  `:208` <!-- pin: requireFeatures -->) before `this.withTx`
  (`:152` <!-- pin: withTx -->, `:209` <!-- pin: withTx -->), so a
  refused request opens no transaction, takes no lock, issues no write statement, and creates
  no outbox row. The existing refusal order of `requireString` and
  `requireCapacity` is kept and the `features` check sits where its
  field is read; no guard may depend on one field's refusal outranking
  another's (requirements section 43.6).
- **Unknown room type keeps precedence over `features`.** `upsertRoom`
  resolves its room type before the `features` read in both stores
  (`services/rooms/src/store.ts:355` <!-- pin: resolveRoomType -->;
  `services/rooms/src/pgstore.ts:204` <!-- pin: resolveRoomType -->),
  so a malformed roomType still answers `NOT_FOUND` as today.
- **No read path changes.** Reads (`ListRoomTypes`,
  `ListRoomsByState`, and the room/room-type records) and the response
  shapes keep their behaviour: a `features` object already stored
  outside the rule — an array, a nested object, a non-finite number, or
  an over-long value — keeps reading exactly as stored. No migration,
  `CHECK` constraint, backfill, truncation, or read-time re-validation
  is added.

### 42.2 The accepted shape and the refusal classes

The rule reuses the #640 shape constants verbatim and is one value rule
on the request body (`FR-FEA-1`, `FR-FEA-2`, `BR-73`):

| `features` as received | Outcome |
|---|---|
| omitted (key absent or `undefined`) | today's meaning: a create stores `{}`, an update keeps the stored object |
| one plain object — not `null`, not an array, not a string, number, or boolean — with at most **16** own string keys, every key **1-64** UTF-16 code units, every value a string of at most **256** UTF-16 code units, a **finite** number, or a **boolean** | accepted and stored verbatim; read back unchanged in both stores |
| present `null`, string, number, boolean, or array | refused `VALIDATION_FAILED` 400 naming `features` |
| more than 16 own keys, an empty key, or a key over 64 UTF-16 code units | refused `VALIDATION_FAILED` 400 naming `features` |
| a string value over 256 UTF-16 code units, a nested object, an array or `null` entry, or a non-finite number (`1e999` over HTTP, `Infinity` directly, `NaN` on a direct store call) | refused `VALIDATION_FAILED` 400 naming `features` |

"Plain object" is the JSON object a parsed request produces; an array is
rejected before the key walk, and only own enumerable string keys are
counted and checked. The bounds are code constants, not configuration.
The worst case is about 5.2 KiB, far below the 65 536-byte body ceiling
(`BR-60`), so this field rule — not the transport ceiling — is the
operative bound.

### 42.3 The refusal contract: 400, field named, nothing written, no event, never a 500

- **Envelope.** The shared check throws `HttpError("VALIDATION_FAILED", ...)`
  with `details.field: "features"` (the `details` shape the existing
  field refusals answer at `services/rooms/src/store.ts:100` <!-- pin: VALIDATION_FAILED -->
  and `:107` <!-- pin: VALIDATION_FAILED -->), and the handler's `HttpError` branch
  writes 400 (`services/rooms/src/server.ts:92-93` <!-- pin: HttpError -->)
  rather than the catch-all `INTERNAL_ERROR` 500
  (`services/rooms/src/server.ts:96` <!-- pin: INTERNAL_ERROR -->). A
  value the service can name is never a 500.
- **Sentence.** One plain catalogue sentence naming the field rule,
  added to the canonical catalogue, all runtime mirrors, and the
  Vietnamese twin at placeholder parity (`NFR-I18N-1`), following the
  existing `rooms.validation.capacity` precedent (`messages/en.json:181`).
  No envelope code, status number, driver, SQL, host, or stack text is
  rendered.
- **Nothing written, no event.** The refusal precedes every mutation in
  both stores (42.1): no row is created, an existing room or type keeps
  every stored field and its state byte-identical, and no
  `room-upserted` outbox row or in-memory event exists for the request.
  A refused create leaves no row.
- **Store parity.** The same shared function decides before either
  store builds a record or opens a transaction, so the in-memory and
  Postgres answers agree field for field; the store chosen at boot is
  not observable.
- **No read-time rule.** As in 42.1, stored objects outside the bound
  keep reading unchanged; the manager corrects one by re-saving it
  inside the shape (R-28).

### 42.4 Per-flow diagram

Server write path — `UpsertRoomType` and `UpsertRoom`, both stores
(happy path and refusal path; edge trace follows):

```mermaid
flowchart TD
    A[POST /v1/rooms/UpsertRoomType or /v1/rooms/UpsertRoom  services/rooms/src/server.ts:139-159] --> B[Bearer present, then JSON body read  services/rooms/src/server.ts:130-137]
    B --> C[Store method: upsertRoomType or upsertRoom  services/rooms/src/store.ts:324 or :350, services/rooms/src/pgstore.ts:144 or :199]
    C --> D[Existing checks in today's order: required fields, capacity, and roomType resolution in upsertRoom  services/rooms/src/store.ts:325-327 or :351-356, services/rooms/src/pgstore.ts:145-147 or :200-205]
    D --> E{features omitted or undefined?}
    E -->|yes| F[Today's meaning: create stores an empty object, update keeps the stored object  services/rooms/src/store.ts:337 or :366, services/rooms/src/pgstore.ts:162 or :185/:253]
    E -->|no| G[Shared features check: one plain object, at most 16 own keys, keys 1-64 code units, values string up to 256 code units, finite number, or boolean]
    G -->|outside the shape: null, array, primitive, over 16 keys, bad key, over-long or nested value, non-finite number| R[400 VALIDATION_FAILED, details.field features, one plain catalogue sentence  services/rooms/src/server.ts:92-93]
    G -->|inside the shape| H[Build the record or open the transaction  services/rooms/src/store.ts:332-347 or :359-378, services/rooms/src/pgstore.ts:152-196 or :209-265]
    H --> I[Write the row verbatim, then emit room-upserted  services/rooms/src/store.ts:339-347 or :371-378, services/rooms/src/pgstore.ts:164-195 or :216-264]
    I --> J[200 with today's response fields  services/rooms/src/server.ts:139-159]
    R --> N[Nothing built, written, or emitted; no row created or overwritten, no room-upserted event]
```

Edge trace (as-built `file:line` refreshed per 42.7):

- A-B: one route answers both operations
  (`services/rooms/src/server.ts:121` <!-- pin: route -->,
  `:139-159` <!-- pin: UpsertRoomType -->); the session guard precedes
  the body read (`:132-136` <!-- pin: sessionActor -->).
- C-D: the existing store checks keep their order and messages
  (`services/rooms/src/store.ts:325-327`, `:351-356`; Postgres
  `services/rooms/src/pgstore.ts:145-147`, `:200-205`), and
  `upsertRoom` resolves the room type before `features`
  (`services/rooms/src/store.ts:355` <!-- pin: resolveRoomType -->).
- E-F: an omitted `features` keeps the current fallback
  (`services/rooms/src/store.ts:337` <!-- pin: features -->,
  `:366` <!-- pin: features -->; Postgres merge
  `services/rooms/src/pgstore.ts:162` <!-- pin: current.features --> and
  `COALESCE` at `:219` <!-- pin: COALESCE -->).
- E-G-R-N: a present value outside the shape throws
  `VALIDATION_FAILED` with `details.field: "features"` before any write
  (`services/rooms/src/server.ts:92-93` <!-- pin: HttpError -->); the
  in-memory record and emit follow the check
  (`services/rooms/src/store.ts:339-347`, `:371-378`), and the Postgres
  transaction opens after it (`services/rooms/src/pgstore.ts:152` <!-- pin: withTx -->,
  `:209` <!-- pin: withTx -->), so neither row nor
  outbox changes.
- G-H-I-J: an accepted object is stored verbatim by both stores
  (`services/rooms/src/store.ts:337` <!-- pin: features -->;
  Postgres parameter binding at `services/rooms/src/pgstore.ts:169` <!-- pin: JSON.stringify -->
  and `:185`, `:228`, `:253`), and the response fields do not move
  (`contracts/http/UpsertRoomType.json:24-30`).

Failure/rollback path: every refusal is decided before any row is built
or any transaction opens, so a refused upsert creates no row, overwrites
no field, changes no state, and emits no `room-upserted` event in either
store. No desk surface sends `features`, so the desk cannot reach the
refusal from its own screens. The whole change reverts with the single
implementation PR — the shared check, its two call sites, the catalogue
sentence, the contract schema and error text, the guards, and the doc
alignment disappear together, and the three-line `typeof` guard and
every request the service accepted before are restored. No migration,
`CHECK`, backfill, or data repair exists in either direction: a
`features` object already stored outside the bound keeps reading
exactly as stored before and after the change (R-28).

### 42.5 Contract, API-spec, and schema edits; verification plan

- **Both request manifests now declare the write shape.** In
  `contracts/http/UpsertRoom.json` (`features` at `:20` <!-- pin: maxProperties -->) and
  `contracts/http/UpsertRoomType.json` (`features` at `:18` <!-- pin: maxProperties -->), the `features` property carries
  `maxProperties: 16`, `propertyNames: {minLength: 1, maxLength: 64}`,
  and `additionalProperties` restricted to a string of at most 256 code
  units, a number, or a boolean, plus a description naming the fields
  rule and the `features` refusal. The `VALIDATION_FAILED` `when` line
  in each manifest (`UpsertRoom.json:37`, `UpsertRoomType.json:35`)
  names the shape and names `features`, keeping the #637 capacity clause
  intact. The `traces` list gains LLD section 42, `FR-FEA-1`..`FR-FEA-4`,
  and `BR-73`.
- **The room-type response keeps the open object deliberately.** At
  `contracts/http/UpsertRoomType.json:30` <!-- pin: additionalProperties -->
  `features` remains an open object with a description saying it is the
  stored value returned verbatim, because an object stored before this
  write rule may fall outside the write shape and reads unchanged
  (`FR-FEA-3`); restricting the response would promise a shape the
  service deliberately does not enforce on read.
- **No other contract surface moves.** No error entry or status is
  added (`VALIDATION_FAILED` 400 already exists for both operations,
  and `NOT_FOUND` 404 for an unknown room type keeps its precedence);
  no response property, required list, transport, version, or envelope
  token changes; both contract fixtures
  (`services/rooms/contract-tests/UpsertRoom.json`,
  `UpsertRoomType.json`) satisfy the declared shape unchanged.
- **`docs/technical/api-spec.md` section 2** gains the `features` note on
  the `RoomInventoryService` row: a present `features` on `UpsertRoom` or
  `UpsertRoomType` is one plain object of at most 16 own string keys
  (1-64 UTF-16 code units) with string (at most 256 code units),
  finite-number, or boolean values, every other present value refused
  `VALIDATION_FAILED` (400) naming `features` with nothing written in
  both stores, while an omitted `features` keeps create-`{}`/update-keeps
  meaning and reads and stored objects do not move (Refs #774). The
  manifest keywords document the shape; the service enforces it in
  module logic, and no validator runs on the request path.
- **`docs/technical/schema.md` section 3** records that the `features`
  columns stay plain JSONB and the write rule lives in module logic: no
  migration, `CHECK` constraint, backfill, truncation, or read-time
  re-validation is added, and stored objects outside the bound keep
  reading unchanged (Refs #774).
- **`docs/architecture/services/rooms.md` section 13** records the
  planned delta with the same per-flow diagram (happy and
  failure/rollback paths) and as-found code edges; its section 6 error
  map and section 2 layer note name the shared check once implemented.
- **Verification plan** (commands from
  `docs/architecture/services/rooms.md` section 7 and the repo root):
  - `services/rooms`: `npm run build`, `npm run lint`, and `npm test`
    both without and with `TEST_PG_URL`, covering every accepted
    boundary and every refusal class (FEA-1..FEA-8 in the `qa-lead`
    traceability), the nothing-written / no-`room-upserted` proof, and
    both-store parity.
  - Repo root: `script/contract-check.sh` (both manifests parse and
    every fixture resolves), `script/markdown-link-check.sh`,
    `script/catalogue-coverage-check.sh` (the new sentence resolves in
    EN and VI), `script/harness-conventions-check.sh`, and
    `script/doc-pin-check.sh` over the touched doc set, with every new
    pin content-verified by reading the cited line.
  - Existing guards that must stay green: the #640 guest payload bounds
    (`services/guests/src/server.test.ts`), the #637 capacity guards,
    the #773 release-target guards, and the existing Rooms fixtures.
  - Diff gate: no change under `services/rooms/migrations/`, no new
    envelope token, no response field or status moved, no `CHECK` or
    read-time re-validation, and no desk surface change.

### 42.6 Residual risks and re-tier trigger

- **Over-tightening is possible for a future shape.** Option B accepts
  today's boolean flags and a short label or count; a future nested
  object, array, or longer value would need a new decision, and a
  caller that previously sent an out-of-bound object is now refused
  (R-28). No caller sends `features` today, so no desk flow changes.
- **Stored objects outside the bound keep their value.** An array,
  nested object, non-finite number, or over-long value written before
  this change is never rewritten, migrated, or repaired and keeps
  reading as today; a manager corrects it by re-saving inside the shape.
- **The nothing-written half rests on ordering, not rollback, in
  memory.** The in-memory store is not transactional, so the shared
  check must stay ahead of the first mutation; the Postgres half is
  guaranteed because the check runs before `this.withTx`.
- **A non-finite number stops at the shared check.** `1e999` over HTTP
  and direct `Infinity`/`NaN` calls now answer `VALIDATION_FAILED`
  instead of reaching the driver or being stored; this is the intended
  direction and matches the contract's declared answer.
- **Re-tier trigger.** Adding a `features` field to rate plans;
  allowing nested objects, arrays, or longer values; changing the
  16/64/256 constants into configuration; adding a migration, `CHECK`,
  backfill, truncation, or read-time re-validation; changing a
  read/response shape; or moving the refusal to a new status or envelope
  token is a new decision, not this delta.

### 42.7 Maintain-with-code

The implementation adds the shared `requireFeatures` check beside
`requireCapacity`/`releaseTarget`, calls it at the two `features` reads
in both stores before any record build or transaction, adds one plain
catalogue sentence at EN/VI parity, and creates the guards of
requirements section 43.5; it refreshes this section's line pins and
`docs/architecture/services/rooms.md` sections 2, 6, and 13 to the
as-built `file:line` at the merged head (`qa-lead` re-pins its
traceability rows). `dev-peer-review` treats these as findings the same
as any drifted spec: a second copy of the rule or a `typeof`-only
`features` check left in either store; a present non-object or `null`
coerced to `{}` or silently dropped; an over-limit key count, key,
value, nested object, array/null entry, or non-finite number accepted;
a refusal that writes a row or emits `room-upserted`; a `features` error
without `details.field`; a 500 for a value the rule names; a migration,
`CHECK`, backfill, or read-time re-validation invented; a desk surface
or rate-plan change; or a stale pin.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-1379

## 43. Desk UI 100% board parity (Refs #830)

Tier **T2 confirmed**: reader-visible UI, copy, and layout parity only —
no new subsystem, boundary, contract, schema, lifecycle, route,
operation, request or response field, status set, error code, event,
token, or print rule. Owner directive D-48 (2026-12-20) closes the eight
app-vs-board gaps the refreshed #563 audit recorded at master `1195b9b`
and supersedes the accepted-divergence dispositions recorded there for
those eight gaps only: G-MG-1 (Manage numbered section `h2` headings),
G-MN-1 (Main separate `Chờ kiểm tra` card), G-MN-2 (Main headerless
two-cell stay rows), G-MN-3 (Main board copy `Làm mới` / `Phòng ngừng
sử dụng`), G-OB-1 (Onboarding slim setup header `Thiết lập khách sạn`),
G-RM-1 (Rooms bare chip labels), G-ST-2 (Stay conditional check-in
status paragraph), and G-AD-2 (Admin curated three-row config summary).
Every other recorded decision and app-required extra stands (D-48;
product list in section 6.23). Product scope, catalogue table, UI
contract delta, and guard/evidence requirements are
`docs/product/desk-ui-design-rollout.md`
[section 6.23](../product/desk-ui-design-rollout.md); done-conditions are
`AC-PAR-1`..`AC-PAR-10` in
`docs/product/acceptance-criteria.md` [section 36](../product/acceptance-criteria.md);
the decision is D-48 in `docs/project/decision-log.md`; FR/NFR wording is
`FR-PAR-1`..`FR-PAR-10` in
`docs/requirements/mvp-requirements.md` [section 44](../requirements/mvp-requirements.md);
guard mapping and the DOM-diff allowlist are the `qa-lead` handoff, the
gate verdict is the `spec-reviewer`, and implementation is the `dev`
handoff. This section records only the architect-owned delta: the
intended tree deltas, the explicit technical no-change boundary, the
two per-flow implementation diagrams with happy path and
failure/rollback path (43.1–43.3), the supersede pointers and preserved
decisions (43.4), the verification plan (43.5), and the maintain-with-code
rule and re-tier trigger (43.6).

Intended tree deltas (implementation PR; edge traces below cite the
pre-change head, refreshed by the implementation per 43.6):

```text
app/src/App.vue              route-scoped slim setup header for /onboarding:
                             reuse the shared teal bar styles, replace the
                             shell-nav/tab row on that route with the setup label,
                             keep the locale pill and account disclosure
app/src/views/ManageView.vue three numbered h2 section headings above the card groups
app/src/views/DeskView.vue   split Phòng cần dọn / Chờ kiểm tra cards, headerless
                             two-cell stay rows, Main board copy
app/src/views/RoomsView.vue  board-ready chip labels through shared desk.rooms.chip_* keys
app/src/views/StayView.vue   render stay-checkin-status only when checkinStatus has text
app/src/views/AdminView.vue  curated three-row config summary; drop otherConfigEntries
messages/vi.json             changed/new keys from the PO 6.23 table, VI
messages/en.json             same keys in EN, placeholder parity
services/*/.../messages      runtime mirrors stay byte-identical to messages/en.json
app/src/**/*.test.ts         updated component/restyle/shell guards
app/e2e/design-facts.ts      updated decided content and Onboarding header/token handling
app/e2e/design-facts.spec.ts updated assertions
app/e2e/dom-diff.ts          updated Main/Rooms/Onboarding/Admin allowlist entries/notes
docs/testing/dom-diff-allowlist.md  affected entries and evidence notes (qa-lead)
docs/testing/evidence/563/   refreshed 1200px VI side-by-sides (EN where affected) + README
#563 audit comment           refreshed living record and gap dispositions
docs/architecture/hld.md, docs/architecture/lld.md, docs/README.md  this spec delta
```

Explicit no-change statements for this change. All of these are
confirmed unchanged; the implementation PR must keep them unchanged:

- **Operation surface.** No operation is added, removed, renamed, or
  re-contracted. Every desk screen keeps its current reads and writes
  in call order: Manage keeps its room-type/room/price reads and writes,
  Main keeps `ListArrivalsDepartures`, `ListRoomsByState`, and the
  housekeeping `UpdateRoomState` transitions, Rooms keeps its reads and
  housekeeping actions, Stay keeps check-in/arrival-pick/move-room/
  check-out/approval/refusal paths, and Admin keeps `GetHotelConfig`,
  `UpdateHotelConfig`, user, and audit calls.
- **Routes and navigation.** No route is added or removed; the router
  table stays as today. No nav tab is added or removed: the nine-tab
  list stays for every non-onboarding signed-in route and the D-29
  narrow-band rule holds there. The Onboarding setup header is one
  route-scoped presentation branch inside the existing signed-in shell
  on the existing `/onboarding` route; the sign-in gate, session expiry
  path, and offline banner are unchanged.
- **Request and response fields, status set, errors.** No request or
  response field, parameter, status code, error code, envelope token,
  validation rule, refusal condition, or audit entry changes.
- **Schema, migrations, data, lifecycle, events.** No entity, field,
  table, column, index, migration, backfill, stored value, state
  transition, or event changes; `docs/technical/schema.md` and
  `docs/architecture/state-machine.md` are untouched.
- **Services and contracts.** No file under `services/` or `contracts/`
  changes; no per-service design note in `docs/architecture/services/`
  changes; `docs/technical/api-spec.md` is untouched.
- **Technical UI-fact contract.** `docs/technical/desk-ui-fact-schema.md`
  stays `schemaVersion: 1` and untouched. Onboarding remains the
  tab-less screen with the empty `nav` shape (no tabs in the design
  board and no tab row rendered there); the setup header carries the
  same `#0f4c47` header token the contract already records. The
  consumer-side selector/hook updates (Onboarding header token source,
  Main headerless two-cell rows, Rooms bare chip labels, Admin config
  summary, Stay conditional status line) land in
  `app/e2e/design-facts.ts` / `design-facts.spec.ts` and the DOM-diff
  allowlist entries, not as a schema-field change.
- **Tokens, component families, print.** Zero new tokens;
  `app/src/theme/tokens.ts` is untouched. The `18px` `h2` value, teal
  header, primary, ink, muted, card, border, radius, and 44px targets
  come from the existing token set. No print route, template, or
  document changes and print isolation holds.
- **Data-load robustness.** Loading/empty/error/refusal states and the
  existing retry paths keep their plain-word catalogue sentences and
  behaviour; no read count, poll cadence, timeout, or error path
  changes. The separate data-load robustness audit (#831) is out of
  scope.

### 43.1 Onboarding setup-header route branch (happy path)

As-built after #830 (the spec-head pre-change baseline is in git
history): the signed-in shell renders one shared top bar — either the
nine-tab nav or the route-scoped setup header — with the locale pill and
account disclosure, then the `RouterView` content column. The route
branch is on `route.name === 'onboarding'` (`app/src/App.vue:134` <!-- pin: route.name === 'onboarding' -->), the shared `shell-nav`
component carries `data-testid="shell-nav"` off onboarding
(`app/src/App.vue:135` <!-- pin: shell-nav -->) and the setup label
`data-testid="shell-setup-header-label"` with `desk.shell.setup_header`
on `/onboarding` (`app/src/App.vue:142` <!-- pin: shell-setup-header-label -->), and the `RouterView` content
column stays at `app/src/App.vue:245` <!-- pin: RouterView -->. On
`/onboarding` no `shell-nav` or tab row renders; the owner board draws
the slim setup header with the `Thiết lập khách sạn` label and no tabs
(`docs/design/Onboarding.dc.html:3`, decoded board body line; the
extractor reads no tab bar on this board). The wizard launch already
recognises the route (`app/src/App.vue:365` <!-- pin: onboarding -->).

The route-scoped template branch renders the slim setup header bar —
`60px` teal `#0F4C47`, `padding: 0 24px`, `18px/700` label
`Thiết lập khách sạn` / `Hotel setup` from the catalogue key
`desk.shell.setup_header` — and no `shell-nav` or tab row; the
app-required locale pill and account disclosure stay at the right end of
that bar so the signed-in owner can switch locale and sign out. Every
other signed-in route keeps the nine-tab bar and the D-29 narrow-band
spacing rule
(`app/src/App.vue:2765-2774` <!-- pin: max-width: 1279px -->). The
wizard document title, `560px` centered column, steps 1–4, progress
formatting, validation, persistence, and step-1 copy are unchanged.

```mermaid
flowchart TD
    A[Signed-in route renders in the shell  app/src/App.vue:125-247] --> B{Route name is onboarding?}
    B -->|no: every other signed-in route| C[Shared nine-tab bar: brand, tabs, locale pill, account disclosure  app/src/App.vue:133-161]
    B -->|yes: /onboarding| D[Slim setup header: 60px teal #0F4C47, padding 0 24px, 18px/700 desk.shell.setup_header label  app/src/App.vue:551-563]
    D --> E[No shell-nav or tab row renders on /onboarding]
    C --> F[Locale pill and account disclosure stay available at the right  app/src/App.vue:168-239]
    E --> F
    F --> G[RouterView renders the route view unchanged  app/src/App.vue:245]
    G --> H[Onboarding wizard: 560px column, steps 1-4, validation, persistence unchanged  app/src/views/OnboardingView.vue:17]
```

Edge trace (every edge cites code):

- A–B: the signed-in template branch is the `v-else` block
  (`app/src/App.vue:125` <!-- pin: v-else -->); the route name is the
  existing `useRoute()` value used by the nav and wizard launch
  (`app/src/App.vue:365` <!-- pin: onboarding -->).
- B–C: every non-onboarding route keeps the shared nav template
  (`app/src/App.vue:135` <!-- pin: shell-nav -->) with the unchanged
  nine-tab `NAV_ITEMS`
  (`app/src/App.vue:283-293` <!-- pin: NAV_ITEMS -->) and the D-29
  narrow-band spacing rule
  (`app/src/App.vue:2765-2774` <!-- pin: max-width: 1279px -->).
- B–D/E: the setup header reuses the shared teal bar values
  (`app/src/App.vue:551-563` <!-- pin: #shell .shell-nav -->), with the
  `#0F4C47` background
  (`app/src/App.vue:556` <!-- pin: #0F4C47 -->), the `padding: 0 24px`
  (`app/src/App.vue:559` <!-- pin: padding: 0 24px -->), and the
  `height: 60px`
  (`app/src/App.vue:560` <!-- pin: height: 60px -->). The branch
  replaces the nav element on `/onboarding` with the setup label from
  `desk.shell.setup_header`; the `shell-nav` element does not render, so
  the design-facts and DOM-diff consumers see the tab-less shape the
  contract already defines for Onboarding. The board's slim setup
  header is `docs/design/Onboarding.dc.html:3`.
- D–F / C–F: the locale pill `data-testid="locale-switcher"`
  (`app/src/App.vue:170` <!-- pin: locale-switcher -->) and the account
  disclosure (`.shell-session` at
  `app/src/App.vue:205` <!-- pin: shell-session -->, trigger at
  `app/src/App.vue:211` <!-- pin: shell-session-trigger -->, sign-out
  handler at `app/src/App.vue:236` <!-- pin: onSignOut -->) render on
  both header branches; no control, state, or behaviour is added.
- F–G–H: the content column renders `RouterView`
  (`app/src/App.vue:245` <!-- pin: RouterView -->); the wizard root is
  the existing `onboarding-view`
  (`app/src/views/OnboardingView.vue:17` <!-- pin: onboarding-view -->),
  with the `560px` column rule at
  `app/src/App.vue:1850` <!-- pin: onboarding-view -->. Steps 2–4 and
  all wizard flows stay as specified in section 13.4.

### 43.2 Admin curated three-row configuration summary (happy path)

As-built after #830: the configuration card renders only the board's
curated three-row summary in board order — Config version, Check-in
time, and Check-out time — inside `data-testid="admin-config-list"`
(`app/src/views/AdminView.vue:230` <!-- pin: admin-config-list -->).
The rows come from the existing `GetHotelConfig` read
(`app/src/views/AdminView.vue:577` <!-- pin: /v1/admin/GetHotelConfig -->),
which stores `schemaVersion` and the formatted values map
(`app/src/views/AdminView.vue:580` <!-- pin: configSchemaVersion -->,
`app/src/views/AdminView.vue:581` <!-- pin: configEntries -->); the
check-in/check-out entries are looked up from that map
(`app/src/views/AdminView.vue:497` <!-- pin: checkinEntry -->,
`app/src/views/AdminView.vue:500` <!-- pin: checkoutEntry -->). The
version row carries `admin-config-version`
(`app/src/views/AdminView.vue:234` <!-- pin: admin-config-version -->),
the check-in row `admin-config-checkin`
(`app/src/views/AdminView.vue:240` <!-- pin: admin-config-checkin -->),
and the check-out row `admin-config-checkout`
(`app/src/views/AdminView.vue:246` <!-- pin: admin-config-checkout -->).

The three rows render in board order — Config version (`schemaVersion`),
Check-in time (`standardCheckinTime`), Check-out time
(`standardCheckoutTime`) — through the existing
`desk.admin.config_version_label`, `desk.admin.config_checkin_label`,
and `desk.admin.config_checkout_label` keys, with no new key
(`app/src/views/AdminView.vue:237` <!-- pin: config_version_label -->,
`app/src/views/AdminView.vue:243` <!-- pin: config_checkin_label -->,
`app/src/views/AdminView.vue:249` <!-- pin: config_checkout_label -->).
A missing time value renders the plain missing placeholder `—` via the
optional lookup display (never a raw key or an invented time). No other
live config entry and no raw camelCase key or JSON value renders in the
card; the former raw-key loop (`otherConfigEntries`) is gone (the
existing empty-config line stays as the flow state). The card heading
(`app/src/views/AdminView.vue:210` <!-- pin: config_heading -->), the
users/create/audit cards, role gate, loading/error states, and config
reads/writes are unchanged.

```mermaid
flowchart TD
    A[Admin signed in as owner or manager] --> B[refreshConfig posts GetHotelConfig with an empty body  app/src/views/AdminView.vue:574-593]
    B -->|200 schemaVersion + values| C[Store schemaVersion and format the values map  app/src/views/AdminView.vue:580-584]
    C --> D[Config card renders only the curated three rows in board order  app/src/views/AdminView.vue:228-259]
    D --> E1[Config version: schemaVersion via desk.admin.config_version_label  app/src/views/AdminView.vue:234-238]
    D --> E2[Check-in time: standardCheckinTime via desk.admin.config_checkin_label, or plain missing placeholder when absent  app/src/views/AdminView.vue:240-244]
    D --> E3[Check-out time: standardCheckoutTime via desk.admin.config_checkout_label, or plain missing placeholder when absent  app/src/views/AdminView.vue:246-250]
    E1 --> F[No other live config entry, raw camelCase key, or JSON value renders; other cards unchanged]
    E2 --> F
    E3 --> F
```

Edge trace (every edge cites code):

- A–B: `refreshConfig`
  (`app/src/views/AdminView.vue:574` <!-- pin: refreshConfig -->) posts
  the existing `GetHotelConfig` read
  (`app/src/views/AdminView.vue:577` <!-- pin: /v1/admin/GetHotelConfig -->)
  with an empty body; the role gate and session path are unchanged.
- B–C: a successful read stores `schemaVersion`
  (`app/src/views/AdminView.vue:580` <!-- pin: configSchemaVersion -->)
  and maps the `values` entries
  (`app/src/views/AdminView.vue:581` <!-- pin: configEntries -->); no new
  field, call, or write is added.
- C–D: the config list container is `data-testid="admin-config-list"`
  (`app/src/views/AdminView.vue:230` <!-- pin: admin-config-list -->);
  the implementation keeps only the three curated rows inside it.
- D–E1/E2/E3: the version row hook
  (`app/src/views/AdminView.vue:234` <!-- pin: admin-config-version -->)
  and label call
  (`app/src/views/AdminView.vue:237` <!-- pin: config_version_label -->),
  the check-in lookup
  (`app/src/views/AdminView.vue:497` <!-- pin: checkinEntry -->) and
  label call
  (`app/src/views/AdminView.vue:243` <!-- pin: config_checkin_label -->),
  and the check-out lookup
  (`app/src/views/AdminView.vue:500` <!-- pin: checkoutEntry -->) and
  label call
  (`app/src/views/AdminView.vue:249` <!-- pin: config_checkout_label -->)
  carry the three rows. The card renders all three rows in board order
  and substitutes the plain missing placeholder `—` when a time is
  absent rather than omitting the row or rendering a raw key.
- D–F: the former raw-key loop over `otherConfigEntries` has been
  removed, so no other config entry, raw camelCase key, or JSON value
  renders (the card template shows only the three curated rows and the
  existing empty-config flow line). The card heading
  (`app/src/views/AdminView.vue:210` <!-- pin: config_heading -->), the
  users/create/audit cards, role gate, and loading/error states stay
  unchanged.

### 43.3 Failure and rollback paths

```mermaid
flowchart TD
    F1[Onboarding: signed-out visitor on any route] --> G1[Existing sign-in gate renders unchanged; no setup header or tab row before sign-in  app/src/App.vue:30]
    F2[Any screen: a read fails or an action is refused] --> G2[Existing plain-word loading, empty, error, or refusal state renders; retry path unchanged; no write queued]
    F3[Admin: GetHotelConfig fails or session expires] --> G3[401 or signed-out session expires to the gate; other failures keep admin-config-error with the existing plain sentence  app/src/views/AdminView.vue:217, :587, :591]
    F4[Admin: GetHotelConfig returns no check-in or check-out time] --> G4[Curated row stays in board order and shows the plain missing placeholder —; no raw key or JSON value]
    R1[Rollback: revert the single implementation PR] --> R2[Shared nine-tab nav returns on /onboarding; previous Manage, Main, Rooms, Stay, and Admin markup and copy return]
    R2 --> R3[Updated catalogue keys, tests, design-facts/DOM-diff pins, #563 record, and 1200px evidence revert together]
    R3 --> R4[No schema, stored data, migration, API compatibility surface, or print output to undo]
    G1 --> OK[Failure paths keep the parity-only change invisible to behaviour]
    G2 --> OK
    G3 --> OK
    G4 --> OK
```

Edge trace (every edge cites code):

- F1–G1: the single shell-owned sign-in gate renders on any signed-out
  route (`app/src/App.vue:30` <!-- pin: !session.isSignedIn -->); the
  setup header and nav live in the signed-in branch
  (`app/src/App.vue:125` <!-- pin: v-else -->), so no pre-sign-in
  surface changes.
- F2–G2: the existing plain-word loading/empty/error/refusal flow states
  keep their sentences and retry paths (LLD sections 11–13; BA 44.2 and
  44.4); the parity change adds no read, poll, timeout, or error path
  (data-load robustness is #831).
- F3–G3: the config card error region is
  `data-testid="admin-config-error"`
  (`app/src/views/AdminView.vue:217` <!-- pin: admin-config-error -->);
  the signed-out branch tests `isSignedOut`
  (`app/src/views/AdminView.vue:587` <!-- pin: isSignedOut -->) and
  expires to the gate; other failures set `configError` from
  `errorMessage()`
  (`app/src/views/AdminView.vue:591` <!-- pin: errorMessage -->). The
  target curated rows never invent a value or render a raw key on
  failure.
- F4–G4: an absent check-in or check-out time renders the plain missing
  placeholder `—` (PO 6.23 / `AC-PAR-8`); no other config entry renders.
- R1–R4: reverting the single implementation PR returns the previous
  markup and copy and reverts the catalogue keys, tests,
  design-facts/DOM-diff assertions and allowlist entries, #563 record,
  and evidence images together; no schema, stored data, migration, API
  compatibility surface, or print output exists to undo. A red
  design-facts or DOM-diff gate is not an accepted state: assertions and
  allowlist entries are updated to pin the closed gaps, never deleted or
  widened (`AC-PAR-10`, `FR-PAR-10`).

### 43.4 Supersede pointers, preserved decisions, and technical contracts unchanged

Supersede pointers:

- `docs/product/desk-ui-design-rollout.md` section 6.23 and
  `docs/product/acceptance-criteria.md` section 36 (`AC-PAR-1`..
  `AC-PAR-10`) own scope, UI contract delta, and done-conditions;
  `docs/requirements/mvp-requirements.md` section 44 (`FR-PAR-1`..
  `FR-PAR-10`, no-change statements 44.2 and 44.4, diagram 44.5) owns
  FR/NFR wording; D-48 in `docs/project/decision-log.md` records the
  owner directive and supersedes the #563 accepted-divergence
  dispositions for the eight gaps only. The earlier desk sections in
  this document (sections 12–15, 19, 24) keep their historical records;
  where an earlier #563 disposition or accepted extra conflicts with one
  of the eight closed gaps, D-48 and PO 6.23 govern and this section is
  the architect-side delta.
- Preserved by the same change: G-ST-1 reviewer role select (#567),
  G-BK-1 app-localized Book DatePicker (#581), G-SH-4/D-29 narrow nav
  spacing (#648), G-BM-1/D-28 booking decisions (#648), G-SH-5 with
  `docs/design/*` read-only and untouched, the sign-in gate and account
  disclosure, the offline banner, the app-only Manage/Bookings tabs, the
  DailySheet line, the Move room card (#647/D-27), the app-only
  five-lane room board (its own `desk.board.lane_*` labels), the Main
  room-map section, the unknown-floor group and Rooms housekeeping
  buttons, wizard steps 2–4, and the recorded flow states.

| Surface | Change | Evidence / owner |
|---|---|---|
| Operations, routes, nav tabs | None added, removed, or changed; `/onboarding` stays the same route with a route-scoped presentation branch | `app/src/router.ts` and `NAV_ITEMS` untouched; PO 6.23, `AC-PAR-9` |
| Request/response fields, status set, error envelope | None | `contracts/**` and `docs/technical/api-spec.md` untouched |
| Schema, migrations, stored data, lifecycle, events | None | `docs/technical/schema.md` and `docs/architecture/state-machine.md` untouched |
| Services and per-service design notes | None | no file under `services/` or `docs/architecture/services/` changes |
| Desk UI fact contract (`schemaVersion: 1`) | None; Onboarding stays the tab-less screen with the same header token | `docs/technical/desk-ui-fact-schema.md` untouched; consumer hooks/assertions live in `app/e2e/design-facts.ts`, `design-facts.spec.ts`, and `dom-diff.ts` |
| Design tokens, component families, print | None; zero new tokens, print isolation holds | `app/src/theme/tokens.ts` untouched |
| Owner design files | Read-only, byte-identical | `docs/design/*` untouched (G-SH-5) |

### 43.5 Verification plan

- **App unit/component/lint/build:**
  `cd app && npm ci && npm run build && npm run lint && npm test` —
  guards updated to pin Manage's numbered `h2` headings, Main's split
  cards, headerless two-cell rows and board copy, Onboarding's setup
  header, Rooms' bare chip labels, Stay's conditional status line,
  Admin's three-row config summary, and every preserved decision/extra
  (`AC-PAR-1`..`AC-PAR-9`, `FR-PAR-9`, `FR-PAR-10`).
- **Design-facts and DOM-diff gates:**
  `node tests/design-facts/extract-design-facts.mjs --out /tmp/design-facts`,
  then the Playwright suites in `app/e2e/design-facts.spec.ts` and
  `app/e2e/dom-diff.spec.ts` (the CI `design-facts` and `dom-diff` jobs
  run them against the lab stack) — both gates stay in place and green,
  assertions/allowlist entries updated to pin the closed gaps, no guard
  deleted or weakened, and no screenshot/binary artifact introduced
  (`AC-PAR-10`, `FR-PAR-10`).
- **Catalogue and docs gates:** `script/catalogue-coverage-check.sh`
  (EN/VI parity plus the eight runtime mirrors byte-identical to
  `messages/en.json`), `script/markdown-link-check.sh` on the touched
  docs, `script/doc-pin-check.sh` over the touched docs with
  content-verified pins (every new pin annotated with its symbol keyword
  and verified on disk), and `git diff --check`.
- **Diff gates:** `docs/design/*` byte-identical; no diff under
  `services/`, `contracts/`, `app/src/theme/tokens.ts`,
  `app/src/router.ts`, `app/src/api/client.ts`,
  `docs/technical/api-spec.md`, `docs/technical/schema.md`, or
  `docs/technical/desk-ui-fact-schema.md`.
- **Evidence refresh:** the affected `1200px` VI side-by-sides for Main,
  Stay, Onboarding, Rooms, Admin, and app-only Manage are replaced in
  the same PR (with EN captures where the changed copy is affected),
  `docs/testing/evidence/563/README.md` is updated, and the #563 living
  audit record and gap disposition table are refreshed (`AC-PAR-10`,
  `FR-PAR-10`).

### 43.6 Maintain-with-code and re-tier trigger

The implementation PR refreshes every as-built `file:line` pin in this
section and HLD section 34, and the matching `docs/README.md` rows, to
the merged tree; `qa-lead` re-pins traceability rows and updates the
DOM-diff allowlist entries under its own evidence rule. `dev-peer-review`
treats these as findings like any drifted spec: a stale pin; any
operation, route, nav-tab, request/response field, status set, schema
table, lifecycle state, event, token, or print change; any service or
contract change; editing `docs/design/*`; a guard deleted, skipped, or
weakened; an allowlist entry widened or blanket-exempted; raw config
keys or JSON values still rendered in Admin; a `shell-nav`/tab row still
rendered on `/onboarding`; the setup header missing the locale pill or
account disclosure; a missing time value hidden or invented instead of
`—`; or an empty `stay-checkin-status` paragraph rendered in the idle
check-in card.

Re-tier trigger: adding or removing a route or nav tab, changing an
operation, request/response field, status set, schema table, lifecycle
state, token, or print output, or closing any #563 gap other than the
eight listed is a new decision and spec delta, not this parity change.
The data-load robustness audit (#831) is a separate issue.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-1427

## 44. Desk UI heavy-data layout robustness (Refs #831)

Tier **T2 confirmed**: reader-visible layout/CSS robustness only — no
new subsystem, boundary, contract, schema, lifecycle, route, operation,
request or response field, status set, error code, event, token, copy,
or print rule. Owner directive D-49 (2026-12-20, issue #831; owner
directive after the refreshed #563 audit, issue comment 6722330389) is
the robustness half of the same directive whose board-parity half was
D-48 (#830): every desk surface — shell/nav, Main, Stay, Onboarding,
Rooms, Book, Folio, Admin, Manage, and Bookings, with Print checked for
shared-rule leakage — must stay smooth, readable, and unbroken at
1200px content width under the realistic and heavy data profile seeded
through the public contract only into an isolated `hotel-lab-*` compose
lab (guard-checked, `down -v` after capture). Product scope, heavy data
profile, screen coverage, UI contract delta, preserved parity list, and
guard/evidence requirements are
`docs/product/desk-ui-heavy-data-robustness.md` (sections 2–6);
done-conditions are `AC-ROB-1`..`AC-ROB-6` in
`docs/product/acceptance-criteria.md`
[section 37](../product/acceptance-criteria.md#37-desk-ui-heavy-data-layout-robustness-refs-831);
FR/NFR wording is `FR-ROB-1`..`FR-ROB-6` and `NFR-ROB-1` in
`docs/requirements/mvp-requirements.md`
[section 45](../requirements/mvp-requirements.md); the decision is
D-49 in `docs/project/decision-log.md`; guard mapping, cases, the
DOM-diff allowlist note, and the evidence rule are the `qa-lead`
handoff, the gate verdict is the `spec-reviewer`, release/rollback
notes are the `release-manager` handoff, and implementation is the
`dev` handoff. This section records only the architect-owned delta:
the normative layout-rule contract (44.1), the per-surface containment
map and preserved proportions (44.2), the render-under-heavy-data
happy-path flow (44.3), the failure and rollback path (44.4), the
explicit technical no-change boundary and supersede pointers (44.5),
the verification plan (44.6), and the maintain-with-code rule and
re-tier trigger (44.7).

Intended tree deltas (implementation PR; edge traces below cite the
pre-change head, refreshed by the implementation per 44.7):

```text
app/src/App.vue              screen-scoped layout CSS only, inside the existing
                             @media screen block: zero-minimum grid/flex children,
                             long-token wrapping inside cards/cells/rows/selects,
                             non-shrinking row controls, bounded form controls,
                             and the Main five-lane board / six-column room map
app/e2e/heavy-data-layout.spec.ts  new 1200px heavy-data Playwright guard
docs/testing/evidence/831/   audit record, VI/EN 1200px screenshots, measurements,
                             seed summary, teardown note (qa-lead evidence rule)
docs/testing/evidence/563/   refreshed affected living-record entries/images
docs/architecture/hld.md, docs/architecture/lld.md,
docs/technical/desk-ui-fact-schema.md, docs/README.md  this spec delta
```

No service, route, contract, schema, token, catalogue, or print file
appears in the intended delta.

### 44.1 Layout rule contract (normative CSS/containment rules)

The implementation may group rules by shared screen scope, but every
desk surface must satisfy these rules at 1200px content width under
the section 2 heavy-data profile. "Wrap" means `overflow-wrap: anywhere`
(or an equivalent that breaks long unbroken tokens) on the dynamic
text surface; "zero-minimum" means `min-width: 0` on the grid/flex
item and, where a grid track would otherwise take its min-content
width, a zero minimum on the track (`minmax(0, 1fr)` or equivalent)
with the column count unchanged.

| Id | Rule | Required CSS/containment contract | Scope |
|---|---|---|---|
| R1 | One screen-scoped stylesheet authority | All desk layout CSS stays inside the single `@media screen` block of `app/src/App.vue` (`app/src/App.vue:524` <!-- pin: @media screen -->); the only view-scoped style blocks stay the `@media print` isolation rules in `BookView.vue` (`app/src/views/BookView.vue:1259` <!-- pin: @media print -->) and `PrintView.vue` (`app/src/views/PrintView.vue:1345` <!-- pin: @media print -->). No rule leaves the screen wrapper and no `@media print` rule, page setup, or printed value changes. | Shared stylesheet, Book, Print |
| R2 | Zero-minimum grid/flex children | Every grid/flex item that can contain dynamic long text carries `min-width: 0` (the automatic minimum size is min-content and otherwise widens tracks); grid tracks that must not be widened by a long word use `minmax(0, 1fr)` or the zero-minimum child equivalent, never a column-count change. | `.desk-cards`, Main board and room map, Rooms grid, Folio layout, Admin/Manage/Bookings rows, Book/Stay grids |
| R3 | Long-token wrap inside the owning box | Long guest, room-type, rate-plan, hotel, charge-item, config, and audit text — including a long unbroken token — wraps inside its own card, cell, row, or select; the identifying value stays readable and is never ellipsized away. No global `overflow-x: hidden`/`clip` on `#shell`, `body`, a card, or a row may mask overflow. | `#shell`; cards; tables; rows; selects |
| R4 | Non-shrinking 44px controls | Row action buttons, selects, status chips, the folio amount, tabs, the locale pill, and the account disclosure stay visible, legible, and non-shrinking (`flex: 0 0 auto` in flex rows) at the existing `44px` minimum target; the flexible text cell shrinks and wraps instead. | Shell; Main; Rooms; Folio; Admin; Manage; Bookings; Book; Stay |
| R5 | Bounded form controls | Inputs and selects inside their column carry `width: 100%; max-width: 100%; box-sizing: border-box` so the longest guest/room-type/stay option label cannot widen the column or page. | Print stay select; Stay/Book selects; Manage room-row selects and inputs; form fields on all screens |
| R6 | Preserved board structure and proportions | Column counts and ratios stay as decided: Main three-card grid `repeat(3, minmax(0, 1fr))`, app-only five-lane room board, six-column Main room map, Rooms six-column room-card grid (`repeat(6, 1fr)` or equivalent), Folio equal `1fr 1fr` charges/payments, Book `1.3fr 1fr` top grid and four-field stay grid, Stay two-panel `1fr 1fr`, Onboarding `560px` centered column, Admin `1.2fr 1fr` and `1fr 1fr` card grids, Manage `1.4fr 1fr` type grid, Bookings row grid. No card, lane, or column is hidden or removed to avoid a break. | All ten surfaces |
| R7 | No overflow masking or nested scroll trap | No new `overflow: hidden`/`clip`/`auto`/`scroll` on desk content to hide overflow; the only retained clipped element is the recorded shell brand ellipsis (D-29). Long lists scroll vertically at the document/page level with no added `max-height` or nested scroll container. | Shell and all views |
| R8 | Stable load and no layout jump | Heavy reads render through the existing loading-to-content flow with no horizontal reflow, overlap, or fixed height that jumps on settle; measured cumulative layout shift and long-task timings stay within `NFR-ROB-1` against the same screen's master baseline. No read, poll, timeout, or timer is added. | Main; Admin; all list-backed views |
| R9 | Fixed shell and D-29 narrow band | The shell stays the unchanged fixed `60px` single-row header (`flex-wrap: nowrap`); the brand remains the only shrinkable item with the recorded ellipsis, nav tabs and trailing controls stay non-shrinking, and the D-29 narrow-band spacing rule below `1280px` stays unchanged. | Shell/nav, Onboarding setup header |
| R10 | Zero token, copy, or print change | Zero new tokens and zero token-value changes; no catalogue key or string changes; print isolation and print output stay byte-for-byte unchanged. | `app/src/theme/tokens.ts`, `messages/*`, views |

### 44.2 Per-surface containment map and preserved proportions

Every hook below is the existing pre-change anchor the implementation
refines; template hooks, `data-testid` attributes, and route names do
not change.

| Surface | Existing layout hooks | Preserved structure | Required containment |
|---|---|---|---|
| Shell/nav | Header `app/src/App.vue:551` <!-- pin: #shell .shell-nav --> (`height: 60px` at `app/src/App.vue:560` <!-- pin: height: 60px -->), brand `app/src/App.vue:569` <!-- pin: #shell .shell-brand --> with the recorded `overflow: hidden` ellipsis at `app/src/App.vue:576` <!-- pin: overflow: hidden -->, tabs `app/src/App.vue:598` <!-- pin: #shell .shell-nav-item -->, signed-in shell branch `app/src/App.vue:125` <!-- pin: v-else --> and `RouterView` `app/src/App.vue:245` <!-- pin: RouterView -->, D-29 rule `app/src/App.vue:2765` <!-- pin: max-width: 1279px --> | Nine-tab bar on every non-onboarding signed-in route; Onboarding keeps its tab-less slim setup header; locale pill and account disclosure present on both header branches | Long brand name truncates only inside the brand area (D-29), tabs and trailing controls never shrink, the header stays 60px; no nav control is clipped or wrapped to a second row |
| Main | Card grid `app/src/views/DeskView.vue:47` <!-- pin: desk-cards --> with `.desk-cards` `app/src/App.vue:741` <!-- pin: .desk-cards --> and `repeat(3, minmax(0, 1fr))` at `app/src/App.vue:743` <!-- pin: repeat(3, minmax(0, 1fr)) -->, two-cell rows `.desk-table` `app/src/App.vue:776` <!-- pin: .desk-table --> and `td` `app/src/App.vue:783` <!-- pin: .desk-table td -->, app-only five-lane board `app/src/views/DeskView.vue:239` <!-- pin: desk-board -->, app-only room map `app/src/views/DeskView.vue:334` <!-- pin: desk-roommap --> with `rooms-grid` `app/src/views/DeskView.vue:382` <!-- pin: rooms-grid --> | Three card columns; separate `Phòng cần dọn` / `Chờ kiểm tra` / `Phòng ngừng sử dụng` cards; headerless two-cell rows (D-48); five-lane room board; six-column room map | Cards/cells/lists get zero-minimum children and long-token wrap; the five-lane board and six-column room map stay side by side with zero-minimum items; refresh and housekeeping buttons stay non-shrinking at 44px |
| Stay | Two-panel grid `app/src/views/StayView.vue:17` <!-- pin: stay-panels --> with `.stay-panels` `app/src/App.vue:1028` <!-- pin: .stay-panels --> and `1fr 1fr` at `app/src/App.vue:1030` <!-- pin: 1fr 1fr --> | Check-in left, check-out right, Move room card, review-to-checkout flow states unchanged | Long guest/room labels fit or wrap within their controls and panels; selects/inputs stay inside their column; action buttons non-shrinking at 44px |
| Onboarding | Wizard column `app/src/views/OnboardingView.vue:17` <!-- pin: onboarding-view --> with `[data-testid="onboarding-view"]` `app/src/App.vue:1850` <!-- pin: onboarding-view --> and `width: 560px` at `app/src/App.vue:1851` <!-- pin: width: 560px --> | Slim setup header (D-48), centered 560px column, wizard steps 1–4 and progress unchanged | Long hotel name in step 1 and long controls stay inside the 560px column and wrap; no horizontal overflow |
| Rooms | View main `app/src/views/RoomsView.vue:117` <!-- pin: rooms-grid --> grid `app/src/App.vue:1700` <!-- pin: rooms-grid --> with `repeat(6, 1fr)` at `app/src/App.vue:1702` <!-- pin: repeat(6, 1fr) --> | Six-column room-card grid with five display states, bare chip labels and housekeeping buttons (D-48) | Grid items, card bodies, heads, and type/note lines get `min-width: 0` and wrap; chips/buttons stay non-shrinking and inside each card; `repeat(6, 1fr)` stays |
| Book | Top grid `app/src/views/BookView.vue:18` <!-- pin: book-layout --> with `.book-layout` `app/src/App.vue:873` <!-- pin: .book-layout --> and `1.3fr 1fr` at `app/src/App.vue:875` <!-- pin: 1.3fr 1fr --> | Guest card left, quote card right, stay card below with four-field grid, app-localized DatePickers (G-BK-1) | Long guest/room-type names fit or wrap in fields and quote rows; DatePicker fields/calendar and action buttons stay inside their columns and non-shrinking |
| Folio | Equal two-column grid `app/src/views/FolioView.vue:102` <!-- pin: folio-layout --> with `.folio-layout` `app/src/App.vue:1182` <!-- pin: .folio-layout --> and `1fr 1fr` at `app/src/App.vue:1184` <!-- pin: 1fr 1fr --> | Equal charges/payments columns; composed charges title (G-FO-1); VND amounts (G-FO-2) | Grid children get `min-width: 0`; long folio title and line names wrap; amounts stay non-shrinking and legible; the charges column never expands to squeeze payments |
| Admin | Row `app/src/views/AdminView.vue:65` <!-- pin: admin-row --> with card grids `app/src/App.vue:1351` <!-- pin: .admin-grid-top --> (`1.2fr 1fr` at `app/src/App.vue:1353` <!-- pin: 1.2fr 1fr -->) and `app/src/App.vue:1358` <!-- pin: .admin-grid-bottom --> (`1fr 1fr` at `app/src/App.vue:1360` <!-- pin: 1fr 1fr -->), config error hook `app/src/views/AdminView.vue:217` <!-- pin: admin-config-error --> | Curated three-row config summary (D-48), users/create/audit cards, plain-word loading/error states | Row text cell flexes and wraps; row selects and buttons stay non-shrinking; long names and audit/config text wrap inside their cards |
| Manage | Type grid `app/src/App.vue:2226` <!-- pin: .manage-grid-types --> with `1.4fr 1fr` at `app/src/App.vue:2228` <!-- pin: 1.4fr 1fr -->, type-row text `app/src/views/ManageView.vue:95` <!-- pin: manage-row-main --> with `.manage-row-main` `app/src/App.vue:2275` <!-- pin: .manage-row-main -->, room row `app/src/App.vue:2286` <!-- pin: .manage-room-row --> | Three numbered `h2` section headings and stacked card groups (D-48), list + create/edit card, floor-grouped room list, nightly prices grid | Row text cell flexes, carries `min-width: 0`, and wraps; Edit/save controls stay non-shrinking; room-row cells get `min-width: 0` and selects/inputs stay `max-width: 100%` |
| Bookings | Row `app/src/views/BookingsView.vue:179` <!-- pin: bookings-row --> with `.bookings-row` `app/src/App.vue:2617` <!-- pin: .bookings-row -->, row action `.bookings-row-open` `app/src/App.vue:2655` <!-- pin: .bookings-row-open -->, detail value `.bookings-detail-line dd` `app/src/App.vue:2738` <!-- pin: .bookings-detail-line dd --> | Read-only list + detail, static header row, self-hosted booking row grid and detail card (D-28) | Grid cells, row action, and detail values get `min-width: 0` and wrap; the row action wraps within its cell instead of widening the list; long guest/reference/room-type/state text stays inside its cell |
| Print (shared-rule non-leak) | View root `app/src/views/PrintView.vue:2` <!-- pin: print-view -->, screen wrapper `app/src/App.vue:524` <!-- pin: @media screen -->, print isolation `app/src/views/BookView.vue:1259` <!-- pin: @media print --> and `app/src/views/PrintView.vue:1345` <!-- pin: @media print --> | Print route, templates, page breaks, and printed values unchanged | Screen-only bounded form rules keep the Print stay select and inputs inside their column (no page expansion from the longest option); `@media print` rules and printed output stay byte-identical |

### 44.3 Render-under-heavy-data flow (happy path)

```mermaid
flowchart TD
    A[Isolated hotel-lab-* compose lab seeded through the public contract only  script/compose-lab-guard.sh; FR-ROB-1] --> B[Desk route renders inside the unchanged signed-in shell  app/src/App.vue:125 and RouterView app/src/App.vue:245]
    B --> C[Screen-scoped layout CSS applies from the single @media screen block  app/src/App.vue:524]
    C --> D[Zero-minimum grid/flex children and long-token wrap keep long text inside its card, cell, or row  FR-ROB-3]
    D --> E[Row controls stay non-shrinking, visible, and operable at 44px; selects stay bounded to their column  FR-ROB-3]
    E --> F[Preserved structure and proportions hold: Main 5-lane board and 6-column map, Rooms 6-column grid, Folio 1fr 1fr, Onboarding 560px  FR-ROB-4]
    F --> G[Screen settles with normal page-level scroll and no horizontal overflow  NFR-ROB-1]
    G --> H[1200px heavy-data Playwright guard plus evidence record under docs/testing/evidence/831/  FR-ROB-6]
    H --> I[design-facts and DOM-diff gates stay green with no guard weakened or allowlist widened  FR-ROB-6]
    I --> J[T2 spec set and spec-reviewer SPEC-GATE PASS before the implementation PR merges  FR-ROB-6]
```

Edge trace (every edge cites code):

- A–B: the isolated lab guard is `script/compose-lab-guard.sh`; the
  signed-in shell renders every non-gate route
  (`app/src/App.vue:125` <!-- pin: v-else -->) and the route view through
  `RouterView` (`app/src/App.vue:245` <!-- pin: RouterView -->); the
  sign-in gate stays the only pre-sign-in surface
  (`app/src/App.vue:30` <!-- pin: !session.isSignedIn -->).
- B–C: the entire desk stylesheet is the existing `@media screen` block
  (`app/src/App.vue:524` <!-- pin: @media screen -->); no new
  stylesheet, view-scoped screen block, or print rule is introduced
  (print blocks stay at `app/src/views/BookView.vue:1259` <!-- pin: @media print --> and `app/src/views/PrintView.vue:1345` <!-- pin: @media print -->).
- C–D: card and grid anchors carry the zero-minimum/wrap rules under
  the shared screen scope: `.desk-cards` (`app/src/App.vue:741` <!-- pin: .desk-cards -->),
  `.desk-table td` (`app/src/App.vue:783` <!-- pin: .desk-table td -->),
  the card list item (`app/src/App.vue:806` <!-- pin: .desk-cards li -->),
  the Rooms grid (`app/src/App.vue:1700` <!-- pin: rooms-grid -->) and
  `repeat(6, 1fr)` (`app/src/App.vue:1702` <!-- pin: repeat(6, 1fr) -->),
  the Folio grid (`app/src/App.vue:1182` <!-- pin: .folio-layout --> and
  `app/src/App.vue:1184` <!-- pin: 1fr 1fr -->), the Admin rows
  (`app/src/views/AdminView.vue:65` <!-- pin: admin-row -->), the Manage
  row text (`app/src/App.vue:2275` <!-- pin: .manage-row-main -->) and
  room row (`app/src/App.vue:2286` <!-- pin: .manage-room-row -->), and
  the Bookings row (`app/src/App.vue:2617` <!-- pin: .bookings-row -->)
  and detail value (`app/src/App.vue:2738` <!-- pin: .bookings-detail-line dd -->);
  the Main board hook (`app/src/views/DeskView.vue:239` <!-- pin: desk-board -->)
  and room map hook (`app/src/views/DeskView.vue:334` <!-- pin: desk-roommap -->)
  render the shared five-lane/six-column grids.
- D–E: controls stay non-shrinking in the existing flex rows (`flex: 0
  0 auto` on the row action/select/tag) while the text cell takes
  `flex: 1 1 auto; min-width: 0`; the Bookings row-open wraps at
  `app/src/App.vue:2655` <!-- pin: .bookings-row-open -->; the Print
  stay select is bounded inside `PrintView.vue` (`app/src/views/PrintView.vue:2` <!-- pin: print-view -->)
  by screen-only rules.
- E–F: preserved grids stay as pinned: Main card grid
  `repeat(3, minmax(0, 1fr))` (`app/src/App.vue:743` <!-- pin: repeat(3, minmax(0, 1fr)) -->),
  Book top grid `1.3fr 1fr` (`app/src/App.vue:875` <!-- pin: 1.3fr 1fr -->),
  Stay panels `1fr 1fr` (`app/src/App.vue:1030` <!-- pin: 1fr 1fr -->),
  Admin grids `1.2fr 1fr` (`app/src/App.vue:1353` <!-- pin: 1.2fr 1fr -->)
  and `1fr 1fr` (`app/src/App.vue:1360` <!-- pin: 1fr 1fr -->),
  Onboarding `560px` (`app/src/App.vue:1851` <!-- pin: width: 560px -->),
  Manage `1.4fr 1fr` (`app/src/App.vue:2228` <!-- pin: 1.4fr 1fr -->),
  and the D-29 narrow-band rule at
  `app/src/App.vue:2765` <!-- pin: max-width: 1279px -->.
- F–G: the shell keeps its 60px row (`app/src/App.vue:560` <!-- pin: height: 60px -->)
  and the only recorded clipped text is the brand ellipsis
  (`app/src/App.vue:576` <!-- pin: overflow: hidden -->); no rule adds
  a page/card horizontal clip or nested scroll trap, so long lists grow
  the document vertically and scroll at page level.
- G–H–I–J: the guard and evidence record implement `FR-ROB-6`; the
  existing design-facts and DOM-diff suites stay in place and green,
  with any structural pin update re-pinned to the as-built layout (no
  assertion deleted or weakened, no allowlist widened), and the
  `spec-reviewer` gates the spec set with one head-quoting `SPEC-GATE
  PASS` verdict before the implementation PR merges.

### 44.4 Failure and rollback paths

```mermaid
flowchart TD
    F1[Heavy read fails or an action is refused] --> G1[Existing plain-word loading, empty, error, or refusal state renders; retry path unchanged; no write queued  app/src/views/AdminView.vue:217]
    F2[Long unbroken token or long select option arrives] --> G2[Text wraps inside its own box and selects stay bounded to their column; no page overflow and no ellipsized identifying value  FR-ROB-3]
    F3[A break needs behaviour, API, backend, data-model, copy, token, or feature change] --> G3[File a follow-up with screenshot and reproduction; do not fix it here  FR-ROB-5]
    F4[A design-facts or DOM-diff gate would need a deleted or weakened guard] --> G4[Stop: re-pin to as-built only; an allowlist entry is never widened or blanket-exempted  FR-ROB-6]
    R1[Rollback: revert the single implementation PR] --> R2[Previous screen-scoped CSS returns; heavy-data guard, evidence record, refreshed #563 images, and re-pinned guards revert together  FR-ROB-6]
    R2 --> R3[No schema, migration, stored data, API, catalogue, token, or deployment surface to undo  FR-ROB-5]
```

Edge trace (every edge cites code):

- F1–G1: the existing flow states and error regions stay as today (for
  example the Admin config error hook
  `app/src/views/AdminView.vue:217` <!-- pin: admin-config-error -->);
  the change adds no read, write, poll, timeout, or error path, and the
  sign-in gate remains the shared shell gate
  (`app/src/App.vue:30` <!-- pin: !session.isSignedIn -->).
- F2–G2: R2–R5 of 44.1 apply on the same existing hooks — long text
  wraps inside the cell/row/card and a bounded select stays inside its
  column (`app/src/App.vue:1184` <!-- pin: 1fr 1fr --> keeps the Folio
  columns equal even when one side holds a long line; the Print select
  is bounded on `app/src/views/PrintView.vue:2` <!-- pin: print-view -->).
- F3–G3: any required change beyond layout/CSS (product behaviour, API,
  backend, data-model, refusal, copy, token, or feature) is out of
  scope per D-49 and `FR-ROB-5`; it is recorded as a follow-up with its
  screenshot and reproduction, never fixed in this change.
- F4–G4: the design-facts and DOM-diff gates remain as-is
  (`docs/technical/desk-ui-fact-schema.md` is unchanged at
  `schemaVersion: 1`); a structural pin is re-pinned to the as-built
  layout, never deleted or weakened (`FR-ROB-6`).
- R1–R3: reverting the single implementation PR returns the previous
  layout CSS and reverts the heavy-data guard, evidence record,
  refreshed #563 entries/images, and any re-pinned guards together; no
  schema, migration, stored data, API compatibility surface, catalogue,
  token, or deployment surface exists to undo (`FR-ROB-5`).

### 44.5 Explicit technical no-change boundary and supersede pointers

This change is layout/CSS robustness only. All of the following are
confirmed unchanged; the implementation PR must keep them unchanged:

| Surface | Change | Evidence / owner |
|---|---|---|
| Operations and reads/writes | None added, removed, renamed, or re-contracted; every desk screen keeps its current calls, payloads, and call order | `contracts/**` and `docs/technical/api-spec.md` untouched |
| Routes and navigation | None added, removed, or reordered; nine-tab shell, app-only Manage/Bookings tabs, sign-in gate, and Onboarding setup header stay as today | `app/src/router.ts` and `NAV_ITEMS` untouched |
| Request/response fields, status set, error envelope | None changed; no validation or refusal rule changes | `contracts/**`, `docs/technical/api-spec.md`, `docs/technical/error-handling.md` untouched |
| Schema, migrations, stored data, lifecycle, events | None; no entity, field, table, column, index, migration, backfill, stored value, state transition, or event moves | `docs/technical/schema.md` and `docs/architecture/state-machine.md` untouched |
| Services and per-service design notes | None; no file under `services/` or `docs/architecture/services/` changes | integration contract unchanged |
| Desk UI fact contract (`schemaVersion: 1`) | None; layout geometry and dynamic values remain out of scope for the fact schema; its new layout-robustness boundary note records the split | `docs/technical/desk-ui-fact-schema.md`, section 9 |
| Design tokens, component families, copy, catalogue | None; zero new tokens, zero token-value changes, no catalogue key or string changes | `app/src/theme/tokens.ts`, `messages/vi.json`, `messages/en.json` untouched |
| Print | None; screen-scoped fixes stay inside `@media screen`; `@media print` rules, templates, page breaks, and printed values are byte-identical | `app/src/views/BookView.vue:1259` <!-- pin: @media print --> and `app/src/views/PrintView.vue:1345` <!-- pin: @media print --> |
| Owner design files | Read-only, byte-identical | `docs/design/*` untouched (G-SH-5) |

Supersede pointers:

- `docs/product/desk-ui-heavy-data-robustness.md`, its UI contract delta
  in section 4, and `AC-ROB-1`..`AC-ROB-6` in
  `docs/product/acceptance-criteria.md`
  [section 37](../product/acceptance-criteria.md#37-desk-ui-heavy-data-layout-robustness-refs-831)
  own the product scope, data profile, UI contract delta, and
  done-conditions; `docs/requirements/mvp-requirements.md`
  [section 45](../requirements/mvp-requirements.md) (`FR-ROB-1`..
  `FR-ROB-6`, `NFR-ROB-1`, no-change statements 45.2, diagram 45.5)
  owns FR/NFR wording; D-49 in `docs/project/decision-log.md` records
  the owner directive and decision. The earlier desk sections in this
  document (sections 12–15, 22, 43) and HLD sections 11–14 and 34 keep
  their historical records; D-48 board parity and every recorded
  divergence/extra stand unchanged. LLD section 43.6 and HLD section 34
  noted the data-load robustness audit as a separate issue; this
  section 44 (and HLD section 35) is that separate delta.
- Preserved by the same change: G-ST-1 reviewer role select (#567),
  G-BK-1 app-localized Book DatePicker (#581), G-SH-4/D-29 narrow nav
  spacing (#648), G-BM-1/D-28 booking decisions (#648), G-SH-5 with
  `docs/design/*` read-only and untouched, the sign-in gate and account
  disclosure, the offline banner, the app-only Manage/Bookings tabs, the
  DailySheet line, the Move room card (#647/D-27), the app-only
  five-lane room board and Main room-map section, the unknown-floor
  group and Rooms housekeeping buttons, wizard steps 2–4, and the
  recorded flow states.
- Sibling handoffs before the implementation PR merges: `qa-lead` test
  traceability, cases, guard registry, evidence rule, traceability
  matrix, and DOM-diff allowlist note; `release-manager` release and
  rollback note; `spec-reviewer` one head-quoting `SPEC-GATE PASS`
  verdict over the full #831 spec set. `docs/README.md` rows for HLD,
  LLD, and the desk UI fact schema gain the `Refs #831` purpose note
  without a status flip (all are already `active`).

### 44.6 Verification plan

- **App unit/component/lint/build:**
  `cd app && npm ci && npm run build && npm run lint && npm test` —
  existing behaviour and restyle suites stay green with no assertion
  deleted or weakened (`FR-ROB-5`, `FR-ROB-6`).
- **Heavy-data guard:** the 1200px heavy-data Playwright guard (planned
  `app/e2e/heavy-data-layout.spec.ts`) renders the recorded heavy
  fixture at 1200px and asserts, at minimum on Main, Rooms, Folio,
  Admin, Manage, Bookings, and Print, with Stay, Book, and the shell
  where practical: zero document/body horizontal overflow, zero
  off-viewport or clipped elements (excluding the recorded shell brand
  ellipsis), zero text/control overlaps, long-token wrapping, preserved
  grids (Main five-lane board and six-column room map, Rooms
  `repeat(6, 1fr)`, Folio equal columns, Onboarding `560px`), bounded
  selects, non-shrinking 44px controls, usable page vertical scroll, and
  stable load/long-task measurements (`FR-ROB-3`, `FR-ROB-4`,
  `NFR-ROB-1`); surfaces covered by screenshot evidence alone are named
  in the evidence record.
- **Design-facts and DOM-diff gates:**
  `app/e2e/design-facts.spec.ts` and `app/e2e/dom-diff.spec.ts` (with
  `node tests/design-facts/extract-design-facts.mjs --out
  /tmp/design-facts` for the design-side facts) stay in place and green
  on a fresh isolated lab; structural pin updates are re-pins to the
  as-built layout only, and no allowlist entry is widened (`FR-ROB-6`).
- **Catalogue, shell, docs, and tokens gates:**
  `script/catalogue-coverage-check.sh`, `script/shell-served-check.sh`,
  `script/markdown-link-check.sh`, `script/doc-pin-check.sh` over the
  touched docs with content-verified pins (every new pin annotated with
  its symbol keyword and verified on disk),
  `script/harness-conventions-check.sh`, and `git diff --check`.
- **Diff gates:** `docs/design/*` byte-identical; no diff under
  `services/`, `contracts/`, `app/src/theme/tokens.ts`,
  `app/src/router.ts`, `app/src/api/client.ts`, `messages/`,
  `docs/technical/api-spec.md`, `docs/technical/schema.md`,
  `docs/technical/error-handling.md`, or
  `docs/technical/desk-ui-fact-schema.md` beyond the section 9 boundary
  note.
- **Evidence record:** `docs/testing/evidence/831/` carries the
  isolated `hotel-lab-*` seed summary with observed counts,
  `measurements.json`, VI and locale-sensitive EN 1200px screenshots for
  every audited surface, every break's disposition (fixed here or filed
  as a follow-up), and the `down -v` teardown note; the affected
  `docs/testing/evidence/563/` entries/images are refreshed in the same
  PR (`FR-ROB-6`).

### 44.7 Maintain-with-code and re-tier trigger

The implementation PR refreshes every as-built `file:line` pin in this
section, HLD section 35, and the matching `docs/README.md` rows to the
merged tree; `qa-lead` re-pins traceability rows and records the
DOM-diff allowlist note under its own evidence rule. `dev-peer-review`
treats these as findings like any drifted spec: a stale pin; any
operation, route, nav-tab, request/response field, status set, schema
table, lifecycle state, event, token, catalogue, or print change; any
service or contract change; editing `docs/design/*`; a guard deleted,
skipped, weakened, or allowlist widened; a layout fix that masks
overflow with `overflow: hidden`/`clip` or adds a nested scroll trap; a
column count/proportion changed or a card/column removed to avoid a
break; a clipped or length-ellipsized dynamic identifying value in a
card/cell/row; final-value overflow hidden by cropping; a broken screen
left unfixed or unrecorded; or an evidence record whose counts do not
match the seed.

Re-tier trigger: any fix that needs behaviour, API, backend, data-model,
refusal, copy/catalogue, token, feature, route, or print-output change,
a new screen or tab, a change to any #830 parity decision or recorded
divergence/extra, or a new subsystem/contract is a new decision and spec
delta (and an ADR if architectural), not this layout-robustness change.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-1439
