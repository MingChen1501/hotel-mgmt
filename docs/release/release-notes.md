# Release notes — per-release change entries

Status: active. Per-release change entries for the hotel-mgmt MVP,
owned by `release-manager` (row flipped from stub on the first entry,
Refs #646). One entry per change that ships in the release bundle,
written for the delivery team and the hotel owner, newest first. The
install and upgrade procedures an entry refers to are in
`../devops/deployment.md`; the matching rollback note is in
`rollback.md`; the owner-facing steps the desk follows are in
`../operations/runbook.md`. Entries describe behaviour only — a pipeline
or workflow change is never made from here.

## 1. What an entry carries

Every entry states, in this order:

1. **Change and trace.** What changed, the issue it closes, the decision
   it implements, and the risk label the issue carries.
2. **What staff see.** The desk-visible effect in plain words, including
   any new refusal or plain sentence the front desk can meet.
3. **Install/upgrade delta.** Anything the delivery team must carry
   beyond the procedures already in `../devops/deployment.md`
   (configuration values, service addresses, restart order), or
   "nothing beyond the standard upgrade".
4. **Rollback pointer.** The matching note in `rollback.md` and what the
   revert restores.
5. **Evidence state and follow-ups.** Which verification the change
   carries at merge — the guard registry, the stack gates, and the live
   checks that still have to pass before the release is handed over —
   and every obligation the change deliberately leaves open.

An entry never promises behaviour the code does not keep: a claim that
matters for operations cites the implementation or the spec by
`file:line`. Entries are English; the owner-facing sentences quote the
plain words used in `../operations/runbook.md`.

## 2. Unreleased

Nothing has shipped as a versioned release yet; the entries below are
queued for the next bundle. Entries are numbered in the order they were
prepared, not merged; the delivery team reads them as one list.

### 2.1 Departure release and same-day reuse after check-out (Closes #646)

**Change and trace.** A committed check-out now completes the booking
behind the stay: the reservation moves `checked-in -> closed` — the
terminal state `BR-1` and the accepted booking state machine already
name — as part of the same close the desk confirms. Stay calls the new
Reservations provider operation `CheckOutReservation` after its
`in-house -> closed` flip commits, resolving the booking by the
`stay_id` link set at check-in (`services/stay/src/store.ts:260-292`
is the as-built close that completes nothing;
`services/reservations/internal/store/store.go:236-238` is the active
set the booking now leaves). The `CheckOut` response gains the additive
`bookingCompletion` object (`1.0 -> 1.1`), which tells the desk whether
the completion was recorded. No lifecycle state is added: `closed`
already exists in the state CHECK (`services/reservations/migrations/000002_schema.up.sql:29-33`),
so there is no schema migration and no data backfill. Design:
`../architecture/lld.md` section 22; state diagram
`../architecture/state-machine.md` section 1.1; product conditions
`AC-DEP-1`..`AC-DEP-5` (`../product/acceptance-criteria.md` section
15); requirements `FR-DEP-1`..`FR-DEP-5`
(`../requirements/mvp-requirements.md` section 23); decision D-26 in
`../project/decision-log.md`. Risk label: `risk-medium`, tier T2.

**What staff see.** After a check-out the guest's booking reads
completed in the booking history and the reservation calendar, and the
past stay remains in history — it is no longer shown as an active or
checked-in booking. The same room type can be sold for arrival today,
including when the guest left earlier than the recorded departure date:
the departed booking stops blocking availability from the moment the
close commits, and no booking's dates are rewritten. The departed room
follows the unchanged housekeeping path — released dirty, marked
cleaned, then inspected on the Rooms surface — and is then offered for
assignment, so the next guest checks into the same room the same day.
Every refusal keeps its existing plain words and completes nothing: an
open balance without a provenanced approval, an unreadable folio, the
#588 release, the #600 room charge review, and the #601 settlement gate
behave exactly as they do today. When the close commits but the booking
cannot be marked completed, the desk reports the check-out in plain
words without claiming the booking is completed; the handling for that
state and for bookings left stranded by an older bundle is
`../operations/runbook.md`, section 8.

**Install/upgrade delta.** Nothing beyond the standard upgrade
procedure (`../devops/deployment.md` sections 4–5). One bundle-level
service address is added, not a per-hotel setting: the `stay` module
reads `RESERVATIONS_BASE_URL` from the release bundle (default
`http://reservations:8081`), forwards the caller's session token, and
caps the call at two seconds — the same pattern the reservations module
uses for `RATES_BASE_URL`. The completion is fail-soft by design: an
unreachable reservations module does not refuse the close, it leaves
the booking active and visible as a split, so the pre-flight and health
checks now confirm the stay module reaches the reservations module on
the hotel LAN (`../devops/deployment.md` sections 3 and 5). No schema
migration, no data backfill, no restart-order change, and no desk
rebuild beyond the bundle's own; a desk build that predates the field
keeps working because `bookingCompletion` is additive. An installation
upgraded from an older bundle inherits the stranded bookings described
in `../operations/runbook.md` section 8.2 — they are handled there,
never by editing a booking at the desk.

**Rollback pointer.** `rollback.md` [section 5.2](rollback.md): revert
the single implementation PR. The revert restores the previous
behaviour — a close stops completing the booking — and has no data
effect: the `closed` state and the `stay_id` link already exist, so no
migration runs in either direction, and bookings already completed
keep reading completed as valid history (nothing un-completes them).
The #588 release, the #600 room charge, and the #601 settlement gate
are untouched in both directions.

**Evidence state and follow-ups.** The change is T2 and needs the
`spec-reviewer` `SPEC-GATE PASS` on #646 before the implementation PR
opens; the guard registry `DR1`–`DR13` and the evidence rule `DR-E1`
are the `qa-lead` handoff
(`../testing/departure-release-test-traceability.md`), and every one of
those guards is created by the implementation PR, which also re-pins
the existing check-out pins it extends. Verification at merge: the
Reservations stack builds, vets, formats, and tests green, the Stay
stack builds, lints, and tests green, the desk suite and the browser
desk-loop stay green with the #588/#600/#601 cases unchanged,
`script/contract-check.sh` and `script/openapi-route-check.sh` pass
over the new operation and the `1.1` response, and
`script/markdown-link-check.sh` passes. Before
handover, the live lab re-runs the owner scenario (book A, check in,
check out, read A's booking, book B for the same type and date, mark
the room ready, check B in) and records it in the implementation PR
body or on the issue. Deliberately open: no automatic repair for
bookings stranded before this bundle (the D6 reconciliation follow-up,
`../architecture/lld.md` section 22.7, with the interim support step in
`../operations/runbook.md` section 8.2), no `reservation.completed`
event (D5), and no reporting projection on the completed state.

### 2.2 Desk room reassignment and vacated-room release (Refs #647)

**Change and trace.** A check-in now commits only the room the guest is
actually given, and a room the commit set aside for a guest who never
landed is handed back in the same commit window; the Stay screen gains
one `Move room` card that moves an in-house guest to another ready room
and releases the vacated one, so the arrival-time swap (a guest expected
in 101 who arrived in 102) and a mid-stay move are one path
(`AC-REA-2`, `AC-REA-4`). It uses only the operations that already exist
— `AssignRoom`, `MoveRoom`, and `ReleaseRoom`
(`contracts/http/AssignRoom.json`, `MoveRoom.json`, `ReleaseRoom.json`)
— in one documented order: assign the target, move the stay, release the
vacated room, with the target released back to the ready state when a
later step refuses. No new operation, field, lifecycle state, event,
schema, or migration (`../architecture/lld.md` section 23.7). The
`MoveRoom` call the desk now makes is the operation `FR-FDK-3` and
`BR-19` already promised; the arrival-time half is
`FR-REA-1`..`FR-REA-5` (`../requirements/mvp-requirements.md` section
24) against done-conditions `AC-REA-1`..`AC-REA-5`
(`../product/acceptance-criteria.md` section 16), with the desk delta and
its 20-key EN+VI copy in `../product/desk-ui-design-rollout.md` section
6.17, decision D-27 in `../project/decision-log.md`, and risk R-11 in
`../project/risk-register.md`. Risk label: `risk-medium`, tier T2. Issue
#647 is closed by the implementation PR; this entry documents the change
the spec set describes.

**What staff see.** Only the room the guest is in reads occupied after a
check-in: if the desk switched rooms after the panel had loaded the
booked type's ready rooms, the room the panel showed is never taken, and
a check-in that refuses after the room was set aside now says the
check-in was refused and the room is free again — or names the room that
still reads occupied when handing it back itself failed. The Stay screen
gains one `Move room` card below the two existing cards (same styling,
same tokens, no new screen, dialog, or print surface): pick a guest in
house and a ready room, press `Move guest`, and the receipt names the
guest, the old room number, the new room number, and the time in the
hotel's local time. The old room reads vacant and dirty on the next main
board and Rooms-screen load and the new room reads occupied; the stay
stays in house with its folio link, and the move keeps both room numbers
and its time in the stay history. Refusals stay in plain words and never
show an envelope code: a room just taken, a guest no longer in house, a
refused move whose target is free again, an unreadable reply that names
both rooms and asks staff to reload, and a move whose last release failed
("the guest is now in room 102, but room 101 still reads occupied").
Check-in, check-out, the room charge review (#600), the settlement gate
(#601), the departure completion (#646), and room housekeeping behave as
before. A room stranded **before** this release keeps reading **Occupied**
with **Unknown guest** until the delivery team clears it once at the
upgrade (`../operations/runbook.md` section 9).

**Install/upgrade delta.** Nothing beyond the standard upgrade procedure
(`../devops/deployment.md` sections 4–5): no new bundle-level service
address, no per-hotel configuration value, no restart-order change, no
schema migration, and no data backfill. The desk is served from the same
bundle, so the card and the compensating release arrive with it; an older
desk build keeps working because no contract changed, but it keeps the
defect. An installation upgraded from an older bundle inherits the rooms
that build stranded: the delivery team clears them once, before handing
the desk back, per `../operations/runbook.md` sections 9.3 and 9.4
(`../devops/deployment.md` section 4 carries the step), and no automatic
repair or backfill ships with this release.

**Rollback pointer.** `rollback.md` [section 5.1](rollback.md): revert the
single implementation PR. The revert restores the two-panel Stay screen
and the previous behaviour — check-ins stop compensating and the desk
stops calling `MoveRoom` — and has no data effect: the three operations,
the `stay_moves` and room state-history rows already exist, so no
migration runs in either direction and no restore is needed. Rooms the
reverted build strands, and rooms stranded before it, are cleared with
`../operations/runbook.md` section 9.4. The #588 release, the #600 room
charge, the #601 settlement gate, and the #646 departure completion are
untouched in both directions.

**Evidence state and follow-ups.** The change is T2 and needs the
`spec-reviewer` `SPEC-GATE PASS` on #647 before the implementation PR
opens; the guard registry `RR1`–`RR13` and the evidence rule `RR-E1`
(`../testing/arrival-reassign-test-traceability.md`) are the `qa-lead`
handoff, and every one of those guards is a named obligation the
implementation PR creates, re-pinning the #586/#596/#614 commit-window
pins, the #588 release pin, and the retired-hook pin rather than deleting
them. Verification at merge: the Rooms and Stay stacks build, lint, and
test green, the desk suite green with `RR1`–`RR10` plus the existing
pins, the browser desk scenarios green (`RR11`) with the Stay design
facts carrying the decided card (`RR12`), `script/contract-check.sh` and
`script/openapi-route-check.sh` green as a re-run with no contract delta,
the live desk loop (`e2e-single-host`) green over the assign / move /
release chain, `script/catalogue-coverage-check.sh` green over the 20
keys in both locales (`RR13`), and `script/markdown-link-check.sh` green.
Before handover, the lab reproduces the owner scenario, records which path
leaves the stale hold (switch after the preload, switch after a commit, or
a mid-stay move) in the implementation PR body or on the issue, and
records the before/after pair in `../testing/evidence/647/README.md`
(`RR-E1`). Deliberately open: no server-side compensation or retry worker
— a desk closed between setting a room aside and finishing the action
still leaves one room to clear (`../architecture/lld.md` section 23.9,
R12, cleared with `../operations/runbook.md` section 9); no automatic
repair for rooms stranded before this bundle; and no dedicated move-history
list, because no read operation exposes the stay's move rows (a follow-up
issue if the owner wants one).

### 2.3 Server-side reservation price basis (Refs #632)

**Change and trace.** A reservation no longer freezes the price the
request asserts. On both `CreateReservation` and `ModifyReservation` the
reservations module now reads `POST {RATES_BASE_URL}/v1/rates/QuotePrice`
for the effective room type, arrival date, departure date, and named
discount, with the clerk's session token forwarded and the existing
five-second timeout, and freezes the quote's `totalMinor` and the
`discountName` the quote applied; a request that asserts a different
total — lower, higher, or zero for a priced stay — is refused
`PRICE_CHANGED` (409) naming both totals, and a Pricing service that
cannot be read refuses the booking `UPSTREAM_UNAVAILABLE` (503) instead
of freezing an unverified price, so nothing is written in either refusal
(`../architecture/lld.md` section 25.2–25.6; as-built defect trace
`../architecture/services/reservations.md` section 9). The stored
`priceBasis` keeps its shape, and the #600 check-out room charge keeps
posting the frozen total — now a verified one. Done-conditions
`AC-PRC-1`..`AC-PRC-5` (`../product/acceptance-criteria.md` section 18)
with the desk recovery `AC-DSK-20`; requirements `FR-PRC-1`..`FR-PRC-5`
(`../requirements/mvp-requirements.md` section 26); decision ADR-0007
(`../architecture/decisions/adr-0007-server-side-reservation-price-authority.md`,
accepted 2026-11-24 on owner approval) and D-30 in
`../project/decision-log.md`; risk R-15 in
`../project/risk-register.md`. Risk label: `risk-high`, tier T3. No
schema, table, column, migration, backfill, event, lifecycle state, or
stored-shape change (`../architecture/lld.md` section 25.7).

**What staff see.** On the normal path nothing changes: the Book screen
already quotes the stay before the clerk confirms, so the total the
booking freezes is the total the clerk saw, and the confirmation, the
booking history, the calendar, and the printed document keep showing it.
Two plain refusals are new. When the rates changed between the quote on
screen and `Confirm`, the screen says the rate changed while you were
booking, shows the new total, and asks for a second confirmation — only
that second `Confirm` books, and a double click still books once, so the
desk never books a total the clerk has not seen; if the guest declines,
nothing is booked and no room is held, and a re-read that fails says so
and books nothing. When the pricing part of the system cannot be
reached, the booking is refused with the existing plain error sentence
while the screen keeps the quote it showed, and a retry sends the same
booking. The no-rate-price
refusal, the sold-out refusal, the booking-rule refusals, check-in,
check-out, the #600 room charge, the #601 settlement gate, the #646
departure completion, and the #647 room reassignment behave exactly as
before. Bookings already stored keep the total they were stored with,
including totals stored before this bundle: nothing is re-derived,
backfilled, or rewritten, and a reprice happens only when staff change
that booking. The desk-facing steps are `../operations/runbook.md`
section 15.

**Install/upgrade delta.** Nothing beyond the standard upgrade procedure
(`../devops/deployment.md` sections 4–5): no new bundle-level service
address, no per-hotel configuration value, no restart-order change, no
schema migration, no data backfill, and no desk rebuild beyond the
bundle's own (an older desk build keeps working: `priceBasis` is relaxed,
not removed, and the new codes only ever appear on a refusal). What does
change is the dependency: the booking path needs the rates module on
every create and modify. The reservations module's existing
`RATES_BASE_URL` (`deploy/compose.yaml:46`, default
`http://rates:8082`) must be reachable from it, and while rates is
unreachable the desk can neither book nor modify — reading bookings,
cancellations, check-in, and check-out keep working. The pre-flight
(`../devops/deployment.md` section 5) and the health check (section 3
step 5) now confirm that reachability, and the pre-flight runs before
every install and upgrade. An installation upgraded from an older bundle
inherits bookings frozen at a caller-supplied total; they are handled per
`../operations/runbook.md` section 15.3, never by editing a booking at
the desk and never by a bulk correction.

**Rollback pointer.** `rollback.md` [section 5.3](rollback.md): revert
the single implementation PR and redeploy the bundle. No data effect: no
schema, column, migration, or stored shape changes in either direction,
bookings already frozen at a quote keep their totals, and no
configuration value has to be removed because `RATES_BASE_URL` already
existed. The desk's price-changed branch is inert when the service never
raises the code, so the former desk-supplied price returns with no data
migration and no desk rebuild. The revert restores the original finding:
a caller that bypasses the desk can freeze any total again, and the #600
room charge posts it.

**Evidence state and follow-ups.** The change is T3 and `risk-high`: it
needs the ADR-0007 record (accepted 2026-11-24) plus the
`spec-reviewer` `SPEC-GATE PASS` on #632 before the implementation PR
merges, and the owner merges it personally. The guard registry
`PA1`–`PA14`, cases `PA-1`..`PA-8`, and the evidence rule `PA-E1` are the
`qa-lead` handoff (`../testing/price-authority-test-traceability.md`);
every one of those guards is created by the implementation PR, which also
rewires the two service pins that today assert the caller-supplied total
(`services/reservations/internal/service/service_test.go:46-61`,
`:139-155`) rather than deleting them. Verification at merge: the
Reservations stack builds, vets, formats, and tests green; the Rates
stack green as a re-run with no delta; `script/contract-check.sh` green
over the one new envelope code (`PRICE_CHANGED`, 409) and the advisory
`priceBasis` delta, which add no second version bump: `CreateReservation`
already carries `1.2` and `ModifyReservation` `1.1` from the availability
delta, and `UPSTREAM_UNAVAILABLE` (503) was already registered by #627,
so only its `when` sentence extends (`../architecture/lld.md`
section 25.7); `script/openapi-route-check.sh` green over the mirrored operations;
`script/catalogue-coverage-check.sh` green over the new refusal sentence
in both locales; `script/markdown-link-check.sh` green; the desk suite
and the browser desk loop green with the #588/#600/#601/#646/#647 pins
unchanged; and the lab records the forged-low and unreadable-Pricing
before/after pair in `../testing/evidence/632/README.md` (`PA-E1`) with
the slice row in `../testing/test-report.md`. Deliberately open: no
backfill or re-derivation for bookings frozen before this bundle
(`../architecture/lld.md` section 25.9); a rates outage now refuses
bookings until it clears, mitigated by an availability alert rather than
a cached total (R9 — the alert is an obligation for
`../operations/monitoring-alerting.md` when the first exporter lands,
and until then the desk reports it per `../operations/runbook.md`
section 7); and the availability decision stays with its own issue.
### 2.4 Server-side reservation availability (Refs #631, ADR-0006)

**Change and trace.** Audit finding R1 (the #625 class): a
`CreateReservation` / `ModifyReservation` request decided the overbooking
outcome with its own `sellableUnits` field, so a caller that sent a large
number overbooked without ever seeing `CONFLICT`. The booking guard now
derives its ceiling server-side from the recorded room inventory: Rooms
answers `POST /v1/rooms/CheckRoomTypeSellability` for the effective room
type and stay dates, and the ceiling is `totalCount - len(blockedRooms)`.
The request's `sellableUnits` stays in the contract as an advisory field:
it is shape-checked when present and never reaches the guard. Design:
`../architecture/lld.md` section 26; decision
`../architecture/decisions/adr-0006-server-side-availability-derivation.md`;
product conditions `AC-OVB-1`..`AC-OVB-3`
(`../product/acceptance-criteria.md` section 19). Risk label:
`risk-high` — booking-path integrity on the money/occupancy line, so it
needs explicit owner approval and the owner merges manually.

**What staff see.**

- A sold-out room type refuses a booking exactly as before: one refusal
  naming the room type and the dates, and no booking is created
  (`CONFLICT`, 409). The desk's own availability pre-check and the
  sold-out wording are unchanged.
- A room type that still has sellable units accepts the booking even when
  the number the desk sends is small, absent, or stale — the desk cannot
  refuse a bookable stay by sending a low number, and cannot overbook by
  sending a high one.
- When the recorded room inventory cannot be read at all, the booking (or
  the date/room-type change on an existing booking) is refused with
  `UPSTREAM_UNAVAILABLE` (503) instead of being guessed through. Nothing
  is written. This is a fault, not a sold-out answer, and the runbook
  splits the two for the front desk: `../operations/runbook.md`,
  section 11. Check-in, check-out, charge posting, payments, printing,
  and every existing booking keep working during such a fault.
- The desk continues to send `sellableUnits` in the request. It is now
  advisory, so a desk build that predates this change keeps working
  against the new server and vice versa.

**Install/upgrade delta.** The reservations module gains one bundle-level
variable, `ROOMS_BASE_URL` (bundle default `http://rooms:8085`, wired
beside `RATES_BASE_URL` in `deploy/compose.yaml:46`; boot wiring
`services/reservations/cmd/server/main.go:45-49`). It is a bundle default,
not a per-hotel value: the standard upgrade carries it automatically, and
only the small-cluster placement changes it when the Rooms module moves
hosts (`../devops/deployment.md`, section 2). Restart order, pre-flight
checks, and the health-check step are updated in the same change
(`../devops/deployment.md`, sections 3 and 5) because a booking now needs
the Rooms module reachable on the hotel LAN. No database schema,
migration, seed, or event-payload change exists in either direction.

**Rollback pointer.** Revert the single implementation PR; the previous
guard behaviour returns with the request's number and no data has to be
undone. Full note and the post-rollback checks: `rollback.md`,
section 5.4. Because the revert re-opens audit finding R1, it is an
owner-approved action, not a routine one.

**Evidence state.** Guards the implementing PR must carry (and the
`qa-lead` traceability must cite at the merged head): inflated
`sellableUnits` on create and on modify still answer `CONFLICT` with
nothing written; a low or absent number refuses nothing; a zero-capacity
room type answers `CONFLICT`, never 503; an unreadable, timing-out, 5xx,
malformed, or unwired capacity source answers `UPSTREAM_UNAVAILABLE`
with `{upstream: "rooms", operation: "CheckRoomTypeSellability"}`;
Rooms 4xx envelopes pass through unchanged; two simultaneous last-unit
attempts yield exactly one 200 and one `CONFLICT`; an idempotent replay
consumes no second unit. Stack gates: `services/reservations` build, test,
vet, `gofmt`; `services/rooms` build, test, lint;
`script/contract-check.sh`; `script/markdown-link-check.sh`. Live gate:
the desk-loop booking step and the browser end-to-end booking spec stay
green, and the end-to-end reservation check in the upgrade procedure
(`../devops/deployment.md`, section 4 step 6) proves the capacity read
works on the deployed bundle.

**Follow-ups (not carried by this change).** No alerting signal exists
yet for a rising `UPSTREAM_UNAVAILABLE` rate on bookings: the monitoring
and alerting spec stays a stub until the first exporter lands (see the
DevOps table in `../README.md`), so the fault is detected by the desk and
triaged with `../operations/runbook.md`, section 11. A capacity-specific
desk sentence and a per-night ceiling are separate changes (residual
risks R-OVB-1 and R-OVB-2, `../architecture/lld.md` section 26.7);
neither is promised here.

### 2.6 Folio writes refuse a stay Billing cannot verify (Refs #634)

**Change and trace.** Billing now reads the stay before it writes money.
Today `ensureFolio` creates a folio for any UUID `stayId` it is handed,
with no Stay read, and the four folio routes reach it with the caller's
id (`services/billing/src/main/java/com/hotel/billing/repo/BillingRepository.java:65-71`
reached from
`services/billing/src/main/java/com/hotel/billing/service/BillingService.java:121`
`GetFolioBalance`, `:142` `PostCharge`, `:176` `RecordPayment`, `:264`
`RecordOpenBalanceApproval`), so a charge, a payment, or an
open-balance approval can be written against a stay that does not exist
or is already closed — an orphan folio Stay's check-out gate never
reads, and money rows with no stay behind them. From #634 on
`PostCharge`, `RecordPayment`, and `RecordOpenBalanceApproval` call the
already-registered C8 read `GetStayRef`
(`POST {STAY_BASE_URL}/v1/stay/GetStayRef`;
`services/stay/src/store.ts:406-423` refuses an unknown stay with
`NOT_FOUND` and anything outside `in-house` with `STATE_ILLEGAL`) on
every request, before the idempotency claim and before any insert, and
`GetFolioBalance` calls it only when the stay carries no folio — a
folio Billing already holds is served from Billing in every stay state,
so the departure invoice and its receipts keep printing. An unknown
stay refuses `NOT_FOUND` (404), a stay outside `in-house` refuses
`STATE_ILLEGAL` (422) naming the state, an unreadable Stay refuses
`UPSTREAM_UNAVAILABLE` (503), and a malformed id keeps
`VALIDATION_FAILED` naming `stayId`; no new operation, request or
response field, event, schema, migration, or backfill exists. The four
folio contracts gain the three codes additively (`1.0 -> 1.1`) and
`contracts/errors/envelope.json` registers `UPSTREAM_UNAVAILABLE` with
its `503` mapping — the drift ADR-0005 already named. Design:
`../architecture/decisions/adr-0008-folio-write-stay-verification.md`
(accepted 2026-11-26), `../architecture/lld.md` section 27,
`../architecture/hld.md`
section 20, seam `../technical/integration.md` C8, refusals
`../technical/error-handling.md` section 5; product conditions
`AC-FWV-1`..`AC-FWV-7` (`../product/acceptance-criteria.md` section 20),
desk delta and copy `../product/desk-ui-design-rollout.md` section 6.21,
decision D-32 in `../project/decision-log.md`; requirements
`FR-FWV-1`..`FR-FWV-5` (`../requirements/mvp-requirements.md` section
28). Risk label: `risk-medium`, tier T3 — ADR-0008 is accepted
(owner, 2026-11-26) and #634 carries a `SPEC-GATE PASS` before the
implementation PR merges.

**What staff see.** A folio write no longer depends on the id the desk
happens to send. Three plain sentences are added in both locales and
none shows a code, a status, or a trace: "No stay matches that ID, so
nothing was recorded. Check the stay ID and try again."
(`desk.folio.refused_unknown_stay`), "That stay is already checked out,
so nothing was recorded. Charges and payments cannot be added after
check-out." (`desk.folio.refused_closed_stay`), and "The stay could not
be checked, so nothing was recorded. Try again."
(`desk.folio.refused_unreadable_stay`). Everything the desk does today
keeps working: opening the balance of a fresh check-in still creates the
folio at zero balance, a charge, a payment, and an open-balance approval
on a guest in house still commit with the same line, balance movement,
and receipt, and a departed stay's folio balance, invoice, and receipts
still open and print without asking the stay module at all. What changes
is the money path against a stay Billing cannot verify: a charge, a
payment, or an approval against an unknown id or against a stay already
checked out is refused and nothing is recorded, which also means a
retried charge whose first attempt landed before the close now refuses
while the recorded line stays on the folio. Because every write verifies
the stay, an approved open balance can no longer be settled by a folio
write **after** the guest leaves — take the payment before completing
the check-out; a late-settlement path is a named consequence with its
own follow-up, out of scope here. While the stay module cannot be
reached, the three writes and a first, folio-less balance read refuse
with the "could not be checked" sentence and nothing is recorded
(fail-closed by design); the desk work that keeps guests moving and the
paper list to keep are `../operations/runbook.md`, section 14.

**Install/upgrade delta.** Nothing beyond the standard upgrade procedure
(`../devops/deployment.md` sections 4–5). One bundle-level service
address is added, not a per-hotel setting: the `billing` module reads
`STAY_BASE_URL` from the release bundle (default `http://stay:8084`, the
port the stay module already publishes, `deploy/compose.yaml:81`),
forwards the caller's session token, and caps the call at two seconds —
inside `NFR-PERF-1`'s three-second action bound and the same pattern the
stay module uses for `RESERVATIONS_BASE_URL`. The call is fail-closed,
unlike the #646 completion: an unreachable stay module refuses the folio
write rather than writing an unverified folio, so the pre-flight and
health checks now confirm the billing module reaches the stay module on
the hotel LAN (`../devops/deployment.md` sections 3 and 5). No schema
migration, no data backfill, no restart-order change, and no desk
rebuild beyond the bundle's own: the contract change is error-code
additive, so a desk build that predates the field keeps working, but it
shows its generic "the request could not be completed" fallback instead
of the three new sentences. Folios an older bundle already wrote against
a stay that does not exist stay as they are — this change prevents new
ones and ships no deletion, migration, or repair
(`../operations/runbook.md` section 14.4 is the read-only inventory step
for support).

**Rollback pointer.** `rollback.md` [section 5.6](rollback.md): revert
the single implementation PR. The revert restores the previous
ensure-on-first-use behaviour — a folio is created and money is written
for the id the caller sends, with no Stay read — and has no data effect:
no table, column, or migration exists on this path in either direction,
so no migration runs and no restore is needed. Folios already written,
already-orphaned ones included, stay as they are; the four folio
contracts return to `1.0` with the code, and the desk loses the three
refusal sentences and falls back to its generic sentence. The #588
release, the #600 room charge, the #601 settlement gate, the changes of
#646 and #647 are untouched in both directions, and `STAY_BASE_URL`
stops being read.

**Evidence state and follow-ups.** The change is T3 and needs the
`spec-reviewer` `SPEC-GATE PASS` on #634 before the implementation PR
merges; ADR-0008 is accepted (owner, 2026-11-26). The guard registry
`FW1`–`FW13` and the evidence rule `FW-E1`
(`../testing/folio-write-verification-test-traceability.md`) are the
`qa-lead` handoff, and every one of those guards is an obligation the
implementation PR creates; the `AC-BIL-*`, `AC-DSK-*`, `AC-CKO-*`,
`AC-DEP-*`, and `AC-REA-*` pins that must stay green unchanged are
listed there. Verification at merge: `cd services/billing && mvn
verify`; `cd services/stay && npm ci && npm run build && npm test &&
npm run lint`; the desk suite with the `FolioView` and `PrintView` pins
green; `script/contract-check.sh` and `script/openapi-route-check.sh`
over the four `1.1` contracts and the envelope registration;
`script/catalogue-coverage-check.sh` over the three keys in both
locales; the live desk loop `script/e2e-desk-loop.sh` with the
post-close refusal step and an unchanged row count for the closed stay;
and `script/markdown-link-check.sh`. Before handover, the lab re-runs
the finding both ways — an orphan folio for a random UUID before the
change, and the same write refused with no row after it — and records
the before/after pair in `../testing/evidence/634/README.md` and the
slice in `../testing/test-report.md` (`FW-E1`). Deliberately open: no
late-settlement path for an open balance approved at check-out and paid
after the departure (its own decision and issue); no cleanup, backfill,
or repair of orphan folios an older bundle wrote; no cached, mirrored,
or offline replica of stay state inside Billing (`NFR-AVL-1` does not
extend to a fact that decides money); and the availability alert that is
R8's mitigation (`../technical/security-threat-model.md` section 8) is
not shipped with this change — `../operations/monitoring-alerting.md`
stays a stub until the first exporter lands (ADR-0001), so until then
the desk's refused-write reports and the support check in
`../operations/runbook.md` section 14.4 are the watch.

### 2.7 Admin refuses to boot without its per-sale signing key and boot secret (Refs #638)

**Change and trace.** Audit finding A1: two Admin secrets used to fall
back to published constants. The session signing key became
`dev-only-change-me`
(`services/admin/src/store.ts:234`, the same expression in
`services/admin/src/pgstore.ts:72`), and the boot owner secret became
`change-me` (`services/admin/src/server.ts:119-123`). A deployment that
forgot either variable booted instead of refusing: every session was
signed with a key printed in this repository, so the signature proved
nothing and only the token id stood between a leaked token and a
session, and the boot seeded a live owner account whose password is
public — a full takeover of booking, folio, and user administration.
Nothing in the bundle provisioned the signing key at all
(`deploy/compose.yaml:141-149`), and both production gates checked two
secrets, not three (`script/preflight.sh:63-73`,
`deploy/ansible/playbook.yaml:36-44`). From #638 one resolver runs as
the first statement of `main` (`services/admin/src/bootConfig.ts`, called
from `services/admin/src/index.ts:16`): outside the explicit
`ADMIN_DEV_MODE=1` switch the service exits `1` before it builds a
store, connects to Postgres, applies a migration, seeds the owner, or
opens its port, printing one plain line that names the unusable variable
(`admin: refusing to boot: <VARIABLE> is unset, empty, or a published
default; …`). A value on the deployment's existing denylist
(`change-me`, `change-me-dev-only`, `password`, `hotel`,
`hotel-dev-only`) counts as unusable; `ADMIN_TOKEN_KEY` is checked
before `ADMIN_BOOT_SECRET`; the compiled-in fallbacks and the keyless
`createServiceServer` default store are deleted, and the bundle,
pre-flight, Ansible pre-check, and the three CI e2e jobs carry the third
per-sale secret. `NODE_ENV` decides nothing in either direction.
Design: `../architecture/lld.md` section 39,
`../architecture/hld.md` section 31, the Admin design's Operations
delta (`../architecture/services/admin.md` section 7), threat model
R12 (`../technical/security-threat-model.md` sections 4, 5, and 8);
product conditions `AC-BOOT-1`..`AC-BOOT-5`
(`../product/acceptance-criteria.md` section 32), decision D-44
(`../project/decision-log.md`), risk R-25
(`../project/risk-register.md`); requirements `FR-BOOT-1`..`FR-BOOT-5`
and `BR-70` (`../requirements/mvp-requirements.md` section 40,
`../requirements/business-rules.md`). Risk label: `risk-high`, tier T4
— the change touches credentials and a fail-closed boot can stop a
deployment that relied on the defaults, so it needs explicit owner
approval and the owner merges it.

**What staff see.** In normal operation, nothing new at the desk: with
the secrets provisioned, sign-in, config, rooms, and users behave as
today. The refusal is an operator event at startup, not a desk sentence
— there is no request at that point, so no envelope, status, or
catalogue key is added and no screen gains a new message. Three effects
are visible and expected. First, an installation that had been signing
sessions with the published default signs everyone out once on its first
boot with a real key, and staff sign in again (bounded by the 15-minute
idle rule) — normal, not a fault. Second, an installation whose compose
fallback seeded the owner with `change-me-dev-only` now refuses to start
until a real `ADMIN_BOOT_SECRET` is provisioned, which surfaces at the
upgrade instead of leaving a publicly known owner password in service.
Third, the stored owner password does not change by upgrading: the seed
is `INSERT … ON CONFLICT DO NOTHING`
(`services/admin/src/pgstore.ts:90-110`), so an installation that once
booted on the default keeps that hash until the owner rotates it through
`ChangeSecret` (`../devops/local-dev-setup.md` section 7). Rotate it at
the upgrade if the install ever booted on a published default — this
release stops new ones and rewrites none.

**Install/upgrade delta.** One new required environment value, and no
per-hotel configuration change. `ADMIN_TOKEN_KEY` joins `DB_PASSWORD`
and `ADMIN_BOOT_SECRET` as a per-sale secret generated per property,
handed over sealed and recorded at handover
(`../devops/deployment.md` section 2); `deploy/compose.yaml` supplies no
fallback for either Admin secret; `script/preflight.sh` and the Ansible
pre-check refuse a missing, empty, or published value for all three and
refuse a host that has `ADMIN_DEV_MODE` set. Provision the two Admin
secrets **before** the upgrade starts — before the pre-flight and before
any module container starts — because Admin is the sign-in service and a
host that skips a variable leaves the desk unable to sign in until it is
set (`../devops/deployment.md` section 4, `../operations/runbook.md`
section 16). No schema migration, no data backfill, no restart-order
change, and no desk rebuild: a refused boot writes nothing at all. The
local and CI paths carry explicit values rather than the switch
(`../devops/local-dev-setup.md` section 3,
`../devops/ci-cd.md` section 4); the Admin suite still needs neither
variable. One trap worth naming: the switch is dev/test only — setting
`ADMIN_DEV_MODE=1` on a sale restores both published defaults and is
refused by both production gates.

**Rollback pointer.** `rollback.md` [section 5.7](rollback.md): revert
the single implementation PR. The revert restores both published
defaults — a boot without `ADMIN_TOKEN_KEY` signs sessions with
`dev-only-change-me` and a boot without `ADMIN_BOOT_SECRET` seeds
`change-me` — so it is a security regression, an emergency measure until
a corrected release ships, never a routine rollback. It has no data
effect: no table, column, migration, or backfill exists on this path in
either direction, and a host that keeps `ADMIN_TOKEN_KEY` in its env
file after the revert is unaffected because the old code ignores it.

**Evidence state and follow-ups.** The spec set is this stack (#781
product, #782 requirements, #783 architecture, #784 testing, and this
release/ops delta) and the implementation PR merges only after
`spec-reviewer` posts `SPEC-GATE PASS`; the owner approves the
`risk-high` change and merges it manually. The guard registry
`BOOT1`–`BOOT5` and the evidence rule `BOOT-E1`
(`../testing/admin-fail-closed-boot-test-traceability.md`) are the
`qa-lead` handoff, and every one of those guards is an obligation the
implementation PR creates. Verification at merge: `cd services/admin &&
npm ci && npm run build && npm test && npm run lint` with neither
`ADMIN_TOKEN_KEY` nor `ADMIN_BOOT_SECRET` exported; the two fail-closed
boots and the switch path exercised by `BOOT1`–`BOOT3`; `grep -rn
ADMIN_TOKEN_KEY services/admin/src` naming the resolver only;
`script/test-preflight-fail-closed.sh` with the key and switch cases;
`script/contract-check.sh` (no contract or fixture change);
`script/catalogue-coverage-check.sh` (no key added);
`script/markdown-link-check.sh`; `script/harness-conventions-check.sh`;
and the live desk loop `script/e2e-desk-loop.sh` booting with explicit
non-default values and no switch. Deliberately open: rotating the owner
secret on an installation that booted on a published default (an owner
action through `ChangeSecret`, no release mechanism); a key length or
strength policy (no bound exists and inventing one is its own decision);
secret rotation, secret storage, or a secret manager; the identity
hardening slice that replaces the token with a resolved identity; the
`DB_PASSWORD` compose fallback, which the same pre-flight already
refuses; and a monitoring alert on refused boots — no exporter ships
with this bundle, so until `../operations/monitoring-alerting.md`
leaves stub status the watch is the container state and the log line
recorded in `../operations/runbook.md` section 16.

### 2.8 Room and room-type `features` carry a declared object bound (Refs #774)

**Change and trace.** The LLD already promised `VALIDATION_FAILED` for
`UpsertRoom` and `UpsertRoomType` (`../architecture/lld.md:236`), while
both contracts declared `features` as an open object with no key count,
key shape, or value type, and both stores kept any non-null object and
silently reported success for every other present value — a string,
number, boolean, or `null` kept the stored object or stored `{}`, and an
array was stored. From #774 the two inventory writes apply one declared
bound: a present `features` is one plain object of at most 16 own string
keys of 1–64 UTF-16 code units whose values are a string of at most 256
UTF-16 code units, a finite number, or a boolean; every other present
value is refused `VALIDATION_FAILED` (400) with `details.field:
"features"` and one plain catalogue sentence, before any row is built or
any transaction opens, with nothing written and no `room-upserted`
event. An omitted `features` keeps today's meaning — a create stores
`{}` and an update keeps the stored object — and a present `null` is
refused rather than coerced, because coercing it to `{}` would silently
wipe a stored object. The owner picked **option B** (the #640
`contact`/`preferences` shape) on 2026-12-15, so the promised refusal now
has a rule behind it instead of an invented one. No caller sends
`features` today (`app/src/views/ManageView.vue:1092`;
`../product/rooms-rates-management.md:126`), which is why nothing
desk-visible moves. Design: `../architecture/lld.md` section 42 and the
as-built delta in `../architecture/services/rooms.md` section 13; both
request manifests (`contracts/http/UpsertRoom.json`,
`UpsertRoomType.json`), `../technical/api-spec.md` section 2, and
`../technical/schema.md` section 3; product conditions `AC-FEA-1`..`AC-FEA-3`
(`../product/acceptance-criteria.md` section 35), decision D-47
(`../project/decision-log.md`), risk R-28
(`../project/risk-register.md`); requirements `FR-FEA-1`..`FR-FEA-4`
and the no-change NFR statement (`../requirements/mvp-requirements.md`
section 43), `BR-73` (`../requirements/business-rules.md`), and the Room
and Room type entries (`../requirements/data-dictionary.md` sections 8
and 9). Risk label: `risk-low`, tier T2, with `owner-review` on the
issue — the owner recorded option B, and that label routes the item to
the owner without raising the merge bar
(`../project/issue-conventions.md`), so the change merges through the
normal gate.

**What staff see.** Nothing new at the desk. The manage screen posts
only the fields the manager filled and never `features`, and it does not
render the stored object either, so no save a manager or the front desk
performs can meet the refusal: every room and room-type create and
update keeps today's behaviour, including an update that leaves the
stored object in place. The refusal is a caller-side answer. An API
caller that sends a `features` value outside the shape now receives
`400 VALIDATION_FAILED` naming `features` instead of the old silent
success, which is the defect this closes: a string, number, boolean, or
`null` used to be reported as success while the stored object was kept
or `{}` was stored, and an array or an over-large object was stored
without comment. No screen, control, status set, or print rule changes
and no desk sentence is added; the one new plain sentence exists for the
caller that sends `features`. A `features` object already stored outside
the bound — an array, a nested object, a non-finite number, or an
over-long value written before this change — keeps reading exactly as
stored in both stores; nothing re-validates, rewrites, migrates,
backfills, or truncates it. The response shape stays open on purpose:
the room-type response keeps the open object because a stored value may
fall outside the write shape (`contracts/http/UpsertRoomType.json:30`).

**Install/upgrade delta.** Nothing beyond the standard upgrade. No
schema migration, no data backfill, no configuration value, no service
address, no restart-order change, no desk rebuild, and no new pre-flight
check: the `features` columns stay plain JSONB and the rule lives in
module logic (`../technical/schema.md` section 3;
`../architecture/lld.md` section 42.5). The 16/64/256 bounds are fixed
code constants, never a per-hotel setting, an environment variable, or a
deployment file, so the hotel's configuration set is re-applied
unchanged. The 65 536-byte body ceiling (`BR-60`) is untouched; the
field rule is now the operative bound (worst case ≈ 5.2 KiB, far below
it). No operating step is added either: the refusal cannot reach a desk
action, so `../operations/runbook.md` gains no section for it.

**Rollback pointer.** `rollback.md` [section 5.8](rollback.md): revert
the single implementation PR. The revert restores the `typeof`-only
accept-any-object behaviour, so a caller sending an out-of-bound or
non-object `features` is silently accepted again — the stored object is
kept or `{}` is stored — which is the defect this change closes. It has
no data effect: no table, column, migration, or backfill exists on this
path in either direction, and a stored object written outside the bound
reads exactly the same before, during, and after the revert because no
read path ever validated it and nothing rewrites it. The change is
`risk-low`, so it rolls back on the normal merge gate, without owner
approval.

**Evidence state and follow-ups.** The spec set is this stack (#818
product, #819 requirements, #820 architecture, #821 testing, and this
release delta), and the implementation PR merges only after
`spec-reviewer` posts `SPEC-GATE PASS`. The guard registry
`G-FEA-1`–`G-FEA-12`, the owner cases `FEA-1`..`FEA-8`, the
residual-risk record `FEA-R1`, and the evidence rule `FEA-E1`
(`../testing/features-bounds-test-traceability.md`) are the `qa-lead`
handoff; every guard is an obligation the implementation PR creates,
and `qa-lead` re-pins the rows at the merged head. Verification at
merge: `cd services/rooms && npm ci && npm run build && npm test &&
npm run lint`, run both without and with `TEST_PG_URL` so the in-memory
and Postgres halves both execute (the `postgres-parity (rooms, node)`
CI job carries the Postgres half); `FEA-1` boundary shape accepted,
`FEA-2`..`FEA-5` every refusal class answering `details.field:
"features"` and never a 500, `FEA-6` omitted-means-today, `FEA-7` store
parity with the row-count proof, and `FEA-8` legacy objects reading
unchanged with no migration or `CHECK` added; `script/contract-check.sh`
(both manifests carry the bounded shape and the `features` error text);
`script/catalogue-coverage-check.sh` (the new sentence resolves in EN
and VI); `script/markdown-link-check.sh`;
`script/harness-conventions-check.sh`; `script/doc-pin-check.sh` over
the touched doc set with every new pin content-verified; and the pins
that must stay green — the #640 guest payload bounds, the #637 capacity
guards, the #773 release-target guards, the manage-screen guard, and the
e2e manage flow. Deliberately open: a `features` field on rate plans (no
such field exists today; it would be its own decision); relaxing the
16/64/256 constants, allowing nested objects or arrays, or moving the
bounds into configuration (a new decision and a re-tier per
`../architecture/lld.md` section 42.6); a mechanism to correct an object
already stored outside the bound — none is added, and because the desk
omits `features`, a desk update keeps the stored object while only a
caller writing inside the shape replaces it; and the over-tightening
risk R-28 for a future value longer than a short string
(`../project/risk-register.md`).

### 2.9 Desk UI 100% board parity (Closes #830)

**Change and trace.** The owner directive of 2026-12-20 after the
refreshed #563 desk UI audit at master `1195b9b` (audit comment
6722330389) — "Nearly identical is not acceptable; it must be 100%
identical, and the interface must stay smooth when data flows in
without breaking." — closes the eight recorded app-vs-board divergences
that were not owner-requested/decided, in one UI/copy/layout parity
change: G-MG-1 (Manage's numbered `h2` section headings), G-MN-1
(Main's separate `Chờ kiểm tra` card), G-MN-2 (Main's headerless
two-cell stay rows), G-MN-3 (Main copy `Làm mới` / `Phòng ngừng sử
dụng`), G-OB-1 (Onboarding's `Thiết lập khách sạn` setup header),
G-RM-1 (Rooms' bare chip labels), G-ST-2 (Stay's conditional check-in
status line), and G-AD-2 (Admin's curated three-row configuration
summary). Decision D-48 in `../project/decision-log.md`; product scope,
UI contract delta, catalogue table, and preserved list in
`../product/desk-ui-design-rollout.md` section 6.23; done-conditions
`AC-PAR-1`..`AC-PAR-10` in `../product/acceptance-criteria.md`
section 36 (with the matching re-baseline pointers on `AC-RST-1`,
`AC-RST-2`, `AC-RST-4`, `AC-RST-6`, `AC-RST-7`, and `AC-MANAGE-2`);
requirements `FR-PAR-1`..`FR-PAR-10` in
`../requirements/mvp-requirements.md` section 44; architecture delta
and per-flow diagrams in `../architecture/hld.md` section 34 and
`../architecture/lld.md` section 43; test traceability in
`../testing/desk-ui-parity-test-traceability.md`. No product
behaviour, API, operation, route, request/response field, status set,
error envelope, schema, migration, stored value, lifecycle state,
event, token, component family, or print output changes, and no MVP
row moves. The owner design files under `../design/` stay read-only
and byte-identical. Risk label: `risk-low`, tier T2 (issue #830 labels
`fix`, `risk-low`). The implementation PR delivers this change; this
entry documents the change the spec set describes.

**What staff see.** The affected desk screens now match the owner
design boards at 1200px in both locales, with no action, refusal, or
read changed:

- **Manage.** Each card group sits under the approved
  `RoomsRates.dc.md` board's numbered `h2` heading in setup order:
  `1. Loại phòng` / `1. Room types`, `2. Phòng và tầng` / `2. Rooms
  and floors`, and `3. Giá theo ngày` / `3. Nightly prices`; the card
  `h3` titles, controls, and empty/no-price/refusal states stay.
- **Main.** The second card row again carries three cards in board
  order — `Phòng cần dọn` (dirty rooms), `Chờ kiểm tra` / `Awaiting
  inspection` (awaiting-inspection rooms), and `Phòng ngừng sử dụng`
  (out-of-service rooms) — each with its own list, row action, and
  empty line instead of the merged clean-up list; the three stay cards
  render headerless plain two-cell rows with the same values and order;
  and the copy reads `Làm mới` (`Refresh`) and `Phòng ngừng sử dụng`
  (`Rooms out of service`) with the aligned out-of-service empty line
  and refresh instructions.
- **Onboarding.** `/onboarding` renders the board's `60px` teal setup
  header labelled `Thiết lập khách sạn` / `Hotel setup` with no tab
  row instead of the nine-tab shell; the locale pill, account
  disclosure, wizard column, steps 1–4, and step-1 copy stay as today.
- **Rooms.** The shared chip labels are the board's bare terms
  `Sẵn sàng`, `Có khách`, `Cần dọn`, `Chờ kiểm tra`, and `Ngừng sử
  dụng` (EN `Ready`, `Occupied`, `Needs cleaning`, `Awaiting
  inspection`, `Out of service`); because the Main room-map chips and
  badges share those keys, their labels move with the Rooms map, while
  counts, tints, notes, actions, floor grouping, and the app-only
  five-lane board labels stay.
- **Stay.** The check-in card renders the status paragraph only when it
  has text, removing the always-rendered blank strip under the
  check-in button; a populated status keeps its test id,
  `role="status"`, and existing wording.
- **Admin.** The configuration card is the board's curated three-row
  summary — Config version, Check-in time, Check-out time, in that
  order, with the live `GetHotelConfig` values and `—` when a time is
  absent — and no other live config row or raw camelCase key/JSON value
  renders.

Every owner-requested/decided divergence and app-required extra
outside the eight closed gaps remains unchanged: the G-ST-1 reviewer
role select (#567), the G-BK-1 app-localized Book DatePicker (#581),
the G-SH-4 narrow nav spacing (D-29 / #648), the G-BM-1 / D-28 booking
decisions (#648), the read-only design-source gap G-SH-5 (no board
edit), the sign-in gate and account disclosure, the offline banner,
the app-only Manage/Bookings tabs, the DailySheet cross-check line, the
`Move room` card (#647 / D-27), the app-only five-lane room board and
Main room-map section, the unknown-floor group and Rooms housekeeping
buttons, wizard steps 2–4, and the recorded flow states. The full
preserved list is `../product/desk-ui-design-rollout.md` section 6.23.

**Install/upgrade delta.** Nothing beyond the standard upgrade
procedure (`../devops/deployment.md` sections 4–5): no schema
migration, no data backfill, no per-hotel configuration value, no
bundle-level service address, no restart-order change, and no new
pre-flight check. The desk changes ride in the app bundle, so an
upgraded installation gets them with its normal desk rebuild; no
contract, operation, or API surface changes, so an older desk build
and the new services keep working together either way. No operating
procedure is added or changed: the refusal and flow-state behaviour is
untouched, so `../operations/runbook.md` stays fresh without a delta,
and the per-hotel configuration set is re-applied unchanged.

**Rollback pointer.** `rollback.md` [section 5.9](rollback.md): revert
the single implementation PR and redeploy the bundle. The revert
restores the previous markup, copy, catalogue keys and runtime
mirrors, unit/component/browser pins, design-facts/DOM-diff
assertions and notes, and the #563 living record and evidence images
together. It has no data effect: no table, column, migration,
backfill, contract, token, or route exists on this path in either
direction, so no migration runs and no restore is needed. The
preserved decisions and app-required extras are untouched in both
directions, and `docs/design/*` stays byte-identical. The change is
`risk-low`, so it rolls back on the normal merge gate without owner
approval; the eight gaps return as the recorded #563 divergences
until the rework lands.

**Evidence state and follow-ups.** The change is T2 and needs the
`spec-reviewer` `SPEC-GATE PASS` on #830 before the implementation PR
opens. The guard registry `G-PAR-1`–`G-PAR-10`, owner cases
`PAR-C1`–`PAR-C10`, residual-risk note `PAR-R1`, and evidence rule
`PAR-E1` are the `qa-lead` handoff
(`../testing/desk-ui-parity-test-traceability.md`), with every
`G-PAR-*` guard a pending obligation the implementation PR creates or
extends and `qa-lead` re-pins at the merged head; no existing guard is
deleted, skipped, or relaxed. Verification at merge: the affected app
unit/component suites (`ManageView`, `DeskView`, `RoomsView`,
`StayView`, `AdminView`, `App`, and the restyle/shell suites),
`app` lint and build, the Playwright `browser-e2e`, design-facts, and
DOM-diff suites, `script/catalogue-coverage-check.sh` with the eight
runtime mirrors byte-identical to `messages/en.json`,
`script/markdown-link-check.sh`, `script/doc-pin-check.sh` over the
touched docs, and `git diff --check`; the design-facts and DOM-diff
gates remain in place and green with their assertions and allowlist
notes pinned to the closed gaps. The implementation PR also refreshes
the #563 living audit comment (sections 1–9, gap disposition table,
and change log) and the affected `1200px` VI side-by-side images —
`side-by-side-Main-vi.png`, `side-by-side-Stay-vi.png`,
`side-by-side-Onboarding-vi.png`, `side-by-side-Rooms-vi.png`,
`side-by-side-Admin-vi.png`, and `manage-vi.png` — with EN captures
where the changed copy is affected, updates
`../testing/evidence/563/README.md`, and proves `docs/design/*`
byte-identical (`PAR-E1`). Deliberately open: the data-load
robustness audit (#831) is a separate issue and is not asserted here;
no new `docs/testing/evidence/830/` directory is promised because the
existing #563 evidence surface is the living record; and no owner
design file or new `.dc.html` canvas is added or edited.

### 2.10 Desk UI heavy-data layout robustness (Refs #831)

**Change and trace.** The owner directive of 2026-12-20 after the
refreshed #563 desk UI audit at master `1195b9b` (audit comment
6722330389) — "Nearly identical is not acceptable; it must be 100%
identical, and the interface must stay smooth when data flows in
without breaking." — has a robustness half (D-49) alongside the
board-parity half (D-48, #830): every desk surface must stay smooth,
readable, and unbroken at 1200px content width under realistic and
heavy data loads, with layout/CSS-only fixes where the audit finds
breaks. Scope, heavy-data profile, UI contract delta, and preserved
parity/divergences are `../product/desk-ui-heavy-data-robustness.md`;
done-conditions `AC-ROB-1`..`AC-ROB-6` are in
`../product/acceptance-criteria.md` section 37; FR/NFR wording
`FR-ROB-1`..`FR-ROB-6` and `NFR-ROB-1` is in
`../requirements/mvp-requirements.md` section 45; architecture delta
and per-flow diagrams are in `../architecture/hld.md` section 35 and
`../architecture/lld.md` section 44; decision D-49 is in
`../project/decision-log.md`; guard mapping, cases, residual-risk note,
and evidence rule are in
`../testing/desk-ui-heavy-data-robustness-test-traceability.md`. No
product behaviour, API, backend, data-model, schema, migration, stored
value, lifecycle state, event, dependency, component family, token,
catalogue key, copy, route, feature, or print output changes; the
fixes are screen-scoped layout CSS inside the single `@media screen`
block of `app/src/App.vue`, and the owner design files under
`../design/` stay read-only and byte-identical. Risk label:
`risk-low`, tier T2 (issue #831 labels `test`, `risk-low`). The
implementation PR delivers this change; this entry documents the
change the spec set describes.

**What staff see.** Under the realistic and heavy data profile seeded
through the public contract only into an isolated `hotel-lab-*`
compose lab (about 50 rooms across floors in all five display states,
long guest names including Vietnamese diacritics and a long unbroken
token, long room-type, rate-plan, and hotel names, at least 30 folio
lines, at least 39 audit entries, 60+ default-range bookings, 25+
staff accounts, and long lists and selects), every desk surface stays
smooth, readable, and unbroken at 1200px in VI and in EN where layout
is locale-sensitive across shell/nav, Main, Stay, Onboarding, Rooms,
Book, Folio, Admin, Manage, and Bookings. Long guest, room-type,
rate-plan, hotel, charge-item, config, and audit text wraps inside its
own card, cell, row, or select instead of expanding the layout,
overflowing the page, being clipped, ellipsizing the identifying value
away, or overlapping another text, card, cell, or control; the
page/body has no horizontal overflow. Row action buttons, selects,
tabs, chips, the locale pill, and the account disclosure stay fully
visible, legible, non-shrinking, and operable at the existing `44px`
touch target, and form selects and inputs stay bounded inside their
column. The owner-board structure and column proportions hold — Main's
three-card grid, app-only five-lane room board, and six-column room
map; Rooms' six-column room-card grid; Folio's equal two-column
charges/payments layout; Stay's two-panel grid; Book's top and
four-field stay grids; Onboarding's `560px` column; Admin's card
grids; Manage's type/room rows; and Bookings' row/detail grid — with no
card, lane, or column hidden or removed. Heavy reads settle with no
visible layout jump or material cumulative layout shift and no
long-task regression against the same screen's master baseline, and
long lists scroll vertically at the page level with no nested scroll
trap. Print rules, page setup, and printed output stay unchanged, and
the screen-scoped rules do not leak into print. Every #830 parity
closure (`AC-PAR-1`..`AC-PAR-10`, D-48) and every recorded
owner-requested/decided divergence and app-required extra stands
unchanged (G-ST-1 reviewer role select #567, G-BK-1 Book DatePicker
#581, G-SH-4/D-29 narrow nav spacing #648, G-BM-1/D-28 booking
decisions #648, G-SH-5 read-only design files, sign-in gate and
account disclosure, offline banner, app-only Manage and Bookings tabs,
DailySheet line, Move room card #647/D-27, app-only five-lane room
board and Main room-map section, unknown-floor group, Rooms
housekeeping buttons, wizard steps 2–4, and the recorded flow states).
No new state, sentence, or catalogue key is introduced; the existing
loading, empty, error, refusal, and success sentences stay exactly as
written in both locales. A break that needs behaviour, API, backend,
data-model, copy, token, feature, route, or print-output change is out
of scope and filed as a follow-up with its screenshot and reproduction,
never fixed here.

**Install/upgrade delta.** Nothing beyond the standard upgrade
procedure (`../devops/deployment.md` sections 4–5): no schema
migration, no data backfill, no per-hotel configuration value, no
bundle-level service address, no restart-order change, no new
pre-flight check, no new dependency or service, and no contract,
operation, route, request/response field, status set, or error envelope
change, so an older desk build and the new services keep working
together either way. The screen-scoped layout CSS rides in the app
bundle and arrives with the normal desk rebuild. No operating procedure
is added or changed: no behaviour, refusal, copy, or flow state moves,
so `../operations/runbook.md` stays fresh without a delta, the
per-hotel configuration set is re-applied unchanged, and
`../devops/local-dev-setup.md` carries no new step. The isolated
`hotel-lab-*` compose lab seed and `down -v` teardown are audit/test
evidence discipline under `../testing/`, never a deployment or
per-hotel step, and the shared `hotel-mgmt` compose project is never
touched.

**Rollback pointer.** `rollback.md` [section 5.10](rollback.md): revert
the single implementation PR and redeploy the bundle. The revert
restores the previous screen-scoped layout CSS and reverts the
heavy-data guard, the `../testing/evidence/831/` record, the refreshed
#563 living-record entries and images, and any content-verified
re-pinned guards together. It has no data effect: no table, column,
migration, backfill, stored value, contract, token, route, or print
surface exists on this path in either direction, so no migration runs
and no restore is needed. The change is `risk-low`, so it rolls back on
the normal merge gate without owner approval; the #830 parity decisions
and every preserved divergence and app-required extra are untouched in
both directions, and `docs/design/*` stays byte-identical.

**Evidence state and follow-ups.** The change is T2 and needs the
`spec-reviewer` `SPEC-GATE PASS` on #831 over the full spec set before
the implementation PR merges. The guard registry `G-ROB-1`–`G-ROB-7`,
owner cases `ROB-C1`–`ROB-C12`, residual-risk note `ROB-R1`, and
evidence rule `ROB-E1` are the `qa-lead` handoff
(`../testing/desk-ui-heavy-data-robustness-test-traceability.md`),
where every guard is a pending obligation the implementation PR
creates or extends and `qa-lead` re-pins at the merged head; no
existing guard is deleted, skipped, relaxed, or allowlist-widened.
Verification at merge: the affected app unit/component suites
(including `app/src/*-restyle.test.ts` and the view suites), `app`
lint and build; the extended 1200px heavy-data Playwright guard
`app/e2e/heavy-data-layout.spec.ts` over all ten desk surfaces plus
Print (zero document/body horizontal overflow, zero off-viewport or
clipped elements, zero text/control and adjacent-target overlaps
measured by a real bounding-box probe, 100% of interactive controls at
`44×44` CSS px, bounded selects, preserved board proportions, usable
page scroll with no nested trap, and CLS/long-task measurements
against the same-screen master baseline); `app/e2e/design-facts.spec.ts`
and `app/e2e/dom-diff.spec.ts` on a fresh isolated lab with every
assertion and allowlist entry unchanged in meaning and green;
`script/catalogue-coverage-check.sh`, `script/shell-served-check.sh`,
`script/doc-pin-check.sh` over touched docs,
`script/markdown-link-check.sh`,
`script/harness-conventions-check.sh`; `git diff --check`; and
`git diff --exit-code docs/design` byte-identical. The evidence record
under `../testing/evidence/831/` carries the isolated `hotel-lab-*`
seed summary with observed counts matching the seed (including the 39+
audit entries, never a count exceeding what was recorded),
`measurements.json` with the raw overflow/offscreen/clipped/overlap/44px/
scroll/CLS/long-task values and same-screen master baseline, VI and
locale-sensitive EN 1200px screenshots for every audited surface plus
Print, the before/after evidence and disposition of every fixed break
(or filed follow-up link), and the `down -v` teardown record for each
lab confirming the shared `hotel-mgmt` project was untouched; the
affected `../testing/evidence/563/` living record and images are
refreshed in the same PR (including the Main capture with in-house
departure-date cells, not fallback room labels). Deliberately open:
`ROB-R1` — this audit and guard cover headless Chromium at 1200px
only, so other browsers, other viewport widths, print-on-paper
pagination, and extreme OS font scaling stay with the existing manual
QA and print checks; any layout break that needs behaviour, API,
backend, data-model, copy/catalogue, token, route, feature, or
print-output change is filed as a follow-up with screenshot and
reproduction instead of fixed here; no new screen, tab, feature,
token, copy key, contract, or print rule is promised.

<!-- ao-role: release-manager -->
Role: release-manager · AO session hotel-mgmt-1041

<!-- ao-role: release-manager -->
Role: release-manager · AO session hotel-mgmt-948

<!-- ao-role: release-manager -->
Role: release-manager · AO session hotel-mgmt-963

<!-- ao-role: release-manager -->
Role: release-manager · AO session hotel-mgmt-969

<!-- ao-role: release-manager -->
Role: release-manager · AO session hotel-mgmt-1049

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-1057
<!-- ao-role: release-manager -->
Role: release-manager · AO session hotel-mgmt-936

<!-- ao-role: release-manager -->
Role: release-manager · AO session hotel-mgmt-1281

<!-- ao-role: release-manager -->
Role: release-manager · AO session hotel-mgmt-1388

<!-- ao-role: release-manager -->
Role: release-manager · AO session hotel-mgmt-1429

<!-- ao-role: release-manager -->
Role: release-manager · AO session hotel-mgmt-1441
