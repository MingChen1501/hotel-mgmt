# Rollback — per-change rollback notes

Status: active. Rollback notes for the hotel-mgmt MVP, owned by
`release-manager` (row flipped from stub on the first note, Refs #646).
One note per change that ships in the release bundle, newest first. The
install, upgrade, and failed-upgrade restore procedures live in
`../devops/deployment.md` (section 6 is the restore-and-redeploy path
for a bundle that fails its health check); this document adds the
per-change decision, mechanics, verification, and record that those
procedures point at. The matching release entries are in
`release-notes.md`; the desk-facing steps are in
`../operations/runbook.md`.

## 1. When a change is rolled back

A change is rolled back when it ships a defect the release cannot carry
until the next bundle: a desk action that refuses or fails where it used
to work, a wrong money or occupancy figure, a state a module cannot get
out of, or a data effect the change was not supposed to have. Two cases
are distinguished and never mixed:

- **Bundle failure** — the release does not pass the health check or the
  end-to-end reservation check after an upgrade. That is the
  restore-and-redeploy procedure in `../devops/deployment.md`, section 6,
  and it restores the previous bundle plus its pre-upgrade backup.
- **Change failure inside a healthy bundle** — the bundle runs but this
  change is wrong. That is the per-change note below: revert the change,
  redeploy the bundle normally, and keep the database. The pre-upgrade
  backup rule in `../devops/deployment.md` section 4 still applies to the
  upgrade itself; a per-change revert is not a reason to run a
  data restore, and it must not be used as one.

Risk labels set the merge bar, not the rollback bar: a `risk-medium`
change (this document's first note) rolls back on the normal merge gate
the project already applies. A `risk-high` or `risk-very-high` change
needs owner approval to merge and the owner merges it, so the owner also
decides its rollback.

## 2. Mechanics

1. Revert the change (one revert commit per change where the change is
   one PR) on a session branch and merge it through the normal path; no
   direct push to the default branch, no force-push, no history rewrite.
2. State whether the change carries a schema migration or a data
   backfill. A change whose note says "none in either direction" is
   reverted with the bundle and keeps its data; a change that added a
   migration is forward-only — the migration stays applied, the revert
   ships code that tolerates the added shape, and the note says so
   explicitly rather than implying the schema rolls back.
3. Redeploy per `../devops/deployment.md` section 4 (stop order, bundle
   replacement, start order, health check). Where a configuration value
   arrived with the change, the previous bundle no longer needs it; the
   hotel's per-hotel configuration set is re-applied unchanged.
4. Restore order of the modules does not change with a revert: database
   host first, then the module containers, then the reverse proxy.

## 3. Verification after a rollback

Run the checks that prove the symptom is gone and nothing else moved:

- The desk action the change altered, exercised end to end, and the
  symptom that forced the rollback — observed, not assumed.
- The #588, #600, and #601 desk paths where the change touched the
  check-out slice: release once, room-charge review, and the settlement
  gate refusals.
- The reassignment paths where the change touched the Stay screen: a
  check-in whose arrival preloaded one ready room and lands the guest in
  another (only the chosen room takes the guest), a move after a
  committed check-in (the old room vacant and dirty, the new room
  occupied, both rooms and the time on the receipt), and a definitive
  refusal after a room was set aside (the room free again). A room the
  reverted build strands is cleared with `../operations/runbook.md`
  section 9.4 before the desk resumes.
- The health check and the end-to-end reservation check from
  `../devops/deployment.md` sections 3 and 4.
- The stack gates named by the release entry for the change (unit,
  contract, and desk suites), so a revert is not mistaken for a green
  tree.

## 4. Record

Record the rollback in the change's note below: date, bundle version or
commit range, symptom observed at the desk, the revert reference, the
verification outcome, and any data effect (usually "none"). File an
issue for the defect that forced the rollback, link it to the change,
and follow the normal spec gate for the rework. A rollback with an
unrecorded outcome is not finished.

## 5. Per-change notes

### 5.1 Desk room reassignment and vacated-room release (Refs #647)

**Decision.** Roll back if the change makes a check-in refuse where it
used to work, if a room a guest is standing in reads vacant, if a room
the desk set aside and nobody used still reads occupied after a refused
action, if a move leaves the stay naming a room that reads free or frees
a room a live stay names, if the `Move room` card performs anything other
than the documented calls in the documented order, or if the desk offers
the move for a guest who is not in house. The change is `risk-medium`
(issue #647 labels `fix`, `risk-medium`); it rolls back on the normal
merge gate, without owner approval.

**Mechanics.** Revert the single implementation PR and redeploy the
bundle per `../devops/deployment.md` section 4. No schema migration and
no data backfill exist on this path, in either direction:
`rooms.room_status_history` and `stay_moves` already exist,
`ReleaseRoom` already accepts its `toState`, and no operation, field,
lifecycle state, event, or error code is added
(`../architecture/lld.md` section 23.7). The revert keeps the database as
it is and no restore is needed; a data restore is the bundle-failure path
in `../devops/deployment.md` section 6, not this one. The revert ships a
desk that stops calling `MoveRoom`, stops the arrival-time compensating
release, and stops rendering the `Move room` card; the three operations,
the stay move record, and the room state machine are unchanged in both
directions, and no configuration value arrives with the change, so the
hotel's per-hotel configuration set is re-applied unchanged. Rooms the
reverted build strands (a refused check-in after it assigned a room, an
interrupted move) come back as the reported defect: the desk cannot
clear them, and support clears them with
`../operations/runbook.md` section 9.4 until the rework lands. Rooms
already stranded before the revert keep reading occupied and are cleared
from the same section 9 steps; the change carries no stored repair and no
automatic clearance.

**Verification.** After the revert, on the restored bundle: check a guest
into a room whose arrival preloaded a different ready room and confirm
only the chosen room takes the guest; check a guest in, move them from
101 to 102 through the service path the desk loop exercises, and confirm
101 reads vacant and dirty, 102 occupied, and both rooms with the time in
the stay history; confirm a refused check-in after the room was set aside
leaves the room occupied again — the expected regression that identifies
the revert — and clear it with `../operations/runbook.md` section 9.4
before the desk resumes; confirm the #588 release, the #600 room charge,
the #601 settlement gate, and the #646 departure completion behave as
before; run the health check and the end-to-end reservation check from
`../devops/deployment.md` sections 3 and 4; run the Rooms, Stay, and desk
suites the release entry names.

**Record.** Add the rollback outcome here (date, commit range, symptom,
revert reference, verification, and every room cleared through
`../operations/runbook.md` section 9.4) and file the defect issue.
Because this note assumes no migration and no server-side compensation, a
rework that adds a lifecycle state, a stored compensation record, a
server-side saga or retry worker, an operation or field, or a migration
re-tiers the change to T3: `../architecture/lld.md` section 23.9 records
that trigger, the migration is forward-only, and the rollback note moves
into that implementation PR.

### 5.2 Departure release and same-day reuse after check-out (Refs #646)

**Decision.** Roll back if the change makes a check-out refuse where it
used to close, if a completed booking cannot be read or is offered for a
desk action it should refuse, if the same room type or the same room
cannot be sold again after a committed close and the housekeeping steps,
or if availability is released for a booking that is still in house. The
change is `risk-medium` (issue #646 labels `fix`, `risk-medium`); it
rolls back on the normal merge gate, without owner approval.

**Mechanics.** Revert the single implementation PR and redeploy the
bundle per `../devops/deployment.md` section 4. No schema migration and
no data backfill exist on this path, in either direction: the terminal
`closed` reservation state and the `stay_id` link already exist
(`services/reservations/migrations/000002_schema.up.sql:29-33`), so the
revert keeps the database as it is and no restore is needed; a data
restore is the bundle-failure path in `../devops/deployment.md` section
6, not this one. The revert ships code whose close stops calling the
Reservations completion and whose `CheckOut` response stops carrying
`bookingCompletion` (`1.1 -> 1.0`); the additive provider operation
`CheckOutReservation` becomes unreachable from the desk flow and is
removed with the revert, so no half-wired caller remains. Bookings
already completed keep reading `closed`: that state is valid history the
desk already renders, nothing un-completes them, and their room was
released normally — availability stays correct for them after the
revert. What comes back is the original defect: new closes leave the
booking `checked-in`, so the desk must resume the procedure in
`../operations/runbook.md` section 8.2 (paper booking plus the support
step) until the rework lands. The bundle-level address
`RESERVATIONS_BASE_URL` is no longer read by the reverted stay module
and needs no hotel input either way.

**Verification.** After the revert, on the restored bundle: check a
settled stay out and confirm the departed room is released dirty once
and the desk lists re-read (#588); confirm the room-charge review still
posts one line (#600) and the settlement gate still refuses an open
balance without a provenanced approval (#601); confirm the departed
booking now reads `checked-in` again in history (the expected regression
that identifies the revert), and that a booking for a genuinely free
room type and dates is still accepted; run the health check and the
end-to-end reservation check from `../devops/deployment.md` sections 3
and 4; run the Reservations, Stay, and desk suites the release entry
names.

**Record.** Add the rollback outcome here (date, commit range, symptom,
revert reference, verification) and file the defect issue. Because this
note assumes no migration, a rework that adds a lifecycle state, a
stored completion outcome, or a migration re-tiers the change to T3:
the migration is forward-only, and the rollback note moves into that
implementation PR (`../requirements/mvp-requirements.md` section 23.6,
`../architecture/lld.md` section 22.7).

### 5.3 Server-side reservation price basis (Refs #632)

**Decision.** Roll back if the change stores a booking at any total other
than the one Pricing returned — a forged low or high total accepted, a
disagreement stored, rounded, or repaired in place instead of refused, a
priced stay frozen at zero, or a booking accepted while Pricing could not
be read; if a Modify changes the stored total without one `priceBasis`
change row naming the actor and the time; if the desk cannot recover from
the price-changed refusal (the plain sentence shows no new total, a
second confirm books nothing, or a booking is saved at a total the clerk
never saw); or if the change refuses booking attempts the previous bundle
accepted in terms other than the two documented refusals
(`PRICE_CHANGED` for an asserted total that disagrees, and the
fail-closed `UPSTREAM_UNAVAILABLE` for an unreadable Pricing service).
The change is `risk-high` (issue #632 labels `security`, `risk-high`): the
owner approves it, so the owner also decides its rollback, and merges the
change and the revert personally.

**Mechanics.** Revert the single implementation PR and redeploy the
bundle per `../devops/deployment.md` section 4. No schema migration and
no data backfill exist on this path, in either direction: the stored
`priceBasis` keeps its shape, and no table, column, migration, event,
lifecycle state, or operation is added
(`../architecture/lld.md` section 25.7). The revert keeps the database
as it is and no restore is needed; a data restore is the bundle-failure
path in `../devops/deployment.md` section 6, not this one. The revert
ships a reservations module that stops calling
`POST {RATES_BASE_URL}/v1/rates/QuotePrice` on Create and Modify, stops
raising `PRICE_CHANGED` (409), and stops refusing the second
`UPSTREAM_UNAVAILABLE` case — the one that names `QuotePrice` — while the
`CheckRestrictions` read keeps its existing fail-closed branch and its
own 503. `priceBasis` returns to being read from the request body after
the presence and `>= 0` check. The additive contract delta — the new
`PRICE_CHANGED` (409) code in the error envelope and the advisory
`priceBasis` wording — may stay applied across the revert: a registered
code nothing emits is harmless, `UPSTREAM_UNAVAILABLE` (503) was already
registered before this change, no contract version was bumped for it
(`CreateReservation` stays `1.2` and `ModifyReservation` stays `1.1`,
both from the availability delta), and `priceBasis` was relaxed rather
than removed, so an older desk build keeps working against the reverted
service either way. No configuration value arrives with the
change — `RATES_BASE_URL` and its `http://rates:8082` default already
exist in the bundle (`deploy/compose.yaml:46`) and are still read for the
restriction check — so the hotel's per-hotel configuration set is
re-applied unchanged and no address has to be removed. Bookings frozen
at a quote before the revert keep their totals; nothing is re-derived,
backfilled, or rewritten in either direction. What comes back is the
original finding: after the revert a caller that bypasses the desk can
freeze any total again, and the #600 check-out room charge posts that
total, so the interim exposure is exactly the audit finding R2 and the
rework carries this same note.

**Verification.** After the revert, on the restored bundle: book a stay
from the desk and confirm the stored total, the on-screen confirmation,
and the printed document agree; confirm the no-rate-price refusal still
reads as `../operations/runbook.md` section 6 describes and the
sold-out and booking-rule refusals are unchanged; confirm a booking whose
request total disagrees with the rates is accepted again at that total —
the expected regression that identifies the revert — exercised only on a
lab installation, never against a hotel with a real guest; confirm the
#588 release, the #600 room charge, the #601 settlement gate, the #646
departure completion, and the #647 reassignment behave as before; run the
health check and the end-to-end reservation check from
`../devops/deployment.md` sections 3 and 4; run the Reservations, Rates,
and desk suites the release entry names.

**Record.** Add the rollback outcome here (date, commit range, symptom,
revert reference, verification, and every booking total that looked
wrong while the change was deployed) and file the defect issue. Because
this note assumes no migration and no stored-shape change, a rework that
adds a per-night breakdown, a rate-plan or quote-snapshot column, a
stored quote reference, or a migration re-tiers the change: the migration
is forward-only, and the rollback note moves into that implementation PR
(`../architecture/lld.md` section 25.9).

### 5.4 Server-side reservation availability (Refs #631, ADR-0006)

- **What the change does.** The overbooking guard's ceiling is derived
  server-side from Rooms `CheckRoomTypeSellability`
  (`totalCount - len(blockedRooms)`) instead of from the request's
  `sellableUnits`, and an unreadable capacity source refuses the booking
  with `UPSTREAM_UNAVAILABLE` (503) instead of allowing it. Behaviour,
  ops impact, and evidence state:
  `release-notes.md`, section 2.4.
- **Revert unit.** One squash commit: the implementation PR for #631.
  Reverting it restores the previous guard, whose ceiling is the request's
  `sellableUnits` value again.
- **Data effect.** None in either direction. No schema change, no
  migration, no seed, no backfill, and no event-payload change; the
  reservation rows, change history, and outbox payloads are identical
  under both builds. No restore is needed; the rollback is a bundle swap.
- **Contract and desk compatibility.** The desk keeps sending
  `sellableUnits` both ways, so a backend-only revert leaves the desk
  working, and a desk build from before the change works against the new
  backend. Leave `ROOMS_BASE_URL` configured after the revert: the
  reverted build does not read it, and removing it would only break a
  later re-land.
- **Symptom that justifies it.** Any of: bookings and booking
  modifications refused for every room type on the installation while the
  desk pre-check shows free rooms (a fail-closed capacity read that the
  restart order in `../operations/runbook.md`, section 3, does not clear);
  a capacity ceiling that does not match the configured rooms and stays
  wrong after the room list is corrected.
- **Must be owner-approved.** The revert re-opens audit finding R1: a
  caller-supplied number decides overbooking again until the change is
  re-landed. Record the exposure window and re-file the finding as the
  follow-up issue in the same working day.
- **Verify after the revert.** One booking on a room type with free
  rooms returns 200; one booking on a sold-out room type still returns
  the `CONFLICT` refusal; one modify of an existing booking returns 200;
  the desk Book panel's availability figure and sold-out wording are
  unchanged; then the four live actions from section 3.
- **Re-land.** Re-land with the same change once the capacity read is
  healthy; the release note entry (section 2.4 of `release-notes.md`) is
  the description to reuse.

### 5.6 Folio writes verify the stay before writing (Refs #634)

**Decision.** Roll back if the change refuses a folio write the desk needs
for a guest who is in house — a charge, a payment, or an open-balance
approval that used to land now answers that the stay could not be
checked, or that the stay is not in house, while the guest is checked
in; if opening a fresh check-in's balance no longer creates its folio; if
a departed stay's folio balance, invoice, or a receipt stops opening or
printing; if a folio write lands on a stay the provider reports as
unknown or already closed (the finding returns in the other direction);
or if the desk reports the "could not be checked" sentence while the
stay module answers its reads for the same guest. The change is
`risk-medium` (issue #634 labels `security`, `risk-medium`); it rolls
back on the normal merge gate, without owner approval. ADR-0008 is
accepted (owner, 2026-11-26), and the `SPEC-GATE PASS` is a merge
condition of the forward change; neither is a condition of the revert.

**Mechanics.** Revert the single implementation PR and redeploy the
bundle per `../devops/deployment.md` section 4. No schema migration and
no data backfill exist on this path, in either direction: no table,
column, or migration is added
(`../architecture/decisions/adr-0008-folio-write-stay-verification.md`,
`../architecture/lld.md` section 27), so the revert keeps the database as
it is and no restore is needed; a data restore is the bundle-failure path
in `../devops/deployment.md` section 6, not this one. The revert ships
code whose folio routes stop verifying the stay and whose
`GetFolioBalance` creates the folio for any id again — the previous
ensure-on-first-use behaviour
(`services/billing/src/main/java/com/hotel/billing/repo/BillingRepository.java:65-71`);
the stay client, the `STAY_BASE_URL` value it read, and the
`UPSTREAM_UNAVAILABLE` builder go with the code, and the four folio
contracts return from `1.1` to `1.0` in the same revert, with the desk
that maps them. Folios already written — including the orphan folios an
earlier bundle wrote — stay as they are: nothing rewrites a line, moves
a balance, or deletes a row, and the change carries no repair in either
direction. What comes back is the original defect: a caller that bypasses
the desk can post a charge, a payment, or an approval against a stay that
does not exist or has already left, and a balance read on such an id
creates an orphan folio; the desk has no button that does this, so the
exposure is a caller sending its own stay id. The three new refusal
sentences disappear with the desk build and the desk falls back to its
generic "the request could not be completed" sentence. The #588 release,
the #600 room charge, the #601 settlement gate, and the changes of #646
and #647 behave as before in both directions.

**Verification.** After the revert, on the restored bundle: post one
charge and record one payment on a guest who is in house and confirm both
land with their balance movement and a printable receipt; open a fresh
check-in's balance and confirm exactly one zero-balance folio appears;
open a departed stay's folio, invoice, and a receipt and confirm they
still present the stored lines and balance; confirm the #588 release, the
#600 room-charge review, the #601 settlement refusal, and the #646/#647
desk paths behave as before; run the health check and the end-to-end
reservation check from `../devops/deployment.md` sections 3 and 4; run
the Billing and Stay suites and the desk pins the release entry names
(`../release/release-notes.md` section 2.6). The expected regression —
a folio write against a random UUID creating an orphan folio again — is
verified on the lab or QA installation, never against the hotel's own
money: record the stay id it created so support can identify the row, and
delete nothing.

**Record.** Add the rollback outcome here (date, commit range, symptom,
revert reference, verification, and every orphan write the reverted build
accepted during the check) and file the defect issue. Because this note
assumes no migration, no cached stay state, and no extra call, a rework
that adds a schema or migration, mirrors or caches stay state inside
Billing, adds a late-settlement operation, adds a Billing-side
conditional close, or adds a retry or backoff beyond the single
two-second call re-tiers the change per
`../architecture/lld.md` section 27.9: the decision record is
re-authored, the migration is forward-only, and the rollback note moves
into that implementation PR.

### 5.7 Admin fail-closed boot secrets (Refs #638)

**Decision.** This is the one change in this document that is **not
rolled back for convenience**. Reverting it restores a fail-open boot:
without `ADMIN_TOKEN_KEY` every session is signed with
`dev-only-change-me`, a key printed in this repository, so the signature
proves nothing and a leaked or logged token id is the only gate; without
`ADMIN_BOOT_SECRET` the boot seeds an `owner` account whose password is
`change-me`. Roll back only as an emergency, when a live installation
cannot sign in and the secret cannot be provisioned inside the desk's
tolerance (for example a host the delivery team cannot reach during
opening hours), and only with the owner's explicit decision: the change
is `risk-high` (issue #638 labels `security`, `risk-high`), the owner
approves the forward change and merges it manually, and the owner decides
this revert. Rolling back because the upgrade step was skipped is the
wrong fix — provision the variable
(`../devops/deployment.md` section 4, `../operations/runbook.md` section
16) instead. The change is otherwise sound; a defect that only affects
the dev switch or the operator line is fixed forward, not reverted.

**Mechanics.** Revert the single implementation PR and redeploy the
bundle per `../devops/deployment.md` section 4. Both published defaults
come back with the code —
`... ?? "dev-only-change-me"` in `services/admin/src/store.ts:234` and
`services/admin/src/pgstore.ts:72`, and `ADMIN_BOOT_SECRET ?? "change-me"`
in `services/admin/src/server.ts:119-123` — the keyless
`createServiceServer` default store returns, and the compose fallback for
`ADMIN_BOOT_SECRET` (`change-me-dev-only`) starts a container again. The
bundle's pre-flight, Ansible pre-check, and CI e2e jobs return to their
two-secret checks with the code, so an unprovisioned install passes them
again. No schema migration and no data backfill exist on this path in
either direction (`../architecture/lld.md` section 39.1: the refusal
precedes the store, the connection, the migration, the seed, and the
port, and writes nothing), so the revert keeps the database as it is and
no restore is needed; a data restore is the bundle-failure path in
`../devops/deployment.md` section 6, not this one. Two values are
harmless after the revert: a host that keeps `ADMIN_TOKEN_KEY` in its env
file is unaffected because the old code ignores it, and
`ADMIN_DEV_MODE=1` is simply unread. Take the switch off the host anyway,
so a later re-land does not boot on the dev defaults by accident.

**Verification.** On the restored bundle: confirm sign-in with a real
account succeeds and an authenticated read answers; then confirm the
regression itself on the **lab or QA installation only, never against the
hotel's own accounts or data** — boot with the variables unset and
observe that the service starts, `/v1/admin/healthz` answers, and a
`SignIn` for `owner` with `change-me` succeeds only when no owner row
exists yet (`ensureBootUser` is `INSERT … ON CONFLICT DO NOTHING`, so an
existing hash is untouched). Record whether that boot created an owner
row with the published secret; if it did, rotate it through
`ChangeSecret` before the fix re-lands (`../devops/local-dev-setup.md`
section 7), and record the exposure window — the interval during which
sessions were signed with the published key — in the rollback record.
Run the health check and the end-to-end reservation check from
`../devops/deployment.md` sections 3 and 4, and the stack gates the
release entry names (`release-notes.md` section 2.7). When the corrected
release re-lands, expect the same one-time effect in the other direction:
every session minted under the reverted default ends, and staff sign in
again once.

**Record.** Add the rollback outcome here — date, commit range, the
symptom that forced it, the revert reference, the verification result,
the exposure window, and whether a reverted boot seeded or left an owner
with a published secret — file the defect issue for whatever forced the
revert, and re-file audit finding A1 as open for that window. This note
assumes no migration and no stored-value change; a rework that rewrites
stored hashes, adds a rotation mechanism, adds a secret store, or moves
the denylist or the switch into configuration re-tiers the change per
`../architecture/lld.md` section 39.6 and is re-authored with its own
rollback note.

### 5.8 Room and room-type features carry a declared object bound (Refs #774)

**Decision.** Roll back if the change refuses a write a caller relies on
— a `features` object the previous build accepted (more than 16 keys, a
key longer than 64 code units, a string value longer than 256 code
units, a nested object, an array or `null` entry, or a non-finite
number) now answering `VALIDATION_FAILED` where the old open-object
contract accepted it — or if a desk save of a room or room type starts
refusing, which the spec rules out because no desk surface sends
`features` (`app/src/views/ManageView.vue:1092`): a desk refusal is a
defect of the change, not an expected effect, and support has no
workaround because the desk cannot send `features` at all. Also roll
back if a refusal writes anything (a row, a changed stored object, a
`room-upserted` event) or answers `INTERNAL_ERROR` (500) instead of
`VALIDATION_FAILED` (400). The change is `risk-low` (issue #774 labels
`feat`, `risk-low`, `owner-review`); it rolls back on the normal merge
gate, without owner approval. The owner's option-B decision and the
`SPEC-GATE PASS` are conditions of the forward change, never of the
revert.

**Mechanics.** Revert the single implementation PR and redeploy the
bundle per `../devops/deployment.md` section 4. No schema migration and
no data backfill exist on this path, in either direction: no table,
column, migration, or `CHECK` is added, the `features` columns stay
plain JSONB, and the rule is one shared check in module logic
(`../architecture/lld.md` section 42.5), so the revert keeps the
database as it is and no restore is needed; a data restore is the
bundle-failure path in `../devops/deployment.md` section 6, not this
one. The revert restores the `typeof input.features === "object" &&
input.features !== null` accept-any behaviour in both operations and
both stores (`services/rooms/src/store.ts:289-291`, `:320-322`;
`services/rooms/src/pgstore.ts:151-153`, `:211-213`), drops the new
catalogue sentence and the one key the implementation adds for it with
the code (the key exists only in that PR, so the catalogue returns to
today's set in both locales), and returns the contract schema text
and the two `errors[].when` clauses to the open-object wording with the
code — both manifests stay at contract version `1.0` on this path in
either direction, so no version handshake moves. What comes back is the
original defect: a caller that sends a `features` string, number,
boolean, or `null` is told the write succeeded while the stored object
is kept or `{}` is stored, and an array, a nested object, or an
over-large object is stored as sent. A `features` object stored outside
the bound reads exactly the same before and after the revert, because no
read path validated it in either build; the change carries no stored
repair, no backfill, and no automatic correction in either direction,
and an object the reverted build accepts is corrected only by a caller
that later writes inside the shape. The #637 capacity rule, the #773
release-target rule, the #640 guest payload bounds, the #643 actor rule,
and the manage screen's own behaviour are unchanged in both directions.

**Verification.** After the revert, on the restored bundle: send a
`features` object the bound would refuse (17 keys, and a nested object
such as `{"view": {"side": "sea"}}`) to `UpsertRoom` and
`UpsertRoomType` and confirm it is accepted again with the object
stored; send `"features": "sea"` and `"features": null` and confirm the
old silent behaviour returns — success with the stored object kept or
`{}` stored — on the **lab or QA installation only, never against the
hotel's own inventory**, and delete nothing afterwards, so the rows the
check created are recorded for support. Confirm a desk room save and a
desk room-type save still land with the stored `features` preserved, and
that a room and a type whose `features` was written outside the bound
before the change still read back unchanged. Run the health check and
the end-to-end reservation check from `../devops/deployment.md` sections
3 and 4, the Rooms suite without and with `TEST_PG_URL`, and the stack
gates the release entry names (`release-notes.md` section 2.8).

**Record.** Add the rollback outcome here — date, commit range, the
symptom that forced it, the revert reference, the verification result,
and every value the reverted build accepted that the change would have
refused, with the room number or type name so support can find the row —
and file the defect issue for whatever forced the revert. Because this
note assumes no migration, no read-time rule, and no stored-value
change, a rework that adds a migration, `CHECK`, backfill, truncation,
or read-time re-validation, allows nested objects or arrays, raises the
16/64/256 bounds, turns them into per-hotel configuration, or adds a
`features` field to rate plans re-tiers the change per
`../architecture/lld.md` section 42.6: the decision record is
re-authored and the rollback note moves into that implementation PR.

### 5.9 Desk UI 100% board parity (Closes #830)

**Decision.** Roll back if the change moves anything beyond the eight
owner-board parity gaps — a product behaviour, API, contract, status,
error, schema, stored value, token, route, or print change — or if any
of `AC-PAR-1`..`AC-PAR-10` fails to render at 1200px: Manage missing
the three numbered `h2` headings, Main still merging the clean-up list
or still drawing table headers or `Tải lại` / `Ngưng bán` copy,
Onboarding still showing the nine-tab shell instead of the `Thiết lập
khách sạn` / `Hotel setup` setup header, Rooms still showing the
qualified chip labels, Stay still reserving the blank status strip,
Admin still rendering extra live config rows or raw camelCase keys/JSON
values, or a missing Admin time not reading `—`. Also roll back if a
preserved decision or app-required extra regresses (the G-ST-1
reviewer role select, the G-BK-1 DatePicker, the D-29 narrow nav
spacing, the D-28 booking register, the sign-in gate/account
disclosure/offline banner, the app-only Manage/Bookings tabs, the
DailySheet line, the Move room card, the five-lane room board, the
unknown-floor group, the Rooms housekeeping buttons, wizard steps 2–4,
or a recorded flow state); if any design-facts or DOM-diff assertion
or allowlist entry is deleted, skipped, relaxed, or widened; if
`docs/design/*` changes; or if a catalogue key or runtime mirror drifts
from `messages/en.json`. The change is `risk-low` (issue #830 labels
`fix`, `risk-low`); it rolls back on the normal merge gate, without
owner approval. The D-48 decision and the `SPEC-GATE PASS` are
conditions of the forward change, never of the revert.

**Mechanics.** Revert the single implementation PR and redeploy the
bundle per `../devops/deployment.md` section 4. No schema migration and
no data backfill exist on this path, in either direction: no table,
column, migration, contract, operation, route, request/response field,
status set, error code, token, or print surface changes
(`../architecture/lld.md` section 43), so the revert keeps the
database as it is and no restore is needed; a data restore is the
bundle-failure path in `../devops/deployment.md` section 6, not this
one. The revert restores the previous markup on the six affected
screens, the previous catalogue strings and the eight runtime mirrors,
the earlier unit/component/browser pins, the design-facts and DOM-diff
decided content and notes, and the #563 living audit comment and
evidence images with the previous assertions — the record returns to
its refreshed #563 baseline at master `1195b9b` (`b1718bd`), where the
eight gaps are recorded divergences. No configuration value arrives
with the change, so the hotel's per-hotel configuration set is
re-applied unchanged. What comes back is the pre-D-48 state: the
accepted divergences recorded in #563 (merged clean-up list, table
headers, `Tải lại` / `Ngưng bán`, qualified chip labels, nine-tab
Onboarding shell, blank stay status strip, extra raw config rows, and
the Manage headings absent) — the defect that forced the rework — and
no stored data, booking, room, folio, or audit row is touched. The
preserved decisions and app-required extras remain unchanged in both
directions, and `docs/design/*` stays byte-identical.

**Verification.** After the revert, on the restored bundle: open each
affected screen at 1200px in VI and the affected EN copy — Manage shows
the card `h3` groups without the numbered `h2` headings, Main shows
the merged clean-up list, table headers, and `Tải lại` / `Ngưng bán`,
Onboarding shows the nine-tab shell, Rooms shows the qualified chip
labels, Stay shows the empty status strip, and Admin shows the extra
live config rows with raw keys/JSON values — confirming the expected
regression that identifies the revert; confirm the preserved decisions
and extras still render (G-ST-1 role select, G-BK-1 DatePicker, D-29
narrow band, sign-in gate/account disclosure/offline banner, app-only
Manage/Bookings tabs, DailySheet line, Move room card, unknown-floor
group, Rooms housekeeping buttons, wizard steps 2–4); run the app
unit/component suites, lint, and build, and re-run the Playwright
`browser-e2e`, design-facts, and DOM-diff suites against the reverted
tree; run `script/catalogue-coverage-check.sh` and
`script/markdown-link-check.sh`; run the health check and the
end-to-end reservation check from `../devops/deployment.md` sections 3
and 4. The change carries no runbook step and no data repair either
way.

**Record.** Add the rollback outcome here — date, commit range, the
symptom that forced it, the revert reference, the verification result,
and which of the eight gaps or preserved guards triggered it — and file
the defect issue for whatever forced the revert. Because this note
assumes no migration, no behaviour/API change, and no design-file
edit, a rework that adds a new screen or route, a behaviour or contract
change, a schema or migration, a new token or component family, or an
owner board edit re-tiers the change per
`../architecture/lld.md` section 43.6: the spec set is re-authored and
the rollback note moves into that implementation PR.

### 5.10 Desk UI heavy-data layout robustness (Refs #831)

**Decision.** Roll back if the change moves anything beyond
layout/CSS robustness on the existing desk surfaces — a product
behaviour, API, backend, data-model, refusal, copy, catalogue key,
token, route, feature, or print-output change — or if any desk surface
fails the 1200px heavy-data check (`AC-ROB-1`..`AC-ROB-6`): a
`hotel-lab-*` lab seeded with the recorded profile shows horizontal
page overflow, off-viewport or clipped content, text/control overlap,
or a broken card/table; long guest, room-type, rate-plan, hotel,
charge, config, or audit text expands the layout, is ellipsized away,
or overlaps another element; row action buttons, selects, tabs, chips,
the locale pill, or the account disclosure shrink, clip, or fall below
the `44px` target; preserved board proportions change (Main's
three-card grid / five-lane board / six-column room map, Rooms'
six-column grid, Folio's equal two-column layout, Stay's two-panel
grid, Book's grids, Onboarding's `560px` column, Admin/Manage/Bookings
grids); a heavy read shows a visible layout jump, material CLS, or
long-task regression against the same screen's master baseline; long
lists add a nested scroll trap or block page scroll; print rules or
printed output change; or any evidence count claims more than the seed
recorded. Also roll back if any #830 board-parity closure
(`AC-PAR-1`..`AC-PAR-10`, D-48) or recorded owner-requested/decided
divergence or app-required extra regresses, if a design-facts or
DOM-diff assertion or allowlist entry is deleted, skipped, relaxed, or
widened, if `docs/design/*` changes, or if any gate named in
`../release/release-notes.md` section 2.10 is red. The change is
`risk-low` (issue #831 labels `test`, `risk-low`); it rolls back on the
normal merge gate, without owner approval. D-49 and the
`SPEC-GATE PASS` are conditions of the forward change, never of the
revert.

**Mechanics.** Revert the single implementation PR and redeploy the
bundle per `../devops/deployment.md` section 4. No schema migration and
no data backfill exist on this path, in either direction: no table,
column, migration, contract, operation, route, request/response field,
status set, error code, token, catalogue key, stored value, lifecycle
state, event, or print rule changes
(`../architecture/lld.md` section 44), so the revert keeps the
database as it is and no restore is needed; a data restore is the
bundle-failure path in `../devops/deployment.md` section 6, not this
one. The revert restores the previous screen-scoped layout CSS inside
the single `@media screen` block, and removes the heavy-data Playwright
guard, the `../testing/evidence/831/` evidence record and screenshots,
the refreshed #563 living-record entries and images, and any
content-verified re-pinned guards together with the code; the
`@media print` blocks in `BookView.vue` and `PrintView.vue` stay
byte-identical either way. No configuration value arrives with the
change and no bundle-level service address or dependency is added, so
the hotel's per-hotel configuration set is re-applied unchanged and no
operator step is removed. What comes back is the pre-fix heavy-data
state: long unbroken guest/room-type/rate-plan names and long lists
overflow or squeeze the Main two-cell stay tables and room board,
Rooms six-column grid, Folio equal columns, Admin/Manage row actions,
Bookings row grid, and bounded selects — the defect that forced the
audit — and no stored data, booking, room, folio, or audit row is
touched. Every #830 parity decision, preserved divergence, and
app-required extra is unchanged in both directions, and
`docs/design/*` stays byte-identical.

**Verification.** After the revert, on the restored bundle: bring up an
isolated `hotel-lab-*` compose lab (guard-checked, isolated project and
volumes, shared `hotel-mgmt` untouched) with the recorded heavy seed,
open every desk surface — shell/nav, Main, Stay, Onboarding, Rooms,
Book, Folio, Admin, Manage, and Bookings — at 1200px in VI and
locale-sensitive EN, and confirm the previous pre-fix layout returns
(long names and long lists expand or squeeze the grids as recorded),
confirming the expected regression that identifies the revert; exercise
the regression only on the lab or QA installation, never against the
hotel's own data, and tear the lab down with `down -v`. Confirm the
#830 board-parity closures and the preserved decisions and extras still
render (G-ST-1 role select, G-BK-1 DatePicker, D-29 narrow nav spacing,
D-28 booking register, sign-in gate/account disclosure/offline banner,
app-only Manage/Bookings tabs, DailySheet line, Move room card,
app-only five-lane board and room map, unknown-floor group, Rooms
housekeeping buttons, wizard steps 2–4, recorded flow states), and that
print output and `docs/design/*` are unchanged. Run the app
unit/component suites, lint, and build; re-run the Playwright
design-facts and DOM-diff suites on the fresh isolated lab and confirm
no guard was deleted or weakened; run
`script/catalogue-coverage-check.sh`,
`script/shell-served-check.sh`, `script/doc-pin-check.sh`,
`script/markdown-link-check.sh`, and
`script/harness-conventions-check.sh`; run the health check and the
end-to-end reservation check from `../devops/deployment.md` sections 3
and 4. The change carries no runbook step and no data repair either
way.

**Record.** Add the rollback outcome here — date, commit range, the
symptom or failed surface that forced the revert, the revert
reference, the verification result, and which heavy-data break or
preserved guard triggered it — and file the defect issue for whatever
forced the revert. Because this note assumes no migration, no
behaviour/API/backend change, no copy/token/print change, and no design
edit, a rework that needs behaviour, API, backend, data-model, refusal,
copy/catalogue, token, route, feature, or print-output change, a new
screen or tab, a new subsystem or contract, or any guard weakening or
allowlist widening re-tiers the change per
`../architecture/lld.md` section 44.7: the spec set is re-authored and
the rollback note moves into that implementation PR.

<!-- ao-role: release-manager -->
Role: release-manager · AO session hotel-mgmt-1041

<!-- ao-role: release-manager -->
Role: release-manager · AO session hotel-mgmt-948

<!-- ao-role: release-manager -->
Role: release-manager · AO session hotel-mgmt-963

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
