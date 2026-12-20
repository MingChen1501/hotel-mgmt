# MVP requirements — small-hotel property management system

Status: active. Requirements wording for the hotel-mgmt MVP, owned by
`business-analyst`. Every functional requirement (FR) below implements
an MVP capability from the product scope
(`docs/product/mvp-scope.md`, active); capabilities the product scope
tags Later or lists as out of scope have no FR here and are named in
section 6 instead. Non-functional requirements (NFRs) carry measurable
targets and state no schema, module boundary, technology, or stack
choice. Test-case authorship belongs to `qa-lead`; the handoff notes
in section 4 say what each guard must observe.

## Conventions

- FR ids take the form `FR-<domain>-<n>`, where the domain code is one
  of `RES` (reservations and booking), `FDK` (front-desk check-in and
  check-out), `RMS` (rooms and housekeeping), `RTE` (rates and
  availability), `GST` (guests/CRM), `BIL` (billing and folio), `RPT`
  (reporting), `ADM` (configuration and administration), `CUS`
  (per-hotel workflow customisation).
- NFR ids take the form `NFR-<area>-<n>`.
- Each FR states observable behaviour followed by Given/When/Then
  acceptance criteria that a tester can execute without guessing at
  unspecified behaviour.
- "Staff" means any signed-in front-desk staff, manager, or owner
  account acting within its access; role limits live in `FR-ADM-2`
  and `NFR-SEC-1`.

## 1. Functional requirements

### 1.1 Reservations and booking (`FR-RES-*`)

FR-RES-1 — Create direct reservation. Staff can record a reservation
with stay dates, room type, guest, and price basis.
Given a room type has sellable availability for the requested dates;
when staff enter the dates, room type, guest, and price basis and
confirm; then the reservation exists with a unique reference, the
requested dates, room type, guest link, and quoted price, and it
appears on the reservation calendar. Amendment (Refs #631): the
availability the guard decides on is the capacity the hotel records
for the room type and dates, never a number the request carries; the
capability statement and the conditions above are unchanged
(section 27; `BR-47`, `BR-48`).
Amendment (Refs #632): the quoted price the reservation freezes is the
total Pricing returns for the effective room type, dates, and discount
when the booking commits; the price basis a request carries is
advisory, a total that disagrees with that quote is refused rather than
stored, and a quote that cannot be read refuses the booking (section
26, `FR-PRC-1`..`FR-PRC-3`).

FR-RES-2 — Modify reservation. Staff can change the dates, room type,
or guest of an existing reservation before check-in.
Given a reservation that has not been checked in; when staff change
its dates, room type, or guest and confirm; then the reservation
reflects the new values, its quoted price is recalculated from the
rate plan in force, and the change is recorded with who made it and
when. Amendment (Refs #631): a modification is guarded against the
same recorded capacity as a creation, and a refused modification
leaves the reservation and its change history untouched (section 27;
`FR-OVB-2`).
Amendment (Refs #632): the recalculated price is the Pricing quote for
the effective post-change type, dates, and discount; a request total
that disagrees, or a quote that cannot be read, refuses the change and
leaves the reservation as stored, and a price-basis change is recorded
with the actor and the time (section 26, `FR-PRC-4`).

FR-RES-3 — Cancel reservation with reason. Staff can cancel a
reservation before check-in and must record a reason.
Given a reservation that has not been checked in; when staff cancel it
and record a cancellation reason; then the reservation state becomes
cancelled with the reason kept, and the held availability is released
for the cancelled dates.

FR-RES-4 — Walk-in booking. Staff can create a same-day reservation
for a guest at the desk.
Given a guest arrives without a reservation and a room type has
availability for tonight; when staff create the reservation with
today as arrival; then the reservation is created in the confirmed
state, ready for immediate check-in, and appears on today's arrivals list.

FR-RES-5 — Reservation calendar. Staff can see reservations across
dates and room types on one screen.
Given reservations exist across several dates and room types; when
staff open the calendar; then every reservation appears on its
correct dates with its room type and state, and selecting one shows
its reference, guest, and price.

Amendment (Refs #648): the desk surface that carries the
list-and-detail half of this condition — a read-only booking register
at `/app/bookings` listing the bookings staying in an inclusive night
range with guest, reference, room type, assigned room, dates, nights,
quoted total, and state, with a fresh `GetReservation` row detail — is
worded in section 25 (`FR-BMV-1`..`FR-BMV-7`). The
date-by-room-type grid half stays unimplemented and is recorded as a
gap there; this condition is otherwise unchanged.

FR-RES-6 — No-show handling. Staff can mark an unarrived reservation
as no-show and release the held room.
Given a reservation whose arrival date has passed without check-in;
when staff mark it as no-show; then the reservation state becomes
no-show, the held room is released for sale, and the no-show is kept
in the reservation history.

### 1.2 Front-desk check-in and check-out (`FR-FDK-*`)

FR-FDK-1 — Check-in. Staff can register arriving guests and assign a
ready room.
Given a reservation due for arrival and a vacant, clean, inspected
room of the booked type; when staff check the guest in against that
room; then the reservation becomes an in-house stay linked to the
room, and the room state becomes occupied.
Amendment (Refs #647): the desk commit assigns only the room the
guest is actually in and takes back the room it assigned when that
same commit does not land while no stay was recorded, returning it to
the ready state it held, so a failed check-in leaves no room occupied
with no stay behind it (section 24, `FR-REA-1`).

FR-FDK-2 — Check-out. Staff can close the stay, present the folio,
and release the room.
Given an in-house stay with a settled folio (zero balance) or an
authorised approval recorded under `FR-BIL-7`; when staff check the
guest out; then the stay is closed, the folio is presented as the
final invoice, and the room state becomes vacant and dirty.
Amendment (Refs #588): at the desk the close performs the release
itself for the room the stay held, releases nothing when the close
did not commit, and reports a release it could not confirm without
reopening or retrying the close (section 19.3, `BR-18`).
Amendment (Refs #601): the close is decided on the folio Billing
holds — the service re-reads that folio and re-validates the
approval recorded against it, the balance and the approval object a
request carries are advisory only, and a folio that cannot be read
refuses the close instead of closing on an unverified balance
(section 22, `FR-CKS-1`..`FR-CKS-5`).
Amendment (Refs #646): the close also completes the booking behind
the stay — the reservation reaches its terminal closed (completed)
state, stops counting as an active booking for availability, the
calendar, and the booking guard, and its past stay stays in history
— so the departed room type is sellable and the departed room is
reusable the same day. The close performs that completion itself, as
part of the one check-out the desk already confirms, and a refused
close completes nothing (section 23, `FR-DEP-1`..`FR-DEP-5`).

FR-FDK-3 — Room moves. Staff can move a guest to another room
mid-stay with the history kept.
Given an in-house stay and a vacant, clean, inspected room; when
staff move the guest to the new room; then the stay links to the new
room, the old room becomes vacant and dirty, and the move with both
room numbers and its time is kept in the stay history.
Amendment (Refs #647): the Stay screen carries the reassignment
affordance that performs the move — the arrival-time swap after a
committed check-in and the mid-stay move are the same path — and that
path assigns the target room, moves the stay, then releases the
vacated room, with a refused or aborted attempt leaving no room
occupied by it (section 24, `FR-REA-2`..`FR-REA-4`).

FR-FDK-4 — Early check-in and late check-out. Staff can record early
arrivals and late departures against the stay.
Given an in-house stay whose actual arrival or departure falls
outside the hotel's standard times; when staff record the early
arrival or late departure; then the actual times are kept on the
stay and remain visible on the arrivals and departures lists.

FR-FDK-5 — Arrivals and departures list. Staff can see daily lists of
who is expected, in house, and leaving.
Given reservations, in-house stays, and departures exist for today;
when staff open the daily lists; then expected arrivals, in-house
guests, and due departures each appear exactly once with guest name,
room or room type, and state.

### 1.3 Rooms and housekeeping (`FR-RMS-*`)

FR-RMS-1 — Room inventory with live status. Staff can see every room
with its current state.
Given rooms exist in any mix of occupied, vacant, dirty, clean,
inspected, and out-of-order states; when staff open the room view;
then every room appears exactly once with its correct current state.

FR-RMS-2 — Housekeeping status updates. Staff can mark rooms dirty,
clean, or inspected as work completes.
Given a room in a dirty state; when staff mark it clean and then
inspected; then the room state advances through each recorded change
with who made it and when, and an inspected vacant room is offered
for check-in assignment.

FR-RMS-3 — Out-of-order and maintenance blocks. The manager can take
rooms out of sale with a recorded reason and date range.
Given a room and a date range with a recorded reason; when the
manager blocks the room; then the room shows out of order for that
range, and no new reservation or check-in can take that room for a
blocked date.

FR-RMS-4 — Room setup and attributes. The manager can define floors,
bed types, and features per room and room type.
Given a new or edited room or room type; when the manager saves its
floor, bed type, capacity, and features; then the values appear in
the room inventory and are available when assigning rooms at
check-in. Desk surface (Refs #590): section 20 specifies the screen
that performs this save and its floor move, with the capability
statement unchanged. Server-side field rule (Refs #637): a present
`capacity` is a whole number of at least 1 — no upper bound is
invented — and every other present value is refused
`VALIDATION_FAILED` naming the field with nothing written, while an
omitted capacity keeps today's create-none/update-keeps meaning; the
capability statement above is unchanged (section 39; `BR-69`,
`AC-CAP-1`..`AC-CAP-3`). Server-side field rule (Refs #774): a present
`features` is one plain object within the declared #640 shape — at most
16 own string keys of 1–64 UTF-16 code units and values a string of at
most 256 UTF-16 code units, a finite number, or a boolean — and every
other present value is refused `VALIDATION_FAILED` naming `features`
with nothing written, while an omitted `features` keeps today's
create-`{}`/update-keeps meaning and stored objects outside the rule
read exactly as before; the capability statement above is unchanged
(section 43; `BR-73`, `AC-FEA-1`..`AC-FEA-3`).

### 1.4 Rates and availability (`FR-RTE-*`)

FR-RTE-1 — Rate plans per room type. The manager can define sellable
prices per room type, season, and day.
Given a room type and a date range; when the manager saves a nightly
price for that combination; then new reservations for that room type
and date quote that price. Desk surface (Refs #590): section 20
specifies the range save that writes one row per night, with the
capability statement unchanged. Failure reporting (Refs #767): a plan
write the store could not perform answers the service's existing
store-failure envelope instead of a fabricated success, and the same
request retried after the database recovers creates the plan, while a
healthy create or update keeps today's stored values, event, and
response; the capability statement above is unchanged (section 41;
`BR-71`, `AC-PLN-1`..`AC-PLN-3`).

FR-RTE-2 — Availability overview. Staff can see sellable rooms by
room type and date at a glance.
Given rooms, reservations, and out-of-order blocks exist; when staff
open the availability view for a date range; then each room type and
date shows the count of rooms still sellable, excluding occupied,
blocked, and already-reserved rooms.
Amendment (Refs #646): "already-reserved" means a reservation in the
active set only — `confirmed` or `checked-in`; a closed (completed),
cancelled, or no-show reservation holds nothing for the dates it
covers, so a departed booking never reduces the sellable count
(section 23, `FR-DEP-2`).
Amendment (Refs #631): the
booking guard's ceiling comes from the same recorded room inventory
this view counts — the rooms of the type less the rooms blocked for
the dates — so the count staff see and the capacity the guard enforces
cannot disagree about which rooms are blocked or held (section 27;
`BR-47`).
Amendment (Refs #636): the count reads the room's recorded state as
well as its covering blocks — `out-of-order` and `occupied` rooms are
excluded, every vacant state (`vacant-dirty`, `vacant-clean`,
`vacant-inspected`) stays sellable, and a single-room read on a
non-sellable state answers `sellableCount: 0` without claiming
availability (section 37; `BR-67`). The booking guard's ceiling stays
`BR-47`'s rooms of the type less the rooms blocked for the dates
(ADR-0006 D2).

FR-RTE-3 — Manual discounts and special rates. The manager can apply
a named discount or special price to a reservation.
Given a reservation with a quoted price; when the manager applies a
named discount or special price; then the reservation shows the
adjusted price with the discount name kept, and the folio charges
follow the adjusted price.

FR-RTE-4 — Stay restrictions. The manager can set minimum stay or
closed-to-arrival days per date range.
Given a minimum-stay or closed-to-arrival restriction on a date
range; when staff attempt a reservation that violates it; then the
reservation is refused with the violated restriction named.

FR-RTE-5 — Reservation price basis. Every reservation carries the
rate plan and price it was quoted from.
Given an applicable rate plan at booking time; when the reservation
is created; then it records the rate plan used and the nightly
breakdown, so a later rate change does not alter the quoted price
unless staff explicitly recalculate it under `FR-RES-2`.
Amendment (Refs #632): the price the reservation freezes is read from
Pricing (`QuotePrice`) at the moment the booking or the change
commits, not asserted by the caller, and a later rate change still does
not alter it (section 26, `FR-PRC-1`, `FR-PRC-4`).

### 1.5 Guests and CRM (`FR-GST-*`)

FR-GST-1 — Guest profiles with stay history. Staff can keep one
record per guest with past and upcoming stays.
Given stays linked to a guest; when staff open the guest profile;
then the profile shows the guest's details with every past and
upcoming stay linked to it.
Amendment (Refs #640): a name lookup returns a profile only when the
name is unambiguous — a name matching two or more guests is refused
naming `fullName` and returns no profile, `contact`, `preferences`,
`notes`, or stay links, while a unique name, an unknown name, and every
`guestId` read answer exactly as before (section 33, `FR-GID-1`,
`BR-63`).

FR-GST-2 — Guest preferences and notes. Staff can store preferences
and remarks that are visible at booking time.
Given a guest profile with saved preferences or notes; when staff
start a new reservation for that guest; then the preferences and
notes are shown before the booking is confirmed.
Amendment (Refs #640): what the write stores is bounded —
`contact` and `preferences` take one declared shape and `notes` one
declared length, a value outside its bound is refused naming the field
with nothing written, and a profile already holding a longer note or a
differently shaped object still reads exactly as today (section 33,
`FR-GID-2`, `BR-63`).

FR-GST-3 — Repeat-guest recognition. Staff can see that a guest has
stayed before at booking time.
Given a guest with at least one completed stay; when staff search
for the guest while booking; then the guest is flagged as returning
with the count of past stays visible.

FR-GST-4 — Booking confirmation record. Staff can produce a
confirmation the hotel can share with the guest.
Given a confirmed reservation; when staff request its confirmation;
then a confirmation showing the hotel, guest, dates, room type, and
quoted price is produced in a form the hotel can print or send as a
message.
Amendment (Refs #640): the snapshot's `dates.checkIn` and
`dates.checkOut` must be dates that exist on the calendar — the leap
day `2024-02-29` is accepted and `2026-13-45` or `2026-02-31` is
refused naming the field — while the date-order behaviour is unchanged
(section 33, `FR-GID-3`, `BR-63`).

### 1.6 Billing and folio (`FR-BIL-*`)

FR-BIL-1 — Guest folio. Each stay has one running folio collecting
room charges and charge items.
Given a checked-in stay; when staff open its folio; then a single
folio exists for the stay showing every posted charge and payment
with a running balance.
Amendment (Refs #634): the folio is created only for a stay Stay
confirms exists and is in house, verified through the registered
Billing -> Stay read before the folio row is written, and a folio
Billing already holds stays readable in every stay state (section 28,
`FR-FWV-5`, `BR-50`).

FR-BIL-2 — Room and extra charges. Staff can post nightly room
charges and charge items to the folio.
Given an in-house stay; when staff post a nightly room charge or a
hotel-defined charge item; then the folio line shows the item, amount,
and posting time, and the balance increases by the line amount.
Amendment (Refs #600): the desk check-out posts the stay's nightly
room charge itself, at its review step and before any balance is
presented, at the stay's own frozen quoted total (`FR-RTE-5`), once
per stay and never a second time, and posts nothing for a stay whose
quoted total is zero; a room charge that cannot be posted refuses the
check-out instead of closing an uncharged folio (section 21,
`FR-CKP-1`..`FR-CKP-5`).
Amendment (Refs #634): a charge posts only after the stay is verified
in house on that same request, so an unknown, closed, or unreadable
stay takes no line and no balance change (section 28,
`FR-FWV-1`..`FR-FWV-3`, `BR-51`).

FR-BIL-3 — Payment recording. Staff can record cash and card
payments against the folio.
Given an open folio with a balance; when staff record a cash or card
payment with its amount; then the payment appears on the folio with
method and time, and the balance decreases by the paid amount.
Amendment (Refs #634): a payment records only after the stay is
verified in house on that same request, so an unknown, closed, or
unreadable stay takes no payment and no balance change, and a payment
arriving after the stay closed is refused rather than recorded
(section 28, `FR-FWV-1`, `FR-FWV-3`, `FR-FWV-4`, `BR-51`).

FR-BIL-4 — Invoice and receipt. Staff can produce a printable
invoice and payment receipt for the guest.
Given a folio with charges and payments; when staff request the
invoice or a receipt; then the printed invoice matches the folio
lines and balance exactly, and each receipt matches one recorded payment.

FR-BIL-5 — Configurable taxes and fees. Hotel-set tax and fee rules
apply to folio lines.
Given tax and fee rules set by the hotel; when a charge is posted;
then the folio shows the tax and fee amounts derived from those
rules, and the balance includes them.

FR-BIL-6 — Day-close totals. The manager can close the day with
totals of charges and payments taken.
Given a business date with posted charges and recorded payments;
when the manager runs day-close; then the system produces the totals
of charges and of payments per method for that date, and the totals
agree with the folios posted that day.

FR-BIL-7 — Settlement before check-out. Check-out requires a settled
folio or a recorded approval.
Given an in-house stay whose folio has a non-zero balance; when staff
attempt check-out; then check-out is refused unless an authorised
approval for the open balance is recorded against the folio.
Amendment (Refs #588): the approval is the record written through
the open-balance approval operation, carrying the approver identity,
the role held, and the recorded time — a free-form string is not an
approval — and every route to the close re-reads the balance at
that moment, refusing on an incomplete or unknown-role record
(section 19.3, `BR-17`).
Amendment (Refs #601): the refusal is enforced on the folio's own
record, not on the one a request supplies. The close passes only
when the folio Billing holds reads a zero balance or carries a
provenanced approval — approver identity, a role from the hotel's
fixed three, and a recorded time — and an approval written with a
role outside that set is refused at recording time and stamped with
the service's own clock (section 22, `FR-CKS-3`, `BR-46`).
Amendment (Refs #634): an approval records only after the stay is
verified in house on that same request, so an unknown, closed, or
unreadable stay records no approval — the check-out gate never reads
an approval written after the stay left house (section 28,
`FR-FWV-1`..`FR-FWV-3`, `BR-51`).

### 1.7 Reporting (`FR-RPT-*`)

FR-RPT-1 — Occupancy report. The owner can see occupied and
available rooms over a chosen period.
Given bookings across a chosen period; when the owner opens the
occupancy report; then each date shows occupied and available room
counts that agree with the reservations and stays in the system.

FR-RPT-2 — Revenue summary. The owner can see room and extra revenue
totals over a chosen period.
Given posted charges across a chosen period; when the owner opens the
revenue summary; then room revenue and extra revenue totals agree
with the folios posted in that period.

FR-RPT-3 — Front-desk daily sheet. The manager can open a one-page
view of arrivals, in-house guests, departures, and open balances.
Given today's reservations, stays, and folios; when the manager
opens the daily sheet; then arrivals, in-house guests, departures,
and folios with open balances each appear with figures that agree
with the underlying records.

FR-RPT-4 — Housekeeping status report. Staff can see rooms needing
cleaning or inspection right now.
Given rooms in dirty and clean-but-uninspected states; when staff
open the housekeeping report; then every room needing cleaning or
inspection appears, and rooms already inspected or out of order do
not.

### 1.8 Configuration and administration (`FR-ADM-*`)

FR-ADM-1 — Hotel profile setup. The owner can set the hotel's
identity, contact details, and local settings.
Given valid hotel identity, contact, and local settings entered by
the owner; when saved; then the details appear on confirmations,
invoices, and receipts, and the local settings govern dates, times,
and stay policies hotel-wide.
Amendment (Refs #639): a settings write reaches the store only after
the session is checked — an unauthenticated settings call answers
`UNAUTHENTICATED` (401) before its body is read, so no parse error
comes back — and a value that breaks its key's declared shape is
refused with `VALIDATION_FAILED` naming the key and the whole write,
so the saved local settings stay the set they were (section 34,
`FR-CFG-1`..`FR-CFG-3`, `BR-64`).

FR-ADM-2 — User accounts and roles. The owner can create accounts for
owner, manager, and front-desk staff with matching access.
Given a new user with a name, sign-in identity, and one of the
three roles; when the owner saves the account; then the user can
sign in and can reach exactly the functions its role permits:
front-desk staff operate the desk, the manager additionally controls
rates, rooms, and reports, and the owner additionally controls users
and hotel setup. Room and room-type inventory is co-editable:
`FR-ADM-3` (owner) and `FR-RMS-4` (manager) edit the same inventory
with no primary. Desk surface (Refs #590): section 20 specifies the
product wording a non-manager sees on the management screen; it adds
no enforcement and no role.

FR-ADM-3 — Room and room-type setup. The owner can define the
property's rooms, types, and capacity.
Given rooms with numbers, room types, floors, and capacity entered
by the owner; when saved; then the rooms appear in the inventory,
availability, and calendar with the defined capacity and type.

FR-ADM-4 — Rate-plan and policy setup. The manager can enter rate
plans, check-in and check-out times, and stay policies.
Given rate plans, standard check-in and check-out times, and stay
policies entered by the manager; when saved; then new reservations
price from those rate plans and arrivals and departures lists use
those standard times. Standard check-in and check-out times are a
single shared setting, co-editable here and under `FR-CUS-2`, not
two separate settings.

FR-ADM-5 — Data export and backup. The owner can export hotel data
and keep restorable on-premise copies.
Given the owner's request; when an export or backup runs; then a
complete copy of the hotel's data (reservations, stays, folios, and
payments, per `NFR-BKP-1`) is written to on-premise storage
and the system reports success or failure of the run to the owner.

### 1.9 Per-hotel workflow customisation (`FR-CUS-*`)

FR-CUS-1 — Customisable required guest fields. The owner can choose
which guest details are mandatory at booking and at check-in.
Given the owner marks a guest field mandatory for booking or for
check-in; when staff confirm a booking or check-in without that
field; then the action is refused and the missing field is named.
Amendment (Refs #639): the list itself is written through the hotel
settings only as a non-empty array of distinct, non-blank text entries
— a write that breaks that shape is refused naming
`requiredGuestFields` with nothing written — so the list the gate reads
is never silently replaced by a malformed value (section 34,
`FR-CFG-2`, `BR-64`).

FR-CUS-2 — Customisable stay policies. The owner can set the hotel's
check-in and check-out times and cancellation wording.
Given times and cancellation wording saved by the owner; when staff
book, check in, or cancel; then the hotel's own times and wording
are the ones shown and enforced. The standard times are the same
single shared setting as `FR-ADM-4`.
Amendment (Refs #639): the times are saved only as 24-hour `HH:MM`
text, the reason list only as a list of non-blank text entries, and the
wording only as text — a write that breaks a key's shape is refused
naming that key with nothing written, so the desk never reads back a
malformed time or wording (section 34, `FR-CFG-2`, `BR-64`).

FR-CUS-3 — Custom charge items. The manager can define the hotel's
own charge items.
Given a charge item with a name and price defined by the manager;
when staff post charges; then the hotel's item is available to post
to any folio and appears on invoices under its own name.

## 2. Non-functional requirements

NFR-DEP-1 — Single-property on-premise installation. One installation
serves exactly one hotel property: its rooms, reservations, guests,
and folios belong to that property alone.
Given a running installation; when any screen, report, or export is
used; then only that property's data can appear, and data from any
other property never appears. Target: 100% of sampled records in
acceptance testing belong to the installed property.

NFR-BKP-1 — Backup frequency and recovery point. The hotel loses no
more than one operating day of data after a failure the backup story
covers.
Given daily backups run as configured; when the host fails and data
is restored from the latest backup; then every reservation, stay,
folio, and payment recorded at least 24 hours before the failure is
present. Targets: recovery point objective (RPO) at most 24 hours;
a scheduled backup completes successfully at least 6 days out of 7.

NFR-BKP-2 — Restore time and verifiability. A failed installation can
be brought back on equivalent on-premise hardware within half a
working day, and the owner can tell a backup worked without
technical help.
Given a restorable copy and equivalent hardware; when restore is
performed; then the system is operable again within 4 hours
(recovery time objective, RTO), and every backup run reports plain
success or failure with its time to the owner or manager. Targets:
RTO at most 4 hours; 100% of backup runs produce a visible
success-or-failure report.

NFR-AUD-1 — Audit trail for reservation, room, and folio changes.
Every creation, change, cancellation, state transition, charge, and
payment records who did it and when, and the trail cannot be edited
through normal use.
Given any change covered above; when the change is saved; then the
record keeps the acting user and timestamp, and no desk, manager, or
owner function alters or deletes that entry. Target: 100% of sampled
changes in acceptance testing carry an unaltered actor and
timestamp. (A dedicated on-screen audit log view is a Later product
capability; this requirement covers recording only.)

NFR-CON-1 — No double-booking under simultaneous bookings. Two staff
booking the last sellable room for overlapping dates cannot
both succeed.
Given one remaining sellable unit for the requested dates; when two
staff submit bookings for overlapping dates at the same time; then
exactly one booking succeeds and the other is refused with the
conflict named. Target: 0 double-bookings across repeated paired
simultaneous attempts in acceptance testing. Amendment (Refs #631):
the last sellable unit is the capacity the hotel records for those
dates; a request's `sellableUnits` can neither raise nor lower it, and
the target is unchanged (section 27; `FR-OVB-4`, `BR-49`).

NFR-CON-2 — No double room assignment at check-in. Two staff
checking different guests into the same ready room at the same time
cannot both succeed.
Given one ready room; when two check-ins target it simultaneously;
then exactly one check-in takes the room and the other is refused
with the room conflict named. Target: 0 double assignments across
repeated paired simultaneous attempts.

NFR-PERF-1 — Desk response under a full small hotel. With 50 rooms,
a full book of reservations, and 5 staff signed in at once, routine
desk actions stay within fixed bounds.
Given the load above; when staff open the reservation calendar,
availability view, arrivals list, or a folio; then each screen shows
complete results within 2 seconds, and check-in, check-out, charge
posting, and payment recording each complete within 3 seconds.
Targets: 2 seconds for the named views; 3 seconds for the named
actions; measured at the desk on the hotel's own premises.

NFR-PERF-2 — Report response. The standard reports stay usable on a
full small hotel's data.
Given two years of operating data for a 50-room hotel; when the
owner or manager opens any standard report in section 1.7; then it
completes within 5 seconds. Target: 5 seconds per standard report.

NFR-SEC-1 — Role-based access. Every function is reachable only by
the roles the requirements grant it to, and guests have no sign-in.
Given each of the three roles; when a user attempts a function its
role is not granted; then access is refused. Targets: 100% of
out-of-role attempts refused in acceptance testing; 0 guest-facing
sign-ins exist.

NFR-SEC-2 — Authentication. Every user signs in with a unique
identity and a secret, and unattended sessions do not stay open.
Given sign-in and idle-session rules; when a wrong secret is entered
5 times in a row for one identity, the identity locks until the
owner or manager unlocks it, and a sign-in attempt against the
locked identity is refused with code `IDENTITY_LOCKED` (distinct
from `UNAUTHENTICATED` for a wrong secret or an expired session);
when a session idles 15 minutes, it signs out. Targets: lockout after 5 consecutive failures; automatic
sign-out after 15 idle minutes.

NFR-RET-1 — Data retention. Closed stays, folios, payments, and
their audit entries stay retrievable for at least 24 months of
operating data in the live system, and records newer than the
hotel's configured retention floor cannot be purged.
Given the retention floor configured for the hotel (a hotel local
setting owned by `FR-ADM-1`); when a purge is attempted; then
records newer than the floor are kept and the purge
refuses them. Targets: 24 months minimum retrievable history; 0
records removed from within the floor. (The legal minimum period, if
longer, is open question OQ-4.)

NFR-TZ-1 — Date and timezone handling. Every timestamped record
carries its UTC offset, and every date shown or reported follows the
hotel's local date.
Given the hotel's configured local timezone; when a reservation,
stay event, charge, payment, or report date is recorded or shown;
then the stored record carries the UTC offset and the displayed
date matches the hotel's local calendar day, including across
daylight-saving changes where applicable. Target: 100% of sampled
records carry an offset and render on the correct local date.

NFR-I18N-1 — Internationalisation with Vietnamese primary.
The desk operates in Vietnamese as the primary target language
with English as the development and fallback language; both ship
from the message catalogue with no behaviour change between
locales.
Given the running system in either locale; when any screen,
confirmation, invoice, receipt, or report is shown; then every
user-visible string comes from the message catalogue (no
behaviour logic depends on either language's wording), a missing
Vietnamese string falls back to its English source, and dates,
numbers, and currency follow the active locale
rules. Targets: 100% of user-visible strings sourced from the
catalogue in both locales; the Vietnamese key set stays at
parity with the English set (every placeholder intact).

NFR-AVL-1 — On-premise availability. The desk keeps working through
an internet outage.
Given the hotel's internet connection is down; when staff book,
check in, check out, post charges, record payments, and print invoices;
then every one of those actions completes on the on-premise
installation exactly as when connected. Target: 100% of the named
desk actions succeed with no outside connectivity.

Amendment (Refs #630): the transport every operation is served under
is stated in section 30 (`NFR-BND-1`..`NFR-BND-3`) — one declared
request-body ceiling for all eight backend services with the refusal
raised before any work, and explicit finite header-read, body-read,
response-write, and idle bounds on every server the bundle runs — so
the NFRs above keep their wording and targets and this section gains
no other clause.

Amendment (Refs #635): a money amount is stated in section 31
(`NFR-AMT-1`..`NFR-AMT-4`) — every Billing money field takes a whole
number of minor units bounded by one declared ceiling, a fractional or
over-ceiling value is refused naming the field before any service,
store, provider, or folio call runs, and the tax-rule percent is
bounded as a number rather than as money — so the NFRs above keep
their wording and targets and this section gains no other clause.

Amendment (Refs #641): a report window is stated in section 32
(`NFR-RPT-1`) — both range reports bound `dateTo` to 730 nights after
`dateFrom`, 731 inclusive dates, and refuse a wider window with the
shared envelope before the store lock is taken and before any per-date
walk runs — so the NFRs above keep their wording and targets and this
section gains no other clause.

Amendment (Refs #640): no NFR changes for the guest identity and
payload rules — section 33 states them (`FR-GID-1`..`FR-GID-3`): an
ambiguous name lookup is refused instead of resolved by first match,
the `contact`/`preferences` shape and the `notes` length are bounded on
write only, and the confirmation snapshot takes calendar-valid dates.
The NFRs above keep their wording and targets, section 33.4 is the
no-change statement, and this section gains no other clause.

Amendment (Refs #639): no NFR changes for the Admin request ordering
and the config write shapes — section 34 states them
(`FR-CFG-1`..`FR-CFG-3`): a session-guarded Admin operation checks the
session before it reads the body, so an unauthenticated request answers
401 ahead of any parse refusal, and a config value that breaks its key's
declared shape is refused naming the key with nothing written. `NFR-BND-1`
keeps its ceiling and its parse refusals for every request that
reaches the body read — an unauthenticated session-guarded request is
refused 401 first and `SignIn` keeps the ceiling — the NFRs above keep
their wording and targets, section 34.4 is the no-change statement, and
this section gains no other clause.

Amendment (Refs #643): no NFR changes for the audit-actor provenance —
section 35 states it (`FR-SEC-1`..`FR-SEC-4`): the recorded actor on
every outbox event, change row, and state-history row is the
authenticated session, the request's `actor`/`updatedBy` value is
demoted to a `requestActor` annotation and never overrides it, and the
Admin config write records the resolved caller's `signinIdentity`.
`NFR-AUD-1` keeps its wording and its 100% target and gains only the
decided source of the actor it already required; `NFR-SEC-1`/`NFR-SEC-2`
hold because token verification, HMAC, expiry, revocation, roles, the
lockout, and the 15-minute idle sign-out are untouched and named out of
scope. The NFRs above keep their wording and targets, section 35.4 is
the no-change statement, and this section gains no other clause.

Amendment (Refs #642): no NFR changes for the failed-rebuild rule —
section 36 states it (`FR-RPT-5`..`FR-RPT-7`): a rebuild builds its
candidate read model aside and publishes it in one swap only after every
event projects, an aborted rebuild leaves the previously served
projections, offsets, and as-of stamp intact, a report read answers one
complete set and is never refused for staleness, and a successful
rebuild stays byte-identical to today's clear-and-replay output.
`NFR-PERF-1` and `NFR-PERF-2` keep their targets because a read holds
only the mutex it already takes and never waits for a replay;
`NFR-CON-1`/`NFR-CON-2` hold because no booking, availability, or
room-assignment path moves and the rebuild stays the single writer;
`NFR-AVL-1`, `NFR-I18N-1`, `NFR-BND-1`..`NFR-BND-3`, and `NFR-RPT-1`
hold as written. The NFRs above keep their wording and targets, section
36.4 is the no-change statement, and this section gains no other clause.

## 3. Per-hotel workflow customisation behaviour

### 3.1 Configurable per hotel (no code changes)

| Lifecycle part | What the owner or manager can change | Behaviour |
|---|---|---|
| Required guest fields | Which guest details are mandatory at booking and at check-in (`FR-CUS-1`) | Refusal names the missing field; optional fields stay optional |
| Check-in and check-out times | The hotel's standard times (`FR-CUS-2`, `FR-ADM-4`) | Arrivals, departures, and early/late recording use the hotel's times |
| Cancellation reasons | The hotel's own list of cancellation reasons (`FR-RES-3`) | Cancelling requires picking one of the hotel's reasons |
| No-show rules | Whether a no-show keeps any charge and which reason list applies (`FR-RES-6`) | Marking no-show follows the hotel's rule and keeps the reason |
| Open-balance check-out | Whether check-out with an open balance needs an approval, and which role may approve (`FR-BIL-7`) | Unapproved open-balance check-out is refused; approvals are recorded with who approved, the role held, and when, and the close is decided on that recorded approval, never on a value a request supplies (`BR-46`) |
| Charge items | The hotel's own charge items with names and prices (`FR-CUS-3`) | Only defined items can be posted; invoices show the hotel's names |
| Taxes and fees | The hotel's tax and fee rules (`FR-BIL-5`) | Folio lines derive tax and fee amounts from the hotel's rules |
| Stay restrictions | Minimum stay and closed-to-arrival days per date range (`FR-RTE-4`) | Violating reservations are refused with the restriction named |
| Discounts and special rates | Named discounts the manager may apply (`FR-RTE-3`) | Applied discounts are kept by name on the reservation and folio, with the quote applying the discount before the total is frozen (`BR-52`) |
| Cancellation wording | The hotel's cancellation wording shown to guests (`FR-CUS-2`) | Confirmations carry the hotel's wording |

### 3.2 Fixed in the MVP (not configurable per hotel)

- The lifecycle order itself: reservation precedes check-in, check-in
  precedes an in-house stay, and check-out closes the stay and
  completes the reservation behind it (`FR-DEP-1`, Refs #646); no
  hotel can skip, reorder, or rename these states.
- One folio per stay and one property per installation: folios cannot
  be split across payers and data cannot be shared across properties
  in the MVP.
- The three roles (owner, manager, front-desk staff) and what each
  may reach; custom roles beyond the defaults are Later.
- No event-driven automation: no automatic status changes, reminders,
  or messages fire from lifecycle events; automated workflow rules
  are Later.
- Cash and card are the only payment methods; further methods are an
  open product decision (OQ-1).

### 3.3 How the owner configures without code

Given the owner or manager opens the hotel's settings; when they
change any item in section 3.1 and save; then the desk immediately
works with the new setup — new bookings, check-ins, charges, and
prints follow the changed configuration with no restart, no file
editing, and no technical assistance. Each change records who made
it and when under `NFR-AUD-1`.

## 4. Traceability

Each row maps one MVP product-scope capability to its FR id(s). Test
spec ownership transfers to `qa-lead`: each handoff note states what
each guard must observe. Later and out-of-scope items from the
product scope have no FR and are listed in section 6.

| Product-scope capability | FR id(s) | Test-spec handoff note for `qa-lead` |
|---|---|---|
| Create direct reservation | FR-RES-1, FR-RTE-5 | Guard books each room type across a season boundary and checks quoted price and reference; guard books once with a total that agrees with the Pricing quote and once with a total that disagrees, and checks that the stored total is the quote, that the disagreeing attempt is refused `PRICE_CHANGED` with nothing stored, and that an unreadable Pricing refuses the booking (Refs #632); guard books with an inflated, a low, and an absent `sellableUnits` against the hotel's recorded capacity and checks none of them moves the ceiling, and checks an unreadable capacity source refuses rather than overbooks (Refs #631) |
| Modify and cancel reservation | FR-RES-2, FR-RES-3 | Guard changes dates/type/guest, checks repricing, then cancels and checks the reason and released availability; guard checks the reprice is the Pricing quote with a price-basis change row carrying the actor, a disagreement refused with the reservation unchanged, and an unreadable Pricing refused (Refs #632); guard modifies into sold-out dates and into a sold-out type with an inflated `sellableUnits` and checks the conflict with the reservation unchanged (Refs #631) |
| Walk-in booking | FR-RES-4 | Guard creates a same-day booking and checks arrival-state readiness and arrivals-list entry |
| Reservation calendar | FR-RES-5 | Guard seeds multi-date, multi-type bookings and checks placement and detail drill-down; guard reads the booking register across an inclusive night range and checks each row's guest, reference, type, assigned room, dates, nights, total, and state, the plain empty range, the fresh read-back detail, and the failure states with no invented value (Refs #648) |
| No-show handling | FR-RES-6 | Guard marks a past-arrival booking no-show and checks state, released room, and history |
| Check-in | FR-FDK-1 | Guard checks in against a ready room and checks stay link and occupied state; guard refuses a commit after the assignment and checks that the room it assigned is released back to ready with the refusal named, and that a refusal after the stay committed keeps the room occupied with the stay in house (Refs #647) |
| Check-out | FR-FDK-2, FR-BIL-7 | Guard checks out a settled stay and checks closure, final invoice, and vacant-dirty state with the departed room released once and the desk lists re-read; guard attempts open-balance check-out and checks refusal on every desk route unless an authorised, provenanced approval is recorded, and that an approved close stays closed when the release fails (Refs #588); guard closes through the service with a forged balance and again with a forged approval and checks that both are refused on the folio Billing holds, that an unreadable folio refuses rather than closes, and that the desk flows keep passing (Refs #601); guard completes the booking behind the stay on the same close and checks that the departed booking reads closed, holds nothing for availability, and leaves the departed room reusable the same day (Refs #646); guard attempts a charge, a payment, and an approval against an unknown stay, a closed stay, and an unreadable Stay and checks each is refused with nothing written, while a departed stay's folio, invoice, and receipts still read and print (Refs #634) |
| Room moves | FR-FDK-3 | Guard moves an in-house guest and checks both room states and kept history; guard reassigns a guest checked into the wrong room through the desk path and checks that the vacated room is released vacant-dirty, the target room occupied, and the move with both rooms and its time visible, with a refused attempt leaving no room occupied by it (Refs #647) |
| Early check-in and late check-out | FR-FDK-4 | Guard records off-hours arrival/departure and checks kept times and list visibility |
| Arrivals and departures list | FR-FDK-5 | Guard seeds all three groups and checks exactly-once listing with names and states |
| Room inventory with live status | FR-RMS-1 | Guard sets every state and checks each room appears once with the right state |
| Housekeeping status updates | FR-RMS-2 | Guard walks dirty to inspected and checks check-in offer and change record |
| Out-of-order and maintenance blocks | FR-RMS-3 | Guard blocks a range and checks display plus refused booking and check-in on blocked dates |
| Room setup and attributes | FR-RMS-4 | Guard defines floor/bed/features and checks inventory and assignment visibility; guard saves a whole capacity of `1` and `21` and checks each reads back unchanged, and saves a negative, zero, fractional, non-finite, and non-number capacity and checks each is refused `VALIDATION_FAILED` naming `capacity` with nothing written, no `room-upserted` event, and never a 500, in both stores (Refs #637); guard saves a bounded `features` object and checks it reads back unchanged, and saves an out-of-bound or non-object `features` and checks each is refused `VALIDATION_FAILED` naming `features` with nothing written, no `room-upserted` event, and never a 500, in both stores (Refs #774) |
| Rate plans per room type | FR-RTE-1 | Guard sets seasonal/day prices and checks new quotes follow them |
| Availability overview | FR-RTE-2 | Guard seeds occupancy, blocks, and bookings and checks per-type per-date counts; a completed (closed), cancelled, or no-show booking subtracts nothing from the count while a confirmed or checked-in one does (Refs #646); guard seeds `out-of-order`, `occupied`, and vacant rooms and checks the count excludes the two non-sellable states once per room while every vacant state stays sellable (Refs #636) |
| Manual discounts and special rates | FR-RTE-3 | Guard applies a named discount and checks kept name and folio effect |
| Stay restrictions | FR-RTE-4 | Guard sets each restriction type and checks refusal names the restriction |
| Guest profiles with stay history | FR-GST-1 | Guard links past and upcoming stays and checks profile completeness |
| Guest preferences and notes | FR-GST-2 | Guard saves notes and checks they surface before booking confirmation |
| Repeat-guest recognition | FR-GST-3 | Guard books for a past guest and checks the returning flag and stay count |
| Booking confirmation record | FR-GST-4 | Guard produces a confirmation and checks hotel, guest, dates, type, and price |
| Guest folio | FR-BIL-1 | Guard opens a stay folio and checks single folio with running balance; guard opens a fresh in-house check-in's balance and checks the one zero-balance folio is still created, and attempts an open for a stay with no folio that is unknown, closed, or unreadable and checks nothing is created (Refs #634) |
| Room and extra charges | FR-BIL-2 | Guard posts room and extra lines and checks lines plus balance movement; the desk check-out review posts the stay's one nightly room charge at its frozen quoted total when the folio carries none, posts nothing for an already-charged folio or a zero quote, and refuses the review when the charge cannot be posted (Refs #600); guard posts a charge only for a stay Stay confirms is in house and checks an unknown, closed, or unreadable stay writes no line, no balance change, and no event (Refs #634) |
| Payment recording | FR-BIL-3 | Guard records cash and card payments and checks method, time, and balance movement; guard checks a payment for an unknown, closed, or unreadable stay is refused with nothing recorded, and that a departed stay's receipt still prints for a payment taken before departure (Refs #634) |
| Invoice and receipt | FR-BIL-4 | Guard prints the invoice and receipts and checks exact match to folio and payments; guard opens a departed stay's folio read and checks the invoice and receipts still print and still match after check-out (Refs #634) |
| Configurable taxes and fees | FR-BIL-5 | Guard sets rules, posts a charge, and checks derived amounts and balance |
| Day-close totals | FR-BIL-6 | Guard posts a day of activity, closes, and checks per-method totals agree with folios |
| Occupancy report | FR-RPT-1 | Guard compares per-date counts against seeded bookings |
| Revenue summary | FR-RPT-2 | Guard compares room/extra totals against seeded folios |
| Front-desk daily sheet | FR-RPT-3 | Guard compares all four groups against underlying records |
| Housekeeping status report | FR-RPT-4 | Guard checks only rooms needing work appear |
| Hotel profile setup | FR-ADM-1 | Guard saves identity and local settings and checks prints and date behaviour |
| User accounts and roles | FR-ADM-2 | Guard creates each role and checks sign-in plus exact function reach |
| Room and room-type setup | FR-ADM-3 | Guard defines rooms and checks inventory, availability, and calendar uptake; guard saves a whole capacity of `1` and `21` through both inventory writes and checks each reads back unchanged, and saves a negative, zero, fractional, non-finite, and non-number capacity and checks each is refused `VALIDATION_FAILED` naming `capacity` with nothing written and no `room-upserted` event (Refs #637); guard saves a bounded `features` object and checks it reads back unchanged, and saves an out-of-bound or non-object `features` and checks each is refused `VALIDATION_FAILED` naming `features` with nothing written and no `room-upserted` event (Refs #774) |
| Rate-plan and policy setup | FR-ADM-4 | Guard saves plans, times, and policies and checks pricing and list behaviour |
| Data export and backup | FR-ADM-5 | Guard runs export/backup and checks completeness plus success/failure report |
| Customisable required guest fields | FR-CUS-1 | Guard marks fields mandatory and checks refusal names the field |
| Customisable stay policies | FR-CUS-2 | Guard saves times and wording and checks desk enforcement and display |
| Custom charge items | FR-CUS-3 | Guard defines an item and checks posting availability and invoice naming |

Coverage: 40 MVP capabilities mapped, 0 unmapped.

Amendment (Refs #627): the shared failure vocabulary is a transport-wide
requirement, not a capability — `FR-ERR-1`..`FR-ERR-3` (section 29)
constrain every operation's answer when it fails for a reason that is
not one of the hotel's refusals — so this table gains no row, the
40-capability count stands, and the handoff for those three requirements
is section 29.5.

Amendment (Refs #630): the transport bounds are likewise requirements on
every operation, not a capability — `NFR-BND-1`..`NFR-BND-3` (section
30) cap the body every backend service reads and bound each server's
header-read, body-read, response-write, and idle time — so this table
gains no row, the 40-capability count stands, and the handoff for those
three requirements is section 30.4.

The #631 booking-availability delta adds no capability and no row: the
overbooking guard's ceiling now comes from the hotel's recorded room
inventory rather than the request, so only the `Create direct
reservation` and `Modify and cancel reservation` handoff notes gain the
inflated-input and unreadable-capacity cases (section 27).

Amendment (Refs #635): the money-amount bounds are requirements on
every money-carrying operation, not a capability — `NFR-AMT-1`..
`NFR-AMT-4` (section 31) make every Billing money field a bounded
whole number of minor units refused before any work — so this table
gains no row, the 40-capability count stands, and the handoff for
those four requirements is section 31.4.

Amendment (Refs #641): the report-window cap is a requirement on the
two range reports, not a capability — `NFR-RPT-1` (section 32) bounds
`OccupancyReport` and `RevenueSummary` to 730 nights and refuses a
wider window before any work — so this table gains no row, the
40-capability count stands, and the handoff for that requirement is
section 32.4.

Amendment (Refs #640): the guest identity and payload rules are
requirements on one read and one write operation, not a capability —
`FR-GID-1`..`FR-GID-3` (section 33) refuse an ambiguous name lookup,
bound the guest `contact`/`preferences` shape and the `notes` length,
and require calendar-valid confirmation dates — so this table gains no
row, the 40-capability count stands, and the handoff for those three
requirements is section 33.5.

Amendment (Refs #639): the Admin ordering rule and the config write
shapes are requirements on the existing administration operations, not
a capability — `FR-CFG-1`..`FR-CFG-3` (section 34) check the session
before the body is read (401 before 400, 400 before 403, `SignIn`
unchanged) and refuse a config value that breaks its key's declared
shape with nothing written — so this table gains no row, the
40-capability count stands, and the handoff for those three
requirements is section 34.5. The `FR-ADM-1`, `FR-CUS-1`, and
`FR-CUS-2` rows above carry the matching pointers; their capability
wording and their guards are unchanged.

Amendment (Refs #643): the audit-actor provenance rule is a requirement
on every audited write, not a capability — `FR-SEC-1`..`FR-SEC-4`
(section 35) record the authenticated session as the actor on every
outbox event, change row, and state-history row, demote a disagreeing
request `actor`/`updatedBy` to a `requestActor` annotation without ever
refusing, and keep every recorded shape additive — so this table gains
no row, the 40-capability count stands, and the handoff for those four
requirements is section 35.5. The `Check-out`, `Room moves`, `Room
inventory`, `Housekeeping`, `Create direct reservation`, `Modify and
cancel reservation`, `Room and extra charges`, `Payment recording`,
`Guest profiles`, and `Hotel profile setup` rows above carry the
matching pointers; their capability wording and their guards are
unchanged.

Amendment (Refs #642): the failed-rebuild rule is a requirement on the
existing reporting reads, not a capability — `FR-RPT-5`..`FR-RPT-7`
(section 36) make a rebuild publish only a fully replayed read model in
one swap, leave the previously served projections, offsets, and as-of
stamp intact when a rebuild aborts, keep every report answering one
complete set without refusing for staleness, and keep a successful
rebuild byte-identical to today's — so this table gains no row, the
40-capability count stands, and the handoff for those three requirements
is section 36.5. The `Occupancy report`, `Revenue summary`, `Front-desk
daily sheet`, and `Housekeeping status report` rows above carry the
matching pointers; their capability wording and their guards are
unchanged.

Amendment (Refs #636): the sellability-state rule is a requirement on
the existing sellability read, not a capability — `FR-SEL-1`..`FR-SEL-4`
(section 37) make the aggregate count exclude `out-of-order` and
`occupied` rooms once per room, make the single-room read answer
`sellableCount: 0` for a block-free non-sellable room without claiming
availability, keep blocks, the state vocabulary, and `blockedRooms`
exactly as they are, and leave the merged #631 booking ceiling as
`totalCount - len(blockedRooms)` — so this table gains no row, the
40-capability count stands, and the handoff for those four requirements
is section 37.5. The `Availability overview` row above carries the
matching pointer; its capability wording and its guard are unchanged.

Amendment (Refs #637): the capacity rule is a requirement on two
existing inventory writes, not a capability — `FR-CAP-1`..`FR-CAP-4`
(section 39) make a present `capacity` an integer of at least 1 stored
verbatim, refuse every other present value `VALIDATION_FAILED` naming
the field in both `UpsertRoom` and `UpsertRoomType` and in both stores
with nothing written and no `room-upserted` event, refuse identically
from one shared check inside the store, and align the onboarding
wizard's capacity sentence with the same floor in both locales — so
this table gains no row, the 40-capability count stands, and the
handoff for those four requirements is section 39.5. The `Room setup
and attributes` and `Room and room-type setup` rows above carry the
matching pointers; their capability wording and their guards are
unchanged.

Amendment (Refs #767): the failed-plan-write rule is a requirement on
one existing write, not a capability — `FR-PLN-1`..`FR-PLN-5`
(section 41) make a failed Rates Postgres plan write return the
service's existing store-failure answer and never a fabricated plan or
empty `id`, store nothing and emit no `rate-plan-changed` event on the
failure, answer the handler's existing failure envelope, let the same
request retried after recovery create the plan normally, and keep the
healthy create/update row, event, and `200` body unchanged — so this
table gains no row, the 40-capability count stands, and the handoff for
those five requirements is section 41.5. The `Rate plans per room type`
row's guard and capability wording are unchanged; the failure case is
traced in section 41.5.

Amendment (Refs #774): the `features` bound is a requirement on the
same two inventory writes, not a capability — `FR-FEA-1`..`FR-FEA-4`
(section 43) bound a present `features` to one plain object of at most
16 own string keys (1–64 UTF-16 code units) with string (≤256 code
units), finite-number, or boolean values, refuse every other present
value `VALIDATION_FAILED` naming `features` in both `UpsertRoom` and
`UpsertRoomType` and in both stores with nothing written and no
`room-upserted` event, keep an omitted `features`'s
create-`{}`/update-keeps meaning, and leave reads and objects stored
outside the bound unchanged from one shared check inside the store — so
this table gains no row, the 40-capability count stands, and the
handoff for those four requirements is section 43.5. The `Room setup
and attributes` and `Room and room-type setup` rows above carry the
matching pointers; their capability wording is unchanged.

## 5. Open questions (decided by `product-owner`, impact worded by `business-analyst`)

- OQ-1 — Which payment methods beyond cash and card must payment
  recording support on day one (for example bank transfer or hotel
  credit)? Until decided, `FR-BIL-3` covers cash and card only.
- OQ-2 — Free text, fixed list, or both for reservation change and
  cancellation reasons? Until decided, `FR-RES-2` records the change
  and `FR-RES-3` requires a reason from the hotel's list.
- OQ-3 — What does day-close mean for a hotel that never fully closes:
  which totals must balance and who signs them off? Until decided,
  `FR-BIL-6` produces per-method totals without a sign-off step.
- OQ-4 — Which guest fields, if any, must the system refuse to delete
  for record-keeping, and what is the legal minimum retention period?
  Until decided, `NFR-RET-1` holds 24 months retrievable with a
  hotel-configured floor.
- OQ-5 — What is the minimum backup-and-restore story the hotel can
  actually operate: who triggers a backup and how do they know it
  worked? Until decided, `FR-ADM-5` with `NFR-BKP-1`/`NFR-BKP-2` sets
  daily backups with a visible success-or-failure report as the
  product-level expectation.

OQ-6 and OQ-7 (PRD section 10) are product-owned with no
requirements wording at stake; see `business-rules.md` [section 10](business-rules.md).

## 6. Explicitly not specified here

The following product-scope Later items and out-of-scope exclusions
have no FR in this document and must not be read into one: waitlist,
guest self-service online booking, channel manager and OTA
integration, express and self-service check-in, housekeeping task
assignment, dynamic pricing and yield rules, multi-currency rates,
automated guest messaging, loyalty programme and campaigns, split and
shared folios, integrated payment processing, accounting-system
integration, custom report builder, cross-property and trend
analytics, the on-screen activity and audit log view, customisable
folio layout, custom roles beyond the defaults, automated workflow
rules, multi-property operation of any kind, and further languages
beyond English and Vietnamese (`NFR-I18N-1` covers the two
operating locales).

## 7. Desk UI migration shell slice (Refs #291)

Scaffold slice of ADR-0003 (accepted 2026-10-25): the placeholder
Vue 3 + Vite shell served under `/app/` from which the screen
migrations started. Design
lives in `docs/architecture/hld.md` [section 11](../architecture/hld.md) and
`docs/architecture/lld.md` [section 11](../architecture/lld.md); acceptance criteria live in the
issue body (the `docs/product/acceptance-criteria.md` slice is
separate `product-owner` work under gate gap 4). This section
records only the requirements delta the T3 spec gate requires.

Supersession note (second re-review, Refs #381): the screen
migrations have since landed as real routes — catalogue (#305),
desk (#306), book (#307), stay (#308), folio (#309), print
(#310), admin (#311) — with the placeholder kept as the
unknown-path fallback, and the legacy static pages are
decommissioned with 301 redirects to the `/app/` routes (#313).
Placeholder-only items below are marked SUPERSEDED where the
landed screens replace them; the standing shell behaviours
(shared client and session store, `/app/` fallback, offline
banner, CI job, OpenAPI mirror) hold as written.

### 7.1 Explicit no-change statements

- Every MVP requirement in sections 1 and 2 is unchanged by this
  slice: all `FR-RES-*`, `FR-FDK-*`, `FR-RMS-*`, `FR-RTE-*`,
  `FR-GST-*`, `FR-BIL-*`, `FR-RPT-*`, `FR-ADM-*`, and `FR-CUS-*`
  keep their wording, and every NFR keeps its target. During the
  parallel run staff work continues on the untouched legacy pages,
  so all desk flows behave exactly as specified.
- No data-dictionary entries: the shell introduces no data
  entities or fields (`data-dictionary.md` unchanged).
- No business rules: the shell introduces no domain policy
  (`business-rules.md` unchanged).
- The section 4 traceability table and its coverage count are
  unchanged: the shell adds no MVP capability, so the 40 mapped
  capabilities stand. The shell handoff table below is separate
  and does not alter that count.

### 7.2 Shell-scoped functional requirements

Ids use the `SHL` (migration shell) namespace. These are
temporary scaffold requirements: they constrain the placeholder
shell only and are superseded per screen as follow-up issues
land real routes.

FR-SHL-1 — Placeholder route renders under `/app/`. Staff can
open the migration shell and see the placeholder view; no app
routes exist beyond it. (SUPERSEDED: real routes landed for
desk #306, book #307, stay #308, folio #309, print #310, and
admin #311 — the placeholder now serves as the unknown-path
fallback only; the single-placeholder assertion held for the
scaffold slice.)
Given staff load any `/app/*` path (including a history-mode deep
link or reload); when the shell boots; then exactly one
placeholder route renders, and no other app route exists.

FR-SHL-2 — Shared Bearer API client plus session store used by
the placeholder. The placeholder authenticates through the one
shared client and the one session store, with a single
401-to-sign-out path.
Given a signed-in session in the shell; when any API call
through the shared client receives a `401` / `UNAUTHENTICATED`
response; then the session store token is cleared and the shell
routes to sign-in. The token persists in `sessionStorage`
(survives reload, dies with the tab).

FR-SHL-3 — Print routes reserved, none implemented. Print URLs
are reserved to live under `/app/print/`, but this slice
implements no print route. (SUPERSEDED: print screens landed
under `/app/print/` per #310; the namespace reservation held
for the scaffold slice only.)
Given staff load any `/app/print/...` path; when the shell
routes it; then no print document is rendered by this slice
(reservation of the namespace only; the print route lands in a
follow-up issue).

FR-SHL-4 — Legacy pages and `/docs` mirror intact. The old
static pages and the Swagger mirror keep serving exactly as
before. (PARTLY SUPERSEDED: the mirror half stands; the
served-legacy half is superseded by #313 — legacy pages are
decommissioned and 301 redirect to the `/app/` routes.)
Given the shell is deployed; when staff load any legacy page at
`/` or the `/docs` Swagger mirror; then each serves exactly its
pre-slice content, and the byte-identical OpenAPI mirror
(`contracts/openapi.yaml` vs `frontend/docs/openapi.yaml`) stays
green.

### 7.3 Shell-scoped non-functional requirements

NFR-SHL-1 — CI build job green. The Vite + Vue 3 + Router +
Pinia + TypeScript app builds and tests in CI.
Given a commit touching the shell; when the new CI job (Node 22
+ `npm ci` + build + test, matching the existing Node matrix)
runs; then build and test both pass. Target: 100% of shell
commits green before merge.

NFR-SHL-2 — Nginx fallback correctness. Every `/app/*` path
that matches no static asset falls back inside the block to
`/app/index.html` (NOT `/index.html`).
Given any `/app/*` path with no matching static file; when
Nginx serves it; then the response is `/app/index.html` with a
200 status. Target: 100% of sampled non-asset `/app/*` paths
(deep link, reload, unknown path) return the shell entry.

NFR-SHL-3 — Offline banner with manual retry, no write
queueing. A LAN disconnect in the shell is clearly signalled and
never silently queued.
Given the shell loses connectivity; when an API call fails or
the browser fires `offline`; then a banner names the disconnect
and offers a safe manual retry, and no desk write is queued for
later replay. Target: 100% of disconnect drills show the banner
and queue 0 writes.

### 7.4 Traceability handoff for `qa-lead`

Guards for the standing shell behaviours live on disk (created
by the #291 implementation PR and extended per screen since);
the superseded placeholder-only assertions above held for the
scaffold slice. Each handoff note names the guard that covers
the standing behaviour.

| Shell item | Guard (on disk; follow-up screens extended it) | Handoff note for `qa-lead` |
|---|---|---|
| FR-SHL-1 | Placeholder render: `app/src/router.test.ts` (migration shell router suite); per-screen render suites (`DeskView.test.ts`, `BookView.test.ts`, `StayView.test.ts`, `FolioView.test.ts`, `PrintView.test.ts`, `AdminView.test.ts`) | Superseded as an assertion (real routes landed); the suites now cover the six routes with the placeholder as unknown-path fallback |
| FR-SHL-2 | Shared-client 401 test: `app/src/api/client.test.ts` (token clears, routes to sign-in); session store: `app/src/stores/session.test.ts` | Standing: 401 still clears the store token and routes to sign-in |
| FR-SHL-3 | Namespace-reservation check (scaffold slice only) | Superseded: print screens landed under `/app/print/` per #310; covered by the print screen suite |
| FR-SHL-4 | Mirror check: `script/openapi-route-check.sh` (byte-identical mirror); legacy-page assertions | Mirror half standing (check stays green); legacy half superseded by #313 (301 redirects) |
| NFR-SHL-1 | CI build job (Node 22 + `npm ci` + build + test over the shell) | Standing: the job itself is the guard; red blocks the PR |
| NFR-SHL-2 | Fallback assertion over sampled non-asset `/app/*` paths | Standing: every response is `/app/index.html` with status 200 |
| NFR-SHL-3 | Disconnect drill (offline banner, manual retry, zero queued writes) | Standing: banner hooks (`offline-banner`, `offline-text`, `offline-retry`) in `app/src/App.test.ts` |

### 7.5 Explicitly not specified here

Real screen routes (desk, book, stay, folio, print, admin),
the catalogue layer, and decommission of the old pages have no
FR or NFR in this slice and must not be read into one; each
lands with its own spec-gated follow-up issue. No backend or
contract change is specified anywhere in this slice.

## 8. Desk UI styling pass (Refs #338)

Presentation-only slice of the approved Phase 1 UI contract
(the `product-owner` contract comment on #338): the Vue desk
under `/app/` becomes MVP-usable for a non-technical stand-in
with no behaviour change. Design (tokens, PrimeVue component
mapping) lives with `architect` (HLD/LLD); acceptance criteria
live with `product-owner` (issue body plus
`docs/product/acceptance-criteria.md`, a separate
`product-owner` slice); test strategy and the run record live
with `qa-lead`. This section records only the requirements
delta the T2 spec gate requires.

Amendment (Refs #564): `FR-DSP-1` is refreshed to the shell
as built — the signed-in user name and Sign out live in the
account disclosure instead of rendering inline on the bar —
because the `#563` audit recorded a design gap there. The
rest of this section stands unchanged.

Amendment (Refs #565): the money/date no-change bullet in
section 8.1 is narrowed — the Book quote and the Folio board
now render the desk VND money shape and the desk quote dates
recorded in section 14. The rest of this section stands
unchanged.

### 8.1 Explicit no-change statements

- Every MVP requirement in sections 1 and 2 is unchanged by
  this slice: all `FR-RES-*`, `FR-FDK-*`, `FR-RMS-*`,
  `FR-RTE-*`, `FR-GST-*`, `FR-BIL-*`, `FR-RPT-*`, `FR-ADM-*`,
  and `FR-CUS-*` keep their wording, and every NFR keeps its
  target. The desk loop (book, check-in, charge, pay,
  check-out, print) behaves exactly as specified; only
  presentation changes.
- Refusal semantics are unchanged: `FR-RTE-4`, `FR-CUS-1`,
  and `FR-BIL-7` refusals still fire on exactly the same
  conditions — only their on-screen wording becomes
  stand-in-readable plain sentences (see `FR-DSP-3`).
- Money and dates render as the hotel locale settings govern
  (`FR-ADM-1`, `NFR-TZ-1` hold); the contract changes
  presentation, never values — except the Book quote and
  Folio money/date display shape recorded in section 14
  (Refs #565).
- No data-dictionary entries: the slice introduces no data
  entities or fields (`data-dictionary.md` unchanged).
- No business rules: the slice introduces no domain policy
  (`business-rules.md` unchanged).
- The section 4 traceability table and its coverage count are
  unchanged: the slice adds no MVP capability, so the mapped
  capabilities stand. The handoff table below (section 8.4) is
  separate and does not alter that count.

### 8.2 Presentation-scoped functional requirements

Ids use the `DSP` (desk presentation) namespace. These
constrain presentation only: routes, APIs, refusal
conditions, print output, and tests stay intact, and no new
screen or flow is specified here.

FR-DSP-1 — Global shell navigation. Staff always see where
they are and can reach every screen, including the session
controls.
Given staff are signed in on any `/app/` screen; when they
look at the top shell; then the six destinations Desk,
Book, Stay, Folio, Print, and Admin appear in that order,
the active route is highlighted (bold label plus underline)
so the stand-in always knows the current screen, and the
signed-in user name and Sign out do not render inline on the
bar: one compact Account trigger at the end of the row opens
a disclosure carrying the name and Sign out, Escape closes
it and hands focus back to the trigger, and a screen or
locale change closes it. Each item routes to its existing
path (`/app/`, `/app/book`, `/app/stay`, `/app/folio`,
`/app/print`, `/app/admin`): no route is added, removed, or
renamed.

FR-DSP-2 — Single shell-owned sign-in gate. A signed-out
visitor meets exactly one sign-in form.
Given a signed-out visitor on any `/app/*` path; when the
shell renders; then only the sign-in form is shown
(per-screen sign-in copies are removed), and a failed
sign-in reads as one plain sentence naming that the sign-in
did not work and to try again. Sign-out returns to the
sign-in form and clears the session token as today
(`NFR-SEC-2` hold).

FR-DSP-3 — Plain-words state coverage on every screen.
Loading, empty, error, and refusal states read as
non-technical sentences.
Given any desk screen awaiting data, holding no rows,
hitting a failure, or refusing a business action; when the
state renders; then the screen states what is happening and
the next step in plain words: loading names the affected
region while the rest stays visible and disables
repeat-write buttons until the call returns; every empty
list names what is empty and the next step; errors never
surface technical codes; every refusal is one plain
sentence naming the cause (for example, an open-balance
check-out refusal names the balance and the payment-or-
approval next step). Refusal conditions are unchanged —
only the wording becomes stand-in readable.

Amendment (Refs #627): the service-side counterpart of this rule is
worded in section 29 — an unexpected exception answers `INTERNAL_ERROR`
(500) instead of `VALIDATION_FAILED`, and that token is never rendered,
so this condition's no-technical-codes rule keeps holding unchanged
(section 29, `FR-ERR-1`).

FR-DSP-4 — Print output unchanged. Receipts, invoices, and
confirmations print exactly as today.
Given a folio with charges and payments; when staff print
the receipt, invoice, or confirmation; then the printed
document matches the folio lines and balance exactly
(`FR-BIL-4` holds byte-for-byte in behaviour), the existing
print stylesheet is preserved, and screen styling does not
leak into print.

### 8.3 Presentation-scoped non-functional requirements

NFR-DSP-1 — Stand-in demo readability. A non-technical
stand-in completes the desk loop on the UI alone.
Given a signed-in stand-in with no guidance beyond the
screens; when they work book, check-in, charge, pay,
check-out, then print receipt/invoice; then every step
completes guided only by what the screens say, and every
refusal met along the way reads as a plain sentence.
Target: 1/1 unassisted passes on the demo script
(`product-owner` acceptance; `qa-lead` owns the run
record).

NFR-DSP-2 — Keyboard focus visibility. Keyboard users
always see where focus is.
Given any interactive element on any `/app/` screen; when
it receives keyboard focus; then a visible focus indicator
shows (2px desk-blue outline per the contract section 1 tokens).
Target: 100% of interactive elements on the six routes
show the indicator on focus.

User-visible strings stay in the catalogue: `NFR-I18N-1`
holds — every new plain-words sentence ships in
`messages/en.json` and stays covered by
`script/catalogue-coverage-check.sh`.

### 8.4 Traceability handoff for `qa-lead`

Existing guards cover current markup; the Phase 2
implementation PR extends them where markup changes,
updates characterization tests where markup changed, and
deletes no test without replacement. New items name the
missing guard explicitly instead of citing one.

| Pres item | Guard (existing on disk; implementation PR extends) | Handoff note for `qa-lead` |
|---|---|---|
| FR-DSP-1 | Six-route shape: `app/src/router.test.ts:16` (migration shell router suite); per-screen render: `app/src/views/DeskView.test.ts:126`, `BookView.test.ts:202`, `StayView.test.ts`, `FolioView.test.ts`, `PrintView.test.ts`, `AdminView.test.ts`; account disclosure `app/src/shell-restyle.test.ts:236` (trigger opens, Escape closes with focus back on the trigger), 44px target `app/src/shell-restyle.test.ts:120` | Extend with shell-nav render plus active-highlight assertions on each of the six routes; keep the existing `data-testid` hooks (`*-view`, `offline-banner`, `shell-session-trigger`, `shell-signout`) so characterization tests survive |
| FR-DSP-2 | Sign-in round trips: `app/src/views/DeskView.test.ts:134` (signed-out form), `:143` (sign-in shows dashboard), `:288` (failure surfaces without signing in), `:341` (sign-out back to form); session store: `app/src/stores/session.test.ts:8` (sessionStorage-only persistence, reload restore, sign-out clears); 401 path: `app/src/api/client.test.ts:55` (token clears, routes to sign-in) | Collapse per-screen sign-in copies into the one shell gate; move the per-view sign-in tests to the gate without deleting coverage |
| FR-DSP-3 | Empty-state wording: `app/src/views/DeskView.test.ts:247` (empty catalogue string when every list is empty); failure wording: `DeskView.test.ts:199` (unknown-guest catalogue string on GetGuest failure), `:302` (locked wording), `:320` (session-expired string on 401); offline wording: `app/src/App.test.ts:17` (banner hooks `offline-banner`, `offline-text`, `offline-retry`) | Add per-screen loading/empty/error/refusal wording assertions; refusal-condition tests stay untouched (semantics unchanged, wording only) |
| FR-DSP-4 | Exact-match backend guards for `FR-BIL-4` (unchanged) plus `app/src/views/PrintView.test.ts` (print screen incl. `print-view`, `print-signin` hooks) | Add a served-print assertion that printed output still matches the folio exactly and no screen style leaks into print; print CSS stays preserved |
| NFR-DSP-1 | Missing — Phase 2 must create the stand-in demo run record (scripted book to print pass, unassisted, plain-sentence refusals) | `qa-lead` owns the run record; 1/1 unassisted passes is the exit signal |
| NFR-DSP-2 | Missing — Phase 2 must create the focus-visibility check (e.g. keyboard-focus assertion over the six routes) | Guard tabs through every interactive element on each route and checks the visible indicator; 100% show it |

### 8.5 Explicitly not specified here

No new screens or flows; the six existing routes are the
complete set. No backend, API, contract, schema, or
error-code change. No Figma mockups and no marketing-grade
visuals. The PrimeVue component mapping (forms, tables,
dialogs, messages per pattern) is design, not
requirements: it lives with `architect` (HLD/LLD) and must
not be read as an FR here. The
`docs/product/acceptance-criteria.md` slice for this
change is separate `product-owner` work under the gate;
this section traces to the issue-body acceptance only.

## 9. Desk UI client gaps follow-up (Refs #375)

Requirements delta closing the UI client FR/NFR gaps filed while
the #338 styling implementation is in flight: responsive/mobile
viewport behaviour, touch target sizes, print multi-page rules,
and i18n layout robustness, with stand-in story and traceability
inputs. Presentation-constraining only: routes, APIs, refusal
conditions, values, and tests stay intact. Design (tokens,
breakpoints, component mapping) lives with `architect`;
acceptance criteria live with `product-owner` (issue body plus
`docs/product/acceptance-criteria.md`, a separate
`product-owner` slice); test strategy and guards live with
`qa-lead`. This section records only the requirements delta.

Amendment (Refs #565): the money/date no-change bullet in
section 9.1 is narrowed — the Book quote and the Folio board
now render the desk VND money shape and the desk quote dates
recorded in section 14. The rest of this section stands
unchanged.

### 9.1 Explicit no-change statements

- Every MVP requirement in sections 1 and 2 is unchanged, and
  every item in sections 7 and 8 keeps its wording and target.
  The desk loop behaves exactly as specified; only the
  presentation guarantees below are added.
- Refusal semantics are unchanged: `FR-RTE-4`, `FR-CUS-1`, and
  `FR-BIL-7` refusals still fire on exactly the same
  conditions — the items below constrain how the screens and
  prints carrying them lay out, never when they fire.
- Money, dates, and numbers render as the hotel locale
  settings govern (`FR-ADM-1`, `NFR-TZ-1` hold); the catalogue
  stays the source of truth for every user-visible string
  (`NFR-I18N-1` holds) — except the Book quote and Folio
  money/date display shape recorded in section 14
  (Refs #565).
- No data-dictionary entries: this section introduces no data
  entities or fields (`data-dictionary.md` unchanged).
- No business rules: this section introduces no domain policy
  (`business-rules.md` unchanged).
- The section 4 traceability table and its coverage count are
  unchanged: this section adds no MVP capability, so the
  mapped capabilities stand. The handoff table below (section 9.5)
  is separate and does not alter that count.

### 9.2 Presentation-scoped functional requirements

Ids continue the `DSP` (desk presentation) namespace from section 8.

FR-DSP-5 — Supported viewports and responsive reflow. Staff
can work every desk screen on a desktop display, and the
shell reflows without loss on narrower screens.
Given staff open any of the six desk routes (Desk, Book,
Stay, Folio, Print, Admin) at a viewport width of 1024 CSS
px or wider; when the screen renders; then the full shell
shows with no horizontal page scroll and every desk action
is reachable.
Given any of the six routes at a viewport width from 360 up
to 1023 CSS px; when the screen renders; then the shell
stacks to a single column, the nav wraps with no overlap,
data tables scroll horizontally inside their own region
(never the page), and every desk action stays reachable —
nothing is hidden, overlapped, or cut off. Viewports below
360 CSS px are not targeted. (Whether the full desk loop
must be phone-operable or readably reflowed only is a
`product-owner` scope call — see section 9.6 decision D1, which
must be answered before any dev implementation PR opens;
the widths above assume reflow-usable.)

FR-DSP-6 — Print multi-page rules. Long invoices, receipts,
and confirmations print readably across pages.
Given a folio document (invoice, receipt, or confirmation)
longer than one printed page; when staff print it; then
every printed page carries the table header row, no line row
splits across a page break, and the totals-and-balance block
never splits across pages: it stays on the same page as the
final lines it totals, or — when they cannot fit together —
opens a new page whole with the repeated header row above
it. Printed values still match the folio exactly (`FR-BIL-4`
and `FR-DSP-4` hold), and every printed string still comes
from the catalogue (`NFR-I18N-1` holds).

### 9.3 Presentation-scoped non-functional requirements

NFR-DSP-3 — Minimum touch target sizes for desk touch use.
Staff on a touch display hit every control first time.
Given any of the six desk routes; when staff use touch; then
every interactive element (nav items, buttons, links, form
inputs, table row actions) presents a hit target of at least
44 by 44 CSS px, and adjacent targets are separated so one
tap lands on exactly one control. Targets: 100% of
interactive elements on the six routes meet 44 by 44; 0
adjacent-target overlaps. (Size follows the 44px desk-touch
convention; it is a layout guarantee, not a behaviour
change.)

NFR-DSP-4 — i18n layout robustness. Translated and
hotel-named strings never break the desk layout.
Given catalogue strings up to 40% longer than the English
source, or containing long unbroken words, and given the
hotel's own long names (charge items, policies, reasons);
when any of the six routes or any of the three print
documents renders; then every string wraps inside its region
(long words break), no catalogue or hotel-named string is
cut off by a fixed width, an ellipsis, or a no-wrap rule,
and no region overflows horizontally. Layout never depends
on the length or wording of any single language
(`NFR-I18N-1` holds). Targets: 0 truncated catalogue or
hotel-named strings and 0 horizontal overflows on the six
routes and the three print documents under the stress
render; 100% of user-visible strings still sourced from the
catalogue.

### 9.4 Story inputs for `product-owner` (proposed `US-DSP-*` companions)

Inputs only: story wording and placement belong to
`product-owner` in `docs/product/user-stories.md`. Each
input states its `Traces to` line against the new ids. The
stories stay persona-neutral pending decision D2.

- US-DSP-1 — As a non-technical stand-in working the desk
  away from the counter PC, I want every screen to reflow
  readably on the narrower display so that I can serve
  guests without anything hidden or overlapped. Acceptance:
  given any of the six routes at 360–1023 CSS px, every desk
  action stays reachable with no overlap and no page-level
  sideways scroll. Traces to: FR-DSP-5.
- US-DSP-2 — As a non-technical stand-in using the touch
  display, I want every button and field big enough to tap
  first time so that I never mis-tap a charge or payment.
  Acceptance: given any of the six routes, every control
  meets the 44-by-44 minimum with no overlapping neighbour.
  Traces to: NFR-DSP-3.
- US-DSP-3 — As front-desk staff, I want long invoices to
  print with the header on every page and the totals kept
  whole so that the guest's paper copy is readable and
  matches the folio. Acceptance: given a multi-page invoice,
  each page carries the header row and the totals block
  prints whole beside its final lines (or whole on a fresh
  headed page). Traces to: FR-DSP-6, FR-BIL-4.
- US-DSP-4 — As a non-technical stand-in, I want screens and
  prints to stay readable when hotel wording is long so that
  our own charge names and policies never break the layout.
  Acceptance: given long hotel-named strings, nothing is cut
  off and no region scrolls sideways. Traces to: NFR-DSP-4.
- US-DSP-5 — As a non-technical stand-in with no guidance
  beyond the screens, I want to complete the whole loop
  (book, check-in, charge, pay, check-out, print) on the
  styled UI so that the demo proves the desk is operable
  without training. Acceptance: given the demo script, every
  step completes guided only by what the screens say, meeting
  any of the new guarantees along the way as plain readable
  output. Traces to: NFR-DSP-1, FR-DSP-5, NFR-DSP-3,
  FR-DSP-6, NFR-DSP-4.

### 9.5 Traceability handoff for `qa-lead`

No guard exists yet for any new item below: the dev
follow-up implementation PR must create them. Each handoff
note names the missing guard explicitly instead of citing
one. Existing baselines are named so extensions land on top.

| Item | Guard (existing baseline on disk; follow-up extends or creates) | Handoff note for `qa-lead` |
|---|---|---|
| FR-DSP-5 | Missing — viewport reflow assertions (new; e.g. served-shell or component render at 360, 768, and 1280 CSS px asserting single-column stack, in-region table scroll, no overlap, no page scroll). Baseline: viewport meta `app/index.html:5`, wrapping nav + 1100px column (`App.vue`), per-screen render suites (section 8.4) | Guard renders each of the six routes at the three widths and checks stack, scroll containment, reachability, and no overlap |
| NFR-DSP-3 | Missing — touch-target audit (new; e.g. computed-size assertion over every interactive element on the six routes). No existing guard | Guard measures every control on each route and checks 44 by 44 with 0 overlaps; 100% meet it |
| FR-DSP-6 | Missing — multi-page print CSS pins (new; e.g. header-repeat, row break-avoid, totals keep-whole assertions at print source). Baseline: `PrintView.test.ts:250,275,303,476,544` (exact match + isolation) plus unchanged `FR-BIL-4` backend guards | Guard prints a multi-page folio and checks repeated headers, unsplit rows, and the whole totals block; exact-match guards stay green |
| NFR-DSP-4 | Missing — expansion stress render (new; e.g. pseudo-locale at +40% length plus long-word catalogue render over the six routes and three print documents, asserting wrap and zero overflow). Baseline: `script/catalogue-coverage-check.sh` (string sourcing only, not layout) | Guard renders the stress catalogue and checks 0 truncated strings and 0 horizontal overflows; catalogue job stays green |
| US-DSP-1..5 | Inputs for `product-owner` (section 9.4); guards ride the four rows above plus the M7 stand-in demo record (`desk-styling-test-traceability.md` [section 4](../testing/desk-styling-test-traceability.md) — `qa-lead` extends the script so the loop meets a narrow-viewport, touch, long-print, and long-wording moment) | No story invents an FR; every story traces to an item above |

### 9.6 Explicitly not specified here (plus open scope calls)

- No new screens or flows; the six existing routes are the
  complete set. No backend, API, contract, schema, or
  error-code change. No new tokens, breakpoints, or component
  choices (design lives with `architect`).
- The UI contract section these items will need at
  implementation time (spec-gate T2 shape) is not written
  here: it belongs to the dev follow-up's spec set, owned by
  `product-owner` with `architect` input. This docs-only
  change is T0 and needs no contract to land.
- D1 (for `product-owner`, standing open scope call): is the full desk loop
  phone-operable, or is readable reflow to 360 px enough?
  `FR-DSP-5` assumes reflow-usable; the styling implementation
  shipped on that assumption, and the call stays open for a
  follow-up.
- D2 (for `product-owner`, standing open scope call): stand-in persona — new P4 in
  `personas.md`, or stand-ins run in a P2 context? Stories in
  section 9.4 stay persona-neutral pending the call.

## 10. Desk UI design rollout (Refs #419)

Requirements delta for the owner-supplied six-screen Claude desk UI
design rollout: Main desk board (#420), Book (#421), Stay
check-in/out (#422), Folio (#423), Rooms visual map (#424), and the
4-step Onboarding setup wizard (#425). The T2 UI contract for this
change lives with `product-owner` in
`docs/product/desk-ui-design-rollout.md` sections 3–4, the
done-conditions live with `product-owner` as AC-DSK-1..8 in
`docs/product/acceptance-criteria.md` section 11, flow diagrams and
the two-new-screen placement note live with `architect`, and guard
mapping lives with `qa-lead`. This section records only the
requirements delta the T2 spec gate requires.

Amendment (Refs #565): the money/date no-change bullet in
section 10.1 is narrowed — the Book quote and the Folio board
now render the desk VND money shape and the desk quote dates
recorded in section 14. The rest of this section stands
unchanged.

Amendment (Refs #830): the eight #563 board-parity gaps closed by
section 44 (`FR-PAR-1`..`FR-PAR-10`, D-48) narrow the presentation
statements below for Manage, Main, Onboarding, Rooms, Stay, and
Admin: `FR-DSK-1` (Onboarding setup header on `/onboarding`),
`FR-DSK-2` (Main separate `Chờ kiểm tra` card, headerless stay rows,
board copy), and `FR-DSK-6` (bare chip labels) carry pointers to
section 44; every other condition and target in this section stands.

### 10.1 Explicit no-change statements

- Every MVP requirement in sections 1 and 2 is unchanged by this
  rollout: all `FR-RES-*`, `FR-FDK-*`, `FR-RMS-*`, `FR-RTE-*`,
  `FR-GST-*`, `FR-BIL-*`, `FR-RPT-*`, `FR-ADM-*`, and `FR-CUS-*`
  keep their wording, and every NFR keeps its target. The four
  restyles (Main board restyle part of #420, Book #421, Stay
  restyle part of #422, Folio #423) are presentation-only: the
  booking, check-in/out, charge, pay, and print flows behave
  exactly as specified, except for the narrow screen-scoped
  items in section 10.2.
- Refusal semantics are unchanged: `FR-RTE-4`, `FR-CUS-1`, and
  `FR-BIL-7` refusals still fire on exactly the same
  conditions — only their on-screen wording becomes
  stand-in-readable plain sentences (the `FR-DSP-3` rule
  holds), and checkout still requires a settled folio or a
  recorded approval.
- Data-model impact: none. The rollout introduces no data
  entities or fields (`data-dictionary.md` unchanged): the
  Rooms map visualises existing room state, and the wizard
  persists through the existing hotel-configuration surface
  (`FR-ADM-1`).
- No business rules: the rollout introduces no domain policy
  (`business-rules.md` unchanged). Wizard launch gating in
  `FR-DSK-7` is a navigation rule over existing configuration,
  not a hotel-domain policy; check-in and checkout gating in
  `FR-DSK-4` restate `FR-FDK-1` and `FR-BIL-7`.
- Money, dates, and numbers render as the hotel locale
  settings govern (`FR-ADM-1`, `NFR-TZ-1` hold); the catalogue
  stays the source of truth for every user-visible string
  (`NFR-I18N-1` holds) — except the Book quote and Folio
  money/date display shape recorded in section 14
  (Refs #565).
- The section 4 traceability table and its coverage count are
  unchanged: the rollout adds no MVP capability, so the mapped
  capabilities stand. The handoff table below (section 10.4) is
  separate and does not alter that count.
- Sections 8 and 9 stand: `FR-DSP-3` plain-words states,
  `FR-DSP-4` print preservation, and `NFR-DSP-3` 44px targets
  hold and are extended by section 10.3, not replaced.

### 10.2 Presentation-scoped functional requirements

Ids use the `DSK` (desk rollout) namespace, tracing one-to-one to
`AC-DSK-1..8`. They constrain presentation and narrowly-scoped
screen behaviour only: APIs, refusal conditions, print output,
and values stay intact, and no new screen or flow beyond the six
is specified here.

FR-DSK-1 — Shared shell across the six screens. Staff always
know which screen they are on and can switch locale anywhere.
Given staff are signed in on any of the six screens; when they
look at the shell; then the teal header shows the configured
hotel name, the nav tabs appear in canvas-manifest order (Main,
Stay, Onboarding, Rooms, Book, Folio) with the active screen
highlighted, and the locale toggle switches the whole screen
between EN and VI with no mixed-locale copy. The sign-in gate
behaves exactly as today (`FR-DSP-2` holds). Within this
rollout's scope, the tab set and order above supersede the
`FR-DSP-1` six-destination list, which named a different screen
set; print and admin destinations stay reachable as today.
Amendment (Refs #830): on the `/onboarding` route the shell renders
the owner board's slim setup header with `Thiết lập khách sạn` /
`Hotel setup` instead of the nav tabs, keeping the locale pill and
account disclosure available (section 44, `FR-PAR-5`); every other
route keeps the shared shell and its tab row.

FR-DSK-2 — Main desk board per the design. Staff see the whole
desk state on one board and act on housekeeping without leaving
it.
Given today has arrivals, in-house stays, rooms needing
cleaning, and an out-of-service room; when staff open the Main
board; then arrivals-today, in-house, departures (or its
explicit empty state), need-cleaning with the two housekeeping
action buttons, and out-of-service with reason and date each
render per the design grouping; when staff use the two
housekeeping buttons; then the room state advances through the
existing dirty-to-clean-to-inspected transitions (`FR-RMS-2`
holds) with who did it and when recorded (`NFR-AUD-1` holds),
and the board counts refresh to match. No backend or transition
change: the buttons drive the existing state machine only.
Amendment (Refs #830): the second card row renders three separate
cards in board order — `Phòng cần dọn`, `Chờ kiểm tra` / `Awaiting
inspection`, and `Phòng ngừng sử dụng` — each owning its rows,
action, and empty line; the three stay cards render plain headerless
two-cell rows; and the Main copy follows the board (`Làm mới` /
`Refresh`, `Phòng ngừng sử dụng` / `Rooms out of service`). The #540
merged clean-up list, the #490 / #495 S1 table headers, and the #495
S3/S5 copy variants are superseded (section 44, `FR-PAR-2`..`FR-PAR-4`);
reads, housekeeping transitions, and count refresh stand.

FR-DSK-3 — Book screen two-column layout. Staff book exactly as
today in the new layout.
Given a guest and sellable dates; when staff work the Book
screen; then guest search, guest registration, get-quote, and
confirm-booking complete exactly as specified (`FR-RES-1`,
`FR-GST-3` hold) in the new two-column layout (guest card above
quote card on the left; dates/room/discount card on the right).

FR-DSK-4 — Stay explicit empty room placeholder with hint.
Staff never check a guest into an unchosen room.
Given a booking with no room selection bound; when staff open
Stay check-in; then the room select shows the explicit empty
placeholder with the pick-a-ready-room hint, and check-in stays
blocked with the plain-words next step until a ready room of
the booked type is chosen; given exactly one ready candidate,
the existing single-room auto-select (Refs #411) binds it and
the placeholder does not show, since a selection is bound.
Checkout still requires a settled folio or a recorded approval
(`FR-FDK-2`, `FR-BIL-7` hold). Amendment (Refs #586): the
candidate load trigger moves to the arrival pick (section 18);
the placeholder, hint, single-candidate auto-select, and
blocked-until-chosen rule here are unchanged.

FR-DSK-5 — Folio screen charges/payments layout. Staff settle
folios exactly as today in the new layout.
Given an in-house stay with charges and payments; when staff
work the Folio screen; then posting a charge and recording a
payment update the running balance exactly as specified
(`FR-BIL-1`, `FR-BIL-2`, `FR-BIL-3` hold) in the new
charges/payments two-card layout with locale-correct amount
formatting.

FR-DSK-6 — Rooms visual map over existing room state. Staff see
every room at a glance with counts they can trust.
Given rooms across floors in a mix of the five statuses; when
staff open the Rooms map; then the floor-grouped map shows the
summary counts and the rendered room cards with the counts
always matching the cards; each card shows its status chip
(the one chip vocabulary shared with the Main board), room
type, and the live note (occupant plus checkout date,
out-of-service reason plus date, or upcoming arrival). Amendment
(Refs #830): the shared chip labels are the board's bare labels —
`Sẵn sàng`, `Có khách`, `Cần dọn`, `Chờ kiểm tra`, `Ngừng sử dụng`
(EN `Ready`, `Occupied`, `Needs cleaning`, `Awaiting inspection`,
`Out of service`) — through the shared `desk.rooms.chip_*` keys, so
the Main room-map chips and card badges move with them (section 44,
`FR-PAR-6`); counts, tints, notes, buttons, and grouping stand. The map
is read-only over existing room state (`FR-RMS-1`, `FR-RMS-2`,
`FR-RMS-3` hold); per-card actions are not specified here —
action placement needs a `product-owner` decision before
building, and no actions are invented.

FR-DSK-7 — Onboarding wizard gated to first run. First-run
setup completes through the wizard; a seeded desk never sees
it.
Given an empty database; when the app loads; then the
Onboarding wizard launches and walks staff through setup with
progress and back/continue navigation; step 1 persists the
hotel name through the existing hotel-configuration surface
(`FR-ADM-1` holds), which then appears in the shell header and
on printed documents; given a seeded database; then the wizard
never launches. Wizard steps 2–4 need a `product-owner` spec
(and owner decision where the design is silent) before
building beyond step 1; step 1 does not ship on assumed
later-step content.

### 10.3 Presentation-scoped non-functional requirements

NFR-DSK-1 — VI-primary catalogue coverage across all six
screens. The pilot desk reads fully in Vietnamese with English
parity and no hardcoded copy.
Given any of the six screens in either locale; when staff read
the screen; then every user-visible string resolves through
the catalogue (`NFR-I18N-1` holds): new or changed copy ships
in both `messages/en.json` and `messages/vi.json` with
placeholders intact, `script/catalogue-coverage-check.sh` is
green on every screen PR, and the hotel name shown is the
configured value — never the design's example content
hardcoded. Targets: 100% of user-visible strings sourced from
the catalogue in both locales; coverage check green on every
screen PR; 0 hardcoded hotel-name occurrences. New keys land
through the normal catalogue process: `desk.rooms.*` (map
summary chips and card notes), `desk.onboarding.*` (wizard
steps, placeholders, helper text),
`stay.checkin.room_placeholder` plus hint, and `desk.empty.*`
per-list empty states where the design needs one with no key
yet.

NFR-DSK-2 — Print isolation preserved. Screen styling never
leaks into print.
Given a folio with charges and payments; when staff print the
receipt, invoice, or confirmation from any of the six screens;
then the printed document matches the folio lines and balance
exactly (`FR-BIL-4` and `FR-DSP-4` hold byte-for-byte in
behaviour), the existing print stylesheet is preserved, and
the configured hotel name appears on every printed document.
Target: 0 print-output differences attributable to the
rollout; printed values still match the folio exactly.

NFR-DSK-3 — 44px minimum targets on all six screens. Touch and
keyboard users hit every control first time, including on the
two new screens.
Given any of the six screens; when staff use touch or
keyboard; then every interactive element (nav items, buttons,
links, form inputs, per-card actions, wizard navigation)
presents a hit target of at least 44 by 44 CSS px, and
adjacent targets are separated so one tap lands on exactly one
control (`NFR-DSP-3` holds, extended from the restyle routes
to the full rollout set including the Rooms map and the
wizard). Targets: 100% of interactive elements on the six
screens meet 44 by 44; 0 adjacent-target overlaps.

### 10.4 Traceability handoff for `qa-lead`

No new MVP capability is added, so each row traces to its
`AC-DSK-n` condition and its underlying MVP FRs. Existing
guards are named `file:line`; where no guard exists, the row
names the missing guard explicitly and the screen
implementation PR must create it.

| Item | Guard (existing on disk; follow-up extends or creates) | Handoff note for `qa-lead` |
|---|---|---|
| FR-DSK-1 | Baseline: shell suites `app/src/App.test.ts` (banner hooks) and `app/src/router.test.ts` (migration shell router suite); per-screen render suites (`DeskView.test.ts`, `BookView.test.ts`, `StayView.test.ts`, `FolioView.test.ts`) | Extend with six-screen shell render: configured hotel name in teal header, canvas-manifest tab order with active highlight, whole-screen EN/VI toggle with no mixed-locale copy |
| FR-DSK-2 | Baseline lanes: `app/src/views/DeskView.vue:143` (unified clean-up list: dirty rows with clean buttons plus awaiting-inspection rows with inspect buttons, Refs #540), `:188` (out-of-service list with reason plus date), `:207` (board lanes); suite `app/src/views/DeskView.test.ts`. Buttons: present on the need-cleaning card — clean advances dirty-to-clean, inspect advances clean-to-inspected via `UpdateRoomState` | Guard renders the five design cards (incl. departures empty state and out-of-service reason plus date), drives both housekeeping buttons, and checks state advance plus refreshed board counts. Refs #830 supersedes the #540 unified clean-up list, the stay table headers, and the Main copy variants (`section 44`: separate `Chờ kiểm tra` card, headerless two-cell rows, `Làm mới` / `Phòng ngừng sử dụng`); the implementation PR updates these pins and the design-facts decided content |
| FR-DSK-3 | Characterization suite `app/src/views/BookView.test.ts` (quote-before-book flow, refusals code-switched) | Extend with two-column layout assertions only; flow and refusal tests stay untouched (semantics unchanged) |
| FR-DSK-4 | Placeholder: `app/src/views/StayView.vue:177` (explicit empty option) with hint text; guards `app/src/views/StayView.test.ts:296` (placeholder-first options incl. empty value), `:349` (need_room guard, no AssignRoom call), `:381` (single-candidate auto-select, Refs #411) | Extend with hint-wording assertion; refusal-condition and auto-select tests stay untouched (only wording is new) |
| FR-DSK-5 | Characterization suite `app/src/views/FolioView.test.ts` (folio open, postings, payments, plain-words refusals) | Extend with two-card layout plus locale-amount assertions; posting and balance tests stay untouched |
| FR-DSK-6 | Missing — no Rooms map view or route exists (`app/src/router.ts` has no map route; the design is the only source) | Guard renders seeded floors/statuses and checks the summary-counts-match-cards invariant plus per-card chip, type, and live note; refusal/transition tests ride the existing room-state guards |
| FR-DSK-7 | Missing — no wizard view or route exists (empty-database path has no screen) | Guard checks wizard launch on empty database, step-1 hotel-name persistence surfacing in header and prints, and no launch on a seeded database; steps 2–4 ride the future product-owner spec |
| NFR-DSK-1 | `script/catalogue-coverage-check.sh` plus `messages/en.json` and `messages/vi.json` (both exist) | Coverage job stays green on every screen PR; new `desk.rooms.*`, `desk.onboarding.*`, `stay.checkin.*`, `desk.empty.*` keys land through the normal catalogue process |
| NFR-DSK-2 | `app/src/views/PrintView.test.ts` (print screen incl. exact-match and isolation pins) plus unchanged `FR-BIL-4` backend guards | Add a served-print assertion that no rollout styling leaks into print and the configured hotel name appears on every printed document |
| NFR-DSK-3 | Missing automated audit (section 9.5 names the same gap for the restyle routes; no touch-target guard exists) | Guard measures every interactive element on all six screens incl. the map and wizard and checks 44 by 44 with 0 overlaps |

### 10.5 Explicitly not specified here

- The T2 UI contract section (token set, shell, component
  mapping, plain-word states, print rules) is not written here:
  it lives with `product-owner` in
  `docs/product/desk-ui-design-rollout.md` sections 3–4, which
  satisfies the T2 UI-contract minimum, so requirements here do
  not reword absent UI expectations.
- No new screens or flows beyond the six; print, admin, and
  gate/sign-in screens are out of this design batch and keep
  their current presentation.
- No backend, API, contract, schema, or error-code change. No
  new design tokens, breakpoints, or component choices (design
  lives with `architect`).
- The `docs/product/acceptance-criteria.md` slice (`AC-DSK-1`
  through `AC-DSK-8`) is separate `product-owner` work under
  the gate; the test strategy and run records are separate
  `qa-lead` work. This section traces to the issue-body
  acceptance only through the `AC-DSK-n` ids above.
- Open owner calls carried from the rollout spec (recorded on
  the affected sub-issue with the owner decision per its
  section 6, never assumed): Rooms-map action placement
  (#424) and wizard steps 2–4 content (#425).

## 11. Onboarding wizard steps 2–4 (Refs #438)

Requirements delta for the deferred wizard steps: step 2 (hotel
config details), step 3 (rooms/room-types seed), and step 4 (first
owner account), built on the wizard shell and step 1 shipped in
PR #437. Scope and done-conditions live with `product-owner`
(`docs/product/desk-ui-design-rollout.md` [section 10](../product/desk-ui-design-rollout.md),
`AC-DSK-9` through `AC-DSK-11`); the four-step flow with per-step
validation, back edges, and failure/rollback edges lives with
`architect` (J0 in `docs/product/ux-flows-wireframes.md`); guard
mapping lives with `qa-lead` (handoff table in section 11.4
below). This section records only the requirements delta the T2
spec gate requires: the exact wizard fields plus validation per
step (section 11.2), and the NFR delta (section 11.3: none —
existing NFRs hold, stated explicitly).

### 11.1 Explicit no-change statements

- Every MVP requirement in sections 1 and 2 is unchanged by
  this change: `FR-ADM-1`, `FR-ADM-2`, `FR-ADM-3`,
  `FR-RMS-4`, `FR-CUS-1`, `FR-CUS-2`, and every NFR keep
  their wording and targets. Steps 2–4 add no MVP
  capability: each step is first-run entry of an existing
  admin capability through its existing persistence path,
  and the referenced FR acceptance criteria govern field
  meaning and persistence.
- No new FR ids are added in the `ADM`, `RMS`, or `CUS`
  namespaces. The wizard-scoped `FR-DSK-8` through
  `FR-DSK-10` below (continuing the section 10 namespace)
  constrain first-run entry only and must not be read as
  new capabilities.
- The section 4 traceability table and its coverage count
  are unchanged: the 40 mapped capabilities stand. The
  handoff table below (section 11.4) is separate and does
  not alter that count.
- No data-dictionary entries: this section introduces no
  data entities or fields. Every wizard field is covered
  by an existing entry — hotel identity, contact details,
  and local settings by section 12 (Hotel, owning FRs
  `FR-ADM-1`, `FR-CUS-1`, `FR-CUS-2`); room numbers, room
  types, floors, and capacity by the room/room-type entries
  (owning FRs `FR-ADM-3`, `FR-RMS-4`); the owner account by
  the user entry (owning FR `FR-ADM-2`)
  (`data-dictionary.md` unchanged).
- No business rules: this section introduces no domain
  policy (`business-rules.md` unchanged). Wizard launch
  gating stays a navigation rule over existing
  configuration (section 10.1), and validation failures
  below refuse entry, never business outcomes.
- Sections 7, 8, 9, and 10 stand with their wording and
  targets unchanged.

### 11.2 Wizard-scoped functional requirements

Ids continue the `DSK` (desk rollout) namespace from section
10. Each item states the exact wizard fields, the validation
that keeps staff on the failing step, and the existing
persistence path with its server-enforced rules named so no
validation is invented: blank-vs-valid and uniqueness rules
below restate what `UpdateHotelConfig`, `UpsertRoomType` /
`UpsertRoom`, and `CreateUser` already enforce (guards in
section 11.4), except the step-3 intra-batch room-number
duplicate rule, which is wizard client-side validation:
`UpsertRoom` updates on duplicate server-side
(`services/rooms/src/store.ts:237-260`,
`services/rooms/src/pgstore.ts:194-213`), and the wizard
gates to an empty database, so only intra-batch duplicates
can occur.

FR-DSK-8 — Wizard step 2: remaining hotel profile. Staff
complete the `FR-ADM-1` profile started in step 1 (hotel
name already saved) through the existing
hotel-configuration path.
Given the wizard at step 2; when staff enter contact
details (address, phone, email — each optional, stored
verbatim when entered and left unset when blank), the
local timezone (required: blank is refused naming the
timezone field), and the retention floor in days
(optional: blank keeps the 365-day default; a entered
value must be an integer of 0 or more, else refused
naming the retention-floor field), then continue
persists the values through `UpdateHotelConfig` with
actor and timestamp recorded (`NFR-AUD-1` holds). The
saved details appear on confirmations, invoices, and
receipts, and the local settings govern dates, times,
and stay policies hotel-wide (`FR-ADM-1` holds).
Back returns to step 1 with entered values kept; a
validation failure keeps staff on step 2, names the
missing or invalid field in plain words, and persists
nothing for the step. Standard check-in/out times,
rate plans, cancellation wording and reason lists, and
charge and tax rules are not wizard fields: the manager
enters them in Admin after the wizard as today
(`FR-ADM-4`, `FR-CUS-1`, `FR-CUS-2`, `FR-BIL-5` hold).

FR-DSK-9 — Wizard step 3: rooms and room-types seed.
Staff define the `FR-ADM-3` property inventory through
the existing seed path.
Given the wizard at step 3; when staff enter room types
(name required: blank is refused naming the room-type
name; capacity and bed type per `FR-RMS-4`) and rooms
(number required: blank is refused naming the room
number; each number unique within this step's batch — a
repeated number is refused client-side naming the number
before anything persists (the wizard gates to an empty
database, so only intra-batch duplicates can occur);
each room
linked to a room type saved in this step; floor
optional), then continue persists them through
`UpsertRoomType` / `UpsertRoom` with actor and
timestamp recorded (`NFR-AUD-1` holds). The saved
rooms appear in the inventory, availability, and
calendar with the defined capacity and type
(`FR-ADM-3` holds). Back returns to step 2 with
entered values kept; a validation failure keeps staff
on step 3, names the missing, duplicate, or unlinked
field in plain words, and persists nothing for the
step.

FR-DSK-10 — Wizard step 4: first owner account. Staff
create the `FR-ADM-2` owner sign-in through the
existing admin user path, completing setup with a
working owner sign-in.
Given the wizard at step 4; when staff enter the
display name (required: blank is refused naming the
name field), the sign-in identity (required: blank is
refused naming the identity field; an identity already
in use is refused naming the identity), and a secret
(required: empty is refused naming the secret field;
`NFR-SEC-2` holds), with the role fixed to owner,
then finishing persists the account through
`CreateUser` with the creator recorded, and the wizard
completes to the desk — the owner signs in and reaches
exactly the owner-permitted functions. Manager and
front-desk accounts are created in Admin afterwards
(`FR-ADM-2` holds). Back returns to step 3 with
entered values kept; a validation failure keeps staff
on step 4, names the missing or taken field in plain
words, and persists nothing. The wizard never shows
again on the now-seeded database (`FR-DSK-7` holds).

### 11.3 Non-functional requirements delta: no-change statement

No new NFR is added by this change. The existing NFRs
cover steps 2–4 as stated:

- Catalogue coverage (`NFR-DSK-1`, `NFR-I18N-1` hold):
  every new step-2–4 string ships in
  `desk.onboarding.*` in both `messages/en.json` and
  `messages/vi.json` with placeholders intact, and
  `script/catalogue-coverage-check.sh` stays green; the
  configured values shown are never hardcoded example
  content.
- Role enforcement (`NFR-SEC-1` holds): setup stays
  owner-or-manager pathing with server-side enforcement
  unchanged — a front-desk `UpdateHotelConfig` or
  `CreateUser` attempt is refused `FORBIDDEN`, and the
  wizard surfaces the existing owner/manager sentence.
- Authentication (`NFR-SEC-2` holds): the step-4 secret
  is required and stored hashed; lockout and idle
  sign-out behave exactly as specified.
- Audit (`NFR-AUD-1` holds): every step persist records
  the acting user and timestamp.
- Timezone rendering (`NFR-TZ-1` holds): the step-2
  timezone governs the hotel's local date exactly as
  specified.
- Touch targets (`NFR-DSK-3` holds, extended to the
  wizard): every step-2–4 control meets 44 by 44 CSS
  px with 0 adjacent-target overlaps.

### 11.4 Traceability handoff for `qa-lead`

No new MVP capability is added, so each row traces to
its `AC-DSK-n` condition and its underlying MVP FRs.
Existing guards are named `file:line`; where no guard
exists, the row names the missing guard explicitly and
the steps 2–4 implementation PR must create it.

| Item | Guard (existing on disk; follow-up extends or creates) | Handoff note for `qa-lead` |
|---|---|---|
| FR-DSK-8 | `UpdateHotelConfig` guards: `services/admin/src/server.test.ts:148` (persist), `:170` (values round trip), `:180` (front-desk `FORBIDDEN`), `:207` (actor recorded); `services/admin/src/pgstore.test.ts:103` (timezone write) | Extend with step-2 view assertions: contact fields optional and stored verbatim, blank timezone refused naming the field, non-integer or negative retention floor refused naming the field, back-to-step-1 keeps values, nothing persisted on failure |
| FR-DSK-9 | Seed-path guards: `services/rooms/src/server.test.ts:70` (type upsert), `:79` (room upsert), `:109` (second type), `:137`–`:147` (unknown-type `NOT_FOUND`), `:149`–`:202` (owner defines rooms; inventory + availability uptake); `script/e2e-desk-loop.sh` rooms step (type + two rooms, sellability check) | Create step-3 view assertions: per-field blank/unlinked refusals plus the intra-batch duplicate view refusal, each naming the field, inventory/availability/calendar uptake, back-to-step-2 keeps values, nothing persisted on failure |
| FR-DSK-10 | `CreateUser` guards: `services/admin/src/server.test.ts:122` (create), `:132` (duplicate identity refused), `:283`–`:335` (role validation incl. bad-role), `:289` (front-desk `FORBIDDEN`), `:82`–`:101` (lockout path), `:409` (unlock), `:440`–`:486` (unlock refusals), `:374`–`:400` (front-desk role change refused), `:337`–`:372` (last-owner guard), `:620` (sign-in round trip); secret-required enforced in code at `services/admin/src/pgstore.ts:209` | Create step-4 view assertions: blank/taken/empty-secret refusals naming the field, fixed-owner role, completion routes to the desk with a working owner sign-in, back-to-step-3 keeps values, wizard never shows again on the seeded database |
| Navigation + gate (FR-DSK-7 holds) | `app/src/views/OnboardingView.test.ts:61` (step 1 on empty database), `:90` (seeded redirect), `:104` (blank stays), `:126` (persist + complete), `:161` (forbidden sentence), `:190` (plain retry), `:224` (VI render) | Extend with steps 2–4 navigation: 25/50/75/100 progress, back/continue on every step with values kept, per-step validation naming the field |
| Catalogue (NFR-DSK-1) | `script/catalogue-coverage-check.sh` plus `messages/en.json` / `messages/vi.json` (both exist) | Coverage job stays green on the steps 2–4 PR; new `desk.onboarding.*` keys land en + vi through the normal catalogue process |
| NFR-DSK-3 on wizard | Missing automated audit (sections 9.5 and 10.4 name the same gap for the other routes; no touch-target guard exists) | Guard measures every step-2–4 control and checks 44 by 44 with 0 overlaps |

### 11.5 Explicitly not specified here

- The T2 UI contract section for steps 2–4 is not
  written here: it lives with `product-owner` in
  `docs/product/desk-ui-design-rollout.md` section 10.5,
  which satisfies the T2 UI-contract minimum, so
  requirements here do not reword absent UI
  expectations (per the UI contract gap rule, the
  contract exists and is referenced, not missing).
- No new screens or flows beyond the four wizard steps;
  rate-plan and stay-policy setup stays in Admin
  post-wizard (`FR-ADM-4`); print, admin, and
  gate/sign-in screens keep their current presentation.
- No backend, API, contract, schema, or error-code
  change: `UpdateHotelConfig`, `UpsertRoomType` /
  `UpsertRoom`, and `CreateUser` behave exactly as
  specified, with the server-side rules above restated,
  not extended.
- The `docs/product/acceptance-criteria.md` slice
  (`AC-DSK-9` through `AC-DSK-11`) is separate
  `product-owner` work already on the #438 stack
  (PR #441); the test strategy and run records are
  separate `qa-lead` work. This section traces to the
  issue-body acceptance only through the `AC-DSK-n`
  ids above.

## 12. Business-date display format (Refs #503)

Requirements delta recording the #495 S9 follow-up decision:
the desk renders the business date in the design's locale
long-weekday form (Main design `Thứ Tư, 28/10/2026`) while
the API canonical form stays ISO `YYYY-MM-DD`. The change
is display-only: no API, contract, validation, stored-value,
or e2e-harness change. Scope and done-conditions live with
`product-owner` (issue #503 body); the UI contract section
this T2 change needs lives with `product-owner` (section
12.6 names the gap per the UI contract gap rule); guard
mapping lives with `qa-lead`. This section records only the
requirements delta the T2 spec gate requires: the decision
with rationale (section 12.1), the FR delta (section 12.3),
and the traceability inputs (section 12.5).

### 12.1 Decision: display-only (not display+API)

The business-date header on the desk screens changes
presentation only. The canonical `businessDate` stays ISO
`YYYY-MM-DD` everywhere it is stored or transmitted.

Rationale:

- The canonical form is load-bearing across the stack.
  `businessDate` is `{"type": "string", "format": "date"}`
  (described as `YYYY-MM-DD`) in
  `contracts/http/DailySheet.json`,
  `contracts/http/ListArrivalsDepartures.json`,
  `contracts/http/AssignRoom.json`, and
  `contracts/http/RunDayClose.json` (mirrored in
  `contracts/openapi.yaml` and `frontend/docs/openapi.yaml`).
  Server validation refuses anything else
  (`messages/en.json:39` — "businessDate must be a
  YYYY-MM-DD date"). The e2e harness builds ISO dates
  (`script/e2e-desk-loop.sh`), and day-close totals key on
  the business date (`FR-BIL-6`, `BR-26`). A display+API
  change would ripple across services, validation messages,
  the harness, and API consumers for a presentation need.
- The design gap is presentation-only:
  `docs/design/Main.dc.html` shows `Thứ Tư, 28/10/2026`
  where the app renders the raw `{{ businessDate }}` ISO
  value.
- The existing NFRs already point this way: `NFR-I18N-1`
  requires dates to follow the active locale rules, and
  `NFR-TZ-1` requires the displayed date to match the
  hotel's local calendar day. Formatting in the view layer
  satisfies both without touching values.

Affected screens and keys (each renders the same catalogue
label plus the raw ISO value today):

- Desk board — `app/src/views/DeskView.vue:9`
  (`data-testid="desk-business-date"`).
- Stay — `app/src/views/StayView.vue:14`
  (`data-testid="stay-business-date"`).
- Rooms map — `app/src/views/RoomsView.vue:8`
  (`data-testid="rooms-business-date"`).
- Catalogue label key `desk.today.business_date`
  (`messages/en.json:347`, `messages/vi.json:347`) is
  unchanged in both locales. Formatting uses the platform
  locale formatter, not catalogue strings, so no new
  catalogue keys land and `NFR-DSK-1` coverage is
  unaffected.

Out of the display change: request/response payloads,
validation messages, stored values, e2e and shell scripts,
print documents (no business-date line there), the
dom-diff allowlist patterns (DD-01..DD-07 — the
frozen-vs-live date exemption stands regardless of
format), and per-card arrival/checkout notes (for example
`Arriving ${ISO}` in `RoomsView.test.ts:231` and
`until 02/11` in `DeskView.test.ts` — API-echoed values
that keep today's rendering).

### 12.2 Explicit no-change statements

- Every MVP requirement in sections 1 and 2 is unchanged
  by this change, and every item in sections 7 through 11
  keeps its wording and target. The desk loop (book,
  check-in, charge, pay, check-out, print) behaves exactly
  as specified; only the three header strongs above change
  presentation.
- Refusal semantics are unchanged: `FR-RTE-4`,
  `FR-CUS-1`, and `FR-BIL-7` refusals still fire on
  exactly the same conditions.
- `FR-BIL-6` day-close, `BR-26`, `NFR-TZ-1`,
  `NFR-I18N-1`, and `NFR-DSK-1` hold unchanged: totals
  still key on the ISO business date, the displayed date
  still matches the hotel's local calendar day, and no new
  user-visible strings land.
- One new data-dictionary entry (Business date, a
  previously undefined term referenced by `FR-BIL-6`) and
  one new business rule (BR-43, the canonical-vs-display
  boundary) land with this section; every other entry and
  rule keeps its wording.
- The section 4 traceability table and its coverage count
  are unchanged: this section adds no MVP capability, so
  the 40 mapped capabilities stand. The handoff table
  below (section 12.5) is separate and does not alter that
  count.

### 12.3 Presentation-scoped functional requirement

Ids continue the `DSK` (desk rollout) namespace from
sections 10 and 11.

FR-DSK-11 — Business-date locale display (display-only).
Staff see the business date in the design's long-weekday
form on every screen that shows it; every value behind
the screens stays ISO.
Given the hotel's local business date in canonical
`YYYY-MM-DD` form; when any of the Desk, Stay, or Rooms
screens renders the business-date header; then the shown
value is the locale long-weekday form derived from the
canonical date and never a re-parsed display string: VI
shows weekday long plus `dd/MM/yyyy` (for 2026-10-28:
`Thứ Tư, 28/10/2026`, matching
`docs/design/Main.dc.html` exactly), EN shows weekday
long plus `MM/dd/yyyy` (for 2026-10-28: `Wednesday,
10/28/2026`).
Given the same render; when the screen calls any API;
then every sent `businessDate` stays `YYYY-MM-DD`, every
validation message, stored value, and printed document
keeps the ISO form, and no consumer parses the displayed
string (`BR-43` holds).

### 12.4 Non-functional requirements delta: no-change statement

No new NFR is added by this change. The existing NFRs
cover the display format as stated:

- Locale date rules (`NFR-I18N-1` holds): the weekday
  form follows the active locale, with the VI form above
  as the primary and the EN form as the fallback-locale
  equivalent.
- Timezone rendering (`NFR-TZ-1` holds): the formatted
  value derives from the canonical date on the hotel's
  local calendar day, including across daylight-saving
  changes where applicable.
- Catalogue coverage (`NFR-DSK-1` holds): no new strings
  land, `script/catalogue-coverage-check.sh` stays green,
  and the configured hotel name rule is untouched.

### 12.5 Traceability handoff for `qa-lead`

No new MVP capability is added, so the row traces to the
#503 issue-body acceptance. The existing display pin is
named `file:line`; where no guard exists, the row names
the missing guard explicitly and the dev follow-up
implementation PR must create it.

| Item | Guard (existing on disk; follow-up extends or creates) | Handoff note for `qa-lead` |
|---|---|---|
| FR-DSK-11 display | Existing display pin the dev PR updates (display only): `app/src/views/DeskView.test.ts:240` (strong text equals `localBusinessDate()` ISO). No display pin exists for the Stay or Rooms header strongs (their suites assert ISO only on API-echoed card notes, e.g. `RoomsView.test.ts:231`, which stay ISO) | Guard renders each of the three screens in both locales and checks the header strong shows the section 12.3 form for a fixed date (VI `Thứ Tư, 28/10/2026`, EN `Wednesday, 10/28/2026`); card-note ISO assertions stay untouched |
| FR-DSK-11 payloads unchanged | Standing ISO assertions the dev PR must keep green: request-body pins `app/src/views/DeskView.test.ts:54` (`ListArrivalsDepartures` body), `:513`, `:529`, `:576` (payload echoes), `:760`, `:781`, `:832` (sheet payloads); `StayView.test.ts:64` (fixed `2026-10-26` body), `:142` (truthy body); contract guards `contracts/http/*.json` (`format: date`) | Any red here means the boundary leaked: the dev PR changes display assertions only, never payload, contract, or validation behaviour |
| Missing guard | Missing — no formatted-display assertion exists (no guard renders the weekday form today) | The dev follow-up PR creates the section-12.3 render assertions (fixed date, both locales) while keeping every payload row above green |

### 12.6 Explicitly not specified here (plus gate dependencies)

- No new screens or flows; the three header strongs are
  the complete surface. No backend, API, contract, schema,
  validation, or error-code change. No new design tokens
  or component choices (design lives with `architect`).
- No touched flow changes behaviour — formatting is a
  pure presentation mapping of an already-loaded value —
  so no new per-flow implementation diagram ships here;
  the existing load/error states (`FR-DSP-3` holds) cover
  the failure paths. `architect` confirms the diagram
  position in its spec slice.
- UI contract gap (per the UI contract gap rule, stated
  not worded around): this T2 reader-visible change needs
  a UI contract section, owned by `product-owner` as part
  of acceptance criteria with `architect` input on layout.
  It is not written here. Expected home: the S9
  resolution in `docs/product/desk-ui-design-rollout.md`
  (with `architect` input), or the #503 acceptance slice
  in `docs/product/acceptance-criteria.md`. No UI
  contract = `SPEC-GATE FAIL`; the dev implementation PR
  opens only after the contract exists and the gate
  passes.
- The specified change is tier T2 (reader-visible UI,
  values unchanged). This section is its FR/NFR part. The
  remaining T2 minimum set — acceptance criteria, the UI
  contract above, traceability completion, and the gate
  verdict — belongs to `product-owner` / `architect` /
  `qa-lead` / `spec-reviewer`; the dev implementation PR
  opens only on `SPEC-GATE PASS`.
- The `docs/product/acceptance-criteria.md` slice for
  this change is separate `product-owner` work under the
  gate; the test strategy and run records are separate
  `qa-lead` work. This section traces to the issue-body
  acceptance only through the decision and `FR-DSK-11`
  above.

## 13. Desk UI pixel-faithful restyle (Refs #517)

Requirements delta for owner decision B (2026-11-07): the desk
shell (#518) plus the six screens — Main (#519), Book (#520),
Stay (#521), Folio (#522), Rooms (#523), Onboarding (#524) — are
rebuilt markup-and-style to the owner-supplied boards
(`docs/design/Main.dc.html`, `Book.dc.html`, `Stay.dc.html`,
`Folio.dc.html`, `Rooms.dc.html`, `Onboarding.dc.html`, each
screen on its long line 2, plus `manifest.json` and
`docs/design/README.md`). The T2 UI contract for this change
lives with `product-owner` in
`docs/product/desk-ui-pixel-faithful-restyle.md` sections 6.1–6.5
(layout shell and navigation scope, component mapping,
token scope, plain-words states, print rules); the binding
done-conditions live with `product-owner` as `AC-RST-1` through
`AC-RST-8` in `docs/product/acceptance-criteria.md` section 12;
flow detail and the ADR-0003 partial-supersession record live
with `architect`; guard mapping lives with `qa-lead`. This
section records only the requirements delta the T2 spec gate
requires: the exact rebuild-vs-keep scope (section 13.1), the
per-surface FRs (section 13.2), the NFRs (section 13.3), and the
traceability inputs (section 13.4).

Exact scope: markup and styling on all seven surfaces are
rebuilt to the design values (shared tokens plus the per-surface
layouts in the restyle spec sections 3–5); logic, hooks,
stores, routers, API calls, request fields, state transitions,
validation, copy, catalogue keys, and print output stay exactly
as today. Concretely unchanged: the Vue Router table and
history-mode `/app/` serving with fallback, the session store
with `sessionStorage` token and the single 401-to-sign-in path,
the one shared Bearer API client, the one `t()` catalogue
wrapper, every `businessDate` request field in ISO form, every
housekeeping and folio state transition, every per-step wizard
validation naming the missing field with nothing persisted on
failure, and every print route and document.

Amendment (Refs #565): the money/date no-change bullet in
section 13.1 is narrowed — the Book quote and the Folio board
now render the desk VND money shape and the desk quote dates
recorded in section 14. The rest of this section stands
unchanged.

Amendment (Refs #586): the Stay check-in load timing is
re-baselined. The arrival pick now loads the booking and the
booked-type ready rooms (previously the first Check in click
did), and a valid room selection clears the room guard
message; the commit deliberately stays on the Check in
button. The narrow delta is section 18; the placeholder,
hint, and single-candidate auto-select rule in `FR-DSK-4`
and the check-in capability in `FR-FDK-1` keep their
wording.

Amendment (Refs #830): the "copy, catalogue keys ... stay exactly
as today" exact-scope sentence above is narrowed for the eight
board-parity gaps closed by section 44 (`FR-PAR-1`..`FR-PAR-10`,
D-48): `FR-RST-1` (Onboarding setup header), `FR-RST-2` (Main
separate awaiting-inspection card, headerless stay rows, board
copy), `FR-RST-4` (Stay conditional status paragraph), `FR-RST-6`
(Rooms bare chip labels), and `FR-RST-7` (setup header label) carry
pointers to section 44; every other clause in sections 7–12 stands,
and the print/catalogue-key parity rules are unchanged.

### 13.1 Explicit no-change statements

- Every MVP requirement in sections 1 and 2 is unchanged by
  this restyle: all `FR-RES-*`, `FR-FDK-*`, `FR-RMS-*`,
  `FR-RTE-*`, `FR-GST-*`, `FR-BIL-*`, `FR-RPT-*`, `FR-ADM-*`,
  and `FR-CUS-*` keep their wording, and every NFR keeps its
  target. The desk loop (guest search, walk-in registration,
  get-quote then confirm, check-in with the commit on the
  button after the arrival-pick candidate load (section 18,
  Refs #586), move and times,
  charge posting, payment recording, settled-folio checkout,
  print) behaves exactly as specified; only markup and styling
  move to the design values, except for the narrowly-scoped
  presentation items in section 13.2.
- Refusal semantics are unchanged: `FR-RTE-4`, `FR-CUS-1`,
  and `FR-BIL-7` refusals still fire on exactly the same
  conditions — only their on-screen visuals move to the design
  values (the `FR-DSP-3` plain-words rule holds); checkout
  still requires a settled folio or a recorded approval, and
  check-in still blocks until a ready room of the booked type
  is chosen (`FR-DSK-4` holds).
- Data-model impact: none. The restyle introduces no data
  entities or fields (`data-dictionary.md` unchanged): the
  Rooms map still visualises existing room state, and the
  wizard still persists through the existing
  hotel-configuration, seed, and user paths (`FR-ADM-1`,
  `FR-ADM-3`, `FR-ADM-2`).
- No business rules: the restyle introduces no domain policy
  (`business-rules.md` unchanged). Shell tab order, wizard
  launch gating, and check-in/checkout gating stay navigation
  and restatements of `FR-FDK-1` / `FR-BIL-7`, never new
  policy.
- Money, dates, and numbers render as the hotel locale
  settings govern (`FR-ADM-1`, `NFR-TZ-1` hold); the
  business-date headers keep the locale long-weekday display
  form derived from canonical ISO (`FR-DSK-11`, `BR-43`
  hold); the catalogue stays the source of truth for every
  user-visible string (`NFR-I18N-1` holds). Amendment
  (Refs #565): the Book quote nightly lines/total and the
  Folio board money render the design VND shape — locale
  grouping, no decimals, `đ` suffix — and the nightly quote
  lines the desk `dd/mm/yyyy` date, as recorded in section 14;
  values, print output, and catalogue keys are unchanged.
- The section 4 traceability table and its coverage count are
  unchanged: the restyle adds no MVP capability, so the 40
  mapped capabilities stand. The handoff table below
  (section 13.4) is separate and does not alter that count.
- Sections 7 through 12 stand with their wording and targets
  unchanged: `FR-DSP-3` plain-words states, `FR-DSP-4` print
  preservation, `NFR-DSK-1` catalogue coverage,
  `NFR-DSK-2` print isolation, `NFR-DSK-3` 44px targets, and
  `FR-DSK-1` through `FR-DSK-11` hold and are extended by
  section 13.3, not replaced.

### 13.2 Presentation-scoped functional requirements

Ids use the `RST` (restyle) namespace, tracing one-to-one to
`AC-RST-1..7`. They constrain presentation only: routes, APIs,
refusal conditions, values, copy, and print output stay
intact, and no new screen or flow beyond the seven surfaces is
specified here. Design values below cite the boards per the
fact-schema provenance convention (each board keeps its screen
on one long line 2, cited as `:<line>`); token values are the
section 13.3 single source, not per-surface forks.

FR-RST-1 — Shared shell rebuild across the seven surfaces.
Staff always know which screen they are on and can switch
locale anywhere.
Given staff are signed in on any of the seven surfaces; when
they look at the shell; then the teal header bar
(`height:60px`, `background:#0F4C47`, `color:#fff`,
`padding:0 24px`, brand `18px`) shows the configured hotel
name (never the boards' example content hardcoded), the nav
tabs render the design padding, radius (`8px`), and
active-tab inversion (`background:#fff`,
`color:#0F4C47`, `font-weight:600`), and the locale pill
(`1px solid #9CC9C4`, `radius:8px`, `padding:6px 12px`,
`margin-left:auto`) switches the whole screen between EN and
VI with no mixed-locale copy. Keep: the router table,
history-mode `/app/` serving and fallback, the session store
with `sessionStorage` token and the single 401-to-sign-in
path, locale-toggle behaviour, and the sign-in gate
(`FR-DSP-2` holds); print and admin destinations stay
reachable as today. The tab-set conflict the restyle spec
records (five tabbed boards show six tabs without
Onboarding/Rooms tabs; the Rooms board highlights its own
non-tab) is resolved by an owner decision on #518 before its
implementation PR merges — no FR here assumes the outcome.
Traces to: US-FDK-5; FR-FDK-5. Amendment (Refs #830): on the
`/onboarding` route the shell renders the owner board's slim setup
header with `Thiết lập khách sạn` / `Hotel setup` instead of the
nine-tab nav, keeping the locale pill and account disclosure at the
right end (section 44, `FR-PAR-5`); every other route keeps the shell
described here and the D-29 narrow-spacing rule.

FR-RST-2 — Main desk board per the design. Staff see the
whole desk state on one board and act on housekeeping
without leaving it.
Given today has arrivals, in-house stays, rooms needing
cleaning, and an out-of-service room; when staff open the
Main board; then the business-date row (muted `14px` label,
`26px/700` value, primary refresh button), the two
`repeat(3,1fr)` card-grid rows (`gap:16px`), row dividers
(`1px solid #EEF1F0` top), the departures explicit empty
state (muted `15px`), and the two housekeeping action
buttons render the design values per
`docs/design/Main.dc.html:2`; when staff use the two
housekeeping buttons; then the room state advances through
the existing dirty-to-clean-to-inspected transitions
(`FR-RMS-2` holds) with who did it and when recorded
(`NFR-AUD-1` holds), and the board counts refresh to match.
No backend or transition change: the buttons drive the
existing state machine only; desk reads keep the
`businessDate` request field unchanged and the weekday-long
display (`FR-DSK-11` holds). Amendment (Refs #830): the second
card row carries the separate `Chờ kiểm tra` / `Awaiting
inspection` card between `Phòng cần dọn` and `Phòng ngừng sử
dụng` instead of the merged clean-up list, the three stay cards
render plain two-cell rows with no column-header row, and the
copy follows the board (`Làm mới` / `Refresh`, `Phòng ngừng sử
dụng` / `Rooms out of service`) per section 44 (`FR-PAR-2`..
`FR-PAR-4`); reads, housekeeping transitions, count refresh, and
the business-date display stand.
Traces to: US-FDK-5, US-RMS-2; FR-FDK-5, FR-RMS-2;
`AC-RST-2`.

FR-RST-3 — Book screen two-column layout. Staff book
exactly as today in the new layout.
Given a guest and sellable dates; when staff work the Book
screen; then the h1 `22px` title, the `1.3fr 1fr`
two-column grid (guest card above quote card left; stay
card right), the `repeat(4,1fr)` stay field grid, labels
`14px`, full-width `min-height:44px` inputs/selects with
`margin-top:6px`, `15px` quote rows with dividers, and muted
`14px` helper copy render the design values per
`docs/design/Book.dc.html:2`–`:5`; guest search, walk-in
registration, get-quote then confirm-booking, and the
empty-vs-quoted presentation complete exactly as specified
(`FR-RES-1`, `FR-GST-3` hold). The B3 quote-copy REPORTED
item stays reported: empty-vs-quoted wording is unchanged
unless the owner decides on #520.
Traces to: US-RES-1, US-GST-3; FR-RES-1, FR-GST-3;
`AC-RST-3`.

FR-RST-4 — Stay check-in/out stacked cards. Staff check in
and out exactly as today in the new layout.
Given bookings and stays for the business date; when staff
work Stay check-in/out; then the h1 `22px` intro, the five
stacked cards (daily lists; check-in; move; times;
checkout with folio-reconciliation hint in muted `14px`),
labels `14px`, and full-width `min-height:44px` controls
render the design values per
`docs/design/Stay.dc.html:2`–`:7`; the check-in card keeps
the arrival pick as the candidate-load trigger (the #586
delta, section 18: picking an arrival loads the booking and
the booked-type ready rooms), the explicit empty
room-select placeholder with hint blocks check-in until a
ready room is chosen (`FR-DSK-4` holds, including the
single-candidate auto-select), a valid room selection
leaves no room guard message behind, the commit stays on the
Check in button, move and times flows, and
checkout gated on a settled folio or a recorded approval
(`FR-FDK-1`, `FR-FDK-2`, `FR-BIL-7` hold) behave exactly as
specified, with all request fields unchanged. The T3
single-vs-two-step REPORTED item is resolved on its load half
by #586 (section 18): the load moves to the arrival pick, the
step structure and the commit stay as they are, and no
further step-structure change is specified unless the owner
decides on #521. Amendment (Refs #830): the check-in status line
renders only when it carries text, so the idle check-in card
carries no empty status paragraph or reserved blank strip under the
check-in button; when populated it keeps its `role="status"`, test
id, and existing wording (section 44, `FR-PAR-7`).
Traces to: US-FDK-1, US-FDK-2; FR-FDK-1, FR-FDK-2,
FR-BIL-7; `AC-RST-4`.

FR-RST-5 — Folio screen charges/payments layout. Staff
settle folios exactly as today in the new layout.
Given an in-house stay with charges and payments; when
staff work the Folio screen; then the `1fr 1fr` two-card
grid (charges card; payment card with muted label and
`30px/700 #8A4B08` balance), `15px` example lines with
dividers, labels `14px`, and full-width `min-height:44px`
inputs render the design values per
`docs/design/Folio.dc.html:2`; the per-stay open form
(stay-ID entry stays), charge posting and payment recording
with the running balance (`FR-BIL-1`, `FR-BIL-2`,
`FR-BIL-3` hold), locale-correct amount formatting, and
print output (`FR-BIL-4`, `FR-DSP-4` hold) behave exactly
as specified. The F3 stay-ID REPORTED item stays reported:
the open form is unchanged unless the owner decides on
#522.
Traces to: US-BIL-1, US-BIL-2, US-BIL-3; FR-BIL-1,
FR-BIL-2, FR-BIL-3; `AC-RST-5`.

FR-RST-6 — Rooms map over existing room state. Staff see
every room at a glance with counts they can trust.
Given rooms across floors in a mix of the five statuses;
when staff open the Rooms map; then the title row
(`26px/700` h1, muted `14px` summary line, primary reload
button), the status-chip row (`999px` chips, `12px` dots at
radius `3px`), floor sections (h2 `18px`,
`margin:0 0 8px`), `repeat(6,1fr)` floor grids
(`gap:12px`), and room cards (status tint background,
`radius:12px`, `padding:14px`, `gap:6px`,
`min-height:104px`; `22px` number; `12px/600` badge with
`radius:6px padding:4px 8px`; `13px` type in `#3B4A48`;
`14px` note line) render the design values per
`docs/design/Rooms.dc.html:2`; live room-state rendering,
the summary-counts-match-cards invariant, housekeeping
buttons, floor grouping, and all reads behave exactly as
specified (`FR-RMS-1`, `FR-RMS-2`, `FR-RMS-3` hold) with
the board's bare chip labels per section 44 (`FR-PAR-6`, Refs
#830): `Sẵn sàng`, `Có khách`, `Cần dọn`, `Chờ kiểm tra`, `Ngừng sử
dụng` (EN `Ready`, `Occupied`, `Needs cleaning`, `Awaiting
inspection`, `Out of service`) through the shared
`desk.rooms.chip_*` keys, so the Main room-map chips and card badges
move with them. The R3 chip-vocabulary REPORTED item is closed by
#830; the earlier "chip wording unchanged" clause is superseded.
Traces to: US-RMS-1, US-RMS-2, US-RMS-3; FR-RMS-1,
FR-RMS-2, FR-RMS-3; `AC-RST-6`.

FR-RST-7 — Onboarding wizard per the design. First-run
setup completes through the wizard; a seeded desk never
sees it.
Given an empty database; when the app loads; then the slim
setup header (`height:60px`, teal, `18px/700`) carrying the
board's `Thiết lập khách sạn` / `Hotel setup` label
(`desk.shell.setup_header`) in place of the nine-tab nav, with the
locale pill and account disclosure at the right end as app-required
controls (Amendment Refs #830; section 44, `FR-PAR-5`), the
centred `560px` column (`gap:16px`), the muted progress
line, the `8px` track (`#D9E0DE`, `radius:4px`) with the
primary bar at 25/50/75/100 percent, the card (`radius:12px`,
`padding:18px`) with `16px` h3, the `min-height:44px`
input, the muted `14px` helper, and the primary continue
action render the design values per
`docs/design/Onboarding.dc.html:2`; launch gating on the
empty database with seeded redirect, all four steps with
progress and back/continue navigation, per-step validation
naming the missing field with nothing persisted on
failure, hotel-name persistence and its surfacing
(`FR-ADM-1`, `FR-DSK-7`, `FR-DSK-8` through `FR-DSK-10`
hold), and step wording behave exactly as specified;
given a seeded database, the wizard never launches. The
O3/O4 step-naming and helper/placeholder REPORTED items
stay reported: wording is unchanged unless the owner
decides on #524 (the setup header label is the #830
exception above; step naming and progress formatting stay).
Traces to: US-ADM-1, US-ADM-3; FR-ADM-1, FR-ADM-3;
`AC-RST-7`.

### 13.3 Presentation-scoped non-functional requirements

NFR-RST-1 — VI-primary catalogue coverage with zero
hardcoded copy across all seven surfaces. The pilot desk
reads fully in Vietnamese with English parity and no
hardcoded strings or hotel name.
Given any of the seven surfaces in either locale; when
staff read the screen; then every user-visible string
resolves through the catalogue (`NFR-I18N-1` holds): any
new or changed copy ships in both `messages/en.json` and
`messages/vi.json` with placeholders intact,
`script/catalogue-coverage-check.sh` is green on every
child PR, and the hotel name shown is the configured value
— never the boards' example content hardcoded. This
restyle is expected to add zero keys; any key a worker
needs follows the normal catalogue process and is recorded
in the child PR body. Targets: 100% of user-visible
strings sourced from the catalogue in both locales; the
Vietnamese key set stays at parity with the English set
(every placeholder intact); coverage check green on every
child PR; 0 hardcoded hotel-name occurrences.

NFR-RST-2 — Print isolation preserved. Screen styling
never leaks into print.
Given a folio with charges and payments; when staff print
the receipt, invoice, or confirmation from any of the
seven surfaces; then the printed document matches the
folio lines and balance exactly (`FR-BIL-4` and
`FR-DSP-4` hold byte-for-byte in behaviour), the existing
print stylesheet is preserved, and the configured hotel
name appears on every printed document. Target: 0
print-output differences attributable to the restyle;
printed values still match the folio exactly.

NFR-RST-3 — Single token source with 44px minimum targets
on all seven surfaces. Tokens land once and every control
stays hittable by touch and keyboard.
Given any of the seven surfaces; when staff use touch or
keyboard; then every interactive element (nav items,
buttons, links, form inputs, per-card and housekeeping
actions, wizard navigation) presents a hit target of at
least 44 by 44 CSS px with 0 adjacent-target overlaps, and
every rendered colour, radius, and spacing value resolves
through the one shared source `app/src/theme/tokens.ts`
(header `#0F4C47`, primary `#0F766E`, page `#F4F6F5`,
ink `#1B2B2A`, card `12px`, pill/tab `8px`): no
per-surface colour, radius, or target-size deviations — a
surface that needs one files it as a follow-up instead of
forking a token. Targets: 100% of interactive elements on
the seven surfaces meet 44 by 44; 0 adjacent-target
overlaps; 0 per-surface token forks.

### 13.4 Traceability handoff for `qa-lead`

No new MVP capability is added, so each row traces to its
`AC-RST-n` condition and its underlying MVP FRs. Existing
guards are named `file:line`; where no guard exists, the
row names the missing guard explicitly and the child
implementation PR must create it.

| Item | Guard (existing on disk; follow-up extends or creates) | Handoff note for `qa-lead` |
|---|---|---|
| FR-RST-1 | Shell render: `app/src/App.vue:127` (`shell-nav`), `:139` (`shell-nav-<route>` tabs), `:141` (`shell-nav-active`); visible set `app/src/App.vue:222`–`227` (`NAV_ITEMS`); routes `app/src/router.ts:47` (desk), `:53` (book), `:59` (stay), `:65` (onboarding), `:74` (rooms), `:80` (folio), `:86` (print), `:91` (admin); suites `app/src/App.test.ts:189` (shell-nav items), `:217` (configured hotel name in header), `:374` (per-destination active highlight) | Extend with seven-surface shell render: teal-header hotel name, design padding/radius/active inversion, locale-pill whole-screen EN/VI switch with no mixed-locale copy, and the #518 board-conflict owner decision recorded before merge; keep the `shell-nav-*` hooks so characterization tests survive. Refs #830 adds the `/onboarding` setup-header exception (setup header label, no tab row, locale pill and account disclosure kept) per section 44 (`FR-PAR-5`) |
| FR-RST-2 | Board frame: `app/src/views/DeskView.test.ts:286` (five design cards incl. departures empty state and out-of-service reason plus date), `:268` (weekday-long business-date header), `:347` (dirty-to-clean with count refresh), `:407` (clean-to-inspected); sellability field `app/src/views/DeskView.test.ts:327` (`roomType`, never `roomTypeId`) | Extend with design-value assertions only (date row, grid rows, dividers, two housekeeping buttons); transition, count-refresh, and payload tests stay untouched (semantics unchanged). Refs #830 updates these pins for the separate `Chờ kiểm tra` card, headerless two-cell stay rows, and board copy per section 44 (`FR-PAR-2`..`FR-PAR-4`) |
| FR-RST-3 | Layout: `app/src/views/BookView.test.ts:254` (two-column design cards, guest above quote); flow: `:396` (quote with nightly lines and total), `:556` (confirm with snapshot, frozen price basis, sellable count, one idempotency key); refusals `:1060` (no rate price, plus the #589 not-operational marking `:999`), `:1093` (sold-out), `:1121` (restriction) | Extend with two-column/grid/label/control assertions only; search, walk-in, quote, confirm, and refusal tests stay untouched |
| FR-RST-4 | Lists: `app/src/views/StayView.test.ts:296` (three daily lists under shell session), `:282` (weekday-long business-date header); gate: `:367` (need_room guard, no AssignRoom call), `:399` (single-candidate auto-select); cards: `:1048` (design cards with room hint and checkout gate note); checkout: `:740` (zero-balance close), `:778` (open-balance approval gate) | Extend with stacked-cards/labels/controls assertions only; the check-in cases move to the arrival-pick load timing with the change (section 18, Refs #586) and are rewritten with a note, never deleted; placeholder gate, auto-select, move/times, and checkout-gate tests stay untouched. Refs #830 adds the conditional check-in status line pin (no idle empty paragraph; populated line keeps its test id, role, and copy) per section 44 (`FR-PAR-7`) |
| FR-RST-5 | Layout: `app/src/views/FolioView.test.ts:501` (charges/payments two-card layout with locale-correct amounts); postings: `:215` (room charge with idempotency key and re-read), `:246` (card payment with idempotency key); print pin `:565` (restyle stays out of print) | Extend with two-card grid/balance-accent/labels/controls assertions only; open, posting, balance, and print tests stay untouched |
| FR-RST-6 | Map: `app/src/views/RoomsView.test.ts:193` (summary-counts-match-cards invariant across five statuses), `:228` (per-card chips, types, live notes), `:176` (weekday-long business-date header); actions: `:286` (dirty-to-clean with count refresh), `:345` (clean-to-inspected) | Extend with title-row/chip-row/floor/card design-value assertions only; live-state, invariant, button, grouping, and wording tests stay untouched. Refs #830 supersedes the "chip vocabulary unchanged" clause: the implementation PR updates chip wording assertions to the bare board labels in both locales per section 44 (`FR-PAR-6`) |
| FR-RST-7 | Wizard: `app/src/views/OnboardingView.test.ts:61` (step 1 per design on empty database), `:198` (hotel-name persist and advance), `:391` (step 2 at 50 percent with back), `:537` (step 3 at 75 percent), `:709` (step 4 at 100 percent with owner fixed); gate `:124` (seeded redirect) | Extend with slim-header/column/progress/card/input/helper/continue design-value assertions only; gating, four-step flow, validation, persistence, and wording tests stay untouched. Refs #830 adds the `/onboarding` setup header label (`Thiết lập khách sạn` / `Hotel setup`) with no tab row and the locale pill/account disclosure kept per section 44 (`FR-PAR-5`) |
| NFR-RST-1 | `script/catalogue-coverage-check.sh` plus `messages/en.json:568` (`desk.shell.brand`) and `:569`–`:574` (nav keys) with `messages/vi.json` parity (both exist) | Coverage job stays green on every child PR; this restyle is expected to add zero keys — any needed key lands en + vi through the normal catalogue process and is recorded in the child PR body; 0 hardcoded hotel-name occurrences |
| NFR-RST-2 | `app/src/views/PrintView.test.ts:208` (print screen incl. exact-match and isolation pins) plus unchanged `FR-BIL-4` backend guards; folio pin `app/src/views/FolioView.test.ts:565` (restyle stays out of print) | Add a served-print assertion that no restyle styling leaks into print and the configured hotel name appears on every printed document |
| NFR-RST-3 | Tokens single source: `app/src/theme/tokens.ts:22` (header `#0F4C47`), `:23` (primary `#0F766E`), `:15` (page `#F4F6F5`), `:17` (ink `#1B2B2A`), `:37` (card `12px`), `:44` (targets `44px`); pins `app/src/theme/tokens.test.ts:43` (primary fill), `:52` (focus ring), `:69` (scale alignment), `:75` (no residual PrimeVue default) | Missing automated audit — no touch-target or token-fork guard exists: the child PRs must create the seven-surface 44-by-44 audit (100% meet, 0 overlaps) and the no-fork pin (every rendered colour/radius/spacing resolves through `tokens.ts`) |
| Design-facts gate + screenshots | Facts gate: `app/e2e/design-facts.spec.ts:159` (matching app DOM passes for all six screens), `:379` (mismatches fail with design `file:line` vs app selector), `:485` (token colours resolve through computed styles), `:511` (live shell conformance) | `qa-lead` owns the per-surface gate rule: design-facts green (nav order/labels, headings, buttons, inputs, token colours per the fact schema) plus side-by-side before/after screenshots covering what schema v1 excludes (layout geometry, typography, radii, spacing) with per-screen owner review on every child PR — screenshots and owner review have no automated guard by design and must not be read as passing without both |

### 13.5 Explicitly not specified here (plus gate dependencies)

- The T2 UI contract section (layout shell and navigation
  scope, component mapping, token scope, plain-words states,
  print rules) is not written here: it lives with
  `product-owner` in
  `docs/product/desk-ui-pixel-faithful-restyle.md` sections
  6.1–6.5, which satisfies the T2 UI-contract minimum, so
  requirements here do not reword absent UI expectations
  (per the UI contract gap rule, the contract exists and is
  referenced, not missing).
- No new screens or flows beyond the seven surfaces; the
  sign-in gate keeps its current behaviour; print and admin
  keep their current presentation and stay reachable.
- No backend, API, contract, schema, validation, or
  error-code change. No new design tokens, breakpoints, or
  component choices (design lives with `architect`; token
  edits land once in `app/src/theme/tokens.ts`).
- No data-dictionary or business-rule change (both
  documents unchanged, stated in section 13.1).
- The `docs/product/acceptance-criteria.md` slice
  (`AC-RST-1` through `AC-RST-8`) is separate
  `product-owner` work already on the #517 stack (PR #525);
  the ADR-0003 partial-supersession record and any
  flow-detail refresh are separate `architect` work; the
  test strategy and run records are separate `qa-lead`
  work. This section traces to the issue-body acceptance
  only through the `AC-RST-n` ids above.
- The specified change is tier T2 (reader-visible UI
  across seven surfaces; no new subsystem, data-model, API,
  flow, copy, or refusal-semantics change). This section is
  its FR/NFR part. The remaining T2 minimum set — acceptance
  criteria, the UI contract above, traceability completion,
  and the gate verdict — belongs to `product-owner` /
  `architect` / `qa-lead` / `spec-reviewer`; no child
  implementation PR (#518–#524) opens until `SPEC-GATE
  PASS` on the re-pushed head.

## 14. Desk money and date display shape (Refs #565)

Requirements delta recording the #563 audit follow-up decision
(the `G-BK-2` and `G-FO-2` gaps): the Book quote and the Folio
board render money in the owner boards' VND shape and the
nightly quote lines in the desk date form, while every stored,
transmitted, and printed value stays exactly as today. The
change is display-only: no API, contract, validation,
stored-value, print, copy, or catalogue-key change. Scope and
done-conditions live with `product-owner` (issue #565 body and
its acceptance; the B3 quote-presentation resolution in
`docs/product/desk-ui-design-rollout.md` is the matching
`product-owner` slice); the T2 UI contract for these two
surfaces already exists in
`docs/product/desk-ui-pixel-faithful-restyle.md` sections
6.1–6.5 and is referenced, not reworded, here; guard mapping
lives with `qa-lead`. This section records only the
requirements delta the T2 spec gate requires: the decision with
rationale (section 14.1), the FR delta (section 14.3), and the
traceability inputs (section 14.5).

### 14.1 Decision: display-only VND shape, not display+API

The Book quote and the Folio board change presentation only.
The canonical money values stay in minor currency units and the
canonical dates stay ISO `YYYY-MM-DD` everywhere they are
stored, transmitted, or printed.

Rationale:

- The design gap is presentation-only. The owner boards draw
  VND as `1.800.000 đ`, `60.000 đ`, `960.000 đ`
  (`docs/design/Folio.dc.html:3`, `docs/design/Book.dc.html:3`),
  while the live screens rendered two-decimal figures with no
  suffix (`12.000,00` on the Folio lines and balance,
  `Đêm 2026-12-08: 1200.00` / `Tổng cộng: 2400.00` on the Book
  quote) as captured in the #563 audit evidence.
- The canonical forms are load-bearing across the stack. Every
  amount crosses the REST contracts in minor units
  (`priceMinor`, `amountMinor`, `balanceMinor`; `contracts/http/*.json`
  and `contracts/openapi.yaml`), the folio running balance and
  settlement gate key on them (`FR-BIL-1`, `FR-BIL-2`,
  `FR-BIL-3`, `FR-BIL-7`), day-close totals key on them
  (`FR-BIL-6`), and print documents must match the folio exactly
  (`FR-BIL-4`). A display+API change would ripple through
  services, validation messages, contracts, and consumers for a
  presentation need.
- The existing NFRs already point this way: `NFR-I18N-1`
  requires dates, numbers, and currency to follow the active
  locale rules, `NFR-TZ-1` requires the displayed date to match
  the hotel's local calendar day, and `FR-ADM-1` makes the
  hotel locale settings authoritative. Formatting in the view
  layer satisfies all three without touching values.
- VND has no subunit. An amount whose minor units leave a
  sub-dong remainder rounds to the nearest dong for display
  only (`1250` minor renders `13 đ`); the stored minor value
  never changes. The v1 fixtures used toy decimals, so the
  display and the stored value can differ by less than one dong
  on those fixtures alone.
- The EN equivalent is EN grouping with the same `đ` suffix
  (`1,800,000 đ`, `60,000 đ`). The `đ` is formatter output, not
  catalogue copy — `Intl` currency style would emit `₫`, not the
  design's `đ` — the same class as the locale date output in
  section 12, so no catalogue key lands and `NFR-DSK-1`
  coverage is untouched.
- The quote date form is a pure display mapping: the canonical
  night date stays ISO on the wire, and the nightly line renders
  the design desk form `dd/mm/yyyy` (`08/12/2026` for
  2026-12-08) in both desk locales, never a raw ISO string.

Affected surfaces and keys (the catalogue labels are unchanged
in both locales; only the formatted placeholder values change):

- Book quote nightly line — `desk.book.quote_night`
  (`messages/en.json:399`, `messages/vi.json` parity), whose
  `nightDate` and `amount` placeholders now carry the desk date
  form and the VND shape.
- Book quote total — `desk.book.quote_total`
  (`messages/en.json:400`), whose `amount` placeholder now
  carries the VND shape.
- Folio board — the charge lines, folded tax/fee parts, payment
  lines, due figure, and running-balance sentences
  (`desk.folio.folio_line`, `desk.folio.folio_balance`, and the
  posting status lines; `messages/en.json:467`–`:468`), whose
  `amount` and `balance` placeholders now carry the VND shape.

Out of the display change, kept on purpose: the Book booking
read-back sentence and the currency-less confirmation fallback
(plain decimal figures), the confirmation price when the server
supplies a currency code (existing currency-code render), the
printed documents (`PrintView`, `FR-BIL-4` and `FR-DSP-4`
hold), Stay check-out amounts, every request/response payload
and validation message, stored values, the e2e and shell
scripts, and the dom-diff allowlist patterns. Widening the VND
shape to those surfaces is a separate decision with its own
issue; two money shapes on the desk is a known, recorded
follow-up rather than an accepted end state.

### 14.2 Explicit no-change statements

- Every MVP requirement in sections 1 and 2 is unchanged by
  this change, and every item in sections 7 through 13 keeps
  its wording and target except the four money/date no-change
  bullets amended to point here (sections 8.1, 9.1, 10.1,
  13.1). The desk loop (book, check-in, charge, pay,
  check-out, print) behaves exactly as specified; only the two
  surfaces' money and quote-date presentation changes.
- Refusal semantics are unchanged: `FR-RTE-4`, `FR-CUS-1`, and
  `FR-BIL-7` refusals still fire on exactly the same
  conditions, and the sold-out and restriction quote refusals
  are untouched.
- `FR-BIL-1`, `FR-BIL-2`, `FR-BIL-3`, and `FR-BIL-7` hold:
  the folio still shows every charge and payment with the same
  amounts and the same running balance; only their display
  shape changes.
- `FR-BIL-4`, `FR-DSP-4`, and `NFR-RST-2` hold: print output
  is byte-for-byte unchanged and still matches the folio lines
  and balance exactly.
- `FR-ADM-1`, `NFR-TZ-1`, and `NFR-I18N-1` hold: the hotel
  locale settings govern grouping, the displayed quote date
  stays on the hotel's local calendar day derived from the
  canonical date, and no new catalogue keys land
  (`NFR-DSK-1` coverage untouched;
  `script/catalogue-coverage-check.sh` stays green).
- No data-dictionary entries: the change introduces no data
  entities or fields (`data-dictionary.md` unchanged) — the
  minor-unit amounts and ISO dates are already defined.
- No business rules: the change introduces no domain policy
  (`business-rules.md` unchanged); `BR-43` already holds the
  canonical-vs-display boundary.
- The section 4 traceability table and its coverage count are
  unchanged: this section adds no MVP capability, so the 40
  mapped capabilities stand. The handoff table below (section
  14.5) is separate and does not alter that count.

### 14.3 Presentation-scoped functional requirements

Ids use the `MNY` (money and date display) namespace. They
constrain presentation only: routes, APIs, refusal conditions,
values, copy, catalogue keys, and print output stay intact, and
no new screen or flow is specified here. Design values cite the
boards per the fact-schema provenance convention (each board
keeps its screen on one long line 2; the money examples cited
sit on `:3`).

FR-MNY-1 — Desk money display shape (VND, display-only).
Staff read every quote and folio amount in the design VND
shape, and the amount behind it never changes.
Given an amount held in minor currency units; when the Book
quote nightly line or total, or the Folio board charge line,
folded tax/fee part, payment line, due figure, or running
balance renders it; then the shown amount uses the active
locale's grouping with no decimals and the `đ` suffix — VI
`1.800.000 đ`, `60.000 đ`, `960.000 đ` and EN `1,800,000 đ`,
`60,000 đ` — and never a two-decimal figure
(`docs/design/Folio.dc.html:3`, `docs/design/Book.dc.html:3`).
Given an amount whose minor units leave a sub-dong remainder;
when it renders; then only the display rounds to the nearest
dong and the stored and transmitted minor value is unchanged.
Given the same render; when the screen calls any API; then
every amount still travels in minor units in every request and
response, and no consumer parses the displayed string
(`FR-BIL-1`, `FR-BIL-3` hold).

FR-MNY-2 — Desk quote date form (display-only).
Staff read quote dates as desk dates, never raw ISO strings.
Given a quote night whose canonical date is `YYYY-MM-DD`; when
the Book quote renders that nightly line; then the shown date
is `dd/mm/yyyy` in both desk locales (for 2026-12-08:
`08/12/2026`) and never the raw ISO string. Given an
unparseable date ref; when the line renders; then the screen
falls back to the canonical value it received instead of
failing or blanking the line. Given the same render; when the
screen sends the quote or confirm request; then every date
field stays ISO `YYYY-MM-DD` (`FR-RES-1` holds).

### 14.4 Non-functional requirements delta: no-change statement

No new NFR is added by this change. The existing NFRs cover the
display shape as stated:

- Locale rules (`NFR-I18N-1` holds): grouping follows the
  active locale, the VI shape above is primary, and the EN
  shape is the fallback-locale equivalent; the `đ` suffix is
  formatter output, so the catalogue key set stays at parity
  with zero new keys.
- Timezone rendering (`NFR-TZ-1` holds): the desk date derives
  from the canonical date on the hotel's local calendar day and
  never shifts a night across midnight.
- Catalogue coverage (`NFR-DSK-1` holds): no new strings land,
  `script/catalogue-coverage-check.sh` stays green, and the
  configured hotel name rule is untouched.
- Print isolation (`NFR-RST-2` holds): the shape is a screen
  formatter only; printed documents keep their current render.

### 14.5 Traceability handoff for `qa-lead`

No new MVP capability is added, so each row traces to the #565
issue-body acceptance, `AC-DSK-5`, and the #563 audit gaps
`G-BK-2` / `G-FO-2`. Existing guards are named `file:line`;
where a guard was created or extended by the #565 change, the
row says so and the row must stay green from now on.

| Item | Guard (on disk; the #565 change created or extended it) | Handoff note for `qa-lead` |
|---|---|---|
| FR-MNY-1 money shape | Formatter pins `app/src/i18n/index.test.ts:177` (VI `1.800.000 đ` / `960.000 đ` / `0 đ`, EN `1,800,000 đ` / `60,000 đ`) and `:187` (sub-dong display rounding `1250` → `13 đ`, `1240` → `12 đ`); view pins `app/src/views/FolioView.test.ts:192` (tax/fee parts and `107 đ`), `:200` (payment `30 đ`, never `-30 đ`), `:204` and `:543` (balance `77 đ` in both locales), `:556` (EN grouping `18,000 đ`), `:567` and `:571` (VI `18.077 đ` / `18.000 đ`); e2e pin `app/e2e/folio.spec.ts:113` (`625 đ` balance over a `62500`-minor API value) | Both locales must render the design shape with no decimals and the `đ` suffix; the API minor-unit value in the e2e assertion is the value-unchanged evidence |
| FR-MNY-2 quote date form | Formatter pins `app/src/i18n/index.test.ts:195` (`08/12/2026` and `01/11/2026`, unchanged by a locale switch) and `:203` (canonical fallback for empty, timestamp, and rollover input); view pin `app/src/views/BookView.test.ts:395` — `:407`–`:413` assert `01/11/2026` / `02/11/2026`, reject `2026-11-01` and `100.00`, and assert `220 đ`, and `:420`–`:422` assert the VI re-render; e2e pin `app/e2e/book.spec.ts:59` (nightly rows match `dd/mm/yyyy` and contain no `YYYY-MM-DD`), `:61` (`2,400 đ` total) | A raw ISO string or a two-decimal figure on a nightly line is a failure; the canonical-fallback row keeps the line usable instead of blanking it |
| Values and payloads unchanged | Request/response pins the #565 change keeps green: quote/confirm fixtures and bodies `app/src/views/BookView.test.ts:82` (`QuotePrice`), `:428` (confirm with frozen price basis), folio postings `app/src/views/FolioView.test.ts:224` (room charge with idempotency key and re-read), `:255` (card payment with idempotency key and re-read); contract guards `contracts/http/*.json` (minor-unit integer amounts, `format: date`) | Any red here means the boundary leaked: the change touches display assertions only, never payload, contract, or validation behaviour |
| Existing edge guards | `app/src/views/desk-edge-guards.test.ts:500` (QA-EDGE-2 negative-amount refusal with the `77 đ` balance line), `:1289` (QA-EDGE-12 mid-flow locale switch, quote value survives) | Both stay green; a locale switch re-renders the shape without a new quote read (`AC-DSK-8` holds) |
| #563 evidence refresh | `docs/testing/evidence/563/README.md:57` (Book image, `G-BK-2`) and `:58` (Folio image, `G-FO-2`), both refreshed in the same change per the record's same-change rule | The side-by-side images must show the fixed renders; a later desk change that alters these two screens owes the same refresh |

### 14.6 Explicitly not specified here (plus gate dependencies)

- No new screens or flows; the Book quote rows and the Folio
  amount lines are the complete surface. No backend, API,
  contract, schema, validation, error-code, copy, or
  catalogue-key change. No new design tokens or component
  choices (design lives with `architect`; the surfaces' tokens
  are already in `app/src/theme/tokens.ts`).
- No touched flow changes behaviour — formatting is a pure
  presentation mapping of already-loaded values — so no new
  per-flow implementation diagram ships here; the existing
  load, empty, and error states (`FR-DSP-3` holds) cover the
  failure paths.
- UI contract: the T2 UI contract for the seven surfaces
  already exists in
  `docs/product/desk-ui-pixel-faithful-restyle.md` sections
  6.1–6.5 (layout shell and navigation scope, component
  mapping, token scope, plain-words states, print rules) and
  covers these two surfaces, so no new UI contract section is
  owed and this section does not reword absent UI expectations
  (per the UI contract gap rule, the contract exists and is
  referenced, not missing). The #565 quote-presentation
  resolution (B3 labels and empty-vs-quoted wording) is the
  `product-owner` slice on `docs/product/*`; labels stay
  unchanged here.
- The specified change is tier T2 (reader-visible UI, values
  unchanged). This section is its FR/NFR part. The remaining
  T2 minimum set — acceptance criteria, the UI contract
  reference above, traceability completion, and the gate
  verdict — belongs to `product-owner` / `qa-lead` /
  `spec-reviewer`; the implementation PR opens only on
  `SPEC-GATE PASS`.
- The `docs/product/acceptance-criteria.md` slice for this
  change is separate `product-owner` work; the test strategy
  and run records are separate `qa-lead` work. This section
  traces to the issue-body acceptance only through the
  decision and `FR-MNY-1` / `FR-MNY-2` above.

## 15. Folio open-folio guest and room context (Refs #568)

Requirements delta recording the #568 fix: the Folio charges
card titles with the open folio's guest and room (the design
board reads `Khoản phí · Lê Minh · P.201`,
`docs/design/Folio.dc.html:3`), composed at the desk from the
stay the folio belongs to through the existing `GetStay` /
`GetGuest` reads plus the room-state read the desk already
uses. The change adds client-side reads only: no new endpoint,
contract, schema, validation, stored value, print, or
refusal-semantics change, and one catalogue key. Scope and
done-conditions live with `product-owner` (`AC-DSK-14`,
`docs/product/desk-ui-design-rollout.md` section 6.9, and
D-17); the T2 UI contract for the surface is the section 6.9
UI-contract delta over the restyle spec, referenced not
reworded here; guard mapping lives with `qa-lead` and the
per-flow diagram with the `architect`. This section records
only the requirements delta the T2 spec gate requires: the
decision with rationale (section 15.1), the explicit FR
no-change statement (section 15.2), the NFR delta (section
15.3), and the traceability inputs (section 15.4).

### 15.1 Decision: no new FR — the existing reads carry the context

The open-folio title composes three values the requirements
already name, so no new functional requirement lands:

- The folio is `FR-BIL-1`: opening a stay's folio shows its
  charges, payments, and running balance. The title context
  hangs off that same open, not a new capability.
- The guest name is `FR-GST-1`: the guest profile already
  carries the guest's details, and `GetGuest` is that read.
- The room number is `FR-RMS-1`: room inventory already shows
  every room with its live state, and `ListRoomsByState` is
  that read.

Rationale:

- No new capability is added. The change reuses three
  already-specified read operations
  (`app/src/views/FolioView.vue:599-615`) and renders their
  values in an existing card title; every write, balance,
  settlement, and print path is untouched.
- The behaviour is a presentation composition of existing
  reads, so the binding condition is `AC-DSK-14`
  (`product-owner`) rather than a new FR id; the FRs above
  already state those reads' contracts and outcomes.
- The raw identifiers stay non-visible: the title never shows
  a stay, folio, guest, or room UUID (the #372 owner
  amendment), and the `Stay ID` / `Folio ID` entries stay in
  the existing reference disclosure
  (`app/src/views/FolioView.vue:783-786`).
- One new catalogue key `desk.folio.charges_context` ships
  with the `{heading} · {guest} · {room}` shape in both
  locales (`messages/en.json:467`, `messages/vi.json:467`),
  and the existing fallback halves are reused
  (`messages/en.json:354-357`), so `NFR-I18N-1` and
  `NFR-DSK-1` coverage hold.

### 15.2 Explicit no-change statements

- Every MVP requirement in sections 1 and 2 is unchanged by
  this change, and every item in sections 7 through 14 keeps
  its wording and target. The desk loop (book, check-in,
  charge, pay, check-out, print) behaves exactly as
  specified; only the Folio charges-card title changes.
- `FR-BIL-1` holds: one folio per stay, every charge and
  payment, the same running balance. The title context is a
  read-only companion, not a second folio view and not a new
  balance source.
- `FR-GST-1` holds: the guest profile keeps its details and
  stay links; the title reads the stay guest's full name
  only, and a refused guest read never leaks a guest ID.
- `FR-RMS-1` holds: every room still appears once with its
  live state; the title reads the room number from the same
  inventory lanes and never shows the room ID.
- Refusal semantics are unchanged: `FR-RTE-4`, `FR-CUS-1`,
  and `FR-BIL-7` fire on exactly the same conditions, and
  the new context reads are best effort — a refused stay
  read keeps the plain title instead of surfacing an error.
- `FR-BIL-4` and `FR-DSP-4` hold: invoice and receipt print
  output is unchanged; the title composition never reaches
  print.
- One new catalogue key lands
  (`desk.folio.charges_context`, both locales) and the
  existing fallback halves (`desk.today.unknown_guest`,
  `desk.today.room_unknown`) are reused; no other copy
  changes.
- No data-dictionary entries: the change introduces no data
  entity or field (`data-dictionary.md` unchanged); stay,
  guest, and room identifiers already exist and are only
  read.
- No business rules: no domain policy changes
  (`business-rules.md` unchanged); `BR-43` already holds the
  canonical-vs-display boundary.
- The section 4 traceability table and its coverage count
  are unchanged: this section adds no MVP capability, so the
  mapped capabilities stand. The handoff table below (section
  15.4) is separate and does not alter that count.

### 15.3 Non-functional requirements delta: no-change statement

No new NFR is added. The existing NFRs cover the change:

- Desk response (`NFR-PERF-1` holds): resolving the context
  adds three to seven client-side reads per folio open — one
  `GetStay`, one `GetGuest`, and one to five
  `ListRoomsByState` lane reads — on top of the existing
  `GetFolioBalance` (`app/src/views/FolioView.vue:812-819`).
  The Folio screen's two-second target still applies, and
  the reads are sequential and best effort (the section 6.9
  request-count note records the accepted desk-local cost; a
  composed server read stays a separate decision).
- Internationalisation (`NFR-I18N-1` holds): the title and
  both fallback halves resolve through `t()`, VI is primary
  (`Khoản phí · Lê Minh · P.201`) and EN the fallback
  (`Charges · Lê Minh · Room 201`), and the one new key keeps
  its placeholders in both locales.
- Catalogue coverage (`NFR-DSK-1` holds): the new key ships
  in `messages/en.json` and `messages/vi.json` with the
  runtime mirrors byte-identical, so
  `script/catalogue-coverage-check.sh` stays green.
- Print isolation (`NFR-DSK-2` holds): the composition is
  screen-only; the print views keep their current render.
- Audit trail (`NFR-AUD-1` holds): the context is a read of
  existing records; no write, no state change, and no new
  audit event.

### 15.4 Traceability handoff for `qa-lead`

No new MVP capability is added, so each row traces to the
#568 issue-body acceptance, `AC-DSK-14`, and rollout spec
section 6.9. Guards the #568 change created or extended are
named `file:line`; they must stay green from now on.

| Item | Guard (on disk; the #568 change created or extended it) | Handoff note for `qa-lead` |
|---|---|---|
| FR-BIL-1 title context (open folio names guest and room) | `app/src/views/FolioView.test.ts:682` (EN title `Charges · Lê Minh · Room 201`), `:714-723` (VI title `Khoản phí · Lê Minh · P.201`), `:613` (the charges title resolves through `GetStay` / `GetGuest` / `ListRoomsByState` and the new key); view `app/src/views/FolioView.vue:752-768`, `:81` | Both locales must render `heading · guest · room` like the board; the plain title stands until the context resolves |
| FR-GST-1 guest half | `app/src/views/FolioView.test.ts:698` (`GetGuest` is issued), `:655-658` (the guest read carries the stay's `guestId`); view `app/src/views/FolioView.vue:565-574`, `:612` | The guest name comes from the stay's guest; an unresolved half takes `desk.today.unknown_guest`, never a guest ID |
| FR-RMS-1 room half | `app/src/views/FolioView.test.ts:698-704` (one `ListRoomsByState` call, the `occupied` lane), `:659-667` (the room row matches `roomId`); view `app/src/views/FolioView.vue:576-591`, `:549`, `:613` | The room number comes from the same inventory lanes the desk board uses; an unresolved half takes `desk.today.room_unknown`, never a room ID |
| #372 raw-ID rule (no UUID by default) | `app/src/views/FolioView.test.ts:708-712` (the title and the balance line name no stay, folio, guest, or room ID); reference disclosure `app/src/views/FolioView.vue:783-786` | The title and balance line never show a record ID; the `Stay ID` / `Folio ID` entries stay behind the existing disclosure |
| Clear on stay-ID change plus the stale-read token | `app/src/views/FolioView.test.ts:726-738` (the context clears and the title returns to `Charges` when the typed stay ID changes), `:742-766` (a slow earlier stay read never paints); view `app/src/views/FolioView.vue:795-801`, `:812-819` | A previous folio's context must never paint over a newer stay; re-reads after a post or payment keep the title steady |
| Best-effort refusal | `app/src/views/FolioView.test.ts:769-788` (a refused stay read keeps the plain `Charges` title); view `app/src/views/FolioView.vue:599-615` | A refused read keeps the plain title and a signed-out response still reaches the one 401 gate; no error or technical code appears in the title |
| Browser Folio flow | `app/e2e/folio.spec.ts:121-128` (the browser title names the seeded guest and `Room <number>` and contains no raw stay ID) | Authoritative run in the `browser-e2e` CI job against the lab |
| Catalogue | `messages/en.json:467`, `messages/vi.json:467` (`desk.folio.charges_context`), `messages/en.json:354-357` (fallback halves reused); `script/catalogue-coverage-check.sh` | One new key in both locales with placeholders intact; the runtime mirrors stay byte-identical |
| #563 evidence refresh | `docs/testing/evidence/563/README.md:69` and `:91` (the Folio image is refreshed for #568 and the title reads `Khoản phí · Lê Minh · P.201`) | The side-by-side image must show the fixed title; a later change that alters this screen owes the same refresh |

### 15.5 Explicitly not specified here (plus gate dependencies)

- No new screens or flows; the charges-card `h3` title is the
  complete surface. No backend, API, contract, schema,
  payload, validation, error-code, or print change; the three
  read operations already exist.
- No new design tokens or component choices (design lives
  with `architect`): the title keeps the card-heading token
  and the existing `Card` title slot.
- UI contract: the T2 UI-contract delta already exists in
  `docs/product/desk-ui-design-rollout.md` section 6.9
  (layout and navigation scope, component mapping, token
  scope, plain-words states, print rules) and is referenced,
  not reworded, here, so no UI contract is missing.
- The touched flow is the folio open, whose write behaviour
  is unchanged; the per-flow implementation diagram for the
  new read chain is the `architect` slice, and this section
  does not restate it.
- The specified change is tier T2 (reader-visible UI, values
  and contracts unchanged). This section is its FR/NFR part;
  the remaining T2 minimum set — acceptance criteria, the UI
  contract reference above, traceability completion, the
  per-flow diagram, and the `SPEC-GATE PASS` verdict —
  belongs to `product-owner` / `architect` / `qa-lead` /
  `spec-reviewer`.
- The `docs/product/acceptance-criteria.md` slice for this
  change is separate `product-owner` work; the test strategy
  and run records are separate `qa-lead` work.

## 16. Book app-localized date pickers (Refs #581)

Requirements delta recording the #581 change: the Book arrival
and departure fields become the PrimeVue `DatePicker`, localized
from the app locale (VI `dd/mm/yyyy`, EN `mm/dd/yyyy`) and never
from the browser UI language, while the quote and booking payloads
keep the canonical ISO `yyyy-mm-dd`. This is a behaviour change,
not a display-only one — the control, its typed/parsed form, the
invalid-entry path, and an app-level PrimeVue locale bridge are
specified here. Scope and done-conditions live with
`product-owner` (issue #581 body and its acceptance); the T2 UI
contract for the surface is `product-owner` work and is called out
as missing in section 16.6; the per-flow implementation diagram is
the `architect` slice (the implementation PR refreshes LLD section
12.5 edge A); guard mapping lives with `qa-lead`. This section
records only the requirements delta the T2 spec gate requires: the
decision with rationale (section 16.1), the explicit no-change
statements (section 16.2), the FR delta (section 16.3), the NFR
delta (section 16.4), and the traceability inputs (section 16.5).
No `docs/README.md` row flips: `requirements/mvp-requirements.md`
is already `active`.

### 16.1 Decision: app-localized picker, ISO payload unchanged

The owner decided the control (issue #581, 2026-11-09): the Book
date fields use the PrimeVue `DatePicker` and follow the app
locale, because the native `<input type="date">` control rendered
in the browser UI language (Chromium ignores the page `lang`),
which is why it was removed in #566. The two text fields come back
as one picker each, with the app locale authoritative:

- The app locale is the only locale input: `localeTag` /
  `catalogueLocale()` feed `primeVueDateFormat` and the generated
  calendar wording (`app/src/i18n/primevueLocale.ts:51`, `:55`),
  and `installPrimeVueLocale` mirrors the active tag into the shared
  PrimeVue config once from `app/src/main.ts:22`. Nothing reads
  `navigator.language` or the `<html lang>` attribute.
- The field text, the typed/parsed form, and the opened calendar
  use that one table: VI reads `dd/mm/yyyy` with `Tháng 12 2026` /
  `T2`…`CN`, EN reads `mm/dd/yyyy` with `December 2026` / `S`…`S`
  (evidence pair `docs/testing/evidence/563/side-by-side-Book-vi.png`
  under an `en-US` browser and `side-by-side-Book-en.png` under a
  `vi-VN` browser).
- The canonical payload contract holds: the picker models a local
  calendar `Date`, the writable computeds are the only bridge
  (`app/src/views/BookView.vue:527-545`), and they convert through
  `dateFromCanonical` / `canonicalFromDate`
  (`app/src/i18n/index.ts:261`, `:265`), so `arrivalDate` /
  `departureDate` stay ISO and every `QuotePrice`,
  `CheckRoomTypeSellability`, and `CreateReservation` payload keeps
  `yyyy-mm-dd`.
- The existing quote path is preserved: a real calendar-day change
  runs `onStayInput` (`app/src/views/BookView.vue:653`) exactly like
  the typed change did, and a locale switch only re-renders the
  same day.
- The design-facts gate needs no schema change: schema v1's `text`
  kind describes the picker's inner input, so the decided excerpt
  keeps `kind: 'text'` and pins the locale-shaped placeholder
  (`app/e2e/design-facts.ts:347-350`). The issue's conditional
  "route a schema change through `architect`" is therefore not
  triggered.

Affected surfaces and keys:

- Book arrival/departure fields, `app/src/views/BookView.vue:153-192`
  (`book-arrival-date` / `book-departure-date`, now on the picker's
  inner input).
- One new visible catalogue key `desk.book.date_placeholder`
  (`messages/en.json:399` = `mm/dd/yyyy`, `messages/vi.json:399` =
  `dd/mm/yyyy`) plus the eight byte-identical runtime mirrors under
  `services/*`; the field labels reuse `desk.book.arrival` and
  `desk.book.departure`.
- Calendar month and weekday wording is generated from `Intl` for
  the app locale, not hand-copied catalogue keys
  (`app/src/i18n/primevueLocale.ts:34-45`, pinned by
  `app/src/i18n/primevueLocale.test.ts:25`).
- The Book pair in `docs/testing/evidence/563/README.md` and the
  opened-calendar images, refreshed in the same change; the #563
  audit comment records the same mechanism and the deliberate board
  divergence (the board draws text fields; the picker adds the
  calendar affordance).

Out of the change, kept on purpose: every other date surface
(business-date header, quote/Folio desk dates, Stay/Folio fields),
the quote's `dd/mm/yyyy` nightly-line form (`FR-MNY-2`), print
output, stored values, and every API and contract shape.

### 16.2 Explicit no-change statements

- Every MVP requirement in sections 1 and 2 is unchanged by this
  change, and every item in sections 7 through 15 keeps its wording
  and target. The desk loop (book, check-in, charge, pay,
  check-out, print) behaves exactly as specified; only how the two
  Book date fields are entered and shown changes.
- `FR-RES-1`, `FR-RES-4`, and the rest of section 1.1 hold: a
  quote still resolves the requested dates, room type, guest, and
  price basis, and a walk-in booking still creates the reservation
  as specified.
- Refusal semantics are unchanged: `FR-RTE-4`, `FR-CUS-1`, and
  `FR-BIL-7` still fire on exactly the same conditions, and the
  sold-out and restriction quote refusals are untouched.
- `FR-MNY-2` holds: quote nightly lines still render the desk
  `dd/mm/yyyy` form in both locales, never a raw ISO string.
- `FR-RST-3` and the Book layout requirements hold: the
  two-column Book screen, its card structure, hooks, and copy stay
  as today; only the control inside the two date labels changes.
- `FR-ADM-1`, `NFR-TZ-1`, and `NFR-I18N-1` hold: the app locale
  (the hotel locale settings' app-side expression) governs the field
  form, and every payload date stays the canonical ISO value on the
  hotel's local calendar day.
- `NFR-DSK-1` coverage holds: exactly one visible key lands in both
  catalogues with placeholder parity, and
  `script/catalogue-coverage-check.sh` stays green.
- No data-dictionary entries and no business rules: the change
  introduces no new entity or field and no domain policy
  (`data-dictionary.md` and `business-rules.md` unchanged);
  `BR-43` already holds the canonical-vs-display boundary, and the
  reservation dates remain the fields section 1 of the data
  dictionary defines.
- The section 4 traceability table and its coverage count are
  unchanged: this section adds no MVP capability. The handoff table
  below (section 16.5) is separate and does not alter that count.

### 16.3 Behaviour-scoped functional requirements

Ids use the `BDP` (Book date picker) namespace, continuing the
slice-scoped pattern of sections 10 through 15. They constrain the
two Book date fields only.

FR-BDP-1 — Book date fields follow the app locale, not the browser.
Staff enter and read the Book arrival and departure dates in the
form of the app locale, whatever the browser UI language is.
Given the app locale is VI and the browser UI language is anything
else; when the Book arrival or departure field renders, or staff
open its calendar; then the field text, typed/parsed form, and
placeholder read `dd/mm/yyyy` and the calendar month and weekday
wording is VI (`Tháng 12 2026`, `T2`…`CN`). Given the app locale is
EN; then the same surface reads `mm/dd/yyyy` with `December 2026`
and `S`…`S`. Given a field holds a selected day; when the VI/EN
toggle changes the app locale; then both fields re-render that same
calendar day in the new form without losing or shifting it and
without clearing the quote. Given either render; then the form is
derived only from the app locale and never from `navigator.language`
or the `<html lang>` attribute.

FR-BDP-2 — A chosen day submits the canonical ISO date and
re-renders the quote.
Staff choose a day either from the calendar overlay or by typing a
complete desk-form date, and the payload still receives ISO.
Given staff select a day in the calendar overlay or type a complete
desk-form date; when the value commits; then `arrivalDate` /
`departureDate` hold that day as `yyyy-mm-dd`, and the
`QuotePrice`, `CheckRoomTypeSellability`, and `CreateReservation`
requests carry that ISO value (for a day shown as `15/11/2026` in
VI or `11/15/2026` in EN: `2026-11-15`). Given a committed real
calendar-day change; then the quote clears and re-renders through
the existing `onStayInput` path exactly as a typed change did.
Given only a locale switch; then no quote read fires, the quote
stays as it was, and the entered day survives (AC-DSK-8 holds).

FR-BDP-3 — Malformed or incomplete entry never becomes a payload
date.
Given an impossible, rolled-over, incomplete, or non-date textual
entry (`02/31/2026`, `31/02/2026`, partial text, a raw ISO string);
when it is committed or the field loses focus; then the canonical
value stays empty or the last valid day, the picker display reverts
or clears, and no quote or confirm request carries a malformed date.
Given a blank field; then the canonical value stays empty and the
existing submission validation decides the request, so the picker
never invents a date.

### 16.4 Non-functional requirements delta: no-change statement

No new NFR is added. The existing NFRs cover the change:

- Internationalisation and catalogue coverage (`NFR-I18N-1` and
  `NFR-DSK-1` hold): the visible field copy is the existing label
  keys plus one new placeholder key shipped in both catalogues and
  all eight mirrors; the calendar's month and weekday names are
  `Intl` output for the active app locale, so they are not a second
  catalogue and `script/catalogue-coverage-check.sh` stays green.
- Timezone correctness (`NFR-TZ-1` holds): the model `Date` is
  built from the canonical day in local time and converted back the
  same way, so the hotel's calendar day never shifts across a
  timezone boundary, and impossible days are rejected
  (`app/src/i18n/index.ts:261-271`).
- Desk response (`NFR-PERF-1` holds): the picker adds no network
  read; a quote read fires only on a real calendar-day change.
- Print isolation (`NFR-DSK-2` and `NFR-RST-2` hold): the control
  is screen-only; printed documents keep their current render.
- Accessibility boundary (recorded gap, not a new NFR): the
  field's visible copy is catalogue-owned, while the calendar
  overlay's screen-reader strings (`chooseDate`, `prevMonth`,
  `nextMonth`, `today`, `clear`) stay PrimeVue's English defaults
  in both app locales; the boundary is recorded at
  `app/src/i18n/primevueLocale.ts:17-23` and in the evidence
  README. No guard asserts those strings today; mapping them needs
  catalogue keys of their own and is the #581 follow-up, outside
  this change's visible-copy scope.

### 16.5 Traceability handoff for `qa-lead`

Each row traces to the #581 issue-body acceptance and to this
section's FRs. Guards the #581 change created or extended are named
`file:line`, must stay green from now on, and need one new row in
`docs/testing/desk-ui-rollout-test-traceability.md` (`qa-lead`).

| Item | Guard (on disk; the #581 change created or extended it) | Handoff note for `qa-lead` |
|---|---|---|
| FR-BDP-1 app-locale form and switch | `app/src/i18n/primevueLocale.test.ts:18` (format table `dd/mm/yy` / `mm/dd/yy`), `:25` (generated `Tháng 1` / `January`, `CN` / `S`), `:39` (app-level install and locale switch); `app/src/views/BookView.test.ts:468` (placeholder `mm/dd/yyyy` → `dd/mm/yyyy` and values `11/01/2026` → `01/11/2026` on a switch); evidence pair run under the opposite browser locale | Both app locales must render the locale form under the opposite browser UI locale (`en-US` for VI, `vi-VN` for EN); a browser-locale-driven field is a failure |
| FR-BDP-2 ISO payload and quote path | `app/src/views/BookView.test.ts:506` (a calendar-overlay day click sets `arrivalDate === '2026-11-15'` and the `QuotePrice` body carries `2026-11-15` / `2026-11-05`), `:429` (typed desk form and the ISO quote body; a locale switch keeps the quote); bridge `app/src/views/BookView.vue:527-545`, `:653`; helpers `app/src/i18n/index.ts:261`, `:265` | The clicked or typed day must reach the payload as ISO and run `onStayInput`; a locale switch must not clear the quote or fire a read |
| FR-BDP-3 malformed entry | `app/src/views/BookView.test.ts:485-486` (`02/31/2026` leaves `arrivalDate === ''`); `app/src/i18n/index.test.ts:248` (rollovers, impossible days, and non-date text parse to `''`) | Any malformed or partial entry must leave the canonical ref empty or unchanged; a shifted day is a failure |
| Design-facts gate | `app/e2e/design-facts.ts:347-350` (decided `text` kind plus the locale-shaped `dd/mm/yyyy` placeholders in the gate locale); `app/e2e/design-facts.spec.ts` green | Schema v1 needs no new kind and no `architect` schema route; the gate must stay green against the updated excerpt |
| Existing Book suites | `app/src/views/BookView.test.ts:429`; `app/e2e/book.spec.ts:43-44` (typed desk form through the existing `getByTestId` path) and the quote/confirm payload pins in the same suites | Keep both on their current path; changes only with a stated rationale |
| Catalogue parity | `messages/en.json:399`, `messages/vi.json:399` (`desk.book.date_placeholder`) and the eight `services/*` mirrors; `script/catalogue-coverage-check.sh` | One new key in both locales with placeholder parity; the mirrors stay byte-identical |
| #563 evidence refresh | `docs/testing/evidence/563/README.md` Book pair plus `book-datepicker-vi.png` / `book-datepicker-en.png`; the #563 audit comment's `G-BK-1` row | The living record must name the DatePicker mechanism and the deliberate board divergence in the same change |
| Missing guard (calendar a11y strings) | Missing — no guard asserts localized overlay labels (`Choose date`, `Previous month`, …); the boundary is recorded at `app/src/i18n/primevueLocale.ts:17-23` and in the evidence README | The follow-up issue adds the catalogue keys and a guard; this change deliberately leaves them English |

### 16.6 Explicitly not specified here (plus gate dependencies)

- No new screens or flows; the two Book date fields are the
  complete surface. No backend, API, contract, schema,
  validation-message, error-code, stored-value, or print change,
  and no new dependency (PrimeVue `4.5.5` is already used).
- No new design tokens or component choices beyond the
  owner-decided DatePicker; the field keeps its existing grid cell
  and the stock control styling.
- UI contract gap (per the UI contract gap rule, stated not worded
  around): this T2 reader-visible change needs a UI contract
  section — layout and navigation scope, component mapping for the
  picker, design-token scope, plain-word states (blank,
  typed-invalid, selected), and print rules. Owner:
  `product-owner` as part of acceptance criteria, with `architect`
  input on technical layout. It is not written here; expected home
  is the Book resolution in
  `docs/product/desk-ui-design-rollout.md` (section 6.x delta) or
  the #581 acceptance slice in
  `docs/product/acceptance-criteria.md`. No UI contract =
  `SPEC-GATE FAIL`; the implementation PR is held at the gate until
  the contract exists and `spec-reviewer` posts PASS.
- Per-flow implementation diagram: the touched flow is the Book
  quote, and its happy-path plus failure/rollback path diagram is
  the `architect` slice; the implementation PR refreshes LLD
  section 12.5 edge A for the DatePicker mechanism and the moved
  anchors. This section does not restate the diagram.
- The specified change is tier T2 (reader-visible UI, new input
  mechanism, payload values unchanged). This section is its FR/NFR
  part. The remaining T2 minimum set — acceptance criteria, the UI
  contract above, traceability completion (including the new
  rollout traceability row), and the `SPEC-GATE PASS` verdict —
  belongs to `product-owner` / `architect` / `qa-lead` /
  `spec-reviewer`.
- The `docs/product/acceptance-criteria.md` slice for this change
  is separate `product-owner` work; the test strategy and run
  records are separate `qa-lead` work.

## 17. Desk list-backed stay picker (Refs #582)

Requirements delta for the #582 change: the Folio and Print
open-folio steps lead with a select of the business date's in-house
stays (`ListArrivalsDepartures`, room numbers through
`ListRoomsByState`), while the stay-ID text field stays visible and
working as the manual fallback. Identifiers, payloads, validation,
print output, and refusal semantics are unchanged. This section
records only the T2 spec-gate requirements delta: the decision
(section 17.1), the explicit no-change statements (section 17.2),
the FR delta (section 17.3), the NFR statement (section 17.4), and
the traceability handoff (section 17.5). No `docs/README.md` row
flips: `requirements/mvp-requirements.md` is already `active`.

### 17.1 Decision: list first, manual entry as the fallback

The owner request of 2026-11-09 (issue #582) is that desk staff stop
typing refs, IDs, and codes where a list API already exists. The two
open-folio steps are the only desk surfaces where such a field has a
list API:

- Folio and Print both open a folio by stay ID. The business date's
  in-house stays already come from `ListArrivalsDepartures`
  (`contracts/http/ListArrivalsDepartures.json`: `businessDate` in,
  `inHouse` rows with `stayId` / `guestId` / `roomId` out), and
  `ListRoomsByState` (`contracts/http/ListRoomsByState.json`) turns
  each room UUID into the human number. No new endpoint, contract,
  schema, or backend change.
- The select is the primary control, labelled `guest · room` so
  staff recognise the stay; the existing stay-ID text field stays
  visible below it. The two controls are mutually exclusive — picking
  or typing clears the other — so the open call sends exactly one
  identifier, the same value typed entry always sent.
- The list covers only the business date's arrivals/in-house/
  departures, so manual entry must stay reachable for any other
  stay. A failed or empty list read shows a plain catalogue notice
  and leaves manual entry working.
- The audit found no other desk ref/ID/code text input with a list
  API. The booking-reference field on Print keeps manual entry
  (no list API), the Onboarding room-creation field keeps manual
  entry (no room list exists during first-run setup), and room
  numbers that refer to an existing room already use the Stay
  panel's room select. Issue #582 records the audit result.

Affected surfaces and keys:

- `app/src/views/FolioView.vue` (`folio-stay-select`,
  `folio-stay-id`, `folio-stay-list-notice`) and
  `app/src/views/PrintView.vue` (`print-stay-select`,
  `print-stay-id`, `print-stay-list-notice`).
- Shared helper `app/src/stay-options.ts` (business date, in-house
  rows, guest names, occupied-room numbers).
- Four new visible catalogue keys (`desk.stay.pick_stay_label`,
  `desk.stay.pick_stay_prompt`, `desk.stay.stay_list_empty`,
  `desk.stay.stay_list_failed`) in both locales and the eight
  byte-identical runtime mirrors; option text reuses the existing
  `desk.today.*` keys and the manual labels reuse
  `desk.folio.stay_id` / `desk.print.stay_id`.
- The Folio VI + EN evidence pairs in
  `docs/testing/evidence/563/README.md`, refreshed in the same
  change; the design-facts Folio decided inputs now lead with the
  select and keep the text field.

### 17.2 Explicit no-change statements

- Every MVP requirement in sections 1 and 2 keeps its wording and
  target. The desk loop (book, check-in, charge, pay, check-out,
  print) behaves exactly as specified; only how the open-folio step
  offers the stay identifier changes.
- Refusal semantics are unchanged: `FR-RTE-4`, `FR-CUS-1`, and
  `FR-BIL-7` fire on exactly the same conditions, and the existing
  unknown-folio, unknown-item, bad-method, unknown-payment, and
  unknown-reference wordings stand.
- Print output is unchanged (`FR-BIL-4`, `FR-DSP-4`); the picker
  never reaches a printed document.
- No data-dictionary entries and no business rules: the change
  introduces no new entity or field and no domain policy. The
  canonical identifier stays the stay UUID on the wire.
- The section 4 traceability table and its coverage count are
  unchanged: this section adds no MVP capability. The handoff table
  in section 17.5 is separate.

### 17.3 Behaviour-scoped functional requirements

Ids use the `LSP` (list-backed stay picker) namespace, continuing the
slice-scoped pattern of sections 10 through 16. They constrain the
Folio and Print open steps only.

FR-LSP-1 — The open-folio step offers the business date's in-house
stays as a select.
Given the desk business date and one or more in-house stays; when
staff open the Folio or Print screen; then the open step shows a
select whose options are that date's in-house stays from
`ListArrivalsDepartures`, each labelled with the guest name and the
human room number resolved through `ListRoomsByState`, and no option
label shows a raw record UUID. Given staff pick an option; then the
picked `stayId` is the value the open request sends, unchanged.

FR-LSP-2 — Manual stay-ID entry stays reachable and equivalent.
Given a stay that is not in the business date's in-house list (or a
list that is empty or failed to load); when staff type a stay ID;
then the text field accepts it, a plain catalogue notice explains
the empty or failed list (`desk.stay.stay_list_empty` /
`desk.stay.stay_list_failed`), and the open, charge, and payment
requests carry the same `stayId` value the typed path carried
before. Picking an option clears the typed value and typing clears
the picked option, so exactly one identifier is held.

FR-LSP-3 — Only list-backed fields convert; the rest stay manual.
Given a desk ref/ID/code field; when a list API exists for it; then
the field offers that list (the two open-folio stay fields in this
change). Given no list API exists (the Print booking-reference
field) or no list can exist yet (Onboarding room creation), then the
field keeps manual entry. Given a room-number field that refers to
an existing room; then the room is chosen from `ListRoomsByState`
data, as the Stay panel's room select already does.

### 17.4 Non-functional requirements delta: no-change statement

No new NFR is added. The existing NFRs cover the change:

- Internationalisation and catalogue coverage (`NFR-I18N-1`,
  `NFR-DSK-1` hold): four new visible keys ship in both catalogues
  with placeholder parity, all eight mirrors stay byte-identical,
  and `script/catalogue-coverage-check.sh` stays green.
- Desk response (`NFR-PERF-1` holds): the change adds two existing
  list reads plus one `GetGuest` per in-house stay on screen entry;
  the open action itself adds no read, and a failed list read
  degrades to manual entry without blocking the screen.
- Print isolation (`NFR-DSK-2`, `NFR-RST-2` hold): the picker is
  screen-only; printed documents keep their current render.
- Accessibility: the select and its options are catalogue-owned
  visible copy; the native `select` keeps keyboard and screen-reader
  behaviour without a new component contract.

### 17.5 Traceability handoff for `qa-lead`

Each row traces to the #582 issue-body acceptance and to this
section's FRs. Guards the #582 change created or extended are named
`file:line`, must stay green from now on, and need one new row in
`docs/testing/desk-ui-rollout-test-traceability.md` (`qa-lead`).

| Item | Guard (on disk; the #582 change created or extended it) | Handoff note for `qa-lead` |
|---|---|---|
| FR-LSP-1 in-house select | `app/src/views/FolioView.test.ts` (#582 stay-picker cases: business date sent, option labelled by guest and room, picked ID opens the folio); `app/src/views/PrintView.test.ts` (#582 stay-picker case); `app/e2e/folio.spec.ts` and `app/e2e/print.spec.ts` open through the select | Options must render the human guest/room label and send the unchanged `stayId` |
| FR-LSP-2 manual fallback and degradation | `app/src/views/FolioView.test.ts` / `app/src/views/PrintView.test.ts` (#582 empty-list and failed-read cases keep the manual field working and send the typed ID) | Empty and failed reads must show the plain notice and never block manual entry |
| FR-LSP-3 audit and scope boundary | `app/src/views/OnboardingView.vue` keeps the manual room-number field; `app/e2e/print.spec.ts` keeps manual `print-ref`; the #582 issue comment records "none left" for the audited desk screens | Do not convert the Onboarding room-creation or Print booking-reference fields; both are deliberate manual entries |
| Design-facts gate | `app/e2e/design-facts.ts` Folio decided inputs (select then text stay field); `app/e2e/design-facts.spec.ts` green | The gate must stay green against the updated decided input kinds |
| Existing suites | `app/src/views/FolioView.test.ts`, `app/src/views/PrintView.test.ts`, `app/e2e/folio.spec.ts`, `app/e2e/print.spec.ts` | Keep the existing identifier payloads green; the first browser flows now use the select and later flows keep the typed path |
| Catalogue parity | `messages/en.json`, `messages/vi.json` (four `desk.stay.*` keys) and the eight `services/*` mirrors; `script/catalogue-coverage-check.sh` | New keys in both locales with placeholder parity; mirrors byte-identical |
| #563 evidence refresh | `docs/testing/evidence/563/README.md` Folio VI pair plus the new EN pair | Refresh both pairs in the same change; the open step is flow state, so the board half is unchanged |

Per-flow implementation diagram: the touched flow is the desk
open-folio step (Folio and Print). Happy path: screen entry →
`ListArrivalsDepartures(businessDate)` → `ListRoomsByState('occupied')`
+ `GetGuest` per row → options `guest · room` → pick → open action
sends the unchanged `stayId` → existing folio reads. Failure/rollback:
list read fails or is empty → plain notice → manual stay-ID field
keeps the open action working; rollback is reverting the single PR,
which restores the text-input-only open step. The implementation PR
refreshes the LLD edge for this flow.

## 18. Stay arrival-pick candidate preload and room-error lifecycle (Refs #586)

Requirements delta for the #586 change: on the Stay check-in
panel the arrival pick loads the booking and the booked-type
ready rooms into the room select (previously the first Check in
click did), and a valid room selection clears the `Pick a ready
room first.` message. The commit deliberately stays on the
Check in button, `AssignRoom` → `CheckIn` →
`CheckInReservation` keep their request bodies, and no backend,
contract, catalogue, or validation change is involved. The
decision lives with `product-owner` in
`docs/product/desk-ui-design-rollout.md` section 6.12 (Refs
#586) and the binding done-condition is `AC-DSK-17` in
`docs/product/acceptance-criteria.md` section 11, which keeps
`AC-DSK-4` on the placeholder/guard/auto-select rule and
rewords `AC-RST-4` to this load timing. This section records
only the T2 spec-gate requirements delta: the decision (section
18.1), the explicit no-change statements (section 18.2), the FR
delta (section 18.3), the NFR statement (section 18.4), the
traceability handoff with its per-flow diagram (section 18.5),
and the gate dependencies (section 18.6). No `docs/README.md`
row flips: `requirements/mvp-requirements.md` is already
`active`.

### 18.1 Decision: load on the arrival pick, commit on the button

The owner's manual QA on `/app/stay` (2026-11-09) found the
board's single-form check-in card unreachable in practice: the
room select stayed empty after the guest pick because the
candidate read ran only on the first Check in click
(`app/src/views/StayView.vue:853-925`, `:937-939`), and the
multi-candidate guard message `Pick a ready room first.` stayed
on screen after a valid room was chosen because only the
single-candidate branch cleared it (`:906-912`). The change
moves the existing read pair to the pick and clears the message
on a valid selection:

- Trigger: `onArrivalChange` (`app/src/views/StayView.vue:820-828`)
  keeps its reset (candidate list, room map, bound room id,
  status, error, details) and then runs the existing candidate
  load — `GetReservation` for the booking's `roomTypeId`, then
  `ListRoomsByState` with `state: 'vacant-inspected'`, keeping
  only the rooms whose `roomTypeId` matches the booking. Same
  read pair, same booked-type filter, same request bodies as
  the old first-click load; only the trigger moves.
- Latest pick wins: a read that returns late for an earlier
  arrival never paints into the current picker, so the
  candidate list always belongs to the selected arrival.
- Picker states stay as specified today: one ready room binds
  automatically with no hint and no error; several keep the
  explicit empty placeholder plus the amber hint
  (`data-testid="stay-checkin-room-hint"`); zero ready rooms of
  the booked type keep the plain no-ready-rooms error with the
  booked-type status; an unknown reference keeps the plain
  refusal; a signed-out read keeps the one-way exit to the
  sign-in gate; any other failure keeps the plain error.
- Error lifecycle: selecting a room that is in the candidate
  map clears the guard message immediately, in the
  multi-candidate path too; the amber hint, bound to the empty
  room id, disappears with the selection. Selecting the
  placeholder or a value outside the candidate map leaves the
  guard in place at commit time.
- Commit stays on the button, once: a Check in click after a
  successful preload reuses the loaded booking (the existing
  `checkinRef` guard) so no candidate read happens twice; the
  existing `need_arrival` / `need_room` / unknown-reference /
  no-ready-rooms / `CONFLICT` validation runs first; and a
  second click while in flight stays a no-op. A failed preload
  leaves `checkinRef` null, so a Check in click retries the
  load instead of committing a stale selection.

### 18.2 Explicit no-change statements

- Every MVP requirement in sections 1 and 2 keeps its wording
  and target: `FR-FDK-1` (check-in against a ready room of the
  booked type), `FR-FDK-2`, and `FR-FDK-5` are unchanged; this
  change moves a screen read trigger and a message lifecycle,
  not the check-in capability. (`FR-FDK-2` gains an amendment
  pointer to section 19 from #588; the check-in behaviour here
  is untouched.)
- Refusal semantics are unchanged: the unknown-reference,
  no-ready-rooms, taken-room (`CONFLICT`), already-checked-in,
  `need_arrival`, and `need_room` wordings fire on exactly the
  same conditions with the same plain strings, and
  `FR-RTE-4` / `FR-CUS-1` / `FR-BIL-7` refusals are untouched.
- Request bodies and contracts are unchanged: `GetReservation`,
  `ListRoomsByState` (`vacant-inspected`), `AssignRoom`,
  `CheckIn`, and `CheckInReservation` keep their fields, and no
  endpoint, contract, schema, service, or stored value changes.
  `integration-contract-needs.md` is unaffected.
- No data-dictionary entries and no business rules: no entity,
  field, or domain policy appears. `business-rules.md` stands
  (`BR-16` check-in requirements and `BR-28` ready-room offer
  unchanged), as do the check-in steps in `use-cases.md`
  (`UC-6`) and `sequence-diagrams.md` (the check-in sequence):
  picking the room and then committing it is the same flow.
- Catalogue and locales are unchanged: every visible string is
  an existing `desk.stay.*` key, both locales stay intact, no
  key is added, removed, or reworded, and
  `script/catalogue-coverage-check.sh` stays green
  (`NFR-I18N-1`, `NFR-DSK-1` hold).
- Print output is unchanged (`FR-BIL-4`, `FR-DSP-4`); the
  check-in panel never reaches a printed document.
- The section 4 traceability table and its coverage count are
  unchanged: this section adds no MVP capability. The handoff
  table in section 18.5 is separate.
- Sections 7 through 17 stand with their wording and targets
  unchanged, except the narrow amendments in section 13
  (`FR-RST-4`, the section 13.1 desk-loop bullet, and the
  section 13.4 row) and the `FR-DSK-4` pointer recorded in
  section 10.

### 18.3 Behaviour-scoped functional requirements

Ids use the `CIP` (check-in preload) namespace, continuing the
slice-scoped pattern of sections 10 through 17. They constrain
the Stay check-in panel only.

FR-CIP-1 — The arrival pick loads the booked-type ready-room
candidates. Staff see the room picker ready as soon as the guest
is picked.
Given arrivals loaded on Stay; when staff pick an arrival; then
the panel resets the previous booking's candidates, room map,
bound room id, status, error, and details, reads the booking
through `GetReservation` and the ready rooms through
`ListRoomsByState` (`state: 'vacant-inspected'`), keeps only the
rooms whose type matches the booking, and populates the room
select — without a Check in click. Given several candidates;
then the select opens on the explicit empty placeholder. Given
exactly one; then it binds automatically. Given a second arrival
pick before the first read returns; then the later pick owns the
picker and the earlier read never paints into it.

FR-CIP-2 — Picker states and plain-word failures stay as today.
Given a picked arrival; when the load finishes; then one ready
room binds with no hint and no error, several show the empty
placeholder plus the amber pick-a-ready-room hint, zero ready
rooms of the booked type show the plain no-ready-rooms error
with the booked-type status, an unknown reference shows the
plain unknown-reference refusal, a signed-out read takes the
existing one-way exit to the sign-in gate, and any other
failure shows the plain error message — with the same catalogue
strings in both locales and no technical code shown. While the
pick read runs, the existing progress line renders and the
Check in button stays disabled, so a repeat click during the
read is a no-op.

FR-CIP-3 — A valid room selection clears the guard message.
Given several ready rooms and the `Pick a ready room first.`
message on screen; when staff select a room that is in the
candidate map; then the message and the amber hint disappear
immediately and no error renders. Given staff clear the select
back to the placeholder or hold a value outside the candidate
map; then a Check in click still names the missing ready room
and starts nothing.

FR-CIP-4 — Commit stays on the Check in button, once, with
unchanged bodies. Given a populated picker and a selected room;
when staff click Check in; then `AssignRoom` → `CheckIn` →
`CheckInReservation` run once with the existing request bodies
(the `CheckIn` room id still comes from the `AssignRoom` echo),
no candidate read is repeated (the preloaded booking is
reused), and a second click while in flight is a no-op. Given
no arrival, no room, an unknown reference, no ready rooms, or a
`CONFLICT`; then the existing validation and plain refusals
fire on the same conditions as today, and a failed preload
leaves nothing bound so the click retries the load instead of
committing a stale selection.

### 18.4 Non-functional requirements delta: no-change statement

No new NFR is added. The existing NFRs cover the change:

- Catalogue coverage and localisation (`NFR-I18N-1`,
  `NFR-DSK-1` hold): zero new keys, both locales intact,
  `script/catalogue-coverage-check.sh` green.
- Desk response (`NFR-PERF-1` holds): the same read pair
  (`GetReservation` plus `ListRoomsByState`) runs on the
  arrival pick instead of the first click; the screen-entry
  reads are unchanged, so an arrival pick costs one read pair
  and a Check in click after a successful preload costs none.
- Concurrency and safety (`NFR-CON-2`, `BR-11` hold): the
  click-to-commit path is unchanged, so two staff checking in
  the same ready room still resolve through the existing
  `AssignRoom` conflict.
- Audit (`NFR-AUD-1` holds): the preload is a read; no audit
  event is added or dropped.
- Accessibility (`NFR-RST-3` holds): the same native selects,
  hint, and button keep their target sizes and keyboard
  behaviour; no new control appears.

### 18.5 Traceability handoff for `qa-lead`

Each row traces to the #586 issue-body acceptance and to this
section's FRs. The change shipped in PR #594, so every guard below
is present on disk as a `file:line` pin and stays green from now
on; the cases the change created are named with that pin.
`qa-lead` owns the matching rows in
`docs/testing/desk-restyle-test-traceability.md` (R4),
`docs/testing/traceability-matrix.md`, and
`docs/testing/desk-ui-rollout-test-traceability.md`.

| Item | Guard (on disk; the #586 change shipped in PR #594) | Handoff note for `qa-lead` |
|---|---|---|
| FR-CIP-1 arrival-pick load | `app/src/views/StayView.test.ts:332-397` (arrival flow: the pick alone populates the select and one button click commits, with a note), `app/e2e/stay.spec.ts:68-73` (pick, select, commit) | The assertion is "the arrival pick alone populates the options"; the booked-type filter stays pinned by the same fixture |
| FR-CIP-2 picker states and failures | `app/src/views/StayView.test.ts:453-492` (need_room guard, no `AssignRoom`), `:493-537` (single-candidate auto-select), `:943` (unknown reference), `:538-606` (plain no-ready-rooms error with the booked-type status, nothing bound, a click retries the load), `app/src/views/desk-edge-guards.test.ts:1225-1263` (placeholder plus back/forward gate on the arrival-pick load, with a note) | The guard, auto-select, and refusal cases run on the pick timing and never disappeared; the no-ready-rooms case now exists at `:538` |
| FR-CIP-3 error cleared on selection | `app/src/views/StayView.test.ts:402-434` (multi-candidate pick, select a room, message and hint gone, no error, then one commit) | The case covers the multi-candidate path the owner reported, not only the single-candidate branch |
| FR-CIP-4 commit once, unchanged bodies | `app/src/views/StayView.test.ts:332-397` (body assertions: `AssignRoom` `roomNumber` plus `stayLink`, `CheckIn` room id from the echo), `:1772-1798` (in-flight double-click assigns once), `:967` (taken room), `:997` (already checked in), `:607-664` (failed preload retries the load, nothing commits), `app/src/views/desk-edge-guards.test.ts:1225-1263` (no stay calls without a room) | One button click after the preload assigns once with no repeated candidate read; the second-click no-op case stays |
| Design-facts gate | `app/e2e/design-facts.spec.ts`, `app/e2e/design-facts.ts` Stay entry, `docs/technical/desk-ui-fact-schema.md` (`[data-testid="stay-checkin-room"] select`), `docs/testing/dom-diff-allowlist.md` DD-13, `app/src/stay-restyle.test.ts:55-100` source pins | The decided input stays the same `select`; option subtrees stay exempt under DD-13, so no schema or allowlist change — #594 re-ran the fact-level gate green with that reason |
| Catalogue parity | `messages/en.json`, `messages/vi.json` and the eight `services/*` mirrors; `script/catalogue-coverage-check.sh` | Zero new keys; every state above uses an existing `desk.stay.*` string in both locales |

Per-flow implementation diagram (T2; `product-owner` section 6.12
carries the flow source, `architect` refreshes the LLD edge with
the code):

```mermaid
flowchart TD
    A[Stay: arrivals listed] --> B[Staff picks an arrival]
    B --> C[onArrivalChange: reset the previous candidates, room, error, details]
    C --> D[GetReservation for booking.roomTypeId]
    D -- NOT_FOUND --> E[Plain unknown-reference error; picker empty]
    D -- signed out --> F[One-way exit to the sign-in gate]
    D -- other failure --> G[Plain error message; picker empty]
    D --> H[ListRoomsByState vacant-inspected]
    H --> I[Keep only the booked type]
    I -- zero rooms --> J[Plain no-ready-rooms error plus booked-type status; checkinRef stays null]
    I -- one room --> K[Bind the room; no hint, no error]
    I -- several rooms --> L[Empty placeholder plus amber hint and need_room line]
    L --> M[Staff selects a room in the candidate map]
    M --> N[Selection clears the need_room line and the hint]
    K --> O[Check in click]
    N --> O
    O -- no arrival --> P[need_arrival; no call]
    O -- no room or unknown room --> Q[need_room; no call]
    O --> R{Preloaded booking matches the arrival?}
    R -- no, preload failed --> D
    R -- yes --> S[AssignRoom with the unchanged body]
    S -- CONFLICT --> T[Plain taken-room error; preload reset; next click reloads]
    S --> U[GetReservation readback]
    U --> V[CheckIn with the unchanged body]
    V -- CONFLICT --> W[Plain already-checked-in error]
    V --> X[CheckInReservation]
    X --> Y[Checked-in status; picker reset; panel reload]
    O -- second click while in flight --> Z[No-op]
    D -. late read for an earlier pick .-> Z2[Discarded; never paints into the current picker]
```

Failure/rollback path: a failed preload leaves nothing bound, so
a Check in click retries the load; a conflict resets the preload
and the next click reloads; the whole change reverts with the
single implementation PR (view, guards, and the doc/gate pins),
because it carries no data migration and no service deploy.

### 18.6 Explicitly not specified here (plus gate dependencies)

- Implementation: the view change, the guard rewrites, the e2e
  flow, the design-facts re-run, and the evidence screenshots
  are the downstream `dev` PR for #586, not this section.
- The T2 UI-contract section is not written here: it lives with
  `product-owner` in
  `docs/product/desk-ui-design-rollout.md` section 6.12 (layout
  and navigation scope, component mapping, token scope,
  plain-words states, print rules), so requirements do not
  reword absent UI expectations (the UI contract gap rule is
  satisfied).
- Flow-detail refresh and the LLD edge for this flow are
  `architect` work; the per-flow diagram here is the
  requirements-side source the implementation must match.
- Test strategy, the guard re-run record, and the traceability
  completions above are `qa-lead` work; the before/after
  evidence rule (`AC-RST-8`,
  `docs/testing/evidence/563/README.md`) is refreshed in the
  implementation PR.
- Step-structure redesign, room-pick-commits, an auto-commit,
  and any change to move, times, or checkout flows are out of
  scope; the commit stays on the Check in button.
- Design-facts schema or allowlist changes are not specified:
  the decided input stays the same `select` and the option
  subtrees stay exempt under DD-13.
- The specified change is tier T2 (reader-visible UI flow in
  one view; no new subsystem, data model, endpoint, contract,
  catalogue key, or refusal reason). This section is its FR/NFR
  part; the remaining T2 minimum set — acceptance criteria, the
  UI contract above, traceability completion, and the gate
  verdict — belongs to `product-owner` / `qa-lead` /
  `spec-reviewer`, and no implementation PR opens until
  `SPEC-GATE PASS`.

## 19. Stay check-out room release and unpaid-close gate (Refs #588)

Requirements delta for the #588 change: on the Stay check-out panel
a committed close now releases the departed room and refreshes the
desk, and the no-unpaid-close rule now holds on every route to the
close against a freshly read balance, with a recorded approval as
the only exception. Neither obligation is new — `FR-FDK-2` already
requires the room to become vacant and dirty at check-out and
`BR-18` restates it, while `FR-BIL-7` and `BR-17` already refuse an
open balance without an authorisation — but nothing in the desk UI
performed the release, and the gate was evaluated on review-time
state. The decision lives with `product-owner` in
`docs/product/desk-ui-design-rollout.md` [section 6.13](../product/desk-ui-design-rollout.md)
(Refs #588), and the binding done-condition is `AC-DSK-18` in
`docs/product/acceptance-criteria.md` [section 11](../product/acceptance-criteria.md),
which keeps `AC-FDK-2` as the MVP condition and gains its pointer.
This section records only the T2 spec-gate requirements delta: the
decision (19.1), the explicit no-change statements (19.2), the FR
delta (19.3), the NFR statement (19.4), the traceability handoff
with its per-flow diagram (19.5), and the gate dependencies
(19.6). No `docs/README.md` row flips: the five requirements files
this change touches are already `active`.

### 19.1 Decision: the close releases the departed room, and every route re-checks the balance

The owner's manual QA on `/app/stay` (2026-11-09) reported two
desk-close gaps. The release obligation belongs to the check-out
capability, but which component performs it was never pinned to the
screen: Stay's `CheckOut` runs the folio gate and closes the stay
(`services/stay/src/store.ts:148-168` gate, called at `:263`) and
writes no room state, the room release is a separate Rooms operation
(`contracts/http/ReleaseRoom.json`, default `toState`
`vacant-dirty`), the scripted desk loop releases explicitly
(`script/e2e-desk-loop.sh:422-424`), and no screen action under
`app/src` calls `/v1/rooms/ReleaseRoom` — the browser suite records
exactly that (`app/e2e/stay.spec.ts:99-110`). Separately, the close
gate was review-time state only: the Check out button carries it
(`app/src/views/StayView.vue:254-262`, `canCheckOut` `:643-648`) but
the confirm button inside the dialog was gated on the in-flight flag
alone (`:264-287`), `onCheckOut` fell back to the review-time
approval object when the fresh read carried none, and the approval
that stood in for a payment was written with a reviewer value and a
free-text role (`:201-252`).
The change decides six things:

- The close performs the release. After a committed `CheckOut` the
  panel releases the departed room through `ReleaseRoom` with that
  room's number, `toState` `vacant-dirty`, and the signed-in staff
  name as `actor`. The room number comes from the departing row the
  staff picked, resolved through the room-state map the panel
  already loaded (`roomNumbers`, `app/src/views/StayView.vue:568`,
  filled in `loadPanelData` `:908-950`); staff never retype it and
  the panel never releases a room the stay did not hold.
- The release runs only for a close this panel committed. A refused
  close, an already-closed stay (`STATE_ILLEGAL`), a failed write,
  or a replayed click releases nothing, so a room a new guest may
  occupy is never freed by mistake.
- A failed release fakes neither end. When the release cannot be
  confirmed, the close stands and is reported as closed; the panel
  says in plain catalogue words that the guest is checked out while
  the room still reads occupied, and names the next step (reload the
  desk; tell the manager if it persists). A reply saying the room is
  not occupied means the intended end state already holds, and the
  panel says the room is free without claiming a housekeeping state
  it did not set. Nothing is reported released before the rooms
  service confirms it, and the close is never reported failed
  because the release failed.
- The panel refreshes once, after the release attempt. The existing
  reload (`loadPanelData`, `:908-950`) runs after it, so the
  in-house list drops the guest and the departing list keeps
  today's checkout — expected, because a closed stay moves into the
  departures list. The Main board and Rooms map need no manual
  reload: they read room state on their own load
  (`FR-RMS-1`, `FR-DSK-2`, `FR-DSK-6`), and the fix corrects the
  state at source instead of repairing a cached view.
- Every route to the close is gated on the freshly read folio. The
  dialog confirm carries the same gate as the Check out button, and
  `onCheckOut` decides on the `GetFolioBalance` read it performs
  itself: a zero balance, or a recorded approval for this stay,
  passes; anything else refuses, sends no `CheckOut`, closes the
  dialog, keeps the stay in house, and shows the plain refusal
  naming the approval next step with the approval form open. The
  review-time approval fallback is removed, so a charge added
  between review and confirm refuses instead of closing on stale
  state. The in-flight guard keeps a replayed or double click a
  no-op.
- The only exception is a recorded, provenanced approval, and it
  stays visible. An approval counts only as the object
  `GetFolioBalance` returns after `RecordOpenBalanceApproval`: a
  non-blank approver identity, a role from the hotel's three fixed
  roles (requirements section 3.2, the same set the reviewer select
  offers), and a recorded time (Billing writes `approvedAt` on the
  record, `services/billing/src/main/java/com/hotel/billing/service/BillingService.java:302-314`).
  A free-form string cannot stand in for that record: the
  approver-role control offers the fixed role set instead of free
  text, an object missing the identity or the time, or carrying a
  role outside the set, is not an approval, and the panel then
  refuses in a plain incomplete-approval sentence with the stay in
  house. When an approval does stand, the panel shows the approver
  identity, the role, and the recorded time in the desk time form,
  so the exception is visible where staff confirm it. The approval
  covers the open balance as it stands at the close (`BR-17`).

Symptom-2 classification and its requirements consequence. The
implementation lab reproduction must state which candidate it finds,
with the screen, the steps, and the observed payloads; the
requirements delta above is written so that each finding has a
defined home:

| Candidate | Classification | Requirements consequence |
|---|---|---|
| The desk never posts a room charge, so a fresh folio reads zero and the close passes with nothing paid for the room | **missing** charge posting, not a gate bypass | No requirement changes here: a zero balance correctly passes `FR-BIL-7` and `BR-17`. The charge-posting obligation is filed as a follow-up; posting economics stay out of this change. |
| The panel records any reviewer or role text, so an open balance closes without an authorised approver | **bypassed** | Closed by the recorded-approval rule above (`FR-CKO-5`); `BR-17` now states what counts as an approval. |
| The gate reads review-time state, so a balance that moved afterwards closes | **stale state** | Closed by the every-route fresh read (`FR-CKO-4`). |
| The gate input and the approval provenance are client-supplied and Stay trusts them | **server trust** (defence in depth) | Out of scope under the owner's UI-first constraint: the desired server-side re-derivation is filed as a follow-up and no requirements wording for it is fixed here. |

### 19.2 Explicit no-change statements

- The two MVP capabilities keep their wording and targets:
  `FR-FDK-2` and `FR-BIL-7` gain an amendment pointer to this
  section (below) and keep their Given/When/Then conditions; what
  changes is where the desk performs the release and when the gate
  is evaluated, not what the capability promises.
- Request bodies and contracts are unchanged: `GetFolioBalance`,
  `RecordOpenBalanceApproval`, and `CheckOut` keep their fields,
  and the one added call is the existing `ReleaseRoom` with its
  documented request (`roomNumber`, `toState` `vacant-dirty`,
  `actor`) and no new field or state value. No backend, schema, or
  stored-value change; `integration-contract-needs.md` section 2b
  already names `ReleaseRoom` for check-out and stands as written.
- No new role and no role-set change: the three roles stay fixed
  (requirements section 3.2) and which of them may approve stays the
  hotel's open-balance rule (requirements section 3.1). The change
  narrows what the desk may record as an approver role, it does not
  change who may approve.
- Refusal semantics are unchanged for every other condition: the
  unknown-reference, unknown-room, already-closed, and generic
  error wordings fire on the same conditions with the same plain
  strings, and `FR-CUS-1`, `FR-RTE-4`, and the check-in refusals are
  untouched.
- Money, dates, and numbers keep their decided display shape
  (section 14); the new approver line uses the same desk time form
  and adds no new display convention.
- Print output is unchanged (`FR-BIL-4`, `FR-DSP-4`, `NFR-DSK-2`):
  the check-out panel reaches no printed document.
- The section 4 traceability table and its coverage count are
  unchanged: this section adds no MVP capability. Its row for
  check-out gains the release and every-route notes, and the handoff
  table in section 19.5 is separate.
- Sections 7 through 18 stand with their wording and targets
  unchanged, except the `FR-FDK-2` and `FR-BIL-7` amendment
  pointers in section 1, the section 3.1 row, and the one
  cross-reference note added to section 18.2.

### 19.3 Behaviour-scoped functional requirements

Ids use the `CKO` (check-out) namespace, continuing the
slice-scoped pattern of sections 10 through 18. They constrain the
Stay check-out panel only, and each maps to an accepted
done-condition in `AC-DSK-18`.

FR-CKO-1 — A committed close releases the departed room, once.
Given an in-house stay whose folio is settled or carries a valid
recorded approval; when staff confirm the close and the stay comes
back closed; then the panel sends exactly one `ReleaseRoom` for the
room that stay held, asking for `vacant-dirty` and naming the
signed-in staff member as `actor`, and then reloads the desk data.
The room number is the one the departing row shows, resolved from
the loaded room-state map, never retyped and never guessed. Given a
refused close, an already-closed stay, a replayed or double click,
or a close that never returned; then no release is sent for that
attempt.

FR-CKO-2 — Release outcomes are reported truthfully.
Given a release the rooms service confirms; then the panel says in
plain catalogue words that the room is now vacant and dirty. Given
a reply that the room is not occupied; then the panel says the room
is already free and claims no housekeeping state it did not set.
Given a release that fails; then the close is still reported as
closed, and a separate plain sentence says the guest is checked out
while the room still reads occupied and names the next step (reload
the desk; tell the manager if it persists). The panel never
reports a room released before the rooms service confirms it, and
never reports the close as failed because the release failed. Every
one of these states uses catalogue strings in both locales and
shows no technical code or raw envelope.

FR-CKO-3 — The desk stops showing the room occupied after a close.
Given a committed close and a confirmed release; when the panel
reload finishes; then the in-house list no longer names the guest,
the departing list keeps today's checkout, and the Main board and
Rooms map read the room vacant on their own load with no manual
reload — the state was corrected at source, not patched in a cached
view. Given the release could not be confirmed; then the desk keeps
saying the room still reads occupied, so no surface claims a
vacancy the room record does not have.

FR-CKO-4 — Every route to the close is gated on the freshly read
folio. Given an in-house stay with a non-zero balance and no valid
recorded approval; when staff attempt the close by the Check out
button, by the dialog confirm, or by a replayed or double click;
then no `CheckOut` is sent, the stay remains in house, the dialog
closes, and the panel shows the plain open-balance refusal naming
the approval next step with the approval form open; a second
attempt while a close is in flight is a no-op. Given a balance that
moved after the review; then the close refuses on the value read at
that moment instead of the reviewed one. Given a zero balance; then
the close proceeds.

FR-CKO-5 — The only exception is a recorded, provenanced approval,
and it stays visible. Given an approval recorded through
`RecordOpenBalanceApproval` that carries an approver identity, a
role from the hotel's three fixed roles, and a recorded time; when
staff close the stay; then the close succeeds and the panel shows
the approver identity, the role, and the recorded time in the desk
time form, so the approved exception is visible rather than silent.
Given an approval object missing the identity or the recorded time,
carrying a role outside the fixed set, or given a free-form note
standing in for the record; then it is not an approval: the panel
refuses in a plain incomplete-approval sentence naming the next
step (record the approval again) and the stay remains in house. The
approver-role control offers the fixed role set, so a free-form
role cannot be recorded from the desk at all.

### 19.4 Non-functional requirements delta: no-change statement

No new NFR is added. The existing NFRs cover the change:

- Catalogue coverage and localisation (`NFR-I18N-1`,
  `NFR-DSK-1` hold): the five new strings are specified by
  `product-owner` in the rollout section 6.13 and ship in
  `messages/en.json`, `messages/vi.json`, and the runtime mirrors
  with placeholders intact, while the one string the panel stops
  rendering is removed from both catalogues in the same change;
  `script/catalogue-coverage-check.sh` stays green.
- Desk response (`NFR-PERF-1` holds): a close costs one extra
  write (`ReleaseRoom`) plus the reload the panel already ran; no
  new read is added on screen entry, so the entry budget is
  unchanged.
- Concurrency and safety (`NFR-CON-2`, `BR-11` hold): the release
  is not an assignment and takes no ownership, a second close is
  refused before any release, and the release is never sent for a
  close this panel did not commit.
- Audit (`NFR-AUD-1` holds): the release names the acting staff
  member, and the approval record already keeps who approved, the
  role, and when; no audit event type is added or dropped.
- Accessibility (`NFR-RST-3`, `NFR-DSK-3` hold): the approver-role
  control becomes a select of the same field size and keyboard
  behaviour the reviewer select already meets; no new interactive
  control appears.
- Availability (`NFR-AVL-1` holds): the close, the release, and the
  refusal all run on the on-premise installation exactly as today.

### 19.5 Traceability handoff for `qa-lead`

Each row traces to the #588 acceptance criteria and to this
section's FRs. Guards the change rewrites are named `file:line` and
must stay green from now on; where no guard exists yet, the row
names the missing guard explicitly and the implementation PR must
create it. `qa-lead` owns the matching rows in
`docs/testing/desk-ui-rollout-test-traceability.md`,
`docs/testing/traceability-matrix.md`, and the QA-EDGE-8 case in
`docs/testing/manual-qa-testsuite.md`.

| Item | Guard (on disk today; the #588 change rewrites or creates it) | Handoff note for `qa-lead` |
|---|---|---|
| FR-CKO-1 release once | `app/src/views/desk-edge-guards.test.ts:908-947` (QA-EDGE-8 "closes the stay once, writes no room state, and re-reads the lists" — rewritten: closes once, sends exactly one `ReleaseRoom` for the departed room with `{roomNumber, toState: 'vacant-dirty', actor}`, writes no other room state, re-reads the lists, with a note citing #588 replacing the `:935-936` comment), `app/src/views/StayView.test.ts:1006-1041` (settled close — extended with the release body and the reload), `app/e2e/stay.spec.ts:99-110` (the "no screen action can produce it" comment and the API-only exemption rewritten to a browser assertion) | The assertion must be "exactly one release, for the room the stay held, after a committed close"; `script/e2e-desk-loop.sh:422-424` pins the API-side state the screen must now produce. The stale claim that the vacant-dirty turn is the server side of `CheckOut` (`desk-edge-guards.test.ts:840-849`) is contradicted by the loop and must not survive silently |
| FR-CKO-2 release outcomes | Missing guard: no `StayView.test.ts` case covers a confirmed release line, a not-occupied reply, or a failed release; the implementation PR creates all three (close reported as closed on failure, plain next-step sentence, no second close attempt) | The failed-release case must prove the close is not retried and not reported failed; the not-occupied case must prove no housekeeping state is claimed |
| FR-CKO-3 desk surfaces | `app/src/views/StayView.test.ts:278-308` (panel load under the shell session), `:1006-1041` (post-close list re-read); `app/e2e/stay.spec.ts:99-110` (board lane and room state after the dialog close) | The browser case must assert the room reads `vacant-dirty` and the board lane no longer shows it occupied without a manual reload; the in-house list must drop the guest while the departing list keeps today's checkout |
| FR-CKO-4 every-route gate | `app/src/views/StayView.test.ts:1043-1086` (open-balance gate and disabled Check out button), `:1115-1155` (charge added between review and confirm — rewritten to a local refusal with no `CheckOut` sent), `:1240-1277` (confirm dialog asks once), `app/src/views/desk-edge-guards.test.ts:1104-1151` (double-confirmed close happens once) | Missing guard: no case pins the dialog confirm gate itself (the dialog cannot open from a disabled button today) or a refused close that leaves the stay in house with the approval form open; the implementation PR creates both. The `:1115-1155` rewrite must show zero `CheckOut` calls, not a server refusal |
| FR-CKO-5 recorded approval, visible | `app/src/views/StayView.test.ts:1043-1086` (approval recorded then close passes; the recorded body assertion), `:1199-1238` (stringified approval — rewritten: the stringified object must now carry `approvedAt` too, else it becomes the incomplete-approval refusal case), `:1087-1113` (reviewer role select options — extended to the approver-role select over the same set), happy-path stub `:176-183` (the stub approval must return `approvedBy`, `role`, and `approvedAt`) | Missing guard: no case covers an approval missing the identity or the time, or carrying a role outside the fixed set; the implementation PR creates it. The visible approver line must assert identity, role, and the recorded time |
| Catalogue parity | `messages/en.json`, `messages/vi.json` and the runtime mirrors; `script/catalogue-coverage-check.sh` | Five new keys plus the one removed key in both locales with placeholders intact; every state above uses a catalogue string |
| Design-facts gate | `app/e2e/design-facts.spec.ts`, `app/e2e/design-facts.ts` Stay entry, `docs/technical/desk-ui-fact-schema.md` | The approval block, the confirm dialog, and the check-out status rows are flow state outside the fact schema, so no fact changes and the gate must stay green with no fact edit; a fact edit means the implementation drifted into the resting render |

Per-flow implementation diagram (T2; `product-owner` section 6.13
carries the flow source, `architect` refreshes the LLD edge with the
code):

```mermaid
flowchart TD
    A[Stay: departing stay picked] --> B[Review, GetFolioBalance  StayView.vue:1253-1326]
    B -- zero balance --> C[Close clear]
    B -- open balance and a valid recorded approval --> D[Approved exception: identity, role, recorded time shown]
    B -- open balance, no valid approval --> E[Plain open-balance refusal naming the approval next step; approval form opens  StayView.vue:1303-1313]
    E --> F[Staff record RecordOpenBalanceApproval  StayView.vue:1328-1393]
    F -- identity, fixed-set role, recorded time --> D
    F -- missing identity or time, or role outside the set --> E2[Plain incomplete-approval refusal; stay in house]
    C --> G[Check out opens the confirm dialog  StayView.vue:254-287]
    D --> G
    G -- cancel --> A
    G -- confirm, replayed, or double click --> H[Same gate plus the in-flight guard]
    H -- already in flight --> Z[No-op; no second CheckOut  StayView.vue:1395-1410]
    H --> I[Fresh GetFolioBalance  StayView.vue:1412-1426]
    I -- non-zero and no valid recorded approval --> J[Plain refusal; no CheckOut; dialog closes; stay in house; approval form opens]
    I -- zero balance or valid recorded approval --> K[CheckOut with the unchanged body  StayView.vue:1444-1462]
    K -- SETTLEMENT_REQUIRED --> J
    K -- STATE_ILLEGAL --> L[Plain already-closed refusal; no release]
    K -- other failure --> M[Plain error; no release; stay state unchanged]
    K -- closed --> N[ReleaseRoom for the room the stay held, vacant-dirty, actor  FR-CKO-1]
    N -- confirmed --> O[Plain room-released line]
    N -- not occupied --> P[Plain room-already-free line; no housekeeping state claimed]
    N -- failure --> Q[Plain release-failed line: checked out, room still occupied, reload and tell the manager]
    O --> R[Reload the desk data  StayView.vue:908-950]
    P --> R
    Q --> R
    R --> S[In-house list drops the guest; departing list keeps today's checkout]
    S --> T[Main board and Rooms map read the room vacant on their own load  FR-RMS-1, FR-DSK-6]
```

Failure/rollback path: a refused close writes nothing, sends no
release, and leaves the stay in house with the approval form open; a
close that succeeds keeps the closed state even when the release
fails, and the panel names the release next step instead of
reopening or retrying the close; the release is never attempted for
a close this panel did not commit. The whole change reverts with the
single implementation PR (view, guards, e2e flow, catalogue keys,
and evidence) because it carries no data migration, no contract
change, and no service deploy.

### 19.6 Explicitly not specified here (plus gate dependencies)

- Implementation: the view change, the guard rewrites, the e2e
  flow, the catalogue keys, the design-facts re-run, and the
  before/after evidence are the downstream `dev` PR for #588, not
  this section.
- The T2 UI-contract section is not written here: it lives with
  `product-owner` in
  `docs/product/desk-ui-design-rollout.md` section 6.13 (layout and
  navigation scope, component mapping, token scope, plain-words
  states, print rules), so requirements do not reword absent UI
  expectations (the UI contract gap rule is satisfied).
- Acceptance criteria are `product-owner` work (`AC-DSK-18` plus
  the `AC-FDK-2` pointer); the guard mapping and traceability
  completions above are `qa-lead` work; the architect LLD diagram
  refresh and the service design-note edges are `architect` work.
- A server-side re-derivation of the balance and of the approval
  provenance is not specified in this section: under the owner's
  UI-first constraint it stayed a defence-in-depth follow-up. The lab
  did show the UI cannot hold the obligation alone, so it was filed
  as #601 and is specified in section 22 (`FR-CKS-1`..`FR-CKS-5`)
  without changing the desk behaviour worded above.
- A charge-posting obligation for the desk flow is not specified in
  this section: if the lab classified symptom 2 as a missing charge,
  it is filed as a follow-up and the charge/payment posting economics
  (nightly charge job, rates, payment capture) stay as they are. The
  lab did classify it that way (`docs/testing/evidence/588/README.md`,
  symptom 2c), and the obligation it filed is specified in section 21
  (Refs #600) without changing anything above.
- A release action on the Rooms map, a redesign of the Stay panel,
  rewritten open-balance policy wording beyond `BR-17`, and the
  retired legacy static pages are out of scope.
- The specified change is tier T2 (reader-visible desk flow plus an
  enforcement change in one view; no new subsystem, data model,
  endpoint, contract, or refusal reason). This section is its
  FR/NFR part; no implementation PR opens until `SPEC-GATE PASS`.

## 20. Rooms and rates management desk screen (Refs #590)

Requirements delta for the #590 change: the desk gains one management
screen where a manager creates and edits room types, places rooms on
floors, and sets the nightly price of a room type across a date range,
with one price row per night. Neither capability is new — `FR-RMS-4`
already requires the manager to define floors, bed types, and features
per room and room type, and `FR-RTE-1` already requires a nightly price
per room type and day to become the price a new reservation quotes —
but the product has no way to do either one after first-run setup: the
wizard writes types and rooms once against an empty database, and
nothing under `app/src` calls the pricing operations at all. The
decision lives with `product-owner` in
`docs/product/rooms-rates-management.md` and
`docs/design/RoomsRates.dc.md` (owner approval 2026-11-09, recorded as
D-22 and D-23 in `docs/project/decision-log.md`); the binding
done-conditions are `AC-MANAGE-1..11` in
`docs/product/acceptance-criteria.md` [section 13](../product/acceptance-criteria.md).
This section records only the T2 spec-gate requirements delta: the
decision (20.1), the explicit no-change statements (20.2), the FR
delta (20.3), the NFR statement (20.4), the traceability handoff
(20.5), and the gate dependencies (20.6). No `docs/README.md` row
flips: the three requirements files this change touches are already
`active`.

Amendment (Refs #830): the three card groups render under the
approved board's numbered `h2` section headings from
`docs/design/RoomsRates.dc.md` section 4 — `1. Loại phòng` / `1. Room
types`, `2. Phòng và tầng` / `2. Rooms and floors`, and `3. Giá theo
ngày` / `3. Nightly prices` — with the card `h3` titles kept
unchanged; section 44 (`FR-PAR-1`) owns the clause and every other
condition in section 20 stands.

### 20.1 Decision: one screen, three sections, existing operations only

Owner QA (2026-11-09) found that room types, floors, and prices are
API-only in the product. The first-run wizard is the only screen that
writes the inventory (`app/src/views/OnboardingView.vue:921-930` types,
`:935-938` rooms) and it runs against an empty database only
(`:530-533`); nothing under `app/src` calls `UpsertRatePlan` or
`UpsertRatePrice` today — the only callers are the browser-test seed
helpers (`app/e2e/desk-flow.ts:134-166`) and curl. A property
therefore cannot price its rooms through the product, which is the
same gap behind the booking refusal tracked in #589.

The change decides six things:

- **One screen, three sections in setup order.** The screen is one
  route (`/manage`, name `manage`, `/app/manage` served by the
  existing `/app/` history base) reached from one nav tab after
  `Rooms`. Its sections run in the order a property is set up — room
  types, then rooms and floors, then prices — so a manager never lands
  on an empty type list while trying to price a type.
- **Four existing writes, three existing reads.** The screen posts
  `UpsertRoomType` and `UpsertRoom` (rooms service) and
  `UpsertRatePlan` and `UpsertRatePrice` (rates service), and reads
  `ListRoomTypes`, `ListRoomsByState`, and `QuotePrice`. No new
  operation, field, error code, schema, or event is added
  (`contracts/http/UpsertRoomType.json`, `UpsertRoom.json`,
  `UpsertRatePlan.json`, `UpsertRatePrice.json`, `ListRoomTypes.json`,
  `ListRoomsByState.json`, `QuotePrice.json`).
- **A range save is a client-side fan-out, not a batch operation.**
  One save writes one `UpsertRatePrice` per night in date order, and
  the range includes both end dates (a first night of the 1st and a
  last night of the 7th is seven rows). The write is safe to repeat
  because the store keys a price by plan, room type, and night and
  upserts on that key (`services/rates/internal/store/postgres.go:115-145`,
  the `ON CONFLICT` at `:134-135`; in-memory equivalent
  `services/rates/internal/store/store.go:157-160` and `:179-195`).
  That key is why a partial save can resume instead of restarting.
- **A plan is created by an explicit action or not at all.**
  `UpsertRatePrice` refuses a night whose plan does not exist with
  `NOT_FOUND` (`services/rates/internal/store/store.go:188-191`), and
  that refusal is the screen's only signal that the plan is missing.
  `UpsertRatePlan` overwrites the stored description on a name
  conflict (`services/rates/internal/store/postgres.go:92-95`), so the
  screen never sends it as a precaution and never sends it twice for a
  plan that already exists. The user-visible path is: name the missing
  plan, offer the create action, post the name only, then retry the
  nights that were still pending (owner decision O-4).
- **The operation keys are names, so v1 locks them.** `UpsertRoomType`
  updates by type name (`services/rooms/src/pgstore.ts:138-172`,
  in-memory `services/rooms/src/store.ts:217-236`) and `UpsertRoom`
  updates by room number (`services/rooms/src/pgstore.ts:194-225`,
  in-memory `services/rooms/src/store.ts:237-262`). Changing a type's
  name in the form would therefore create a second type, so the name is
  read-only while editing (G1), and no screen offers a rename.
  Likewise a room is edited by its existing number. Features are
  preserved on a type edit because the screen never sends `features`
  and the store merges the stored object
  (`services/rooms/src/pgstore.ts:150-160`).
- **A blank floor means "keep the stored value", never "clear it".**
  An absent `floor` member leaves the stored floor in place
  (`COALESCE($3, floor)`, `services/rooms/src/pgstore.ts:213`;
  in-memory `services/rooms/src/store.ts:246`), while an empty string
  is stored as an empty floor label and then omitted from inventory
  rows (`services/rooms/src/server.ts:116-124`). The screen therefore
  sends no `floor` member when the field is blank — the same rule the
  wizard already follows (`app/src/views/OnboardingView.vue:928-933`)
  — and v1 offers moving a room between floors, never un-filing it
  (G5).
- **The role check is a product-surface rule, not enforcement.** The
  screen reads the signed-in role from the session store, exactly as
  the Admin console's cosmetic gate does
  (`app/src/views/AdminView.vue:482`, `app/src/stores/session.ts:22`,
  `:54`, `:63-71`). The rooms and rates operations check the session
  token and no role today, so this screen states the refusal in
  product wording and claims no server-side permission (G6;
  `NFR-SEC-1` unchanged; follow-up slice).

### 20.2 Explicit no-change statements

- The MVP capabilities keep their wording and targets: `FR-RMS-4`,
  `FR-RTE-1`, `FR-ADM-2`, `FR-ADM-3`, and `FR-ADM-4` gain a pointer
  to this section and keep their Given/When/Then conditions. What
  changes is where the desk performs the work, not what the
  capabilities promise.
- Operations and contracts are unchanged: no new operation, field,
  error code, state value, event, or schema. `UpsertRatePrice` and
  `UpsertRatePlan` carry no `actor` and the screen does not invent
  one; the actor the rooms operations require is the signed-in staff
  name the rest of the desk already sends.
- No new pricing semantics: seasons, child or derived rates,
  occupancy-based pricing, plan-level defaults, and tax or fee math
  stay out. The screen writes the existing per-night rows and nothing
  else (`FR-RTE-1`, sections 1.4 and 14).
- The booking refusal is unchanged: `FR-RTE-4` and the sold-out,
  restriction, and no-price refusals keep their conditions and
  wording, #589's `no_rate_price` / `no_rate_plan` mapping stays the
  Book screen's source of truth, and this screen consumes the same
  reason codes instead of introducing a second phrase.
- The three roles, what each may reach, and the role-set statement
  (section 3.2, `NFR-SEC-1`, `BR-35`) are unchanged. No server-side
  enforcement is added or claimed here.
- Money and dates keep their decided shape (section 14, `BR-43`):
  integer minor units on the wire, the desk VND display, ISO night
  dates, and an inclusive range computed on the hotel's calendar day
  (`NFR-TZ-1`).
- Print output is unchanged (`FR-BIL-4`, `NFR-DSK-2`): the screen has
  no print surface and its styling does not reach the print routes.
- No delete and no rename: no operation exists for either, so the
  screen offers neither (G1, G3, G4), and an owner request becomes a
  follow-up rather than an implied capability.
- The section 4 traceability table and its coverage count are
  unchanged (40 MVP capabilities mapped, 0 unmapped): this section
  adds no MVP capability. The handoff table in section 20.5 is
  separate.
- Sections 7 through 19 stand with their wording and targets
  unchanged; the change is additive. The one new business rule
  (`BR-44`) and the one new data-dictionary entry (Nightly price)
  record the per-night price granularity this screen relies on and
  introduce no behaviour beyond `FR-RTE-1` and `FR-RTE-5`.

### 20.3 Behaviour-scoped functional requirements

Ids use the `MGMT` (management screen) namespace, continuing the
slice-scoped pattern of sections 10 through 19. They constrain the new
desk screen only, and each maps to an accepted done-condition in
`AC-MANAGE-1..11`.

FR-MGMT-1 — One management entry inside the shared desk shell.
The manager reaches the rooms and rates setup from one tab, and the
rest of the shell is untouched.
Given a signed-in user of any hotel role; when they open the desk
shell; then a manage tab labelled `Quản lý` (VI) / `Manage` (EN) sits
immediately after `Rooms` and opens the screen at `/app/manage`, and
every other tab, route, the sign-in gate, and the print surfaces
behave exactly as before. Given the screen opens; when it renders;
then the tab label, the document title, the screen title, and the
intro resolve through the catalogue in the active locale, the shell
keeps its layout (brand the only shrinkable item, one nav row, the
`1200px` content column), and the design token set gains nothing.
Amendment (Refs #830): the screen also renders the approved board's
three numbered `h2` section headings above the card groups in setup
order — `1. Loại phòng` / `1. Room types`, `2. Phòng và tầng` / `2.
Rooms and floors`, `3. Giá theo ngày` / `3. Nightly prices` — at the
shared `18px` `h2` value, with the card `h3` titles and every
operation, control, empty/no-price state, and refusal path unchanged
(section 44, `FR-PAR-1`, `AC-PAR-1`).

FR-MGMT-2 — Staff can read every room type the property sells.
Given room types exist; when the manager opens the room-types section;
then every type appears once with its name, guest capacity, and bed
type, the heading carries the count, and a missing capacity or bed
type renders a muted placeholder rather than a guessed value. Given
the property has no room type; then the section shows the empty
sentence with the first action and no invented row. Given a type was
created or edited on this screen; when the Book screen next reads;
then the same `ListRoomTypes` result lists it, so the type is quotable
and bookable with no further step.

FR-MGMT-3 — The manager can create a room type and change an existing
type's capacity and bed type.
Given the room-type form; when the manager saves a name with an
optional guest count inside `1..20` (the form's sanity bound, while the
contract's only limit is a minimum of 1) and an optional bed type; then
the screen sends one `UpsertRoomType` carrying `name`, `actor`, and
only the fields that were filled, and the type persists. Given an
existing type is edited; when the save succeeds; then its features are
preserved because the screen never sends `features`, the name is
read-only while editing with the helper that a different name would
create a second type, and the change updates that type instead of
adding a second one. Given a save succeeds; then the form returns to
the create state, the list re-reads, the saved row shows the new
values, and a success line names the type. Given the name is blank or
the guest count falls outside `1..20`; then the screen names the field
and the correction in plain words and sends nothing. Server-side rule
(Refs #637): the `1..20` range above is the form's client sanity bound
only — the service refuses a present capacity that is not a whole
number of at least 1, and accepts any larger whole number the contract
admits (the manage form's `20` is not a server limit), naming
`capacity` and writing nothing on a refusal (section 39; `BR-69`,
`AC-CAP-1`, `AC-CAP-2`).

FR-MGMT-4 — The manager can add a room, or update an existing room's
type and floor, keyed by room number.
Given at least one room type; when the manager saves a room number
with a type and an optional floor, bed type, and guest count; then the
screen sends one `UpsertRoom` keyed by the number with that type's
name, the filled fields, and `actor`, so an existing number is an
update rather than a duplicate. Given the room did not exist; then it
is created in the state the service assigns and the screen writes no
state of its own. Given the floor field is blank; then the request
carries no `floor` member at all — never an empty string — so a stored
floor is not cleared from this screen. Given the save succeeds; then
the room list re-reads and the room appears under its floor, or under
the no-floor group when it has none, and a success line names the room
number. Given the selected type is unknown to the rooms service; then
the screen says in plain words that the type could not be found and
writes nothing.

FR-MGMT-5 — The manager can move a room to another floor without
changing anything else about it.
Given a room shown in its floor group; when the manager types a
different floor in that room's row and saves; then the screen sends
one `UpsertRoom` for that room number with the typed floor and the
row's chosen type, the list re-reads `ListRoomsByState`, and the room
renders under its new floor. Given the move succeeds; then the room's
state, current occupancy, and history are unchanged — a setup write
never transitions a room — and the Rooms map and the Book screen
report the new floor on their own next load. Given the read of one
room state fails; then that state's group renders as unavailable with
a plain sentence naming what could not be read plus a retry action,
and no room is dropped silently. Given a room has no stored floor;
then it sits in the no-floor section, and giving it a floor is a move
of that room, not a second room.

FR-MGMT-6 — Staff can read the stored nightly price of every night in
a selected range.
Given a room type, a rate-plan name, and a first and last night; when
the manager reads the range; then the screen shows one column per
night with the weekday, the desk date form, and the stored price in
the desk money shape, and a range longer than the visible page is
paged rather than truncated. Given a night has no stored price; then
its column shows the no-price state and never a price carried from a
neighbouring night, a default, or zero. Given a night's read fails for
another reason; then that column says the price could not be read.
Given the selected plan does not exist; then the section shows the
plan-missing state of `FR-MGMT-8` instead of prices. Given no visible
night has a price; then the section renders the empty state of
`FR-MGMT-9`.

FR-MGMT-7 — One save writes one nightly price row per night of an
inclusive range.
Given a room type, a rate-plan name, an inclusive first and last
night spanning at most 31 nights, and a whole amount in đồng within
the screen's accepted range (`0` to `100 000 000`, digits only); when
the manager saves; then the screen sends one `UpsertRatePrice` per
night in date order, each carrying the plan name, that room type's id,
the ISO night date, and the amount in integer minor units, and the
range includes both end dates (the 1st to the 7th writes seven rows).
Given the range exceeds 31 nights or the last night falls before the
first; then the screen refuses in plain words before anything is sent.
Given the amount is missing, not whole, or outside the range; then the
screen names the field and sends nothing. Given a save is in flight;
then the save and read actions are disabled and the action states its
progress, so a repeated click starts no second round. Given the save
finishes; then the price grid re-reads the saved range and a quote for
that room type and those dates returns the stored prices. Given the
save fails at a night; then `FR-MGMT-10` applies.

FR-MGMT-8 — An unknown rate plan is named and created only on an
explicit action.
Given the plan name the manager typed does not exist; when the first
night's write is refused as an unknown plan; then the screen says in
plain words that no rate plan carries that name and offers the create
action, and does nothing else. Given the manager chooses that action;
then the screen sends one `UpsertRatePlan` carrying the plan name only
and then retries the nights that were still pending. Given a plan
already exists; then the screen never re-sends `UpsertRatePlan` for it,
neither as a precaution nor before a save, because that operation
overwrites the stored description. Given the manager does not choose
the create action; then no plan is created and no night is written.

FR-MGMT-9 — A room type with no price for the dates is stated as not
open for booking, with the action that opens it.
Given no visible night has a stored price; when the manager reads the
prices section; then the section states that the room type is not open
for booking and that a price is needed for those dates, using the
vocabulary the Book screen already uses for the same condition
(`desk.book.room_type_not_operational`), and the price form stays
visible and usable inside that state. Given the empty state renders;
then no price is shown, implied, or shown as zero, and the state names
the action that opens the type for booking. Given a price is then
saved for those dates; when the desk quotes the type; then the quote
returns those prices and the Book screen offers the type for booking.

FR-MGMT-10 — A partial save states what was written and resumes where
it stopped.
Given a multi-night save; when a night's write fails; then the screen
stops, writes no further night, states saved-of-total in plain words,
names the first night that did not save, and offers a resume action.
Given the manager resumes; then the writes start at that first unsaved
night, so no night is written twice for the sake of retrying and no
night before it is skipped. Given the failure is reported; then the
nights already written stay written, and the screen never claims a
night saved that the operation did not confirm.

FR-MGMT-11 — A non-manager role gets the read-only screen and the
refusal in product wording.
Given a signed-in front-desk account; when they open the screen; then
every list renders, a plain notice states that the setup is visible
here and that only the owner or a manager can change it, and every
create and save action is disabled with the sentence that only the
owner or a manager can change rooms and prices and that a manager
should be asked. Given a front-desk account triggers a write anyway;
then the screen sends nothing. Given a write is refused by the server;
then the screen shows the same plain sentence and never an envelope
code, field name, or status number; an expired session follows the
existing expire-to-sign-in path. Given any role; then this gate is a
product-surface rule only — the operations check the session token and
no role today — so nothing on this screen claims server-side role
enforcement (`NFR-SEC-1` unchanged; the enforcement slice is the
recorded follow-up).

FR-MGMT-12 — Every state is worded in plain language in both locales.
Given any section; when it is loading, empty, unreadable, waiting on
valid input, refused, partially saved, or successfully saved; then a
plain sentence names what happened and the next action, no envelope
code, stack trace, or zero-filled row reaches the screen, and every
visible string resolves through the catalogue with VI and EN parity
(`NFR-DSK-1` holds).

### 20.4 Non-functional requirements delta: no-change statement

No new NFR is added. The existing NFRs cover the change:

- Internationalisation and catalogue coverage (`NFR-DSK-1` holds):
  this screen is a seventh desk surface, held to the same target —
  every visible string is a VI-primary catalogue key with EN parity,
  its keys ship in both `messages/en.json` and `messages/vi.json` per
  section PR with placeholders intact, and
  `script/catalogue-coverage-check.sh` stays green. The NFR's "six
  screens" wording names the desk-UI rollout set rather than an
  exhaustive screen list and is not reworded here; whether
  `product-owner` enumerates this surface there is their call.
- Touch and keyboard targets (`NFR-DSK-3` holds): the screen keeps the
  `44px` minimum target and the label-above-input pattern, so the
  same target applies to its controls by the same rule.
- Print isolation (`NFR-DSK-2` holds): the screen has no print
  output, and nothing on it reaches the existing print routes.
- Desk response (`NFR-PERF-1` holds): a screen load is at most one
  `ListRoomTypes` read plus the five `ListRoomsByState` reads the Rooms
  map already performs, a price grid read is one single-night
  `QuotePrice` per visible night and none for nights off the page, and
  one save writes at most 31 rows sequentially. No endpoint is added
  and nothing polls.
- Role-based access (`NFR-SEC-1` holds, not narrowed): the refusal on
  this screen is cosmetic, the operations still check the token only,
  and the enumerated operations, contracts, and stored values are
  untouched. Server-side role enforcement stays the recorded gap (G6)
  and is not claimed by this change.
- Audit (`NFR-AUD-1` holds): room-type, room, plan, and price writes
  flow through the services' existing events
  (`services/rooms/src/pgstore.ts` emits on the room-type and room
  writes, `services/rates/internal/store/postgres.go:110` and `:144`
  for plans and prices). The rates contracts carry no `actor`, and the
  rates store writes `created_by` / `updated_by` as `system`
  (`services/rates/internal/store/postgres.go:93`, `:133`), so a price
  or plan write is attributed to the service, not to a named staff
  member. That is today's behaviour, unchanged by this screen and
  recorded as a gap rather than papered over; adding an actor to the
  rate operations is a contract change outside this slice.
- Concurrency (`NFR-CON-1`, `NFR-CON-2` hold): a price write touches no
  availability record and a floor move changes no room state, so
  neither obligation is affected.
- Availability and offline behaviour (`NFR-AVL-1`, `NFR-SHL-3` hold):
  a read that fails offline renders the plain read-error state with a
  retry, and no write is queued or replayed later.
- Time and locale (`NFR-TZ-1`, `NFR-I18N-1`, `BR-43` hold): night dates
  travel as ISO and the inclusive range is computed on the hotel's
  calendar day; the desk money and date forms are the decided display
  shapes.

### 20.5 Traceability handoff for `qa-lead`

The implementation landed in #609, so the mapping below is the
merged-head one: every `FR-MGMT` item in 20.3 names a guard that
exists and passes, and no row is left as a promise for a later PR.
Sections 20.1–20.4 keep the wording they carried when they gated the
change, so their present-tense observations ("today", "nothing under
`app/src` calls ...") describe the tree before #609; this subsection
is the current statement of the traceability facts. Each citation was
resolved and spot-read at the merged head (`0d684f1`), and that head's
CI run `42725774632` is green, including `app-build` (the component
guards `M1`–`M10`) and `browser-e2e` (`app/e2e/manage.spec.ts`). Every
row traces to the #590 acceptance criteria and to this section's FRs.
`qa-lead` owns the same `M1`–`M10` ids, the per-section evidence rule
`MR-1`, and the matrix rows in
`docs/testing/rooms-rates-management-test-traceability.md` and
`docs/testing/traceability-matrix.md` section 11. The four T2
per-flow implementation diagrams (the range price write with partial
failure and resume, the floor move with read-back, the room-type
create/edit, and the refusal path) live with `architect` in
`docs/architecture/lld.md` section 19; this section does not duplicate
them.

| Item | Guard at the merged head (passing) | What the guard asserts |
|---|---|---|
| FR-MGMT-1 entry, tab, title | `M1` `app/src/views/ManageView.test.ts:271-311`; `app/src/router.test.ts:20-38` (ten routes, no route removed or renamed) and `:104-108` (`/manage` resolves to the screen); `app/src/App.vue:263-272` (`NAV_ITEMS`, eight tabs); `app/src/shell-restyle.test.ts:28-29` (`EN_NAV` / `VI_NAV` label arrays), `:205-225` (active tab per destination), `:226-248` (whole-shell locale switch); `app/src/shell-titles.test.ts:31-58` (per-screen titles, management case `:50-53`); `app/e2e/manage.spec.ts:65-75` | The screen title, intro, and three sections render in both locales with a plain read-error state; `Quản lý` / `Manage` sits immediately after `Rooms` in both locale arrays compared in order against the signed-in shell; the tab is active on `/manage`; the document title resolves through `desk.shell.doc_title_manage`; the sign-in gate, every other route, and the print surfaces are unchanged. The tab-position gap the earlier wording named is covered here, so no row carries a missing-guard note. Refs #830 adds the three numbered `h2` section headings above the card groups per section 44 (`FR-PAR-1`) |
| FR-MGMT-2 room-type list | `M2` `app/src/views/ManageView.test.ts:313-344`; parity `services/rooms/src/server.test.ts:105-135` (list with names and stable order, empty list); `app/e2e/manage.spec.ts:84-89` | One row per type with name, guests, and bed type under a heading carrying the count; a missing capacity or bed type renders the muted placeholder and never a guessed value; an empty database renders the empty sentence with the first action and no invented row; the type the manager just saved comes back through `ListRoomTypes` on the re-read and on the Book picker |
| FR-MGMT-3 create/edit a room type | `M3` `app/src/views/ManageView.test.ts:346-432`; parity `services/rooms/src/server.test.ts:68-103`, `services/rooms/src/pgstore.ts:138-192` (features merged when absent, `:157`), `services/rooms/src/store.ts:217-235`; `app/e2e/manage.spec.ts:78-89` | A save posts one `UpsertRoomType` carrying `name`, `actor`, and only the filled fields; an edit sends no `features` member so the stored features survive; the name field is read-only while editing; the list re-reads and shows the stored values with a success line naming the type; a blank name or a guest count outside `1..20` names the field and sends zero requests |
| FR-MGMT-4 add or update a room | `M4` `app/src/views/ManageView.test.ts:434-497`; parity `services/rooms/src/server.test.ts:149-202` (owner-defined room reaches inventory and availability), `:241-269` (stored floor in inventory rows), `services/rooms/src/pgstore.ts:194-263` (`:213` `COALESCE($3, floor)`), `services/rooms/src/store.ts:237-260` (`:246` keeps a stored floor, `:255` keeps a stored state), `services/rooms/src/server.ts:112-125` (a room with no floor omits the member); `app/e2e/manage.spec.ts:92-97` | A save posts one `UpsertRoom` keyed by number with the selected type's name, the actor, and a `floor` member only when the field is non-blank (never `''`); a new room appears in its floor group after the re-read; an existing number updates that room instead of adding a second one; the screen writes no room state of its own |
| FR-MGMT-5 floor move with read-back | `M5` `app/src/views/ManageView.test.ts:499-566`; parity `app/src/views/RoomsView.vue:460-495` (floor grouping plus the unknown-floor group), `:601-613`, `app/src/views/RoomsView.test.ts:495-525`; `app/e2e/manage.spec.ts:99-107` | Editing a row's floor and saving posts `UpsertRoom` for that number with the typed floor, then re-reads `ListRoomTypes` and the five `ListRoomsByState` reads merged by `roomId`; the room renders under the new floor with its state and occupancy unchanged and is not duplicated; a blank floor keeps the stored floor and sends no `floor` member; a failed state read renders that group unavailable with a plain sentence and a retry while the other groups still render |
| FR-MGMT-6 nightly price read | `M6` `app/src/views/ManageView.test.ts:568-662`; parity `app/src/views/BookView.vue:498-506` (the `no_rate_price` / `no_rate_plan` mapping), `services/rates/internal/store/store.go:265-274` (the priced-night refusal reason), `:395-401` (the plan-level refusal reason) | With a type, a plan name, and a first and last night, the grid renders one column per night with the weekday, the desk date form, and the stored price in the desk money shape; a night with no stored price reads the no-price state and never a carried, defaulted, or zero price; a failed read reads the could-not-read state; an unknown plan takes the plan-missing state instead of prices; a longer range pages seven nights at a time, each visible page issuing one single-night `QuotePrice` per visible night and none off-page |
| FR-MGMT-7 range write, one row per night | `M7` `app/src/views/ManageView.test.ts:664-751`; parity `services/rates/internal/store/postgres_test.go:46-89` (two nights become two `rate_prices` rows at `:56-70` and the quote follows), `services/rates/internal/handler/handler.go:141-168` (route and field validation), `services/rates/internal/store/postgres.go:114-145` (`:134-135` the upsert key); `app/e2e/manage.spec.ts:111-129` and `:141-151` | One save over an inclusive range posts one `UpsertRatePrice` per night in date order, each carrying the plan name, the room-type uuid, the ISO night date, and the amount in integer minor units; the 1st-to-7th range posts seven calls; a range longer than 31 nights or a last night before the first is refused in plain words with zero requests; a missing, non-integer, or out-of-range amount names the field and sends nothing; the save action is disabled while a write is in flight; the browser case writes three nights, re-reads the grid, and gets `QuotePrice.totalMinor` `120000000` for each night afterwards (acceptance criterion 4) |
| FR-MGMT-8 explicit plan creation | `M8` `app/src/views/ManageView.test.ts:753-861`; parity `services/rates/internal/store/postgres.go:83-101` (`:92-95` a name conflict overwrites the description), `services/rates/internal/handler/handler.go:119-139` (name-only payload is valid), `services/rates/internal/store/store.go:179-195` (`:188-191` unknown plan `NOT_FOUND`); `app/e2e/manage.spec.ts:115-125` | A first write refused as an unknown plan shows the plain plan-missing sentence plus the explicit create action and writes no further night; the create action posts exactly one `UpsertRatePlan` with the name only and then retries the nights still pending; declining creates no plan and writes no night; no plan is created before or as a precaution during a save |
| FR-MGMT-9 no-price empty state | `M9` `app/src/views/ManageView.test.ts:863-885`; reused keys `messages/en.json:424-425`, `messages/vi.json:424-425`; parity `app/src/views/BookView.vue:658-670` and `:498-506`, `app/src/views/BookView.test.ts:999-1059`; `app/e2e/manage.spec.ts:131-139` | When no visible night has a price, the section renders the not-open-for-booking title and body using the existing `desk.book.room_type_not_operational` keys (no second phrase), states that a price is needed for those dates, shows no price and no zero, and keeps the pricing form visible and usable inside the state |
| FR-MGMT-10 partial save and resume | `M8` `app/src/views/ManageView.test.ts:789-861` (the stop, the saved-of-total line, the named night, the resume); parity `services/rates/internal/store/postgres.go:134-135` (the upsert key that makes resume safe) | A failure at any night stops the loop with the nights already written left written, states saved-of-total, names the first night that did not save, and resumes from that night, so no night is written twice or skipped; a replayed click during the write starts no second round |
| FR-MGMT-11 refusal path | `M10` `app/src/views/ManageView.test.ts:887-952`; parity `app/src/views/AdminView.vue:482` (the cosmetic gate precedent), `app/src/views/AdminView.test.ts:465-485` (manager sees the console), `:487-516` (front-desk read-only with zero admin calls), `app/src/stores/session.ts:22`, `:54`, `:63-72` (role persisted beside the token), `app/src/api/client.ts:96-110` (`expireSession` and the single 401 path), `:168-183` (the 401 branch) | With a front-desk role, every list still renders, the plain notice states that only the owner or a manager can change the setup, and every create and save action is disabled with the plain refusal sentence; triggering a disabled action sends zero requests; a server refusal renders that same sentence with no envelope code, field name, or status number; a 401 follows the existing expire-to-gate path; owner and manager roles render the same screen with actions enabled and no refusal copy |
| FR-MGMT-12 states and catalogue | `script/catalogue-coverage-check.sh` (fail-closed: both catalogues, the eight byte-identical mirrors, 420/420 literal `t()` keys, eight nav `labelKey` entries); every `M1`–`M10` case asserts its strings in EN and VI, and `M1` at `app/src/views/ManageView.test.ts:271-297` flips locale on one mount and rejects `message-missing:` fallbacks; design-facts gate `app/e2e/design-facts.ts:499-528` (`NAV_TAB_ALLOWANCES`, one entry) with `app/e2e/design-facts.spec.ts:644-665` (order plus the allowance label) and `docs/technical/desk-ui-fact-schema.md` section 8 | Every loading, empty, read-error, validation, refusal, partial-save, and success state is a plain sentence in both locales with no envelope code, stack trace, or zero-filled row; only this screen's own keys are added to `messages/en.json` and `messages/vi.json` with placeholders matching; the single app-only nav tab stays inside its committed allowance and zero design tokens are added |
| Browser evidence | `app/e2e/manage.spec.ts:52-151` (the whole screen: tab and route `:65-75`, type create `:78-89`, room add and floor move `:92-107`, price range with the explicit plan creation `:111-129`, no-price empty state `:131-139`, per-night `QuotePrice` after `:141-151`); screenshots `docs/testing/evidence/590/before-manage-vi.png`, `docs/testing/evidence/590/after-manage-vi.png`, `docs/testing/evidence/590/after-manage-en.png` | The browser flow proves the screen performs the writes the seed used to perform; `app/e2e/desk-flow.ts:135-166` stays a precondition for other flows and is never cited as evidence for this screen |

### 20.6 Explicitly not specified here (plus gate dependencies)

- Implementation — the route, the view, the nav entry, the catalogue
  keys, the guards, the browser flows, and the VI/EN screenshots
  against the approved board section — is the downstream `dev` work,
  split one PR per section after `SPEC-GATE PASS`, not this section.
- The T2 UI-contract section is not written here: it lives with
  `product-owner` in `docs/product/rooms-rates-management.md` section
  10 (layout and navigation scope, component mapping, token scope,
  plain-words states, print rules), so requirements do not reword
  absent UI expectations.
- Acceptance criteria are `product-owner` work (`AC-MANAGE-1..11`),
  the LLD delta, the four per-flow implementation diagrams, and the
  G2/G6 decisions are `architect` work, and the guard mapping and
  traceability completion are `qa-lead` work.
- New reads (`ListRatePlans`, `ListRatePrices`), server-side role
  enforcement, deletes, room-type or room renames, clearing a floor
  back to un-filed, seed data and the install path, the booking
  refusal wording itself (`#589`), and new pricing semantics are out
  of scope. Adding either new read now would make the change T3 and
  need an ADR plus HLD delta, so the two gaps are recorded as
  follow-ups to keep it T2.
- The specified change is tier T2 (a reader-visible desk surface
  driving existing operations; no new subsystem, data model,
  endpoint, contract, or refusal reason). This section is its FR/NFR
  part; no implementation PR opens until `SPEC-GATE PASS` on the
  then-current head.

## 21. Stay check-out room-charge posting (Refs #600)

Requirements delta for the #600 change: the desk check-out posts the
stay's room charge at its own review step, before it presents a
balance, at the stay's frozen quoted total, one line per stay. The
obligation is not new — `FR-BIL-2` already requires nightly room
charges to be posted to the folio and `FR-BIL-1` already makes that
folio the stay's single running account — but nothing in the desk flow
performed it, so the obligation had no guard on the close: a charge
reached a folio only from the Folio screen or from the API desk loop
(`script/e2e-desk-loop.sh:365`), a stay the desk checked in and out
ended with a folio that never carried the room, that folio read
`0.00`, and `BR-17` correctly let the zero balance pass. The #588 lab
record classified this as **missing (charge posting)**, not a gate
bypass (`docs/testing/evidence/588/README.md` symptom 2c), and section
19.6 carried it as the one follow-up that change left open.

The decision lives with `product-owner` in
`docs/product/desk-ui-design-rollout.md` [section 6.14](../product/desk-ui-design-rollout.md)
(the five-part decision, the one-line-per-stay shape, the T2 UI
contract delta; tier T2 confirmed), recorded as D-24 in
`docs/project/decision-log.md`. The chosen posting point and its
per-flow diagram are named in the LLD
(`docs/architecture/lld.md` [section 20](../architecture/lld.md),
`architect`-owned). The binding done-condition is `AC-DSK-19` in
`docs/product/acceptance-criteria.md` [section 11](../product/acceptance-criteria.md),
which keeps `AC-FDK-2` and the #588 `AC-DSK-18` as they stand and
gains the posting pointer. This section records only the T2 spec-gate
requirements delta: the decision (21.1), the explicit no-change
statements (21.2), the FR delta (21.3), the NFR statement (21.4), the
traceability handoff with its per-flow diagram (21.5), and the gate
dependencies (21.6). No `docs/README.md` row flips: the six
requirements files this change touches are already `active`.

### 21.1 Decision: the review posts one room charge at the stay's frozen quote

Three posting points were candidates for a stay the desk checks in;
the decision picks the desk check-out review:

| Posting point | Verdict | Reason |
|---|---|---|
| A nightly background job | rejected | The repo runs no scheduler, and adding one is a new subsystem (T3) with its own restart, catch-up, and double-post semantics — a much larger change than the missing obligation. |
| The server-side close | rejected | The close stays the desk orchestration the #588 gate shaped: the desk decides on what it read, and Billing is told nothing the desk did not read (section 19). A server-side post would move money movement behind a call whose input the desk supplies anyway. |
| The desk check-out review | **chosen** | The review is the only route to the close, so every close presents a folio that carries the room it paid for, and the #588 gate then refuses an unpaid close on every route (`FR-CKO-4`). One write, one read, inside a step the operator already takes. |

The decided behaviour, in five parts:

- **The review posts before the balance is presented.** On the
  check-out review the desk reads the folio, posts the stay's room
  charge when the folio carries none, re-reads the folio, and only
  then shows a balance and the check-out route. No route to the close
  exists before that review (`FR-CKO-4` keeps every route gated).
- **The amount is the stay's own frozen quote.** The charge is the
  `priceBasis.totalMinor` of the booking the stay was checked in
  against (`FR-RTE-5`, `BR-13`), resolved through the reservation
  calendar entry that links the stay and read back as a booking — live
  stay rows carry no booking reference. Rates repricing, proration for
  early departure or extension, and any re-derivation from today's
  prices are out of scope (`BR-20` keeps recording the actual times and
  decides no money): the desk posts the price the stay was booked at.
- **One room-charge line per stay, never a second.** The line is one
  `nightly-room-charge` line for the stay, named for the room the stay
  held (or the plain room-charge name when the loaded room state
  cannot name it), posted under one key per stay so a repeated review
  replays instead of charging twice (`FR-BIL-2` fixes the item,
  amount, posting time, and balance movement, not a line-per-night
  split; section 19.4's concurrency statement holds unchanged). A
  folio that already carries a room-charge line — posted from the
  Folio screen or by the API desk loop — is left untouched, and a stay
  whose quoted total is zero posts nothing and reviews the folio as
  read, so a free stay still closes on the zero balance `BR-17`
  allows. A per-night breakdown of that one line is a separate
  folio-presentation decision and is not made here.
- **A charge that cannot be posted refuses the review.** A stay whose
  booking cannot be resolved refuses in one plain catalogue sentence
  naming the room charge and the next step; a room-charge post that is
  refused or fails ends the review in the plain panel error sentence
  for that refusal. Either way nothing is posted, no balance and no
  check-out route are presented, and the stay remains in house — a
  charge that did not land never reads as a reviewed folio.
- **The #588 gate is unchanged and becomes meaningful.** After the
  post, `BR-17` and `FR-BIL-7` govern exactly as written: a settled
  folio or a recorded, provenanced approval passes; an open balance
  without one refuses on every UI route; the confirm route still
  re-reads the balance. The lab case that opened #588 — a fresh folio
  reading zero and closing — now carries the room charge and refuses
  until it is settled or approved.

### 21.2 Explicit no-change statements

- The capabilities keep their wording and targets: `FR-BIL-2`
  gains an amendment pointer to this section (section 1.6) and keeps
  its Given/When/Then conditions, and `FR-BIL-1`, `FR-BIL-5`,
  `FR-BIL-7`, `FR-FDK-2`, and `FR-RTE-5` are untouched. What changes
  is where the desk performs the posting, not what the capability
  promises.
- No new MVP capability, story, or business scope enters the MVP
  count: section 4 keeps its 40 mapped capabilities and its coverage
  line, and only the `FR-BIL-2` handoff note gains the posting
  sentence. The #600 behaviour is numbered as slice-scoped
  requirements (`FR-CKP-*`, section 21.3) on the section 10–20
  pattern, and the #588 `FR-CKO-*` ids are unchanged.
- Contracts keep their fields and error cases:
  `PostCharge` (`stayId`, `itemKind`, `itemName`, `amountMinor`, the
  optional `idempotencyKey`, `actor`), `GetFolioBalance` (including
  the charge lines the review reads), and `GetReservation` (including
  the `priceBasis` total) are used as they are documented. The one
  contract-shape addition is the optional `stayId` link on a
  reservation calendar entry so a stay can be resolved to the booking
  it was checked in against; it is additive and optional, adds no
  operation, request member, or error code, and is recorded in
  `integration-contract-needs.md` section 3c. No schema, stored-value,
  or service-side derivation change is specified.
- No scheduler, no nightly job, no background catch-up, no payment
  capture, and no payment-method change (`BR-23`, `BR-27` stand).
- The check-out gate, the room release, and the refusal wording they
  use are the #588 slice unchanged (`FR-CKO-1`..`FR-CKO-5`,
  `AC-DSK-18`): the posting runs before the gate reads the balance and
  never inside or instead of it.
- Money, dates, and numbers keep their decided display shape
  (section 14); the balance line shows the same desk money form it
  already shows, and the posted line adds no display convention.
- Print output is unchanged (`FR-BIL-4`, `NFR-DSK-2`): the posting
  adds no print surface or route, and a printed invoice now shows the
  room line it was always meant to show, in the existing layout.
- Refusal semantics are unchanged for every other condition: the
  unknown-reference, unknown-room, already-closed, and generic error
  wordings fire on the same conditions with the same plain strings,
  and `FR-CUS-1`, `FR-RTE-4`, and the check-in refusals are
  untouched. The one new sentence (`desk.stay.refused_room_charge`)
  is owned by `product-owner` in rollout section 6.14.
- No role change: the three roles stay fixed (requirements section
  3.2), and the posting carries the signed-in staff member as `actor`
  under the existing audit rule (`NFR-AUD-1`, `BR-36`).
- Sections 7 through 20 stand with their wording and targets
  unchanged, except the `FR-BIL-2` amendment pointer in section 1.6,
  the section 4 handoff note, and the cross-reference note in section
  19.6.

### 21.3 Behaviour-scoped functional requirements

Ids use the `CKP` (check-out posting) namespace, continuing the
slice-scoped pattern of sections 10 through 20; `CKO` stays the #588
check-out release-and-gate namespace. They constrain the Stay
check-out review only, and each maps to an accepted done-condition in
`AC-DSK-19`.

FR-CKP-1 — The check-out review posts the stay's room charge before
it presents a balance.
Given an in-house stay whose folio carries no room charge; when staff
open the check-out review; then the desk posts exactly one
`nightly-room-charge` line for that stay, named for the room the stay
held or with the plain room-charge name when the loaded room state
cannot name it, with its amount equal to the stay's frozen quoted
total (`priceBasis.totalMinor`, `FR-RTE-5` — never a re-derived,
prorated, or today's-price figure), before any balance is shown; and
the balance the review then presents includes that line. Given a
review that cannot read the folio; then no charge is posted and the
review ends in the plain error state it already uses.

FR-CKP-2 — One room charge per stay, never a second.
Given a folio that already carries a room-charge line, whether it was
posted from the Folio screen or by the API desk loop; when staff
review the check-out; then nothing is posted and the review reads the
stored lines and balance as they are. Given a review repeated after a
post that landed; then the repeated review posts nothing and the stay
carries exactly one room-charge line. The desk never posts a second
room charge for the same stay by any route.

FR-CKP-3 — A zero quote posts nothing.
Given a stay whose frozen quoted total is zero; when staff review the
check-out; then no line is posted and the review proceeds on the folio
as read, so a free stay still closes on the zero balance `BR-17`
allows and no zero-amount line is invented.

FR-CKP-4 — A charge that cannot be posted refuses the review.
Given a stay whose booking cannot be resolved from the calendar it was
checked in against; when staff review the check-out; then the panel
refuses in one plain catalogue sentence naming the room charge and the
next step (check the booking, try again), with no technical code and
no raw envelope, nothing is posted, and no balance and no check-out
route are presented. Given a room-charge post the service refuses or
that fails; then the review ends in the plain panel error sentence for
that refusal, no balance and no check-out route are presented, and the
stay remains in house. In both cases the desk sends no `CheckOut`, and
a charge that did not land never reads as a reviewed folio.

FR-CKP-5 — The close that follows is gated on a settled or approved
folio.
Given a folio that now carries the posted room charge with a non-zero
balance and no valid recorded approval; when staff attempt the close by
the Check out button, the dialog confirm, or a replayed or double
click; then no `CheckOut` is sent, the stay remains in house, and the
plain open-balance refusal names the approval next step. Given a
settled folio, or an open balance with a recorded, provenanced
approval; then the close proceeds exactly as `FR-CKO-4` and
`FR-CKO-5` state. The posting never substitutes for the gate: a
zero-balance pass still requires the balance to be zero after the
posting step.

### 21.4 Non-functional requirements delta: no-change statement

No new NFR is added. The existing NFRs cover the change:

- Internationalisation and catalogue coverage (`NFR-I18N-1`,
  `NFR-DSK-1` hold): the one new string
  (`desk.stay.refused_room_charge`) is specified by `product-owner` in
  rollout section 6.14 and ships in `messages/en.json`,
  `messages/vi.json`, and the runtime mirrors with placeholders
  intact; every other state reuses an existing catalogue string, and
  `script/catalogue-coverage-check.sh` stays green.
- Desk response (`NFR-PERF-1` holds): a review that needs the charge
  costs one folio read, one calendar read, one booking read, one
  `PostCharge`, and one more folio read, all inside the action the
  operator already took; no read is added on screen entry, and
  nothing polls.
- Concurrency and safety (`NFR-CON-2`, `BR-11` hold): the posting
  takes no room assignment and changes no room state; the one-key-per-
  stay post makes a repeated or replayed review a replay rather than a
  second charge (`BillingService.postCharge` claims the key before it
  inserts), and the panel's in-flight guard keeps a double-clicked
  review a no-op.
- Audit (`NFR-AUD-1`, `BR-36` hold): the posted line records the
  acting staff member and its posting time under the existing charge
  event, and no audit event type is added or dropped.
- Cash and card only, and the settlement rule, are unchanged
  (`BR-23`, `BR-27`, `BR-17`).
- Availability and offline behaviour (`NFR-AVL-1` holds): the review,
  the post, and the refusal all run on the on-premise installation as
  when connected; a read that fails renders the plain read-error state
  and queues nothing.
- Time and locale (`NFR-TZ-1`, `NFR-I18N-1`, `BR-43` hold): the
  posting time is a stored timestamp with its UTC offset, the desk
  shows existing display forms, and the calendar read uses the stay's
  actual arrival day on the hotel's local calendar.

### 21.5 Traceability handoff for `qa-lead`

Each row traces to `AC-DSK-19` and to this section's FRs. Guards that
exist are cited `file:line` and must stay green; where no guard exists
yet the row names the missing guard explicitly and the implementation
PR must create it. The `StayView` guards below were
written by the implementation PR for #600 and are cited at its head
(`ao/hotel-mgmt-910/600-desk-checkout-room-charge`, commit
`1b43762`); `qa-lead` re-pins them at the merged head and owns the
matching rows in
`docs/testing/desk-ui-rollout-test-traceability.md`,
`docs/testing/traceability-matrix.md`, and the check-out cases in
`docs/testing/manual-qa-testsuite.md`.

| Item | Guard (on disk at the implementation head; a row marked missing is created by the implementation PR) | Handoff note for `qa-lead` |
|---|---|---|
| FR-CKP-1 post at the frozen quote | `app/src/views/StayView.test.ts:1207-1290` (review posts one `nightly-room-charge` line: item named for the room, `amountMinor` `120000` from the booking's `priceBasis.totalMinor`, `idempotencyKey` `room-charge:s-1`, then the balance line including it); `app/e2e/stay.spec.ts:78-103` (the browser flow posts its own charge: one line, amount equal to the quote total, item named for the stay's room) | The assertion must be "one line, at the booking's own quoted total, before a balance is presented". The browser case must not post the charge through the API any more — the desk performs it, and a seed-side post would mask a regression |
| FR-CKP-2 no second charge | `app/src/views/StayView.test.ts:1207-1290` (the repeated review at `:1281-1290` posts nothing), `:1291-1310` (a folio that already carries a room charge is left untouched, zero `PostCharge` calls) | The two cases are separate obligations: same-review replay, and a charge written before the review. One room-charge line per stay is the observable |
| FR-CKP-3 zero quote | Missing guard: no case covers a stay whose frozen quoted total is zero (nothing posted, the review proceeds on the folio as read, and the zero-balance close still passes). The implementation PR creates it | The case must prove both halves: zero `PostCharge` calls, and the review reaching the zero-balance clear state on the read folio |
| FR-CKP-4 unpostable charge refuses | `app/src/views/StayView.test.ts:1311-1357` (an unresolvable booking refuses the review: plain sentence, zero `PostCharge`, empty folio status, no Check out button, zero `CheckOut`); missing guard: no case covers a `PostCharge` the service refuses (for example `VALIDATION_FAILED`) or a transport failure, which must end the review in the plain panel error with no close route | The refusal must name the room charge and the next step in both locales and show no code or envelope; the failure case must assert the stay stays in house and the review leaves no check-out context behind |
| FR-CKP-5 gate unchanged after the post | `app/src/views/StayView.test.ts:1086-1206` (settled close still clears), `:1207-1290` (the posted charge opens the balance: plain open-balance refusal, approval form, disabled Check out, zero `CheckOut`), `:1358-1476` (approval route), `:1612-1676` (a charge added between review and confirm refuses on the confirm route), `app/src/views/desk-edge-guards.test.ts:970-1033` (the close still happens once and releases the departed room once) | The gate cases must run on a folio that carries the room charge, not on a zero read; the `desk-edge-guards` close case keeps its "exactly one release" assertion and gains the post-free default folio the PR's stub now returns |
| Catalogue parity | `messages/en.json`, `messages/vi.json`, the eight runtime mirrors; `script/catalogue-coverage-check.sh` | One new key in both locales with placeholders intact; the refusal string is the only new copy |
| Design-facts gate | `app/e2e/design-facts.spec.ts`, `app/e2e/design-facts.ts` Stay entry, `docs/technical/desk-ui-fact-schema.md` | The review state is flow state outside the fact schema, so no fact changes and the gate stays green with no fact edit; a fact edit means the implementation drifted into the resting render |

Per-flow implementation diagram (T2). The flow source is `product-owner`
section 6.14 and the `architect` code-edge diagram is LLD section 20;
this diagram is the requirements-side view, drawn from the same flow
and citing the review step it constrains:

```mermaid
flowchart TD
    A[Stay: departing stay picked, Review folio clicked] --> B[GetFolioBalance]
    B --> C{Folio already carries a nightly-room-charge line?}
    C -- yes --> G[Review the read lines, balance, and approval]
    C -- no --> D[Resolve the stay booking: QueryCalendar then GetReservation]
    D -- booking not resolvable --> R[Plain room-charge refusal; stay in house; no balance, no close route]
    D -- quoted total zero --> G
    D -- quoted total above zero --> F[PostCharge nightly-room-charge at priceBasis.totalMinor, key room-charge:stayId]
    F -- refused or failed --> E[Plain panel error for that refusal; stay in house; no balance, no close route]
    F -- posted --> H[GetFolioBalance again; the balance includes the charge]
    H --> G
    G -- balance zero --> I[Close clear; the close re-reads the balance, AC-DSK-18]
    G -- open balance with a provenanced recorded approval --> I
    G -- open balance without one --> J[Plain open-balance refusal naming the approval next step; approval form opens]
```

Failure/rollback path: an unresolved booking and a refused or failed
post both end the review with nothing posted, no balance, and no
check-out route, so the stay cannot be closed uncharged; a folio that
already carries the charge is never charged twice; and the whole
change reverts with the single implementation PR (view, guards,
browser flow, catalogue keys) because it carries no data migration,
no contract removal, no schema change, and no service deploy — folio
lines already written stay valid. `BR-17`/`FR-BIL-7` keep governing
the close whatever the posting does.

### 21.6 Explicitly not specified here (plus gate dependencies)

- Implementation — the review change, the guard rewrites, the browser
  flow, the catalogue keys, the evidence, and the LLD edge — is the
  downstream `dev` PR for #600, not this section.
- Acceptance criteria are `product-owner` work (`AC-DSK-19` plus the
  `AC-FDK-2` pointer and rollout section 6.14, which also carries the
  T2 UI contract so requirements do not reword absent UI
  expectations); the LLD section 20 posting point and per-flow
  diagram are `architect` work; the guard mapping and traceability
  completions above are `qa-lead` work.
- A nightly scheduler, a server-side close posting or any server-side
  re-derivation of the charge, rates repricing, proration for early
  departure or extension, payment capture, a per-night breakdown of
  the folio's room-charge line, and the retired legacy pages are out
  of scope; a scheduler or a server-side obligation would make the
  change T3 and need its own ADR.
- The decision-log entry D-24, the posting-time choice between the
  possible trigger moments, and the product wording of the refusal
  sentence stay with `product-owner`.
- The specified change is tier T2 (reader-visible desk behaviour
  inside one view: one write and one refusal state on a step that
  already exists; no new subsystem, data model, endpoint, gate,
  print, or stored-value change). This section is its FR/NFR part; no
  implementation PR opens until `SPEC-GATE PASS`.

## 22. Server-side check-out settlement gate (Refs #601)

Requirements delta for the #601 change: the check-out gate stops
deciding on what the request asserts and decides on the folio Billing
holds. The rule itself is not new — `FR-BIL-7` already refuses an
unpaid close without an authorised approval, `BR-17` already states
what counts as an approval, and `AC-DSK-18` with `FR-CKO-4` /
`FR-CKO-5` already pins the desk's every-route gate (section 19) — but
until now the gate's inputs were the caller's own
`folioBalanceMinor` and `openBalanceApproval`
(`services/stay/src/store.ts:148-168`, called at `:263`), and Billing
accepted any non-blank approver role
(`services/billing/src/main/java/com/hotel/billing/service/BillingService.java:255-262`).
A caller that bypasses the desk could therefore send a matching
balance plus an arbitrary approval and close an unpaid stay.

The #588 lab record classified exactly that as symptom 2(d) "server
trust, defence in depth" (`docs/testing/evidence/588/README.md`: a
check-out carrying a balance of `120000` and a `night-auditor` role
was answered `200`), and section 19.6 recorded it as the one follow-up
that change left open. The tier-T3 architecture delta — ADR-0005
(`docs/architecture/decisions/adr-0005-server-side-checkout-gate.md`,
proposed) and LLD section 21 — is the sibling `architect` handoff this
section words in requirements terms; `AC-CKO-1` / `AC-CKO-2` are the
matching `product-owner` conditions.

### 22.1 Decision: the close is decided on the folio Billing holds

The decided behaviour, in five parts:

- **Billing owns the folio facts, Stay owns the close, and the request
  asserts neither.** Billing is the only authority for a folio's
  balance and for the open-balance approval recorded against it; Stay
  is the only authority for the in-house to closed transition. A
  check-out request may say which stay it closes, which folio it
  presents, its actual departure time, and its idempotency key; a
  field that restates a Billing-owned fact is advisory input at most
  and never decides the close.
- **The folio is re-read on every route to the close.** Stay reads the
  stay's folio through `GetFolioBalance` with the caller's session
  forwarded, and uses the balance that read returns. The request's
  `folioBalanceMinor` is not shape-validated and not compared with the
  read: a request asserting zero against a folio that reads non-zero is
  refused, and one asserting a non-zero balance against a settled folio
  closes. The desk already behaves this way from the client side
  (section 19.3); the server now holds the same rule on its own.
- **The presented folio must be the folio the balance came from.** The
  `folioId` the desk presents as the final invoice must equal the folio
  Billing returns for that stay; a different one is refused rather than
  closed against a balance nobody verified for the presented invoice
  (one stay, one folio — `BR-21`).
- **An approval counts from the folio record, never from the request.**
  A non-zero balance passes only when the folio carries a recorded
  approval with a non-blank approver identity, a role from the hotel's
  fixed three (`owner`, `manager`, `front-desk`, requirements section
  3.2), and a recorded time. An absent, free-form, incomplete, or
  out-of-set record is refused with `SETTLEMENT_REQUIRED` and the stay
  remains in house. The recording side validates the same thing at
  write: an out-of-set role is refused there, and the recorded time is
  the service's own clock, never a value from the request.
- **An unreadable folio refuses the close.** A transport failure, a
  timeout, a 5xx, or an unwired client refuses with
  `UPSTREAM_UNAVAILABLE` (503) naming the upstream and operation, and
  the stay remains in house. A money fact is never served from a cached
  or assumed value; a Billing 4xx envelope is surfaced unchanged so a
  rejected session still reads `UNAUTHENTICATED`.

| Gate placement | Verdict | Reason |
|---|---|---|
| Keep trusting the request (status quo) | rejected | That is the finding: a desk-bypassing caller closes an unpaid stay with an arbitrary approval, and `BR-17` never holds on the server. |
| Move the gate into Billing as the deferred `RequestCheckoutGate` | rejected | Billing would need the stay state and would decide the transition Stay owns, reviving a deferred operation and adding a Billing to Stay read on the money path (`docs/technical/integration.md` F4). The check-out boundary stays where the state transition is. |
| Stay re-reads the folio and re-validates the record | **chosen** | The enforcement point is the transition itself, it reuses the existing `GetFolioBalance` and the fail-closed upstream pattern Reservations already uses for Rates, and it needs no new operation, schema, or stored value. |
| Reconcile after the fact from events | rejected | A reconciliation that runs after the close is not a gate: the stay is already closed and the room already released. |

### 22.2 Explicit no-change statements

- The capabilities keep their wording and targets: `FR-FDK-2` and
  `FR-BIL-7` gain a second amendment pointer to this section and keep
  their Given/When/Then conditions; what changes is who decides the
  close, not what check-out promises.
- The desk wording is untouched: `FR-CKO-1`..`FR-CKO-5` (section 19.3)
  and `AC-DSK-18` stand as written, and the same refusal conditions
  reach the desk through the same plain catalogue sentences. This
  section adds no desk state, no approver control, and no panel route.
- No new MVP capability, story, or business scope enters the MVP
  count: section 4 keeps its 40 mapped capabilities and its coverage
  line, and only the `Check-out` handoff note gains the server clause.
  The behaviour is numbered as slice-scoped requirements (`FR-CKS-*`,
  section 22.3) on the section 10–21 pattern.
- Charging policy is not re-decided. Section 21 keeps its posting point
  and its rejected server-side option: this change makes the gate
  server-decided, it does not move the room charge off the desk
  review, and it posts nothing.
- Authorization is not re-decided: which of the three roles may approve
  an open balance, and whether an approval is needed at all, stays the
  hotel's open-balance rule (requirements section 3.1). The fixed three
  roles stay fixed (section 3.2) and still travel as code, never as
  per-hotel config. This section validates only that a recorded
  approval is well formed and provenanced.
- No schema, table, migration, stored value, or event change is
  specified. `GetFolioBalance` keeps its shape and is now also read
  server-side; `CheckOut` keeps its fields, with `folioBalanceMinor`
  and `openBalanceApproval` becoming advisory (`architect` owns the
  contract edit and the error-set addition).
- Money, dates, and numbers keep their decided display shape
  (section 14), and print output is unchanged (`FR-BIL-4`,
  `NFR-DSK-2`): a refused close writes nothing, so no invoice or
  receipt changes.
- The approval's audit content is unchanged (`NFR-AUD-1`, `BR-36`): it
  keeps who approved, the role held, and when, and the recorded time
  now comes from the service clock.
- Sections 7 through 21 stand with their wording and targets unchanged,
  except the two amendment pointers in section 1, the section 3.1
  behaviour cell, the section 4 handoff note, and the section 19.6
  follow-up bullet.

### 22.3 Behaviour-scoped functional requirements

Ids use the `CKS` (check-out settlement) namespace, continuing the
slice-scoped pattern of sections 10 through 21; `CKO` stays the #588
desk release-and-gate namespace and `CKP` the #600 posting namespace.
They constrain the service that performs the close, and each maps to
an accepted done-condition in `AC-CKO-1` / `AC-CKO-2`.

FR-CKS-1 — The close is decided on the folio Billing holds.
Given a check-out request for an in-house stay, whatever balance or
approval object the request carries; when the close is decided; then
the service re-reads the stay's folio through `GetFolioBalance` with
the caller's session forwarded, and decides on the balance and the
approval that read returns; the request's `folioBalanceMinor` and
`openBalanceApproval` are advisory input that is ignored — not
shape-validated and not compared with the read — so a request
asserting a zero balance for a folio that reads a non-zero one is
refused, and a request asserting a non-zero balance for a folio that
reads zero closes. The close is never decided on a value the caller
supplied.

FR-CKS-2 — The folio presented as the invoice is the folio the balance
came from.
Given a close whose `folioId` differs from the folio Billing returns
for that stay; when the close is decided; then it is refused with
`CONFLICT` naming both folios and the stay remains in house. A stay
has exactly one folio (`BR-21`), so a mismatched pair is never closed
against a balance nobody verified for the presented invoice.

FR-CKS-3 — An approval counts from the folio record, never from the
request.
Given a read folio with a non-zero balance; when the close is decided;
then it passes only if the folio's recorded open-balance approval
carries a non-blank approver identity, a role from the hotel's fixed
three (`owner`, `manager`, `front-desk`, requirements section 3.2),
and a present, parseable recorded time; an absent, free-form (a string
or any non-object), incomplete, or out-of-set record is refused with
`SETTLEMENT_REQUIRED` — `reason` `no_approval` when none is recorded
and `approval_incomplete` when one is recorded without all three — and
the stay remains in house. Given staff record an approval through the
open-balance approval operation with a role outside the fixed three;
then the write is refused with `VALIDATION_FAILED` naming `role`, and
the recorded time is the service's own clock, never a body value.
Given a provenanced record; then the close proceeds exactly as
`FR-CKO-4`, `FR-CKO-5`, and `FR-FDK-2` state.

FR-CKS-4 — An unreadable folio refuses the close.
Given the folio read fails — transport failure, timeout, a 5xx, or no
Billing client configured; then the close is refused with
`UPSTREAM_UNAVAILABLE` (503) naming the upstream and the operation,
the stay remains in house, no state change and no check-out event are
written, and no room is released. Given a 4xx envelope from Billing;
then it is surfaced unchanged, so a rejected session still reads
`UNAUTHENTICATED`. A close never proceeds on a balance nobody
verified: the on-premise availability promise (`NFR-AVL-1`) does not
extend to an unverified money fact.

FR-CKS-5 — Every route to the close is gated, and a refusal changes
nothing.
Given a replayed `idempotencyKey`, a repeated click, or two paired
simultaneous closes; then the gate is evaluated before the replay is
served and before the conditional state flip, so every route to the
close is gated, a replay returns the original close only once its gate
passes, and paired simultaneous closes still resolve exactly one
winner with the loser refused `STATE_ILLEGAL` (`NFR-CON-2`). Given a
refused close of any kind above; then no stay state changes, no
check-out event is written, no idempotency record is stored, no room
is released, and the desk shows its existing plain refusal sentences
(the #588 strings, unchanged). Given a close that passes; then
`FR-CKO-1`..`FR-CKO-3` govern the release and its reporting exactly as
written.

### 22.4 Non-functional requirements delta: no-change statement

No new NFR is added. The existing NFRs cover the change:

- Internationalisation and catalogue coverage (`NFR-I18N-1`,
  `NFR-DSK-1` hold): no desk copy is added — the refusals reach the
  panel through the strings section 19.3 already specifies — and the
  service-side messages stay service catalogue entries, so
  `script/catalogue-coverage-check.sh` stays green.
- Desk response (`NFR-PERF-1` holds): a close costs one synchronous
  upstream read with a bounded timeout inside the action the operator
  already took; no read is added on screen entry and nothing polls.
- Concurrency and safety (`NFR-CON-2`, `BR-11` hold): the gate runs
  before the conditional flip, so a refused close releases nothing and
  paired simultaneous closes still resolve exactly one winner.
- Audit (`NFR-AUD-1`, `BR-36` hold): a refused close writes no audit
  entry, a committed close keeps the acting staff member, and the
  approval keeps who approved, the role held, and the recorded time.
- Security (`NFR-SEC-1`, `NFR-SEC-2` hold): the caller's session
  travels on the upstream read and a rejected session surfaces
  unchanged; role reach is untouched, so this is not an authorization
  change.
- Availability (`NFR-AVL-1` holds, with its scope clarified): the desk
  keeps working on-premise for every other step, and a close whose
  folio cannot be read refuses in the desk's existing plain error
  sentence rather than proceeding on an unverified balance.
- Time and locale (`NFR-TZ-1`, `NFR-I18N-1`, `BR-43` hold): the
  recorded time stays a stored timestamp with its UTC offset, and the
  desk shows the existing display forms.

### 22.5 Traceability handoff for `qa-lead`

Each row traces to `AC-CKO-1` / `AC-CKO-2`, to this section's FRs, and
to the #588 evidence record — its symptom 2(d) reproduction (a request
carrying `folioBalanceMinor` `120000` with `role` `night-auditor`
answered `200`, `docs/testing/evidence/588/README.md`) is the exact
payload this change must refuse. Guards that exist are cited
`file:line` against the tree this requirement was written on
(`0dcb68e`); where no guard exists yet, the row names the missing guard
and the implementation PR creates it, for `qa-lead` to re-pin at the
merged head.

| Item | Guard (on disk today; a row marked missing is created by the implementation PR) | Handoff note for `qa-lead` |
|---|---|---|
| FR-CKS-1 client balance ignored | `services/stay/src/server.test.ts:128-238` (the check-out block decides on the presented `folioBalanceMinor`: `:147-163` refuses on it and `:164-178` closes on it — the current trust being replaced); Postgres parity `:406-460` (`:430` refusal, `:435-451` closes on the presented approval). Missing guards: forged balance low (request `0`, Billing `6000` → 409 `SETTLEMENT_REQUIRED`, stay in house, no `stay.checked-out` event) and forged balance high (request `6000`, Billing `0` → 200 closed, proving the claim is ignored in both directions) | The pair is one obligation: the client value must be provably ignored up and down, not merely overridden in the unsafe direction |
| FR-CKS-2 folio mismatch | Missing guard: Billing returns a different `folioId` → 409 `CONFLICT` naming both, stay in house, no event | The presented invoice ref must be proven to be the folio the balance came from, not any folio of the stay |
| FR-CKS-3 approval provenance | `services/stay/src/server.test.ts:164-178` (the request's own object closes today — the hole); Postgres parity `:435-451`. Missing guards: absent, free-form (string), incomplete (no identity or no recorded time), and out-of-set role (`night-auditor`) each refused 409 `SETTLEMENT_REQUIRED` with `reason` `no_approval` / `approval_incomplete`, stay in house; a provenanced record (`owner`/`manager`/`front-desk` plus a recorded time) closes; Billing write side: an out-of-set `role` refused 400 `VALIDATION_FAILED` naming `role`, and a body-supplied time ignored while the record keeps the service-stamped time (`services/billing/src/main/java/com/hotel/billing/service/BillingService.java:302-313`) | The read-side cases must carry the malformed record on the folio, not in the request; the write-side case must prove the time is stamped, and the existing #588 desk case that records a provenanced approval must stay green |
| FR-CKS-4 unreadable folio | Missing guard: unreachable, timeout, 5xx, and unwired client each → 503 `UPSTREAM_UNAVAILABLE` naming upstream and operation, stay in house, no event, no release; a 4xx provider envelope surfaced unchanged (`UNAUTHENTICATED` stays `UNAUTHENTICATED`) | A close that cannot read the folio must never be reported as closed, and its refusal must not be mistaken for an open-balance refusal on the desk |
| FR-CKS-5 every route and replay | `services/stay/src/server.test.ts:179-211` (replay returns the original close, a second key is refused `STATE_ILLEGAL`), `:212-238` (paired simultaneous closes, one winner) — rewritten so the gate precedes the replay. Missing guard: a replay of a key whose folio went open after the first close is refused rather than returned | The replay case must prove the gate runs first; the paired case must prove a loser's refusal still writes no event |
| Desk flows stay green | `app/src/views/StayView.test.ts` (the #588 every-route gate, recorded-approval, and approver-role-select cases), `app/src/views/desk-edge-guards.test.ts` (one close, one release), `app/e2e/stay.spec.ts`, `script/e2e-desk-loop.sh` (its `CheckOut` step) — unchanged by this change | These trace to `AC-DSK-18`, `FR-CKO-4`, `FR-CKO-5` and must pass without a desk edit: no client assertion, copy, or control changes here |
| Evidence cross-reference | `docs/testing/evidence/588/README.md` (symptom 2(d), the `night-auditor` payload answered `200`) | The implementation PR re-runs that payload against the new close and records the `409`; the record is the before/after pair for this change |

Per-flow implementation diagram (T3). The architecture-side diagrams
are LLD sections 21.3 and 21.4; this is the requirements-side view of
the same flow, citing the code edges the `architect` named:

```mermaid
flowchart TD
    A[CheckOut: stayId, folioId, actualDeparture, idempotencyKey  store.ts:261-264] --> B[Validate stayId, folioId, actor]
    B --> C[Re-read the stay folio: GetFolioBalance with the caller token]
    C -- unreachable, timeout, 5xx, unwired --> U[503 UPSTREAM_UNAVAILABLE naming upstream and operation; stay in house]
    C -- 4xx envelope --> P[Surface the provider refusal unchanged]
    C -- read ok --> D{Returned folioId equals the presented folioId}
    D -- no --> K[409 CONFLICT naming both folios; stay in house]
    D -- yes --> E{Read balance zero}
    E -- yes --> H[Gate passes]
    E -- no --> F{Recorded approval: identity, role in the fixed three, recorded time}
    F -- no --> S[409 SETTLEMENT_REQUIRED, reason no_approval or approval_incomplete; stay in house]
    F -- yes --> H
    H --> I[Conditional in-house to closed flip, outbox event  store.ts:272-293]
    I --> J[200 closed with the presented invoiceRef]
    J --> R[Desk release and reporting unchanged  FR-CKO-1..FR-CKO-3]
    A -.-> N[Request folioBalanceMinor and openBalanceApproval: advisory, ignored]
```

Failure/rollback path: every refusal above leaves the stay in house
with no state flip, no `stay.checked-out` event, no idempotency record,
and no room released; the desk shows its existing plain refusal
sentences. The whole change reverts with the single implementation PR:
the desk keeps the section 19 gate, the advisory request fields stay
valid for the desk build that still sends them, and no data migration
exists in either direction (`BR-46`).

### 22.6 Explicitly not specified here (plus gate dependencies)

- Implementation — the Billing client, the gate rewrite, the guard
  rewrites, the contract edit, and the evidence re-run — is the
  downstream `dev` PR for #601, not this section.
- The desk panel is not touched: `AC-DSK-18`, `FR-CKO-1`..`FR-CKO-5`,
  the UI contract, and the copy all stand from #588, and no
  reader-visible UI change is specified here, so no new UI contract
  section applies.
- Acceptance criteria are `product-owner` work (`AC-CKO-1`,
  `AC-CKO-2`, the `AC-FDK-2` pointer, and the rollout spec);
  ADR-0005, LLD section 21, and the contract delta are `architect`
  work; the guard mapping and traceability completions above are
  `qa-lead` work; the rollback note is `release-manager` work.
- Out of scope: charging policy and the sibling charge-posting
  follow-up (section 21 / #600 stand as written); Billing's
  approval-write policy beyond provenance validation (an
  authorisation rule of its own); binding the asserted `actor` to the
  session token (residual risk R6); and any change to `ReleaseRoom`,
  the invoice, or the print surfaces.
- The specified change is tier T3 (the enforcement boundary moves into
  the service and adds one synchronous module-to-module read; the
  contract change is additive only). This section is its FR/NFR part;
  `ADR-0005` must move `proposed` to `accepted` with the owner and no
  implementation PR opens until `SPEC-GATE PASS` on #601.

## 23. Departure release and same-day reuse after check-out (Refs #646)

Requirements delta for the #646 change: a check-out completes the
booking behind the stay, so the departed booking stops counting as an
active booking and the departed room type is sellable and the departed
room reusable the same day. No capability is new — `FR-FDK-2` already
closes the stay and releases the room, `FR-RTE-2` already counts what
is still sellable, and `BR-1` already names `closed` as the
reservation's terminal state — but the requirements never said which
requirement performs the booking's completion, and never pinned which
bookings hold availability. Both gaps are wording and enforcement, not
policy: the owner-reported symptom (manual QA 2026-11-10) is a
lifecycle obligation that exists and was never carried out.

The scope decision, the as-built trace that isolates the layer holding
the stale state, and the binding done-conditions are `product-owner`
work: `docs/product/acceptance-criteria.md`
[section 15](../product/acceptance-criteria.md) (`AC-DEP-1`..`AC-DEP-5`,
the `AC-FDK-2` pointer, and the `DEP` domain code),
`docs/product/desk-ui-design-rollout.md`
[section 6.16](../product/desk-ui-design-rollout.md) (the desk delta and
the T2 UI contract), and D-26 in `docs/project/decision-log.md`. This
section words the requirements half: the decision (23.1), the explicit
no-change statements (23.2), the FR delta (23.3), the NFR statement
(23.4), the traceability handoff with its per-flow diagram (23.5), and
the gate dependencies (23.6). No `docs/README.md` row flips: every
requirements file this change touches is already `active`.

### 23.1 Decision: the close completes the booking, and only active bookings hold availability

As-built validation at this spec head, read-only — the isolated-lab
reproduction belongs in the implementation PR body:

- **Reservations has no terminal effect today.** The repository
  surface stops at create, get, query, check-in, modify, cancel, and
  no-show (`services/reservations/internal/store/store.go:109-117`),
  the operation endpoints are those same seven
  (`services/reservations/internal/handler/handler.go:122-286`), and
  only `confirmed` and `checked-in` count as active
  (`store.go:194-196`). Nothing closes a booking when a stay closes.
- **Stay closes only its own record.** `checkOut` flips the stay to
  `closed` and emits a `checked-out` event
  (`services/stay/src/store.ts:260-293`); it writes nothing on the
  reservation, so the booking keeps reading `checked-in`.
- **The booking guard therefore still sees the departed booking.**
  Create counts overlapping active rows (`store.go:214-227`) and
  Modify counts the same set (`:365-380`), so a departed booking whose
  recorded departure is today or later still consumes a sellable unit
  — the "no availability" refusal the owner hit.
- **Reads still name the departed booking as active.** The calendar
  query returns every overlapping row with its stored state
  (`store.go:274-291`), which is `checked-in` for a departed stay.
- **The room half is not stale.** `ReleaseRoom` moves the room
  `occupied -> vacant-dirty` (`services/rooms/src/store.ts:407-436`),
  the Rooms surface offers `Mark cleaned` and `Mark inspected`
  (`app/src/views/RoomsView.vue:168`, `:182`, `:737`, `:741`), and the
  Stay assignment list loads `vacant-inspected` rooms
  (`app/src/views/StayView.vue:1139-1140`). The same-day turnover path
  exists and is reachable; it is blocked only because the booking
  still reads active.

The decided behaviour, in five parts:

1. **The close completes the booking.** A check-out that commits puts
   the reservation behind that stay into the terminal `closed`
   (completed) state — the state `BR-1` and the accepted booking state
   machine already name — as part of the one close the desk already
   confirms. The desk sends no second action, and no new user-facing
   operation is added for this step. The booking is resolved through
   the stay link the reservation already carries (one stay link per
   reservation, `services/reservations/migrations/000002_schema.up.sql:33`),
   never guessed from the guest name or the dates; the stay link is
   kept, so history still points from the completed booking to the
   closed stay.
2. **Only active bookings hold availability.** The active set for
   availability, the booking guard, and the calendar's "already
   reserved" reading is `confirmed` and `checked-in`; a `closed`
   booking contributes nothing to the sellable count and blocks no
   new booking. Because the set is state-based and not date-based, an
   early departure releases the remaining nights from the moment the
   close commits, without rewriting the booking's dates: the dates
   keep recording what was booked, the state records that the stay
   ended.
3. **Completion is terminal and reads as completed.** A completed
   booking never returns to an active state: it cannot be checked in,
   modified, cancelled, or marked no-show, no reopen route or control
   exists, and a guest who returns the same day is a new booking. On
   every read — booking read-back, calendar, guest history — the stay
   appears as a completed booking, not as an active or checked-in one.
4. **The same-day turnover path is the desk path that already
   exists.** After the close the room reads `vacant-dirty`, the
   housekeeping buttons advance it to clean and then inspected, and
   the assignment list offers it; the room is assigned and the next
   guest checked in the same day with no manual state edit behind the
   UI and no new control. The inspected-only assignment rule (`BR-16`,
   `BR-28`) is unchanged, so same-day reuse never skips housekeeping.
5. **Every refused close completes and releases nothing.** A refused
   close — open balance without a provenanced approval (`BR-17`), a
   room charge that cannot be posted (`BR-45`), a settlement or
   unreadable-folio refusal (`BR-46`), an already-closed stay, or a
   replayed click — leaves the stay in house and the booking in its
   active state, with no room released and no completion recorded. A
   close that commits but whose completion cannot be recorded is
   reported in plain words without claiming the booking is completed,
   so the divergence is visible and named instead of silent.

| Option | Verdict | Reason |
|---|---|---|
| Status quo: the booking keeps `checked-in` after the stay closes | rejected | That is the defect: the departed booking holds a sellable unit, the calendar names it as active, and the desk cannot sell the same room type the same day. |
| A new `checked-out` reservation state beside `closed` | rejected | `BR-1` and the accepted booking state machine already name `closed` as the terminal state reached on check-out (`checked_in -> closed`). A second terminal state adds a lifecycle state and a migration for no product difference, and re-tiers the change. |
| The desk sends a second "complete the booking" action after the close | rejected | Two desk actions can split — the close commits and the second action is skipped or fails — which is exactly the divergence risk this change is meant to remove; the close is the trigger. |
| Rewrite the departed booking's departure date to the actual check-out | rejected | Dates are the booking's recorded commitment and its price basis (`FR-RTE-5`, `BR-13`); rewriting them edits history and still leaves the availability set stale for the untouched nights. |
| The close records the terminal state itself, on the one action the desk confirms | **chosen** | One trigger, one outcome, no new state, no schema migration and no backfill; the dates keep recording what was booked while the state removes the booking from the active set the moment the guest actually leaves. |

### 23.2 Explicit no-change statements

- The two MVP capabilities keep their wording and targets:
  `FR-FDK-2` and `FR-RTE-2` gain an amendment pointer to this section
  and keep their Given/When/Then conditions; what changes is that the
  booking half of the close is now stated as part of check-out, not
  what check-out or availability promise.
- No new MVP capability, story, or business rule enters the MVP
  count: section 4 keeps its 40 mapped capabilities and its coverage
  line, and only the `Check-out` and `Availability overview` handoff
  notes gain a clause. The behaviour is numbered as slice-scoped
  requirements (`FR-DEP-*`, section 23.3) on the section 10–22
  pattern.
- `business-rules.md` stands as written and is not edited: `BR-1`
  already makes `closed` the terminal reservation state reached on
  check-out, `BR-18` already requires the room release only for a
  close that committed, `BR-16` and `BR-28` already require a vacant,
  clean, inspected room for assignment, and `BR-17`, `BR-45`, and
  `BR-46` already decide every refusal. This change supplies the
  missing requirement wording and enforcement, not a new policy.
- The #588 release, the #600 room charge, and the #601 settlement gate
  are untouched: `FR-CKO-1`..`FR-CKO-5`, `FR-CKP-1`..`FR-CKP-5`,
  `FR-CKS-1`..`FR-CKS-5`, and `AC-DSK-18` / `AC-DSK-19` /
  `AC-CKO-1` / `AC-CKO-2` stand exactly as written, and every refusal
  they specify keeps refusing on the same conditions with the same
  plain words.
- The check-in side is unchanged: `FR-FDK-1` and `BR-16` / `BR-28`
  still require a ready room of the booked type, so same-day reuse
  never bypasses housekeeping and no dirty room is offered.
- No new field is specified on any operation, and no schema, table,
  migration, stored value, or event contract change is specified here.
  How the close records the completion — the operation that carries
  it, its error behaviour, and whether the service call or the event
  path carries it — is the `architect` lifecycle shape (LLD and the
  state diagram); the reproduction decides it.
- Money, dates, and numbers keep their decided display shape
  (section 14), and print output is unchanged (`FR-BIL-4`,
  `NFR-DSK-2`): the invoice a settled close presents is the same one.
- Catalogue and locales are unchanged on the decided path
  (`NFR-I18N-1`, `NFR-DSK-1`): no surface renders a booking-state
  label today, so a completed booking needs no new copy; a copy
  addition later follows the normal catalogue process.
- Sections 7 through 22 stand with their wording and targets
  unchanged, except the two amendment pointers in section 1, the
  section 3.2 lifecycle bullet, and the two section 4 handoff notes.
- No data backfill and no data repair is specified: the requirements
  describe behaviour from this change onward. Bookings already
  stranded in a live installation by the old behaviour are a
  `release-manager` operational note, not a silent data correction.

### 23.3 Behaviour-scoped functional requirements

Ids use the `DEP` (departure release) namespace, continuing the
slice-scoped pattern of sections 10 through 22; `CKO` stays the #588
desk release-and-gate namespace, `CKP` the #600 posting namespace, and
`CKS` the #601 settlement namespace. They constrain the check-out
slice — the close, the booking it completes, and the availability that
follows — and each maps to an accepted done-condition in
`AC-DEP-1`..`AC-DEP-5`.

FR-DEP-1 — The check-out completes the booking behind the stay.
Given an in-house stay linked to a reservation; when staff check the
guest out and the close commits; then that reservation reaches the
`closed` (completed) state as part of the same close, keeps its link
to the closed stay and its recorded dates, records who completed it
and when (`NFR-AUD-1`), and the completion is decided on the stay's
own link — never on a guest-name or date match. The desk sends no
second action and no separate user-facing operation is added for the
completion. Given a replayed or double-confirmed close; then the
booking is completed once and the replay returns the original close
without a second state change. Given a refused close of any kind;
then no booking state changes. Traces to: `AC-DEP-1`; US-FDK-2,
US-GST-1; `FR-FDK-2`; `BR-1`, `BR-18`.

FR-DEP-2 — Only an active booking holds availability.
Given reservations in any state and a request for a room type and
date range; when availability is computed, a new booking is guarded,
a booking is modified, or the calendar is read; then only `confirmed`
and `checked-in` bookings count as active: a `closed`, `cancelled`, or
no-show booking contributes nothing to the sellable count
(`FR-RTE-2`), triggers no "no availability" refusal, and blocks no
overlap. Given guest A departed today from a booking whose recorded
departure is today or later, and guest B books the same room type with
arrival today; then B's booking is accepted and no no-availability
refusal is caused by A's booking. Given B's same-day booking already
exists when A's early departure is recorded; then A's completion
unblocks B from that moment, with no edit to B's booking, no change to
any booking's dates, and no manual availability correction. Traces to:
`AC-DEP-2`; US-RES-1, US-RES-5, US-FDK-2; `FR-RES-1`, `FR-RTE-2`,
`FR-FDK-2`; `BR-1`, `BR-8`, `BR-9`.

FR-DEP-3 — A completed booking reads completed, and completion is
terminal.
Given a booking completed by a check-out; when staff read it through
the booking read-back, the reservation calendar, or the guest's
history; then it reads `closed` (completed) with its dates, room type,
and link to the closed stay kept, never `checked-in`, and the past
stay stays visible in the guest's history (`FR-GST-1`). Given staff
attempt to check in, modify, cancel, or mark no-show a completed
booking; then the attempt is refused with the module's existing state
refusal in plain words, the booking stays completed, and no new
refusal reason or code is specified by this change. Given a guest
returns the same day; then the return is a new booking. No reopen
route, operation, or control is added, and a completed booking never
returns to an active state. Traces to: `AC-DEP-4`; US-FDK-2;
`FR-FDK-2`, `FR-RES-5`, `FR-GST-1`; `BR-1`, `BR-18`.

FR-DEP-4 — The departed room is reusable the same day through the desk
path.
Given a room released by a committed close and reading
`vacant-dirty`; when housekeeping marks it clean and then inspected on
the desk's rooms surface (`FR-RMS-2`); then the room is offered in the
check-in ready-room list and the next guest can be assigned and
checked into it the same day (`FR-FDK-1`), with no manual state edit
behind the UI and no new control. Given the room is still dirty or
only clean; then it is not offered, so same-day reuse never skips
housekeeping (`BR-16`, `BR-28`). The release the close performs
(`FR-CKO-1`) and its reporting (`FR-CKO-2`, `FR-CKO-3`) are unchanged.
Traces to: `AC-DEP-3`; US-RMS-2, US-FDK-1; `FR-RMS-1`, `FR-RMS-2`,
`FR-FDK-1`; `BR-16`, `BR-18`, `BR-28`.

FR-DEP-5 — Every refused close completes and releases nothing, and a
split is never silent.
Given an in-house stay with an open balance and no provenanced
recorded approval, a room charge that cannot be posted, a presented
folio that is not the stay's folio, an unreadable folio, an
already-closed stay, or a replayed click; when staff attempt the
close; then it is refused exactly as sections 19, 21, and 22 specify,
the stay remains in house, the booking stays active, no room is
released, and no completion is recorded. Given a close that commits
and whose booking completion cannot be recorded; then the desk reports
the check-out in plain words and does not claim the booking is
completed, the booking read still shows it active, and the next step
is named, so the split is visible rather than silent — the same
honesty `BR-18` already requires for a room release that cannot be
confirmed. Traces to: `AC-DEP-5`; US-FDK-2; `FR-FDK-2`, `FR-BIL-7`;
`BR-17`, `BR-18`, `BR-45`, `BR-46`.

### 23.4 Non-functional requirements delta: no-change statement

No new NFR is added. The existing NFRs cover the change:

- Catalogue coverage and localisation (`NFR-I18N-1`, `NFR-DSK-1`
  hold): no new desk copy is required on the decided path — no surface
  renders a booking-state label today, and the completion-failure
  sentence is a copy addition through the normal catalogue process if
  the implementation needs one, in both locales with placeholders
  intact; `script/catalogue-coverage-check.sh` stays green.
- Desk response (`NFR-PERF-1` holds): the close costs one extra
  write (the booking's completion) inside the action the operator
  already took, well within the 3-second check-out bound; no read is
  added on screen entry and nothing polls.
- Concurrency and safety (`NFR-CON-1`, `NFR-CON-2`, `BR-11` hold):
  availability still counts active bookings before it accepts a new
  one, so completing a departed booking cannot create a
  double-booking; a paired simultaneous close still resolves exactly
  one winner, and only the winner completes the booking.
- Audit (`NFR-AUD-1` holds): the completion records who did it and
  when, and the trail is not editable through normal use.
- Retention (`NFR-RET-1` holds): a completed booking stays
  retrievable for the configured floor; this change makes the history
  read correct rather than removing anything.
- Availability on-premise (`NFR-AVL-1` holds): the completion runs
  inside the on-premise close between modules of the same
  installation; no outside connectivity is introduced or required.
- Time and locale (`NFR-TZ-1`, `BR-43` hold): the recorded dates are
  unchanged and any recorded completion time carries its UTC offset.
- Security and roles (`NFR-SEC-1` holds): no new function becomes
  reachable — the completion is performed by the close, not by a new
  user-facing operation with its own reach.

### 23.5 Traceability handoff for `qa-lead`

Each row traces to the #646 acceptance conditions and to this
section's FRs. Guards that exist are cited `file:line` against the
tree this requirement was written on; where no guard exists yet, the
row names the missing guard explicitly and the implementation PR
creates it, for `qa-lead` to re-pin at the merged head. The #588,
#600, and #601 guards listed as "stay green" must pass untouched.

| Item | Guard (on disk today; a row marked missing is created by the implementation PR) | Handoff note for `qa-lead` |
|---|---|---|
| FR-DEP-1 booking completed on the close | `services/stay/src/server.test.ts:128-238` (the check-out block: closes a settled stay, refuses an open balance, replays, paired closes), Postgres parity `:406-460`; `services/reservations/internal/store/store_test.go:31-70` (the state-filter pattern the guard needs) | Missing guard: a committed close completes the linked booking (state `closed`, stay link and dates kept, actor and time recorded), a replayed close completes once, and a refused close leaves the booking `checked-in`. The assertion must be "the booking of the stay that closed", not "some booking" |
| FR-DEP-2 active set and early departure | `services/reservations/internal/handler/handler_test.go:59-92` (desk loop books then is refused as overbooking), `services/reservations/internal/store/store_test.go:31-85` (paired booking winner, non-overlapping bookings), Postgres parity `postgres_test.go:106-138` | Missing guards: a `closed` booking overlapping a new same-type booking does not consume the unit; an early departure (recorded departure later than the close) unblocks a same-day booking that already exists; a `checked-in` booking still consumes it. The negative case (checked-in still blocks) is what proves the fix is the state, not a wider availability rule |
| FR-DEP-3 completed read and terminal | `services/reservations/internal/handler/handler_test.go:171-257` (lifecycle modify/cancel/no-show and calendar rows), `services/reservations/internal/store/store_test.go:151-172` (modify refused once checked in), `:265-303` (cancel refusals) | Missing guards: the booking read-back returns `closed`; the calendar row shows the completed state; check-in, modify, cancel, and no-show on a completed booking are each refused; no reopen operation exists in the surface |
| FR-DEP-4 same-day turnover reachable | `services/rooms/src/server.test.ts:271-301` (dirty to inspected, dirty-straight-to-inspected refused), `app/src/views/RoomsView.test.ts:290-348` (dirty to clean), `:349-405` (clean to inspected), `app/src/views/desk-edge-guards.test.ts:899-1025` (QA-EDGE-8: the dirty room is never offered and a close releases once), `app/src/views/StayView.test.ts:394-463` (ready-room preload and commit) | Missing guard: one same-day case chaining departed-dirty to clean, inspected, offered, assigned, and checked in, so the path is pinned end to end and not only per step |
| FR-DEP-5 refusals complete nothing | `app/src/views/StayView.test.ts:1086-1203` (review, check out, release, refresh), `:1530-1579` (open-balance gate), `app/src/views/desk-edge-guards.test.ts:899-1025` (one close, one release), `script/e2e-desk-loop.sh:419-424` (the loop's close and release expectations) | Missing guards: each refusal (open balance, unpriced room charge, folio mismatch, unreadable folio, already closed, replay) asserts the booking stays active and no room is released; a completion that cannot be recorded is reported without claiming completion |
| #588/#600/#601 desk behaviour stays green | `app/src/views/StayView.test.ts` (every-route gate, recorded approval, room charge review), `app/e2e/stay.spec.ts`, `script/e2e-desk-loop.sh` | These trace to `AC-DSK-18`, `AC-DSK-19`, `AC-CKO-1`, and `AC-CKO-2`; no desk copy, control, or flow is changed here, so they must pass without a desk edit |
| Catalogue and design facts | `messages/en.json`, `messages/vi.json`, `script/catalogue-coverage-check.sh`, `app/e2e/design-facts.spec.ts` | No new resting-render fact and no new key on the decided path; a key added for the completion-failure sentence ships in both locales and keeps the design-facts gate green |

Per-flow implementation diagram (T2). The architecture-side state
diagram and service design note are the `architect` handoff
(`docs/architecture/state-machine.md` already carries
`checked_in -> closed`); this is the requirements-side view of the same
flow, citing the code edges this section was written against:

```mermaid
flowchart TD
    A[Staff confirm the close in the desk panel  StayView.vue:1624-1631] --> B[Stay gate: folio re-read and approval re-validated  store.ts:260-276]
    B -- open balance, settlement, folio mismatch, unreadable folio, already closed, replay --> Z[Plain refusal; no state change, no completion, no release; stay in house and booking active  FR-DEP-5, FR-CKS-4]
    B -- gate passes --> C[In-house to closed flip and checked-out event  store.ts:277-292]
    C --> D[Complete the linked booking: terminal closed, actor and time recorded  FR-DEP-1]
    D -- recorded --> E[Booking leaves the active set  store.go:194-196]
    D -- cannot be recorded --> X[Plain report: checked out, booking still active, next step named; split visible  FR-DEP-5]
    E --> F[Availability, booking guard, and calendar count it as nothing  store.go:214-227, 274-291; FR-DEP-2]
    E --> G[Early departure releases the remaining nights with no date rewrite  FR-DEP-2]
    F --> H[Desk releases the departed room vacant-dirty  StayView.vue:1624-1631, store.ts:407-436]
    H --> I[Housekeeping marks clean then inspected  RoomsView.vue:737, :741]
    I --> J[Assignment list offers the ready room  StayView.vue:1139-1140]
    J --> K[Next guest checks in the same day  FR-FDK-1, BR-16, BR-28]
```

Failure/rollback path: every refusal on the gate leaves the stay in
house with no state flip, no completion, and no release; a committed
close keeps its closed state even when the booking completion cannot
be recorded, and the desk names the outcome instead of claiming a
completion that did not happen. The whole change reverts with the
single implementation PR: the state set is unchanged (`closed` already
exists in `BR-1` and the state machine), the desk keeps working against
a close that completes nothing extra, and no schema migration or data
backfill exists in either direction.

### 23.6 Explicitly not specified here (plus gate dependencies)

- Implementation — the completion operation or event path, the
  service call from the close, the guard rewrites, the desk
  error-state for a completion that cannot be recorded, and the lab
  reproduction record — is the downstream `dev` PR for #646, not this
  section.
- The lifecycle shape is the `architect` handoff: the state diagram
  edge, the LLD flow, whether the completion travels on a synchronous
  operation or the existing event path, and any additive contract
  text that shape needs. A shape that adds a state or a schema
  migration re-tiers the change to T3, and its rollback note moves
  into the implementation PR.
- Acceptance criteria are `product-owner` work (`AC-DEP-1`..`AC-DEP-5`,
  the `AC-FDK-2` pointer, and the section 6.16 UI contract), the guard
  mapping and traceability completions above are `qa-lead` work, and
  the operational note for bookings already stranded in a live
  installation is `release-manager` work.
- Out of scope: a reopen or "undo check-out" path; any new desk
  screen, control, or route; a re-derivation of the departed
  booking's price or dates; reporting/analytics changes on top of the
  completed state; an automatic data repair for existing stale rows;
  and backend contract additions the reproduction does not require (a
  follow-up instead).
- The specified change is tier T2 (an existing lifecycle obligation
  enforced across the check-out slice, reader-visible through the
  calendar and the same-day turnover, with no new state, subsystem, or
  schema). This section is its FR/NFR part; no implementation PR opens
  until `SPEC-GATE PASS` on #646.

## 24. Arrival room reassignment and stale-hold release (Refs #647)

Requirements delta for the #647 change: a guest expected in room 101
is checked into 102, and room 101 keeps reading occupied with a stale
stay link; the desk has no reassignment action to correct it and no
requirement says what happens to a room the check-in commit assigned
when a later step of that same commit does not land. No capability is
new — `FR-FDK-1` already checks a guest in against a ready room and
`FR-FDK-3` already moves an in-house guest with the history kept —
but the requirements never said which room a check-in commit may
assign, never said that a room the commit assigned is taken back when
the commit does not land, and never required the desk to carry the
move path `FR-FDK-3` promises. Those are wording and enforcement gaps,
not policy ones.

The scope decision, the binding done-conditions, and the T2 UI
contract are `product-owner` work: `docs/product/acceptance-criteria.md`
[section 16](../product/acceptance-criteria.md) (`AC-REA-1`..`AC-REA-5`,
the `AC-FDK-1` / `AC-FDK-3` pointers, and the `REA` domain code),
`docs/product/desk-ui-design-rollout.md`
[section 6.17](../product/desk-ui-design-rollout.md) (the scope
decision, the UI contract delta, and the 20 catalogue keys), and D-27
in `docs/project/decision-log.md`. This section words the requirements
half: the decision (24.1), the explicit no-change statements (24.2),
the FR delta (24.3), the NFR statement (24.4), the traceability
handoff with its per-flow diagrams (24.5), and the gate dependencies
(24.6). No `docs/README.md` row flips: every
requirements file this change touches is already `active`.

### 24.1 Decision: one desk path reassigns the room and releases the vacated one

As-built validation at this spec head, read-only — the
isolated-compose lab reproduction belongs in the implementation PR
body or an issue comment, per the issue's scope:

- **A booking carries no room number.** `CreateReservation` takes room
  type, dates, and price only (`contracts/http/CreateReservation.json`),
  so "the room the guest is in" is always the desk's assignment and
  never a booking fact.
- **Assignment is a plain room-state write.** `assignRoom` flips
  `vacant-inspected -> occupied` under one synchronous section and
  records the `stayLink` (`services/rooms/src/store.ts:361-405`), and
  nothing but an explicit `ReleaseRoom` moves that room out of
  `occupied` (`:407-431`). The room state machine reaches
  `vacant-inspected` only from `vacant-clean`, and `occupied` reaches
  only `vacant-dirty` (`:32-40`), so a stale hold cannot be walked back
  to ready through the housekeeping path — which is why the desk's
  only cure today is a manual state edit or a direct API call.
- **The release target already exists.** `ReleaseRoom` accepts an
  optional `toState` (`vacant-dirty` by default, `vacant-inspected`
  allowed, `occupied` refused) and refuses a room that is not occupied
  (`services/rooms/src/store.ts:407-431`;
  `contracts/http/ReleaseRoom.json`). A compensating release back to
  the ready state a failed attempt found is therefore expressible with
  the operation that exists; no contract addition is needed.
- **The check-in commit assigns first and never takes it back.** The
  commit assigns the chosen room (`app/src/views/StayView.vue:1249-1261`),
  then reads the booking (`:1281-1295`), then writes the in-house stay
  (`:1304-1323`), then confirms the reservation check-in
  (`:1325-1336`). Every refusal path in that window returns without
  releasing the room it just assigned, so a check-in that fails after
  the assignment leaves the room `occupied` with a `stayLink` no stay
  row answers — the reported stale hold.
- **The preload never assigns.** The arrival pick only reads the
  booking and the booked type's ready rooms
  (`app/src/views/StayView.vue:1117-1222`); the assignment happens in
  the commit. Switching rooms after a preload is therefore already
  honoured, and the defect is the commit that does not land plus the
  missing post-commit path; the lab reproduction records which path
  actually leaves the stale hold.
- **The panel has no move control, and the operation already works.**
  The v2 Stay panel is the two-card check-in/check-out board, and
  nothing under `app/src` calls `/v1/stay/MoveRoom` — a pin the restyle
  suite holds on purpose (`app/src/stay-restyle.test.ts:136-142`).
  `moveRoom` keeps the stay in house, refuses a same-room move and a
  closed stay, and keeps `fromRoomId`, `toRoomId`, and `movedAt` in the
  stay history (`services/stay/src/store.ts:332-376`), and the contract
  states that the assignment and release around it are the desk's own
  `AssignRoom` / `ReleaseRoom` calls (`contracts/http/MoveRoom.json`).
- **The preload and commit guards are intact and stay.** The
  #586/#596/#614 candidate-preload and commit-window guards are in
  place (`app/src/views/StayView.vue:1070-1223`, `:1337-1371`,
  `app/src/views/StayView.test.ts:2390-2666`); none of them handles
  the desk changing the room after a commit, which is the new half
  here.

The decided behaviour, in five parts:

1. **A check-in commit assigns only the room the guest is in.** The
   preload assigns nothing, and the commit assigns the room staff
   chose — never the room a preload bound — and records the stay link
   it is about to create. When a later step of that same commit does
   not land and no stay was recorded, the desk takes back the
   assignment in the same commit and returns the room to the ready
   (`vacant-inspected`) state it held before the attempt, so an
   aborted check-in leaves no room occupied with no stay behind it
   (`FR-REA-1`). A definitive refusal only: an unreadable outcome
   (transport failure, timeout, server error) releases nothing and is
   reported as an outcome to re-read, so a guest who did arrive is
   never left in a room the system has just handed back.
2. **One reassignment path serves the arrival-time swap and the
   mid-stay move.** The Stay screen carries the affordance
   `FR-FDK-3` already promises, and the two cases run the same
   mechanics: assign the target room, move the stay, release the
   vacated room — with the operations that exist
   (`AssignRoom`, `MoveRoom`, `ReleaseRoom`), no new operation, and no
   second mechanic for the desk to learn (`FR-REA-2`, `FR-REA-4`).
3. **Order: assign, move, release.** Assignment first, so a target
   that was just taken, is not ready, or is blocked refuses before
   anything moves; the stay write second, so the guest is recorded in
   the new room before the old room stops naming them; the release
   last, so the vacated room only becomes free once the stay no longer
   holds it. A release that ran first would leave the stay naming a
   free room — sellable to the next guest while someone is in it.
4. **The release target follows what actually happened.** A room a
   committed stay left goes to `vacant-dirty`, the same housekeeping
   state the check-out release produces (`FR-FDK-2`, `BR-18`). A room
   assigned by a commit that never became a stay goes back to
   `vacant-inspected`, the state it held, because nobody used it: a
   room is never sent to housekeeping for a guest who was never in it,
   and a used room is never left reading ready (`FR-REA-1`,
   `FR-REA-3`).
5. **The move is recorded and visible.** The stay history keeps the
   move with the from-room, the to-room, its time, and the actor, and
   the panel names both room numbers and the time in plain words when
   the move commits (`FR-REA-5`, `NFR-AUD-1`). No separate
   move-history read surface is specified: no operation exposes a
   stay's move rows today, so the durable record plus the desk receipt
   is the decided visibility, and a history list is a follow-up issue
   if the owner wants one.

| Option | Verdict | Reason |
|---|---|---|
| Status quo: the desk has no reassignment control and a failed commit keeps its assignment | rejected | That is the defect: a room the guest never occupied keeps reading occupied with a stale stay link, and the only cure is a manual state edit or a direct API call. |
| The desk calls `MoveRoom` alone and leaves the old room to a later manual release | rejected | The contract already says the desk owns the assignment and release around the move; the old room stays `occupied` with a stale stay link until someone remembers, which is the reported symptom. |
| Release the vacated room before the stay write | rejected | A refusal on the stay write would leave the guest recorded in a room the system has already freed, so the room is sellable while it is in use — a worse defect than the stale hold. |
| Send a room assigned by a failed commit to `vacant-dirty` | rejected | Nobody used that room; housekeeping work for an unused room loses a ready room and misstates what happened. The ready state it held before the attempt is the honest target. |
| Return a failed-commit assignment to ready by editing the room state directly | rejected | The room state machine allows `occupied -> vacant-dirty` only (`services/rooms/src/store.ts:32-40`), so this is the manual state edit that is itself the workaround; `ReleaseRoom`'s existing `toState` reaches `vacant-inspected` and keeps the state history. |
| A new backend operation or contract field for the swap | rejected | The three operations and the release target already exist; nothing in the as-built trace lacks what the desk needs. If the lab reproduction proves otherwise, the finding is recorded and a follow-up is filed instead of widening this change. |
| The desk path over existing operations, ordered assign -> move -> release, with a compensating release for a failed commit | **chosen** | One path for both the arrival-time swap and the mid-stay move, the guest is recorded in the new room before the old one frees, a failed attempt leaves no room occupied by it, and no lifecycle state, operation, or schema is added. |

### 24.2 Explicit no-change statements

- The two MVP capabilities keep their wording and targets:
  `FR-FDK-1` and `FR-FDK-3` gain an amendment pointer to this section
  and keep their Given/When/Then conditions. What changes is that the
  check-in commit's own room handling and the desk's move path are now
  stated as part of those capabilities, not what check-in or a move
  promise.
- No new MVP capability, story, or business rule enters the MVP
  count: section 4 keeps its 40 mapped capabilities and its coverage
  line, and only the `Check-in` and `Room moves` handoff notes gain a
  clause. The behaviour is numbered as slice-scoped requirements
  (`FR-REA-*`, section 24.3) on the section 10–23 pattern.
- `business-rules.md` stands as written and is not edited: `BR-16`
  and `BR-28` already decide which rooms may be assigned and that a
  room is only offered when it is vacant, clean, and inspected,
  `BR-19` already decides the move and the history it keeps, and
  `BR-18` already decides the check-out release. This change supplies
  the missing requirement wording and the commit ordering those rules
  imply, not a new policy. The compensating release of an attempt that
  never became a stay is worded as a requirement obligation
  (`FR-REA-1`, `FR-REA-3`) rather than as a room policy, because it is
  bookkeeping of an attempt that did not happen, not a rule about when
  a room may be sold.
- No lifecycle state is added: the room state set, its transitions,
  and the stay's `in-house` state are unchanged
  (`docs/architecture/state-machine.md`), and both release targets
  (`vacant-inspected`, `vacant-dirty`) already exist. A move never
  changes the stay's state (`BR-19`): the stay stays in house with its
  folio link.
- No new field, operation, or schema is specified: `ReleaseRoom`
  already carries `toState` (`contracts/http/ReleaseRoom.json`),
  `MoveRoom` already keeps the move (`contracts/http/MoveRoom.json`),
  and no table, migration, stored value, or event contract changes on
  the decided path. How the desk sequences the calls and compensates
  a failure is the `architect`/implementation shape.
- The booking is untouched: dates, price basis, room type, and guest
  are not modified by a reassignment (booking modification is
  `FR-RES-2`, a separate flow). The booking carries no room number
  before or after this change.
- The check-out side is unchanged: the #588 release, the #600 room
  charge, the #601 settlement gate, and the #646 departure release
  (`FR-CKO-*`, `FR-CKP-*`, `FR-CKS-*`, `FR-DEP-*`) keep their wording
  and their behaviour. A move releases the vacated room the same way a
  check-out does, and nothing else about a close changes.
- The #586/#596/#614 preload and commit-window guards stand
  (`AC-DSK-17`): this change adds the release ordering inside the
  commit window they already guard, and their guards keep running.
- The two-panel Stay board stands: one additive `Move room` card,
  nothing restyled, reordered, or re-labelled (section 24.3's FRs
  constrain behaviour; the layout, component, token, state, and copy
  statements are `docs/product/desk-ui-design-rollout.md` section
  6.17, and the ready-room scope of a move is any vacant, clean,
  inspected room because `BR-19` names no room type — the booked-type
  rule stays a check-in rule under `BR-16` and is not widened).
- Money, dates, and numbers keep their decided display shape
  (sections 12 and 14), and print output is unchanged (`FR-BIL-4`,
  `NFR-DSK-2`): no print surface or route is touched.
- Catalogue and locales: the move card and its refusal sentences are
  the one copy addition, they exist in both locales with placeholders
  intact (`NFR-I18N-1`, `NFR-DSK-1`), and `script/catalogue-coverage-check.sh`
  stays green. Refusal sentences are catalogue values, never a raw
  envelope code.
- No data repair is specified: requirements describe behaviour from
  this change onward. Rooms already stranded in a live installation
  are a `release-manager` operational note, not a silent data
  correction.
- Sections 7 through 23 stand with their wording and targets
  unchanged, except the two amendment pointers in section 1, the two
  section 4 handoff notes, and the amendments in the use cases,
  sequence diagrams, and data dictionary that carry the same
  obligation.

### 24.3 Behaviour-scoped functional requirements

Ids use the `REA` (reassignment) namespace, continuing the
slice-scoped pattern of sections 10 through 23; `FDK` stays the
lifecycle namespace for check-in and room moves. They constrain the
desk's room handling around a check-in commit and around a
reassignment, and each maps to an accepted done-condition in
`AC-REA-1`..`AC-REA-5`.

FR-REA-1 — A check-in commit assigns only the room the guest is in
and takes back the room it assigned when that commit does not land.
Given an arrival pick has preloaded the booked type's ready rooms and
staff then choose a different ready room; when the check-in commits;
then that commit assigns the chosen room only, never the room the
preload bound, and the room it assigns is the one the stay names.
Given the commit has assigned a room and a later step of that same
commit does not land while no stay was recorded — the booking read or
the stay write — and the failure is definitive; when the refusal
returns; then the desk releases the room it assigned in that same
commit back to the ready (`vacant-inspected`) state it held before the
attempt, reports the refusal in plain catalogue words, and leaves no
room occupied with no stay behind it. Given the stay write did land
and only the reservation check-in does not; then the room is not
released, because the guest is in house in that room and the stay
names it: the desk reports that outcome in plain words, leaves the
room occupied and the stay in house, and names the next step, so the
split is visible instead of silent (`BR-18`'s honesty, applied to the
stay's link). Given an unreadable outcome at any step (transport
failure, timeout, server error); then nothing is released, because the
outcome is unknown, and the desk names the room and asks staff to
reload and check it before acting again. A replayed or double-clicked
commit assigns once and releases at most the one assignment it made.
Traces to: `AC-REA-1`; US-FDK-1; `FR-FDK-1`; `BR-16`, `BR-28`,
`NFR-CON-2`.

FR-REA-2 — The desk reassigns a checked-in guest and releases the
vacated room in the same commit window.
Given a committed check-in in room 101; when staff reassign the guest
to room 102 through the Stay screen; then the target room is assigned
first, the stay then names room 102 and keeps its in-house state and
its folio link, room 102 reads occupied, and room 101 is released to
`vacant-dirty` last, in the same commit window, so the desk board and
the Rooms map show only room 102 occupied; and the move — from room
101 to room 102 with its time and the actor — is kept in the stay
history and shown to staff in plain words. The ordering is the
requirement, not an implementation detail: a target that was just
taken, is not ready, or is blocked refuses before the stay moves, and
the vacated room becomes free only after the stay no longer holds it,
so the desk never shows a freed room while a stay still names it.
Given the release of the vacated room fails after the move committed;
then the stay keeps room 102, the desk says the guest is in room 102
and names room 101 as still reading occupied, and it does not claim a
clean release. Traces to: `AC-REA-2`; US-FDK-1, US-FDK-3;
`FR-FDK-1`, `FR-FDK-3`; `BR-19`, `BR-28`.

FR-REA-3 — A refused or aborted reassignment leaves no room occupied
by the attempt.
Given a reassignment attempt; when it is refused before the target
room was assigned — the room was just taken, is not ready, or is
blocked, the guest is no longer in house, or a required pick is
missing; then nothing changes: both rooms keep the state they had, and
the refusal is one plain catalogue sentence that names the cause,
never an envelope code. Given it is refused after the target room was
assigned — the stay-side move refuses; then the desk releases that
target back to the `vacant-inspected` state it held before the
attempt, says the move was refused and that the target is free again,
and leaves no room occupied by the aborted attempt. Given that
compensating release itself fails; then the desk names the room that
still reads occupied, gives the reload-and-tell-the-manager next step,
and never claims the move happened. Given the outcome cannot be read
on either call; then nothing is released and the desk names both rooms
and asks staff to reload and check them before acting again. A
replayed or double-clicked move commits once and performs one
compensating release at most. Traces to: `AC-REA-3`; US-FDK-3;
`FR-FDK-3`; `BR-19`, `BR-28`, `NFR-CON-2`.

FR-REA-4 — A mid-stay move runs the same single path as the
arrival-time reassignment.
Given an in-house stay from an earlier day; when staff move the guest
to another vacant, clean, inspected room; then the old room becomes
`vacant-dirty`, the stay names the new room, and the move with both
room numbers and its time is kept in the stay history — through the
same single desk path, in the same order, with the same refusal and
compensating-release behaviour as the arrival-time reassignment, and
with the stay's in-house state and folio link unchanged. The desk
does not learn two mechanics for one correction, and no separate
mid-stay screen, route, or control exists beside that path. Traces
to: `AC-REA-4`; US-FDK-3; `FR-FDK-3`; `BR-19`.

FR-REA-5 — The reassignment is recorded, visible, and guarded on
every path.
Given a committed reassignment or mid-stay move; then the stay
history keeps the from-room, the to-room, the time, and the actor
(`NFR-AUD-1`), and the desk names both room numbers and the time in
plain words when the move commits, rather than leaving the correction
silent. Given the reassignment ships; then switch-after-preload,
switch-after-commit, the mid-stay move, and the partial-failure
ordering each carry a unit guard plus the e2e/lab guard the issue
asks for; the #586/#596/#614 preload and commit guards, the check-in
refusal guards, the #588 release, the #600 room charge, the #601
settlement enforcement, and the #646 departure release stay green;
every new string exists in both locales with placeholders intact and
the catalogue coverage check is green; and the one decided UI fact
this change adds — the move card the owner board does not carry — is
recorded as a decided addition in the design-facts comparison instead
of removing the screen from that comparison. Traces to: `AC-REA-5`;
`NFR-AUD-1`, `NFR-CON-2`, `NFR-I18N-1`, `NFR-DSK-1`; Refs #647.

### 24.4 Non-functional requirements delta: no-change statement

No new NFR is added. The existing NFRs cover the change:

- Catalogue coverage and localisation (`NFR-I18N-1`, `NFR-DSK-1`
  hold): the move card, its placeholders, and its refusal sentences
  are the one copy addition, they land in both locales with
  placeholders intact, and `script/catalogue-coverage-check.sh` stays
  green. No refusal renders an envelope code.
- Desk response (`NFR-PERF-1` holds): a reassignment is three
  existing writes inside the one action the operator took, and a
  check-in commit's compensating release is one extra write inside the
  3-second check-in bound; no read is added on screen entry and
  nothing polls.
- Concurrency and safety (`NFR-CON-1`, `NFR-CON-2`, `BR-11` hold): the
  target assignment keeps the atomic conditional write, so a room just
  taken refuses before the stay moves and a paired simultaneous move
  keeps exactly one winner; releasing only after the stay write means
  a freed room is never sellable while the stay still names it.
- Audit (`NFR-AUD-1` holds): the move records who did it and when, and
  each room state change records its actor; the trail is not editable
  through normal use. A dedicated on-screen history list stays Later,
  as `NFR-AUD-1` already says.
- Retention (`NFR-RET-1` holds): the move stays retrievable with the
  stay it belongs to and history is added, never removed.
- Availability on-premise (`NFR-AVL-1` holds): the assignment, move,
  and release are calls between modules of the same installation; no
  outside connectivity is introduced or required.
- Time and locale (`NFR-TZ-1`, `BR-43` hold): the move time is stored
  with its UTC offset and shown on the hotel's local date and time.
- Security and roles (`NFR-SEC-1` holds): no new function becomes
  reachable — the move card is a desk function under the same role
  reach as check-in and the mid-stay move (`FR-ADM-2`, `BR-19`); it
  adds no route, account, or permission.

### 24.5 Traceability handoff for `qa-lead`

Each row traces to the #647 acceptance conditions and to this
section's FRs. Guards that exist are cited `file:line` against the
tree this requirement was written on; where no guard exists yet, the
row names the missing guard explicitly and the implementation PR
creates it, for `qa-lead` to re-pin at the merged head. The check-in,
check-out, settlement, and departure guards listed as "stay green"
must pass untouched.

| Item | Guard (on disk today; a row marked missing is created by the implementation PR) | Handoff note for `qa-lead` |
|---|---|---|
| FR-REA-1 commit assigns the chosen room and takes back a failed commit's assignment | `app/src/views/StayView.test.ts:394-463` (ready-room load and one-click commit), `:555-599` (single candidate auto-select), `:1029-1058` (taken room refusal), `:1059-1085` (already-checked-in refusal), `:2253-2279` (double-clicked check-in assigns once), `services/rooms/src/server.test.ts:328-381` (paired simultaneous assignments, idempotent replay) | Missing guard: a commit refused after the assignment asserts one `ReleaseRoom` with `toState: "vacant-inspected"` and the plain refusal sentence, and the room not left `occupied`; the same for a definitive stay-write refusal; and a refused reservation check-in after a committed stay asserts the room stays `occupied` with the stay in house; and an unreadable step asserts no release call. The switch-after-preload half is already pinned by the room pick; assert it explicitly so the preload cannot start assigning |
| FR-REA-2 reassignment releases the vacated room | `services/rooms/src/server.test.ts:455-500` (the room move end to end on the rooms side: assign 102, release 101 `occupied -> vacant-dirty`, walk it back to inspected), `services/stay/src/server.test.ts:240-258` (move keeps both rooms and the time in history), `script/e2e-desk-loop.sh:338-349` (assign, move, release on the desk loop) | Missing guard: the desk path for a switch after a committed check-in — 102 occupied, 101 vacant-dirty, the board and Rooms map showing only 102, and the move receipt naming both rooms; assert the call order (assign, move, release) rather than only the end states |
| FR-REA-3 no room occupied by an aborted attempt | `services/rooms/src/server.test.ts:328-354` (one winner on paired assignment), `:355-381` (idempotent assignment), `services/stay/src/server.test.ts:259-292` (move refused for unknown, closed, and same-room stays), `services/rooms/src/store.ts:407-431` (release refuses a non-occupied room) | Missing guards: refusal after the target assignment runs the compensating release to `vacant-inspected`; a compensating release that fails names the room and claims no move; refusal before the assignment changes nothing; a replayed move performs one compensation at most; the refusal sentences are catalogue values in both locales |
| FR-REA-4 mid-stay move on the same path | `services/stay/src/server.test.ts:241-258`, `:259-292`, Postgres parity `:406-460`; `app/src/views/StayView.test.ts` (no move card today — the source pin at `app/src/stay-restyle.test.ts:120-151` records its absence) | Missing guard: an earlier-day in-house stay moved through the desk path keeps its in-house state and folio link, releases the old room, and uses the same mechanics as the arrival-time swap |
| FR-REA-5 recorded, visible, and guarded | `messages/en.json`, `messages/vi.json`, `script/catalogue-coverage-check.sh`, `app/e2e/design-facts.spec.ts` (the Stay screen's design facts), `app/src/stay-restyle.test.ts:120-151` (the retired-hook pin that must be re-pinned for the move card and `MoveRoom`), `app/src/views/desk-edge-guards.test.ts:899-1025` (QA-EDGE-8), `:1449-` (the same-day reuse chain), `app/e2e/stay.spec.ts:30` | Missing guard: the move receipt and the recorded move (from, to, time, actor); the design-facts record for the one additive card; the e2e/lab guard the issue asks for; the retired-hook pin re-pinned to the new decided card rather than deleted |
| #586/#596/#614 and #588/#600/#601/#646 stay green | `app/src/views/StayView.test.ts:2390-2537`, `:2538-2666` (commit-window preload), `:1086-1206` (check-out release), `:1281-1362` (room charge), `script/e2e-desk-loop.sh` | These trace to `AC-DSK-17`, `AC-DSK-18`, `AC-DSK-19`, `AC-CKO-1`, `AC-CKO-2`, and `AC-DEP-1`..`AC-DEP-5`; no desk copy, control, or flow they pin changes here, so they must pass without a desk edit |

Per-flow implementation diagrams (T2). These are the requirements-side
views, citing the code edges this section was written against; the
service-side shapes and the architecture diagrams are the `architect`
handoff.

Arrival check-in commit (happy path and failure/rollback path):

```mermaid
flowchart TD
    A[Arrival pick preloads the booking and the booked type's ready rooms; assigns nothing  StayView.vue:1117-1222; FR-REA-1] --> B[Staff pick the room and click Check in  StayView.vue:1224-1247]
    B --> C[Assign the chosen room under the atomic conditional write  StayView.vue:1249-1261; store.ts:361-405]
    C -- room just taken --> Z1[Plain refusal, no room assigned, picker reloads  FR-REA-1]
    C -- assigned --> D[Read the booking  StayView.vue:1281-1295]
    D -- definitive refusal --> R1[Release the assigned room back to vacant-inspected  store.ts:407-431; FR-REA-1]
    D -- unreadable --> R2[No release; name the room and ask to reload  FR-REA-1]
    D --> E[Write the in-house stay naming the room  StayView.vue:1304-1323]
    E -- definitive refusal --> R1
    E -- unreadable --> R2
    E --> F[Confirm the reservation check-in  StayView.vue:1325-1336]
    F -- refusal after the stay committed --> X[Stay in house in the room; report the split, release nothing  FR-REA-1]
    F -- confirmed --> G[Stay in house in the chosen room; the room reads occupied  FR-REA-1]
    R1 --> H[The panel says the check-in was refused and the room is free again  FR-REA-1]
    R1 -- compensating release fails --> R2
```

Reassignment and mid-stay move (happy path and failure/rollback path):

```mermaid
flowchart TD
    A[Staff pick a guest in house and a ready room, then Move guest  rollout 6.17; FR-REA-2, FR-REA-4] --> B[Assign the target room  room store.ts:361-405]
    B -- just taken, not ready, or blocked --> Z1[One plain refusal; nothing moved; picker reloads  FR-REA-3]
    B -- assigned --> C[Move the stay: fromRoomId, toRoomId, movedAt  stay store.ts:332-376]
    C -- refused: not in house or same room  stay store.ts:350-357 --> Z2[Release the target back to vacant-inspected  room store.ts:407-431; FR-REA-3]
    Z2 -- release fails or is unreadable --> Z3[Name the room that still reads occupied; never claim the move  FR-REA-3]
    C -- moved --> D[Release the vacated room to vacant-dirty  room store.ts:407-431; FR-REA-2]
    D -- release fails after the move --> Z4[Stay names the new room; the old room is named as still occupied  FR-REA-2]
    D -- released --> E[The board and the Rooms map show only the new room occupied  FR-REA-2]
    E --> F[Desk names both rooms and the time; the move rows keep actor and time  FR-REA-5]
    C -- unreadable outcome --> Z5[Nothing released; name both rooms and ask to reload before acting  FR-REA-3]
```

Failure/rollback path: every refusal before the target assignment
changes nothing; a refusal after it runs exactly one compensating
release back to the ready state the room held, and a compensating
release that fails is named rather than hidden; an unreadable outcome
releases nothing and is reported as an outcome to re-read; a release
that fails after the move committed leaves the stay in the new room
and names the old room as still occupied. Rolling the change back is
the single implementation PR: the desk stops calling operations that
already exist, the two-panel Stay screen and its guards return as they
were, and rooms stranded by a move in the reverted build are cleared
through the existing desk release. No schema migration and no data
backfill exists in either direction.

### 24.6 Explicitly not specified here (plus gate dependencies)

- Implementation — the desk call sequence, the compensating-release
  wiring, the error-state rendering, the exact refusal wording already
  catalogued in rollout section 6.17, and the lab reproduction record —
  is the downstream `dev` PR for #647, not this section.
- The technical shape is the `architect` handoff: the LLD sequence for
  assign -> move -> release and its compensation, the service-side
  error mapping, the per-flow diagrams in `docs/architecture/`, and
  any additive contract text the shape needs. A shape that adds a
  state, an operation, or a schema migration re-tiers the change and
  moves its rollback note into the implementation PR.
- Acceptance criteria are `product-owner` work (`AC-REA-1`..`AC-REA-5`
  and the `AC-FDK-1` / `AC-FDK-3` pointers), the UI contract and copy
  table are `product-owner` work (rollout section 6.17), the guard
  mapping above is `qa-lead` work, and the operational clearance for
  rooms already stranded in a live installation is `release-manager`
  work.
- **Resolved cross-reference.** `AC-REA-1` releases the assigned room
  when the check-in leaves no stay behind ("the booking read or the
  stay write", `docs/product/acceptance-criteria.md:1234-1240`), and a
  check-in that lands the stay keeps the room occupied because the live
  stay names it; the post-stay reservation-link split is stated in the
  same condition. This section's release wording follows that
  condition — no open point remains between the two.
- Out of scope: changing booking dates, price, room type, or guest
  data; a drag-and-drop, swap-with-another-guest, or multi-room move;
  a dedicated move-history list view (no read operation exposes the
  move rows — a follow-up if the owner wants one); redesigning the
  Stay panel beyond the one additive move card; a data repair for
  rooms already stranded in a live install; and any new backend
  operation or contract field the reproduction does not require (a
  follow-up instead).
- The specified change is tier T2 (a reader-visible desk action over
  room and stay state, delivered with existing operations, with no new
  state, subsystem, or schema). This section is its FR/NFR part; no
  implementation PR opens until `SPEC-GATE PASS` on #647.

## 25. Booking management desk view (Refs #648)

Requirements delta for the #648 change: owner manual QA (2026-11-10)
found that the desk has no booking-management view — staff cannot list
the bookings for a range of nights with the guest, the room type, the
dates, and the price, and a booking is not browsable again after its
confirmation. No capability is new: `US-RES-5`, `FR-RES-5`, and
`AC-RES-5` already promise that staff see reservations across dates and
room types on one screen and that selecting one shows its reference,
guest, and price; the requirement was never given a surface. The
requirements were also silent on the two things that surface needs
stated — how the screen's inclusive night range maps onto the calendar
read the service serves, and what the screen shows when one of its
reads fails — so this section words them.

The scope decision, the binding done-conditions, the T2 UI contract,
and the EN+VI copy are `product-owner` work:
`docs/product/booking-management-view.md`
[screen spec](../product/booking-management-view.md) (active),
`docs/product/acceptance-criteria.md`
[section 17](../product/acceptance-criteria.md) (`AC-BMV-1`..`AC-BMV-7`),
`docs/product/desk-ui-design-rollout.md`
[section 6.18](../product/desk-ui-design-rollout.md) (the desk delta and
the catalogue keys), and D-28 in
`docs/project/decision-log.md`
[the decision log](../project/decision-log.md). This section words the
requirements half: the decision (25.1), the explicit no-change
statements (25.2), the FR delta (25.3), the NFR statement (25.4), the
traceability handoff with its per-flow diagram (25.5), and the gate
dependencies (25.6). No `docs/README.md` row flips: every requirements
file this change touches is already `active`.

### 25.1 Decision: one read-only register over the operations that exist

As-built validation at this spec head, read-only — the lab
reproduction of the read path belongs in the implementation PR body or
an issue comment, per the issue's scope:

- **No screen lists bookings.** `app/src/router.ts:45-118` registers
  the desk, book, stay, onboarding, rooms, manage, folio, print, and
  admin routes and no others; the booking screen creates a booking and
  renders its confirmation, and nothing under `app/src/` lists
  reservations for a range.
- **The range read already exists.** `QueryCalendar` returns the
  bookings overlapping a window with their reference, room type,
  arrival, departure, state, and stay link
  (`contracts/http/QueryCalendar.json`), and the overlap rule is
  `arrival < dateTo` and `departure > dateFrom`
  (`services/reservations/internal/store/store.go:191-193`,
  `services/reservations/internal/store/postgres.go:311-321`).
- **The record read already carries the guest and the frozen price.**
  `GetReservation` returns the guest snapshot and
  `priceBasis.totalMinor` / `priceBasis.discountName` beside the dates
  and the state
  (`services/reservations/internal/handler/handler.go:162-181`).
- **The assigned room needs two existing reads.** A booking carries no
  room number: the room a guest holds is the in-house stay's room link
  (`services/stay/src/server.ts:157-165`, `ListArrivalsDepartures`),
  resolved to a number through the occupied room list
  (`services/rooms/src/server.ts:112-126`, `ListRoomsByState`), which is
  how the desk already maps rooms on other screens.
- **Neither list read guarantees an order.** The in-memory calendar
  read iterates a map and the Postgres read carries no `ORDER BY`
  (`services/reservations/internal/store/postgres.go:311-321`), so the
  screen must sort the rows itself.
- **The entry and copy patterns exist.** The design-header order and
  its labels are pinned by `app/src/App.test.ts:182-209` and
  `app/src/shell-restyle.test.ts:26-27`, the per-route document titles
  by `app/src/router.test.ts:155-179`, and the app-only-tab allowance
  pattern by `app/e2e/design-facts.ts:509-516` (the `manage` entry).

The decided behaviour, in five parts:

1. **One read-only screen, one tab, existing operations only.** The
   desk gains one tab immediately after `Book` and one screen at
   `/app/bookings`, inside the shared shell. The shell takes one
   deliberate exception for that ninth tab, decided as D-29: below a
   `1280px` viewport the nav row tightens its spacing — the inter-tab
   gap `8px` -> `4px` and each tab's side padding `10px 16px` ->
   `10px 12px` — so the nine-tab row fits the `1200px` desk band, while
   `1280px` and wider keep every design value; the label, the `10px`
   vertical padding, the `44px` target, the `8px` radius, the
   active-tab inversion, the locale pill, the session control, and the
   brand-only shrink rule are unchanged in both bands, and no design
   token changes (`FR-BMV-1`; decision `D-29` in
   `docs/project/decision-log.md`). The screen reads with the
   signed-in session through the operations that already
   exist — `QueryCalendar`, `GetReservation`, `ListRoomTypes`,
   `ListArrivalsDepartures`, and `ListRoomsByState` — and offers no
   write action of any kind: no create, modify, cancel, no-show,
   check-in, check-out, or room action, and no link into an edit flow
   (`FR-BMV-1`, `FR-BMV-7`). Because it writes nothing, it adds no role
   gate of its own: every signed-in hotel role sees the same view, and
   the role reach of the operations behind it is unchanged.
2. **The range is inclusive of nights in product words.** Staff choose
   a first night and a last night; a booking is in range when it stays
   at least one night between them. `QueryCalendar` compares
   `arrival < dateTo` and `departure > dateFrom`, so the screen sends
   `dateFrom` = first night and `dateTo` = last night plus one day: a
   booking staying the last night is listed and one departing on the
   first night is not (`FR-BMV-3`). On entry the range is the business
   date through the next six nights, the desk's working week, anchored
   on the same local business date the desk board derives
   (`app/src/views/DeskView.vue:531-535`).
3. **One row per booking staying in the range, complete or honestly
   partial.** `QueryCalendar` supplies reference, room type, dates,
   state, and the stay link; the guest name and quoted total are
   completed per row from `GetReservation`, the type name from
   `ListRoomTypes`, and the assigned room — only when the guest is in
   house — from `ListArrivalsDepartures` and `ListRoomsByState`. Rows
   are ordered by arrival date then reference on the screen, and one
   list read renders at most 50 bookings with a plain sentence stating
   the count and asking staff to narrow the dates. Every state is
   listed, because a cancelled or completed booking in the range is
   history the desk must still read. A row whose per-row read failed
   keeps the fields it has and says which cells it could not read; no
   booking in the range is invented or silently dropped (`FR-BMV-2`).
4. **The detail is a fresh read-back, not a re-derivation.** Selecting
   a row reads that booking again through `GetReservation` and shows
   what the operation returned — dates, price basis including the
   recorded discount name, state, assigned room, guest, and room type.
   The detail does not recalculate the total, reprice the stay, or
   re-derive a state from the dates: the quoted price is frozen at
   booking (`FR-RTE-5`) and the state is the lifecycle record's
   (`BR-1`). It carries no action; another selection replaces it and a
   new range clears it (`FR-BMV-5`).
5. **Failures are plain sentences, never guessed values.** A failed
   list read or detail read is one plain catalogue sentence naming what
   could not be read with a retry action. A failed per-row, room-type,
   in-house, or occupied-room read keeps every row it can; the affected
   cells state that they could not be read instead of showing a guessed
   guest name, amount, room, or type; and one notice above the list
   counts the incomplete rows and names each failed column in a plain
   sentence. The partial classes carry no retry action of their own:
   re-applying the range reads again. No failure surfaces a stack trace
   or an envelope code, and the rest of the desk stays usable
   (`FR-BMV-6`).

| Option | Verdict | Reason |
|---|---|---|
| Status quo: staff read bookings one reference at a time | rejected | That is the reported defect, and `FR-RES-5` / `AC-RES-5` already promise the overview; the data is already served by existing operations. |
| Put modify, cancel, or no-show actions on the register | rejected | Those are separate flows with their own requirements and refusals (`FR-RES-2`, `FR-RES-3`, `FR-RES-6`, `BR-2`, `BR-3`, `BR-5`); widening a read surface would drag their repricing, reason, and release rules into a view that promises none of them. |
| A new list operation returning guest and total in one read | rejected | No requirement needs it: the calendar read plus the record read answer the question. The per-row fan-out is bounded by the 50-row cap, and a composed read is an `architect` follow-up if the desk measures it as slow (G2). |
| Filter the register to active bookings only | rejected | `FR-RES-5` shows the booking's state, and hiding cancelled or completed bookings would misstate what the range holds; the state chip and muted ink make an inactive row readable without dropping it. |
| Paging, a state or room-type filter, or column sorting | rejected | The issue asks for a date-range list; the contract carries no paging, and the 50-row cap with the narrow-the-dates sentence answers v1. Each addition is a follow-up, not an implied capability (G3). |
| Derive the total, the state, or the room from the dates | rejected | The quoted price is frozen at booking (`FR-RTE-5`) and the state is the lifecycle record's (`BR-1`); a derived value would show a number the record does not hold. A `closed` booking shows no assigned room because no read exposes it (G4). |
| Read the reservation store or the database directly from the desk | rejected | The desk reads through the published operations like every other screen (`NFR-SEC-1`); a client that reads storage cannot be guarded, versioned, or deployed as an app-only change. |
| One read-only register over the operations that exist, with an inclusive night range and a fresh read-back detail | **chosen** | It answers the owner's question with the data already served, adds no endpoint, state, or write, keeps every lifecycle flow where it is, and leaves the grid, the filters, paging, and a composed list read as recorded follow-ups. |

### 25.2 Explicit no-change statements

- The MVP capability keeps its wording and target: `FR-RES-5` gains an
  amendment pointer to this section and keeps its Given/When/Then
  condition. What changes is that the list-and-detail surface the
  condition promises now has stated behaviour, not what the condition
  promises.
- No new MVP capability, story, or business rule enters the MVP count:
  section 4 keeps its 40 mapped capabilities and its coverage line, and
  only the `Reservation calendar` handoff note gains a clause. The
  behaviour is numbered as slice-scoped requirements (`FR-BMV-*`,
  section 25.3) on the section 10–24 pattern.
- `business-rules.md` stands as written and is not edited. `BR-1`
  already decides the reservation state set and the lifecycle order, and
  `BR-13`/`BR-15` already decide that the quoted price and the recorded
  discount are the booking's own; this section reads those facts and
  adds no policy. There is no new who-may-view rule because the view
  writes nothing: `NFR-SEC-1` already fixes the role reach of the
  operations it calls.
- No lifecycle state is added, and no state is re-derived: the
  reservation state set, its transitions, and the stay's in-house state
  are unchanged (`docs/architecture/state-machine.md`), and the screen
  prints the record's state.
- No new field, operation, contract, or schema is specified, and no
  contract changes: the register composes `QueryCalendar`,
  `GetReservation`, `ListRoomTypes`, `ListArrivalsDepartures`, and
  `ListRoomsByState` exactly as they are served today. A composed list
  read, paging, and a state or room-type filter are follow-ups (G2, G3).
- No write path exists or is implied: modification and repricing stay
  with `FR-RES-2`, cancellation with `FR-RES-3`, no-show with
  `FR-RES-6`, check-in and room moves with `FR-FDK-1`/`FR-FDK-3`, and
  check-out with `FR-FDK-2`. The register offers none of them (G5).
- The board, the Book, Stay, Folio, Rooms, Manage, and Print screens are
  unchanged: this change adds one route and one tab and edits no
  existing screen.
- The shared shell keeps its design values at `1280px` and wider (`8px`
  inter-tab gap, `10px 16px` tab padding); the one decided exception is
  the sub-`1280px` band the ninth tab needs (D-29), which tightens the
  gap to `4px` and each tab's side padding to `10px 12px` without moving
  the label, the vertical padding, the `44px` target, the radius, the
  active-tab inversion, the locale pill, the session control, or the
  brand-only shrink rule. No other shell value and no design token
  changes, and the boards stay read-only: the divergence is recorded in
  the screen spec and the restyle spec, not in a board file
  (`FR-BMV-1`).
- Money and dates keep their decided display shape (sections 12 and 14,
  `BR-43`): integer minor units on the wire, the desk VND money form for
  the quoted total, ISO dates on the wire, and the desk date form for
  row and detail dates (`NFR-TZ-1` holds).
- Print output is unchanged (`FR-BIL-4`, `NFR-DSK-2`): the screen has no
  print surface and its styling does not reach the print routes.
- Catalogue and locales: every new label and message is a VI-primary
  catalogue key with EN parity and matching placeholders
  (`NFR-I18N-1`, `NFR-DSK-1`), added by the implementation PRs, one
  section per PR; `script/catalogue-coverage-check.sh` stays green. This
  section adds no key.
- Data model: no entity and no field. The register is a view of the
  reservation record, its stay link, and the room list; the glossary
  sentence it needs is recorded in `data-dictionary.md` section 1 and
  introduces no behaviour.
- Sections 7 through 24 stand with their wording and targets unchanged,
  except the one amendment pointer in section 1, the one handoff-note
  clause in section 4, and the amendments in the use cases, sequence
  diagrams, and data dictionary that carry the same obligation.

### 25.3 Behaviour-scoped functional requirements

Ids use the `BMV` (booking management view) namespace, continuing the
slice-scoped pattern of sections 10 through 24; `RES` stays the
lifecycle namespace. They constrain the read-only register only, and
each maps to an accepted done-condition in `AC-BMV-1`..`AC-BMV-7`.

FR-BMV-1 — One read-only booking register in the shared desk shell.
Given a signed-in user of any hotel role; when they open the desk
shell; then a bookings tab labelled `Sổ đặt phòng` (VI) / `Bookings`
(EN) sits immediately after `Book` and opens the screen at
`/app/bookings`; the tab label, the route document title, the screen
title, and the intro resolve through the catalogue in the active
locale; every other tab, route, the sign-in gate, and the print
surfaces behave exactly as before; the shared shell changes in exactly
one decided way — below a `1280px` viewport the nav row tightens its
spacing so the nine tabs fit (the inter-tab gap `8px` -> `4px` and each
tab's side padding `10px 16px` -> `10px 12px`), while `1280px` and
wider keep the design `8px` gap and `10px 16px` padding, and the tab
label, the `10px` vertical padding, the `44px` target, the `8px`
radius, the active-tab inversion, the locale pill, the session control,
and the brand-only shrink rule are unchanged at every width (D-29) —
and the design token set gains nothing; and the screen offers no write
action of any kind — no create, modify, cancel, no-show, check-in,
check-out, or room action, and no link into an edit flow. Traces to:
`AC-BMV-1`, `AC-BMV-7`, `AC-RST-1`; US-RES-5; `FR-RES-5`,
`FR-DSP-1`; `NFR-I18N-1`, `NFR-DSP-3`.

FR-BMV-2 — The register lists every booking staying in the range
once, with the facts the desk reads.
Given bookings exist; when the register renders on its default range
(the business date through the next six nights) or after another range
is applied; then every booking staying at least one night in that range
appears exactly once, ordered by arrival date ascending and then by
booking reference ascending, each row carrying the guest name, the
booking reference, the room type, the assigned room when the guest is
in house and a plain placeholder otherwise, the arrival and departure
dates, the night count, the quoted total in the desk money form, and
the state. Every state is listed; there is no state filter. Given the
range holds more than 50 bookings; then the earliest 50 in that order
render and one plain sentence states the count and asks staff to narrow
the dates, and no further page exists. Given the guest is in house;
then the assigned room is the stay's room resolved through the occupied
room list, and a confirmed booking — which holds a room type, not a
room — and a closed booking read the plain placeholder rather than a
guessed room. Given a per-row read failed; then that row still renders
the calendar fields it has and states which cells it could not read, and
it is counted in one notice above the list. A booking in the range is
never invented and never silently dropped. Traces to: `AC-BMV-2`;
US-RES-5; `FR-RES-5`, `FR-RTE-5`, `FR-GST-1`; `BR-1`, `BR-19`.

FR-BMV-3 — The night-range filter is inclusive and maps to the
calendar window.
Given the first-night and last-night fields; when staff choose a range
and apply it; then only bookings staying at least one night in that
inclusive range are listed — the screen sends `dateFrom` as the first
night and `dateTo` as the last night plus one day, so a booking staying
the last night is listed and one departing on the first night is not —
and the list re-reads once on the explicit action, with both fields and
the action disabled while the read runs and a repeated click a no-op.
Given a list read completes; then any selected row and its detail
clear, because a detail for a booking the new range no longer lists
would contradict the list. Given the last night is before the first
night, or a field is missing; then the screen names the field in plain
words and sends nothing — no request is issued for an invalid range.
The range may span any number of nights; the row cap bounds the reads,
not the range. Traces to: `AC-BMV-3`; US-RES-5; `FR-RES-5`,
`NFR-TZ-1`.

FR-BMV-4 — An empty range is one plain sentence naming the range.
Given the chosen range holds no booking; when the list renders; then
one plain catalogue sentence names the range in the desk date form, no
row is invented, and the filter stays usable. Traces to: `AC-BMV-4`;
US-RES-5; `FR-RES-5`, `FR-DSP-3`.

FR-BMV-5 — A selected row opens the booking's read-back detail.
Given a listed booking; when staff select its row; then the detail
reads that booking back with `GetReservation` and shows its reference,
guest, room type, assigned room when the guest is in house and a plain
placeholder otherwise, arrival, departure, nights, the quoted total, the
recorded discount name when the price basis carries one, and its state
— the values the operation returned, never a recalculated total, a
repriced stay, or a state re-derived from the dates. The detail carries
no action and links into no edit flow. Given another row is selected;
then it replaces the detail. Given a new range is applied; then the
detail clears, and the card is absent until a selection, so the screen
never fakes an empty booking. Traces to: `AC-BMV-5`; US-RES-5;
`FR-RES-5`, `FR-RTE-5`; `BR-1`.

FR-BMV-6 — Every failed read is a plain sentence and no value is
guessed.
Given a list or detail read fails; when the screen renders; then the
failure is one plain catalogue sentence naming what could not be read
with a retry action. Given a per-row, room-type, in-house-stay, or
occupied-room (shared-map) read fails; then the screen keeps every row
it can, the affected cells state that they could not be read instead of
showing a guessed guest name, amount, room, or type, and one notice
above the list counts the rows whose guest name or total could not be
read and names each failed column in one plain sentence; these partial
classes carry no retry action of their own, because re-applying the
range reads again. In every class no booking is silently dropped, no
stack trace or envelope code is surfaced, and the rest of the desk
remains usable. Given the detail read fails; then one sentence names
the booking that could not be read with a retry, the list stays as it
was, and the previous detail is not kept as if it were current. Traces
to: `AC-BMV-6`; US-RES-5; `FR-RES-5`, `FR-DSP-3`.

FR-BMV-7 — The register is read-only over the operations that exist,
and its copy and design facts are checked.
Given the screen ships; when it is verified; then it calls only
`QueryCalendar`, `GetReservation`, `ListRoomTypes`,
`ListArrivalsDepartures`, and `ListRoomsByState` with the signed-in
session — with no direct database, reservation-store, or
service-internal access, and no new operation — and offers no write
action. Every new visible string exists in both catalogues with
matching placeholders, and `script/catalogue-coverage-check.sh` is
green. The design-facts gate records the new app-only tab through a
declared allowance entry while every board screen stays green. The
owner has reviewed the built screen against the v2 design boards
before merge (`AC-BMV-7`, the issue's `owner-review`). Traces to:
`AC-BMV-7`; US-RES-5; `FR-RES-5`, `FR-DSP-3`, `NFR-I18N-1`,
`NFR-SEC-1`.

### 25.4 Non-functional requirements delta: no-change statement

No new NFR is added. The existing NFRs cover the change:

- Internationalisation and catalogue coverage (`NFR-I18N-1`,
  `NFR-DSK-1` hold): every new label, column header, state chip, and
  message is a VI-primary key with EN parity and matching placeholders,
  and `script/catalogue-coverage-check.sh` stays green. No failure
  sentence renders an envelope code.
- Desk response (`NFR-PERF-1` holds): opening the screen is one
  calendar read plus one room-type read, then one record read per listed
  booking, bounded by the 50-row cap; nothing polls and no read repeats
  on a keystroke. The screen's two-second target applies to the same
  named views as before, and the accepted desk-local cost of a composed
  read is the fan-out note in the screen spec (G2).
- Concurrency and safety (`NFR-CON-1`, `NFR-CON-2` hold and are not
  touched): the register writes nothing, so it cannot race a booking, a
  check-in, or a close; a row and its detail are always the record the
  read returned.
- Time and locale (`NFR-TZ-1`, `BR-43` hold): the default range is
  anchored on the desk's local business date, dates stay ISO on the
  wire, and rows and the detail render the desk date form.
- Security and roles (`NFR-SEC-1`, `NFR-SEC-2` hold): the screen reads
  with the signed-in session like every other desk screen, adds no
  route reach, account, or permission, and exposes nothing a
  reference read does not already return.
- Audit (`NFR-AUD-1`): no change is made, so nothing new is recorded;
  the reservation, stay, and room histories are untouched.
- Retention and availability (`NFR-RET-1`, `NFR-AVL-1` hold): nothing
  is retained, purged, or fetched from outside the installation
  differently; the calls are between modules of the same installation.
- Touch targets and focus (`NFR-DSP-3`, `NFR-DSP-2` hold): the row
  action and every control keep the 44px target, each row carries
  one keyboard stop, and the decided narrow nav spacing keeps the tab's
  `44px` target and its `10px` vertical padding at every width (D-29).
- Print isolation (`NFR-DSK-2` holds): the screen has no print output
  and its styling does not reach the print routes.

### 25.5 Traceability handoff for `qa-lead`

Each row traces to the #648 acceptance conditions and to this
section's FRs. Guards that exist are cited `file:line` against the tree
this requirement was written on; where no guard exists yet, the row
names the missing guard explicitly and the implementation PR creates
it, for `qa-lead` to re-pin at the merged head. The `FR-RES-5` MVP
guard listed as "stay green" must pass untouched.

| Item | Guard (on disk today; a row marked missing is created by the implementation PR) | Handoff note for `qa-lead` |
|---|---|---|
| FR-BMV-1 tab, route, titles, nav spacing bands, and no write action | `app/src/App.test.ts:182-209` (design-header destinations, labels, and hrefs), `app/src/shell-restyle.test.ts:26-27` (EN and VI nav labels), `app/src/router.test.ts:155-179` (per-route document titles), `app/e2e/design-facts.ts:509-516` (`NAV_TAB_ALLOWANCES`), `app/src/App.vue:530-590` (the base `#shell .shell-nav` `gap: 8px` and `.shell-nav-item` `padding: 10px 16px` the `1280px`-and-wider band keeps) | Missing guard: a ninth tab immediately after `Book` in route order, the `/app/bookings` route name and title meta, and the screen render with its intro; assert the screen carries no write control (no create, modify, cancel, no-show, check-in, check-out, or room action) and no link into an edit flow; `BM16` (`docs/testing/booking-management-view-test-traceability.md`) pins both nav bands with a band-scoped reader — the base design spacing plus `gap: 4px` and `padding: 10px 12px` inside `@media screen and (max-width: 1279px)` — because a first-match rule-body read cannot see the override, and the width evidence is the one `BM-E1` asks for (the nine-tab `1200px` band and the `1279px`/`1280px` pair, in both locales) |
| FR-BMV-2 rows, order, cap, and assigned room | `app/src/views/ManageView.test.ts:261` (the app-only-screen precedent: static content pinned in the screen's own suite), `services/reservations/internal/store/store.go:191-193` (overlap rule), `services/reservations/internal/store/postgres.go:311-321` (range read) | Missing guards: a seeded list asserts one row per booking staying in the range with guest, reference, type, assigned room when in house, dates, nights, total, and state; arrival-then-reference order; the 50-row cap with the narrow-the-dates sentence; `—` for a confirmed and a closed row; all five states listed; the empty range |
| FR-BMV-3 inclusive range and validation | `app/src/views/DeskView.vue:531-535` (local business date the default range anchors on) | Missing guards: the inclusive-night mapping asserts `dateFrom` = first night and `dateTo` = last night plus one day, that a booking staying the last night is listed and one departing on the first night is not, one read per apply with the fields disabled, the no-op second click, the selection clear, and the inverted or missing range sending nothing with the field named |
| FR-BMV-4 empty range sentence | `app/src/views/DeskView.test.ts:617` (the plain-words empty-state wording precedent) | Missing guard: an empty range renders one sentence naming the range in the desk date form, no row, and a usable filter |
| FR-BMV-5 fresh read-back detail | `services/reservations/internal/handler/handler.go:162-181` (the read-back shape), `services/reservations/internal/handler/handler_test.go:171` (`TestDeskLifecycleModifyCancelNoShowCalendar`; the record read already answers dates, guest, price, and state on every entry) | Missing guards: selecting a row issues a fresh `GetReservation` and renders its values; the recorded discount name shows when the basis carries one; a second selection replaces and a new range clears; the detail offers no action |
| FR-BMV-6 failure states and unreadable cells | `app/src/views/DeskView.test.ts:582-606` (a failed guest read renders the catalogue wording instead of a raw value), `:265` (the unknown-guest fallback in a departures row) | Missing guards: the list read failure and the detail read failure each render their plain catalogue sentence with a retry; a per-row read failure and a failed type or in-house or occupied-room read keep the row, leave the affected cells saying they could not be read, and state it in the notice that counts the incomplete rows and names the failed column, with no retry action of its own and re-applying the range reading again; no row is dropped and no value is invented |
| FR-BMV-7 read-only, catalogue parity, design facts, owner review | `script/catalogue-coverage-check.sh`, `app/e2e/design-facts.spec.ts:651-660` (allowance label and design-source comparison), `messages/en.json:713-715` and `messages/vi.json:713-715` (the `manage` tab and title keys as the pattern), `contracts/http/QueryCalendar.json`, `contracts/http/GetReservation.json` | Missing guards: the screen's call set is exactly the five read operations with no store or database access, every new key exists in both catalogues with matching placeholders, the allowance entry names the tab position and design source, and the owner's screen review is recorded on the issue (the `owner-review` label) |
| `FR-RES-5` MVP row stays green | `docs/testing/traceability-matrix.md` (FR-RES-5 row), `services/reservations/internal/handler/handler_test.go:171`, the `QueryCalendar.json` fixture | These pin the calendar read this screen consumes; the read semantics do not change here, so they must pass without a service edit |
| #646/#647 desk guards stay green | `app/src/views/StayView.test.ts` (departure release and reassignment suites), `script/e2e-desk-loop.sh` | The register only reads the stay and room lists these flows write; no desk copy, control, or flow they pin changes here |

Per-flow implementation diagram (T2). This is the requirements-side
view, citing the code edges this section was written against; the
route/nav LLD delta, the design-facts allowance schema entry, and any
architecture diagram are the `architect` handoff.

Booking register read (happy path and failure/rollback path):

```mermaid
flowchart TD
    A[Staff open /app/bookings; the default range is the business date through six nights  DeskView.vue:531-535; FR-BMV-1, FR-BMV-3] --> B[Validate the range; an inverted or missing range names the field and sends nothing  FR-BMV-3]
    B -- invalid --> Z1[One plain field sentence; no request issued  FR-BMV-3]
    B -- valid --> C[QueryCalendar dateFrom = first night, dateTo = last night + 1  store.go:191-193; postgres.go:311-321; FR-BMV-3]
    C -- list read fails --> Z2[One plain read-failed sentence with retry; no row invented; the rest of the desk usable  FR-BMV-6]
    C -- entries returned --> D[Sort by arrival then reference; cap at 50 with the narrow-the-dates sentence  FR-BMV-2]
    D --> E[Complete each row: GetReservation for guest and priceBasis  handler.go:161-180; ListRoomTypes for the type name; ListArrivalsDepartures  stay/server.ts:157-165 and ListRoomsByState  rooms/server.ts:112-126 for the in-house room  FR-BMV-2]
    E -- a per-row or map read fails --> Z3[That row keeps its calendar fields and says which cells are unreadable; one notice counts the incomplete rows and names the failed column; no retry of its own — re-applying the range reads again; no row dropped  FR-BMV-6]
    E -- every row complete --> F[Render rows; an empty range shows one sentence naming the range  FR-BMV-4]
    F --> G[Staff select a row]
    G --> H[GetReservation fresh read-back rendered as the detail card  FR-BMV-5]
    H -- detail read fails --> Z4[One sentence naming the reference with retry; the list stands; the previous detail is not kept as current  FR-BMV-6]
    H -- read-back returned --> I[Read-only detail: no create, modify, cancel, no-show, check-in, check-out, or room action  FR-BMV-1, FR-BMV-5]
```

Failure/rollback path: every failed read is named in plain catalogue
words and leaves the rest of the desk usable; the list and the detail
reads carry one retry action, while the partial row and shared-map
classes degrade in place and re-applying the range reads again; an
unreadable cell is stated rather than filled with a guessed value, and a
booking is never dropped from the list. There is no write in this flow,
so there is nothing to compensate: rolling the change back is the single
implementation PR — the tab, the route, the read calls, and the
sub-`1280px` nav spacing override go away,
the eight-tab shell returns at the design spacing at every width, and
no schema, contract, or data changes
in either direction. A reverted build leaves every other desk screen
as it was.

### 25.6 Explicitly not specified here (plus gate dependencies)

- Implementation — the component split, the per-row read sequencing
  and the retry wiring for the list and detail reads, the error-state
  rendering, and the lab
  reproduction record — is the downstream `dev` PR for #648, not this
  section.
- The technical shape is the `architect` handoff: the LLD delta for the
  `bookings` route, the view, and the ninth nav tab; the design-facts
  allowance schema entry in `docs/technical/desk-ui-fact-schema.md`
  (section 8); a decision on G2 (keep the per-row fan-out, or add a
  composed list read as a follow-up); and any architecture diagram the
  shape needs. A shape that adds an operation, a state, or a schema
  migration re-tiers the change and moves its rollback note into the
  implementation PR.
- Acceptance criteria are `product-owner` work (`AC-BMV-1`..`AC-BMV-7`,
  the `AC-RES-5` pointer), the UI contract and catalogue-key table are
  `product-owner` work (rollout section 6.18 and the screen spec), the
  guard mapping above is `qa-lead` work, and the release note plus its
  rollback pointer are `release-manager` work.
- Out of scope: editing, modifying, or cancelling a booking and marking
  a no-show (`FR-RES-2`, `FR-RES-3`, `FR-RES-6`); check-in, check-out,
  room assignment, and room moves (the Stay screen owns them); the
  date-by-room-type grid half of `FR-RES-5` (G1); a state or room-type
  filter, column sorting, paging, and export (G3); the room a departed
  guest held (G4); a new backend operation or any contract change
  (G2); print output; and changes to the board, Book, Stay, Folio,
  Rooms, Manage, or Print screens.
- The specified change is tier T2 (a reader-visible desk screen over
  existing operations, with no write, no new state, and no schema).
  This section is its FR/NFR part; no implementation PR opens until
  `SPEC-GATE PASS` on #648.

## 26. Server-side reservation price basis (Refs #632)

Requirements delta for the #632 change: the price a reservation freezes
is whatever the caller sent. `CreateReservation` reads
`priceBasis.totalMinor` from the request and only checks that it is
present and non-negative
(`services/reservations/internal/service/service.go:158-160`), the
handler reads the same value from the body for Modify
(`services/reservations/internal/handler/handler.go:181`, `:297`),
the store persists it verbatim
(`services/reservations/internal/store/store.go:274-275`) and re-freezes it
on a change (`:472-476`), and no `QuotePrice` call exists on the
booking path — the wired rates client runs only `CheckRestrictions`
(`services/reservations/internal/pricing/client.go:43-85`). A caller
that never touches the desk can therefore freeze any total, and the
#600 check-out review posts the room charge from that frozen total
(`FR-BIL-2`, `BR-45`), so the number a caller invents becomes the money
the guest is charged.

The substance is not new: `FR-RTE-5` already makes the price basis
"the rate plan and price it was quoted from", `BR-13` already fixes a
quoted price against later rate changes, and `FR-RES-1` / `FR-RES-2`
already require the quoted price at creation and its recalculation at a
change. What was missing is who computes that number and what happens
when a request asserts a different one — the requirements never said
the quote is the Pricing quote, and never refused a disagreeing total.
Those are wording and enforcement gaps, not new policy.

The scope decision, the binding done-conditions, and the UI contract
delta are `product-owner` work: `docs/product/acceptance-criteria.md`
[section 18](../product/acceptance-criteria.md) (`AC-PRC-1`..`AC-PRC-5`
and the `AC-RES-1` / `AC-RES-2` / `AC-DSK-19` pointers),
`docs/product/desk-ui-design-rollout.md`
[section 6.19](../product/desk-ui-design-rollout.md) (the
price-changed recovery on the Book screen, `AC-DSK-20`), and D-30 in
`docs/project/decision-log.md`. The architecture half is ADR-0007
(`docs/architecture/decisions/adr-0007-server-side-reservation-price-authority.md`,
accepted 2026-11-24 on owner approval), HLD section 18, and LLD
section 25. This section words the requirements
half: the decision (26.1), the explicit no-change statements (26.2),
the FR delta (26.3), the NFR statement (26.4), the traceability handoff
with its per-flow diagrams (26.5), and the gate dependencies (26.6).
No `docs/README.md` row flips: every requirements file this change
touches is already `active`.

### 26.1 Decision: the frozen total is the quote Pricing returns, never the request's total

As-built validation at this spec head, read-only:

- **The frozen total is whatever the caller sent.** The only checks on
  it are presence and `>= 0` (`service.go:158-160` on Create,
  `:250-252` on Modify), the validated value is handed straight to the
  store (`:189`, `:306`), persisted (`store.go:274-275`) and re-frozen on a
  change (`:472-476`) with a `priceBasis` change row. Nothing compares
  it with a rate.
- **Nothing on the booking path quotes.** The wired rates client has
  one operation, `CheckRestrictions`
  (`internal/pricing/client.go:43-85`), and boot wires only that hook
  (`cmd/server/main.go:45-49`), so the price is never read from the
  service that owns prices.
- **The desk already quotes the way the server would.** The Book
  screen reads `QuotePrice` with the room type, arrival date,
  departure date, and the typed discount (`app/src/views/BookView.vue:807-820`)
  and sends that total back as `priceBasis` (`:948-958`), a pairing its
  own guard pins (`app/src/views/BookView.test.ts:626-660`), so a
  server-side recompute over the same inputs reproduces the number the
  clerk saw on the normal path.
- **The recompute needs no stored rate plan.** `QuotePrice` resolves
  the plan when exactly one prices the type, refuses
  `details.reason: no_rate_plan` when none does
  (`services/rates/internal/store/store.go:400`), refuses
  `details.reason: no_rate_price` for a night with no price row
  (`:266-273`), refuses an unknown discount with `VALIDATION_FAILED`
  naming `discountName` (`:276-280`), and refuses an ambiguous plan set
  with `VALIDATION_FAILED` naming `ratePlanName` (`:402`) — the same
  call the desk already makes.
- **Downstream money reads the frozen total.** The #600 check-out
  review posts one nightly room charge at `priceBasis.totalMinor`
  (`FR-BIL-2`, `BR-45`), so this is the number the folio and the
  printed documents carry: verifying it is what makes the rest of the
  money path trustworthy.

The decided behaviour, in five parts:

1. **Pricing is the only source of the frozen total.** On Create and
   on Modify the frozen total and the stored discount name are the
   ones `QuotePrice` returns for the effective room type, dates, and
   named discount, read during that same request with the caller's
   session forwarded. The request's `priceBasis.totalMinor` never sets
   a stored value; it is compared and nothing more (`FR-PRC-1`,
   `FR-PRC-4`).
2. **A disagreement refuses; it is never repaired in place.** A
   request that asserts a different total — lower, higher, or zero for
   a priced stay — is refused with `PRICE_CHANGED` (409) naming both
   totals plus the room type and dates, and nothing is written.
   Silently storing the server total was rejected: it would charge a
   guest a price nobody showed them, and `BR-13` keeps a quoted price
   fixed until staff explicitly recalculate it under `FR-RES-2`, so a
   refusal makes the reprice visible instead of doing it behind the
   desk's back (`FR-PRC-2`).
3. **Unreadable Pricing fails closed; a definitive answer is
   surfaced.** A transport failure, a timeout, a 5xx, a reply that is
   not an error envelope, or an unwired client refuses the booking with
   `UPSTREAM_UNAVAILABLE` (503) naming upstream `rates` and operation
   `QuotePrice` — the treatment the check-out gate gives an unreadable
   folio (`FR-CKS-4`). A definitive Rates refusal is surfaced unchanged,
   so a type that is not open for booking still refuses in the terms
   the desk's quote step already reports (`FR-PRC-3`).
4. **Modify reprices identically and keeps the trail.** The change path
   recomputes from the effective (post-change) type, dates, and
   discount, refuses a disagreement and an unreadable Pricing the same
   way, and records a price-basis change with the actor and time when
   the recomputed total differs from the stored one, as `BR-2` and
   `NFR-AUD-1` already require (`FR-PRC-4`).
5. **A booking that already exists is returned, not re-quoted.** A
   repeated `idempotencyKey` for a stored booking returns it at the
   total it was stored with — never a second quote and never a
   `PRICE_CHANGED` refusal for a booking that exists — and the quote
   sits outside the guarded store step so the exactly-once guards keep
   their bounds (`FR-PRC-5`).

| Option | Verdict | Reason |
|---|---|---|
| Keep trusting the request total (status quo) | rejected | That is the finding: a desk-bypassing caller freezes any total and the #600 room charge posts it. |
| Replace the request total with the server quote silently | rejected | It would charge the guest a price nobody showed them and hide the `BR-13` reprice; the desk would show one number and the booking carry another. |
| Re-derive the price at check-out instead of at booking | rejected | The basis would still be asserted at booking, so the confirmation, the calendar, and availability would carry an unverified number until departure, and a correction then re-writes money the guest already saw. |
| Quote inside the guarded store step | rejected | The guarded step is one held critical section (`internal/store/store.go:243-245`); a 5-second-bounded network call inside it stalls every booking during a Rates outage. |
| Compare with the quote and refuse `PRICE_CHANGED`, on Create and Modify, failing closed when Pricing cannot be read | **chosen** | The number is the one the clerk's own quote returned, a disagreement is visible instead of silent, an unverified total is never stored, and no schema, stored field, or operation is added. |

### 26.2 Explicit no-change statements

- The capabilities keep their wording and targets: `FR-RES-1`,
  `FR-RES-2`, and `FR-RTE-5` gain an amendment pointer to this section
  and keep their Given/When/Then conditions; what changes is who
  computes the quoted price and that a disagreeing assertion is
  refused, not what booking, modification, or the price basis promise.
- The request keeps carrying a price basis: its shape validation is
  unchanged, so an absent or negative total still refuses with
  `VALIDATION_FAILED` naming `priceBasis`; only its meaning changes, to
  advisory input compared with the quote (`FR-PRC-1`, `FR-PRC-2`).
  `architect` owns the contract text that records the advisory
  meaning and the removal window.
- No new MVP capability or story enters the MVP count: section 4 keeps
  its 40 mapped capabilities and its coverage line, and only the
  `Create direct reservation` and `Modify and cancel reservation`
  handoff notes gain a clause. The behaviour is numbered as
  slice-scoped requirements (`FR-PRC-*`, section 26.3) on the section
  10–24 pattern.
- `business-rules.md` gains exactly one rule, `BR-52`, because the
  owner of the quoted total is a genuine domain policy `BR-13` does
  not state. `BR-2` (modification recalculates and records the change)
  and `BR-13` (a later rate change does not alter a quoted price) stand
  as written; `BR-45` (the room charge posts the frozen total) stands
  and now reads a verified number.
- No stored-shape change: the `priceBasis` a reservation stores keeps
  its fields — the total and the applied discount name
  (`store.go:47-63`) — with the quote's values. No table, column,
  migration, backfill, or event change is specified. `FR-RTE-5` also
  names the rate plan and the nightly breakdown; those stored fields
  are **not** widened here (the issue puts a stored-shape change Out),
  and the gap stays named rather than promised: the recompute uses the
  room type, dates, and discount the booking already has (`architect`
  owns the contract delta and records the same limit in LLD section
  25.7).
- Availability is not re-decided (a separate issue): no sellable-count
  or overbooking behaviour changes. The quote never decides a booking
  or a change on its own — the existing restriction check and guarded
  write still decide those, in their existing order (`FR-PRC-5`).
- Charging policy is not re-decided: the #600 room charge keeps posting
  the stay's frozen quoted total at the same review step, once per stay
  (`BR-45`); it now posts a total the server verified.
- The desk keeps its layout: the one reader-visible addition is the
  price-changed recovery on the Book screen (`AC-DSK-20`), and its
  layout, states, and copy are `product-owner` work in rollout section
  6.19. No manual price-override control is added for staff.
- Money, dates, and numbers keep their decided display shape (sections
  12 and 14), and print output is unchanged (`FR-BIL-4`,
  `NFR-DSK-2`): a refused booking writes nothing, so no confirmation,
  invoice, or receipt changes.
- Bookings already frozen at a caller-supplied total are not rewritten
  by this change: they keep that total, and the Modify path reprices
  the next time staff change the booking. No data repair or backfill is
  specified; an operational note for installs with such bookings is
  `release-manager` work.
- Authorization is not re-decided: the caller's session travels on the
  readable call and a rejected session surfaces unchanged
  (`NFR-SEC-2`), and no route, function, or role reach changes
  (`NFR-SEC-1`, `BR-35`).
- Cancellation, no-show, check-in, stay, folio, and settlement paths
  are untouched: `FR-RES-3`, `FR-RES-4`, `FR-RES-6`, `FR-FDK-*`,
  `FR-BIL-*`, and `FR-CKS-*` keep their wording and behaviour.
- Catalogue and locales: the service gains one message entry for the
  price-changed refusal (the desk's copy is rollout section 6.19's),
  both locales carry the same placeholders, and
  `script/catalogue-coverage-check.sh` stays green. A refusal is never
  a raw envelope code (`NFR-I18N-1`).
- Sections 7 through 25 stand with their wording and targets unchanged,
  except the three amendment pointers in section 1, the two section 4
  handoff notes, the section 3.1 behaviour cell, and the amendments in
  the business rules, data dictionary, integration contract needs,
  sequence diagrams, and use cases that carry the same obligation.

### 26.3 Behaviour-scoped functional requirements

Ids use the `PRC` (price authority) namespace, continuing the
slice-scoped pattern of sections 10 through 25 and matching the
`PRC` domain code the product spec records. They constrain the service
that writes a reservation, and each maps to an accepted done-condition
in `AC-PRC-1`..`AC-PRC-5`.

FR-PRC-1 — The total a new reservation freezes is the Pricing quote,
not the request's total.
Given a create request with a valid room type, dates, guest, and price
basis; when the reservation is created; then the service reads
`QuotePrice` for the effective room type, arrival date, departure
date, and named discount with the caller's session forwarded, stores
the returned total and applied discount name as the price basis,
reports that total as the quoted total, and no request value ever sets
a stored total: a request whose total equals the quote books at that
total exactly as today, including a legitimate zero the quote returns
for a complimentary discount, and the stored value is what the
reservation read, the calendar, and the check-out room charge read.
Given the request carries a price basis that is missing or negative;
then the booking is refused with `VALIDATION_FAILED` naming
`priceBasis`, as today. Traces to: `AC-PRC-1`; US-RES-1;
`FR-RES-1`, `FR-RTE-5`; `BR-13`, `BR-52`.

FR-PRC-2 — A request total that disagrees with the quote is refused
and nothing is booked.
Given a booking attempt whose `priceBasis.totalMinor` differs from the
quote for the same room type, dates, and discount — lower, higher, or
zero for a priced stay; when the caller confirms; then the attempt is
refused with `PRICE_CHANGED` (409) naming `requestedTotalMinor`,
`quotedTotalMinor`, the room type, and the dates, and nothing is
written: no reservation row, no availability consumed, no change
history entry, no idempotency record, and no event. A disagreeing
total is never stored, rounded, repaired in place, or satisfied by
substituting the server total; the refusal is only ever about a total
that was asserted and disagreed, because an absent total still fails
shape validation as `VALIDATION_FAILED`. Traces to: `AC-PRC-2`;
US-RES-1; `FR-RES-1`, `FR-RTE-5`; `BR-13`, `BR-52`.

FR-PRC-3 — An unreadable Pricing refuses the booking; a definitive
refusal is surfaced unchanged.
Given the quote cannot be read — a transport failure, a timeout, a
5xx, a reply that is not an error envelope, or no Pricing client
configured; then the booking is refused with `UPSTREAM_UNAVAILABLE`
(503) naming upstream `rates` and operation `QuotePrice`, and nothing
is stored, booked, or released: no stay is ever frozen at an
unverified, invented, or assumed-zero total. Given Pricing answers
definitively that it cannot price the stay; then that refusal is
surfaced unchanged — `NOT_FOUND` with `details.reason`
`no_rate_price` (a night has no price row) or `no_rate_plan` (no plan
prices the type), `VALIDATION_FAILED` naming `discountName` for an
unknown discount, and `VALIDATION_FAILED` naming `ratePlanName` for an
ambiguous plan set — the same terms the desk's quote step already
reports, with nothing stored. Traces to: `AC-PRC-3`; US-RES-1;
`FR-RTE-1`, `FR-RTE-5`; `BR-13`, `BR-52`, `NFR-AVL-1`.

FR-PRC-4 — Modify reprices from the quote on the same terms and
records the change.
Given a reservation that has not been checked in; when staff change
its dates, room type, guest, or the discount carried by the price
basis; then the new frozen total and discount name are the
`QuotePrice` values for the effective (post-change) type, dates, and
discount, where an omitted field keeps the stored value and an omitted
or null discount name means the new quote carries none; the request's
total is compared and never stored. Given that total disagrees; then
the change is refused with `PRICE_CHANGED` naming both totals and
nothing changes. Given the quote cannot be read; then the change is
refused with `UPSTREAM_UNAVAILABLE`, and given Pricing answers
definitively; then that refusal is surfaced unchanged — in every
refusal the reservation keeps its stored dates, type, guest, total,
and discount. Given the recomputed total differs from the stored one;
then the change history records the price-basis change with the actor
and the time it was recorded (`BR-2`, `NFR-AUD-1`). A reservation that
already left the confirmed state still refuses as today. Traces to:
`AC-PRC-4`; US-RES-2; `FR-RES-2`, `FR-RTE-5`; `BR-2`, `BR-13`,
`BR-52`, `NFR-AUD-1`.

FR-PRC-5 — A stored booking is returned rather than re-quoted, and
every refusal writes nothing.
Given a repeated request carrying the `idempotencyKey` of a booking
already stored; then that booking is returned at the total it was
stored with, never a second quote and never a reprice refusal for a
booking that exists, while the store's own replay check remains the
exactly-once guard so a concurrent double submit still books once.
Given the quote runs outside the guarded store step; then the existing
concurrency and ordering guards keep their bounds: the restriction
check still runs before it and keeps its `STATE_ILLEGAL` terms, and
paired simultaneous bookings for the last unit still resolve exactly
one winner with the loser refused `CONFLICT`. Given a create or a
change is refused for any reason above; then no row, no consumed
availability, no change-history entry, no idempotency record, and no
event is written. Traces to: `AC-PRC-1`, `AC-PRC-5`; US-RES-1,
US-RES-2; `FR-RES-1`, `FR-RES-2`; `NFR-CON-1`, `NFR-CON-2`.

### 26.4 Non-functional requirements delta: no-change statement

No new NFR is added. The existing NFRs cover the change, with two
scope clarifications stated here:

- Desk response (`NFR-PERF-1` holds): booking is not one of that
  requirement's named actions, and the change adds one bounded
  synchronous read inside the request the operator already made (the
  existing 5-second client timeout); no read is added on screen entry
  and nothing polls. The fail-closed path can therefore take up to
  that timeout before refusing, and the desk shows the refusal in the
  existing plain sentence; the named 3-second actions (check-in,
  check-out, charge posting, payment recording) are untouched.
- Availability on-premise (`NFR-AVL-1` holds, scope clarified): every
  module in this path is on the same installation, so no outside
  connectivity is introduced or required, and every other named desk
  action completes as written. A Rates module that cannot be read
  refuses the booking rather than freezing an unverified price: the
  offline-first rule does not extend to a money fact.
- Concurrency and safety (`NFR-CON-1`, `NFR-CON-2`, `BR-8`, `BR-11`
  hold): the quote sits outside the guarded store step, the replay
  pre-read only decides whether Pricing is asked, and the store's own
  exactly-once check stays, so paired attempts keep exactly one
  winner.
- Audit (`NFR-AUD-1`, `BR-2` hold): a refused attempt writes no audit
  entry, a committed creation or change keeps the acting staff member
  and the time, and a reprice writes the price-basis change row with
  both the actor and the recorded time.
- Internationalisation and catalogue coverage (`NFR-I18N-1`,
  `NFR-DSK-1` hold): the refusal reaches the desk through the
  catalogue in both locales with placeholders intact, no refusal
  renders an envelope code, and the coverage check stays green.
- Security and roles (`NFR-SEC-1`, `NFR-SEC-2` hold): the caller's
  session travels on the readable call, a rejected session surfaces
  unchanged, and no route, function, or role reach is added.
- Retention and time (`NFR-RET-1`, `NFR-TZ-1`, `BR-43` hold): no stored
  field, stored shape, or timestamp rule changes; a reservation keeps
  its price basis and its change history retrievable.

### 26.5 Traceability handoff for `qa-lead`

Each row traces to `AC-PRC-1`..`AC-PRC-5` and to this section's FRs.
Guards that exist are cited `file:line` against the tree this
requirement was written on; where no guard exists yet, the row names
the missing guard explicitly and the implementation PR creates it, for
`qa-lead` to re-pin at the merged head. The rows marked "stay green"
must pass untouched.

| Item | Guard (on disk today; a row marked missing is created by the implementation PR) | Handoff note for `qa-lead` |
|---|---|---|
| FR-PRC-1 the quote sets the frozen total on create | `services/reservations/internal/service/service_test.go:46-61` (create books the supplied `24000` — the current trust being replaced), `services/reservations/internal/handler/handler_test.go:70` (create body carries `priceBasis`), `app/src/views/BookView.vue:807-820` with `:948-958` and `app/src/views/BookView.test.ts:626-660` (the desk quotes and sends that total back) | Missing guards: a matching request stores the quote's `totalMinor` and `discountName` and reports the same number; the quote's values win when the request carries a discount name the quote applies; a legitimate zero (complimentary discount) is stored at zero; the stored total is what `GetReservation` and the #600 room charge read |
| FR-PRC-2 a disagreeing total is refused, nothing booked | `services/reservations/internal/service/service_test.go:156-170` (the missing-total branch is the only price guard today: `VALIDATION_FAILED` naming `priceBasis`) | Missing guards: forged low (request `0`, quote `6000`) → 409 `PRICE_CHANGED` with `requestedTotalMinor: 0`, `quotedTotalMinor: 6000`, type, and dates, no row, no availability consumed, no event, no change row, no idempotency record; forged high (request above the quote) → the same 409; an absent total still → 400 `VALIDATION_FAILED` (the 409 is only for an asserted disagreement) |
| FR-PRC-3 unreadable Pricing fails closed; definitive surfaced | `services/reservations/internal/pricing/client.go:43-85` (the refusal-unchanged / fail-closed shape the new `QuotePrice` call must copy), `services/reservations/internal/pricing/client_test.go:61-72` (unreachable Rates → 503 for `CheckRestrictions`), `services/reservations/internal/service/service_test.go:93-108` (nil hook → 503, nothing stored), `services/reservations/internal/handler/handler_restrictions_test.go:65-82` (end-to-end 503 when Rates is down) | Missing guards for the quote itself: transport failure, timeout, 5xx, non-envelope reply, and unwired client each → 503 `UPSTREAM_UNAVAILABLE` naming `rates`/`QuotePrice`, nothing stored; `NOT_FOUND` with `reason: no_rate_price`, `NOT_FOUND` with `reason: no_rate_plan`, `VALIDATION_FAILED` for an unknown `discountName`, and `VALIDATION_FAILED` naming `ratePlanName` for an ambiguous plan set each pass through unchanged and store nothing |
| FR-PRC-4 Modify reprices and records the change | `services/reservations/internal/store/store_test.go:195-238` (the `FR-RES-2` guard: a `priceBasis` change row with actor and timestamp), `services/reservations/internal/service/service_test.go:139-155` (modify stores the supplied `26000` — the hole), `:187-208` (modify with an unwired hook → 503 and the stored dates kept), `services/reservations/internal/handler/handler_test.go:177` (modify body carries `priceBasis`) | Missing guards: a date/type change stores the new quote total and the quote's discount name and writes one `priceBasis` change row with the actor; a forged total on the same change → 409 with the stored row untouched; an unreadable Pricing → 503 with the stored row untouched; each definitive refusal surfaced unchanged with the row untouched; an omitted discount name means no discount on the new quote |
| FR-PRC-5 replay returns the stored booking and refusals write nothing | `services/reservations/internal/store/store_test.go:95-115` (idempotent replay returns the original reference), `:40-79` (paired booking exactly one winner), `services/reservations/internal/service/service_test.go:109-138` (last unit → `CONFLICT`), `:75-92` (restriction refusal stores nothing) | Missing guard: a replay of a stored `idempotencyKey` returns the booking at its stored total and the quote hook is never called again; a refused create writes no row, no availability, no change row, no event; the restriction refusal keeps its place and `STATE_ILLEGAL` terms |
| Desk and downstream pins stay green | `app/src/views/BookView.test.ts:626-660` (quote then send the quoted total), the #600 room-charge guards, and the `AC-RES-1`, `AC-RES-2`, `AC-DSK-13`, `AC-DSK-19`, `AC-CKO-1`/`AC-CKO-2` pins | These must pass without a desk edit on the service half; the price-changed recovery is `AC-DSK-20` and ships with the desk half |

Per-flow implementation diagrams (T3). These are the requirements-side
views; the service-side shapes and the authoritative architecture
diagrams are LLD sections 25.3–25.6.

Create (happy path and refusal/failure path):

```mermaid
flowchart TD
    A[CreateReservation: roomTypeId, dates, guest, priceBasis  handler.go:181] --> B[Validate fields, dates, price shape  service.go:158]
    B -- priceBasis absent or negative --> V[400 VALIDATION_FAILED naming priceBasis  service.go:158-160; FR-PRC-1]
    B --> C[CheckRestrictions with the effective values  service.go:171-176]
    C -- restriction refusal --> S[STATE_ILLEGAL, restriction named  FR-RTE-4]
    C -- unreadable rates --> U0[503 UPSTREAM_UNAVAILABLE naming rates/CheckRestrictions]
    C -- passes --> D{Stored booking for the idempotencyKey}
    D -- yes --> R[Return the stored booking at its stored total, no quote  FR-PRC-5]
    D -- no --> E[Read QuotePrice for type, dates, discount with the caller token  FR-PRC-1]
    E -- transport, timeout, 5xx, non-envelope, unwired --> U[503 UPSTREAM_UNAVAILABLE details rates/QuotePrice; store nothing  FR-PRC-3]
    E -- NOT_FOUND no_rate_price/no_rate_plan, VALIDATION_FAILED --> P[Surface the Rates refusal unchanged; store nothing  FR-PRC-3]
    E -- quote ok --> F{requestedTotalMinor equals the quoted total}
    F -- no --> K[409 PRICE_CHANGED with both totals, type, dates; store nothing  FR-PRC-2]
    F -- yes --> G[Guarded store write: totalMinor and discountName from the quote  store.go:274-275; FR-PRC-1]
    G -- overbooking guard loses --> W[409 CONFLICT, room type and dates  NFR-CON-1]
    G -- stored --> H[200 confirmed with the quoted total  FR-PRC-1]
```

Modify (happy path and refusal/failure path):

```mermaid
flowchart TD
    A[ModifyReservation: ref, changed dates/type/guest, priceBasis  handler.go:297] --> B[Validate and resolve the effective type, dates, discount  service.go:250-287]
    B -- priceBasis absent or negative --> V[400 VALIDATION_FAILED naming priceBasis  FR-PRC-4]
    B --> C[CheckRestrictions with the effective values  service.go:276-293]
    C -- refusal --> S[STATE_ILLEGAL, restriction named; nothing changes]
    C -- unreadable rates --> U0[503, reservation unchanged]
    C -- passes --> D[Read QuotePrice for the effective type, dates, discount  FR-PRC-4]
    D -- unreadable --> U[503 UPSTREAM_UNAVAILABLE rates/QuotePrice; stored row untouched  FR-PRC-4]
    D -- definitive --> P[Surface the Rates refusal unchanged; stored row untouched  FR-PRC-4]
    D -- quote ok --> F{requestedTotalMinor equals the quote}
    F -- no --> K[409 PRICE_CHANGED; stored dates, type, guest, total, discount kept  FR-PRC-4]
    F -- yes --> G[Guarded modify: new values plus the quote total and discount  store.go:472-476]
    G --> H{recomputed total differs from the stored total}
    H -- yes --> I[One priceBasis change row with actor and time  NFR-AUD-1; FR-PRC-4]
    H -- no --> J[The change history keeps the other changed fields]
    I --> X[200 modified with the recalculated total  FR-PRC-4]
    J --> X
```

Failure/rollback path: every refusal above writes nothing — no
reservation row, no consumed availability, no change-history entry, no
idempotency record, and no event — so a refused create or change
leaves the calendar, the availability counts, and the #600 room charge
exactly as they were; a refused change keeps the reservation's stored
dates, type, guest, total, and discount. The whole change reverts with
the single implementation PR: Reservations stops calling `QuotePrice`
and freezes the desk-supplied total again, the desk's `PRICE_CHANGED`
recovery is inert when the service never raises it, and no data
migration exists in either direction: no stored shape changes, so
nothing needs converting.

### 26.6 Explicitly not specified here (plus gate dependencies)

- Implementation — the `QuotePrice` client operation, the replay
  pre-read, the comparison and fail-closed branch, the contract edits,
  the service message entry, and the guard suite listed above — is the
  downstream `dev` PR for #632, not this section.
- The technical shape is the `architect` handoff: ADR-0007 (status
  `accepted` 2026-11-24 on owner approval), HLD section 18,
  LLD section 25 with the contract delta, the error registration
  (`PRICE_CHANGED` 409, `UPSTREAM_UNAVAILABLE` 503), and the per-flow
  diagrams. A shape that removes, renames, or retypes a field, or that
  changes the stored `priceBasis` shape, re-tiers the change and moves
  its rollback note into the implementation PR.
- Acceptance criteria, the tier record, and the UI contract and copy
  table are `product-owner` work (acceptance-criteria section 18,
  rollout section 6.19, D-30, R-15); the guard mapping above is
  `qa-lead` work (re-pin at the merged head); the release note,
  rollback note, and the operational note for installs holding
  bookings frozen at caller-supplied totals are `release-manager`
  work.
- Out of scope: the availability decision (a separate issue); a change
  to the stored `priceBasis` shape, including the rate-plan reference
  and nightly breakdown `FR-RTE-5` names; the desk-side composition in
  #618; a manual price override for staff; re-deriving, backfilling, or
  repairing bookings already stored at a caller-supplied total; a
  second Pricing call on the read or calendar paths; and any change to
  the #588/#600/#601/#646/#647 check-out, charge, settlement,
  departure, or reassignment behaviour.
- The specified change is tier T3 (a new synchronous cross-module read
  on the money path, with Pricing becoming the authority for a stored
  money fact; the contract change is additive only). This section is
  its FR/NFR part; no implementation PR opens until `SPEC-GATE PASS`
  on #632, re-run at this head: the owner accepted ADR-0007 on
  2026-11-24 (issuecomment-7128035918).

<!-- ao-role: business-analyst -->
Role: business-analyst · AO session hotel-mgmt-991
## 27. Server-side reservation availability (Refs #631)

Requirements delta for the #631 change: the overbooking guard stops
deciding on the number a caller sends and decides on the capacity the
hotel records for the room type and the stay dates. The booking
promise itself is not new — `FR-RES-1` already requires sellable
availability, `NFR-CON-1` already requires exactly one winner on the
last unit, and `BR-8` already states the no-double-booking policy —
but until now the guard's only ceiling was `sellableUnits` from the
request body (`services/reservations/internal/handler/handler.go:168`,
`:183` on `CreateReservation`, `:278`, `:290` on `ModifyReservation`),
compared against the count of overlapping rows
(`services/reservations/internal/store/store.go:222` on Create, `:415`
on Modify). A caller that sends a large number therefore never sees
`CONFLICT` and can overbook, and nothing on the booking path read the
capacity the hotel actually holds.

Tier T3: the availability decision moves from a request field to a
server-side read of the hotel's recorded room inventory, which gives
the booking path a fail-closed capacity dependency and moves the
booking workflow's trust boundary. The tier-T3 architecture delta —
ADR-0006 (`docs/architecture/decisions/adr-0006-server-side-availability-derivation.md`,
accepted 2026-11-24) and LLD section 26 — is the sibling `architect` handoff this
section words in requirements terms; `AC-OVB-1`..`AC-OVB-3`
(`docs/product/acceptance-criteria.md` section 19) are the matching
`product-owner` conditions, and `BR-47`..`BR-49` are the matching
business rules.

### 27.1 Decision: the guard's ceiling is the hotel's recorded inventory

The decided behaviour, in five parts:

- **Rooms owns the units, Reservations owns the holds, the desk
  asserts neither.** How many units a room type can host for a date
  range is the Rooms inventory's fact: the rooms of the type less the
  rooms blocked for those dates. Which of those units a reservation
  holds is Reservations' fact. A field restating either one, arriving
  with a request, is advisory input at most and never decides the
  booking.
- **The ceiling is read on every attempt and is the date-ranged
  inventory.** One `CheckRoomTypeSellability` read per create or
  modify covers the effective room type and stay dates, excluding
  rooms blocked out of order for those dates
  (`services/rooms/src/store.ts:343-356`; route
  `services/rooms/src/server.ts:190-191`). The reply's derived
  "still free" count is deliberately not the ceiling: the guard
  already counts the holds itself, so a number that also subtracts
  them would count the same hold twice (`BR-47`; the technical
  reasoning is ADR-0006 D2).
- **`sellableUnits` is advisory.** It stays in both request contracts
  during the deprecation window and is shape-validated when present,
  but the decision ignores it: a value far above the recorded capacity
  buys no extra booking, and a low or absent value refuses nothing
  (`BR-47`). Relaxing the field out of the contracts is a follow-up,
  not this change.
- **An unreadable capacity source refuses the booking.** A transport
  failure, a timeout, a 5xx, an unparseable reply, or a client that is
  not wired refuses the create or modify fail-closed with
  `UPSTREAM_UNAVAILABLE` (503) naming the upstream and the operation,
  and nothing is written. A 4xx envelope from the capacity source is
  surfaced unchanged, a capacity of zero is a sold-out `CONFLICT` and
  never a 5xx, no earlier read is reused for a later attempt, and the
  request's number is never a fallback (`BR-48`).
- **The guard keeps its atomic shape.** The capacity is read before
  the store call and reaches the store as a derived input, never as
  the request's number; the count-and-insert comparison stays in the
  store's one critical section, so two simultaneous last-unit requests
  still yield exactly one winner and one `CONFLICT`, and an idempotent
  replay consumes no second unit (`BR-49`).

| Guard ceiling | Verdict | Reason |
|---|---|---|
| Keep the request's `sellableUnits` (status quo) | rejected | That is the finding: a caller controls the outcome, and `BR-8` never holds against a caller that sends a large number. |
| The Rates per-date sellable count | rejected | Its own unit total is itself a request value and its plan-default fallback is not maintained, so no desk surface writes it and a real installation would answer zero — refusing every booking (ADR-0006 D2). |
| The Rooms "still free" count | rejected | The guard already counts the holds; a still-free number would double-subtract them and shrink every future date range. |
| A capacity cached in Reservations | rejected | A cached ceiling goes stale between attempts and cannot be fail-closed per booking; it would also let a create pass against inventory that changed. |
| One date-ranged room-inventory read per attempt | **chosen** | The authority is the module that owns rooms and blocks; one synchronous read inside the booking step; atomicity stays in the store; no schema, table, stored value, or event change. |

**Counted states.** The holds the guard counts stay the as-built state
set: `confirmed` and `checked-in` rows
(`services/reservations/internal/store/store.go:195-197`; Postgres twins
`services/reservations/internal/store/postgres.go:176-183` and
`:552-557`), so
cancelled, no-show, and closed reservations release their unit and a
checked-in reservation keeps holding its own exactly as today
(`BR-47`). `AC-OVB-1` words the checked-in row the same way — "it keeps
holding its unit exactly as today, because the in-house share of a room
type must not be subtracted from the recorded capacity twice" — so the
acceptance criterion and this rule read the same at the gate and no
wording delta remains. The as-built set stands because the inventory
reply carries no date-ranged occupancy fact — room state is
current-state, blocks are date-ranged — so deducting the in-house share
from the ceiling would double-subtract it and shrink every future date
range until release (LLD section 26.2 records the same finding). No
behaviour change is intended on either side.

### 27.2 Explicit no-change statements

- `FR-RES-1`, `FR-RES-2`, `FR-RTE-2`, and `NFR-CON-1` keep their
  wording and targets and gain a pointer to this section. What changes
  is which number the guard decides on, not what booking promises.
- No new MVP capability, story, or business scope enters the MVP
  count: section 4 keeps its 40 mapped capabilities and its coverage
  line, and only the `Create` and `Modify` handoff notes gain the
  derived-ceiling clause. The behaviour is numbered as slice-scoped
  requirements (`FR-OVB-*`, section 27.3) on the sections 10–25 pattern.
- The desk is untouched, and no UI contract section applies:
  `AC-OVB-3` pins the Book panel's flow, its own fresh sellability
  pre-check, the request it sends (including `sellableUnits`), and
  every refusal sentence — a `CONFLICT` still reads as
  `desk.book.refused_soldout` and an unreadable capacity source as
  `desk.shell.request_failed`. No new catalogue key, control, or
  screen.
- Price basis is not re-decided: what a reservation is quoted from and
  when it is recalculated stays `FR-RTE-5`, `BR-13`, and the separate
  #632 audit item. Rates' own unit total and its plan-default fallback
  are not changed here.
- The contract change is additive only: `sellableUnits` stays in both
  request contracts during the deprecation window, becoming advisory
  (optional, shape-validated when present), and the two operations' error
  sets gain `UPSTREAM_UNAVAILABLE` (the code itself is already in the
  shared enum); the `architect` owns those edits. No schema,
  table, migration, stored value, or event change is specified.
- Money, dates, and numbers keep their decided display shape
  (section 14): dates stay ISO on the wire and no display form changes.
- Sections 7 through 22 stand with their wording and targets
  unchanged, except the four amendment pointers in section 1, the two
  section 4 handoff notes, and the coverage sentence below.

### 27.3 Behaviour-scoped functional requirements

Ids use the `OVB` (overbooking guard) namespace, continuing the
slice-scoped pattern of sections 10 through 25; `RES` stays the MVP
reservation namespace and `RTE` the availability-view namespace. They
constrain the service that decides and records a reservation, and each
maps to an accepted done-condition in `AC-OVB-1`..`AC-OVB-3`.

FR-OVB-1 — The overbooking ceiling is the capacity the hotel records
for the room type and dates.
Given a room type whose recorded inventory holds N sellable units for
a stay's dates, whatever `sellableUnits` a create request carries —
far above N, far below N, or absent; when the reservation is created;
then the guard compares the overlapping reservations that hold a unit
against N, so an inflated number buys no extra booking, a small or
absent number refuses nothing, the Nth overlapping confirmed
reservation is the last one accepted, and the next is refused with
`CONFLICT` naming the room type and the dates and writes nothing. The
request's number can neither raise nor lower the ceiling.

FR-OVB-2 — A modification is decided on the same ceiling and refuses
without changing the reservation.
Given a confirmed reservation; when staff change its dates or room
type to a combination whose recorded capacity is already fully
booked; then the change is refused with `CONFLICT` naming the room
type and dates, the reservation keeps its previous dates, room type,
guest, and price basis, no change-history entry is written, and the
request's `sellableUnits` changes nothing about the decision. Given a
combination whose recorded capacity still has a free unit, whatever
number the request carries; then the change proceeds as `FR-RES-2`
states, with the same atomic guard the creation path uses.

FR-OVB-3 — An unreadable capacity source refuses the booking
fail-closed.
Given the capacity source cannot be read for the booking's room type
and dates — a transport failure, a timeout, a 5xx, an unparseable
reply, or a client that is not wired; when a create or a modify is
attempted; then it is refused with `UPSTREAM_UNAVAILABLE` (503)
naming the upstream and the operation, and nothing is written: no
reservation row, no change-history entry, no event, and no idempotency
record. No earlier read is reused for a later attempt, and the
request's number is never used as a fallback. Given a capacity source
that answers with a 4xx envelope; then that envelope is surfaced
unchanged, so a rejected session still reads `UNAUTHENTICATED`.
Given the read succeeds and records no sellable unit for those dates;
then the refusal is `CONFLICT` naming the room type and dates, never a
503: a sold-out type is not an outage. The on-premise promise
(`NFR-AVL-1`) does not extend to an unverified capacity.

FR-OVB-4 — The guard stays atomic and a replay consumes no second
unit.
Given the derived capacity and the counted holds; when two callers
request the last sellable unit at the same time; then exactly one
commits and the other is refused with `CONFLICT` naming the room type
and dates, and no interleaving lets both through: the capacity is read
on the attempt, the request's number never enters the comparison, and
the count-and-insert comparison stays in the store's one critical
section. Given a repeated request carrying the same idempotency key;
when it replays; then the original reservation is returned and no
second unit is consumed.

### 27.4 Non-functional requirements delta: no-change statement

No new NFR is added. The existing NFRs cover the change:

- Concurrency and safety (`NFR-CON-1` holds; `FR-OVB-4` states how):
  one critical section, one winner, one `CONFLICT`, and the paired
  guards already on disk keep passing with a derived input.
- Desk response (`NFR-PERF-1` holds): a create or modify costs one
  synchronous inventory read with a bounded timeout inside the action
  the operator already took; no read is added on screen entry and
  nothing polls.
- Availability (`NFR-AVL-1` holds, with its scope clarified): the
  installation stays on-premise and the inventory read is
  installation-local; an unreadable inventory refuses the booking in
  the desk's existing `desk.shell.request_failed` sentence rather than
  accepting an unverified booking.
- Security (`NFR-SEC-1`, `NFR-SEC-2` hold): the caller's session
  travels on the inventory read and a rejected session surfaces
  unchanged; role reach is untouched, so this is not an authorization
  change.
- Audit (`NFR-AUD-1`, `BR-36` hold): a refused booking writes no
  reservation, no change entry, and no event; a committed booking
  keeps its actor and timestamp exactly as today.
- Time and locale (`NFR-TZ-1`, `NFR-I18N-1`, `BR-43` hold): stay
  dates stay ISO on the wire and no display form changes.

### 27.5 Traceability handoff for `qa-lead`

Each row traces to `AC-OVB-1`..`AC-OVB-3`, to this section's FRs, and
to `BR-47`..`BR-49`. Guards that exist are cited `file:line` against
the merged code tree (`e1b5ca3`, after master's #630 and #713); where no guard
exists yet, the row names the missing guard and the implementation PR
creates it, for `qa-lead` to re-pin at the merged head.

| Item | Guard (on disk today; a row marked missing is created by the implementation PR) | Handoff note for `qa-lead` |
|---|---|---|
| FR-OVB-1 inflated create | `services/reservations/internal/store/store_test.go:32-70` (paired create, one winner, `CONFLICT` naming type+dates) and `services/reservations/internal/handler/handler_test.go:59-76` (desk loop: first booking accepted, second overlapping one refused 409 `CONFLICT`) — both feed the ceiling from the request today. Missing guards: `sellableUnits: 999` against a recorded capacity of 1 already held by one confirmed row → 409 `CONFLICT`, nothing written; `sellableUnits` absent on a bookable stay → accepted; `sellableUnits: 1` with a recorded capacity of 3 and two holds → accepted | The obligation is one pair: the value must be provably ignored up (cannot buy) and down (cannot refuse), not merely overridden in the unsafe direction |
| FR-OVB-2 inflated modify | `services/reservations/internal/store/store_test.go:253-316` (paired modify, exactly one winner) — ceiling from the request today. Missing guards: modify into sold-out dates and into a sold-out type with `sellableUnits: 999` → 409 `CONFLICT`, reservation unchanged, no change-history entry | The unchanged-reservation assertion is the part the refusal must carry, not just the code |
| FR-OVB-3 unreadable capacity | `services/reservations/internal/pricing/client.go:88-96` (the fail-closed `UPSTREAM_UNAVAILABLE` precedent on the restriction read). Missing guards: inventory source unreachable, timeout, 5xx, and unwired client each → 503 `UPSTREAM_UNAVAILABLE` naming upstream `rooms` and operation `CheckRoomTypeSellability`, nothing written; a 4xx provider envelope surfaced unchanged; a recorded capacity of 0 → 409 `CONFLICT`, not 503 | A sold-out type is not an outage, and an outage is never reported as sold out |
| FR-OVB-4 atomic guard and replay | `services/reservations/internal/store/store_test.go:32-70`, `:253-316`; Postgres twin `services/reservations/internal/store/postgres_test.go:106-135`; replay `services/reservations/internal/store/store_test.go:87-105` (`TestIdempotentReplayReturnsOriginal`). Missing guard: a replay still consumes no second unit when the ceiling is derived | The replay case must prove the read happens on the attempt but the second unit is never taken |
| Desk flows stay green | `app/src/views/BookView.test.ts:556` (confirm sends the searched `sellableUnits`), `:770` (second overlapping booking sends the searched count), `:919` (nothing sellable refuses without calling `CreateReservation`), `:1093` (sold-out refusal copy), `:1158` (double-click yields one create), `script/e2e-desk-loop.sh` (its booking step) — unchanged by this change | These trace to `AC-OVB-3` and must pass without a desk edit: no client assertion, catalogue key, control, or copy changes here |
| Evidence cross-reference | `docs/testing/evidence/588/README.md` is the prior trust-boundary record this change's evidence can follow | The implementation PR records the before/after payload pair for the inflated `sellableUnits` booking |

Per-flow implementation diagram (T3). The architecture-side diagrams
are LLD sections 26.3 and 26.4; this is the requirements-side view of
the same flow, citing the code edges the `architect` named:

```mermaid
flowchart TD
    A[CreateReservation or ModifyReservation: request carries sellableUnits  handler.go:168-198, 278-296] --> B[Validate fields, dates, guest, price basis]
    B --> C[Restriction check passes  service.go:114-119, 219-224]
    C --> D[Read capacity: Rooms CheckRoomTypeSellability for the effective type and dates]
    D -- unreachable, timeout, 5xx, unparseable, unwired --> U[503 UPSTREAM_UNAVAILABLE naming rooms and CheckRoomTypeSellability; nothing written]
    D -- 4xx envelope --> P[Surface the provider refusal unchanged]
    D -- read ok --> E[Ceiling = rooms of the type less rooms blocked for the dates  rooms store.ts:343-356]
    E --> F{Overlapping confirmed and checked-in rows below the ceiling?}
    F -- no, ceiling zero or reached --> S[409 CONFLICT naming room type and dates; nothing written]
    F -- yes --> G[Insert confirmed row plus event, or record the change, in one critical section]
    G --> H[200 reservationRef and quotedTotal, or the changed reservation]
    A -.-> N[Request sellableUnits: advisory, ignored]
```

Failure/rollback path: every refusal above writes no reservation row,
no change-history entry, no event, and no idempotency record, so a
refused booking leaves the calendar and the reservation exactly as
they were. The desk shows its existing refusal sentences — the
sold-out string for `CONFLICT`, the plain request-failed string for
the 503. The whole change reverts with the single implementation PR:
the previous guard returns with the request's number, the desk still
sends the field, and no data migration exists in either direction
(`BR-47`..`BR-49`).

### 27.6 Explicitly not specified here (plus gate dependencies)

- Implementation — the Rooms client, the handler and service wiring,
  the store input change, the contract edits, and the guard writes —
  is the downstream `dev` PR for #631, not this section.
- The desk panel is not touched and no reader-visible UI changes, so
  no UI contract section applies; `AC-OVB-3`, the desk Book slice
  requirements, and every catalogue string stand as written.
- Acceptance criteria are `product-owner` work (`AC-OVB-1`..`AC-OVB-3`,
  with the counted states aligned to section 27.1); the
  ADR-0006, HLD, and LLD delta is `architect` work; the guard mapping
  and traceability completions above are `qa-lead` work; the rollback
  note is `release-manager` work.
- Out of scope: relaxing or removing `sellableUnits` from the two
  request contracts (a follow-up); the price-basis decision (#632);
  Rates' own unit-total handling and its plan-default fallback;
  binding the asserted `actor` to the session token (residual risk);
  and any change to the availability view's displayed counts.
- The specified change is tier T3 (the booking trust boundary moves to
  another module's recorded inventory and adds one synchronous
  read with a fail-closed refusal; the contract change is additive
  only). This section is its FR/NFR part; ADR-0006 is `accepted`
  (owner acceptance 2026-11-24) and no implementation PR opens until
  `SPEC-GATE PASS` on #631.

## 28. Folio writes require a verifiable stay (Refs #634)

Requirements delta for the #634 change (audit finding B1, the #625
class: a client-supplied identifier decides a money outcome).
`ensureFolio` creates a folio for any UUID stay id it is handed with no
Stay read
(`services/billing/src/main/java/com/hotel/billing/repo/BillingRepository.java:65-71`),
and all four folio routes reach it with the caller's id
(`services/billing/src/main/java/com/hotel/billing/service/BillingService.java:121`
GetFolioBalance, `:142` PostCharge, `:176` RecordPayment, `:264`
RecordOpenBalanceApproval). A charge, a payment, or an open-balance
approval can therefore be written against a stay that does not exist or
is already closed — an orphan folio Stay's check-out gate never reads,
and money rows with no stay behind them. `FR-BIL-1`, `FR-BIL-2`,
`FR-BIL-3`, and `FR-BIL-7` already promise a folio per stay and the
charges, payments, and approval recorded on it; what they never stated
is whose fact "the stay exists and is in house" is, or what a folio
route must do when Billing cannot read that fact. This section words it.

The scope decision, the done-conditions, the desk copy, and the rollout
delta are `product-owner` work:
`docs/product/acceptance-criteria.md`
[section 20](../product/acceptance-criteria.md) (`AC-FWV-1`..`AC-FWV-7`),
`docs/product/desk-ui-design-rollout.md`
[section 6.21](../product/desk-ui-design-rollout.md) (three plain
refusal sentences, EN + VI), and D-32 in
`docs/project/decision-log.md`
[the decision log](../project/decision-log.md). The tier-T3 architecture
delta is ADR-0008
(`docs/architecture/decisions/adr-0008-folio-write-stay-verification.md`)
and LLD [section 27](../architecture/lld.md); guard traceability and the
release/availability notes are the `qa-lead` and `release-manager`
handoffs. This section words the requirements half: the decision (28.1),
the explicit no-change statements (28.2), the FR delta (28.3), the NFR
statement (28.4), the traceability handoff with its per-flow diagram
(28.5), and the gate dependencies plus the one open reading (28.6). No
`docs/README.md` row flips: every requirements file this change touches
is already `active`.

### 28.1 Decision: the stay's existence and state are Stay's fact, asked before every folio write

As-built trace at this spec head, read-only — the lab reproduction of
the finding belongs in the implementation PR body or an issue comment,
per the issue's scope:

- **A folio is created for any id.** `ensureFolio` inserts the row for
  the handed stay id with `ON CONFLICT (stay_id) DO NOTHING` and never
  asks Stay (`repo/BillingRepository.java:65-71`); all four folio routes
  reach it with the client's id (`service/BillingService.java:121`,
  `:142`, `:176`, `:264`).
- **The provider-side read already exists and already refuses.**
  `GetStayRef` returns the stay link, answers an unknown stay with
  `NOT_FOUND` naming it and a stay outside `in-house` with
  `STATE_ILLEGAL` naming it and its state
  (`services/stay/src/store.ts:406-423`, routed at
  `services/stay/src/server.ts:152-156`); the seam is registered as C8
  in `docs/technical/integration.md` and this document's
  [section 3b](integration-contract-needs.md).
- **Billing never calls it.** No Stay client exists under
  `services/billing/src`, and ADR-0005 records that "Billing's C8
  `GetStayRef` is specified but not called today"; the threat model
  carries the consequence as the post-close charge gap that names this
  change as its follow-up (`docs/technical/security-threat-model.md`,
  R5).
- **Neither definitive refusal is wired in Billing yet.** `ApiException`
  offers `validation`, `notFound`, and `settlementRequired` only
  (`services/billing/src/main/java/com/hotel/billing/web/ApiException.java:34-45`),
  and `UPSTREAM_UNAVAILABLE` is absent from the shared envelope enum
  (`contracts/errors/envelope.json`), so registering the code is part of
  this change — the registration ADR-0005 already requires.
- **The desk reads a departed guest's folio today.** The print screen
  opens the folio with `GetFolioBalance` and then presents
  `ProduceInvoice` / `ProduceReceipt`
  (`app/src/views/PrintView.vue:1028`, `:1120`, `:1157`), so a
  post-departure read must keep working.
- **No producer-side guard exists for the new obligation.** The Billing
  service suite pins today's branch behaviour against a mocked
  repository (`services/billing/src/test/java/com/hotel/billing/service/BillingServiceTest.java:53-261`)
  and mocks no stay read, because none exists; the transport suite
  (`web/BillingControllerTest.java`) pins the routes' shapes only.

The decided behaviour, in five parts:

1. **A stay id selects a stay; it never proves one.** A stay's existence
   and lifecycle state are Stay's facts; a folio's existence, lines,
   balance, and recorded approval are Billing's; the caller's `stayId` is
   which stay the write is about, not evidence that it may take money
   (`BR-50`).
2. **Every folio write verifies the stay, whether or not the folio
   exists.** `PostCharge`, `RecordPayment`, and `RecordOpenBalanceApproval`
   ask Stay on every request — before the idempotency claim and before
   any row — so nothing lands on a closed stay and a replay on a closed
   stay refuses instead of returning a stored line (`FR-FWV-1`).
3. **The folio-creating read verifies; a read of a folio Billing already
   holds does not.** `GetFolioBalance` asks Stay only when the stay
   carries no folio (a `findFolioByStay` miss); a stay that already
   carries a folio is served from Billing in every stay state, so the
   departure invoice and each payment receipt keep printing
   (`FR-FWV-5`). This is the reading LLD 27.2 records and it resolves the
   one overlap in the `AC-FWV` set: `AC-FWV-3`'s "open the folio balance"
   clause binds the **folio-creating** read, while `AC-FWV-5` settles the
   read of an **existing** folio. Serving an existing folio can never
   produce an unverified folio, which is the outcome `AC-FWV-3` exists to
   prevent, and refusing a departed guest's invoice because Stay is
   briefly down would fail `AC-FWV-5` and the print path the desk depends
   on. `product-owner` confirms the reading at the spec gate (28.6).
4. **No new refusal vocabulary.** The definitive answers are the ones
   Stay already returns, surfaced by Billing: `NOT_FOUND` (404) for an
   unknown stay, `STATE_ILLEGAL` (422) for a stay outside `in-house`
   naming the state, and `VALIDATION_FAILED` (400) naming `stayId` for a
   malformed id. `UPSTREAM_UNAVAILABLE` (503) is the fail-closed answer
   for a Stay that cannot be read, and the shared envelope registration
   is the `architect`'s contract edit.
5. **Fail closed, never guess.** An unread Stay refuses the route and
   writes nothing; the offline-first cached-config rule (`NFR-AVL-1`)
   does not extend to a fact that decides money — the same reading
   ADR-0005 took for the folio balance.

Named consequence, deliberately not a requirement here: once writes
refuse on a closed stay, an open balance approved at check-out can no
longer be settled by a folio write after departure. D-32 records it as a
named consequence and the issue's scope lists no late-settlement flow;
nothing already recorded moves — a payment taken before departure still
records, still receipts, and still prints. A late-settlement flow is its
own decision and its own issue (28.6).

| Option | Verdict | Reason |
|---|---|---|
| Keep ensure-on-first-use (status quo) | rejected | That is the finding: a UUID the caller supplies opens a folio and takes money rows with no stay behind them (`AC-FWV-1`). |
| Verify only when the folio is created | rejected | A stay that already carries a folio would still take a post-departure charge, payment, or approval, and the check-out gate would read a folio whose balance moved after the close (`AC-FWV-2`, `BR-46`). |
| Verify on the desk (client-side) | rejected | The desk is the untrusted caller the finding names; a call that skips the desk posts the same rows, so the rule would hold only for clients that honour it. |
| Cache or mirror the stay state inside Billing | rejected | A cached state decides money and goes stale exactly at the close; ADR-0008 records it as a re-tier trigger. |
| Move the folio into Stay or add a conditional folio write | rejected | Folio facts stay Billing's and `RequestCheckoutGate` stays deferred (`docs/technical/integration.md` F4); the bounded read is the one-hop answer. |
| Verify before every write through the registered C8 read, fail closed, no new vocabulary | **chosen** | It uses the provider read that already refuses both definitive cases, adds no operation, state, schema, or event, keeps the close path (Stay -> Billing -> Stay) bounded at one hop, and leaves every recorded folio readable. |

### 28.2 Explicit no-change statements

- The MVP capabilities keep their wording and targets: `FR-BIL-1`,
  `FR-BIL-2`, `FR-BIL-3`, and `FR-BIL-7` gain an amendment pointer to
  this section and keep their Given/When/Then conditions. What changes is
  what Billing must prove before it writes, not what the folio promises.
- No new MVP capability, story, or business-rule id enters the MVP count:
  section 4 keeps its 40 mapped capabilities and its coverage line, and
  the `Check-out`, `Guest folio`, `Room and extra charges`,
  `Payment recording`, and `Invoice and receipt` handoff notes gain a
  `Refs #634` clause. The behaviour is numbered as slice-scoped
  requirements (`FR-FWV-*`, 28.3) on the section 10–25 pattern.
- Charging, settlement, and approval policy are not re-decided: section
  21 keeps the room-charge posting point (`FR-CKP-1`..`FR-CKP-5`,
  `BR-45`), section 22 keeps the close decided on the folio Billing holds
  (`FR-CKS-1`..`FR-CKS-5`, `BR-46`), and whether an approval is needed
  and which role may approve stays the hotel's open-balance rule
  (`BR-17`). The approval-role rule is #625 and is out of scope here.
- Authorization is not re-decided: the caller's session travels on the
  verification read and a rejected session surfaces unchanged, so a
  `401` still reads `UNAUTHENTICATED` (`NFR-SEC-2`). No role gate,
  account, or reach changes; the three fixed roles stay fixed.
- No schema, table, column, migration, stored value, or event change is
  specified. The folio row, its lines, its balance, the recorded
  approval, and the outbox events keep their shape; nothing is
  backfilled, and existing orphan folios are neither deleted, migrated,
  nor repaired (out of scope).
- Read-only invoice and receipt lookups by folio id are unchanged
  (`FR-BIL-4`): `ProduceInvoice` and `ProduceReceipt` keep their shape
  and keep serving a departed stay's folio.
- The desk copy is `product-owner` work: the three plain refusal
  sentences and their EN + VI keys are specified in
  `docs/product/desk-ui-design-rollout.md` section 6.21 and bound by
  `AC-FWV-6`; they reach the panel through `FR-DSP-3`'s existing
  plain-sentence rule. This section adds no catalogue key.
- Money, dates, and numbers keep their decided display shape (sections
  12 and 14, `BR-43`), and print output is unchanged (`FR-BIL-4`,
  `NFR-DSK-2`): a refused route writes nothing, so no invoice or receipt
  changes.
- Audit content is unchanged (`NFR-AUD-1`, `BR-36`): a refusal writes no
  audit entry and a committed write keeps the acting staff member exactly
  as today.
- Sections 7 through 25 stand with their wording and targets unchanged,
  except the four amendment pointers in section 1.6, the five handoff
  clauses in section 4, the two amendment notes in
  `sequence-diagrams.md` (diagrams 10 and 11), the two business rules
  added to `business-rules.md` (section 5, `BR-50`/`BR-51`), and the
  `integration-contract-needs.md` amendments (section 3b, section 8, and
  the section 9 error index).

### 28.3 Behaviour-scoped functional requirements

Ids use the `FWV` (folio write verification) namespace, continuing the
slice-scoped pattern of sections 10 through 25; `BIL` stays the folio
capability namespace. They constrain Billing's folio routes, and each
maps to an accepted done-condition in `AC-FWV-1`..`AC-FWV-7`.

FR-FWV-1 — Every folio write verifies the stay before it writes.
Given a `PostCharge`, `RecordPayment`, or `RecordOpenBalanceApproval`
request; when it is served; then Billing reads the stay through the
registered C8 `GetStayRef` call with the caller's session forwarded,
before the idempotency claim and before any folio row is created, any
line or approval is inserted, the folio balance moves, or an outbox
event is emitted — whether or not the stay already carries a folio — and
only an answer reporting the stay in house proceeds; a stay id selects
the stay and never proves it. Given the same write is repeated with or
without an idempotency key after an earlier attempt; then the
verification still runs first, and the replay is served only from a
verified in-house stay (FR-FWV-3 governs a repeated write after the
close). Traces to: `AC-FWV-1`, `AC-FWV-2`, `AC-FWV-4`; US-BIL-1,
US-BIL-2, US-BIL-3, US-BIL-7; FR-BIL-1, FR-BIL-2, FR-BIL-3, FR-BIL-7;
`BR-50`.

FR-FWV-2 — An unknown stay is refused and nothing is written.
Given a stay id that names no stay Stay knows — the read answers
`NOT_FOUND` naming that same stay; when a charge, a payment, or an
open-balance approval is requested; then the request is refused
`NOT_FOUND` (404) naming the stay, and afterwards no folio row exists
for the id, no charge line, no payment line, no balance movement, no
recorded approval, no idempotency record, and no outbox event. The
refusal is the provider's definitive answer surfaced with its own code
and status, carries no stack trace, and answers the same on all three
writes, on a repeated request, and with or without an idempotency key.
Given the answer is a `NOT_FOUND` naming a different stay or naming
none; then it is a wiring fault, not a stay fact, and FR-FWV-4's
fail-closed answer applies instead. Traces to: `AC-FWV-1`; US-BIL-1,
US-BIL-2, US-BIL-3, US-BIL-7; FR-BIL-1, FR-BIL-2, FR-BIL-3, FR-BIL-7;
`BR-51`.

FR-FWV-3 — A stay outside in-house is refused, with or without a folio.
Given a stay Stay reports outside `in-house` — a closed departure above
all — answering `STATE_ILLEGAL` and naming the state; when a charge, a
payment, or an open-balance approval is requested against it; then the
request is refused `STATE_ILLEGAL` (422) naming the stay and the state,
whether or not the stay already carries a folio, and nothing is written:
no folio row, no line, no approval, no balance movement, no idempotency
record, and no outbox event. Given the stay already carries a folio;
then that folio keeps exactly the lines and the balance it had, and its
invoice still matches what Billing holds (`BR-24`). Given a retry of a
write whose first attempt committed arrives after the close; then the
retry is refused rather than replayed, and the recorded line stays on
the folio. Traces to: `AC-FWV-1`, `AC-FWV-2`; US-BIL-1, US-BIL-2,
US-BIL-3, US-BIL-7; FR-BIL-1, FR-BIL-2, FR-BIL-3, FR-BIL-7; `BR-24`,
`BR-51`.

FR-FWV-4 — An unreadable Stay refuses the folio route and writes
nothing.
Given the verification read cannot establish the stay — a transport
failure, a timeout (the call is bounded so the desk action still fits
its budget), a `5xx`, a non-envelope or unreadable body, or no Stay
client configured; when a folio route is served; then it is refused
`UPSTREAM_UNAVAILABLE` (503) naming the upstream (`stay`) and the
operation (`GetStayRef`), and nothing is created, written, moved,
recorded, or emitted — no folio row, no line, no approval, no balance
movement, no idempotency record, no outbox event — so no unverified
folio is ever created and no write is half-recorded; once Stay answers
again the retried call commits once and not twice. Given a `401`, a
`403`, or another `4xx` envelope from Stay; then it is surfaced
unchanged, so a rejected session still reads `UNAUTHENTICATED` and is
never reported as an outage. An unread Stay is never replaced by a
cached or assumed state: the offline-first availability promise
(`NFR-AVL-1`) does not extend to a fact that decides money. Traces to:
`AC-FWV-3`; US-BIL-1, US-BIL-2, US-BIL-3, US-BIL-7; FR-BIL-1,
FR-BIL-2, FR-BIL-3, FR-BIL-7; `NFR-AVL-1`, `NFR-SEC-2`; `BR-51`.

FR-FWV-5 — A folio Billing already holds stays readable in every stay
state; only the folio-creating read verifies.
Given a stay that already carries a folio; when staff open its balance;
then the read is served from what Billing holds without a stay read, in
every stay state — a closed, departed stay included — so the departure
invoice and each payment receipt still print and still match the folio
lines and balance exactly (`FR-BIL-4`, `BR-24`). Given a stay that
carries no folio; when its balance is opened; then the stay is verified
first and the folio is created only for a stay Stay confirms is in
house, exactly as today — one folio for the stay, a zero balance, the
acting account recorded, and the empty folio shown with its plain
no-lines sentence. Given the stay carrying no folio is unknown, outside
`in-house`, or unreadable; then the open is refused with the same
`NOT_FOUND` / `STATE_ILLEGAL` / `UPSTREAM_UNAVAILABLE` answer and the
same write-nothing rule as FR-FWV-2..FR-FWV-4, so no orphan folio exists
for a stay Billing cannot verify. Traces to: `AC-FWV-3`, `AC-FWV-4`,
`AC-FWV-5`; US-BIL-1, US-BIL-4; FR-BIL-1, FR-BIL-4; `BR-24`, `BR-50`.

The three desk refusals need no new FR: `FR-DSP-3` already binds every
folio refusal to one plain sentence in the active locale, never a
technical code, status number, or stack trace, and the sentences
themselves are the `product-owner` copy in
`docs/product/desk-ui-design-rollout.md` section 6.21 (`AC-FWV-6`).

### 28.4 Non-functional requirements delta: no-change statement

No new NFR is added. The existing NFRs cover the change:

- Availability (`NFR-AVL-1` holds, with its scope clarified): the desk
  keeps working on-premise for every other step, and a folio route whose
  stay cannot be read refuses in the plain catalogue sentence rather
  than serving a cached or assumed stay state. The on-premise promise
  never covered a fact that decides money (`BR-51`).
- Desk response (`NFR-PERF-1` holds): every folio write costs one
  synchronous read bounded by a timeout inside the 3-second action
  bound, and opening an existing folio adds no read; nothing polls and
  no read repeats on a keystroke. A route that cannot verify fails in
  bounded time instead of hanging.
- Concurrency and safety (`NFR-CON-1`, `NFR-CON-2` hold): verification
  runs before the idempotency claim and before every write, so a
  refused route stores no key and a repeated request answers the same,
  and paired simultaneous writes keep today's exactly-once claim. The
  verify-then-write window — a stay closing between the read and the
  committed line — is a recorded residual risk (LLD 27.9, threat-model
  `R5`) and changes no requirement here.
- Security (`NFR-SEC-1`, `NFR-SEC-2` hold): the caller's session travels
  on the read and a rejected session surfaces unchanged; no role,
  account, or reach changes; a client-supplied id no longer decides a
  money outcome.
- Internationalisation (`NFR-I18N-1`, `NFR-DSK-1` hold): service
  messages resolve through the catalogue like every other refusal, the
  three desk sentences are the section 6.21 keys with EN + VI parity and
  matching placeholders, and `script/catalogue-coverage-check.sh` stays
  green. No sentence renders an envelope code.
- Audit (`NFR-AUD-1`, `BR-36` hold): a refused route writes no audit
  entry; a committed write keeps the acting staff member exactly as
  today.
- Print (`NFR-DSK-2` holds): output is unchanged, because a refused
  route writes nothing and an existing folio still reads in every stay
  state.
- Time and locale (`NFR-TZ-1`, `BR-43` hold): no timestamp form is
  added or changed.

### 28.5 Traceability handoff for `qa-lead`

Each row traces to the `AC-FWV` conditions and to this section's FRs.
Guards that exist are cited `file:line` against the tree this
requirement was written on; where no guard exists yet, the row names the
missing guard explicitly and the implementation PR creates it, for
`qa-lead` to re-pin at the merged head. The existing Billing and Stay
suites must pass untouched.

| Item | Guard (on disk today; a row marked missing is created by the implementation PR) | Handoff note for `qa-lead` |
|---|---|---|
| FR-FWV-1 verify before every write | `services/billing/src/test/java/com/hotel/billing/service/BillingServiceTest.java:53-261` (today's branch guards against the mocked repository, with no stay read because none exists — the hole this change closes), `web/BillingControllerTest.java:44-142` (the route shapes) | Missing guards: each of the three writes calls the verifier with the caller's session and the requested stay before `ensureFolio`, the claim, and every insert; an existing folio is verified too; with and without an idempotency key. The repository mock must record no `ensureFolio`, `insertCharge`, `insertPayment`, `addToBalance`, `recordApproval`, `claimOrWait`, or `outbox` on a refusal — a call count, not only the returned status |
| FR-FWV-2 unknown stay | `services/stay/src/server.test.ts:332-348` (the provider already answers an in-house `200` and a closed `422 STATE_ILLEGAL`; no unknown-id guard exists there yet) | Missing guards: all three writes on an id Stay answers `NOT_FOUND` for → `404 NOT_FOUND` naming the stay, nothing written; a repeated request and an idempotency key answer the same; a `NOT_FOUND` naming a different stay or naming none → `503`, never `404` |
| FR-FWV-3 closed stay | `services/stay/src/server.test.ts:332-348` (the provider refusal is pinned), `services/stay/src/store.ts:406-423` (the refusal and its details) | Missing guards: all three writes on a `422` → `STATE_ILLEGAL` naming the stay and state, nothing written, with and without an existing folio; the existing folio keeps its lines and balance; a retry of a committed write after the close refuses while the recorded line stays |
| FR-FWV-4 unreadable Stay | `services/reservations/internal/pricing/client.go:43-96` (the established upstream-call and fail-closed shape this client follows) | Missing guards: transport failure, timeout, `5xx`, non-envelope body, and an unwired client each → `503 UPSTREAM_UNAVAILABLE` naming `stay` and `GetStayRef`, nothing written; a `401` envelope surfaces `UNAUTHENTICATED`; a retry after Stay answers commits once |
| FR-FWV-5 existing-folio read and the fresh folio | `app/src/views/PrintView.vue:1028`, `:1120`, `:1157` (the departure print path opens a departed stay's folio), `BillingServiceTest.java:180-238` (folio balance, approval object, and invoice guards), `:240-261` (receipt guards) | Missing guards: opening an existing folio issues no stay read and answers in every stay state, a closed one included; a folio-less in-house stay still creates exactly one zero-balance folio; a folio-less unknown or closed open refuses and creates nothing |
| Desk refusals stay plain | `app/src/views/FolioView.vue:944-962` (the unknown-folio sentence and its code mapping), `:566-575` (the generic plain fallback), `script/catalogue-coverage-check.sh` | Missing guards: the three section 6.21 sentences render in EN and VI through catalogue keys with matching placeholders, show no code, status, or stack trace, and leave the fields usable; the existing unknown-folio sentence, the departure statements, and the Stay panel sentences stay as they are |
| Regression paths stay green | `BillingServiceTest.java:71-84` (replay), `:148-198` (approval record and its read-back), `:211-261` (invoice and receipts), `app/src/views/PrintView.test.ts` (print exact-match and isolation), `script/e2e-desk-loop.sh` (the desk charge/payment/check-out steps) | These pin today's successful writes, the recorded approval, and the printed documents; they must pass without a desk edit, which is the `AC-FWV-4` fresh-check-in proof |
| Contract and envelope registration | `contracts/errors/envelope.json` (`UPSTREAM_UNAVAILABLE` absent today), `contracts/http/GetFolioBalance.json`, `PostCharge.json`, `RecordPayment.json`, `RecordOpenBalanceApproval.json`, `script/contract-check.sh` | Missing: the four operations gain `NOT_FOUND`, `STATE_ILLEGAL`, and `UPSTREAM_UNAVAILABLE`, the envelope registers `503`, and `contract-check.sh` stays green; the `architect` owns the contract edit, the guard only proves it landed |

Per-flow implementation diagram (T3). The architecture-side diagrams are
LLD sections 27.3 through 27.6; this is the requirements-side view of the
same flow, citing the code edges this section was written against:

```mermaid
flowchart TD
    A[Desk calls a folio route: stayId  BillingService.java:121, :142, :176, :264] --> B{Bearer present and the route's fields valid}
    B -- no --> R400[400 VALIDATION_FAILED naming the field; nothing written]
    B -- yes --> C{GetFolioBalance and the stay already has a folio}
    C -- yes --> S[200 the folio Billing holds, in every stay state; no stay read  FR-FWV-5]
    C -- no --> D[Read GetStayRef with the caller token  store.ts:406-423; server.ts:152-156; FR-FWV-1]
    D -- 404 naming this stay --> N[404 NOT_FOUND naming the stay; no folio row, line, balance move, approval, key, or event  FR-FWV-2]
    D -- 404 naming another stay, or naming none --> W[503 UPSTREAM_UNAVAILABLE: a wiring fault is not a stay fact  FR-FWV-4]
    D -- 422 STATE_ILLEGAL --> X[422 STATE_ILLEGAL naming stay and state; existing folio keeps its lines and balance  FR-FWV-3]
    D -- transport, timeout, 5xx, non-envelope, unwired --> U[503 UPSTREAM_UNAVAILABLE naming stay and GetStayRef; nothing created or written  FR-FWV-4]
    D -- 401 or other 4xx envelope --> P[Surface the provider refusal unchanged  FR-FWV-4]
    D -- 200 in-house --> E{Which route}
    E -- GetFolioBalance --> G[Create the one folio at zero balance  FR-FWV-5]
    G --> S2[200 empty folio, zero balance, no-lines sentence]
    E -- PostCharge, RecordPayment, RecordOpenBalanceApproval --> F{Idempotency key already claimed}
    F -- yes --> H[Return the original line from a verified in-house stay]
    F -- no --> I[Insert line or approval, move balance, emit the folio event, commit  BillingRepository.java:99-135]
    I --> J[200 the line and the fresh balance]
```

Failure/rollback path: every refusal above precedes the claim and every
write, so it leaves no folio row, no line, no approval, no balance
movement, no idempotency record, and no outbox event, and the desk shows
one plain catalogue sentence with nothing recorded. A folio that already
existed is untouched and still readable and printable in every stay
state. The whole change reverts with the single implementation PR: the
new client and its configuration go with the code, the previous
ensure-on-first-use behaviour returns, and no migration, backfill, or
data repair exists in either direction — folios already written, orphaned
ones included, stay as they are.

### 28.6 Explicitly not specified here (plus gate dependencies)

- Implementation — the Billing -> Stay client, the transactional writer
  split, the contract edits, and the guards — is the downstream `dev` PR
  for #634, not this section.
- **The one open reading, for `product-owner` at the gate.**
  `AC-FWV-3`'s "open the folio balance" clause reads broadly, while
  `AC-FWV-5` requires an existing folio to be served in every stay
  state. This section reads `AC-FWV-3` as binding the folio-creating
  read, which is the reading LLD 27.2 records and the one the
  requirements above state. `product-owner` confirms that reading at the
  spec gate, or tightens `AC-FWV-3` to "opens the balance of a stay that
  carries no folio"; until then the reading is explicit here rather than
  silently narrowed.
- Contract delta: the four folio operations' error sets and the
  `UPSTREAM_UNAVAILABLE` registration are `architect` work
  (`contracts/http/*.json`, `contracts/errors/envelope.json`);
  this section states only the requirements-side need (28.3 and
  `integration-contract-needs.md` sections 3b and 9).
- ADR-0008 is `accepted` (owner, 2026-11-26); the implementation PR
  still needs the T3 `SPEC-GATE PASS` on #634 before it merges. The
  `AC-FWV` conditions and the desk copy
  are `product-owner` work; the guard mapping above is `qa-lead` work;
  the release note, the availability note, and the rollback pointer are
  `release-manager` work.
- Out of scope: the approval-role rule (#625); read-only invoice and
  receipt lookups by folio id; deleting, migrating, or repairing existing
  orphan folios; caching or mirroring stay state inside Billing; a
  Billing-side conditional close (`RequestCheckoutGate` stays deferred);
  a late-settlement flow for an approval recorded before departure (D-32
  names the consequence; it needs its own issue and decision); binding
  the asserted `actor` to the session token (`R6`); and any
  retry/backoff policy beyond the single bounded read.
- The specified change is tier T3 (a new fail-closed dependency edge on
  the money path plus a new contract error set, with no data-model
  change), confirmed by `architect`. This section is its FR/NFR part; no
  implementation PR opens until `SPEC-GATE PASS` on #634.

## 29. Backend faults answer an internal-error code (Refs #627)

Requirements delta for the #627 change (audit finding C1): every Node
service answers an unexpected exception with HTTP 500 but the body code
`VALIDATION_FAILED`, the token that states the caller's request was
wrong (`services/stay/src/server.ts:79-85`,
`services/guests/src/server.ts:50-56`, `services/rooms/src/server.ts:50-56`,
`services/admin/src/server.ts:58-64`), so a database or driver failure
reaches the desk as bad input. No canonical FR stated what a service must
answer when an operation fails for a reason that is not one of the
hotel's refusals, and none bound the codes a service serves to the one
shared contract enum. This section words both, for the four Node
services that serve the desk.

The scope decision, the counted done-conditions, and the desk no-change
rule are `product-owner` work: `docs/product/acceptance-criteria.md`
[section 21](../product/acceptance-criteria.md) (`AC-ERR-1`..`AC-ERR-5`)
and D-33 in `docs/project/decision-log.md`
[the decision log](../project/decision-log.md). The contract
registration, the technical taxonomy, and the architecture-side
per-flow diagram are `architect` work: `contracts/errors/envelope.json`,
`docs/technical/error-handling.md`
[section 1](../technical/error-handling.md), and LLD
[section 28](../architecture/lld.md). Guard traceability is the
`qa-lead` handoff (`docs/testing/traceability-matrix.md` section 21);
the release note and the rollback pointer are the `release-manager`
handoff. This section words the requirements half: the decision (29.1),
the explicit no-change statements (29.2), the FR delta (29.3), the NFR
statement (29.4), the traceability handoff with its per-flow diagram
(29.5), and the gate dependencies plus out-of-scope list (29.6). No
`docs/README.md` row flips: every requirements file this change touches
is already `active`.

### 29.1 Decision: a backend fault is never bad input, and the contract enum is the one vocabulary

As-built trace at this spec head (pre-change), read-only — the lab
reproduction of the finding belongs in the implementation PR body or an
issue comment, per the issue's scope. The implementation PR moves the
four literals to `INTERNAL_ERROR` and the four maps to the contract's
eleven codes; the pins below are the state this requirement was written
against and are refreshed at the merged head by `qa-lead`.

- **Every Node catch-all answers a 500 with a refusal code.** The
  unexpected-exception arm of each service writes `writeJson(res, 500,
  …)` with the literal `code: "VALIDATION_FAILED"`:
  `services/stay/src/server.ts:79-85` (the literal at `:81`),
  `services/guests/src/server.ts:50-56` (`:52`),
  `services/rooms/src/server.ts:50-56` (`:52`), and
  `services/admin/src/server.ts:58-64` (`:60`).
- **No internal-error token exists in the maps.** Each service's
  `ErrorCode` union and `STATUS_BY_CODE` register refusal codes only —
  seven in Stay, Guests, and Rooms; eight in Admin, which adds
  `IDENTITY_LOCKED` (`services/{stay,guests,rooms}/src/errors.ts:4-27`,
  `services/admin/src/errors.ts:4-29`) — so a fault has no token of its
  own to answer with, and the catch-all borrows a refusal's.
- **A store failure reaches that arm.** Stay's Postgres store calls the
  pool and its clients directly and throws `HttpError` only for a
  product refusal (`services/stay/src/pgstore.ts:207-219`, `:302-306`,
  `:344-362`; the `HttpError` throws at `:212-219`, `:300`,
  `:352-362`), so a driver error is an ordinary exception and lands in
  the 500 arm.
- **The contract enum is what the maps have to follow.**
  `contracts/errors/envelope.json:9` holds the `code` enum and `:16-28`
  the `statusMapping`; the Admin contract-sync guard constructs every
  `statusMapping` entry as an `HttpError` and asserts its status
  (`services/admin/src/errors.test.ts:30-34`), and
  `script/contract-check.sh` gates the file itself.
- **`UPSTREAM_UNAVAILABLE` was emitted and described but
  unregistered.** Reservations answers it when the stay-restriction
  check cannot be trusted
  (`services/reservations/internal/service/service.go:76-83`), while the
  token was absent from the enum and from all four Node maps. The
  architect part of this change registers it together with
  `INTERNAL_ERROR` (500) and the `METHOD_NOT_ALLOWED` (405) the Go and
  Billing conformance changes consume
  (`docs/technical/error-handling.md:26-40`).
- **The desk already refuses to render a code.** A desk guard forbids a
  raw envelope token or a status number in rendered text
  (`app/src/views/desk-edge-guards.test.ts:38-45`), and a failed read
  renders the shell's plain request-failed sentence
  (`app/src/views/RoomsView.vue:669-681`), so the token changes none of
  the desk's words.
- **No guard drives the catch-all today.** The four service suites pin
  health, routing, and refusal answers (`services/guests/src/server.test.ts:43-51`
  and the same test in the three siblings) and none constructs a
  non-`HttpError` failure, which is why the wrong token never failed a
  test.

The decided behaviour, in five parts:

1. **A backend fault is never bad input.** `VALIDATION_FAILED` (400)
   states that the caller's body or a field is wrong and keeps exactly
   that meaning; an unexpected exception — a store or driver failure, a
   wiring fault, a crash — is answered with `INTERNAL_ERROR` (500), so
   the desk and support can tell a fault from a mistake (`FR-ERR-1`).
2. **One token for one meaning, in all four services.** Every Node
   service that serves the desk answers the same code for the same
   meaning; no service keeps a local variant, and a later caller that
   copies the catch-all inherits the token.
3. **The envelope shape does not change.** The `5xx` answer keeps
   `code`, `message`, `details`, and `traceId`; the message stays the
   existing plain `error.transport.unexpected` catalogue sentence,
   `details` stays empty rather than inventing a field, and `traceId` is
   present on every answer. No driver, SQL, host, path, or stack-trace
   text ever reaches the envelope (`NFR-I18N-1`).
4. **The contract enum is the single vocabulary and the maps follow
   it.** `INTERNAL_ERROR` (500), `UPSTREAM_UNAVAILABLE` (503), and
   `METHOD_NOT_ALLOWED` (405) are registered in
   `contracts/errors/envelope.json` in the same change, and all four
   Node maps accept the three tokens with those statuses, so no service
   answers a code the contract does not list and no gate drifts
   (`FR-ERR-2`).
5. **Existing refusals are untouched.** Every refusal path keeps its
   code and its status; nothing is reclassified as an internal error
   because the transport now has a token for faults (`FR-ERR-3`).

| Option | Verdict | Reason |
|---|---|---|
| Keep `VALIDATION_FAILED` on the 500 (status quo) | rejected | That is the finding: a database failure reads to the desk as bad input, so staff act on a wrong reading and support cannot separate a fault from a mistake (`AC-ERR-1`). |
| Add a service-local token per Node service | rejected | Four spellings of one meaning is the drift the contract enum exists to prevent; the Admin contract-sync guard and `contract-check` read one vocabulary (`AC-ERR-2`). |
| Answer a fault with `UPSTREAM_UNAVAILABLE` (503) | rejected | That token means a provider that had to be read could not be read, so the operation fails closed; a local crash or store failure names no upstream and carries no operation (`BR-59`). |
| Add an envelope field (for example `kind: "fault"`) | rejected | The envelope shape is `code`, `message`, `details`, `traceId`; the `code` token carries the distinction and no client schema changes (`FR-ERR-1`). |
| One internal-error token registered in the contract enum and honoured by all four Node maps, refusals untouched | **chosen** | It states the meaning once, keeps every refusal as decided, changes no envelope field or desk surface, and holds the enum, the taxonomy, and the four maps in one vocabulary (`FR-ERR-1`..`FR-ERR-3`). |

### 29.2 Explicit no-change statements

- The MVP capabilities keep their wording and targets: no `FR-RES-*`,
  `FR-FDK-*`, `FR-RMS-*`, `FR-RTE-*`, `FR-GST-*`, `FR-BIL-*`,
  `FR-RPT-*`, `FR-ADM-*`, or `FR-CUS-*` condition changes. No new MVP
  capability, story, or business-rule count moves: section 4 keeps its
  40 mapped capabilities and its coverage line, and the behaviour is
  numbered as slice-scoped requirements (`FR-ERR-*`, 29.3) on the
  section 10–28 pattern.
- The refusal vocabulary is not re-decided: every code and status the
  hotel already answers with stays as written (`FR-ERR-3`), and the
  requirements-side error index
  (`integration-contract-needs.md` section 9) gains the fault-token row
  and loses none.
- The envelope shape is not re-decided: `code`, `message`, `details`,
  and `traceId` stay the four fields (`docs/technical/error-handling.md`
  section 1 stands), the fault message stays the existing catalogue
  sentence, and no field is added, renamed, or removed.
- The desk is not changed: no route, shell layout, catalogue key,
  sentence, or print rule moves. `FR-DSP-3` stands — a rendered failure
  is one plain sentence and never a code, status number, or stack trace
  — so `INTERNAL_ERROR` is not new copy and reaches no screen.
- Authorization is not re-decided: no role, account, or reach changes,
  and a rejected session still answers `UNAUTHENTICATED` and routes the
  desk to its sign-in gate (`NFR-SEC-2` holds).
- Availability and desk response are not re-decided: a fault is still a
  `5xx` outcome that the desk already treats as an unreadable outcome
  (`docs/technical/error-handling.md` section 4, Refs #647), and the
  change adds no call, retry, backoff, or wait (`NFR-AVL-1`,
  `NFR-PERF-1` hold).
- No schema, table, column, migration, stored value, or event change is
  specified; the data dictionary is unchanged and nothing is backfilled
  or repaired.
- Audit content is unchanged (`NFR-AUD-1`, `BR-36`): a fault writes no
  audit entry today and none is added, and a committed change keeps the
  acting staff member exactly as today.
- Idempotency is unchanged (`NFR-CON-1`, `NFR-CON-2` hold): a fault
  leaves the write's fate unknown exactly as a `5xx` does today, and no
  retry policy is introduced by this change.
- Sections 7 through 28 stand with their wording and targets unchanged,
  except the `FR-DSP-3` amendment pointer (section 8.2), the section 4
  cross-cutting amendment paragraph, and the one business rule added in
  `business-rules.md` (`BR-59`).

### 29.3 Behaviour-scoped functional requirements

Ids use the `ERR` (shared failure vocabulary) namespace, continuing the
slice-scoped pattern of sections 10 through 28. They constrain the four
Node services' answer to a failed operation, and each maps to an accepted
done-condition in `AC-ERR-1`..`AC-ERR-3`.

FR-ERR-1 — An unexpected failure answers `INTERNAL_ERROR`, never
`VALIDATION_FAILED`.
Given any operation of Stay, Guests, Rooms, or Admin is reached and the
call fails for a reason that is not one of the hotel's refusals — an
unexpected exception, a store or driver failure, a wiring fault, or a
crash; when the service answers; then the answer is HTTP 500 carrying
the shared envelope with `code` equal to `INTERNAL_ERROR` and never
`VALIDATION_FAILED`, `message` equal to the existing plain
unexpected-failure sentence carrying no driver, SQL, host, path, or
stack-trace text, `details` empty rather than carrying an invented
field, and `traceId` present, so the desk and support can tell a fault
from bad input and trace it. Given the same service serves its next
request; then it answers normally, so one fault never leaves the module
unable to serve. Given the same failing call is repeated; then it
answers the same way and a fault is never reported as bad input on a
retry. Given the failure is one of the hotel's refusals — a malformed
body or field, a rejected session, a locked identity, an out-of-role
attempt, an unknown route or entity, a conflict, an illegal state, an
unmet settlement gate, or an unreadable provider; then that refusal's
own code and status answer and only the non-refusal throw answers
`INTERNAL_ERROR` (`FR-ERR-3`). Traces to: `AC-ERR-1`; FR-DSP-3;
NFR-I18N-1; NFR-AUD-1; `BR-59`.

FR-ERR-2 — The codes a service serves are the contract's one
vocabulary.
Given the shared contract registers the envelope vocabulary in
`contracts/errors/envelope.json`; when any of the four Node services
answers a failure; then its `code` is one the contract enum lists and
its HTTP status is that code's `statusMapping` entry, and the service
answers no code the enum omits. Given this change lands; then the enum
and its status mapping register `INTERNAL_ERROR` (500),
`UPSTREAM_UNAVAILABLE` (503), and `METHOD_NOT_ALLOWED` (405) beside the
codes already registered, `docs/technical/error-handling.md` section 1
describes all three with their statuses, and each of the four Node maps
accepts the three tokens at those statuses — Stay, Guests, and Rooms
keep `IDENTITY_LOCKED` admin-only as today, and Admin keeps the entry it
already carries — so the enumeration of emitted codes and the contract
cannot drift. Given the change is verified; then `script/contract-check.sh`
passes with every served or derived copy matching the single source, and
the Admin guard that resolves every `statusMapping` entry in code passes
(`services/admin/src/errors.test.ts:30-34`). Given a later change adds a
code to the contract; then the maps and the guard move in that same
change rather than drifting apart. Traces to: `AC-ERR-2`; ADR-0004 D1
(additive code); `BR-59`.

FR-ERR-3 — Every existing refusal keeps its code and its status.
Given a refusal the hotel already decided — a malformed body or field
(`VALIDATION_FAILED`, 400), a rejected or expired session
(`UNAUTHENTICATED`, 401), a locked identity (`IDENTITY_LOCKED`, 401), an
out-of-role attempt (`FORBIDDEN`, 403), an unknown route, path, entity,
or stay (`NOT_FOUND`, 404), a conflict (`CONFLICT`, 409), an unmet
settlement gate (`SETTLEMENT_REQUIRED`, 409), an illegal state
(`STATE_ILLEGAL`, 422), or a provider that had to be read and could not
be (`UPSTREAM_UNAVAILABLE`, 503); when it is raised; then its code and
HTTP status are exactly what they answer today, its `message` and
`details` name what they name today, and no product refusal is
reclassified as `INTERNAL_ERROR`. Given a refusal and a fault are
possible on the same operation; then the refusal answers with its own
code and only the non-refusal throw answers the internal-error token, so
the two meanings never share a token. Given the refusal conditions
written earlier — `AC-FDK-2`, `AC-CKO-1`, `AC-CKO-2`, and
`FR-FWV-2`..`FR-FWV-4`; then they hold exactly as written. Given a Node
service is reached with an unknown operation or a wrong method; then it
keeps its `404 NOT_FOUND` answer: `METHOD_NOT_ALLOWED` (405) is
registered for the Go and Billing conformance changes (#628, #629) and
no desk action sends or can receive it. Traces to: `AC-ERR-3`;
`FR-FDK-2`; `FR-BIL-7`; `FR-FWV-2`..`FR-FWV-4`; `BR-59`.

### 29.4 Non-functional requirements delta: no-change statement

No new NFR is added. The existing NFRs cover the change:

- Internationalisation (`NFR-I18N-1` holds): the fault sentence stays
  the `error.transport.unexpected` catalogue string in both locales, no
  catalogue key is added or removed, and the new token is never rendered
  as text (`FR-DSP-3`, `AC-ERR-5`). The answer carries no driver, SQL,
  host, path, or stack-trace text.
- Audit (`NFR-AUD-1`, `BR-36` hold): a fault writes no audit entry and
  a committed change keeps the acting staff member and timestamp exactly
  as today; the envelope's `traceId` correlation is unchanged.
- Availability (`NFR-AVL-1` holds): the desk keeps working on-premise
  for every other step, and a fault is still an unreadable outcome under
  the existing rule (`docs/technical/error-handling.md` section 4) —
  nothing released, the rooms named to re-read.
- Desk response (`NFR-PERF-1` holds): no call, retry, backoff, or wait
  is added; the `5xx` answer is written in the same request.
- Concurrency and safety (`NFR-CON-1`, `NFR-CON-2` hold): idempotency
  and the paired-write guards are untouched, and a fault leaves the
  write's fate unknown exactly as today.
- Security (`NFR-SEC-1`, `NFR-SEC-2` hold): no role, account, or reach
  changes, a rejected session keeps `UNAUTHENTICATED`, and the `5xx`
  message discloses strictly less than a driver error would.
- Print (`NFR-DSK-2` holds): no print surface or rule moves.
- Time and locale (`NFR-TZ-1`, `BR-43` hold): no timestamp or date form
  is added or changed.

### 29.5 Traceability handoff for `qa-lead`

Each row traces to the `AC-ERR` conditions and to this section's FRs.
Guards that exist are cited `file:line` against the tree this
requirement was written on; where no guard exists yet, the row names the
missing guard explicitly and the implementation PR creates it, for
`qa-lead` to re-pin at the merged head. The existing suites must pass
untouched, which is the `FR-ERR-3` proof.

| Item | Guard (on disk today; a row marked missing is created by the implementation PR) | Handoff note for `qa-lead` |
|---|---|---|
| FR-ERR-1 the `INTERNAL_ERROR` answer, per service | `services/{guests,rooms,stay,admin}/src/server.test.ts` — the bind-and-request harness every answer test reuses (`guests/src/server.test.ts:10-27`, `rooms:8-25`, `stay:15-32`, `admin:6-23`); the fault sentence is catalogue-owned (`services/stay/src/messages.test.ts:21`). Missing today: no test drives the catch-all | Missing guards, one per service: stub the store so an operation throws a plain `Error` (not an `HttpError`), then assert HTTP 500, a JSON body, exactly the four envelope keys, `code: "INTERNAL_ERROR"`, the `error.transport.unexpected` sentence, `details` equal `{}`, a non-empty `traceId`, and no `VALIDATION_FAILED`; assert the next request on the same server answers normally; assert an `HttpError` refusal on the same route still answers its own code and status |
| FR-ERR-2 contract-enum conformance | `contracts/errors/envelope.json:9`, `:16-28`; `script/contract-check.sh`; `services/admin/src/errors.test.ts:30-34` (the Admin map resolves every `statusMapping` entry) | Missing guards: each of the four maps yields `INTERNAL_ERROR` 500, `UPSTREAM_UNAVAILABLE` 503, and `METHOD_NOT_ALLOWED` 405 through `new HttpError(...).status`; a guard enumerates every code a service can emit and fails on any code the enum omits, so a later token cannot drift |
| FR-ERR-3 refusals unchanged | `services/stay/src/server.test.ts:48-56` (unknown path → `NOT_FOUND` envelope) and the same test in the three siblings; the four `errors.ts` maps (`services/{stay,guests,rooms}/src/errors.ts:4-27`, `admin:4-29`); `services/admin/src/errors.test.ts:30-34`; `app/src/views/desk-edge-guards.test.ts:38-45` (no raw envelope token or status number rendered) | These pin today's refusal codes, statuses, and the desk's no-leak rule; they must pass without an edit. The new `5xx` guards above must not move any refusal assertion, and `METHOD_NOT_ALLOWED` must stay unreachable from a Node route |
| Desk behaviour unchanged | `app/src/views/desk-edge-guards.test.ts:38-45`; `app/src/views/RoomsView.vue:669-681` (the plain request-failed sentence); `script/catalogue-coverage-check.sh` | Missing: no new desk guard is needed — the change adds no sentence; confirm no catalogue key was added or removed and that a `5xx` still renders the plain sentence with no token |

Per-flow implementation diagram (T2). The architecture-side diagram is
LLD section 28.2; this is the requirements-side view of the same flow,
citing the code edges this section was written against:

```mermaid
flowchart TD
    A[Desk calls an operation of Stay, Guests, Rooms, or Admin: POST /v1/MODULE/Operation  stay/src/server.ts:76] --> B{Route, session, and body accepted}
    B -- no --> R400[4xx refusal with its own code and status: VALIDATION_FAILED 400, UNAUTHENTICATED 401, IDENTITY_LOCKED 401, FORBIDDEN 403, NOT_FOUND 404, CONFLICT 409, STATE_ILLEGAL 422, SETTLEMENT_REQUIRED 409  FR-ERR-3]
    B -- yes --> C{Operation outcome}
    C -- success --> S[200 operation payload]
    C -- HttpError product refusal --> R4B[4xx refusal from the service map, unchanged  errors.ts:13-33; FR-ERR-3]
    C -- unexpected throw: not an HttpError --> E[500 INTERNAL_ERROR  server.ts:79-85; FR-ERR-1]
    E --> F[message: plain unexpected-failure sentence; details empty; fresh traceId]
    F --> G[desk applies the unreadable-outcome rule: nothing released, rooms named to re-read  RoomsView.vue:669-681]
    G --> H[Support traces traceId; the next request answers normally]
```

Failure/rollback path: the catch-all writes one envelope and mutates
nothing, so a fault has no earlier write of its own call to take back; a
multi-call desk action that receives the `5xx` applies the existing
unreadable-outcome rule (`docs/technical/error-handling.md` section 4)
and releases nothing. The whole change reverts with the single
implementation PR: the four literals fall back to
`VALIDATION_FAILED`-on-500, the four maps lose the three entries, and
the contract enum loses the three tokens — no migration, backfill, or
data repair exists in either direction, and the desk's words, routes,
and print output are unaffected either way.

### 29.6 Explicitly not specified here (plus gate dependencies)

- Implementation — the four catch-all literals, the four `errors.ts`
  maps, and the per-service `5xx` guards — is the downstream `dev` PR for
  #627, not this section.
- Contract delta: the `contracts/errors/envelope.json` enum and
  `statusMapping`, the technical taxonomy
  (`docs/technical/error-handling.md` section 1), and the
  architecture-side per-flow diagram (LLD section 28) are `architect`
  work; this section states only the requirements-side need and cites the
  registered vocabulary without re-authoring it.
- The `AC-ERR` conditions, D-33, and the desk no-change rule are
  `product-owner` work; the guard mapping above is `qa-lead` work
  (`docs/testing/traceability-matrix.md` section 21); the release note,
  the rollback pointer, and the operations note are `release-manager`
  work. No implementation PR opens until `SPEC-GATE PASS` on #627.
- Out of scope: deduplicating the four `errors.ts` copies into a shared
  module (a repo-layout decision for `architect` with its own issue);
  the Go and Java services' own `5xx` mappings (#628 and #629, including
  their `METHOD_NOT_ALLOWED` consumption); any retry or backoff policy; a
  new envelope field or a client-side change in what a `500` means beyond
  the code token; and per-answer rollback semantics, which the existing
  unreadable-outcome rule already settles.
- The specified change is tier T2 (a caller-visible wire-vocabulary
  change — a new token on the `5xx` path plus a grown contract enum —
  with no new subsystem, dependency edge, data model, lifecycle state, or
  reader-visible surface), confirmed by `product-owner` and `architect`.
  This section is its FR/NFR part.

## 30. Bounded request bodies and finite server timeouts (Refs #630)

Requirements delta for the #630 change (audit finding C5): no backend
service bounds a request body — the four Node `readBody` copies
accumulate every chunk and concatenate the lot
(`services/stay/src/server.ts:10-35`, `services/guests/src/server.ts:10-35`,
`services/rooms/src/server.ts:10-35`, `services/admin/src/server.ts:9-34`)
and the three Go `decodeBody` copies hand `r.Body` straight to the JSON
decoder (`services/reservations/internal/handler/handler.go:43-66`,
`services/rates/internal/handler/handler.go:41-64`,
`services/reporting/internal/handler/handler.go:45-68`) — and no server
declares a timeout of its own (the three `main`s call the package-level
`http.ListenAndServe` with an address and a handler only:
`services/reservations/cmd/server/main.go:52`,
`services/rates/cmd/server/main.go:42`,
`services/reporting/cmd/server/main.go:34`). One oversized body or one
slow peer can therefore exhaust the memory of the single on-premise host
or hold a connection and a worker for as long as the peer chooses. The
shared envelope already owns the refusal vocabulary, but no NFR stated a
body ceiling, a refusal raised before any work, or a finite server
bound, so nothing in the requirements set could fail when a service
buffered an unbounded body or waited forever.

The scope decision, the counted done-conditions, and the desk no-change
rule are `product-owner` work: `docs/product/acceptance-criteria.md`
[section 22](../product/acceptance-criteria.md) (`AC-BND-1`..`AC-BND-5`),
D-34 in `docs/project/decision-log.md`
[the decision log](../project/decision-log.md), and R-13 in
`docs/project/risk-register.md`. The ceiling's enforcement point per
service, the chosen timeout values, and the architecture-side per-flow
diagram are `architect` work: LLD
[section 29](../architecture/lld.md), `docs/technical/error-handling.md`
[section 1.1](../technical/error-handling.md), and
`docs/technical/integration.md`
[section 10](../technical/integration.md). Guard traceability is the
`qa-lead` handoff (`docs/testing/traceability-matrix.md` section 22);
the release note and the rollback pointer are the `release-manager`
handoff. This section words the requirements half: the decision (30.1),
the explicit no-change statements (30.2), the NFR delta (30.3), the
traceability handoff with its per-flow diagram (30.4), and the gate
dependencies plus out-of-scope list (30.5). No `docs/README.md` row
flips: every requirements file this change touches is already `active`.

### 30.1 Decision: one declared ceiling and finite server bounds on every ingress path

As-built trace at this spec head (pre-change), read-only — the lab
reproduction of the finding belongs in the implementation PR body or an
issue comment, per the issue's scope. The pins below are the state this
requirement was written against and are refreshed at the merged head by
`qa-lead`.

- **The four Node services accumulate a body with no bound.** `readBody`
  pushes every chunk into an array (`services/stay/src/server.ts:13`,
  `services/guests/src/server.ts:13`, `services/rooms/src/server.ts:13`,
  `services/admin/src/server.ts:12`) and concatenates the lot before
  parsing (`services/stay/src/server.ts:15`,
  `services/guests/src/server.ts:15`, `services/rooms/src/server.ts:15`,
  `services/admin/src/server.ts:14`). No copy inspects `content-length`,
  counts bytes, or stops reading.
- **The four Node servers declare no timeout of their own.** Each server
  is created bare (`services/stay/src/server.ts:74`,
  `services/guests/src/server.ts:45`, `services/rooms/src/server.ts:45`,
  `services/admin/src/server.ts:53`) and started as it came back
  (`services/stay/src/index.ts:34`, `services/guests/src/index.ts:21`,
  `services/rooms/src/index.ts:21`, `services/admin/src/index.ts:34`):
  no service sets `headersTimeout`, `requestTimeout`, `timeout`, or
  `keepAliveTimeout`, so no bound is declared by the service itself.
- **The three Go services decode the raw body with no cap.** `decodeBody`
  hands `r.Body` to `json.NewDecoder`
  (`services/reservations/internal/handler/handler.go:48`,
  `services/rates/internal/handler/handler.go:46`,
  `services/reporting/internal/handler/handler.go:50`) and no
  `http.MaxBytesReader` is written anywhere in the tree.
- **The three Go servers run with no declared timeout.** Each `main`
  calls the package-level `http.ListenAndServe(addr, newHandler(mux))`
  (`services/reservations/cmd/server/main.go:52`,
  `services/rates/cmd/server/main.go:42`,
  `services/reporting/cmd/server/main.go:34`), which builds a server with
  no `ReadHeaderTimeout`, `ReadTimeout`, `WriteTimeout`, or
  `IdleTimeout`: a peer may take unlimited time to send headers, send a
  body, or drain the response.
- **Billing's embedded server declares no bound either.**
  `services/billing/src/main/resources/application.properties:1-8`
  carries only the port, the datasource, and Flyway — no
  `server.tomcat.*` size or timeout setting — and every operation binds
  its body through `@RequestBody Map<String, Object>`
  (`services/billing/src/main/java/com/hotel/billing/web/BillingController.java:76`
  and the siblings), which Jackson fills before the controller's
  `requireToken` (`:67-72`) runs, so the body is read and parsed before
  any handler validation at all.
- **The code and status a too-large body needs already exist.**
  `VALIDATION_FAILED` is in the contract enum and maps to 400
  (`contracts/errors/envelope.json:9`, `:16-28`), every Node map carries
  it (`services/stay/src/errors.ts:16-27`; Guests, Rooms, and Admin carry
  the same shape), and Billing renders every refusal through one envelope
  builder (`services/billing/src/main/java/com/hotel/billing/web/ApiExceptionHandler.java:34-49`).
  No new token, status, or envelope field is needed.
- **No body or timeout guard exists today.** The service suites pin
  health, routing, and refusal answers through their bind-and-request
  harnesses (`services/stay/src/server.test.ts:17`,
  `services/guests/src/server.test.ts:12`,
  `services/rooms/src/server.test.ts:10`,
  `services/admin/src/server.test.ts:8`,
  `services/reservations/internal/handler/handler_test.go:32`,
  `services/billing/src/test/java/com/hotel/billing/web/BillingControllerTest.java:35`)
  and none sends an over-limit body or asserts a timeout value. The
  message-catalogue guards pin the transport sentences one by one
  (`services/stay/src/messages.test.ts:18-22`, the three siblings with
  the same block; `services/reservations/internal/messages/messages_test.go:26`,
  and the Rates/Reporting siblings; Billing's
  `services/billing/src/test/java/com/hotel/billing/util/MessagesTest.java:24`)
  and none pins a too-large sentence, because none exists.
- **The largest contract payload is far below any sane ceiling.**
  `contracts/http/ModifyReservation.json` is the biggest request schema
  at 3 530 bytes (next: `CreateReservation.json` 3 153,
  `AttachReservation.json` 3 118, `CheckOut.json` 3 093), so a 65 536-byte
  ceiling leaves more than 18× headroom over anything the desk can send.

The decided behaviour, in six parts:

1. **One number for every ingress path.** The request-body maximum is
   **65 536 bytes (64 KiB)** in all eight backend services — Stay,
   Guests, Rooms, Admin, Reservations, Rates, Reporting, and Billing —
   declared once per service as a named constant (`NFR-BND-2`).
2. **An oversized body is the caller's mistake, not a fault.** It is
   refused with the shared envelope and `VALIDATION_FAILED` (400), with
   `details` naming the field `body`, a fresh `traceId`, and the new
   plain catalogue sentence `error.transport.body_too_large` ("Request
   body is too large.") in every service's catalogue. The established
   caller-input code is reused (`BR-59` keeps its meaning: the caller's
   request was wrong) and no `PAYLOAD_TOO_LARGE` token is added
   (`NFR-BND-1`).
3. **Refuse before work.** The ceiling is enforced while the body is
   read, before JSON parsing and before any store, provider, or folio
   call, so a refused request writes nothing and leaves no half-finished
   operation (`NFR-BND-1`).
4. **One complete answer, never a partial one.** The refusal is exactly
   one envelope reply; the surplus is never accumulated in full, no
   truncated JSON is parsed, and no second answer is written
   (`NFR-BND-1`).
5. **Finite bounds on every server the bundle runs.** Each server binds
   a header-read, a body-read, a response-write, and an idle bound; the
   chosen values stay above the longest wait a legitimate desk call can
   make — the 5-second Reservations → Rates pricing read
   (`services/reservations/internal/pricing/client.go:33`) and Stay's
   2-second completion read
   (`services/stay/src/reservationsClient.ts:31`) — so no in-ceiling
   request is cut off (`NFR-BND-3`).
6. **Nothing under the ceiling changes.** Every body at or below the
   ceiling is served exactly as today, a body at exactly 65 536 bytes is
   accepted and one byte more is refused, and no contract file, desk
   screen, catalogue key other than the one sentence, or print rule
   changes (`NFR-BND-1`).

| Option | Verdict | Reason |
|---|---|---|
| Keep no body ceiling and no server timeout (status quo) | rejected | That is the finding: one oversized body or one stalled peer can exhaust the single on-premise host or hold a worker indefinitely, and no requirement states otherwise (`AC-BND-1`, `AC-BND-3`). |
| Refuse with a new `PAYLOAD_TOO_LARGE` (413) token | rejected | The contract enum and its status mapping are the one vocabulary (ADR-0004 D1), a too-large body is already the caller's input being wrong, and adding a token forces a contract, four Node map, and Billing handler change for no new meaning (`AC-BND-2`). |
| Put the ceiling and the timeouts in configuration | rejected | That is a deployment/environment delta (T4) with per-hotel drift, and the 18× headroom means no hotel needs to tune it; D-34 keeps both as code constants. |
| Let each service pick its own ceiling and timeouts | rejected | Eight numbers to reason about invites drift; one ceiling states the transport rule once, and the per-service timeout values are sized by the same rule (above the longest legitimate wait). |
| One 65 536-byte code constant per service, the established `VALIDATION_FAILED` refusal raised before parse, and explicit finite header/body/write/idle bounds | **chosen** | It states the transport rule once, reuses the refusal vocabulary and the envelope unchanged, writes nothing for a refused request, keeps every in-ceiling payload and every existing refusal exactly as today, and bounds every stalled peer (`NFR-BND-1`..`NFR-BND-3`). |

### 30.2 Explicit no-change statements

- The MVP capabilities keep their wording and targets: no `FR-RES-*`,
  `FR-FDK-*`, `FR-RMS-*`, `FR-RTE-*`, `FR-GST-*`, `FR-BIL-*`,
  `FR-RPT-*`, `FR-ADM-*`, or `FR-CUS-*` condition changes. Section 4
  keeps its 40 mapped capabilities and its coverage line: the transport
  bound is a requirement on every operation, not a capability.
- The refusal vocabulary is not re-decided: no code or status is added
  or changed, the contract enum and `statusMapping`
  (`contracts/errors/envelope.json:9`, `:16-28`), the four Node maps
  (`services/stay/src/errors.ts:16-27` and the three siblings), and
  Billing's handler
  (`services/billing/src/main/java/com/hotel/billing/web/ApiExceptionHandler.java:34-49`)
  stay exactly as they are, and the requirements-side error index
  (`integration-contract-needs.md` section 9) gains the over-limit row
  and loses none.
- The envelope shape is not re-decided: `code`, `message`, `details`,
  and `traceId` stay the four fields (`docs/technical/error-handling.md`
  section 1 stands), and `details` uses the established `field` shape.
- The desk is not changed: no route, shell layout, catalogue key beyond
  `error.transport.body_too_large`, sentence, or print rule moves.
  `FR-DSP-3` stands — a rendered failure is one plain sentence and never
  a code, status number, or stack trace — and the refusal's
  `details.field` value `body` matches none of the field names a desk
  refusal branches on (`stayId`, `folioId`, `paymentId`), so no desk
  branch or sentence changes.
- Authorization is not re-decided: no role, account, or reach changes
  (`NFR-SEC-1`, `NFR-SEC-2` hold). On the Node and Go services the route
  and session answer before the body is read, so a missing token still
  answers `UNAUTHENTICATED`; Billing reads and binds the body before its
  controller's token check, so an over-limit body there is refused as
  `VALIDATION_FAILED` even when no token is present — a refusal on the
  same request, never an admitted one, and every in-ceiling request
  keeps its answers.
- Availability and desk response are not re-decided: a refusal is one
  answer inside the request that carried the body, no call, retry,
  backoff, or wait is added, and the desk keeps working on-premise
  (`NFR-AVL-1`, `NFR-PERF-1` hold).
- No schema, table, column, migration, stored value, or event change is
  specified; the data dictionary gains no entity or field and nothing is
  backfilled or repaired.
- Audit content is unchanged (`NFR-AUD-1`, `BR-36`): a refused request
  writes no audit entry, and a committed change keeps the acting staff
  member exactly as today.
- Idempotency is unchanged (`NFR-CON-1`, `NFR-CON-2` hold): a refused
  request never reaches the operation, so no idempotency key is consumed
  and no write is left with an unknown fate by this change.
- A timeout is not a refusal: a peer that stalls mid-body or mid-response
  is disconnected without an envelope, because the server cannot answer a
  request it never finished reading or a peer that stopped reading; no
  operation ran, and the desk reads that request as failed exactly as it
  reads any dropped connection today.
- Sections 7 through 29 stand with their wording and targets unchanged,
  except the section 2 amendment pointer, the section 4 amendment
  pointer, the one business rule added in `business-rules.md` (`BR-60`),
  the `integration-contract-needs.md` transport paragraph and error row,
  and the `data-dictionary.md` coverage sentence.

### 30.3 Non-functional requirements delta

Ids use the `BND` (transport bounds) area code and continue the
`NFR-<area>-<n>` form. They constrain the transport every operation of
all eight backend services is served under, and each maps to accepted
done-conditions in `AC-BND-1`..`AC-BND-5`.

NFR-BND-1 — Request bodies are read under one declared ceiling and
refused before any work.
Given any request that carries a body reaches Stay, Guests, Rooms,
Admin, Reservations, Rates, Reporting, or Billing; when the body is
larger than the declared maximum of 65 536 bytes; then the service
answers exactly one HTTP 400 carrying the shared envelope with `code`
equal to `VALIDATION_FAILED`, `details` naming the field `body`, the
plain `error.transport.body_too_large` sentence in the active locale,
and a fresh `traceId`; the surplus bytes are never accumulated in full,
no truncated JSON is parsed, and no second or partial answer is written.
Given the same request; then it is refused while the body is read —
before JSON parsing and before any store, provider, or folio call — so
no row, folio line, balance, outbox event, or state transition is
written and no operation is left half-done for a retry. Given a body of
exactly 65 536 bytes; then it is read and served exactly as today, and
one byte more is refused. Given the refusal is rendered; then it names
no byte count, field path, or internal name beyond the field `body`.
Targets: 100% of over-limit bodies in all eight services refused with
the envelope and zero writes; 0 over-limit bodies buffered past the
ceiling; a body at the ceiling accepted and one byte more refused.
Traces to: `AC-BND-1`; `AC-BND-4`; `AC-BND-5`; FR-DSP-3; NFR-I18N-1;
NFR-AVL-1; `BR-60`.

NFR-BND-2 — The ceiling is one declared constant in all eight services,
never configuration.
Given the eight backend services; when this change lands; then each
declares its body ceiling once as a named constant, the value is
65 536 bytes in all eight, and no environment variable, deployment
file, runbook step, or per-hotel configuration entry carries or
overrides it, so the bundle behaves the same on every installation.
Given the largest request schema the contracts hold
(`contracts/http/ModifyReservation.json`, 3 530 bytes); then the ceiling
is at least ten times it, so no legitimate desk payload is near the
limit. Given a body is refused for size; then the refusal uses the
already-registered `VALIDATION_FAILED` code at its 400 status and adds
no token to the contract enum or its status mapping and no client
field, so the contract file and every served copy stay aligned.
Targets: 8 of 8 services at exactly 65 536 bytes; 0 configuration
sources for the ceiling; 0 contract files changed.
Traces to: `AC-BND-2`; ADR-0004 D1; `BR-60`.

NFR-BND-3 — Every server the bundle runs declares finite read, write,
and idle bounds.
Given any of the eight backend services; when its server accepts a
connection; then the server carries an explicit header-read, a body-read,
a response-write, and an idle bound, none zero and none unset — the
three Go servers set `ReadHeaderTimeout`, `ReadTimeout`, `WriteTimeout`,
and `IdleTimeout`, the four Node servers set their equivalents, and
Billing's embedded server sets its connector and keep-alive values — so
a peer that sends headers slowly, stalls part-way through a body, stops
draining the response, or sits idle on an open connection is freed
within the declared bound instead of holding a worker. Given a
legitimate desk call whose body is inside the ceiling; then no bound cuts
it off, including a handler that waits on the 5-second
Reservations → Rates pricing read and Stay's 2-second completion read.
Given a peer is disconnected by a bound; then no operation is left
running for it and no envelope is promised to a peer that stopped
sending or reading.
Targets: 8 of 8 servers carrying four explicit non-zero bounds;
0 legitimate in-ceiling calls cut off by a bound.
Traces to: `AC-BND-3`; NFR-PERF-1; NFR-AVL-1; `BR-60`.

### 30.4 Traceability handoff for `qa-lead`

Each row traces to the `AC-BND` conditions and to this section's NFRs.
Guards that exist are cited `file:line` against the tree this
requirement was written on; where no guard exists yet, the row names the
missing guard explicitly and the implementation PR creates it, for
`qa-lead` to re-pin at the merged head. The existing suites must pass
untouched, which is the `NFR-BND-1` boundary proof.

| Item | Guard (on disk today; a row marked missing is created by the implementation PR) | Handoff note for `qa-lead` |
|---|---|---|
| NFR-BND-1 over-limit refusal, per service | The bind-and-request harnesses every answer test reuses: `services/stay/src/server.test.ts:17`, `services/guests/src/server.test.ts:12`, `services/rooms/src/server.test.ts:10`, `services/admin/src/server.test.ts:8`; the Go `post` helper `services/reservations/internal/handler/handler_test.go:32`, `services/rates/internal/handler/handler_test.go:15`, `services/reporting/internal/handler/handler_test.go:35`; Billing's MockMvc harness `services/billing/src/test/java/com/hotel/billing/web/BillingControllerTest.java:35`. Missing today: no test sends a body over a ceiling | Missing guards, one per service: send a 65 537-byte body and assert HTTP 400, a JSON body with exactly the four envelope keys, `code: "VALIDATION_FAILED"`, `details.field` `body`, the `error.transport.body_too_large` sentence, and a non-empty `traceId`; assert the operation did not run (stub store/provider call count 0, no row or folio line written); assert the boundary pair (65 536 bytes served, 65 537 refused) and a declared `content-length` over the ceiling refused without buffering; assert a later in-ceiling request on the same server still answers normally |
| NFR-BND-2 ceiling constant and no configuration | `contracts/errors/envelope.json:9`, `:16-28`; the four Node maps `services/stay/src/errors.ts:16-27` (Guests, Rooms, Admin the same shape); `script/contract-check.sh`; `services/admin/src/errors.test.ts:36-40` (the contract-sync guard) | Missing guards: one per service reads the ceiling constant and asserts 65 536; a repo-level guard asserts no environment variable, deployment file, or runbook entry carries or overrides it; `contract-check` stays green with no `contracts/` change |
| NFR-BND-3 explicit timeout values, per server | The bare servers cited in 30.1: `services/stay/src/server.ts:74` (Guests `:45`, Rooms `:45`, Admin `:53`) started at `services/stay/src/index.ts:34` (Guests `:21`, Rooms `:21`, Admin `:34`); `services/reservations/cmd/server/main.go:52` (Rates `:42`, Reporting `:34`); `services/billing/src/main/resources/application.properties:1-8`. Missing today: no timeout assertion | Missing guards: one per service reads the four values and asserts they are explicit and non-zero — Node after `createServiceServer` (`headersTimeout`, `requestTimeout`, `timeout`, `keepAliveTimeout`), Go on the `http.Server` the `main` builds, Billing on the effective property set — with no sleeping test; assert each value exceeds the 5-second pricing read and the 2-second completion read |
| NFR-BND-1 catalogue sentence, per service | The catalogue guards: `services/stay/src/messages.test.ts:18-22` (Guests, Rooms, Admin the same block); `services/reservations/internal/messages/messages_test.go:26` (Rates, Reporting the same row); `services/billing/src/test/java/com/hotel/billing/util/MessagesTest.java:24`; `script/catalogue-coverage-check.sh`. Missing: the `error.transport.body_too_large` key | Missing guards: one assertion per service pins "Request body is too large." in its own catalogue, and the catalogue-coverage gate stays green in both locales |
| NFR-BND-1 nothing under the ceiling changes | The existing service suites (`services/*/src/server.test.ts`, the three `handler_test.go` files, `services/billing/src/test/java/com/hotel/billing/web/BillingControllerTest.java`); `script/contract-check.sh` | These must pass without an edit: no existing refusal or success assertion moves, and `contract-check` stays green with no contract fixture change |

Per-flow implementation diagram (T2). The architecture-side diagram is
LLD section 29.4; this is the requirements-side view of the same flow,
citing the code edges this section was written against:

```mermaid
flowchart TD
    A[Desk or a provider posts a body to one of the eight services: POST /v1/MODULE/Operation  stay/src/server.ts:101] --> B{Route and session answer first, unchanged}
    B -- unknown path or wrong method --> X1[404 NOT_FOUND, no body read  stay/src/server.ts:101-109]
    B -- missing or invalid session --> X2[401 UNAUTHENTICATED, no body read  stay/src/server.ts:110-113]
    B -- accepted --> C[read the body under the 65 536-byte ceiling  NFR-BND-1]
    C -- declared content-length above the ceiling --> R1[refuse before the first chunk]
    C -- streamed byte 65 537 arrives --> R2[stop reading, never parse]
    R1 --> R3[one envelope: 400 VALIDATION_FAILED, details field body, error.transport.body_too_large, fresh traceId]
    R2 --> R3
    R3 --> E[no store, provider, folio, or state call ran  stay/src/server.ts:114-116]
    C -- whole body is 65 536 bytes or fewer --> P[parse JSON after the read ends  stay/src/server.ts:15-31]
    P -- readable object --> O[run the operation]
    P -- unreadable JSON or not an object --> V[existing 400 VALIDATION_FAILED bad_json or body_not_object, unchanged]
    O --> W[payload written inside the response-write bound  stay/src/server.ts:37-40]
    C -- no byte arrives inside the body-read bound --> T1[server closes the connection  NFR-BND-3]
    W -- peer stops draining past the write bound --> T2[server abandons the write and frees the connection  NFR-BND-3]
```

Failure/rollback path: a refused request has no earlier write of its own
to take back — the ceiling is checked while the body is read, before the
operation switch (`services/stay/src/server.ts:114-116`) or the Go
handler body runs — so nothing is released and no compensating call
exists or is needed; a peer disconnected by a timeout gets no envelope,
and the desk reads that request as failed exactly as it reads any
dropped connection. The whole change reverts with the single
implementation PR: the ceiling checks, the eight catalogue keys, the
four Node server properties, the three Go server structs, and Billing's
filter and properties fall back to today's unbounded read and bare
server — no migration, backfill, or data repair exists in either
direction, and the desk's words, routes, and print output are unaffected
either way.

### 30.5 Explicitly not specified here (plus gate dependencies)

- Implementation — the per-service ceiling checks, the eight catalogue
  keys, the three Go `http.Server` structs, the four Node server
  properties, and Billing's filter and connector settings — is the
  downstream `dev` PR for #630, not this section.
- The enforcement mechanism per stack, the exact timeout values, the
  per-service Operations notes, and the architecture-side diagram are
  `architect` work (LLD section 29,
  `docs/technical/error-handling.md` section 1.1,
  `docs/technical/integration.md` section 10,
  `docs/architecture/services/*.md` section 7); this section states only
  the requirements-side need and cites the decided values without
  re-authoring them.
- The `AC-BND` conditions, D-34, R-13, and the desk no-change rule are
  `product-owner` work; the guard mapping above is `qa-lead` work
  (`docs/testing/traceability-matrix.md` section 22); the release note,
  the rollback pointer, and the operations note are `release-manager`
  work. No implementation PR opens until `SPEC-GATE PASS` on #630.
- Out of scope: rate limiting, connection limits, and reverse-proxy
  configuration (the issue's own scope line); a configurable ceiling or
  timeout (a T4 change with its own release, deployment, and runbook
  delta); deduplicating the four Node `readBody` copies and the three Go
  `decodeBody` copies (a repo-layout decision with its own issue); body
  compression, streaming, and multipart handling; and any change to a
  contract file, desk surface, or catalogue key other than the one
  refusal sentence.
- The specified change is tier T2 (a caller-visible refusal on every
  ingress path plus a server-settings change, with no new subsystem,
  dependency edge, data model, lifecycle state, reader-visible surface,
  or code token), confirmed by `product-owner` and `architect`. This
  section is its NFR part.

## 31. Money amounts carry a declared ceiling and refuse a fractional value (Refs #635)

Requirements delta for the #635 change (audit finding B2): Billing's
money adapter takes any JSON number and truncates it to a whole minor
unit — `amountOf` returns `number.longValue()`
(`services/billing/src/main/java/com/hotel/billing/web/BillingController.java:47-53`)
— so `amountMinor: 12.99` posts 12 with no refusal, and a magnitude far
beyond anything the product can legitimately produce enters the stored
integer with no bound. One helper serves all three money fields
(`:86`, `:93`, `:129`) and none of them is range-checked; the tax-rule
percent adapter converts a number but reads no bound of its own
(`:55-64`). The sign rules already exist one layer below
(`BillingService.java:134-136`, `:172-174`, `:321-323`) and the percent
range, 0–100, is the service's (`:340-342`). The three request schemas
declare the money fields as integers with a `minimum` only
(`contracts/http/PostCharge.json:18`, `RecordPayment.json:17`,
`UpsertChargeItem.json:16`), so a fractional value already violates the
contract the service publishes — the adapter is what fails to enforce
it — while no schema, business rule, or requirement states any maximum
amount. Nothing in the requirements set could therefore fail when a
money adapter truncated a fractional value or accepted an unbounded
one.

The scope decision, the counted done-conditions, and the desk
no-change rule are `product-owner` work: `docs/product/acceptance-criteria.md`
[section 23](../product/acceptance-criteria.md) (`AC-AMT-1`..`AC-AMT-5`),
D-35 in `docs/project/decision-log.md`
[the decision log](../project/decision-log.md), and R-16 in
`docs/project/risk-register.md`. The adapter edge on the folio-write
refusal diagram is `architect` work (LLD
[section 30](../architecture/lld.md), the sibling section this change
set adds), together with the contract decision on whether the three
request schemas also declare the ceiling as a `maximum`; guard
traceability is the `qa-lead` handoff
(`docs/testing/traceability-matrix.md` section 23, the sibling section
this change set adds); the release note and the rollback pointer are
the `release-manager` handoff. This section words the requirements
half: the decision (31.1), the explicit no-change statements (31.2),
the NFR delta (31.3), the traceability handoff with its per-flow
diagram (31.4), and the gate dependencies plus out-of-scope list
(31.5). No `docs/README.md` row flips: both requirements files this
change touches are already `active`.

### 31.1 Decision: one declared ceiling and a whole-number rule on every money adapter

As-built trace at this spec head (pre-change), read-only — the lab
reproduction of the finding belongs in the implementation PR body or an
issue comment, per the issue's scope. The pins below are the state this
requirement was written against and are refreshed at the merged head by
`qa-lead`.

- **The money adapter truncates instead of refusing.** `amountOf` takes
  any `Number` and returns its `longValue()`
  (`services/billing/src/main/java/com/hotel/billing/web/BillingController.java:47-53`,
  the conversion at `:50`), so a fractional value silently loses its
  fraction and a value outside the integer range is stored as whatever
  the conversion yields.
- **One helper serves all three money fields and bounds none of
  them.** `PostCharge` reads `amountMinor` through it (`:86`),
  `RecordPayment` reads `amountMinor` through it (`:93`), and
  `UpsertChargeItem` reads `priceMinor` through it (`:129`); no caller
  checks the magnitude, and no constant in the adapter states a money
  maximum (the only declared ceiling on this path is the request-body
  `MAX_BODY_BYTES`, `services/billing/src/main/java/com/hotel/billing/web/MaxBodySizeFilter.java:38`).
- **The percent adapter converts but bounds nothing of its own.**
  `percentOf` builds a `BigDecimal` from `number.toString()`
  (`BillingController.java:55-64`, conversion at `:59`) and maps a
  failed conversion to the field-number sentence; the 0–100 range is
  the service's (`BillingService.java:340-342`,
  `error.validation.percent_range`).
- **The sign rules already exist one layer below and stay there.**
  `postCharge` refuses a negative amount (`BillingService.java:134-136`,
  `error.validation.amount_negative`), `recordPayment` requires a
  positive one (`:172-174`, `error.validation.amount_positive`), and
  `upsertChargeItem` refuses a negative price (`:321-323`,
  `error.validation.price_negative`).
- **The desk cannot send a fractional or over-ceiling amount.** Both
  Folio money inputs run through `parseMinor`, which multiplies the
  typed major amount by 100 and rounds it to a whole number
  (`app/src/views/FolioView.vue:441-451`, the rounding at `:450`), so
  the two new refusals are API-caller cases, not desk cases.
- **The largest money value the product already carries is small and
  known.** The biggest amount in the contract-test fixtures is
  2 400 000 minor units (a quoted VND price,
  `services/guests/contract-tests/ProduceConfirmation.json:13`; the
  same value in `AttachReservation.json:11` and `:20`), and the biggest
  amount on the owner design boards is a two-night room charge of
  `1.800.000 đ` = 180 000 000 minor units
  (`docs/design/Folio.dc.html`).
- **The longest legitimate stay is bounded.** Rates refuses a quote
  range longer than 730 nights
  (`services/rates/internal/store/store.go:254`,
  `services/rates/internal/store/postgres.go:258`), so the largest
  single amount the product can produce — one room charge at a stay's
  frozen quoted total (`BR-45`) — is a 730-night amount.
- **A JSON double stays exact far above any hotel amount.** Whole
  integers are represented exactly only up to 2<sup>53</sup> =
  9 007 199 254 740 992, so a ceiling has to sit below that to keep
  every accepted amount exact through JSON and the stored integer.
- **The body ceiling answers before any money field is read.** A body
  above 65 536 bytes is refused by `MaxBodySizeFilter` before
  `@RequestBody` binding (`MaxBodySizeFilter.java:38`, `:43-54`), so
  the money refusal sits behind an already-specified transport refusal
  and changes nothing about it.
- **No money-bound guard exists today.** The web harness and the money
  and percent paths are pinned
  (`services/billing/src/test/java/com/hotel/billing/web/BillingControllerTest.java:35-37`,
  the PostCharge money tests at `:48` and `:63`, the percent test at
  `:78`), while `RecordPayment` and `UpsertChargeItem` have no
  controller test at all, and none of the tests that do exist sends a
  fractional value, a whole value written with a decimal point, or an
  over-ceiling amount. The catalogue guard pins the sign and percent
  sentences one by one
  (`services/billing/src/test/java/com/hotel/billing/util/MessagesTest.java:24`)
  and pins no whole-number or ceiling sentence, because none exists.

The decided behaviour, in eight parts:

1. **One ceiling for every money adapter: 1 000 000 000 000 minor
   units.** The same number bounds `PostCharge.amountMinor`,
   `RecordPayment.amountMinor`, and `UpsertChargeItem.priceMinor`. It
   is a named constant in the Billing adapter, not configuration, and
   not something an operator tunes per hotel, so this change carries no
   deployment, environment, runbook, or per-hotel configuration delta.
2. **The ceiling is derived, not guessed.** The largest amount the
   product can legitimately produce is one room charge at a stay's
   frozen quoted total (`BR-45`), bounded by the longest stay Rates
   accepts (730 nights) times a plausible nightly price. At the owner
   boards' standard rate (900 000 đ a night — `1.800.000 đ` for two
   nights, 180 000 000 minor units) a 730-night charge is
   65 700 000 000 minor units, and the ceiling sits more than 15× above
   that, so a stay priced up to about 13 698 630 đ a night still posts
   as one charge at the extreme. It is also about 416 667× the largest
   money fixture the contracts carry (2 400 000 minor units) and about
   9 000× below 2<sup>53</sup>, so every accepted amount round-trips
   exactly through JSON and the stored integer.
3. **A fractional amount is refused, never truncated.** A value that is
   not a whole number of minor units refuses with the shared envelope
   and `VALIDATION_FAILED` (400), `details` naming the field, and one
   new plain sentence `error.validation.amount_not_integer`
   ("{field} must be a whole number of minor units."), so `12.99`
   never posts 12, and the refusal happens in the adapter before any
   service, store, provider, or folio call runs.
4. **A magnitude above the ceiling is refused naming the field.** A
   value whose magnitude exceeds 1 000 000 000 000 minor units refuses
   with the same envelope and `VALIDATION_FAILED` (400), `details`
   naming the field, and one new plain sentence
   `error.validation.amount_above_ceiling` ("{field} must be at most
   {max} minor units."), with `{max}` rendered through the existing
   number formatter rather than pasted. The ceiling applies to the
   magnitude, so a huge negative amount is refused by this rule while
   an in-range negative amount keeps its existing sign refusal.
5. **A whole value spelled with a decimal point is still a whole
   amount.** The rule is about the value, not its JSON spelling:
   `12.0` is 12 minor units and is accepted exactly as `12` is, so a
   caller whose serialiser writes whole numbers with a decimal point is
   not refused. An absent field keeps today's
   `error.validation.field_required` refusal, and a present value that
   is not a JSON number at all (for example a string `"12"`) refuses
   with the existing `error.validation.field_number` sentence naming the
   field instead of the missing-field one, so "absent" and "wrong type"
   read as the two different caller mistakes they are (`AC-AMT-1`).
6. **The percent adapter bounds the number, not the money.** A tax rate
   is not a money amount: a fractional percent such as `8.5` stays
   accepted and drives the derivation exactly as today
   (`BillingService.java:340-342` keeps the 0–100 range and its
   `error.validation.percent_range` sentence), and a percent that is
   not a finite JSON number refuses naming `percent` with
   `error.validation.field_number`. No fractional rule and no new
   ceiling apply to `percent`.
7. **The service-level sign rules stay where they are.**
   `amount_negative`, `amount_positive`, and `price_negative` keep
   their codes, statuses, sentences, and layer
   (`BillingService.java:134-136`, `:172-174`, `:321-323`); the adapter
   adds no sign rule of its own, so an in-range amount outside the
   field's allowed sign is refused by the service exactly as today.
8. **Nothing inside the ceiling changes.** Every whole amount at or
   below 1 000 000 000 000 minor units is served exactly as today —
   same status, code, message, `details`, and stored effect, including
   idempotent replays and the tax/fee derivation — and no desk screen,
   catalogue key other than the two sentences, route, print rule, or
   contract file changes. Whether the request schemas also declare the
   ceiling as a `maximum` is the `architect`'s contract decision and
   does not change these requirements: the refusal is enforced in the
   adapter either way.

| Option | Verdict | Reason |
|---|---|---|
| Keep truncating with no bound (status quo) | rejected | That is the finding: `12.99` posts 12 with no refusal, and a value beyond anything the product can produce enters the folio and the stored integer, while no requirement says otherwise (`AC-AMT-1`, `AC-AMT-2`). |
| Refuse a fractional value but keep accepting any magnitude | rejected | Half the finding survives: one absurd amount still enters the folio, and no requirement states the maximum the risk register scopes. |
| Change money fields to strings or `BigDecimal` in the contract | rejected | That is a contract and every-caller change with no product need: the schemas already declare integers, and the adapter can enforce the published type and a bound without moving a byte on the wire. |
| Put the ceiling in configuration | rejected | A T4 deployment/environment delta with per-hotel drift, and the derived headroom means no hotel needs to tune it; the ceiling stays a code constant. |
| One 1 000 000 000 000 code constant per money field, a whole-number rule enforced in the adapter, and the percent adapter left as a number bound | **chosen** | It enforces the type the contract already publishes, bounds every money write before any service or store call, reuses `VALIDATION_FAILED`, the envelope, and the two-layer sign design, keeps every existing amount, refusal, and stored effect, and changes no desk behaviour (`NFR-AMT-1`..`NFR-AMT-4`). |

### 31.2 Explicit no-change statements

- The MVP capabilities keep their wording and targets: no `FR-RES-*`,
  `FR-FDK-*`, `FR-RMS-*`, `FR-RTE-*`, `FR-GST-*`, `FR-BIL-*`,
  `FR-RPT-*`, `FR-ADM-*`, or `FR-CUS-*` condition changes. Section 4
  keeps its 40 mapped capabilities and its coverage line: the money
  bounds are a requirement on the money-carrying operations, not a
  capability.
- The refusal vocabulary is not re-decided: no code or status is added,
  the contract enum and its status mapping
  (`contracts/errors/envelope.json`) stay as they are, and the two new
  refusals use `VALIDATION_FAILED` at its existing 400.
- The envelope shape is not re-decided: `code`, `message`, `details`,
  and `traceId` stay the four fields
  (`services/billing/src/main/java/com/hotel/billing/web/ApiExceptionHandler.java:30-40`
  renders them), and `details` uses the established `field` shape.
- The desk is not changed: no route, shell layout, catalogue key beyond
  `error.validation.amount_not_integer` and
  `error.validation.amount_above_ceiling`, sentence, or print rule
  moves. `FR-DSP-3` stands — a rendered failure is one plain sentence
  and never a code, status number, or stack trace — and neither
  refusal names a field a desk refusal branches on (`stayId`,
  `folioId`, `paymentId`); both desk money inputs already send whole
  minor units (`app/src/views/FolioView.vue:441-451`).
- Authorization is not re-decided: no role, account, or reach changes
  (`NFR-SEC-1`, `NFR-SEC-2` hold), and both money refusals answer after
  the adapter's token check (`BillingController.java:67-72`), so a
  missing token still answers `UNAUTHENTICATED`.
- Availability and desk response are not re-decided: a refusal is one
  answer inside the request that carried the amount, no call, retry,
  backoff, or wait is added, and the desk keeps working on-premise
  (`NFR-AVL-1`, `NFR-PERF-1` hold).
- No schema, table, column, migration, stored value, or event change is
  specified; the data dictionary gains no entity or field and nothing
  is backfilled or repaired. Money stays a whole number of minor units
  with no currency field added.
- Audit content is unchanged (`NFR-AUD-1`, `BR-36`): a refused request
  writes no audit entry, and a committed amount keeps the acting staff
  member exactly as today.
- Idempotency is unchanged (`NFR-CON-1`, `NFR-CON-2` hold): a refused
  request never reaches the operation, so no idempotency key is
  consumed and no write is left with an unknown fate.
- The transport bounds are unchanged: `NFR-BND-1`..`NFR-BND-3` and
  `BR-60` stand, and the body-ceiling refusal still answers before the
  money adapters are reached (`MaxBodySizeFilter.java:43-54`).
- Sections 7 through 30 stand with their wording and targets unchanged,
  except the section 2 amendment pointer, the section 4 amendment
  pointer, the one business rule added in `business-rules.md`
  (`BR-61`), and the `docs/README.md` rows for this section and that
  rule.

### 31.3 Non-functional requirements delta

Ids use the `AMT` (money amount) area code and continue the
`NFR-<area>-<n>` form. They constrain every money field of the Billing
service, and each maps to accepted done-conditions in
`AC-AMT-1`..`AC-AMT-5`.

NFR-AMT-1 — A money amount is a whole number of minor units, refused
before any work when it is not.
Given a request to `PostCharge`, `RecordPayment`, or
`UpsertChargeItem` whose money field (`amountMinor` or `priceMinor`)
carries a JSON number that is not a whole number of minor units, for
example `12.99`; when the adapter reads the field; then the service
answers exactly one HTTP 400 carrying the shared envelope with `code`
equal to `VALIDATION_FAILED`, `details` naming that field, the plain
`error.validation.amount_not_integer` sentence in the active locale,
and a fresh `traceId`; the value is never truncated, and no folio row,
charge line, payment, balance movement, charge item, idempotency
record, or outbox event is written, because the refusal is raised in
the adapter before any service, store, provider, or folio call runs.
Given a whole amount written with a decimal point (`12.0`); then it is
read as the whole amount it is and served exactly as `12` is. Given an
absent money field; then the existing `error.validation.field_required`
refusal answers unchanged. Given a present money field that is not a
JSON number at all (for example a string `"12"`); then the existing
`error.validation.field_number` sentence naming the field answers
instead of the missing-field one, so "absent" and "wrong type" read as
the two different caller mistakes they are. Given the refusal is
rendered; then it names the field and no internal detail beyond it.
Targets: 100% of fractional money values refused with the envelope; 0
truncated values stored; a whole value spelled with a decimal point
accepted; a present non-number value refused with `field_number`.
Traces to: `AC-AMT-1`; `AC-AMT-3`; contracts/http/PostCharge.json;
contracts/http/RecordPayment.json; contracts/http/UpsertChargeItem.json;
FR-BIL-2; FR-BIL-3; NFR-I18N-1; `BR-61`.

NFR-AMT-2 — Every money amount is bounded by one declared ceiling and
refused above it, naming the field.
Given the same three money fields; when the caller sends a value whose
magnitude exceeds 1 000 000 000 000 minor units; then the service
answers exactly one HTTP 400 with the shared envelope — `code`
`VALIDATION_FAILED`, `details` naming the field, the plain
`error.validation.amount_above_ceiling` sentence carrying the ceiling
through the existing number formatter, and a fresh `traceId` — and
writes nothing; a large negative amount is refused by this rule, while
an in-range negative amount keeps the service's existing sign refusal
(`error.validation.amount_negative`, `error.validation.amount_positive`,
or `error.validation.price_negative`). Given an amount at exactly
1 000 000 000 000 minor units; then it is accepted and one minor unit
more is refused. Given the ceiling; then it is one named constant in
the Billing adapter, the same number for all three fields, below
2<sup>53</sup> = 9 007 199 254 740 992 so every accepted amount
round-trips exactly through JSON and the stored integer, and carried by
no environment variable, deployment file, runbook step, or per-hotel
configuration entry. Given the largest legitimate single amount the
product can produce — one room charge at a stay's frozen quoted total
(`BR-45`) over the longest stay Rates accepts, 730 nights
(`services/rates/internal/store/store.go:254`): 65 700 000 000 minor
units at the owner boards' standard rate of 900 000 đ a night
(`docs/design/Folio.dc.html`) — then the ceiling sits more than 15×
above it and about 416 667× above the largest money fixture the
contracts carry (2 400 000 minor units,
`services/guests/contract-tests/ProduceConfirmation.json:13`).
Targets: 1 ceiling value in the Billing adapter; 0 configuration
sources for it; an amount at the ceiling accepted and one minor unit
more refused; a 730-night charge at the standard rate accepted.
Traces to: `AC-AMT-2`; `AC-AMT-3`; FR-BIL-2; FR-BIL-3; `BR-45`;
`BR-61`.

NFR-AMT-3 — The tax-rule percent is bounded as a number, never as a
money amount.
Given `UpsertTaxFeeRule`; when the caller sends a percent the adapter
cannot read as a finite number; then the service answers
`VALIDATION_FAILED` (400) with `details` naming `percent` and the
existing `error.validation.field_number` sentence instead of the
missing-field one. Given a fractional percent such as `8.5`; then it
stays accepted and drives the charge derivation exactly as today.
Given a percent outside 0–100; then the service's existing
`error.validation.percent_range` refusal answers naming `percent`,
unchanged and in the same layer (`BillingService.java:340-342`). Given
an absent `percent`; then the existing
`error.validation.field_required` refusal answers unchanged. Given a
money amount; then no percent rule applies to it, and given a percent;
then no whole-number rule and no money ceiling apply to it.
Targets: 0 money rules applied to `percent`; 0 fractional or 0–100 rule
removed from the service; 100% of unreadable percents refused naming
the field.
Traces to: `AC-AMT-4`; FR-BIL-5; NFR-I18N-1; `BR-61`.

NFR-AMT-4 — Every whole amount inside the ceiling behaves exactly as
today, and each adapter carries its guard.
Given any whole amount at or below 1 000 000 000 000 minor units; when
it is sent to any of the three money fields; then the operation answers
and stores exactly as before — same status, code, message, `details`,
and stored effect — including `0` for `PostCharge.amountMinor` and
`UpsertChargeItem.priceMinor`, an idempotent replay, and the tax and
fee derivation from the hotel rules (`BR-25`). Given the change ships;
then `BillingControllerTest` carries, for each of the three money
adapters, a fractional guard, a present non-number guard, and an
over-ceiling guard that also assert the service was never called, a
guard for the percent adapter's
unreadable value, the boundary pair (an amount at the ceiling accepted
and one minor unit more refused), and an in-range regression case per
field, and the Billing message-catalogue guard pins both new sentences;
`contract-check` stays green, and no contract file change is a
condition of this section. Given any existing desk path; then no
screen, route, print rule, or catalogue key beyond the two sentences
changes.
Targets: 100% of the existing Billing suites pass unedited; 3 of 3
money adapters carry a fractional, a present non-number, and an
over-ceiling guard; 2 new catalogue sentences pinned.
Traces to: `AC-AMT-3`; `AC-AMT-5`; FR-BIL-2; FR-BIL-3; FR-BIL-5;
NFR-I18N-1; `BR-61`.

### 31.4 Traceability handoff for `qa-lead`

Each row traces to the `AC-AMT` conditions and to this section's NFRs.
Guards that exist are cited `file:line` against the tree this
requirement was written on; where no guard exists yet, the row names
the missing guard explicitly and the implementation PR creates it, for
`qa-lead` to re-pin at the merged head. The existing suites must pass
untouched, which is the `NFR-AMT-4` boundary proof.

| Item | Guard (on disk today; a row marked missing is created by the implementation PR) | Handoff note for `qa-lead` |
|---|---|---|
| NFR-AMT-1 fractional and non-number refusal, per money adapter | Billing's MockMvc harness `services/billing/src/test/java/com/hotel/billing/web/BillingControllerTest.java:35-37`; the PostCharge money paths it drives (`:48`, `:63`); the percent path (`:78`); the published schema types (`contracts/http/PostCharge.json:18`, `RecordPayment.json:17`, `UpsertChargeItem.json:16`). Missing today: no controller test drives `RecordPayment` or `UpsertChargeItem`, none sends a fractional money value, and none sends a present non-number value (today `BillingController.java:52` answers `field_required` for it) | Missing guards, one per money field: send `12.99` and assert HTTP 400, a JSON body with exactly the four envelope keys, `code: "VALIDATION_FAILED"`, `details.field` the field name, the `error.validation.amount_not_integer` sentence, and a non-empty `traceId`; assert the service was never called (`verifyNoInteractions`) so nothing was written; send a present non-number value (a string `"12"`) and assert the same envelope with `details.field` the field name and the `error.validation.field_number` sentence, not `field_required`, and `verifyNoInteractions`; assert `12.0` answers exactly as `12` does; where a probe is both fractional and over-ceiling, assert the refusal and no writes without pinning which of the two sentences answered |
| NFR-AMT-2 ceiling refusal and constant | The same harness and schemas; `script/contract-check.sh` reads the schemas. Missing today: no money-ceiling constant and no over-ceiling test | Missing guards: assert the declared constant equals 1 000 000 000 000 and is the same value for all three fields; send 1 000 000 000 001 and −1 000 000 000 001 and assert the same envelope with `details.field` and the `error.validation.amount_above_ceiling` sentence; assert the boundary pair (1 000 000 000 000 accepted, one more refused); assert an in-range negative still answers the service's sign refusal; a repo-level guard asserts no environment variable, deployment file, or runbook entry carries or overrides the ceiling |
| NFR-AMT-3 percent adapter | `services/billing/src/test/java/com/hotel/billing/web/BillingControllerTest.java:78` (a whole percent accepted); `services/billing/src/test/java/com/hotel/billing/service/BillingServiceTest.java:103` (name, absent percent, negative and over-hundred percent refused). Missing today: no guard for a present percent the adapter cannot read, and none pins that `8.5` stays accepted | Missing guards: send a present, non-numeric `percent` and assert `VALIDATION_FAILED` with `details.field` `percent` and the `error.validation.field_number` sentence; send `8.5` and assert it is accepted and derives as today; keep the 0–100 refusal and the absent-field refusal asserted already, unedited |
| NFR-AMT-1/NFR-AMT-2 catalogue sentences | `services/billing/src/test/java/com/hotel/billing/util/MessagesTest.java:24` (the byte-identical sample guard); `script/catalogue-coverage-check.sh`. Missing: the two keys | Missing guards: one assertion per key pins "{field} must be a whole number of minor units." and "{field} must be at most {max} minor units." with their placeholders rendered, and the catalogue-coverage gate stays green |
| NFR-AMT-4 nothing inside the ceiling changes | The existing Billing suites (`BillingControllerTest.java:48`, `:63`, `:78`, `:106`, `:296`, `:326`, `:351`; `BillingServiceTest.java:54`, `:86`, `:103`, `:120`); `script/contract-check.sh` | These must pass without an edit: no existing success or refusal assertion moves, no stored effect changes for an in-ceiling amount, and `contract-check` stays green with no contract fixture change |

Per-flow implementation diagram (T2). The architecture-side diagram is
LLD section 30; this is the requirements-side view of the same flow,
citing the code edges this section was written against:

```mermaid
flowchart TD
    A[An API caller posts a money field to PostCharge, RecordPayment, or UpsertChargeItem  BillingController.java:81 / :89 / :125] --> B{MaxBodySizeFilter: body within 65 536 bytes  MaxBodySizeFilter.java:38}
    B -- over-limit body --> X1[existing 400 VALIDATION_FAILED, details.field body, error.transport.body_too_large  MaxBodySizeFilter.java:45-52]
    B -- within the ceiling --> C{requireToken: Bearer session present  BillingController.java:67-72}
    C -- missing or blank --> X2[401 UNAUTHENTICATED, no field read  BillingController.java:67-72]
    C -- accepted --> D{amountOf reads the money field  BillingController.java:47-53}
    D -- absent --> R1[existing 400 VALIDATION_FAILED field_required, details.field the field  BillingController.java:52]
    D -- present, not a whole number of minor units --> R2[new 400 VALIDATION_FAILED, details.field the field, error.validation.amount_not_integer]
    D -- present, magnitude above 1 000 000 000 000 --> R3[new 400 VALIDATION_FAILED, details.field the field, error.validation.amount_above_ceiling]
    R2 --> E[no service, store, provider, or folio call ran  the service is mocked at BillingControllerTest.java:41-42]
    R3 --> E
    D -- whole amount at or inside the ceiling --> F[the service's sign rule, unchanged  BillingService.java:134-136 / :172-174 / :321-323]
    F -- sign refused --> V[existing 400 VALIDATION_FAILED amount_negative, amount_positive, or price_negative]
    F -- accepted --> G[folio line, payment, or charge item written and the balance moved  BillingService.java:158-160 / :185-186 / :324]
```

The percent adapter's own path is the sibling edge, unchanged in
shape: `UpsertTaxFeeRule` reads `percent` through `percentOf`
(`BillingController.java:55-64`, called at `:138`), a value it cannot
read as a finite number refuses with the field-number sentence naming
`percent`, and a readable value reaches the service's 0–100 rule
(`BillingService.java:340-342`) exactly as today.

Failure/rollback path: a refused amount has no earlier write of its own
to take back — the refusal is raised in the adapter, before the
service call that creates the folio, claims an idempotency key, inserts
a line, moves the balance, or writes an outbox event — so nothing is
released and no compensating call exists or is needed. The whole change
reverts with the single implementation PR: the adapter's whole-number
and ceiling checks and the two catalogue sentences fall back to today's
truncating `amountOf`, and every stored amount, desk word, route, and
print output is unaffected either way; no migration, backfill, or data
repair exists in either direction.

### 31.5 Explicitly not specified here (plus gate dependencies)

- Implementation — the adapter's whole-number and ceiling checks, the
  ceiling constant, the two catalogue sentences, and the guards — is
  the downstream `dev` PR for #635, not this section.
- The adapter edge on the folio-write refusal diagram, the exact place
  the checks sit relative to Spring's binding, and the contract
  decision on whether the three request schemas also declare the
  ceiling as a `maximum` are `architect` work (LLD section 30); this
  section states the requirements-side need and cites the decided value
  without re-authoring the mechanism.
- The `AC-AMT` conditions, D-35, R-16, and the desk no-change rule are
  `product-owner` work; the guard mapping above is `qa-lead` work
  (`docs/testing/traceability-matrix.md` section 23); the release note,
  the rollback pointer, and any operations note are `release-manager`
  work. No implementation PR opens until `SPEC-GATE PASS` on #635.
- Out of scope: a configurable ceiling (a T4 change with its own
  release, deployment, and runbook delta); changing the wire type of a
  money field (the schemas already declare integers); a currency code,
  minor-unit scale, or multi-currency change; the existing service-level
  sign rules (`BillingService.java:134-136`, `:172-174`, `:321-323`)
  and the percent 0–100 rule (`:340-342`); and any change to a contract
  file, desk surface, or catalogue key other than the two sentences.
- Specified by `AC-AMT-1` and its guard `AC-AMT-5` (not routed
  elsewhere): a present money value that is not a JSON number at all
  (for example a string `"12"`)
  is refused with the existing `error.validation.field_number` sentence
  naming the field instead of today's missing-field sentence, so
  "absent" and "wrong type" read as the two different caller mistakes
  they are. The gating guard is required: each money adapter sends a
  present non-number value and asserts the `VALIDATION_FAILED` envelope,
  `details.field`, the `field_number` sentence, a `traceId`, and that
  the service was never called (section 31.4, `NFR-AMT-1`).
- The specified change is tier T2 (a caller-visible refusal on four
  Billing operations, with no new subsystem, dependency edge, data
  model, lifecycle state, endpoint, reader-visible surface, or code
  token), confirmed by `product-owner` and `architect`. This section is
  its NFR part.

## 32. Reporting date ranges carry a declared span cap (Refs #641)

Requirements delta for the #641 change (audit finding P1): a report
window's shape and order are validated but its span never is, and both
range reports walk every date in the window under the store mutex, so a
request such as `0001-01-01`..`9999-12-31` keeps every other report
waiting while it loops over millions of dates. One declared span cap on
both range reports, one shared refusal raised before the lock, and every
window inside the cap served exactly as today.

The scope decision, the counted done-conditions, and the
no-reader-visible-surface rule are `product-owner` work:
`docs/product/acceptance-criteria.md`
[section 24](../product/acceptance-criteria.md) (`AC-RPT-5`..`AC-RPT-7`),
D-36 in `docs/project/decision-log.md`
[the decision log](../project/decision-log.md), and R-17 in
`docs/project/risk-register.md`. The refusal edge on the reporting
service design's failure flowchart and error mapping is `architect` work
(LLD [section 31](../architecture/lld.md), the sibling section this
change set adds, plus `docs/architecture/services/reporting.md`
sections 4 and 6, refreshed by the implementation PR per
maintain-with-code); guard traceability is the `qa-lead` handoff
(`docs/testing/traceability-matrix.md` section 24, the sibling section
this change set adds); the release note and the rollback pointer are the
`release-manager` handoff. This section words the requirements half: the
decision (32.1), the explicit no-change statements (32.2), the NFR delta
(32.3), the traceability handoff with its per-flow diagram (32.4), and
the gate dependencies plus the out-of-scope list (32.5). No
`docs/README.md` row flips: both requirements files this change touches
are already `active`.

### 32.1 Decision: one 730-night span cap on both range reports, refused before the store lock

As-built trace at this spec head (pre-change), read-only — the lab
reproduction of the finding belongs in the implementation PR body or an
issue comment, per the issue's scope. The pins below are the state this
requirement was written against and are refreshed at the merged head by
`qa-lead`.

- **The window is shape- and order-checked, never bounded by span.**
  `parseRange` parses `dateFrom` and `dateTo`
  (`services/reporting/internal/store/store.go:440-453`), refuses a
  malformed one naming the field (`:442-449`), and refuses `dateTo`
  before `dateFrom` naming `dateTo` (`:450-452`); nothing compares the
  distance between the two ends.
- **Both range reports walk every date under the store lock.**
  `Occupancy` takes `s.mu.Lock()` at `:465` and loops
  `for day := from; !day.After(to)` at `:480`, scanning every active
  reservation for every room type on every date; `Revenue` takes the
  lock at `:520` and walks the same inclusive loop at `:523`. One
  `0001-01-01`..`9999-12-31` window is millions of iterations holding a
  mutex every other report read needs, so one caller stalls all
  reporting on the single on-premise host.
- **Both ends are inclusive, so a 730-night span is 731 dates.** The
  loops stop at `!day.After(to)`; the window the existing perf guard
  drives is 731 dates, 2024-01-01 to 2025-12-31
  (`services/reporting/internal/service/perf_test.go:99-101`).
- **The refusal vocabulary is already there.** `validation(field,
  message)` builds an `OpError` with code `VALIDATION_FAILED`, status
  400, and `details.field`
  (`services/reporting/internal/store/store.go:30-32`), and the handler
  renders the shared envelope with `code`, `message`, `details`, and
  `traceId` (`services/reporting/internal/handler/handler.go:38-45`).
  Both contracts already list `VALIDATION_FAILED` (400)
  (`contracts/http/OccupancyReport.json`,
  `contracts/http/RevenueSummary.json`).
- **The product's documented reporting need is two years.**
  `NFR-PERF-2` states that any standard report over two years of a
  50-room hotel's data completes within 5 seconds
  (`docs/requirements/mvp-requirements.md` section 2), and the guard
  that measures it generates exactly that window — 731 dates,
  2024-01-01 to 2025-12-31 — and asserts row counts and totals against
  the source rows (`services/reporting/internal/service/perf_test.go:97`,
  the window at `:99-101`, occupancy rows at `:169-170`, revenue rows at
  `:199-200`, totals at `:223`). The recorded run measures 505 ms and
  0 ms over 731 dates (`docs/testing/test-report.md:297-298`,
  `docs/testing/phase-6-qa-a2-run-log.md:107-108`).
- **Rates already refuses a range longer than 730 nights.** `Quote`
  counts the nights and refuses above 730, naming `departureDate`
  (`services/rates/internal/store/store.go:254`,
  `services/rates/internal/store/postgres.go:258`), documented in
  `docs/architecture/services/rates.md` section 3. The two backends
  therefore disagree on the longest range they accept today; the
  reporting cap adopts the same number.
- **No cap exists in any document or contract today.** The two request
  manifests declare `dateFrom` and `dateTo` with no maximum
  (`contracts/http/OccupancyReport.json:13-16`,
  `contracts/http/RevenueSummary.json:13-16`), and no requirement,
  business rule, or service design bounds a report window.
- **No over-cap guard exists today.** The guards that exist pin shape
  and order only: `TestReportWindowsAreValidated`
  (`services/reporting/internal/service/service_test.go:31-42`),
  `TestReportingAuthAndValidation`
  (`services/reporting/internal/handler/handler_test.go:106-123`), and
  the catalogue samples
  (`services/reporting/internal/messages/messages_test.go:37-39`). No
  test drives a wide window or asserts a span refusal.

The decided behaviour, in five parts:

1. **One span cap for both range reports: 730 nights.** `dateTo` may be
   at most 730 nights after `dateFrom`, which is 731 inclusive dates.
   It is the two-year window `NFR-PERF-2` documents and the perf guard
   already drives, and the same number Rates applies to a stay range, so
   no documented reporting need is cut and the two backends agree. The
   cap is a named constant in the reporting store, never an environment
   variable, deployment file, or per-hotel setting, so this change
   carries no deployment, environment, runbook, or configuration delta.
2. **The cap is a span, not a data window.** A window ending today, one
   that ended years ago, and one before any data exists are all served
   as long as their span is within the cap, and dates with no data keep
   the row shape the reports return today.
3. **A wider window is refused with the shared envelope before any work
   starts.** The answer is exactly one HTTP 400 with code
   `VALIDATION_FAILED`, `details` naming `dateTo`, a fresh `traceId`,
   and one new plain sentence `reporting.validation.date_range_span` —
   "dateTo must be at most 730 nights after dateFrom." with the cap
   rendered from the constant rather than pasted — raised in
   `parseRange` before the store lock is taken and before any per-date
   loop runs, so the refused request walks no date and holds no mutex.
   Missing, malformed, and out-of-order windows keep today's codes,
   statuses, fields, and sentences.
4. **Nothing inside the cap changes.** Every accepted window returns
   exactly the rows, row order, zero-filled dates, and `asOf` it returns
   today. `DailySheet` (one business date,
   `services/reporting/internal/store/store.go:542`) and
   `HousekeepingReport` (no range in its read) are untouched, and
   pagination stays out of scope.
5. **The refusal is proven at the boundary and one night past it.** The
   implementation carries a guard that drives a window one night over
   the cap and asserts the refusal for both operations, a guard that
   asserts the at-cap window still returns today's rows, and the
   existing malformed-window and order guards keep passing.

### 32.2 Explicit no-change statements

- `FR-RPT-1`..`FR-RPT-4` are unchanged: the cap is a precondition on
  two existing read operations, not a new report capability, a new
  field, or a new screen. The capability count in section 4 stands at
  40.
- Both response shapes, `asOf` semantics, row order, and zero-fill for
  dates without data are unchanged inside the cap. The two request and
  response manifests keep their current shape; whether `architect` also
  publishes the cap as a schema `maximum` is a contract decision and
  changes none of these conditions, and `contract-check` stays green
  either way.
- The existing window refusals keep their code, status, `details` field,
  and sentence: a missing `dateFrom`/`dateTo` is refused in the handler
  (`services/reporting/internal/handler/handler.go:136-144`, `:165-170`),
  a malformed one names the field in `parseRange`
  (`services/reporting/internal/store/store.go:442-449`), and `dateTo`
  before `dateFrom` names `dateTo` (`:450-452`).
- `DailySheet` stays a one-date read (`store.go:542`) and
  `HousekeepingReport` carries no range; neither gains a bound.
- No reader-visible surface changes: no desk view or route reaches
  `OccupancyReport` or `RevenueSummary`, so no UI contract section
  applies, and no catalogue key, route, print rule, or desk copy is
  added beyond the one API-caller sentence above.
- The existing NFRs keep their wording and targets: `NFR-PERF-2`
  (reports on two years of data within 5 seconds), `NFR-PERF-1` (desk
  response), `NFR-I18N-1` (catalogue coverage), `NFR-AVL-1` (on-premise
  availability), `NFR-SEC-1`/`NFR-SEC-2` (role access and session),
  `NFR-TZ-1` (hotel-local dates), and `NFR-AUD-1` (audit recording) are
  unaffected by a refusal that writes nothing.
- No data model, stored row, event, idempotency record, or migration is
  added or changed: the reports are read-only projections.
- The cap is not per-hotel configuration and not tunable at runtime; the
  fixed/configurable split in `docs/requirements/business-rules.md`
  section 9 records it as fixed.

### 32.3 Non-functional requirements delta

Ids use the `RPT` (reporting) area code and continue the
`NFR-<area>-<n>` form. The requirement constrains both range reports,
and it maps to accepted done-conditions in `AC-RPT-5`..`AC-RPT-7`.

NFR-RPT-1 — A report window is bounded by one declared 730-night span
and refused before any store work when it is wider.
Given a request to `OccupancyReport` or `RevenueSummary`; when `dateTo`
is more than 730 nights after `dateFrom` — including
`0001-01-01`..`9999-12-31` — then the service answers exactly one HTTP
400 carrying the shared envelope with `code` equal to
`VALIDATION_FAILED`, `details` naming `dateTo`, the plain
`reporting.validation.date_range_span` sentence in the active locale
with the bound rendered from the constant, and a fresh `traceId`; no
`nights` or `days` rows come back, and the refusal is raised in
`parseRange` before the store lock is taken and before any per-date
loop runs, so no other report read waits behind the refused request.
Given a window whose `dateTo` is exactly 730 nights after `dateFrom`
(731 inclusive dates, the shape of 2024-01-01..2025-12-31); then both
reports return exactly today's rows — same dates and row order,
occupied and available counts, room and extra revenue totals, zero rows
for dates without data, and `asOf` — and one night more (731 nights)
is refused as above. Given the cap; then it is one named constant in
the reporting store, the same number for both operations, carried by no
environment variable, deployment file, runbook step, or per-hotel
configuration entry, and equal to the bound Rates already applies to a
stay range (`services/rates/internal/store/store.go:254`). Given a
missing, malformed, or out-of-order window; then the existing
`VALIDATION_FAILED` refusal answers naming the field, unchanged. Given
`DailySheet` or `HousekeepingReport`; then it answers exactly as
before.
Targets: 1 span constant for both operations; 0 configuration sources
for it; a 730-night window accepted and one night more refused for both
operations; 0 dates walked and 0 lock holds on a refused window; 1
refusal sentence.
Traces to: `AC-RPT-5`; `AC-RPT-6`; `AC-RPT-7`; FR-RPT-1; FR-RPT-2;
NFR-PERF-2; NFR-I18N-1; `BR-62`;
contracts/http/OccupancyReport.json; contracts/http/RevenueSummary.json.

### 32.4 Traceability handoff for `qa-lead`

Each row traces to `AC-RPT-5`..`AC-RPT-7`, to this section's
requirement, and to the existing two-year perf evidence. Guards that
exist are cited `file:line` against the tree this requirement was
written on (`ccd4671`); where no guard exists yet, the row names the
missing guard and the implementation PR creates it, for `qa-lead` to
re-pin at the merged head.

| Item | Guard (on disk today; a row marked missing is created by the implementation PR) | Handoff note for `qa-lead` |
|---|---|---|
| NFR-RPT-1 over-cap refusal, both operations | Missing guard: `services/reporting/internal/service/service_test.go` beside `TestReportWindowsAreValidated` (`:31-42`) drives only a malformed `dateFrom` and a reversed window. Add: `OccupancyReport` and `RevenueSummary` with `0001-01-01`..`9999-12-31` and with a 731-night window each, asserting `Code == "VALIDATION_FAILED"`, `Status == 400`, `Details["field"] == "dateTo"`, the `reporting.validation.date_range_span` sentence carrying `730`, and no rows. HTTP level: `services/reporting/internal/handler/handler_test.go:106-123` gains the same window over `POST /v1/reporting/OccupancyReport` and `.../RevenueSummary`, asserting the four envelope keys and a non-empty `traceId` | The refusal must be provable before any walk; a store-only guard cannot see the lock, so the handler guard pins the envelope and the service guard pins code and field |
| NFR-RPT-1 at-cap acceptance, both operations | `services/reporting/internal/service/perf_test.go:97` (`TestPerfTwoYearReportsRecordTimings`) drives the exact 731-date window (`:99-101`) and asserts occupancy rows (`:169-170`), revenue rows (`:199-200`), and revenue totals (`:223`); `services/reporting/internal/store/store_test.go:61` (`TestRebuildMatchesSourceRows`) pins occupancy (`:67`) and revenue (`:88`) row identity on short windows. Missing guard: an explicit at-cap/one-night-past boundary pair on the same seeded fixture that proves the at-cap rows equal today's and the 731-night window is refused | Keep the perf guard green unchanged: it is the acceptance evidence that the documented two-year window is inside the cap. The new boundary pair is the guard that fails without the constant |
| Existing shape and order refusals stay unchanged | `services/reporting/internal/service/service_test.go:31-42`; `services/reporting/internal/handler/handler_test.go:106-123`; `services/reporting/internal/messages/messages_test.go:37-39` | Must pass without an assertion change: same codes, statuses, fields, and sentences |
| New catalogue sentence | `services/reporting/internal/messages/en.json:49-51` (the window sentences) and `services/reporting/internal/messages/messages_test.go:28-51` (byte-identical samples). Missing: the `reporting.validation.date_range_span` key and its sample assertion | One assertion pins "dateTo must be at most 730 nights after dateFrom." with the bound rendered; the reporting catalogue stays its single English source, and `script/catalogue-coverage-check.sh` stays green |
| DailySheet and HousekeepingReport untouched | `services/reporting/internal/service/service_test.go:44`; `services/reporting/internal/handler/handler_test.go:129`; `services/reporting/internal/service/perf_test.go:226-291` | Must stay green with no desk-visible change, proving the cap did not leak into the one-date and no-range reads |
| Contract surface | `script/contract-check.sh` over `contracts/http/OccupancyReport.json` and `contracts/http/RevenueSummary.json` | `VALIDATION_FAILED` is already enumerated in both; if `architect` adds a `maximum` to the two request manifests, the contract guard still passes. No new code, status, or operation is added |
| Evidence cross-reference | `docs/testing/test-report.md:290-298` and `docs/testing/phase-6-qa-a2-run-log.md:107-108` (731-date window, 505 ms and 0 ms) | The implementation PR re-runs the two-year report and records the unchanged timings beside the over-cap refusal; that before/after pair is this change's evidence |

Per-flow implementation diagram (T2). The architecture-side view is the
reporting service design's failure flowchart and error mapping
(`docs/architecture/services/reporting.md` sections 4 and 6, refreshed
by the implementation PR); this is the requirements-side view of the
same flow, citing the code edges this requirement was written against:

```mermaid
flowchart TD
    A[OccupancyReport or RevenueSummary: dateFrom, dateTo  handler.go:136-170] --> B[parseRange  store.go:440]
    B -- field missing --> M1[400 VALIDATION_FAILED, field dateFrom or dateTo, existing sentence  handler.go:137-144, :166-170]
    B -- malformed date --> M2[400 VALIDATION_FAILED naming dateFrom or dateTo  store.go:442-449]
    B -- dateTo before dateFrom --> M3[400 VALIDATION_FAILED naming dateTo  store.go:450-452]
    B -- span over 730 nights --> R[400 VALIDATION_FAILED, details dateTo, reporting.validation.date_range_span with 730  new check in parseRange]
    B -- span at or under 730 nights --> L[Take the store lock  Occupancy :465 / Revenue :520]
    L --> W[Walk each inclusive date  Occupancy :480 / Revenue :523]
    W --> O[Return today's rows and asOf]
    R -.-> N[No lock taken; no date walked; other reports keep serving]
```

Failure/rollback path: a refused request writes nothing and changes no
projection; the reports are read-only, the read model is rebuilt from
the event log, and there is no stored state to unwind. The whole change
reverts with the single implementation PR — the constant, the
`parseRange` check, the catalogue key, and the guards disappear
together — and every window the service accepted before is accepted
again. Rates' 730-night cap, the desk, and every other requirement stay
as written in either direction; no data migration exists.

### 32.5 Explicitly not specified here (plus gate dependencies)

- Implementation — the cap constant, the `parseRange` refusal, the
  catalogue key, the manifest decision, and the guards — is the
  downstream `dev` PR for #641, not this section.
- Acceptance criteria are `product-owner` work (`AC-RPT-5`..`AC-RPT-7`,
  D-36, R-17); the LLD delta and the reporting service design's failure
  flowchart and error-mapping rows are `architect` work (LLD section 31,
  `docs/architecture/services/reporting.md` sections 4 and 6); the guard
  mapping and traceability completion above are `qa-lead` work
  (traceability matrix section 24); the rollback note is
  `release-manager` work. `spec-reviewer` gates the set.
- Out of scope: the `DailySheet` single-date bound (already one date);
  any bound on `HousekeepingReport` (it carries no range); pagination;
  changing Rates' or any other service's existing bound; and the other
  audit findings.
- The cap is not per-hotel configuration and adds no UI contract: no
  reader-visible surface changes, so the T2 UI contract rule does not
  apply.
- The specified change is tier T2 (thin), confirmed by `product-owner`:
  a caller-visible refusal on two read operations with no new subsystem,
  dependency edge, data model, lifecycle state, endpoint,
  reader-visible surface, or code token. This section is its NFR part;
  no implementation PR opens until `SPEC-GATE PASS` on #641.

## 33. Guest identity lookups refuse an ambiguous name and guest payloads carry declared bounds (Refs #640)

Requirements delta for the #640 change (audit findings G1, G2, G3): a
guest looked up by `fullName` returns the first matching record, so two
guests sharing a name hand the desk another guest's profile, contact,
preferences, notes, and stay links instead of an ambiguity refusal; the
`contact` and `preferences` objects and the `notes` string are stored
exactly as sent, with no per-field shape, length, or size bound; and the
confirmation snapshot's date check tests the shape of a date, not the
calendar, so `2026-13-45` is accepted where the Go services refuse it.
One ambiguity refusal on the one name lookup, one declared shape and one
declared length on the guest write, and one calendar-valid date check on
the confirmation snapshot, and nothing else moves.

The scope decision, the counted done-conditions, the UI contract delta
for the Book screen's guest find, and the recorded risk are
`product-owner` work: `docs/product/acceptance-criteria.md`
[section 25](../product/acceptance-criteria.md) (`AC-GID-1`..`AC-GID-7`),
`docs/product/desk-ui-design-rollout.md`
[section 6.22](../product/desk-ui-design-rollout.md) (one new plain
refusal sentence in both locales), D-37 in
`docs/project/decision-log.md` [the decision log](../project/decision-log.md),
and R-18 in `docs/project/risk-register.md`
[the risk register](../project/risk-register.md). The refusal edges on
the Guests service design's failure flowchart and error mapping, the
`IdentifyGuest` error-list line, and the error-handling note are
`architect` work (LLD [section 32](../architecture/lld.md), the sibling
section this change set adds, plus
`docs/architecture/services/guests.md` sections 4 and 6, refreshed by
the implementation PR per maintain-with-code, and
`docs/technical/error-handling.md` section 1.4); guard traceability is
the `qa-lead` handoff (`docs/testing/traceability-matrix.md`
[section 25](../testing/traceability-matrix.md), the sibling section
this change set adds); the release note and the rollback pointer are the
`release-manager` handoff. This section words the requirements half: the
decision (33.1), the explicit no-change statements (33.2), the
behaviour-scoped FRs (33.3), the NFR no-change statement (33.4), the
traceability handoff with its per-flow diagram (33.5), and the gate
dependencies plus the out-of-scope list (33.6). No `docs/README.md` row
flips: both requirements files this change touches are already `active`,
and the index rows gain the section and rule references only.

The change is tier T2 as `product-owner` recorded: caller-visible
refusals on one read operation and one write operation, one reader-
visible desk state on the existing Book screen, and no new subsystem,
dependency edge, data model, lifecycle state, endpoint, or code token.

### 33.1 Decision: refuse an ambiguous name, bound the two payload shapes and the one length, and require a real calendar date

As-built trace at this spec head (pre-change), read-only — the lab
reproduction of the finding belongs in the implementation PR body or an
issue comment, per the issue's scope. The pins below are the state this
requirement was written against and are refreshed at the merged head by
`qa-lead`.

- **A name lookup returns the first matching row from both stores.**
  The in-memory `findGuest` trims the name and returns the first record
  whose `fullName` equals it
  (`services/guests/src/store.ts:308-326`, the walk and the early return
  at `:316-322`); the Postgres store runs
  `SELECT … WHERE full_name = $1 LIMIT 1` with no `ORDER BY`
  (`services/guests/src/pgstore.ts:169-194`, the query at `:183-187`).
  With two guests named alike the answer is whichever row the store
  reaches first — a success carrying the wrong profile, the wrong
  `contact`, `preferences`, and `notes`, and the wrong `stayLinks`.
- **`IdentifyGuest` is the only operation reachable by name, and the
  store lookup is shared.** Its request accepts `guestId` or `fullName`
  (`contracts/http/IdentifyGuest.json:13-16`, `fullName` at `:15`);
  `GetGuest` and `GetBookingContext` take only `guestId`, and
  `findGuest` is shared by `identifyGuest`, `getBookingContext`, and
  `getGuest` (`services/guests/src/store.ts:242`, `:253`, `:258`;
  `services/guests/src/pgstore.ts:87`, `:98`, `:103`), so the rule lands
  once per store and the two `guestId` reads keep their behaviour.
- **`contact` and `preferences` accept anything object-shaped and
  silently drop the rest.** `asObject` returns the value unchanged when
  it is an object and `{}` otherwise
  (`services/guests/src/store.ts:166-168`, mirrored at
  `services/guests/src/pgstore.ts:25-27`), and `upsertGuest` stores
  `contact: asObject(input.contact)` and
  `preferences: … asObject(input.preferences)`
  (`services/guests/src/store.ts:231-232`, the Postgres write at
  `services/guests/src/pgstore.ts:70-71`). An array passes that object
  test, so `contact: [1,2]` is stored as an array; nested objects, null
  entries, thousands of fields, and values of any length pass; a string,
  a number, or a boolean is not refused either — it becomes `{}`.
- **`notes` is stored as any string, and a non-string is silently
  ignored.** `notes` is
  `typeof input.notes === "string" ? input.notes : (existing?.notes ?? "")`
  (`services/guests/src/store.ts:233`, the Postgres form at
  `services/guests/src/pgstore.ts:72`, kept on update by the `CASE` at
  `:79`), so a ten-megabyte note is stored as sent while a number or an
  object is accepted and quietly replaced by the stored value instead of
  refusing the field.
- **`requireDate` checks the shape only.** The helper refuses only a
  value that is not a string or does not match `^\d{4}-\d{2}-\d{2}$`
  (`services/guests/src/store.ts:170-175`), and it is applied to
  `dates.checkIn` and `dates.checkOut` in the confirmation snapshot
  (`:208`). `2026-13-45`, `2026-02-31`, and `2026-00-10` all match, so
  they are attached and produced as confirmation dates; the real leap
  day `2024-02-29` is a valid date and must stay accepted.
- **The Go services refuse a calendar-invalid date.** They parse every
  date with `time.Parse("2006-01-02", …)`
  (`services/reservations/internal/service/service.go:144`, `:148`;
  `services/reservations/internal/handler/handler.go:365`, `:369`), so
  the Node guest service is the outlier rather than being ahead.
- **Nothing bounds either payload today.** The `UpsertGuest` request
  lists `contact` and `preferences` as free-form objects and `notes` as
  a plain string with no `maxLength`
  (`contracts/http/UpsertGuest.json:17-19`), the schema stores all three
  in unconstrained columns (`contact JSONB`, `preferences JSONB`,
  `notes TEXT`; `services/guests/migrations/002_schema.sql:25-27`), and
  no requirement, business rule, or service design states a shape or a
  length, so this is a new rule rather than conformance to one.
- **Every existing fixture is tiny.** The largest values in the tree are
  `preferences: {"floor":"high"}`
  (`services/guests/contract-tests/UpsertGuest.json:8`,
  `services/guests/src/server.test.ts:67`), `contact:
  {"phone":"+84-900-000-020"}` (`server.test.ts:173`), `contact:
  {"idDocument":"E2E-0001"}` (`script/e2e-desk-loop.sh:263`), and
  `notes: "Prefers a quiet high floor."` — 28 characters
  (`server.test.ts:127`, `:175`) — so each bound below carries more than
  nine times the headroom over the largest fixture.
- **No desk flow sends these three fields.** The Book screen's
  registration posts only `fullName` and `actor`
  (`app/src/views/BookView.vue:759-762`), so the new bounds cannot refuse
  a desk action; the values are written only by the e2e and perf seeds
  (`script/e2e-desk-loop.sh:263`, `script/e2e-perf-check.sh:143`).
- **The desk reads a name miss and everything else differently.** The
  guest find maps `NOT_FOUND` to `desk.book.guest_notfound`
  (`app/src/views/BookView.vue:736-742`) and every other failure to the
  generic `desk.shell.request_failed` sentence
  (`:744`, with the helper at `:480-485`), so an ambiguity refusal would
  today read as a generic failure — wrong on both counts: the name is
  the problem, and a retry cannot help.
- **The refusal vocabulary is already there.** `VALIDATION_FAILED` (400)
  is the caller-input code (`docs/technical/error-handling.md:18-21`)
  and is already in the contract enum (`contracts/errors/envelope.json`),
  so no code token, status mapping, or enum edit is needed: the
  `UpsertGuest` errors list already carries it for a missing
  `fullName`/`actor` (`contracts/http/UpsertGuest.json:36-39`).
  `CONFLICT` (409) stays the state-conflict answer for a resource just
  taken, not for a caller's lookup key.

The decided behaviour, in six parts:

1. **An ambiguous name is refused, never resolved by first match.** A
   name that matches no guest keeps `NOT_FOUND` with today's
   `guests.notfound.guest_by_name` sentence; a name that matches exactly
   one guest returns that profile and its stay links exactly as today; a
   name that matches two or more guests returns exactly one refusal and
   no profile, `contact`, `preferences`, `notes`, `returningFlag`,
   `pastStayCount`, or `stayLinks`, so two guests sharing a name can
   never hand the desk another guest's details. The lookup counts its
   matches before it answers — a `LIMIT 1` first row is not an answer —
   and the rule lands once per store so the in-memory store and the
   Postgres store answer the same.
2. **The ambiguity is `VALIDATION_FAILED` (400) naming `fullName`.**
   The envelope carries `details` `{"field": "fullName", "fullName":
   <the searched name>, "matches": <the number of matches>}`, a fresh
   `traceId`, and one new plain Guests catalogue sentence —
   `guests.validation.ambiguous_name`, "The name {fullName} matches more
   than one guest; identify the guest by id." — raised before any
   profile is assembled. The refusal is the caller's mistake, not a
   state conflict: no new code token, no `CONFLICT`, and no contract
   enum change.
3. **`contact` and `preferences` carry one declared shape.** A present
   value must be a plain JSON object — never an array, string, number,
   or boolean — of at most 16 fields, each key a non-empty string of at
   most 64 characters, and each value a string of at most 256
   characters, a finite number, or a boolean; a nested object, an array
   entry, or a `null` entry is refused, and a string, number, or boolean
   sent in place of the object is refused instead of today's silent
   `{}`. The refusal carries one new plain Guests catalogue sentence,
   `guests.validation.contact_shape` — "{field} must be an object of at
   most 16 fields whose values are text up to 256 characters, numbers,
   or true/false." — with `{field}` naming `contact` or `preferences`.
   An absent field, and an explicit `null` field, keep today's
   behaviour exactly (`contact` becomes `{}`, `preferences` keeps the
   stored object): the shape rule binds a value that is present and not
   `null`, exactly as `AC-GID-3` scopes it.
4. **`notes` carries one declared length.** A present `notes` must be a
   string of at most 2 000 UTF-16 code units — the length the stores
   already compute — and a present value that is not a string, an
   explicit `null` included, is refused instead of today's silent
   fall-back to the stored note, with the new plain sentence
   `guests.validation.notes_length` — "{field} must be at most {max}
   characters." — carrying the bound rendered from the constant, with
   `{field}` naming `notes` in the rendered sentence. An
   absent `notes` keeps today's behaviour exactly: the stored note on
   update, the empty string on create.
5. **The two shapes and the one length are constants in code, applied
   on write only.** They bind `UpsertGuest`, the only operation that
   writes these fields, in both stores, so the two stores refuse the
   same values; they are named constants in the service code, never an
   environment variable, deployment setting, or per-hotel configuration
   entry. No migration, backfill, or data repair is part of this change:
   a profile already holding a longer note or a differently shaped
   object still reads exactly as today through `GetGuest`,
   `IdentifyGuest`, and `GetBookingContext`, and nothing is
   re-validated, truncated, or dropped on read.
6. **The confirmation snapshot takes real calendar dates.**
   `dates.checkIn` and `dates.checkOut` in `AttachReservation` must be
   dates that exist on the calendar — `2024-02-29` is accepted, and
   `2026-02-31`, `2026-13-45`, and `2026-00-10` are refused naming the
   field (`dates.checkIn` or `dates.checkOut`) with the existing
   `VALIDATION_FAILED` sentence `guests.validation.date_format`, so no
   new catalogue key is added for this half. The date-order rule is
   unchanged: `checkIn` after `checkOut` stays as accepted as it is
   today, and no other operation's date handling changes.

A refused write writes nothing: every refusal in parts 3, 4, and 6 is
raised before the record, its stay links, and its `guest-upserted`
outbox event are written, in both stores, so a refused `UpsertGuest`
leaves no row, no link, and no event and the stored profile is
untouched, and a refused `AttachReservation` stores no confirmation.
On the Book screen's guest find the ambiguity reads as one new plain
sentence in both locales (`desk.book.guest_ambiguous`, the
`product-owner` copy in
`docs/product/desk-ui-design-rollout.md` section 6.22), resolves no
guest, keeps the entered name and the Find and Register controls in
place, and never reads as the not-found sentence or the generic
request-failed one; the screen switches on the envelope code and field,
never on the sentence text.

### 33.2 Explicit no-change statements

- `FR-GST-1`..`FR-GST-4` keep their capability wording, their
  conditions, and their rows: the ambiguity refusal, the two bounds, and
  the calendar check are preconditions on existing operations, not a new
  guest capability, field, screen, or report. The capability count in
  section 4 stands at 40.
- Every `guestId` read is unchanged: `IdentifyGuest`, `GetGuest`, and
  `GetBookingContext` answer exactly as today for a `guestId`, including
  for two guests who share a `fullName`. A name that matches exactly one
  guest, and a name that matches none, keep today's success and
  `NOT_FOUND` answers with their current sentences.
- Response shapes are unchanged. `IdentifyGuest` keeps its fields and
  their order, and `UpsertGuest`, `GetGuest`, and `GetBookingContext`
  keep theirs; only a refusal is added, and no field is added, renamed,
  or removed.
- The existing refusals keep their code, status, `details` field, and
  sentence: a missing name/`guestId`
  (`services/guests/src/store.ts:325`), an unknown `guestId`
  (`:311-313`), an unknown `fullName` (`:323`), a missing `fullName` or
  `actor` (`:225-226`), a malformed date (`:170-175`), and the
  `price.amountMinor` rule (`:177-186`) are untouched.
- No error code, status, or contract enum value is added:
  `VALIDATION_FAILED` is already enumerated for both operations, no
  `CONFLICT` is used for a lookup, and `script/contract-check.sh` stays
  green with no new token.
- No data model change: `contact JSONB`, `preferences JSONB`, and
  `notes TEXT` keep their columns, defaults, and types
  (`services/guests/migrations/002_schema.sql:25-27`); no migration,
  backfill, or repair exists, and no stored row is rewritten.
- No read-side validation: a profile written before this change still
  reads as today, so a hotel's existing data needs no repair, and no
  desk read can be refused by the new bounds.
- The existing NFRs keep their wording and targets: `NFR-PERF-1` (desk
  response — `guests.guests` has no `full_name` index today
  (`services/guests/migrations/002_schema.sql:22-34`), so the match
  count reads the matching rows on the same table; at the pilot's
  guest-table size that count stays inside the desk budget, and adding
  a `full_name` index is a re-tier trigger outside this change),
  `NFR-I18N-1` (the three new sentences resolve
  through the catalogue in both locales with matching placeholders),
  `NFR-AUD-1` (a refused write records nothing; a committed write keeps
  the acting staff member), `NFR-SEC-1`/`NFR-SEC-2` (role access and
  session unchanged), `NFR-AVL-1` (the desk keeps working on-premise),
  `NFR-TZ-1` (no timestamp form changes), and `NFR-CON-1`/`NFR-CON-2`
  (no new concurrent write path) are unaffected by refusals that write
  nothing.
- `BR-31`..`BR-34` keep their wording; the new rule is `BR-63`
  (`docs/requirements/business-rules.md` section 7).
- No reader-visible surface changes beyond the one Book-screen sentence
  the `product-owner` UI contract delta records: no route, layout,
  component, design token, print rule, or other screen moves, so no
  further UI contract section applies.
- The reservation-snapshot trust decision is out of scope: the documented
  `attachReservation` ingestion shape stays as recorded in the audit, and
  this change touches only the calendar validity of its two dates.

### 33.3 Behaviour-scoped functional requirements

Ids use the `GID` (guest identity) namespace, continuing the
slice-scoped pattern of sections 10 through 32; `GST` stays the guest
capability namespace. They constrain Guests' identity read and its guest
write, and each maps to accepted done-conditions in `AC-GID-1`..`AC-GID-7`.

FR-GID-1 — A name that matches more than one guest is refused, never
resolved by first match.
Given two or more guest profiles whose `fullName` is the same string;
when `IdentifyGuest` is called with that name; then the answer is
exactly one HTTP 400 carrying the shared envelope with `code` equal to
`VALIDATION_FAILED`, `details` naming `fullName` with the searched name
and the number of matches, the plain `guests.validation.ambiguous_name`
sentence in the active locale, and a fresh `traceId`; no `guestId`,
`fullName`, `contact`, `preferences`, `notes`, `returningFlag`,
`pastStayCount`, or `stayLinks` come back, and the same refusal is
produced by the in-memory store and the Postgres store. The lookup
counts its matches before it answers, so no first matching row is
served. Given a name that matches exactly one guest; then the profile
and its stay links come back exactly as today. Given a name that matches
no guest; then the answer stays `NOT_FOUND` with today's
`guests.notfound.guest_by_name` sentence. Given any `guestId` read —
`IdentifyGuest`, `GetGuest`, or `GetBookingContext`, including for two
guests who share a name; then it answers exactly as today. On the Book
screen's guest find the refusal reads as the one plain
`desk.book.guest_ambiguous` sentence in both locales, resolves no guest,
and leaves the entered name and the controls in place.
Traces to: `AC-GID-1`, `AC-GID-2`, `AC-GID-6`; FR-GST-1, FR-GST-3;
FR-DSP-3; NFR-I18N-1; `BR-63`.

FR-GID-2 — `contact` and `preferences` carry one declared shape and
`notes` one declared length; anything else is refused naming the field.
Given `UpsertGuest`; when `contact` or `preferences` is present and is
not a plain object — an array, a string, a number, or a boolean — or
holds more than 16 fields, a key that is empty or longer than 64
characters, a nested object, an array entry, a `null` entry, a string
entry longer than 256 characters, or a number entry that is not finite;
then the whole upsert is refused with exactly one HTTP 400 carrying the
shared envelope with `code` equal to `VALIDATION_FAILED`, `details`
naming `contact` or `preferences`, the plain
`guests.validation.contact_shape` sentence carrying that field name, and
a fresh `traceId`. Given `UpsertGuest`; when `notes` is present and is
not a string, or is a string longer than 2 000 UTF-16 code units; then
the whole upsert is refused the same way, `details` naming `notes`,
with the plain `guests.validation.notes_length` sentence carrying the
bound.
After any such refusal no guest row exists or changes, no stay link is
added, and no `guest-upserted` outbox event is recorded, in both stores.
Given a value at a bound — 16 fields, a 64-character key, a
256-character string entry, a note of exactly 2 000 code units; then it
is stored as sent, and one field, one character, or one code unit past
the bound is refused. Given an absent `contact`, `preferences`, or `notes`,
and an explicit `null` object field; then today's behaviour holds
(`contact` becomes `{}`, `preferences` keeps the stored object, the
note keeps the stored value on update and is empty on create). Given a
profile already holding a longer note or a differently shaped object;
then every read returns it exactly as stored, and no migration,
truncation, or re-validation exists.
Traces to: `AC-GID-3`, `AC-GID-4`, `AC-GID-7`; FR-GST-1, FR-GST-2;
NFR-I18N-1; `BR-63`.

FR-GID-3 — The confirmation snapshot's two dates must exist on the
calendar.
Given `AttachReservation`; when `dates.checkIn` or `dates.checkOut` is a
shape-valid but calendar-invalid date — `2026-13-45`, `2026-02-31`, or
`2026-00-10` — then the snapshot is refused with exactly one HTTP 400
carrying the shared envelope with `code` equal to `VALIDATION_FAILED`,
`details` naming that field, the existing
`guests.validation.date_format` sentence, and a fresh `traceId`, and no
confirmation is stored, so a later `ProduceConfirmation` for that
reference still answers `NOT_FOUND`. Given the real leap day
`2024-02-29`, and any other date that exists on the calendar; then the
snapshot is stored and produced exactly as today. Given a non-string or
shape-invalid date; then today's `guests.validation.date_format`
refusal answers naming the field, unchanged. Given a snapshot whose
`checkIn` is after its `checkOut`; then it stays as accepted as it is
today, and no other operation's date handling changes.
Traces to: `AC-GID-5`, `AC-GID-7`; FR-GST-4; NFR-TZ-1; `BR-63`.

### 33.4 Non-functional requirements delta: no-change statement

No new NFR is added and no existing NFR changes. The NFRs above hold as
written for this change:

- Desk response (`NFR-PERF-1` holds): the ambiguity is decided by one
  name read that returns the matching rows and their count instead of a
  `LIMIT 1` row, so the desk's guest find keeps its budget; the two
  shape checks and the length check are bounded inspections of one
  request field, and the calendar check is one date parse, so no desk
  action gains a round trip, a scan, or a poll.
- Internationalisation (`NFR-I18N-1` holds): the three new Guests
  catalogue sentences (`guests.validation.ambiguous_name`,
  `guests.validation.contact_shape`, and
  `guests.validation.notes_length`) resolve through the catalogue in
  both locales with matching placeholders, no sentence renders an
  envelope code, status number, or stack trace, and
  `script/catalogue-coverage-check.sh` stays green.
- Audit (`NFR-AUD-1` holds): a refused upsert or attach records nothing
  and emits no event; a committed write keeps the acting staff member
  exactly as today.
- Concurrency and safety (`NFR-CON-1`, `NFR-CON-2` hold): no new
  concurrent write path appears. Counting matches before answering is a
  read; two simultaneous upserts of the same name remain two rows as
  today, and the refusal is decided per request, so nothing is claimed,
  locked, or serialised that is not today.
- Security and access (`NFR-SEC-1`, `NFR-SEC-2` hold): no role, reach,
  or session behaviour changes. The ambiguity refusal narrows what one
  staff member can see by name — a property of the rule, not a new
  access control — and no `guestId` caller gains or loses reach.
- Availability (`NFR-AVL-1` holds): every refusal is decided inside the
  service on-premise, so no desk step gains a dependency or waits on
  anything outside the host.
- Time and locale (`NFR-TZ-1`, `BR-43` hold): the confirmation dates
  keep their ISO `YYYY-MM-DD` form and their hotel-local meaning; only
  the check that the date exists is added, and no timestamp form or
  display rule changes.
- Print (`NFR-DSK-2` holds): no print document changes, because a
  refused confirmation is not stored and an accepted one prints exactly
  as today.

The three bounds are fixed, not per-hotel configuration: the
fixed/configurable split in `docs/requirements/business-rules.md`
section 9 records them as fixed, so no owner setting, deployment file,
or environment variable carries them.

### 33.5 Traceability handoff for `qa-lead`

Each row traces to `AC-GID-1`..`AC-GID-7` and to this section's three
FRs. Guards that exist are cited `file:line` against the tree this
requirement was written on (`1299d40`); where no guard exists yet, the
row names the missing guard explicitly and the implementation PR
creates it, for `qa-lead` to re-pin at the merged head.

| Item | Guard (on disk today; a row marked missing is created by the implementation PR) | Handoff note for `qa-lead` |
|---|---|---|
| FR-GID-1 ambiguity refusal | Missing guard: `services/guests/src/server.test.ts` has no two-guest case; the nearest existing guard, `:86-118` (`looks a guest up by full-name search key with stay links and the returning flag`), upserts exactly one name and asserts the profile. Add: two guests with one `fullName`, `IdentifyGuest` by that name → 400 `VALIDATION_FAILED`, `details.field` `fullName`, the match count, the `guests.validation.ambiguous_name` sentence, a non-empty `traceId`, and no profile, `contact`, `preferences`, `notes`, or `stayLinks` in the body; the in-memory store and the Postgres store answer identically (`services/guests/src/store.ts:308-326`, `services/guests/src/pgstore.ts:181-191`) | The refusal must be provable with the matches counted, not with a first row: assert on a store that holds both guests, so a `LIMIT 1`/early-return regression fails the guard |
| FR-GID-1 unique name, unknown name, and every `guestId` read unchanged | `services/guests/src/server.test.ts:86-118` (unique-name lookup with stay links), `:141-164` (unknown `guestId` answers `NOT_FOUND`; a missing mandatory name answers `VALIDATION_FAILED`), `:166-206` (full profile by `guestId`, with contact, preferences, notes, and mandatory-field status), `:420-436` (Postgres persist and `guestId` identify; skipped unless `TEST_PG_URL` is set) | Missing guard: an explicit unknown-name case asserting `NOT_FOUND` with the `guests.notfound.guest_by_name` sentence, plus a `guestId` read of each of two same-named guests returning its own profile. The three existing guards must pass without an assertion change |
| FR-GID-2 `contact`/`preferences` shape refusal | `services/guests/src/server.test.ts:60-84` (preferences stored and read back), `:166-206` (contact, preferences, and notes round-trip), `services/guests/contract-tests/UpsertGuest.json:5-9` (`preferences: {"floor":"high"}`) | Missing guards: one case per refused shape — array, string, number, boolean in place of the object, 17 fields, an empty key, a 65-character key, a nested object, an array entry, a `null` entry, a 257-character string entry, a non-finite number — each asserting 400 `VALIDATION_FAILED`, `details.field` `contact` or `preferences`, the shape sentence, and no row, link, or event written; plus the at-bound case (16 fields, 64-character key, 256-character value) stored as sent |
| FR-GID-2 `notes` length refusal | `services/guests/src/server.test.ts:120-139` (the 28-character note stored and read back through `GetBookingContext`), `:166-206` (`notes` in the full profile) | Missing guards: a note of exactly 2 000 code units stored as sent, one of 2 001 refused naming `notes` with the length sentence, and a non-string `notes` (a number and an explicit `null`) refused; each refusal writes nothing and leaves the stored note intact on update |
| FR-GID-3 calendar-valid confirmation dates | `services/guests/src/server.test.ts:251-280` (`produces the confirmation record for a known reservation ref`, dates `2026-11-01`..`2026-11-03`), `:282-311` (attach and produce for a human `RSV-` reference, `:342-365` for the two refusal paths) | Missing guards: `AttachReservation` with `2026-13-45`, `2026-02-31`, and `2026-00-10` refused naming `dates.checkIn`/`dates.checkOut` with the existing sentence and no stored confirmation (`ProduceConfirmation` still `NOT_FOUND`); `2024-02-29` accepted; a non-string and a malformed date keep today's refusal |
| New catalogue sentences | `services/guests/src/messages.test.ts:16-38` (byte-identical samples, including `guests.validation.date_format` at `:28` and `guests.notfound.guest_by_name` at `:32`), the catalogue at `services/guests/src/messages.en.json:196-200` | Missing: one sample assertion per new key — `guests.validation.ambiguous_name`, `guests.validation.contact_shape`, and `guests.validation.notes_length` — with the placeholders rendered and the note bound read from the constant; `script/catalogue-coverage-check.sh` stays green, and the Book-screen sentence `desk.book.guest_ambiguous` is added to both locales by the implementation PR |
| Desk guest find copy and no-drift | `app/src/views/BookView.vue:736-742` (the `NOT_FOUND` mapping), `:744` (the generic fallback), `app/src/views/BookView.test.ts:57-67` (the mocked `IdentifyGuest` answer) | Missing guards: an ambiguity envelope renders the `desk.book.guest_ambiguous` sentence in EN and VI, resolves no guest, keeps the name and the Find/Register controls, and never renders the not-found or request-failed sentence; a unique-name and a not-found flow keep today's sentences |
| Contract surface | `script/contract-check.sh` over `contracts/http/IdentifyGuest.json:32-36` and `contracts/http/UpsertGuest.json:36-39` | `VALIDATION_FAILED` is already enumerated for both; the `architect` adds the ambiguity line to the `IdentifyGuest` error list and the field bounds to the `UpsertGuest` request manifest if it chooses to, and the contract guard stays green with no code token added |
| Bounds are constants; reads stay unbounded; no migration | `services/guests/src/server.test.ts:420-436`, `:437-462` (Postgres round-trips), `services/guests/migrations/002_schema.sql:25-27` (the three columns) | Must stay green with no migration added: a profile holding a longer note or a differently shaped object still reads through `GetGuest`, `IdentifyGuest`, and `GetBookingContext` exactly as stored. The three bounds are named constants in the service code, carried by no environment variable, deployment file, or per-hotel setting (`AC-GID-7`), and each at-bound/one-over pair above is the guard that fails without them |

Per-flow implementation diagram (T2). The architecture-side view is the
Guests service design's failure flowchart and error mapping
(`docs/architecture/services/guests.md` sections 4 and 6, refreshed by
the implementation PR); this is the requirements-side view of the same
flows, citing the code edges this section was written against:

```mermaid
flowchart TD
    A[IdentifyGuest: guestId or fullName  store.ts:308, pgstore.ts:169] --> B{guestId given}
    B -- yes --> C[Read the one row by id  store.ts:309-314, pgstore.ts:170-179]
    B -- no, fullName given --> D[Read every row whose full_name matches  store.ts:316-322, pgstore.ts:181-187]
    D -- 0 matches --> M1[404 NOT_FOUND, guests.notfound.guest_by_name  store.ts:323, pgstore.ts:188-189]
    D -- 1 match --> E[Assemble the profile with its stay links  store.ts:242-245]
    D -- 2 or more matches --> R[400 VALIDATION_FAILED, details fullName and the match count, guests.validation.ambiguous_name  new check before assembly]
    C --> E
    E --> O[200 profile exactly as today]
    R --> N[No profile, contact, preferences, notes, or stayLinks returned; nothing written]
    U[UpsertGuest: contact, preferences, notes  store.ts:220, pgstore.ts:63] --> V{Every present field inside its declared bound}
    V -- yes --> W[Write the row and the guest-upserted event  store.ts:228-238, pgstore.ts:74-82]
    V -- no --> R2[400 VALIDATION_FAILED naming the field, the shape or length sentence  new checks]
    R2 --> N2[No row, no stay link, no outbox event; the stored profile is untouched]
    T[AttachReservation: dates.checkIn, dates.checkOut  store.ts:208] --> P{Calendar-valid date}
    P -- yes --> Q[Store the confirmation snapshot]
    P -- no --> R3[400 VALIDATION_FAILED naming the field, existing guests.validation.date_format  new check in requireDate  store.ts:170-175]
    R3 --> N3[No confirmation stored; ProduceConfirmation still answers NOT_FOUND]
```

Failure/rollback path: every refusal is decided before any write, so a
refused request leaves no guest row, no stay link, no `guest-upserted`
outbox event, and no confirmation snapshot, and no reader is affected:
`GetGuest`, `IdentifyGuest`, and `GetBookingContext` keep answering from
the unchanged rows. The whole change reverts with the single
implementation PR — the match count, the three bound constants, the
calendar check, the catalogue keys, and the guards disappear together —
and every request the service accepted before is accepted again; the
desk's Book screen falls back to its current generic sentence with the
`desk.book.guest_ambiguous` key gone. No migration, backfill, or data
repair is needed in either direction, because no stored value is
rewritten.

### 33.6 Explicitly not specified here (plus gate dependencies)

- Implementation — the match count, the refusal and its `details`, the
  three bound constants, the calendar check, the catalogue keys, and the
  guards — is the downstream `dev` PR for #640, not this section.
- Acceptance criteria, the UI contract delta, and the recorded risk are
  `product-owner` work (`AC-GID-1`..`AC-GID-7`, section 6.22, D-37,
  R-18); the LLD delta, the Guests service-design flowcharts and
  error-mapping rows, the `IdentifyGuest` contract error list, and the
  error-handling section 1.4 note are `architect` work (LLD section 32);
  the guard mapping and traceability completion above are `qa-lead`
  work (traceability matrix section 25); the rollback note is
  `release-manager` work. `spec-reviewer` gates the set.
- The shape rule binds a present, non-`null` `contact`/`preferences`
  value and the length rule binds a present `notes` value; the two
  object fields keep today's behaviour for an explicit `null`, while a
  present `null` note is refused as a non-string, exactly as
  `AC-GID-3` and `AC-GID-4` scope the two conditions. No caller in the
  tree sends `null` for any of the three fields
  (`app/src/views/BookView.vue:759-762`,
  `services/guests/contract-tests/UpsertGuest.json:5-9`).
- Out of scope: changing `guestId` lookups; the reservation-snapshot
  trust decision (`attachReservation` as a documented ingestion shape,
  recorded in the audit with no issue filed); a date-order rule on the
  confirmation (`checkIn` after `checkOut` stays accepted); any bound on
  other guest fields (`fullName`, `actor`); any read-side re-validation,
  migration, backfill, or data repair; pagination of guest search;
  merging or deleting duplicate guest profiles; and the other audit
  findings.
- No UI contract section applies beyond the `product-owner` delta in
  `docs/product/desk-ui-design-rollout.md` section 6.22: the only
  reader-visible change is one plain refusal sentence on the existing
  Book guest find, with no layout, component, token, route, or print
  change.
- No implementation PR opens until `SPEC-GATE PASS` on #640.

<!-- ao-role: business-analyst -->
Role: business-analyst · AO session hotel-mgmt-1079

<!-- ao-role: business-analyst -->
Role: business-analyst · AO session hotel-mgmt-934

<!-- ao-role: business-analyst -->
Role: business-analyst · AO session hotel-mgmt-1116

<!-- ao-role: business-analyst -->
Role: business-analyst · AO session hotel-mgmt-1129

## 34. Admin authenticates before parsing and refuses a malformed config write (Refs #639)

Requirements delta for the #639 change (audit findings A2, A3, A5): the
Admin service reads and parses every request body before it checks the
session, so an unauthenticated caller receives the parse error — and the
parse work runs — ahead of the session answer; `UpdateHotelConfig`
stores any key with any value and shape-checks only `name`, so a
malformed `requiredGuestFields` write silently replaces the list the
Guests mandatory-field gate is specified to read; and Admin re-implements
the bearer parse the three other Node services already share. One
ordering rule on every session-guarded operation, one per-key shape table
on the one config write, and one helper reuse with no caller-visible
effect; nothing else moves.

The scope decision, the counted done-conditions, and the recorded risk
are `product-owner` work: `docs/product/acceptance-criteria.md`
[section 26](../product/acceptance-criteria.md) (`AC-CFG-1`..`AC-CFG-5`),
D-38 in `docs/project/decision-log.md`
[the decision log](../project/decision-log.md), and R-19 in
`docs/project/risk-register.md` [the risk register](../project/risk-register.md).
The refusal edges on the Admin service design's flowcharts and error
mapping, the LLD delta, the `UpdateHotelConfig` error-list line, and the
error-handling note are `architect` work (LLD
[section 33](../architecture/lld.md), the sibling section this change set
adds, plus `docs/architecture/services/admin.md` sections 2, 4, and 6,
refreshed by the implementation PR per maintain-with-code,
`contracts/http/UpdateHotelConfig.json`, and
`docs/technical/error-handling.md` section 1.5); guard traceability is
the `qa-lead` handoff (`docs/testing/traceability-matrix.md`
[section 26](../testing/traceability-matrix.md), the sibling section this
change set adds); the release note and the rollback pointer are the
`release-manager` handoff. This section words the requirements half: the
decision (34.1), the explicit no-change statements (34.2), the
behaviour-scoped FRs (34.3), the NFR no-change statement (34.4), the
traceability handoff with its per-flow diagram (34.5), and the gate
dependencies plus the out-of-scope list (34.6). No `docs/README.md` row
flips: both requirements files this change touches are already `active`,
and the index rows gain the section and rule references only.

The change is tier T2 as `product-owner` recorded: caller-visible
refusals on one operation family, no reader-visible desk change, and no
new subsystem, dependency edge, data model, lifecycle state, endpoint, or
code token.

### 34.1 Decision: check the session before the body, and check a config value against its key's declared shape before writing

As-built trace at this spec head (pre-change), read-only — the lab
reproduction of the finding belongs in the implementation PR body or an
issue comment, per the issue's scope. The pins below are the state this
requirement was written against and are refreshed at the merged head by
`qa-lead`.

- **The body is read and parsed before the session is checked.**
  `handleRequest` matches the route, reads the body at
  `services/admin/src/server.ts:144` (`const body = await
  readBody(req, res)`), then branches on `SignIn` (`:146-150`) and only
  afterwards on the bearer token (`:151-155`). Every parse refusal
  therefore runs first: invalid JSON answers HTTP 400
  `VALIDATION_FAILED` with `error.transport.bad_json` (`:61-70`), a
  non-object body `error.transport.body_not_object` (`:63-66`), and an
  over-ceiling body `error.transport.body_too_large` (`:15-17`,
  `:30-34`, `:38-50`) — all before the missing-token refusal at
  `:151-155` can fire, so an unauthenticated `UpdateHotelConfig` with a
  malformed body learns that the body was malformed and the parse work is
  spent on a caller who is not signed in.
- **`SignIn` is the one operation with no session to check.** Its body
  read and its field checks stay where they are (`:146-150`), and the
  existing over-limit guards drive exactly that operation
  (`services/admin/src/bodyBound.test.ts:13-18`), so they keep their
  behaviour while the read moves behind the token check for every other
  operation.
- **The nearest auth guard proves only the well-formed case.**
  `services/admin/src/server.test.ts:105-111` posts a well-formed `{}`
  with no token to `GetHotelConfig` and asserts 401; no guard sends a
  malformed body while unauthenticated, and no guard proves that the
  parse did not run. The whole-body guards use
  `services/admin/src/bodyBound.test.ts:33-47` (`countingStore`, which
  proves a refused request reached no operation) and the shared
  `request` helper JSON-stringifies its body
  (`services/admin/src/server.test.ts:8-24`), so a raw malformed-body
  guard needs a raw-string variant of that helper.
- **Admin re-implements the bearer parse.** `services/admin/src/server.ts:83-90`
  (`bearerToken`) duplicates the helper the three other Node services
  share (`services/guests/src/auth.ts:8-15`, and the same file under
  `services/stay/src` and `services/rooms/src`). A5 has no
  caller-visible effect, so the requirements below pin the result of the
  ordering and the shape rules, never the helper's code shape.
- **`UpdateHotelConfig` shape-checks `values`, `updatedBy`, and `name`,
  then writes every entry as sent.** In the in-memory store, `values`
  must be an object (`services/admin/src/store.ts:478-480`), `updatedBy`
  must be a non-blank string (`:481`), `name` must be non-blank
  (`:483-487`, through `requiredString` at `:106-111`), and then every
  entry is stored exactly as sent (`:488-492`). The Postgres store
  repeats the same checks and additionally refuses a
  `retentionFloorDays` that is not a non-negative integer
  (`services/admin/src/pgstore.ts:500-537`, `:538-553`), so the two
  stores already disagree on one key: the in-memory store accepts a
  fractional or negative floor that Postgres refuses.
- **A malformed `requiredGuestFields` write is stored silently.** The
  key is seeded as a one-entry array (`services/admin/src/store.ts:166`,
  `services/admin/src/pgstore.ts:50`) and the deployment set declares it
  an array with at least one entry (`deploy/config/schema.json:92-96`);
  the deployment apply writes it through `UpdateHotelConfig`
  (`script/apply-hotel-config.sh:81-112`, the call at `:115-116`). The
  Guests mandatory-field gate is specified to read the hotel's list
  (`FR-CUS-1`) while the Guests store still enforces a hard-coded
  `["fullName"]` baseline (`services/guests/src/store.ts:26-28`, used by
  `mandatoryFieldStatus` at `:35-38`), so a malformed write corrupts the
  configured value the gate is specified to read and tells no caller.
- **Every writer in the tree already sends a conforming value.** The
  onboarding wizard writes `name`
  (`app/src/views/OnboardingView.vue:744-747`) and `timezone`,
  `address`, `phone`, `email`, and `retentionFloorDays` (`:804-819`);
  `script/apply-hotel-config.sh` writes the deployment set through the
  same operation (`:81-112`, `:115-116`) after
  `script/validate-hotel-config.sh`
  has checked it against `deploy/config/schema.json` (24-hour `HH:MM`
  times `:45-61`, `requiredGuestFields` and `cancellationReasons` with
  one or more entries `:92-101`, retention floor minimum `:133-136`);
  and the existing config tests write `HH:MM` times
  (`services/admin/src/server.test.ts:191-272`, values at `:212-213`)
  and a free-text `cancellationWording` (`:214`). The table in part 5
  therefore admits every payload the tree sends.
- **The keys outside the table are written by the same apply path and
  must keep today's behaviour.** `propertyCode`, `currency`,
  `noshowRule`, `openBalanceCheckoutRule`, `chargeItems`,
  `taxAndFeeRules`, `restrictions`, `discounts`, `ratePlans`, and
  `roomTypes` travel through the same `values` object
  (`script/apply-hotel-config.sh:90-110`); none of them is a table key,
  so none may be refused or reshaped by this change.
- **Both refusal codes already exist.** `UNAUTHENTICATED` (401) and
  `VALIDATION_FAILED` (400) are in the contract enum and the status
  mapping (`contracts/errors/envelope.json:9`, `:16-25`), and Admin
  maps both (`services/admin/src/errors.ts:4-27`), so no new token and
  no enum or mapping edit is needed.
- **The config audit entries are derived from the stored rows.** Each
  `config.updated` entry is read back from a config record's
  `updatedBy`/`updatedAt` when the audit log is queried
  (`services/admin/src/store.ts:435-444`; the Postgres form at
  `services/admin/src/pgstore.ts:435`), so "nothing written" for a
  refused request also means no `config.updated` entry appears for it.
- **The desk already routes a 401 to the sign-in gate.** The shared
  client clears the session on any 401 and routes to sign-in
  (`app/src/api/client.ts:7-10`, `:168-183`), and the onboarding step
  maps `FORBIDDEN` and otherwise shows the plain request-failed
  sentence (`app/src/views/OnboardingView.vue:752-769`), so the
  ordering fix changes no desk screen, copy, route, or print rule.

The decided behaviour, in eight parts:

1. **Every session-guarded operation checks the session before it reads
   the body.** A `POST /v1/admin/<Operation>` other than `SignIn`
   resolves the session first — a missing token, an invalid, expired,
   revoked, or signed-out token, or a session whose user no longer
   exists — and only a resolved session lets the service read the
   body. The read, the 65 536-byte ceiling, the JSON object check, and
   the per-key rules then run in today's order. `SignIn` keeps today's
   order exactly, because it is the one operation with no session to
   check: its body is read and its fields validated as today.
2. **The unauthenticated answer is `UNAUTHENTICATED` (401), never a
   parse error.** An unauthenticated request with a malformed body
   answers exactly one envelope: code `UNAUTHENTICATED` (401) with
   today's existing sentence (`error.auth.missing_token` when the
   header is absent, the existing invalid, expired, revoked, idle, or
   orphan sentence otherwise), `details` as today, and a fresh
   `traceId`. No `VALIDATION_FAILED`, and none of the
   `error.transport.bad_json`, `body_not_object`, or `body_too_large`
   sentences. The payload is never read or parsed, so the caller cannot
   learn whether it was well formed, how large it was, or which field
   it named.
3. **For a session-guarded operation the order is 401, then 400, then
   403.** A request that is both unauthenticated and malformed answers
   401: the session refusal outranks every body and field refusal,
   including the 65 536-byte ceiling. An authenticated caller with a
   malformed body still answers 400 in today's wording, and the role
   refusal `FORBIDDEN` (403) is reached only when the body is well
   formed — the role check stays where it is, inside the store, after
   the body read, so 400 precedes 403. Moving the role check ahead of
   the parse is not part of this change.
4. **Route matching does not move.** `GET /healthz`, the
   `POST /v1/admin/<Operation>` match, and the unknown-path 404 stay
   before the session check and read no body, so an unknown path
   answers today's 404 with or without a token. This change moves only
   the body read.
5. **An `UpdateHotelConfig` value is checked against one per-key table
   before anything is written.** A present key in the table must carry
   its declared shape; a key outside the table keeps today's behaviour
   exactly, written as sent. The rules below are derived from the keys
   the Admin service already serves and the payloads the tree already
   sends, so no legitimate hotel setting is refused (the over-strict
   shape risk is R-19):
   - `name` — non-empty text after trimming. Today's rule, unchanged;
     the refusal keeps `error.validation.field_required`.
   - `timezone` — non-empty text after trimming. Refusal:
     `error.validation.config_text` ("{field} must be non-empty
     text.").
   - `standardCheckinTime` — text matching
     `^([01][0-9]|2[0-3]):[0-5][0-9]$` (24-hour `HH:MM`). Refusal:
     `error.validation.config_time` ("{field} must be a 24-hour HH:MM
     time.").
   - `standardCheckoutTime` — the same rule and the same sentence.
   - `requiredGuestFields` — an array with at least one entry; every
     entry is text that is non-empty after trimming; no two entries are
     equal after trimming. Refusal:
     `error.validation.config_required_fields` ("{field} must list at
     least one guest field, each a non-empty entry, without
     duplicates.").
   - `cancellationReasons` — an array whose every entry is text that is
     non-empty after trimming; the empty array is allowed, because the
     Admin seed already serves `[]`
     (`services/admin/src/store.ts:167`) and a hotel may keep no reason
     list, while the deployment set's one-or-more floor stays the
     installer's check. Refusal: `error.validation.config_list`
     ("{field} must be a list of non-empty text entries.").
   - `retentionFloorDays` — a whole number at or above 0. The refusal
     reuses `error.validation.retention_floor`
     ("retentionFloorDays must be a non-negative integer."), which the
     Postgres store already raises. The deployment set's 30-day floor
     stays the installer's check, so a lower floor written directly
     through the API is not refused by this change.
   - `cancellationWording` — text; the empty string is allowed.
     Refusal: `error.validation.config_optional_text` ("{field} must be
     text.").
   - `address`, `phone`, `email` — text each; the empty string is
     allowed. The same `error.validation.config_optional_text`
     sentence.
6. **One refusal per write, naming the key, and nothing is written.**
   Every present table key is checked before the first write, and the
   first offending key answers exactly one envelope: HTTP 400
   `VALIDATION_FAILED` with `details` `{"field": <key>}`, that key's
   sentence, and a fresh `traceId`. Nothing is written for the refused
   request — not the offending key, and not a valid key sent in the
   same request — and no `config.updated` entry appears for it. A
   `values` that is not an object and a missing or blank `updatedBy`
   keep their existing refusals and their first place ahead of the
   per-key checks (`error.validation.values_object`, and
   `error.validation.field_required` naming `updatedBy`), and a blank
   `name` keeps its existing refusal in the order it has today.
7. **The stores agree, and a valid write is exactly today's.** The one
   per-key check runs before the write in both stores, or in one helper
   both call, so the in-memory store and the Postgres store refuse the
   same values and the Postgres `retentionFloorDays` rule stops being
   the odd one out. Every value that satisfies the table is stored and
   read back through `GetHotelConfig` exactly as today — a text key
   keeps its text, a list key keeps its entries in order, a whole
   number key keeps its number — and is recorded on the audit trail
   with the caller's `updatedBy` and time; no key in the table is
   trimmed, normalised, coerced, or dropped beyond what the store does
   today. An absent key is untouched, and a key outside the table is
   written as sent.
8. **A5 reuses the module bearer helper, with no caller-visible
   effect.** Admin reads the token through the shared
   `extractBearer` helper (`services/guests/src/auth.ts:8-15`) instead
   of its own regex (`services/admin/src/server.ts:83-90`), so the
   service parses the header by the one rule the other Node services
   use. The answer does not move: a missing, blank, or non-`Bearer`
   header still yields the missing-token 401, a present token is
   checked against the store exactly as today, and no response field,
   code, sentence, or status changes. No new code token, no desk
   change, no migration: both codes already exist, no enum or
   status-mapping edit, no new control, route, label, desk state, or
   print rule is introduced, and the five new sentences are Admin
   service messages added to the canonical English and Vietnamese
   catalogues and the runtime mirror by the implementation PR.

A refused write writes nothing: the session and body refusals in parts
2 and 3 are decided before the body is read or parsed, and every per-key
refusal in parts 5 and 6 is raised before the first config entry is
stored, so a refused `UpdateHotelConfig` leaves every stored value
untouched and adds no `config.updated` entry. On the desk the two
refusals are invisible as new copy: a 401 clears the session and routes
to the sign-in gate, and an unexpected config refusal reads as the
existing plain request-failed sentence, because the screen switches on
the envelope code, never on the sentence text.

### 34.2 Explicit no-change statements

- `FR-ADM-1`..`FR-ADM-5` and `FR-CUS-1`..`FR-CUS-3` keep their
  capability wording and their rows: the ordering rule, the per-key
  table, and the helper reuse are preconditions on existing operations,
  not a new capability, field, screen, or report. The capability count
  in section 4 stands at 40.
- Response shapes are unchanged. `GetHotelConfig` keeps its
  `schemaVersion` and `values`, `UpdateHotelConfig` keeps the same
  answer, and every other operation keeps its fields and their order;
  only refusals are added, and no field is added, renamed, or removed.
- `SignIn` is unchanged in both directions: an unauthenticated sign-in
  with a malformed body still answers 400 `VALIDATION_FAILED` with the
  transport sentence, a well-formed sign-in answers as today, and the
  5-failure lockout and its `IDENTITY_LOCKED` refusal (`BR-42`) keep
  their behaviour.
- The existing refusals keep their code, status, `details` field, and
  sentence: `values` not an object
  (`services/admin/src/store.ts:478-480`), a missing or blank
  `updatedBy` (`:481`), a blank `name` (`:483-487`), the front-desk
  `FORBIDDEN` (`:475-477`), and the Postgres retention floor rule
  (`services/admin/src/pgstore.ts:538-553`) are untouched apart from
  the retention rule now also holding in the in-memory store — the
  same sentence, the same `details.field`.
- Every key outside the table keeps today's behaviour exactly: the
  deployment-set keys (`propertyCode`, `currency`, `noshowRule`,
  `openBalanceCheckoutRule`, `chargeItems`, `taxAndFeeRules`,
  `restrictions`, `discounts`, `ratePlans`, `roomTypes`) are still
  written as sent, so `script/apply-hotel-config.sh` keeps applying
  the same set.
- No error code, status, or contract enum value is added:
  `UNAUTHENTICATED` and `VALIDATION_FAILED` are already enumerated and
  mapped (`contracts/errors/envelope.json:9`, `:16-25`), and
  `script/contract-check.sh` stays green with no new token.
- No data model change: the `admin.hotel_profile` columns and the
  `admin.hotel_config_values` rows keep their shape, no migration,
  backfill, or repair exists, and no stored value is re-validated or
  rewritten by a read.
- No route, header, or transport change: `GET /healthz`, the POST route
  match, the unknown-path 404, the 65 536-byte ceiling, the parse and
  ceiling sentences, the code enum and its status mapping, and the four
  finite server bounds (`services/admin/src/server.ts:112-115`) stay as
  they are.
- The existing NFRs keep their wording and targets: `NFR-PERF-1` (the
  session check is the same store lookup today's post-parse path
  already performs, and an unauthenticated request now saves the parse
  work), `NFR-I18N-1` (the five new sentences resolve through the
  catalogue in both locales with matching placeholders),
  `NFR-AUD-1` (a refused write records nothing; a committed write
  keeps the acting `updatedBy`), `NFR-SEC-1`/`NFR-SEC-2` (roles and
  sessions unchanged; the session check now precedes the parse),
  `NFR-AVL-1` (the check is on-premise), `NFR-TZ-1` (no timestamp form
  changes), `NFR-CON-1`/`NFR-CON-2` (no new concurrent write path),
  and `NFR-BND-1`..`NFR-BND-3` (the ceiling and the finite server
  bounds apply to every request that reaches the body read; an
  unauthenticated session-guarded request is refused 401 first and
  never reaches the read, and `SignIn` keeps the ceiling) are
  unaffected by a refusal that writes nothing.
- `BR-35`..`BR-43` keep their wording; the new rule is `BR-64`
  (`docs/requirements/business-rules.md` section 8).
- No reader-visible surface changes: no route, layout, component,
  design token, desk state, label, or print rule moves, so no UI
  contract section applies and no `docs/README.md` product row flips.

### 34.3 Behaviour-scoped functional requirements

Ids use the `CFG` (Admin config) namespace, continuing the slice-scoped
pattern of sections 10 through 33; `ADM` stays the administration
capability namespace. They constrain Admin's request ordering and its one
config write, and each maps to accepted done-conditions in
`AC-CFG-1`..`AC-CFG-5`.

FR-CFG-1 — A session-guarded Admin operation checks the session before it
reads the body.
Given a `POST /v1/admin/<Operation>` other than `SignIn`; when it
arrives with no `Authorization` header, or with an invalid, expired,
revoked, or signed-out token, or with a session whose user no longer
exists, and a body that is invalid JSON, not a JSON object, or above
65 536 bytes; then the answer is exactly one HTTP 401 carrying the
shared envelope with `code` equal to `UNAUTHENTICATED`, the matching
existing `error.auth.*` sentence, `details` as today, and a fresh
`traceId`; no `VALIDATION_FAILED` and none of the
`error.transport.bad_json`, `body_not_object`, or `body_too_large`
sentences come back, and the payload is never read or parsed, so its
size, shape, and fields stay unobservable. Given a well-formed body and
no session; then today's 401 answers. Given a resolved session and a
malformed body; then today's HTTP 400 `VALIDATION_FAILED` answers with
the existing transport sentence and nothing is written. Given a
front-desk caller with a well-formed body; then the answer is
`FORBIDDEN` (403), so the observed order is 401 before 400 and 400
before 403. Given `SignIn`; then today's order holds in both directions
— an unauthenticated sign-in with a malformed body still answers 400,
and a well-formed sign-in answers as today, with the lockout unchanged.
Given `GET /healthz`, an unknown path, or a request the route match
does not accept; then the answers are unchanged with or without a token,
and route matching reads no body.
Traces to: `AC-CFG-1`, `AC-CFG-2`; FR-ADM-1, FR-ADM-2; FR-DSP-3;
NFR-SEC-2; NFR-BND-1; `BR-64`.

FR-CFG-2 — A config value that breaks its key's declared shape is
refused naming the key, and the whole write is refused.
Given an authenticated `UpdateHotelConfig`; when a present value breaks
its key's rule — a blank `timezone`, a `standardCheckinTime` or
`standardCheckoutTime` that is not a 24-hour `HH:MM` time, a
`requiredGuestFields` that is not an array, an empty array, holds an
empty entry, or holds two equal entries, a `cancellationReasons` with a
non-text entry or an empty entry, a `retentionFloorDays` that is
fractional or negative, or a `cancellationWording`, `address`, `phone`,
or `email` that is not text; then the whole write is refused with
exactly one HTTP 400 carrying the shared envelope with `code` equal to
`VALIDATION_FAILED`, `details` `{"field": <the offending key>}`, that
key's plain sentence, and a fresh `traceId`. Given such a refusal; then
no key of that request is stored — the offending key and any valid key
sent beside it stay at their stored values — and no `config.updated`
entry appears for the request. Given a `values` that is not an object,
or a missing or blank `updatedBy`; then the existing refusal and its
first place ahead of the per-key checks hold. Given a key outside the
table; then it is written as sent exactly as today.
Traces to: `AC-CFG-3`; FR-ADM-1, FR-ADM-4, FR-CUS-1, FR-CUS-2,
FR-RES-3; NFR-AUD-1; NFR-I18N-1; `BR-64`.

FR-CFG-3 — A config write that satisfies the table behaves exactly as
today, in both stores.
Given an authenticated `UpdateHotelConfig`; when every present value
satisfies its key's rule, or the value sits at a boundary the rule
admits — a one-entry `requiredGuestFields`, a `00:00` or `23:59` time,
`0` retention days, an empty `cancellationReasons` array, an empty
`cancellationWording`/`address`/`phone`/`email` string; then the write
answers exactly as today: every value is stored as sent,
`GetHotelConfig` reads it back unchanged, and the `config.updated`
audit entries appear with the caller's `updatedBy` and time. Given the
same request against the in-memory store and against the Postgres
store; then both answer the same, including for a value each rule
refuses. Given an absent key; then it is untouched, and given a key
outside the table; then it is written as sent. Given the knowledge that
the bearer token is read through the shared module helper; then no
answer, field, sentence, or status changes because of it.
Traces to: `AC-CFG-4`, `AC-CFG-5`; FR-ADM-1, FR-ADM-4; NFR-AUD-1;
`BR-64`.

### 34.4 Non-functional requirements delta: no-change statement

No new NFR is added and no existing NFR changes. The NFRs above hold as
written for this change:

- Security and access (`NFR-SEC-1`, `NFR-SEC-2` hold): no role, reach,
  or session behaviour changes. The session check moves ahead of the
  body read, so an unauthenticated caller is answered before any parse
  work runs; the missing-token, invalid, expired, revoked, idle, and
  orphan sentences, the 5-failure lockout, and the 15-minute idle
  sign-out stay exactly as today.
- Request bounds (`NFR-BND-1`, `NFR-BND-2`, `NFR-BND-3` hold): the
  ceiling of 65 536 bytes, the parse and ceiling sentences, the refusal
  while the body is read, and the four finite server bounds are
  unchanged. The ceiling now applies to every request that reaches the
  body read: a session-guarded request with no session is refused 401
  before the read, and `SignIn` — the one body-carrying operation with
  no session — keeps the ceiling exactly as today.
- Audit (`NFR-AUD-1` holds): a refused config write records nothing and
  leaves no `config.updated` entry; a committed write keeps the acting
  `updatedBy` and its time exactly as today.
- Desk response (`NFR-PERF-1` holds): no desk action gains a round
  trip, a scan, or a poll. The session check is the same store lookup
  today's path already performs after the parse, and an unauthenticated
  request now skips the parse it used to pay for.
- Internationalisation (`NFR-I18N-1` holds): the five new Admin
  sentences (`error.validation.config_text`, `config_time`,
  `config_required_fields`, `config_list`, and `config_optional_text`)
  resolve through the catalogue in both locales with matching
  placeholders, no sentence renders an envelope code, status number, or
  stack trace, and `script/catalogue-coverage-check.sh` stays green.
- Availability (`NFR-AVL-1` holds): every refusal is decided inside the
  service on-premise, so no desk step gains a dependency or waits on
  anything outside the host.
- Time and locale (`NFR-TZ-1`, `BR-43` hold): the config write carries
  the same values in the same forms; a `standardCheckinTime` stays a
  `HH:MM` text, and no timestamp form or display rule changes.
- Concurrency and safety (`NFR-CON-1`, `NFR-CON-2` hold): no new
  concurrent write path appears. The per-key checks are bounded
  inspections of one `values` object before the first write, and two
  simultaneous config writes stay two writes as today.
- Print (`NFR-DSK-2` holds): no print document changes, because the
  ordering fix and the shape refusals touch no stored value a document
  reads.

The five sentences and the per-key shapes are fixed rules in code, not
per-hotel configuration: the fixed/configurable split in
`docs/requirements/business-rules.md` section 9 records the request
ordering and the config write shapes as fixed, so no owner setting,
deployment file, or environment variable carries them.

### 34.5 Traceability handoff for `qa-lead`

Each row traces to `AC-CFG-1`..`AC-CFG-5` and to this section's three
FRs. Guards that exist are cited `file:line` against the tree this
requirement was written on (`cba3d16`, the parent PR head); where no
guard exists yet, the row names the missing guard explicitly and the
implementation PR creates it, for `qa-lead` to re-pin at the merged
head.

| Item | Guard (on disk today; a row marked missing is created by the implementation PR) | Handoff note for `qa-lead` |
|---|---|---|
| FR-CFG-1 unauthenticated malformed body answers 401, never a parse error | `services/admin/src/server.test.ts:105-111` (well-formed `{}`, no token, `GetHotelConfig` → 401), `services/admin/src/bodyBound.test.ts:13-18` (the ceiling guards drive `SignIn`), `:33-47` (the `countingStore` proxy that proves a refused request reached no operation) | Missing guard: a raw malformed JSON body, a non-object body, and a 65 537-byte body sent with no `Authorization` header to `UpdateHotelConfig` each answer 401 `UNAUTHENTICATED` with the `error.auth.missing_token` sentence and none of the three transport sentences; the invalid-token variant answers the existing invalid-session sentence; the store operation is never called (the `countingStore` pattern). The shared `request` helper JSON-stringifies its body (`server.test.ts:8-24`), so the guard needs a raw-string form |
| FR-CFG-1 authenticated malformed body still 400; 400 precedes 403; `SignIn` unchanged | `services/admin/src/server.test.ts:146-186` (owner save, blank-`name` 400 at `:169-177`, front-desk 403 at `:179-186`), `:84-102` (`SignIn` lockout), `services/admin/src/bodyBound.test.ts` (ceiling on `SignIn`) | Missing guards: an authenticated malformed body answers today's 400 with the existing transport sentence and no config change; a front-desk caller with a well-formed body still gets 403 while a front-desk caller without a session gets 401 first; an unauthenticated `SignIn` with a malformed body still answers 400; the well-formed no-token 401 on `UpdateHotelConfig` |
| FR-CFG-2 per-key shape refusals | `services/admin/src/server.test.ts:169-177` (blank `name` → 400 `VALIDATION_FAILED`), `services/admin/src/pgstore.ts:538-553` (the retention rule, no direct test) | Missing guards: one case per rule — `timezone` blank; `standardCheckinTime`/`standardCheckoutTime` not `HH:MM` (for example `24:00`, `8:00`, `0800`, a number); `requiredGuestFields` as a string in place of the array, an empty array, an empty entry, a whitespace-only entry, and two equal entries (the audit's A3 case first); `cancellationReasons` with a number entry and with an empty entry; `retentionFloorDays` fractional, negative, and a text number; `cancellationWording`/`address`/`phone`/`email` non-text — each asserting 400, `details.field` equal to the key, the key's sentence, and a non-empty `traceId` |
| FR-CFG-2 whole write refused; stored values and audit unchanged | `services/admin/src/server.test.ts:146-186`, `:191-272`; `services/admin/src/pgstore.test.ts:31-56` (config read/update round trip), `:103-108` (a `config.updated` audit entry) | Missing guards: a request that sends a valid key beside an offending key stores neither and changes no stored value; `GetHotelConfig` and `QueryAuditLog` are unchanged after the refusal, with no `config.updated` entry for that request; `values` not an object and a blank `updatedBy` keep their existing refusals and their order ahead of the per-key checks |
| FR-CFG-3 valid writes, boundaries, and store parity | `services/admin/src/server.test.ts:146-186`, `:191-272` (times and cancellation wording stored and read back), `services/admin/contract-tests/UpdateHotelConfig.json` (happy path), `services/admin/contract-tests/GetHotelConfig.json` | Missing guards: the accepted boundary values — a one-entry `requiredGuestFields`, `00:00` and `23:59` times, `0` retention days, an empty `cancellationReasons` array, empty profile text — stored and read back as sent; a key outside the table written as sent; one Postgres parity case (skipped unless `TEST_PG_URL`/`DATABASE_URL` is set, as `pgstore.test.ts:30` skips today) proving the two stores refuse the same value and store the same accepted value |
| New catalogue sentences | `services/admin/src/messages.test.ts:16-50` (byte-identical sample list, including `error.validation.values_object` and `error.validation.retention_floor` at `:48-49`), the catalogue at `services/admin/src/messages.en.json:23-34`, the runtime mirror at `messages/en.json` and `messages/vi.json` | Missing: one sample assertion per new key — `error.validation.config_text`, `config_time`, `config_required_fields`, `config_list`, and `config_optional_text` — with the key placeholder rendered; `script/catalogue-coverage-check.sh` stays green and the five keys exist in both locales and the mirror |
| Contract surface | `script/contract-check.sh` over `contracts/http/UpdateHotelConfig.json:31-35` (the error list already carries `UNAUTHENTICATED`, `FORBIDDEN`, and `VALIDATION_FAILED`), `services/admin/contract-tests/UpdateHotelConfig.json` | `VALIDATION_FAILED` is already enumerated; the `architect` adds the per-key refusal line and the ordering note to the contract file if it chooses to, and the contract guard stays green with no code token added |
| Ordering does not move route matching or the transport bounds | `services/admin/src/server.test.ts:44-59` (health, unknown path 404), `services/admin/src/bodyBound.test.ts:10-18` (the ceiling constant, the boundary body, the too-large sentence), `:106-144` (over-limit refusal, the 65 536/65 537 boundary pair, the declared content-length refusal), `services/admin/src/errors.test.ts:30-35`, `:44-49` (status mapping and enum both directions) | Must stay green unchanged with no assertion edit: `GET /healthz` and an unknown path answer with or without a token, the 65 536/65 537 boundary pair still refuses an over-limit `SignIn`, `METHOD_NOT_ALLOWED` and the internal-error mapping are untouched, and no enum value is added |
| No desk change | `app/src/api/client.ts:7-10`, `:168-183` (the 401 clears the session and routes to sign-in), `app/src/views/OnboardingView.vue:752-769` (`FORBIDDEN` sentence, otherwise the plain request-failed sentence), `app/src/views/OnboardingView.test.ts`, `app/src/views/AdminView.test.ts` | Must stay green unchanged: a 401 from any admin call still lands on the sign-in gate, an unexpected config refusal still reads as the plain request-failed sentence, and no screen, label, route, desk state, or print rule changes — so no UI-contract section applies |

Per-flow implementation diagram (T2). The architecture-side view is the
Admin service design's flowcharts and error mapping
(`docs/architecture/services/admin.md` sections 2, 4, and 6, refreshed by
the implementation PR); this is the requirements-side view of the same
flows, citing the code edges this section was written against:

```mermaid
flowchart TD
    A[POST /v1/admin/Operation: route match  server.ts:135] --> B{Path and method match}
    B -- no --> Z1[404 NOT_FOUND, error.transport.unknown_path  server.ts:136-143]
    B -- yes --> C{Operation is SignIn}
    C -- yes --> D[readBody: ceiling, JSON parse, object check  server.ts:144, :24-76]
    D -- refused --> D1[400 VALIDATION_FAILED, transport sentence  server.ts:15-17, :61-70]
    D -- read --> D2[store.signIn  server.ts:146-150]
    C -- no --> E{Bearer token present  extractBearer, shared helper  server.ts:151}
    E -- no --> N1[401 UNAUTHENTICATED, error.auth.missing_token  server.ts:152-154]
    E -- yes --> F[store.authenticate token  server.ts:155]
    F -- refused --> N2[401 UNAUTHENTICATED, existing error.auth.* sentence]
    F -- resolved --> G[readBody now runs, body read after the session check  new order]
    G -- refused --> G1[400 VALIDATION_FAILED, existing transport sentence]
    G -- read --> H{Operation}
    H -- UpdateHotelConfig --> I{Caller role front-desk  store.ts:475-477}
    I -- yes --> I1[403 FORBIDDEN, error.forbidden.config_change]
    I -- no --> J{values an object, updatedBy non-blank, name non-blank  store.ts:478-487}
    J -- no --> J1[400 VALIDATION_FAILED, values_object or field_required]
    J -- yes --> K{Every present table key inside its declared shape  new check before the first write}
    K -- no --> K1[400 VALIDATION_FAILED, details.field is the key, the key's sentence  new]
    K1 --> K2[Nothing written: no key of that request, no config.updated entry  store.ts:435-444]
    K -- yes --> L[Store every entry as sent  store.ts:488-492, pgstore.ts:512-533]
    L --> M[200 schemaVersion and values; config.updated entries with updatedBy  store.ts:435-444]
    H -- GetHotelConfig --> O[200 today's snapshot  server.ts:157-160]
```

Failure/rollback path: every refusal is decided before the first config
write, so a refused request leaves every stored value untouched, adds no
`config.updated` entry, and leaves the audit trail and the desk's config
reads exactly as they were; a 401 never reads the body, so no parse work
or transport work runs for a caller who is not signed in. The whole
change reverts with the single implementation PR — the moved body read,
the per-key check, the five sentences, and the guards disappear
together — and every request the service accepted before is accepted
again, with `SignIn` and the authenticated paths never having changed. No
migration, backfill, or data repair is needed in either direction,
because no stored value is rewritten.

### 34.6 Explicitly not specified here (plus gate dependencies)

- Implementation — the moved body read, the shared bearer helper, the
  per-key check, the five catalogue sentences, and the guards — is the
  downstream `dev` PR for #639, not this section.
- Acceptance criteria and the recorded risk are `product-owner` work
  (`AC-CFG-1`..`AC-CFG-5`, D-38, R-19); the LLD delta, the Admin
  service-design flowcharts and error-mapping rows, the
  `UpdateHotelConfig` error list, and the error-handling section 1.5
  note are `architect` work (LLD section 33); the guard mapping and
  traceability completion above are `qa-lead` work (traceability matrix
  section 26); the rollback note is `release-manager` work.
  `spec-reviewer` gates the set.
- Out of scope: a full config schema engine or validation of any key
  outside the table; the fail-closed secret change (a separate issue);
  lockout persistence (recorded in the audit, no issue filed); moving
  the role check ahead of the body read; changing `SignIn`'s order;
  normalising, trimming, or migrating stored config values; any desk
  change; and the other audit findings.
- No UI contract section applies: no reader-visible desk change ships,
  because the shared client already routes a 401 to the sign-in gate
  and the onboarding step already shows the plain request-failed
  sentence for an unexpected refusal.
- No implementation PR opens until `SPEC-GATE PASS` on #639.

<!-- ao-role: business-analyst -->
Role: business-analyst · AO session hotel-mgmt-1163

## 35. The audit actor comes from the session, never from the request (Refs #643)

Requirements delta for the #643 change (audit finding C6): every write
path in Stay, Guests, Rooms, Reservations, and Billing persists the
`actor` string the request body carried, so each outbox event, change
row, and state-history row attributes the change to a name the caller
chose — the attribution `NFR-AUD-1` promises (section 2) is decided by
the caller. Admin resolves the caller from the token and records that
identity on its account writes, but its config write still records the
request's `updatedBy`. One provenance rule — the recorded actor is the
authenticated session, and the request string is never authoritative —
applies to every write across Node, Go, and Billing, while every write's
answer, stored business effect, and contract shape stay as today.

The scope decision, the counted done-conditions, and the recorded risk
are `product-owner` work: `docs/product/acceptance-criteria.md`
[section 27](../product/acceptance-criteria.md) (`AC-SEC-1`..`AC-SEC-5`),
D-39 in `docs/project/decision-log.md`
[the decision log](../project/decision-log.md), and R-20 in
`docs/project/risk-register.md` [the risk register](../project/risk-register.md).
The actor-resolution seams on the write path for Node, Go, and Billing,
the LLD delta, and the refreshed audit lines of the service designs are
`architect` work (LLD [section 34](../architecture/lld.md), the sibling
section this change set adds, plus `docs/architecture/services/*.md`,
refreshed by the implementation PR per maintain-with-code); guard
traceability is the `qa-lead` handoff
(`docs/testing/traceability-matrix.md`
[section 27](../testing/traceability-matrix.md), the sibling section this
change set adds); the release note and the rollback pointer are the
`release-manager` handoff. This section words the requirements half: the
decision (35.1), the explicit no-change statements (35.2), the
behaviour-scoped FRs (35.3), the NFR no-change statement (35.4), the
traceability handoff with its per-flow diagram (35.5), and the gate
dependencies plus the out-of-scope list (35.6). No `docs/README.md` row
flips: both requirements files this change touches are already `active`,
and the index rows gain the section and rule references only.

The change is tier T2 as `product-owner` recorded: only the recorded
actor value moves; no new subsystem, dependency edge, data model,
lifecycle state, endpoint, or code token appears; and no reader-visible
desk change ships.

### 35.1 Decision: record the authenticated session as the actor, and demote the request string to an annotation

As-built trace at this spec head (pre-change), read-only — the lab
reproduction of finding C6 belongs in the implementation PR body or an
issue comment, per the issue's scope. The pins below are the state this
requirement was written against and are refreshed at the merged head by
`qa-lead`.

- **The Node identity helper checks presence only, and its comment
  promises a fallback nothing implements.** `extractBearer` returns the
  token and nothing else (`services/stay/src/auth.ts:8-15`, copied in
  `services/guests/src/auth.ts:8-15` and
  `services/rooms/src/auth.ts:8-15`), while the comment above it
  (`:3-7`) says the token "travels through as the audit actor fallback".
  Stay hands the token to `checkOut` only, for the Reservations forward
  (`services/stay/src/server.ts:184`, into
  `services/stay/src/store.ts:286`), where it feeds the completion call
  (`store.ts:299`, `:323`, `:204`) and never the recorded actor; `checkIn`
  (`server.ts:167`), `moveRoom` (`:189`), and `recordActualTimes`
  (`:197`) receive the raw body, and Guests and Rooms check presence and
  pass no token on (`services/guests/src/server.ts:130`,
  `services/rooms/src/server.ts:130`).
- **Every Node store requires the body actor and persists it as the
  audit actor.** Stay `services/stay/src/store.ts:216` (CheckIn),
  `:294` (CheckOut), `:335` (MoveRoom), `:383` (RecordActualTimes), with
  the value written into the outbox payload at `:240`, `:318`, `:370`,
  `:401`, and the same shape in the Postgres store
  (`services/stay/src/pgstore.ts:79`/`:112`, `:184`/`:221`, `:247`,
  `:341`, with the move row's `created_by` at `:303-305`). Guests
  `services/guests/src/store.ts:319`, outbox payload `:337`, Postgres
  `services/guests/src/pgstore.ts:68`. Rooms
  `services/rooms/src/store.ts:219` (UpsertRoomType), `:239`
  (UpsertRoom), `:268` (UpdateRoomState), `:375` (AssignRoom), `:413`
  (ReleaseRoom), `:438` (BlockRoom), `:477` (ReleaseBlock), with the
  state-history `createdBy` at `:506-507` and the outbox `created_by`
  at `:510-516`; the Postgres store repeats every site
  (`services/rooms/src/pgstore.ts:140`, `:196`, `:269`, `:297-308`) and
  its outbox writer takes `createdBy` as a parameter (`:56-66`).
- **Reservations holds the raw header but forwards it only to reads.**
  The authed wrapper already has the caller's `Authorization` value in
  hand (`services/reservations/internal/handler/handler.go:140-158`)
  and passes it to the pricing and stay-restriction reads; each write
  reads `body["actor"]` instead: `:176` (Create), `:238` (CheckIn),
  `:256` (CheckOut, required), `:290` (Modify), `:323` (Cancel), `:342`
  (MarkNoShow). That value becomes the change row's `created_by` and
  the outbox actor in both stores
  (`services/reservations/internal/store/postgres.go:197`, `:210`,
  `:255`, `:267`, `:342-384`, `:402-456`, `:571`, `:606`, `:622`,
  `:627`, `:647-720`, `:739-797`;
  `services/reservations/internal/store/store.go:142-143`, `:245`,
  `:361`, `:427-451`, `:484-492`, `:528-536`).
- **Billing drops the token at the gate and turns a non-string actor
  into the empty string.** `requireToken`
  (`services/billing/src/main/java/com/hotel/billing/web/BillingController.java:117-121`)
  answers the 401 and nothing else; `actor`
  (`BillingController.java:39-42`) maps anything that is not a string
  to `""`, and every adapter passes it as the service actor after the
  token check (`:128`, `:136`, `:144`, `:151`, `:165`, `:172`, `:179`,
  `:188`, `:197`). `BillingService.actorOf`
  (`service/BillingService.java:110-115`) refuses a blank value naming
  `actor`, and the stored values are that string
  (`repo/BillingRepository.java:65-71`, `:100-111`, `:135-137`,
  `:143-145`, `:154-160`, `:176-191`).
- **Admin resolves the caller, but its config write still trusts the
  body.** `handleRequest` extracts the token
  (`services/admin/src/server.ts:157`), authenticates it (`:164`), and
  passes the resolved caller to every write; account writes record
  `caller.signinIdentity` (`src/store.ts:366-368`, `:403`, `:425`,
  `:466`). `UpdateHotelConfig` alone still records `input.updatedBy`
  (`src/store.ts:546-567`; `src/pgstore.ts:501-532`) and refuses a
  missing one (BR-64). The boot seed writes the server-side `boot`
  actor with no request (`src/store.ts:262-281`).
- **Every write contract requires the field today.** `actor` is
  required in the write requests (`contracts/http/CheckIn.json:13`,
  `contracts/http/UpsertGuest.json:13`,
  `contracts/http/CheckOutReservation.json:19`) and `updatedBy` in
  `contracts/http/UpdateHotelConfig.json:13`, so the field keeps its
  shape, its required flag, and its existing refusals and no caller
  breaks. Two description strings claim the body value is what gets
  recorded (`contracts/http/CheckOutReservation.json:22`,
  `contracts/http/UpdateHotelConfig.json:20`); both are corrected to
  describe the session actor, with no shape change.
- **The audit columns and outbox payloads are text and JSON, so no
  migration is needed.** The outbox tables carry `created_by TEXT` and
  a JSONB `payload` (`services/stay/migrations/001_boot.sql:9-16`,
  `services/billing/src/main/resources/db/migration/V1__boot.sql:9-16`),
  and every audit column the writes above touch is `TEXT`
  (`services/stay/migrations/002_schema.sql:31-33`,
  `services/billing/src/main/resources/db/migration/V2__schema.sql:23-25`),
  so the session token fits the stored form the request string used.
- **No consumer reads the payload `actor` as a display value.**
  Reporting exposes no raw payload, no desk surface renders one
  (`app/src/views/PrintView.vue:1030`, `:1122`, `:1159` send a value
  and display none), and Admin's audit view reads only Admin's own
  tables (`services/admin/src/store.ts:512-518`). The desk sends its
  `displayName` (`PrintView.vue:1030`), which is why a disagreement is
  demoted rather than refused.

The decided behaviour, in six parts:

1. **The recorded actor is the session, never the request.** Every
   write that persists an actor with its timestamp records the session
   the request authenticated, and no write path reads `actor` (or
   Admin's `updatedBy`) from the body for the recorded value. The
   request-supplied name may appear only as the annotation part 3
   allows.
2. **The value is the resolved identity where the service resolves
   one, otherwise the session token.** Admin verifies the token into a
   caller, so its writes record that caller's `signinIdentity`. Stay,
   Guests, Rooms, Reservations, and Billing authenticate presence only,
   so they record the session token the request presented — the value
   after the `Bearer ` prefix, trimmed — so one session records one
   identical string in every service, and a Stay close and the
   Reservations completion it forwards agree. Resolving that token to a
   human identity on those five services is the identity-hardening
   slice, not this change: here the source is fixed, and the resolved
   value replaces the token at the same seam when that slice lands.
3. **The request field is demoted, never refused.** `actor` and
   `updatedBy` keep their contract shape, their required flag, and
   their existing validation refusals, and their value is never the
   recorded actor. Where the write emits a JSON outbox payload, a
   request value that differs from the session actor is preserved
   additively as `requestActor` in that payload; when it equals the
   session actor or is blank, no key is added, so an honest caller's
   payloads stay exactly as today. Where the write records only a
   column — change rows, state history, Admin audit rows — the request
   value is dropped and the row shape is unchanged, with no migration
   and no backfill. A disagreement never refuses: every desk call the
   tree makes today keeps its status, its stored effect, and its
   response, because the desk still sends its display name and the
   desk UI's actor field is out of scope.
4. **No session, no request actor.** Every `/v1/*` write already
   refuses a missing token with `UNAUTHENTICATED` (401) before it
   writes, so the actor never falls back to the body. The one write
   path with no request session is the Admin boot seed, which keeps its
   server-side `boot` actor. A provider-to-provider call carries the
   caller's own session: Stay's `CheckOut` forwards the desk token to
   `CheckOutReservation` (`services/stay/src/reservationsClient.ts:31-44`),
   so both the Stay rows and the Reservations rows record the same
   session token and the forwarded `actor` is an annotation only.
5. **Nothing else moves.** No new error code, catalogue key, desk
   state, control, route, print rule, contract shape, schema, table, or
   migration, and no reader-visible desk change. Token verification,
   HMAC, expiry, revocation, and role authorization are unchanged and
   are the named out-of-scope slice. The interim token value is bounded
   by the session's 15-minute idle lifetime and is never written to a
   log line.
6. **One seam per service, at the server that authenticates.** The
   server that authenticates the request hands the session to the
   store alongside the body; a store never treats the body `actor` as
   the recorded value for any operation, so the rule has one source
   per service rather than one per operation.

Named consequences, not decided here: the open-balance approval
provenance (`approvedBy` and `role` in `RecordOpenBalanceApproval`) is
a different recorded claim and keeps its own, already decided handling
(`AC-CKO-1` re-derives the approval server-side), so this change
touches only the actor column and payload field; making the request
`actor`/`updatedBy` optional or removing it once the desk stops sending
it, and the single cross-service actor value, arrive with the
identity-hardening slice and a later contract cleanup.

### 35.2 Explicit no-change statements

- `NFR-AUD-1` keeps its wording and target: every recorded change still
  carries the acting user and its timestamp, the trail is still not
  editable through normal use, the acceptance target stays "100% of
  sampled changes carry an unaltered actor and timestamp", and an
  on-screen audit log view is still Later. What this change fixes is
  the *source* of that actor, which the requirement left implied.
- `NFR-SEC-1` and `NFR-SEC-2` hold: no role, reach, or session
  behaviour changes. Token verification, HMAC, expiry, revocation, the
  5-failure lockout, and the 15-minute idle sign-out are untouched; the
  recorded token is not a second credential check and grants nothing.
- Response shapes and statuses are unchanged. No field is added,
  renamed, or removed in any answer, and the only stored addition is
  the `requestActor` payload key part 3 of 35.1 allows.
- The existing refusals keep their code, status, `details` field, and
  sentence: a missing or blank `actor` in the services that require it
  keeps its `VALIDATION_FAILED` (400) naming `actor` — the Node
  `requireString` rule (`services/stay/src/store.ts:47-52`), Billing's
  `actorOf` rule (`services/billing/src/main/java/com/hotel/billing/service/BillingService.java:110-115`),
  and `CheckOutReservation`'s `field_required`
  (`services/reservations/internal/handler/handler.go:256-259`) — so a
  body value that breaks a rule is still refused and still writes
  nothing. The Go handler adds no refusal for an absent `actor` on the
  five writes that accept one today.
- Every write contract keeps its shape: the field set, the `actor` and
  `updatedBy` types, and the required lists
  (`contracts/http/CheckIn.json:13`, `contracts/http/UpsertGuest.json:13`,
  `contracts/http/CheckOutReservation.json:19`,
  `contracts/http/UpdateHotelConfig.json:13`) are unchanged, and
  `script/contract-check.sh` stays green with no new code token. The
  two description strings that say the body value is recorded
  (`CheckOutReservation.json:22`, `UpdateHotelConfig.json:20`) are
  corrected to describe the session actor — the annotation in
  CheckOut and the drop in the config write; correcting that prose is
  `architect` work in the change set and changes no shape, refusal, or
  schema.
- Outbox payloads, change rows, state-history rows, and Admin audit
  rows keep their keys and columns; `requestActor` is the only
  addition, and no consumer read needs to change.
- No data model change: the audit columns are `TEXT` and the outbox
  payload is JSONB, so no migration, backfill, or repair exists and no
  stored actor is re-validated or rewritten by a read. Rows written
  before this change keep the value they recorded.
- No route, header, or transport change: the bearer check, the 65 536-byte
  body ceiling, the parse sentences, the error enum and its status
  mapping, and the finite server bounds stay as they are
  (`NFR-BND-1`..`NFR-BND-3`).
- No reader-visible surface changes: the desk sends `actor` exactly as
  today (`app/src/views/PrintView.vue:1030`, `:1122`, `:1159`) and
  renders no actor, so no route, layout, component, design token, desk
  state, label, or print rule moves and no UI contract section applies.
- `BR-35`..`BR-64` keep their wording; the new rule is `BR-65`
  (`docs/requirements/business-rules.md` section 8), and section 9
  records audit-actor provenance as fixed rather than per-hotel.
- The FR capability rows are unchanged: this is a precondition on
  existing operations, not a new capability, field, screen, or report,
  so the 40-capability count in section 4 stands.

### 35.3 Behaviour-scoped functional requirements

Ids use the `SEC` (session-provenance) namespace, continuing the
slice-scoped pattern of sections 10 through 34; `ADM`, `RES`, `FDK`,
`RMS`, and `BIL` stay the capability namespaces. They constrain what
every audited write records, and each maps to accepted done-conditions
in `AC-SEC-1`..`AC-SEC-5`.

FR-SEC-1 — Every audited write records the authenticated session as
the actor.
Given a request that presented a valid session; when a write through
Stay (`CheckIn`, `CheckOut`, `MoveRoom`, `RecordActualTimes`), Guests
(`UpsertGuest`), Rooms (`UpsertRoomType`, `UpsertRoom`,
`UpdateRoomState`, `AssignRoom`, `ReleaseRoom`, `BlockRoom`,
`ReleaseBlock`), Reservations (`CreateReservation`,
`CheckInReservation`, `CheckOutReservation`, `ModifyReservation`,
`CancelReservation`, `MarkNoShow`), or Billing (`GetFolioBalance`,
`PostCharge`, `RecordPayment`, `RecordOpenBalanceApproval`,
`RunDayClose`, `ProduceInvoice`, `ProduceReceipt`, `UpsertChargeItem`,
`UpsertTaxFeeRule`) commits; then every outbox event, change row, and
state-history row it writes records the session token the request
presented — the value after the `Bearer ` prefix, trimmed — as the
actor, and that value is read from the `Authorization` header the
server already authenticates with, never from the body. Given the Stay
`CheckOut` that completes its booking; then the Stay rows and the
forwarded `CheckOutReservation` rows record the same desk session
token. Given an operation that persists no audit row; then it is
unchanged.
Traces to: `AC-SEC-1`; FR-FDK-2, FR-FDK-3, FR-FDK-4, FR-RMS-1,
FR-RMS-2, FR-RMS-3, FR-RES-1, FR-RES-2, FR-GST-1, FR-BIL-1, FR-BIL-2,
FR-BIL-3, FR-BIL-5; NFR-AUD-1; NFR-SEC-2; `BR-65`.

FR-SEC-2 — A request actor that disagrees with the session is demoted
to an annotation, never refused and never authoritative.
Given a valid session for one staff member; when a write sends an
`actor` naming another person, or any other text; then the answer and
the stored business effect are exactly those of the same write carrying
the honest value, the recorded actor is the session token, the supplied
value never appears as the actor, and where the write emits a JSON
outbox payload it appears only as `requestActor`. Given a write whose
`actor` equals the session actor; then no `requestActor` key is added
and the payload is byte-for-byte today's. Given a write that carries no
`actor`, where the service accepts its absence; then likewise no key is
added. Given a write that records only a column; then
the supplied value is dropped and the row shape is unchanged. Given a
body `actor`/`updatedBy` that breaks its existing rule; then that
existing refusal keeps its code, field, and sentence and nothing is
written. Given any of these writes; then no refusal is added for the
disagreement itself.
Traces to: `AC-SEC-2`; NFR-AUD-1; NFR-SEC-2; `BR-65`.

FR-SEC-3 — The Admin config write records the resolved caller, never
the body's `updatedBy`.
Given an authenticated `UpdateHotelConfig` by an owner or manager; when
the write succeeds; then the `config.updated` audit rows and the stored
config/profile rows record the caller's `signinIdentity`, never the
body's `updatedBy`, while the body field stays required with its
existing refusal and every value that satisfies the per-key table is
stored, read back, and timed exactly as today. Given a body
`updatedBy` naming another person; then nothing changes but the dropped
annotation. Given a front-desk caller; then today's `FORBIDDEN` (403)
stands. Given the Admin boot seed; then it keeps its server-side
`boot` actor.
Traces to: `AC-SEC-3`, `AC-SEC-4`; FR-ADM-1, FR-ADM-4; NFR-AUD-1;
NFR-SEC-2; `BR-64`; `BR-65`.

FR-SEC-4 — No session means no request actor, and the recorded shapes
stay additive.
Given no `Authorization` header; when any `/v1/*` write is called; then
the answer is today's HTTP 401 `UNAUTHENTICATED` with the existing
sentence and nothing is written, so the actor never comes from the
body. Given a write with a valid session; then the session is the only
actor source, and a forwarded provider call carries the caller's own
session so the forwarded `actor` cannot override it. Given an existing
outbox payload, change row, state-history row, or Admin audit row; then
its keys and columns are unchanged and `requestActor` is the only
addition. Given the change ships; then no error code, catalogue key,
desk state, control, route, print rule, contract shape, schema, table,
migration, or backfill is added, and token verification, HMAC, expiry,
revocation, and role checks are unchanged.
Traces to: `AC-SEC-4`, `AC-SEC-5`; FR-DEP-1, FR-DEP-5; NFR-AUD-1;
NFR-SEC-2; `BR-65`.

### 35.4 Non-functional requirements delta: no-change statement

No new NFR is added and no existing NFR changes. The NFRs above hold as
written for this change:

- Audit (`NFR-AUD-1` holds): the same 100% target applies, and it now
  has a decided source — the authenticated session — so a caller can no
  longer choose the name the trail records. A refused write records
  nothing, and a committed write keeps its actor and its time exactly
  as today.
- Security and access (`NFR-SEC-1`, `NFR-SEC-2` hold): no role, reach,
  session, token-validation, lockout, or idle-sign-out rule changes.
  The token is still authenticated once, at the server seam, and the
  recorded value is a by-product of that check, not a new check.
- Desk response (`NFR-PERF-1` holds): no desk action gains a round
  trip, a scan, or a poll. The token is already in hand where the
  request is authenticated, so recording it adds no lookup.
- Internationalisation (`NFR-I18N-1` holds): no sentence is added or
  changed, so the catalogue, its locales, and the coverage check stay
  as they are.
- Availability (`NFR-AVL-1` holds): the value is derived inside the
  service on-premise; no desk step gains a dependency or waits on
  anything outside the host.
- Time and locale (`NFR-TZ-1` holds): no timestamp form, offset, or
  display rule changes.
- Concurrency and safety (`NFR-CON-1`, `NFR-CON-2` hold): no new
  concurrent write path appears, and the actor is computed from data
  the request already carries.
- Transport bounds (`NFR-BND-1`..`NFR-BND-3` hold): the body ceiling,
  the parse refusals, and the finite server bounds are unchanged; the
  token is read from the header, never from the body.
- Retention (`NFR-RET-1` holds): the stored value is still an
  attributable string in the same `TEXT` columns, and no purge or
  retention rule moves.

The provenance rule is a fixed rule in code, not per-hotel
configuration: `docs/requirements/business-rules.md` section 9 records
it as fixed, so no owner setting, deployment file, or environment
variable carries it.

### 35.5 Traceability handoff for `qa-lead`

Each row traces to `AC-SEC-1`..`AC-SEC-5` and to this section's four
FRs. Guards that exist are cited `file:line` against the tree this
requirement was written on; where no guard exists yet, the row names the
missing guard explicitly and the implementation PR creates it, for
`qa-lead` to re-pin at the merged head. Guards that pin today's wrong
source (the body string) are expected to change value in the
implementation PR — that is this change, not drift.

| Item | Guard (on disk today; a row marked missing is created by the implementation PR) | Handoff note for `qa-lead` |
|---|---|---|
| FR-SEC-1 Stay writes record the session | `services/stay/src/server.test.ts:15-33` (the `request` helper sets `Authorization: Bearer skeleton-test-token` at `:26`), `:509-510`, `:552-553`, `:664` (outbox events counted, the actor never asserted) | Missing guards: one per write (CheckIn, CheckOut, MoveRoom, RecordActualTimes) sending an `actor` that differs from the token and asserting the outbox `payload.actor` and `created_by` equal `skeleton-test-token`, in both the in-memory store (`store.ts:216-240`, `:294-318`, `:335-370`, `:383-401`) and the Postgres store (`pgstore.ts:79-112`, `:184-221`, `:247`, `:341`); the existing fixtures' `actor: "front-desk"` becomes the demoted annotation |
| FR-SEC-1 Guests write records the session | `services/guests/src/server.test.ts:18-33` (helper and token), `:76` and the other `actor` fixtures, `:462-464` (`memoryState` reads the outbox length only) | Missing guard: an `UpsertGuest` with `actor` differing from the token asserts the outbox `payload.actor` equals the token and `payload.requestActor` carries the supplied value (memory `store.ts:319`, `:337`; Postgres `pgstore.ts:68`) |
| FR-SEC-1 Rooms writes record the session | `services/rooms/src/server.test.ts:8-28` (helper and token), `:62-68` (no token → 401), `:275-278` (direct store writes), `services/rooms/src/pgstore.test.ts:26-50` | Missing guards: per operation a spoofed `actor` asserting the state-history `createdBy` (`store.ts:506-507`) and the outbox `created_by` (`:510-516`; Postgres `pgstore.ts:56-66`) equal the token, for `UpdateRoomState`, `AssignRoom`, `ReleaseRoom`, `BlockRoom`, and `ReleaseBlock`, plus the outbox-only writes `UpsertRoomType` and `UpsertRoom`, and the block row's `createdBy` (`store.ts:458`) |
| FR-SEC-1 Reservations writes record the session | `services/reservations/internal/handler/handler_test.go:15` (`deskToken`), `:42-60` (the `post` helper sends the header), `:256-259`, `:351-359` (required `actor`, unauthenticated 401); `services/reservations/internal/store/store_test.go:214`, `:491` assert `change.Actor == "front-desk"` today | Missing guards: one per write (Create, CheckIn, CheckOut, Modify, Cancel, MarkNoShow) sending a spoofed `actor` and asserting `ChangeEntry.Actor` and the outbox `actor` equal the session token (`postgres.go:197-210`, `:255-267`, `:342-456`, `:571-627`, `:647-797`; `store.go:142-143`, `:245`, `:361`, `:427-451`, `:484-536`). The two existing assertions re-pin to the token |
| FR-SEC-1 Billing writes record the session | `services/billing/src/test/java/com/hotel/billing/web/BillingControllerTest.java:59-70` (adapter path with `Bearer test-token`), `:94-95` (no token → 401), `services/billing/src/test/java/com/hotel/billing/service/BillingServiceTest.java` | Missing guards: per adapter (`GetFolioBalance`, `PostCharge`, `RecordPayment`, `OpenBalanceApproval`, `RunDayClose`, `ProduceInvoice`, `ProduceReceipt`, `UpsertChargeItem`, `UpsertTaxFeeRule`) a spoofed `actor` asserting the stored `created_by`/`updated_by` equals the header token and the body value never reaches the repository (`BillingRepository.java:65-71`, `:100-111`, `:135-137`, `:143-145`, `:154-160`, `:176-191`) |
| FR-SEC-2 demotion and the additive annotation | the outbox reads at `services/stay/src/server.test.ts:509-510`, `:552-553`; `services/guests/src/server.test.ts:462-464` | Missing guards per stack: `requestActor` appears exactly when the supplied value differs, carries that value, and an equal or blank value adds no key; and each write's status, answer, and stored business effect match the honest-value write (a refusal is never the demotion path) |
| FR-SEC-3 Admin config write records the caller | `services/admin/src/server.test.ts:279-350` (owner and manager saves, blank-name 400, front-desk 403), `:1069-1116`, `:1088-1098` (well-formed body with no token → 401); `services/admin/src/pgstore.test.ts:105-110` (a `config.updated` entry), `:31-56` | Missing guards: an owner save whose body `updatedBy` names another person asserts the stored rows and the `config.updated` actor equal the caller's `signinIdentity` (`store.ts:565`, `pgstore.ts:511`), the body `updatedBy` stays required, and both stores agree |
| FR-SEC-4 no session, boot seed, forwarded completion | `services/rooms/src/server.test.ts:62-68`, `services/reservations/internal/handler/handler_test.go:359`, `services/billing/src/test/java/com/hotel/billing/web/BillingControllerTest.java:94-95`, `services/admin/src/server.test.ts:1088-1098`; `services/stay/src/reservationsClient.test.ts`; the Postgres completion path at `services/stay/src/server.test.ts:634-669` | Missing guards: the forwarded `CheckOutReservation` carries the desk token and its recorded actor matches Stay's row for the same close; a boot-seed guard asserts the `boot` actor with no request (`services/admin/src/store.ts:262-281`) |
| FR-SEC-4 shapes additive, no migration | `script/contract-check.sh` over `contracts/http/CheckIn.json:13`, `UpsertGuest.json:13`, `CheckOutReservation.json:19`, `UpdateHotelConfig.json:13`; the outbox tables (`services/stay/migrations/001_boot.sql:9-16`) | Missing guard: the outbox payload key set changes only by `requestActor`; the contract files keep their shapes and `contract-check.sh` stays green with no new code token; no migration file is added |

Per-flow implementation diagram (T2). The architecture-side view is the
LLD section 34 actor-resolution diagram and the refreshed audit lines of
the service designs; this is the requirements-side view of the same
flows, citing the code edges this section was written against:

```mermaid
flowchart TD
    A[POST /v1/... write] --> B{Session presented}
    B -- no --> B1[401 UNAUTHENTICATED, error.auth.missing_token, nothing written  stay server.ts:159-162, guests and rooms server.ts:130, billing requireToken BillingController.java:117-121, reservations authed handler.go:140-158]
    B -- yes --> C[Body read: today's field rules unchanged  requireString store.ts:47-52, BillingService.actorOf:110-115, handler.go:256-259]
    C -- refused --> C1[400 VALIDATION_FAILED, existing sentence, nothing written]
    C -- read --> D{Service family}
    D -- Stay, Guests, Rooms --> E[Server hands the session token to the store beside the body  stay server.ts:167-197 new parameter]
    E --> F[Store records the token, trimmed of Bearer, as the actor  stay store.ts:216-240 new seam, guests store.ts:319-337, rooms store.ts:268-290]
    F --> F1{Request actor differs from the session actor}
    F1 -- yes --> F2[Payload keeps actor = session and adds requestActor = supplied value]
    F1 -- no --> F3[Payload unchanged: actor = session, no requestActor]
    D -- Reservations --> G[Handler passes the authenticated header value into the write  handler.go:176-342 new]
    G --> G1[Change row created_by and outbox actor = the token  postgres.go:197-210 and 255-267, store.go:142-143]
    G1 --> G2[Column-only rows drop the body actor, no payload key is added there]
    D -- Billing --> H[Adapter passes the token, not actor from the body  BillingController.java:128-197 new]
    H --> H1[Repository writes created_by and updated_by = the token  BillingRepository.java:65-71, 100-111, 135-137, 143-145]
    D -- Admin UpdateHotelConfig --> I[Session resolved before the body read, caller in hand  server.ts:157-166]
    I --> I1[Config rows updated_by = caller.signinIdentity  store.ts:565 new, pgstore.ts:511 new]
    I1 --> I2[config.updated entries derive from those rows  store.ts:512-518]
    F2 --> Z[200: today's response, status, and stored business effect]
    F3 --> Z
    G2 --> Z
    H1 --> Z
    I2 --> Z
```

Failure/rollback path: a missing, invalid, expired, revoked, or signed-out
session is refused 401 before any write, so the recorded actor never
falls back to the body and a refused request writes no outbox event, no
change row, and no history row; a body `actor` that breaks its existing
rule is still refused with its existing sentence and writes nothing, so
the demotion itself is never a refusal path. The whole change reverts
with the single implementation PR — the session parameter at each server,
the store seam, the `requestActor` annotation, and the guards disappear
together — and the request-supplied actor returns; no migration,
backfill, or data repair is needed in either direction, because rows
written before or after the change carry the same `TEXT`/JSONB shape and
no historic row is rewritten.

### 35.6 Explicitly not specified here (plus gate dependencies)

- Implementation — the session parameter at each server seam, the store
  and adapter changes, the `requestActor` annotation, and the guards —
  is the downstream `dev` PR for #643, not this section. It must not run
  beside the planned identity-hardening slice: one change owns the
  `auth.ts` shape, and the resolved-identity value replaces the token at
  the same seam when that slice lands.
- Acceptance criteria, the scope decision, and the recorded risk are
  `product-owner` work (`AC-SEC-1`..`AC-SEC-5`, D-39, R-20); the LLD
  section 34 actor-resolution diagram, the refreshed audit lines of each
  service design, and the two stale contract descriptions
  (`contracts/http/CheckOutReservation.json:22`,
  `contracts/http/UpdateHotelConfig.json:20`) are `architect` work;
  the guard mapping above is `qa-lead` work (traceability matrix section
  27); the rollback note is `release-manager` work. `spec-reviewer`
  gates the set.
- Out of scope: token verification, HMAC signing, expiry and revocation
  checks, and bounded revalidation (the identity-hardening slice);
  resolving a token to a human identity in Stay, Guests, Rooms,
  Reservations, and Billing; role-based authorization; the desk UI's
  actor field; making `actor`/`updatedBy` optional or removing it;
  backfilling or rewriting actors already recorded; the open-balance
  approval provenance (`approvedBy`/`role`); and the other audit
  findings.
- No UI contract section applies: no reader-visible desk change ships,
  because the desk sends its display name exactly as today and no
  surface renders an actor.
- No implementation PR opens until `SPEC-GATE PASS` on #643.


<!-- ao-role: business-analyst -->
Role: business-analyst · AO session hotel-mgmt-1174

## 36. A failed Reporting rebuild keeps the last good read model (Refs #642)

Requirements delta for the #642 change (audit finding P2): `Rebuild`
empties every projection, consumer offset, and as-of stamp before it
replays an outbox slice, then returns on the first event it cannot
project, while reads take the same mutex and never refuse — so a rebuild
that aborts part-way leaves the desk reading an empty or partial read
model whose `asOf` is the newest event that did apply, and occupancy and
revenue read as zero or short behind a freshness stamp that looks as
plausible as a healthy rebuild's. One rule: a rebuild publishes only a
fully replayed set, an aborted rebuild changes nothing the desk can
read, and a successful rebuild stays exactly today's output.

The scope decision, the counted done-conditions, and the recorded risk
are `product-owner` work: `docs/product/acceptance-criteria.md`
[section 28](../product/acceptance-criteria.md) (`AC-RPT-8`..`AC-RPT-10`),
D-40 in `docs/project/decision-log.md`
[the decision log](../project/decision-log.md), and R-21 in
`docs/project/risk-register.md` [the risk register](../project/risk-register.md).
The build-aside/swap shape, the LLD delta, and the refreshed rebuild
edges on the reporting service design are `architect` work (LLD
[section 35](../architecture/lld.md), the sibling section this change
set adds, plus `docs/architecture/services/reporting.md` sections 3 and
4, refreshed by the implementation PR per maintain-with-code); guard
traceability is the `qa-lead` handoff
(`docs/testing/traceability-matrix.md`
[section 28](../testing/traceability-matrix.md), the sibling section this
change set adds); the release note and the rollback pointer are the
`release-manager` handoff. This section words the requirements half: the
decision (36.1), the explicit no-change statements (36.2), the
behaviour-scoped FRs (36.3), the NFR no-change statement (36.4), the
traceability handoff with its per-flow diagram (36.5), and the gate
dependencies plus the out-of-scope list (36.6). No `docs/README.md` row
flips: both requirements files this change touches are already `active`,
and the index rows gain the section and rule references only.

The change is tier T2 as `product-owner` recorded: one internal
lifecycle for one existing operation — a rebuild publishes its result
all at once instead of in place — with no new subsystem, dependency
edge, data model, endpoint, status field, or code token, and no
reader-visible desk change. Surfacing a rebuild failure through the read
endpoints stays out of scope, so no read contract moves and no T3
escalation applies.

### 36.1 Decision: build the candidate set aside and swap it in on success; an aborted rebuild publishes nothing

As-built trace at this spec head (pre-change), read-only — the lab
reproduction of the finding belongs in the implementation PR body or an
issue comment, per the issue's scope. The pins below are the state this
requirement was written against and are refreshed at the merged head by
`qa-lead`.

- **The rebuild empties the published set before it replays
  anything.** `Rebuild` takes the mutex, replaces `seen`, `offsets`,
  `asOf`, and all six projection maps with empty values
  (`services/reporting/internal/store/store.go:225-235`), releases the
  mutex (`:236`), and only then feeds the events through `Apply`
  (`:237-241`), so the published read model is empty from the first
  moment of the rebuild.
- **One refused event ends the replay and leaves the half-built set in
  place.** `Rebuild` returns the first `OpError` from `Apply` (`:238`,
  `:239`) without restoring anything, so every projection applied
  before the bad event stays served and every event after it never
  lands. The refusal vocabulary is today's — `VALIDATION_FAILED` naming
  the field through `validation(field, message)` (`:30-32`), raised by
  `project` for a missing or malformed payload field (for example
  `:251-264`, `:283-291`).
- **`Apply` records an event only after it projects, so a partial set
  carries a complete-looking stamp.** `Apply` validates the id
  (`:202-204`), skips an already-seen id (`:205-207`), projects
  (`:208-210`), and only then records the id, the per-subscription
  offset, and the as-of time (`:211-218`); a replay that stops early
  therefore seals a complete-looking `asOf` over an incomplete set.
- **Reads serve whatever the maps hold and never refuse.** The handler
  package states the design ("a lagging rebuild shows through the as-of
  timestamp, never by refusing the desk",
  `services/reporting/internal/handler/handler.go:1-8`), and each report
  takes the mutex and reads the live maps — `Occupancy`
  (`store.go:474-524`, lock `:479`), `Revenue` (`:529-548`, lock
  `:534`), `Sheet` (`:556-609`, lock `:560`), and `Housekeeping`
  (`:632-644`, lock `:633`) — so a read issued between two replay steps
  sees the half-built model, not the previous one.
- **The consumer offsets are the resume record and are emptied too.**
  `Rebuild` clears `offsets` (`:228`), `Apply` advances one subscription
  at a time (`:212-214`), `Offsets()` hands the record back for resume
  (`:649-657`), and `AsOf()` the freshness stamp (`:661-665`). A failed
  rebuild that published a partial offset record would let a retry skip
  the events it never applied.
- **The rebuild has no HTTP operation; its only operator-facing channel
  is the returned error.** `cmd/server/main.go` mounts `GET /healthz`
  (`:30`) and the read prefix `POST /v1/reporting/` (`:32`), and the
  store is exposed for the rebuild job through `service.Store()`
  (`services/reporting/internal/service/service.go:24-27`); `Rebuild`
  has no production caller in the tree at this spec head, so the
  `*OpError` it returns is what the operator-facing wiring reports.
- **The published set is one struct's fields, so one swap covers it.**
  `Store` holds the mutex, `seen`, `offsets`, `asOf`, and the six
  projection maps (`store.go:137-149`), and `New()` builds that same
  shape (`:151-163`), so a candidate carrying its own `seen`, offsets,
  stamp, and maps can replace them together without touching a read's
  field set.
- **No guard drives a failing rebuild today.** The rebuild guards all
  drive clean slices — `TestRebuildMatchesSourceRows`
  (`services/reporting/internal/store/store_test.go:63`),
  `TestDuplicateDeliveryNeverDoubleCounts` (`:142`),
  `TestConsumerOffsetsAdvancePerSubscription` (`:192`), and
  `TestRebuildTracksRoomsNeedingWork` (`:273`) — while
  `TestMalformedEventsAreRefused` (`:228`) feeds bad events through
  `Apply` alone, on a store that has never served a row.

The decided behaviour, in six parts:

1. **Build aside, swap on success.** A rebuild constructs a fresh
   candidate set — its own seen record, per-subscription offsets, as-of
   stamp, and projection maps — without touching the published one, and
   installs that candidate in one critical-section swap only after
   every event in the slice has projected. The published set therefore
   changes exactly once per rebuild, from one complete state to another.
2. **An aborted rebuild publishes nothing.** On the first refused event
   the candidate is discarded, the refusal is returned unchanged — same
   code, status, message, and details as today's `OpError` — and the
   published projections, seen record, per-subscription offsets, and
   as-of stamp keep the values they held before the rebuild started.
   Every report keeps answering the rows it answered before, and a
   retry replays from the same offset record because nothing moved.
3. **The failure is observable to the operator through the error
   return, never silent and never through a read.** The rebuild call
   answers the same `VALIDATION_FAILED` refusal it answers today, naming
   the field that stopped the replay, and the read model's freshness
   stamp stays at the last successfully applied event time instead of
   advancing over a partial replay. No read route, response field,
   status field, or new operation is added, and the desk keeps reading
   last-good rows with a visibly older `asOf` rather than zeros with a
   fresh-looking one.
4. **A successful rebuild is byte-identical to today's.** For the same
   event slice, the rows, row order, zero-filled dates, revenue totals,
   daily-sheet groups, housekeeping list, and as-of stamp served after
   the swap are exactly what today's clear-and-replay produces, and the
   per-subscription offsets name the same last-applied event ids, so
   resume behaviour and every existing report guard keep their
   expectations. Idempotency survives the swap: re-applying an event
   from the replayed slice stays a no-op.
5. **The swap is the only publication point, and reads never refuse.**
   A read issued while a rebuild runs answers either the complete
   pre-rebuild set or the complete post-rebuild set, with the `asOf`
   belonging to that same set; a read is never refused for staleness and
   never blocked for longer than the swap. The rebuild remains a single
   writer, as today — serialising concurrent rebuild calls is not part
   of this change (part 6).
6. **Nothing else moves.** No contract file, schema, error code,
   catalogue key, desk screen, control, route, print rule, migration, or
   backfill is added or changed; the 730-night range cap (`NFR-RPT-1`,
   section 32) and every existing refusal keep their behaviour; the
   in-memory read model keeps its shape, and the planned Postgres
   persistence of the read model keeps these same rebuild semantics
   when it lands.

Named consequences, not decided here: surfacing a rebuild failure or
status through the read endpoints or a separate status/health surface (a
T3 change if a contract field joins), bounding or serialising concurrent
rebuild calls, and persisting the read model to Postgres all stay
outside this change.

### 36.2 Explicit no-change statements

- `FR-RPT-1`..`FR-RPT-4` keep their wording and the counted rows the
  section 4 table maps to them: the four reports still promise the same
  occupancy, revenue, daily-sheet, and housekeeping rows. What this
  change decides is *when* a rebuild publishes those rows, not which
  rows they are.
- `NFR-RPT-1` keeps its wording, its 730-night cap, and its refusal
  before the store lock: a window at the cap and one night past it
  behave exactly as section 32 states, and the range-cap guards stay
  green.
- `NFR-PERF-2` and `NFR-PERF-1` hold: a report read takes only the
  mutex it already takes, the swap is constant work inside one critical
  section, and no read waits for a replay; no desk action gains a round
  trip, a poll, or a new refusal.
- `NFR-AVL-1` holds: the rebuild and every read stay on-premise, and no
  step gains a dependency outside the host.
- `NFR-CON-1` and `NFR-CON-2` hold: booking, availability, and room
  assignment are untouched; the rebuild stays a single writer, and no
  lock is held across projection work.
- `NFR-I18N-1` holds: no sentence is added or changed, because a failed
  rebuild reuses today's per-field catalogue sentences, and no read
  state or desk label appears.
- `NFR-BND-1`..`NFR-BND-3` hold: the body ceiling, the parse refusals,
  and the finite server bounds are unchanged, and no route is added.
- Response shapes and statuses are unchanged. No read answer gains,
  loses, or renames a field; `asOf` keeps its type and meaning (the
  newest applied event time, zero only on a store that has never
  applied one), and no read is refused because a rebuild failed.
- The error vocabulary is unchanged. A failed rebuild returns today's
  `VALIDATION_FAILED` `OpError` with the same code, status, message, and
  `details` field name, so no code token is added and the shared
  contract enum stays the single vocabulary.
- No data model change: the read model keeps its in-memory map shape,
  and no migration, table, column, backfill, or repair is added. The
  planned Postgres persistence of the read model is out of scope and
  keeps these rebuild semantics when it lands.
- No data-dictionary entry moves: `asOf` and the per-subscription offset
  record keep their definition and their shape.
- No reader-visible surface changes: no route, layout, component,
  design token, desk state, label, or print rule moves, and no screen
  renders rebuild state, so no UI contract section applies.
- `BR-35`..`BR-65` keep their wording; the new rule is `BR-66`
  (`docs/requirements/business-rules.md` section 8), and section 9
  records the rebuild publication as fixed rather than per-hotel.
- The FR capability rows are unchanged: this is a lifecycle precondition
  on existing operations, not a new capability, field, screen, or
  report, so the 40-capability count in section 4 stands.

### 36.3 Behaviour-scoped functional requirements

Ids continue the `RPT` (reporting) namespace — `FR-RPT-1`..`FR-RPT-4`
stay the capability ids and `NFR-RPT-1` the range bound — and these
three are behaviour-scoped constraints on the same reports' rebuild
lifecycle, each mapping to accepted done-conditions in
`AC-RPT-8`..`AC-RPT-10`.

FR-RPT-5 — A rebuild that aborts publishes nothing, so every report
keeps its last good rows.
Given a read model already serving rows from a completed rebuild; when
a later rebuild meets an event it cannot project mid-stream; then the
rebuild returns the same refusal it returns today —
`VALIDATION_FAILED` naming the offending field with today's sentence —
and every report (`OccupancyReport`, `RevenueSummary`, `DailySheet`,
`HousekeepingReport`) answers exactly the rows, row order, and `asOf` it
served before the rebuild started, the per-subscription offset record is
unchanged, and the applied-event (seen-id) record is unchanged, so a
retry replays from the same place. Given a store that has never applied
an event; then the empty pre-rebuild state is what keeps serving — zero
rows and a zero `asOf` — and the failed rebuild never invents a fresher
stamp.
Traces to: `AC-RPT-8`; `AC-RPT-1`, `AC-RPT-2`, `AC-RPT-3`, `AC-RPT-4`;
FR-RPT-1, FR-RPT-2, FR-RPT-3, FR-RPT-4; `BR-66`.

FR-RPT-6 — A report read answers one complete set, never a partial one,
and is never refused for staleness.
Given a rebuild that is replaying or has aborted; when any of the four
reports is read; then the answer comes from one complete set — the
pre-rebuild set until the swap, the post-rebuild set after it — and is
never the empty or partially built candidate, the `asOf` it carries
belongs to that same set, the read is never refused for staleness, and
it is never blocked for longer than the swap. Given the swap itself;
then it happens in one critical section, so no read observes a state
between the two sets. Given an aborted rebuild; then a reader that
arrives afterwards sees the pre-rebuild set with its older `asOf`, not
a refusal.
Traces to: `AC-RPT-9`; `AC-RPT-8`; FR-RPT-1, FR-RPT-2, FR-RPT-3,
FR-RPT-4; `BR-66`.

FR-RPT-7 — A successful rebuild stays today's output, and a failure is
observable through the rebuild call.
Given a slice whose events all project; when the rebuild completes; then
every report and the per-subscription offset record are exactly today's
clear-and-replay output for that slice — the same rows, row order,
zero-filled dates, revenue totals, daily-sheet groups, housekeeping
list, and `asOf` — and re-applying a replayed event stays a no-op, so
the existing rebuild and range-cap guards keep their expectations. Given
a rebuild that fails; then the operator sees it through the returned
refusal and the last-good `asOf`, which does not advance over the
partial replay, and never through a read: no read route, response field,
status field, or new operation reports rebuild state.
Traces to: `AC-RPT-10`; `AC-RPT-8`; FR-RPT-1, FR-RPT-2, FR-RPT-3,
FR-RPT-4; `BR-66`.

### 36.4 Non-functional requirements delta: no-change statement

No new NFR is added and no existing NFR changes. The NFRs above hold as
written for this change:

- Response performance (`NFR-PERF-1`, `NFR-PERF-2` hold): the swap is
  constant work under the mutex every read already takes, and no read
  waits for projection work, so neither the desk target nor the report
  target moves. The rebuild's own projection cost is the same work it
  does today.
- Concurrency and safety (`NFR-CON-1`, `NFR-CON-2` hold): no booking,
  availability, or room-assignment path is touched. The mutex still
  guards every read and write of the read model, and the rebuild stays
  the single writer; concurrent rebuild calls are not serialised or
  bounded by this change.
- Availability (`NFR-AVL-1` holds): the read model is built and read
  on-premise with no outside connectivity, and a failed rebuild leaves
  the desk reading its last good rows.
- Internationalisation (`NFR-I18N-1` holds): no sentence is added or
  changed; the failed rebuild reuses today's per-field catalogue
  sentences, and the catalogue, its locales, and the coverage check stay
  as they are.
- Transport bounds (`NFR-BND-1`..`NFR-BND-3` hold): no route, body
  ceiling, parse refusal, or server bound moves, because the rebuild has
  no HTTP operation.
- Report window (`NFR-RPT-1` holds): the 730-night cap and its refusal
  placement are untouched (section 32).

The publication rule is a fixed rule in code, not per-hotel
configuration: `docs/requirements/business-rules.md` section 9 records
it as fixed, so no owner setting, deployment file, or environment
variable carries it.

### 36.5 Traceability handoff for `qa-lead`

Each row traces to `AC-RPT-8`..`AC-RPT-10`, to this section's three FRs,
and to `BR-66`. Guards that exist are cited `file:line` against the tree
this requirement was written on; where no guard exists yet, the row
names the missing guard explicitly and the implementation PR creates it,
for `qa-lead` to re-pin at the merged head.

| Item | Guard (on disk today; a row marked missing is created by the implementation PR) | Handoff note for `qa-lead` |
|---|---|---|
| FR-RPT-5 an aborted rebuild keeps the last good set | `services/reporting/internal/store/store_test.go:63` (`TestRebuildMatchesSourceRows` proves a clean rebuild is served), `:142` (`TestDuplicateDeliveryNeverDoubleCounts`), `:192` (`TestConsumerOffsetsAdvancePerSubscription`), `:273` (`TestRebuildTracksRoomsNeedingWork`); `:228` (`TestMalformedEventsAreRefused`) drives bad events through `Apply` alone, never through `Rebuild` on a store that already serves rows | Missing guard `R1`: rebuild `seedEvents()` to completion, capture every report's rows, row order, and `asOf` plus `Offsets()`, then call `Rebuild` on a slice whose middle event is malformed; assert the returned `OpError` keeps `Code == "VALIDATION_FAILED"`, `Status == 400`, the same field in `Details`, and the same message, and that all four reports and `Offsets()` still answer the captured values (`store.go:225-243`, `:474-644`, `:649-665`) |
| FR-RPT-5 a retry replays from the same offset record | `services/reporting/internal/store/store_test.go:192` pins offset advance on a clean rebuild; `:142` pins duplicate ids as no-ops | Missing guard `R2`: after the `R1` failure, assert `Offsets()` equals the pre-rebuild record for every subscription, then rebuild a clean slice and assert the offsets name the same last-applied ids a never-failed store would hold (`store.go:212-214`, `:228`) |
| FR-RPT-6 a read answers one complete set and never refuses | The four report guards at `services/reporting/internal/store/store_test.go:63`, `:273`; `services/reporting/internal/service/service_test.go:18`, `:46`; `services/reporting/internal/service/perf_test.go:97` (the report carries `asOf`) | Missing guard `R3`: a read issued while a rebuild runs answers either the complete pre-rebuild or the complete post-rebuild row set with that set's `asOf` — never a partial set — run under `go test -race` so the swap's critical section is exercised (`store.go:137-149`, `:225-243`, `:474-644`) |
| FR-RPT-7 a successful rebuild stays today's output | `services/reporting/internal/store/store_test.go:63` pins occupancy (`:69`) and revenue (`:90`) rows; `:142` pins idempotency; `:192` pins offsets; `:273` pins housekeeping; `services/reporting/internal/service/perf_test.go:97` drives the two-year window | Missing guard `R4`: one snapshot guard asserting the whole slice's four report row sets, row order, zero-filled dates, and `Offsets()` equal the values the clear-and-replay path produced for the same fixture, so a row or order change fails visibly |
| FR-RPT-7 a failed rebuild is observable through the rebuild call, never through a read | `services/reporting/internal/handler/handler.go:1-8` states the never-refuse rule; `services/reporting/internal/handler/handler_test.go` holds the four read-envelope guards (four envelope keys, non-empty `traceId`) | Missing guard `R5`: assert no read answers a rebuild-failure signal — the four reads still answer 200 with their rows after `R1`'s failed rebuild, and no route, response field, or status field exists to report one (`cmd/server/main.go:30-32`) |
| `BR-66` the publication rule is fixed in code | No guard today | Missing diff gate `R6`: the rule is one code constant/behaviour with no environment variable, `deploy/` file, compose file, or per-hotel setting, and the business-rules section 9 row names it fixed |
| No-change gates (range cap, report rows, contracts, data model) | `services/reporting/internal/store/store_test.go:365`, `:383`, `:413`, `:457` (range-cap constant, refusal, lock placement, boundary); `services/reporting/internal/service/service_test.go:18`, `:46`, `:105`, `:127`, `:160`; `script/contract-check.sh`; no migration file is added under `services/reporting/migrations/` for this change | Covered by re-run: every row above must stay green untouched; a new contract token, status field, catalogue key, schema, or migration file is a re-tier finding (section 36.6) |

Per-flow implementation diagram (T2). The architecture-side view is the
LLD section 35 build-aside/swap diagram and the refreshed rebuild edges
on `docs/architecture/services/reporting.md` sections 3-4; this is the
requirements-side view of the same flow, citing the code edges this
section was written against:

```mermaid
flowchart TD
    A[Rebuild called by the rebuild job wiring, no HTTP route  main.go:30-32, service.go:24-27] --> B[Build a candidate set aside with its own seen, offsets, asOf, and six projection maps  store.go:137-149 new]
    B --> C{Next event in the slice}
    C -- event left --> D[Project the event against the candidate  Apply store.go:199-219, project :245-446]
    D -- refused --> E[Discard the candidate and return today's VALIDATION_FAILED naming the field  validation :30-32, project :251-264]
    E --> E1[Published maps, seen, offsets, and asOf keep their pre-rebuild values  Rebuild :225-243 new]
    E1 --> E2[All four reports answer the pre-rebuild rows with the older asOf, and a retry replays from the same offsets  Occupancy :479, Revenue :534, Sheet :560, Housekeeping :633, Offsets :649-657]
    D -- projected --> C
    C -- none left --> F[One critical-section swap installs the candidate  Rebuild :225-243 new]
    F --> G[Reports serve the new complete set with its asOf  Occupancy :474-524, Revenue :529-548, Sheet :556-609, Housekeeping :632-644]
    F --> H[Offsets and AsOf name the new last-applied ids and stamp  :649-657, :661-665]
```

Failure/rollback path: an event the slice cannot project is refused with
today's `VALIDATION_FAILED` `OpError`, and the candidate is discarded so
the published projections, seen record, offsets, and `asOf` keep their
pre-rebuild values; a read taken during the replay or after the abort
answers the complete pre-rebuild set, never the empty or partial
candidate, and is never refused for staleness. A successful rebuild
publishes once, in one critical section, and matches today's output
exactly, so no read ever observes a state between the two sets. The
whole change reverts with the single implementation PR — the candidate
build, the swap, and the guards disappear together — and the
clear-and-replay path returns; no migration, backfill, or data repair is
needed in either direction, because the read model is rebuilt from the
event log and no stored row changes shape.

### 36.6 Explicitly not specified here (plus gate dependencies)

- Implementation — the candidate set, the swap point, and the guards —
  is the downstream `dev` PR for #642, not this section.
- Acceptance criteria, the scope decision, and the recorded risk are
  `product-owner` work (`AC-RPT-8`..`AC-RPT-10`, D-40, R-21); the LLD
  section 35 build-aside/swap delta and the refreshed rebuild edges on
  `docs/architecture/services/reporting.md` sections 3-4 are `architect`
  work; the guard mapping above is `qa-lead` work (traceability matrix
  section 28); the rollback note is `release-manager` work.
  `spec-reviewer` gates the set.
- Out of scope: surfacing a rebuild failure or status through the read
  endpoints or a separate status/health surface (a T3 change if a
  contract field joins); bounding or serialising concurrent rebuild
  calls; persisting the read model to Postgres; the 730-night range cap
  (BR-62, section 32); and the other audit findings.
- No UI contract section applies: no desk screen renders rebuild state
  and no reader-visible surface changes.
- No implementation PR opens until `SPEC-GATE PASS` on #642.

<!-- ao-role: business-analyst -->
Role: business-analyst · AO session hotel-mgmt-1206

## 37. Room state counts in sellability (Refs #636)

Requirements delta for the #636 change (audit finding M1): the
sellability read subtracts date-ranged blocks but never room state, so
a room out of order for maintenance — or one with a guest in it — is
reported sellable. Today's answer is block-only. The aggregate branch
takes every room of the type (`services/rooms/src/store.ts:370`),
builds `blockedRooms` from the covering blocks (`:371-377`), keeps
`totalCount` as the whole type (`:382`), and reports
`sellableCount: ofType.length - blockedRooms.length` (`:383`). The
single-room branch refuses a block-covered room with `STATE_ILLEGAL`
naming the block (`:350-360`) and otherwise answers `totalCount: 1`
with `sellableCount: 1` for any block-free room (`:361-368`). The
Postgres twin answers the same block-only way — single room
(`services/rooms/src/pgstore.ts:355-381`), aggregate count
(`:382-392`, `count(*) FILTER (WHERE NOT EXISTS` a covering block),
`blockedRooms` query `:393-402`) — and one route serves both branches
(`services/rooms/src/server.ts:193-196`). Because the aggregate count
is the desk's availability figure and the single-room answer is
re-read by the Book confirm before it creates a reservation
(`app/src/views/BookView.vue:982-993`, refusal `:1004-1011`), a room
taken out of service is offered to the desk and can be sold. One rule:
a room reads as sellable only when no block covers the range and its
recorded state is neither `out-of-order` nor `occupied`, and it is
counted once.

The scope decision, the counted done-conditions, and the recorded risk
are `product-owner` work: `docs/product/acceptance-criteria.md`
[section 29](../product/acceptance-criteria.md) (`AC-SEL-1`..`AC-SEL-4`),
D-41 in `docs/project/decision-log.md`
[the decision log](../project/decision-log.md), and R-22 in
`docs/project/risk-register.md` [the risk register](../project/risk-register.md).
The LLD delta, the contract `sellableCount` description line, and the
refreshed sellability edges on the rooms service design are `architect`
work (LLD [section 36](../architecture/lld.md), the sibling section this
change set adds; `docs/architecture/services/rooms.md` sections 3 and 4,
refreshed by the implementation PR per maintain-with-code;
`contracts/http/CheckRoomTypeSellability.json`). Guard traceability is
the `qa-lead` handoff (`docs/testing/traceability-matrix.md`
[section 29](../testing/traceability-matrix.md), the sibling section this
change set adds); the release note and the rollback pointer are the
`release-manager` handoff. This section words the requirements half: the
decision (37.1), the explicit no-change statements (37.2), the
behaviour-scoped FRs (37.3), the NFR no-change statement (37.4), the
traceability handoff with its per-flow diagram (37.5), and the gate
dependencies plus the out-of-scope list (37.6). No `docs/README.md` row
flips: both requirements files this change touches are already `active`,
and the index rows gain the section and rule references only.

The change is tier T2 as `product-owner` recorded: the arithmetic
behind one existing read operation changes, so its caller-visible
answer moves while the operation, its request and response fields, its
statuses, its refusal vocabulary, every desk layout, token, component,
state, and copy, and every print rule stay as they are — no new
subsystem, dependency edge, data model, lifecycle state, or code token,
so no T3 escalation applies; not T1 either, since availability the desk
depends on changes for the reader.

### 37.1 Decision: the non-sellable state list is exactly `out-of-order` and `occupied`, subtracted once from both replies

As-built trace at this spec head (pre-change), read-only. The pins
below are the state this requirement was written against and are
refreshed at the merged head by `qa-lead`.

- **The read subtracts blocks only.** `checkSellability` resolves the
  type and the two dates, refuses `dateTo` before `dateFrom` with
  `VALIDATION_FAILED` (`services/rooms/src/store.ts:342-347`), and then
  branches: the aggregate branch filters the type's rooms
  (`:370`), collects the block-covered room numbers in the store's
  room iteration order (`:371-377`), and answers
  `totalCount: ofType.length` with
  `sellableCount: ofType.length - blockedRooms.length` (`:378-385`).
  No branch reads `room.state`.
- **The state vocabulary is five names and no transition moves.** The
  type and list are `occupied`, `vacant-dirty`, `vacant-clean`,
  `vacant-inspected`, `out-of-order` (`store.ts:17-30`), and the
  housekeeping order is fixed in one transition table (`:34-40`).
  `UpdateRoomState` refuses an unknown state (`VALIDATION_FAILED`) and
  an illegal transition (`STATE_ILLEGAL`), then records the change and
  its outbox event (`:287-320`); the Postgres twin does the same
  (`services/rooms/src/pgstore.ts:269-320`).
- **The single-room branch answers availability for any block-free
  room.** It looks up the room (`store.ts:349`), refuses with
  `STATE_ILLEGAL` and the block's dates and reason when a covering
  block exists (`:350-360`), and otherwise returns
  `totalCount: 1`, `sellableCount: 1`, `blockedRooms: []`
  (`:361-368`) — so an `out-of-order` room reads as one sellable unit.
- **The Postgres twin answers the same block-only way.** The
  single-room branch runs one block query and otherwise returns
  `totalCount: 1`/`sellableCount: 1` (`pgstore.ts:355-381`), and the
  aggregate branch derives `sellable` as
  `count(*) FILTER (WHERE NOT EXISTS` a covering block `)` over
  `rooms.rooms` (`:382-392`) — the room's state column is never in the
  count.
- **One route serves both branches and the reply envelope is shared.**
  `POST /v1/rooms/CheckRoomTypeSellability` answers
  `store.checkSellability(body)` with a 200
  (`services/rooms/src/server.ts:193-196`), and the contract carries
  the six reply fields with `sellableCount` described as "rooms of the
  type with no overlapping out-of-order block"
  (`contracts/http/CheckRoomTypeSellability.json`).
- **The aggregate count is what the desk sells from.** The Book
  confirm re-reads sellability for the quoted type and dates
  (`app/src/views/BookView.vue:982-993`) and refuses below one with
  `desk.book.refused_soldout` (`:1004-1011`) before it calls
  `CreateReservation`, so a zero count already refuses there and no
  desk file needs to change.
- **The single-room answer also carries the desk's block note.**
  `RoomsView` reads the same operation per out-of-service room and
  renders a note only for a `STATE_ILLEGAL` block refusal carrying the
  block's reason and dates (`app/src/views/RoomsView.vue:549-593`), so
  the block refusal's precedence is a desk-visible contract, not an
  implementation detail.
- **No guard drives a non-sellable room.** The sellability guards on
  disk drive a vacant room and block-covered rooms only —
  `services/rooms/src/server.test.ts:268-303`, `:502-527`, `:645-692`,
  and the Postgres twins `services/rooms/src/pgstore.test.ts:22-33`,
  `:59-93` — so today's suite cannot tell a state-aware count from a
  block-only one.

The decided behaviour, in six parts:

1. **The non-sellable state list is explicit: `out-of-order` and
   `occupied`.** A room in either state is never counted as sellable
   for any date range, whatever blocks cover it. Every vacant state —
   `vacant-dirty`, `vacant-clean`, `vacant-inspected` — stays sellable,
   so a dirty room is still offered for a future stay. The list is two
   names in code, not "any state that is not vacant", so the
   under-counting risk the issue names is bounded by exactly those two
   names and a later-added state cannot silently disappear from sale
   (`BR-67`). It is a fixed rule, never a per-hotel setting.
2. **The aggregate reply subtracts the union once.** `sellableCount`
   counts only rooms that are both block-free and in a sellable state;
   `totalCount` keeps today's meaning (every room of the type,
   whatever its state); `blockedRooms` keeps today's content and order
   (exactly the rooms a block covers for the range, and only those); a
   room that is both block-covered and in a non-sellable state is
   subtracted once, so `sellableCount` never goes below zero and never
   subtracts the same room twice; a type with no rooms answers
   `totalCount: 0` and `sellableCount: 0`; and both stores answer the
   same number for the same recorded state.
3. **The single-room reply answers `sellableCount: 0` instead of
   inventing availability.** A block-free `out-of-order` or `occupied`
   room answers success with `totalCount: 1`, `sellableCount: 0`, and
   `blockedRooms: []` — decided over a refusal, because it reuses
   today's envelope, status, fields, and copy, adds no error code and
   no sentence, and lets the Book confirm's existing
   `desk.book.refused_soldout` sentence refuse the booking and create
   no reservation. A block-free vacant room still answers
   `sellableCount: 1`. A block-covered room keeps the existing
   `STATE_ILLEGAL` refusal naming the room and carrying the block's
   dates and reason (`rooms.state.room_blocked`) in both stores, and
   that refusal outranks the state answer: a block-covered
   `out-of-order` room still refuses through the block path, so the
   desk block note keeps its meaning.
4. **Blocks and the state vocabulary are unchanged.** A room is named
   in `blockedRooms` for exactly the ranges a block covers and for no
   other reason — room state never adds a room to that list.
   `BlockRoom` and `ReleaseBlock` keep today's codes, statuses,
   details, and stored effect; releasing a block returns the room to
   sale exactly as today when its state is sellable and leaves it
   unsellable when it is `out-of-order` or `occupied`; and no room
   state is added, removed, or renamed and no state-machine transition
   moves.
5. **The merged #631 reservation ceiling is neither raised nor
   lowered.** Reservations derives its ceiling as
   `totalCount - len(blockedRooms)` and reads neither `sellableCount`
   nor room state (ADR-0006 D2; the client comment at
   `services/reservations/internal/availability/client.go:44-53` and
   the consumer fixture
   `services/reservations/contract-tests/CheckRoomTypeSellability-consumed.json`),
   so an `out-of-order` room stays inside that ceiling until the
   separate Reservations availability decision owns it. This change
   moves one read's answer and nothing on the booking path.
6. **Nothing else moves.** The operation name, route, request fields,
   response fields, required flags, statuses, error list, catalogue
   keys, desk screens, controls, tokens, copy, and print rules stay as
   today; no schema, table, column, migration, backfill, stored value,
   or data-dictionary entry is added or changed. The only
   contract-adjacent edit is the `sellableCount` description line
   naming room state, which `architect` owns.

Named consequences, not decided here: date-aware treatment of
`occupied` — a room whose guest departs before the stay's arrival date
is still unsellable here, which needs a departure read from
Stay/Reservations; the Reservations ceiling still counting
`out-of-order` rooms (the separate issue); and using `sellableCount` as
the booking ceiling (rejected in ADR-0006 D2 and out of scope).

### 37.2 Explicit no-change statements

- `FR-RTE-2` keeps its capability wording and its guard. It already
  promised a count that "exclud[es] occupied, blocked, and
  already-reserved rooms", so this change makes the read keep that
  promise rather than widening it; the requirement gains an amendment
  pointer only (section 37; `BR-67`).
- `FR-RMS-1` and `FR-RMS-3` keep their wording: the state vocabulary,
  the block semantics, and every state transition stand. No state is
  added, removed, or renamed, and no transition moves.
- `BR-9` stands as written ("availability … excludes occupied rooms,
  out-of-order blocked rooms, and already-reserved rooms"); `BR-12`
  stands; the new rule is `BR-67`
  (`docs/requirements/business-rules.md` section 2), and section 9
  records the non-sellable state list as fixed rather than per-hotel.
- `NFR-CON-1` holds: the last sellable unit is still the capacity the
  hotel records for the type and dates, the guard's ceiling and its
  atomic shape are untouched (section 27), and the paired guards keep
  passing without a booking-path edit.
- `NFR-PERF-1` and `NFR-PERF-2` hold: the read adds one state
  comparison per room inside the query or loop it already runs — no
  round trip, no poll, no extra screen read, and no new blocking.
- `NFR-AVL-1` holds: the read stays installation-local and gains no
  dependency outside the host.
- `NFR-I18N-1` holds: no sentence is added or changed. The non-sellable
  single-room answer reuses the existing sold-out sentence in the Book
  confirm, and the block refusal reuses `rooms.state.room_blocked`.
- `NFR-BND-1`..`NFR-BND-3` hold: no route, body ceiling, parse
  refusal, or server bound moves.
- Response shapes and statuses are unchanged. The single-room
  non-sellable answer is a 200 carrying today's six fields with
  `totalCount: 1` and `sellableCount: 0`, not a refusal; no response
  field is added, lost, or renamed, and no read gains a status code it
  did not answer before.
- The error vocabulary is unchanged. `STATE_ILLEGAL` (422) keeps its
  block-only meaning and its precedence, `VALIDATION_FAILED` keeps its
  meaning, and no code token is added to the shared contract enum —
  room state never refuses a read on its own.
- No data model change: no table, column, migration, backfill, stored
  value, or data-dictionary entry is added or changed, and no room row
  is rewritten by this change.
- No reader-visible surface changes: no route, layout, component,
  design token, desk state, label, or print rule moves, and no screen
  renders sellability state, so no UI contract section applies.
- The FR capability rows are unchanged: this constrains an existing
  read, not a new capability, so the 40-capability count in section 4
  stands; the `Availability overview` handoff note gains only the
  room-state clause.

### 37.3 Behaviour-scoped functional requirements

Ids use the `SEL` (sellability) namespace, continuing the
slice-scoped pattern of sections 10–36; `RTE` stays the
availability-view namespace, `RMS` room inventory, and `OVB` the
booking guard. Each of the four behaviour-scoped requirements maps to
an accepted done-condition in `AC-SEL-1`..`AC-SEL-4`.

FR-SEL-1 — The aggregate sellability count excludes the non-sellable
room states, once per room.
Given a room type holding N rooms, some `out-of-order` or `occupied`,
some `vacant-dirty`, `vacant-clean`, or `vacant-inspected`, and some
covered by a date-ranged block; when the aggregate sellability read
for that type and range is answered; then `sellableCount` counts only
rooms that are both block-free and in a sellable state, so an
`out-of-order` room and an `occupied` room are not counted as sellable
for their type, a room that is both block-covered and non-sellable is
subtracted once so the count never goes below zero, `totalCount` stays
N, and `blockedRooms` carries exactly today's membership and order.
Given a room type with no rooms; then the answer is `totalCount: 0` and
`sellableCount: 0`. Given the same recorded state in the in-memory
store and the Postgres store; then both answer the same `totalCount`,
`sellableCount`, and `blockedRooms`.
Traces to: `AC-SEL-1`; `AC-SEL-3`; FR-RTE-2, FR-RMS-1; `BR-9`,
`BR-12`, `BR-67`.

FR-SEL-2 — The single-room read never claims availability for a
non-sellable room.
Given one named `roomNumber` and a date range; when that room is
`out-of-order` or `occupied` and no block covers the range; then the
read answers success with `totalCount: 1`, `sellableCount: 0`, and
`blockedRooms: []`, and never claims availability, so the desk Book
confirm refuses the booking with its existing sold-out sentence and
creates no reservation. Given the named room is `vacant-dirty`,
`vacant-clean`, or `vacant-inspected` and block-free; then
`sellableCount: 1` exactly as today. Given a block covers the range;
then the existing block refusal stands unchanged in both stores —
`STATE_ILLEGAL` naming the room and carrying the block's dates and
reason — and is never replaced by the state answer, so a block-covered
`out-of-order` room still refuses through the block path.
Traces to: `AC-SEL-2`; FR-RTE-2, FR-RMS-3; `BR-12`, `BR-67`.

FR-SEL-3 — Block semantics and the room-state vocabulary stay exactly
as they are.
Given the block behaviour the desk depends on; when this change lands;
then a room is named in `blockedRooms` for exactly the ranges a block
covers and for no other reason — room state never adds a room to that
list; `BlockRoom` and `ReleaseBlock` keep today's codes, statuses,
details, and stored effect; releasing a block returns the room to sale
exactly as today when its state is sellable and leaves it unsellable
when it is `out-of-order` or `occupied`; no room state is added,
removed, or renamed; and no state-machine transition moves.
Traces to: `AC-SEL-3`; FR-RMS-1, FR-RMS-3; `BR-9`, `BR-12`, `BR-67`.

FR-SEL-4 — The merged reservation ceiling and the read contract stay
as they are.
Given the server-side availability derivation merged under #631; when
this change lands; then Reservations still derives its ceiling as
`totalCount - len(blockedRooms)` and reads neither `sellableCount` nor
room state, so an `out-of-order` room remains inside that ceiling until
the separate Reservations availability decision owns it — this change
neither widens nor narrows the booking guard; the response shape,
required fields, operation name, route, statuses, and error list stay
as today, with only the `sellableCount` description line naming room
state; and `contract-check` stays green.
Traces to: `AC-SEL-4`; FR-RTE-2, FR-OVB-1, FR-RMS-3; `NFR-CON-1`;
`BR-47`, `BR-67` (Refs #631, Refs #636).

### 37.4 Non-functional requirements delta: no-change statement

No new NFR is added and no existing NFR changes. The NFRs above hold as
written for this change:

- Response performance (`NFR-PERF-1`, `NFR-PERF-2` hold): the state
  predicate is one comparison per room inside the read the desk
  already makes — no round trip, no poll, and no new screen read — so
  neither the desk target nor the report target moves.
- Concurrency and safety (`NFR-CON-1` holds): no booking, availability,
  or room-assignment decision is touched, the #631 ceiling is derived
  exactly as today, and the read touches no booking state.
- Availability (`NFR-AVL-1` holds): the read is served on-premise from
  the room inventory, and no step gains a dependency outside the host.
- Internationalisation (`NFR-I18N-1` holds): no sentence is added or
  changed; the sold-out sentence and the block sentence are reused, and
  the catalogue, its locales, and the coverage check stay as they are.
- Transport bounds (`NFR-BND-1`..`NFR-BND-3` hold): no route, body
  ceiling, parse refusal, or server bound moves.
- Audit and time (`NFR-AUD-1`, `NFR-TZ-1` hold): this change writes no
  row, so no actor or timestamp is recorded, and dates stay ISO on the
  wire with no display form changing.

The state list is a fixed rule in code, not per-hotel configuration:
`docs/requirements/business-rules.md` section 9 records it as fixed, so
no owner setting, deployment file, or environment variable carries it.

### 37.5 Traceability handoff for `qa-lead`

Each row traces to `AC-SEL-1`..`AC-SEL-4`, to this section's four FRs,
and to `BR-67`. Guards that exist are cited `file:line` against the
tree this requirement was written on; where no guard exists yet, the
row names the missing guard explicitly and the implementation PR
creates it, for `qa-lead` to re-pin at the merged head.

| Item | Guard (on disk today; a row marked missing is created by the implementation PR) | Handoff note for `qa-lead` |
|---|---|---|
| FR-SEL-1 aggregate excludes an `out-of-order` room | `services/rooms/src/server.test.ts:268-303` (creates a room and reads sellability: today's all-vacant control answering `sellableCount: 1`), `:645-692` (a blocked room subtracts from the aggregate, then returns to sale after release) | Missing guard `S1`: one type holding three rooms — two vacant and one `out-of-order` → aggregate answer `totalCount: 3`, `sellableCount: 2`, `blockedRooms: []` (`services/rooms/src/store.ts:370-385`) |
| FR-SEL-1 aggregate excludes an `occupied` room | `services/rooms/src/server.test.ts:528-553` (paired assignments leave one room occupied), `:268-303` (the aggregate reply shape) | Missing guard `S2`: one occupied room and one vacant room in the type → `totalCount: 2`, `sellableCount: 1`, `blockedRooms: []`; the same room after release back to `vacant-dirty` counts again |
| FR-SEL-1 subtracts a blocked-and-non-sellable room once | `services/rooms/src/server.test.ts:645-692` (block subtracts one; release restores one); `:693-717` (release with no covering block refused) | Missing guard `S3`: an `out-of-order` room also block-covered → `totalCount: N`, `sellableCount: N - 1` (never `N - 2`, never negative), and `blockedRooms` still names that room exactly once; a type holding only non-sellable rooms → `0` |
| FR-SEL-1 vacant states stay sellable | `services/rooms/src/server.test.ts:268-303` (`vacant-inspected` answers 1), `:471-501` (the dirty → clean → inspected walk), `:349-403` (inventory shows the current state) | Missing guard `S4`: one room in each of `vacant-dirty`, `vacant-clean`, and `vacant-inspected` → each counts as sellable in both the aggregate and the single-room read, so the explicit list is not "vacant-inspected only" |
| FR-SEL-1 both stores agree | `services/rooms/src/pgstore.test.ts:22-33` (Postgres aggregate answers 1), `:59-93` (Postgres block subtracts, release restores); skipped without `TEST_PG_URL` | Missing guard `S5`: the same recorded-state fixture — one `out-of-order`, one `occupied`, one blocked, two vacant — through both stores → identical `totalCount`, `sellableCount`, and `blockedRooms` (`services/rooms/src/pgstore.ts:382-410`) |
| FR-SEL-2 single-room non-sellable answer | `services/rooms/src/server.test.ts:268-303` (single-room reply envelope), `:502-527` (single-room block refusal) | Missing guard `S6`: a block-free `out-of-order` room and a block-free `occupied` room → both answer 200 with `totalCount: 1`, `sellableCount: 0`, `blockedRooms: []` and no reservation is created by the desk flow (`app/src/views/BookView.vue:1004-1011`) |
| FR-SEL-2 block refusal keeps precedence | `services/rooms/src/server.test.ts:502-527` (blocked single room → 422 `STATE_ILLEGAL` with the block's reason); `app/src/views/RoomsView.vue:549-593` (the desk block note reads that refusal) | Missing guard `S7`: an `out-of-order` room also block-covered, single-room read → 422 `STATE_ILLEGAL` with the block's dates and reason, never a 200 with `sellableCount: 0`, in both stores (`store.ts:350-360`; `pgstore.ts:357-372`) |
| FR-SEL-3 blocks and `blockedRooms` unchanged | `services/rooms/src/server.test.ts:645-692`, `:693-717`, `:502-527`; Postgres twin `services/rooms/src/pgstore.test.ts:59-93` | Covered by re-run: `blockedRooms` membership and order, `BlockRoom`/`ReleaseBlock` answers, and the stored block rows stay exactly as they are; no state enters `ROOM_STATES` (`store.ts:17-30`) and no transition moves (`:34-40`) |
| FR-SEL-3 release returns a room to sale only when sellable | `services/rooms/src/server.test.ts:645-692` proves release restores a vacant room | Missing guard `S8`: block an `out-of-order` room, release the block → the room is no longer in `blockedRooms` but `sellableCount` stays 0 until the state returns to a vacant one |
| FR-SEL-4 the #631 ceiling is neither raised nor lowered | `services/reservations/internal/availability/client.go:44-53` (the ceiling is `totalCount - len(blockedRooms)`; the derived `sellableCount` is not consumed); `services/reservations/contract-tests/CheckRoomTypeSellability-consumed.json`; `services/reservations/internal/availability/client_test.go:46-62` | Missing diff gate `S9`: Reservations reads neither `sellableCount` nor room state, so no booking guard, status, or refusal changes; `script/contract-check.sh` stays green with only the `sellableCount` description line edited |
| No-change gates (contract, catalogue, data model, desk) | `script/contract-check.sh`; `script/markdown-link-check.sh`; `app/src/views/BookView.test.ts` (the confirm's sellability re-read and sold-out refusal); no migration file is added under `services/rooms/migrations/` for this change | Covered by re-run: a new field, status, catalogue key, schema, migration, or desk assertion is a re-tier finding (section 37.6) |

Per-flow implementation diagram (T2). The architecture-side view is the
LLD section 36 delta and the refreshed sellability edges on
`docs/architecture/services/rooms.md` sections 3-4; this is the
requirements-side view of the same flow, citing the code edges this
section was written against:

```mermaid
flowchart TD
    A[Desk availability search, Book confirm re-read, or Rooms block note: POST /v1/rooms/CheckRoomTypeSellability  server.ts:193-196, BookView.vue:982-993, RoomsView.vue:549-593] --> B{roomNumber supplied}
    B -- no, aggregate --> C[Rooms of the type plus the block-covered numbers for the range  store.ts:370-377, pgstore.ts:382-402]
    C --> D[sellableCount = rooms that are block-free AND in a sellable state, each room subtracted once  store.ts:378-385 new, pgstore.ts:403-410 new]
    D --> E[200 totalCount N, sellableCount, blockedRooms unchanged  store.ts:382-384]
    E --> K[Desk sees the reduced count; the booking ceiling stays totalCount - blockedRooms  ADR-0006 D2, availability client.go:44-53]
    B -- yes, single room --> F{Room covered by a block for the range?}
    F -- yes --> G[422 STATE_ILLEGAL naming the room, the block's dates and reason  store.ts:350-360, pgstore.ts:357-372]
    G --> G1[RoomsView renders its covering-block note  RoomsView.vue:549-593]
    F -- no --> H{Room state sellable?}
    H -- out-of-order or occupied --> I[200 totalCount 1, sellableCount 0, blockedRooms empty  store.ts:361-368 new, pgstore.ts:373-380 new]
    I --> I1[Book confirm refuses with desk.book.refused_soldout and creates no reservation  BookView.vue:1004-1011]
    H -- vacant-dirty, vacant-clean, or vacant-inspected --> J[200 totalCount 1, sellableCount 1, exactly as today  store.ts:361-368, pgstore.ts:373-380]
```

Failure/rollback path: a room in a non-sellable state answers
`sellableCount: 0` rather than a refusal, so no new error code,
sentence, status, or desk state appears; the desk Book confirm refuses
the booking with its existing sold-out sentence and writes no
reservation, and the Rooms block note keeps reading only the block
refusal. A block-covered room keeps the `STATE_ILLEGAL` refusal that
names the block in both stores. The whole change reverts with the
single implementation PR — the state predicate, the once-only
subtraction, and the guards disappear together, the aggregate count
returns to `ofType.length - blockedRooms.length`, and the single-room
reply returns to `sellableCount: 1` for a block-free room; no
migration, backfill, or data repair is needed in either direction,
because no stored row, block, or room state changes.

### 37.6 Explicitly not specified here (plus gate dependencies)

- Implementation — the state predicate, the once-only subtraction, and
  the guards — is the downstream `dev` PR for #636, not this section.
- Acceptance criteria, the scope decision, and the recorded risk are
  `product-owner` work (`AC-SEL-1`..`AC-SEL-4`, D-41, R-22); the LLD
  section 36 delta, the refreshed sellability edges on
  `docs/architecture/services/rooms.md` sections 3-4, and the
  `sellableCount` contract description line are `architect` work; the
  guard mapping above is `qa-lead` work (traceability matrix section
  29); the release and rollback note is `release-manager` work.
  `spec-reviewer` gates the set.
- Out of scope: Reservations' own availability decision (the separate
  issue), date-aware treatment of an `occupied` room whose guest
  departs before the arrival date, using `sellableCount` as the booking
  ceiling (ADR-0006 D2), block semantics, adding new room states, and
  the other audit findings.
- No UI contract section applies: no desk screen, control, route,
  catalogue key, state, or copy is added or changed — the Book confirm
  already refuses a zero count with its existing sold-out sentence.
- No implementation PR opens until `SPEC-GATE PASS` on #636.

## 38. Rates refuses malformed restriction and availability input (Refs #633)

Requirements delta for the #633 change (audit findings T1–T3 on the
Rates side): the service still coerces, trusts, and stores values it
either cannot honour or cannot represent. `closedToArrival` is read with
`.(bool)`, so `"true"`, `1`, `"yes"`, and `null` silently become `false`
and a manager's closed-to-arrival window never applies
(`services/rates/internal/handler/handler.go:234`). `UpsertRestriction`
stores any `roomTypeId` string and both stores accept a UUID no plan
prices, so a typo creates a window that matches nothing
(`services/rates/internal/store/store.go:198-214`;
`services/rates/internal/store/postgres.go:149-178`).
`CheckSellableCount` answers the caller's `totalUnits` and only falls
back to the plan's `defaultUnits` when the field is absent
(`store.go:347-355`; `postgres.go:380-388`). `Quote` sums, multiplies,
and subtracts `int64` with no overflow guard (`store.go:274`, `:284`,
`:286`; `postgres.go:289`, `:303`, `:305`). Rate-plan `name` and
`description` carry no length bound, while a non-string `description`
silently becomes the empty string (`handler.go:158-163`). One rule: the
service refuses an input it cannot honour, and never answers a number
the caller sets.

What #631 and #632 already settled, and what this section does not
reopen:

- **#631 (merged) moved the booking ceiling off the request.** The
  overbooking guard derives its ceiling from the Rooms inventory,
  `totalCount - len(blockedRooms)`, and the request's `sellableUnits` is
  optional and advisory (ADR-0006 D2; `AC-OVB-1`; section 27, `BR-47`,
  `BR-48`). No application calls `CheckSellableCount` any more — its only
  remaining exercisers are the contract fixture
  (`services/rates/contract-tests/CheckSellableCount.json`) and two e2e
  scripts (`script/e2e-desk-loop.sh:290`, `script/e2e-perf-check.sh:179`),
  neither of which asserts the returned count — so making its
  `totalUnits` field inert moves no booking decision. This section gives
  that field the advisory shape #631 gave `sellableUnits`; it neither
  raises nor lowers the ceiling.
- **#632 (merged) made the Rates quote the frozen price basis.** On
  Create and Modify the stored total is what `QuotePrice` returns for
  the effective room type, dates, and discount
  (`services/reservations/internal/service/service.go:253-267`,
  `:385-400`), the request total is advisory and compared
  (`AC-PRC-1`, `AC-PRC-2`, `PRICE_CHANGED`), and the check-out review
  posts that frozen total as the room charge (D-24, `FR-BIL-2`). The
  consumer refuses a wrapped *negative* total as unreadable
  (`services/reservations/internal/pricing/client.go:157-169`,
  `total < 0`), but a multiple wrap can land on a small positive total it
  cannot tell from a real one — so the guard belongs where the
  arithmetic happens. This section adds that guard and does not
  re-decide the price authority.
- **The #625 error vocabulary and the #630 body bounds are not
  reopened.** Every refusal here uses a code already in the shared enum
  (`VALIDATION_FAILED`, `NOT_FOUND`, `STATE_ILLEGAL`) with the existing
  envelope, and the 65 536-byte body ceiling (`AC-BND-1`,
  `NFR-BND-1`) still bounds one request; neither is changed or widened.

The scope decision, the binding done-conditions, and the recorded risk
are `product-owner` work: `docs/product/acceptance-criteria.md`
[section 30](../product/acceptance-criteria.md) (`AC-RTE-6`..`AC-RTE-10`,
with the `AC-RTE-2`, `AC-RTE-4`, and `AC-MANAGE-7` pointers), D-42 in
`docs/project/decision-log.md`
[the decision log](../project/decision-log.md), and R-23 in
`docs/project/risk-register.md` [the risk register](../project/risk-register.md).
The architecture half is the HLD delta (`docs/architecture/hld.md`
[section 29](../architecture/hld.md)), the LLD delta
(`docs/architecture/lld.md` [section 37](../architecture/lld.md)), the
refreshed Rates flowcharts and error-mapping rows
(`docs/architecture/services/rates.md` sections 3, 4, and 6, refreshed
by the implementation PR per maintain-with-code), and the contract
description and error-list lines (`contracts/http/UpsertRestriction.json`,
`CheckSellableCount.json`, `QuotePrice.json`) — the sibling sections
this change set adds, `architect` work. Guard traceability is the
`qa-lead` handoff (`docs/testing/traceability-matrix.md`
[section 30](../testing/traceability-matrix.md), the sibling section
this change set adds); the release note and the rollback pointer are the
`release-manager` handoff. This section words the requirements half: the
decision (38.1), the explicit no-change statements (38.2), the
behaviour-scoped FRs (38.3), the NFR no-change statement (38.4), the
traceability handoff with its per-flow diagram (38.5), and the gate
dependencies plus the out-of-scope list (38.6). No `docs/README.md` row
flips: both requirements files this change touches are already `active`,
and the index rows gain the section and rule references only.

The change is tier T2 as `product-owner` recorded: four existing
operations change a caller-visible answer — a refusal where a value was
silently coerced, a refusal where a restriction was stored, a count the
caller no longer sets, and a refusal where a total wrapped — while no
operation, route, request or response field, status set, schema table,
lifecycle state, desk screen, control, catalogue key, or print rule is
added or removed. The one field that becomes inert (`totalUnits`) keeps
its place in the request schema as advisory, so no contract shape moves
and no T3 escalation applies; every refusal uses an existing code, so no
enum edit.

### 38.1 Decision: refuse what the service cannot honour, and never answer a number the caller sets

As-built trace at this spec head (pre-change), read-only. The pins
below are the state this requirement was written against and are
refreshed at the merged head by `qa-lead`.

- **`closedToArrival` is coerced, never checked.** The handler reads
  `closed, _ := body["closedToArrival"].(bool)`
  (`services/rates/internal/handler/handler.go:234`) and passes the
  result to the store (`:235`), which appends it as sent
  (`services/rates/internal/store/store.go:210`;
  `services/rates/internal/store/postgres.go:168`). `CheckRestrictions`
  refuses only when the stored flag is `true`
  (`store.go:320-322`), so a manager who writes a closed-to-arrival
  window through a JSON string stores `false`, the window never applies,
  and no message says so.
- **A restriction binds to any `roomTypeId` string.** The handler checks
  presence only (`handler.go:209-213`), and neither store validates the
  shape or resolves it: the in-memory store appends the row verbatim
  (`store.go:198-214`), while the Postgres store relies on the column
  type and surfaces the driver's `22P02` answer as
  `VALIDATION_FAILED` naming `roomTypeId` (`postgres.go:170-172`), so
  the two stores already disagree. The schema keeps
  `room_type_id UUID NOT NULL` as a logical reference to Rooms with no
  cross-schema foreign key
  (`services/rates/migrations/000002_schema.up.sql:46-57`), so a
  well-formed UUID that no rate price row mentions is accepted by both
  stores and creates a window that matches nothing.
- **The availability count is whatever the caller sent.** When
  `totalUnits` is present the store takes it as the answer
  (`store.go:347-355`; `postgres.go:380-388`) and only searches the
  plans when the field is absent (`store.go:348-355`,
  `postgres.go:381-396`), so a caller sets the number the desk reads.
  The handler shape-checks the field already (`handler.go:314-323`).
  The known-type test is "any price row for the type" in both stores
  (`store.go:357-363`; `postgres.go:396-401`), but the two stores answer
  an unknown type differently: without the field `NOT_FOUND` naming the
  type (`store.go:364-366`; `postgres.go:402-403`), with it a
  `VALIDATION_FAILED` naming `totalUnits` and `rates.validation.no_inventory`
  (`store.go:367-369`; `postgres.go:405-406`). A priced type with no plan
  default answers `0` (`store.go:370-371`; `postgres.go:408-409`).
- **The quote arithmetic is unchecked.** `quoted.TotalMinor += price.PriceMinor`
  (`store.go:274`) has no overflow guard, and neither have the percent
  multiplication (`:284`) and the amount subtraction (`:286-289`); the
  Postgres twin is the same (`postgres.go:289`, `:303`, `:305-308`).
  Stored prices are any `int64` at or above zero (`store.go:180-183`;
  `postgres.go:116-119`; the schema's `CHECK (price_minor >= 0)` at
  `000002_schema.up.sql:35`), so one absurd stored price plus a second
  night wraps the sum. The 730-night cap (`store.go:254-256`;
  `postgres.go:258-260`) bounds the number of nights, not their amount.
- **Rate-plan text is unbounded.** `name` is required and non-empty but
  has no length (`handler.go:158-162`), `description` is coerced
  (`:163`), and neither store nor schema bounds either
  (`store.go:161-176`; `postgres.go:83-113`;
  `000002_schema.up.sql:19-20` — `name TEXT`, `description TEXT`). The
  65 536-byte body ceiling (#630, `AC-BND-1`) bounds one request, not a
  stored row, and the plan name is a map key and a desk label
  (`app/src/views/ManageView.vue:449-458`, the plan label;
  `:1824` and `:1860`, the two `UpsertRatePlan` calls that send only
  `name`).

The decided behaviour, in five parts:

1. **A boolean field is a boolean.** A present `closedToArrival` must be
   JSON `true` or `false`; anything else — `"true"`, `1`, `"yes"`,
   `null` — is refused with `VALIDATION_FAILED` (400) naming
   `closedToArrival` in `details.field`, with one plain catalogue
   sentence naming the field, and nothing is stored. Never coerced,
   because a coerced `false` is indistinguishable from a manager's
   deliberate open window. An omitted field keeps the contract default
   `false` exactly as today, and every valid window keeps today's
   `CheckRestrictions` meaning: `true` refuses an arrival inside its
   dates with `STATE_ILLEGAL` naming `closed-to-arrival`, `false` never
   refuses on that ground.
2. **A restriction binds only to a type Pricing can price.** A present
   `roomTypeId` must be a UUID and must already carry at least one rate
   price row; a malformed id is refused with `VALIDATION_FAILED` naming
   `roomTypeId` (the shape the Postgres store already enforces), an
   unpriced UUID with `NOT_FOUND` (404) naming `roomTypeId`. In both
   cases nothing is stored and no `restriction-changed` event is
   emitted. "Known" means priced, not "configured with a `defaultUnits`":
   a plan default is not a price (`BR-44`), and the check lives inside
   each store so the in-memory and Postgres stores refuse the same
   requests.
3. **The availability count is the server's, never the caller's.**
   `totalUnits` is accepted for contract compatibility and shape-checked
   only (an integer at or above zero when present, otherwise
   `VALIDATION_FAILED` naming `totalUnits`), and it never sets the
   answer: the count is the first plan in name order that prices the
   type and carries a `defaultUnits`, else `0` for a known type, and a
   type no price row mentions refuses `NOT_FOUND` whether or not the
   field is present. This adopts the advisory-field shape #631 gave
   `sellableUnits` on the booking contract rather than refusing the field
   outright, so no request field is removed and no caller breaks;
   removing it stays a later contract change.
4. **A quote that cannot be represented refuses.** Every step that can
   overflow is checked — the nightly sum, the percent multiplication, and
   the amount subtraction — and an overflow refuses with `STATE_ILLEGAL`
   (422) naming `roomTypeId` and carrying `reason: "total_overflow"`,
   with no nights list and no total returned. `STATE_ILLEGAL` is already
   registered and already means "the recorded state makes this request
   impossible" in this service; no wrapped total is ever served, because
   since #632 the served total is the money the guest is charged.
   Non-overflowing arithmetic stays byte-identical, including the
   truncated integer percentage result and the non-negative clamp after
   an amount discount, and the guard is a code rule, not a new
   write-time price ceiling.
5. **Rate-plan text carries one bound each, and a type is text when it
   says so.** `name` is at most 64 characters and `description` at most
   2 000 characters, both counted in Unicode code points on the value as
   stored, and both are code constants, never configuration. A present
   `name` or `description` that is not a string is refused with
   `VALIDATION_FAILED` naming the field instead of today's silent empty
   description; an absent `description` keeps today's empty value. The
   bounds apply on write only: no migration, backfill, truncation, or
   re-validation on read, so a row already holding longer text reads
   exactly as today, and the plan's identity and upsert semantics (name
   as the key, an update keeping the stored `defaultUnits` when the
   request omits it) are unchanged.

Named consequences, not decided here: restriction windows already stored
with a coerced `false` keep that value — they are not re-read,
re-interpreted, or deleted — so a manager must re-save one with a real
boolean; a stored price above the quote guard's range is not rewritten,
it refuses quotes for its type until corrected (R-23); and the
`totalUnits` and `defaultUnits` fields keep their places and shapes, the
latter still the server's availability input.

### 38.2 Explicit no-change statements

- `FR-RTE-1`, `FR-RTE-2`, `FR-RTE-4`, and `FR-RTE-5` keep their
  capability wording. They already promise a rate plan per room type and
  day, a sellable count that excludes occupied, blocked, and reserved
  rooms, a restriction that refuses a violating reservation with the
  restriction named, and a price basis quoted from the rate plan; this
  change makes the service honour those promises for malformed input
  rather than widening them, so no capability wording moves and the new
  obligations live in `FR-RTE-6`..`FR-RTE-10` (`BR-68`).
- `FR-RTE-3` and `BR-15` stand: named discounts and special rates keep
  their meaning. The quote-overflow guard changes what a discount can do
  to a total only where that total cannot be represented.
- `BR-9`, `BR-10`, `BR-12`, `BR-13`, `BR-14`, `BR-44`, `BR-47`, `BR-48`,
  `BR-49`, and `BR-52` stand as written; the new rule is `BR-68`
  (`docs/requirements/business-rules.md` section 3), and section 9
  records the five rules as fixed code rules.
- `NFR-CON-1` holds: the #631 ceiling and its atomic count-and-insert
  shape are untouched, no quote result is cached or reused across
  requests, and the overflow guard adds no lock, transaction, or write.
- `NFR-PERF-1` and `NFR-PERF-2` hold: each refusal is one comparison or
  one price-row lookup inside the request the service already serves —
  the in-memory store scans its price map and the Postgres store runs one
  indexed count — and the overflow guard is one checked add, multiply,
  and subtract per night, so no desk action gains a round trip, a poll,
  or an extra screen read.
- `NFR-AVL-1` holds: every refusal is decided inside the service
  on-premise, so no caller gains a dependency outside the host.
- `NFR-I18N-1` holds: every new refusal resolves through the message
  catalogue, carries no envelope code, status number, or stack text, the
  bound sentence renders the bound through its placeholder, and the
  English and Vietnamese key sets stay at parity with matching
  placeholders (`script/catalogue-coverage-check.sh` stays green).
- `NFR-BND-1`..`NFR-BND-3` hold: no route, body ceiling, parse refusal,
  or server bound moves. The two plan bounds are field bounds inside an
  already-bounded body, not a transport change.
- `NFR-AUD-1` and `NFR-TZ-1` hold: a refused write stores nothing and
  emits no event, a committed write records its actor exactly as today,
  and dates keep their ISO `YYYY-MM-DD` form and hotel-local meaning.
- Response shapes and statuses are unchanged. `totalUnits` keeps its
  place in the `CheckSellableCount` request as advisory, the
  restriction and plan responses keep their fields, and every accepted
  request answers the status and body it answers today.
- The error vocabulary is unchanged. No code token is added to the
  shared contract enum; `VALIDATION_FAILED` and `NOT_FOUND` keep their
  meanings, `STATE_ILLEGAL` keeps its recorded-state meaning and gains
  only the additive `details.reason` value `total_overflow` beside the
  existing `no_rate_price` and `no_rate_plan`, and `UpsertRestriction`
  and `QuotePrice` gain error-list entries for codes they can already
  answer.
- No data model change: no table, column, migration, backfill, stored
  value, or data-dictionary entry is added or changed, and no stored
  row is rewritten by this change.
- No reader-visible surface changes: no desk screen even sends
  `UpsertRestriction` or `CheckSellableCount`, the Manage screen creates
  plans and saves nightly prices only, and its existing plain failure
  sentence renders any new refusal, so no layout, component, token,
  route, label, state, or print rule moves and no UI contract section
  applies.
- The capability rows are unchanged: this constrains four existing
  operations rather than adding a capability, so the 40-capability count
  in section 4 stands.

### 38.3 Behaviour-scoped functional requirements

Ids continue the `RTE` (rates and availability) namespace, one
requirement per accepted done-condition `AC-RTE-6`..`AC-RTE-10`; `RTE`
is the capability family this change constrains (`FR-RTE-1`,
`FR-RTE-2`, `FR-RTE-4`, `FR-RTE-5` stand as written), while `PRC`,
`OVB`, and `SEL` keep their slice namespaces. Each FR maps to its
done-condition one to one.

FR-RTE-6 — A present `closedToArrival` is a JSON boolean, or the
restriction write is refused.
Given `UpsertRestriction`; when `closedToArrival` is present and is
`true` or `false`; then the window is stored with that flag and
`CheckRestrictions` keeps today's behaviour — a `true` window refuses an
arrival inside its dates with `STATE_ILLEGAL` naming
`closed-to-arrival`, and a `false` window never refuses on that ground;
when the field is omitted; then `false` is stored as the contract
default. Given the field is present and is any non-boolean (`"true"`,
`1`, `"yes"`, `null`); then the write is refused with exactly one HTTP
400 carrying the shared envelope with `code` equal to
`VALIDATION_FAILED`, `details` naming `closedToArrival`, one plain
catalogue sentence naming the field, and a fresh `traceId`, and no
restriction row is appended or overwritten and no `restriction-changed`
event is emitted, in the in-memory store and the Postgres store alike.
A refused write never reaches the store as a silent `false`, and no
other field's acceptance or refusal changes.
Traces to: `AC-RTE-6`; FR-RTE-4; `BR-10`, `BR-68`.

FR-RTE-7 — A restriction binds only to a room type Pricing can price.
Given `UpsertRestriction`; when `roomTypeId` is not a UUID; then the
write is refused with exactly one HTTP 400 carrying the shared envelope
with `code` equal to `VALIDATION_FAILED`, `details` naming
`roomTypeId` (the existing `error.validation.must_be_uuid` sentence),
and a fresh `traceId`, so the in-memory store refuses what the Postgres
store already refuses through the driver's `22P02` answer. Given
`roomTypeId` is a UUID for which no rate price row exists in any plan;
then the write is refused with exactly one HTTP 404 carrying
`code` equal to `NOT_FOUND`, `details` naming `roomTypeId`, one plain
catalogue sentence naming the type, and a fresh `traceId`. In both
cases no restriction row is appended or overwritten and no
`restriction-changed` event is emitted, so the stored restriction set is
unchanged and no window can exist that matches nothing. Given a UUID
that at least one plan prices for at least one night; then the window is
stored and `CheckRestrictions` applies it exactly as today, whatever the
plan's `defaultUnits` is or is not. "Priced" means a rate price row,
never a plan default.
Traces to: `AC-RTE-7`; FR-RTE-4; `BR-10`, `BR-44`, `BR-68`.

FR-RTE-8 — The availability count is the server's plan default, never
the request's `totalUnits`.
Given `CheckSellableCount` for a room type at least one price row
mentions; when the request carries `totalUnits` as an integer at or
above zero; then the answer is the plan default the server records for
that type — the first plan in name order that prices the type and
carries a `defaultUnits` — else `0`, and the field neither raises nor
lowers any count, so a large value buys no extra availability and a
small or zero value hides none; when the field is absent; then the
answer is the same plan default, else `0`. Given the field is present
and is not an integer at or above zero; then the read is refused with
exactly one HTTP 400 carrying `VALIDATION_FAILED`, `details` naming
`totalUnits`, the existing `rates.validation.total_units` sentence, and
a fresh `traceId`. Given the room type has no price row at all; then the
read is refused with exactly one HTTP 404 carrying `NOT_FOUND` and
`details` naming the type, whether or not `totalUnits` is present, so an
unknown type never answers a count. The response shape, the per-date
count list, the date-order refusal, and both stores stay as today, and
the reservation ceiling #631 derives is untouched.
Traces to: `AC-RTE-8`; FR-RTE-2; `BR-9`, `BR-47`, `BR-68` (Refs #631).

FR-RTE-9 — A quote the service cannot represent is refused, never
wrapped.
Given `QuotePrice` whose nights, prices, and discount are otherwise
valid; when the nightly sum, the percent multiplication, or the amount
subtraction would leave the `int64` range; then the quote is refused
with exactly one HTTP 422 carrying the shared envelope with `code` equal
to `STATE_ILLEGAL`, `details` naming `roomTypeId` and carrying
`reason: "total_overflow"`, one plain catalogue sentence, and a fresh
`traceId`, and no wrapped, negative, or truncated `totalMinor` and no
partial nights list come back, so no unquotable stay can freeze a price
basis (#632) or become a room charge (D-24). Given every step stays
inside the range; then the answer is byte-identical to today — the same
nightly breakdown, the same truncated integer percentage result, and the
same non-negative clamp after an amount discount — and the 730-night
range cap is unchanged. The guard is a code rule, not a stored-price
ceiling: no write-time price bound, migration, or configuration is
added, and both stores refuse identically.
Traces to: `AC-RTE-9`; FR-RTE-1, FR-RTE-3, FR-RTE-5;
`BR-13`, `BR-14`, `BR-52`, `BR-68` (Refs #632).

FR-RTE-10 — Rate-plan text carries one declared bound each and is text
when it says so.
Given `UpsertRatePlan`; when `name` is at most 64 characters and
`description` is at most 2 000 characters or absent, both counted in
Unicode code points on the value as stored; then the plan is created or
updated exactly as today and the response carries the stored values.
When `name` or a present `description` exceeds its bound; then the write
is refused with exactly one HTTP 400 carrying `VALIDATION_FAILED`,
`details` naming the field, one plain catalogue sentence carrying the
bound through its placeholder, and a fresh `traceId`, and nothing is
stored, overwritten, or truncated. When a present `name` or
`description` is not a string; then the write is refused the same way
instead of the non-string description becoming an empty one. The bounds
are code constants applied inside both stores on write only, with no
migration, backfill, or read-time re-validation, and the plan's identity
and upsert semantics — name as the key, an update keeping the stored
`defaultUnits` when the request omits it — are unchanged.
Traces to: `AC-RTE-10`; FR-RTE-1; `NFR-I18N-1`; `BR-68`.

### 38.4 Non-functional requirements delta: no-change statement

No new NFR is added and no existing NFR changes. The NFRs above hold as
written for this change:

- Desk response (`NFR-PERF-1`, `NFR-PERF-2` hold): each new refusal is
  one comparison or one indexed lookup inside the request the service
  already serves — one plan-name read for the price-row test, one
  catalogue render, one checked add, multiply, and subtract per quoted
  night, and one code-point count per plan field — so no desk action
  gains a round trip, a scan, or a poll, and neither the desk target nor
  the report target moves.
- Internationalisation (`NFR-I18N-1` holds): every new refusal resolves
  through the message catalogue, no sentence renders an envelope code,
  status number, or stack trace, the bound sentence carries the bound
  through `{max}`, and the English and Vietnamese key sets stay at
  parity with matching placeholders, so
  `script/catalogue-coverage-check.sh` stays green.
- Transport bounds (`NFR-BND-1`..`NFR-BND-3` hold): no route, body
  ceiling, parse refusal, header, body-read, response-write, or idle
  bound moves; the plan bounds are field bounds inside the existing
  65 536-byte body ceiling.
- Concurrency and safety (`NFR-CON-1` holds): no new concurrent write
  path appears, the #631 count-and-insert comparison is untouched, and
  the quote guard touches only the value the request already computes, so
  nothing is claimed, locked, or serialised that is not today.
- Availability (`NFR-AVL-1` holds): every refusal is decided inside the
  service on-premise, so no caller gains a dependency or waits on
  anything outside the host.
- Audit and time (`NFR-AUD-1`, `NFR-TZ-1` hold): a refused write records
  nothing and emits no event, a committed write keeps its actor exactly
  as today, and dates keep their ISO form and hotel-local meaning.

The five rules are fixed code rules, not per-hotel configuration: the
fixed/configurable split in `docs/requirements/business-rules.md`
section 9 records them as fixed, so no owner setting, deployment file,
or environment variable carries a plan-name bound, a description bound,
a boolean requirement, a priced-type rule, or an overflow guard.

### 38.5 Traceability handoff for `qa-lead`

Each row traces to `AC-RTE-6`..`AC-RTE-10`, to this section's five FRs,
and to `BR-68`. Guards that exist are cited `file:line` against the tree
this requirement was written on; where no guard exists yet, the row
names the missing guard explicitly and the implementation PR creates it,
for `qa-lead` to re-pin at the merged head.

| Item | Guard (on disk today; a row marked missing is created by the implementation PR) | Handoff note for `qa-lead` |
|---|---|---|
| FR-RTE-6 boolean accepted | `services/rates/internal/handler/handler_test.go:116-137` (a `true` window is stored, an arrival inside it refuses `STATE_ILLEGAL` naming `closed-to-arrival`, an arrival outside passes); `services/rates/internal/store/postgres_test.go:112-134` (the same flow against the real schema); `services/rates/contract-tests/CheckRestrictions-closed-to-arrival.json` | Covered by re-run: the accepted-byte path and the refusal precedence do not move. The Postgres guard seeds no rate price, so the implementation PR must price the type before the restriction write (FR-RTE-7) without changing what the guard asserts |
| FR-RTE-6 non-boolean refused | `services/rates/internal/handler/handler_test.go:99-115` (the restriction write acceptance path the refusal must not break), `services/rates/internal/handler/handler_test.go:208-216` (the shared-envelope and `traceId` assertion shape reused) | Missing guard: `"true"`, `1`, `"yes"`, and `null` each answer 400 `VALIDATION_FAILED` with `details.field` `closedToArrival`, the plain sentence, and a fresh `traceId`; a following `CheckRestrictions` for those dates still allows, proving nothing was stored; the in-memory and Postgres stores refuse identically. Add the mirror case in `services/rates/internal/store/postgres_test.go` |
| FR-RTE-7 malformed id refused | `services/rates/internal/store/postgres.go:170-172` (the `22P02` answer the in-memory store must match); `services/rates/internal/handler/handler_test.go:99-115` and `store/postgres_test.go:91-111` (the accepted write path) | Missing guards: `not-a-uuid` → 400 `VALIDATION_FAILED` naming `roomTypeId` in both stores; an unpriced UUID → 404 `NOT_FOUND` naming `roomTypeId`; `CheckRestrictions` for that type still allows afterwards, proving no window was stored. `postgres_test.go:91-111` and `:112-134` write a restriction with no price row and must seed one first |
| FR-RTE-7 priced type accepted | `services/rates/internal/handler/handler_test.go:99-115`, `:116-137` (both seed a price through `seedLoop`, `:33-45`); `services/rates/internal/store/postgres_test.go:46-90` (price seeded before use) | Covered by re-run: an accepted window still applies as today, whatever the plan's `defaultUnits` is or is not (`store.go:313-327`) |
| FR-RTE-8 count is the plan default | `services/rates/internal/handler/handler_test.go:47-74` (sends `totalUnits: 1` and asserts three date entries; the plan default is 1, so the value is indistinguishable); `services/rates/internal/store/postgres_test.go:46-90` (passes `&units` and asserts `counts[0] == 2`, the same number the plan default carries) | Missing guards: a plan default of `4` with `totalUnits: 1` answers `4`; a priced type with no `defaultUnits` and `totalUnits: 9` answers `0`; a huge `totalUnits` changes nothing. Rewrite the Postgres guard to pass a `totalUnits` different from the plan default so the inert field is provable |
| FR-RTE-8 shape refusal and unknown type | `services/rates/internal/handler/handler.go:314-323` (the existing totalUnits shape check and `rates.validation.total_units` sentence); `services/rates/internal/store/store_test.go:21-49` (the not-yet-operational reason split) | Missing guards: `totalUnits: -1` and `totalUnits: "1"` → 400 naming `totalUnits`; an unpriced type with the field present → 404 `NOT_FOUND` naming the type (today 400 `rates.validation.no_inventory`, `store.go:367-369` / `postgres.go:405-407`), and the same answer with the field absent; both stores, and the contract fixture keeps passing with its field inert |
| FR-RTE-9 overflow refused | `services/rates/internal/store/store_test.go:71-95` (two nights total 24000), `:96-130` (the 730-night cap and its 731 refusal); `services/rates/internal/handler/handler_test.go:138-164` (amount discount floors at zero), `:165-195` (nightly breakdown sums to the total); `services/rates/internal/store/postgres_test.go:135-192` (both discounts), `:193-229` (Postgres breakdown) | Missing guards: two stored prices near `MaxInt64` → 422 `STATE_ILLEGAL`, `details.field` `roomTypeId`, `details.reason` `total_overflow`, nil quote with no total and no nights; a sum that survives the add but overflows the percent multiplication (`store.go:284`, `postgres.go:303`); both stores. Every existing quote guard must pass byte-identically, since the non-overflow arithmetic must not change |
| FR-RTE-10 plan bounds and types | `services/rates/internal/handler/handler_test.go:36` (plan create with a short description), `services/rates/contract-tests/UpsertRatePlan.json` (one string plan) | Missing guards: `name` of 64 code points accepted and 65 refused; `description` of 2 000 accepted and 2 001 refused; a non-string `description` (a number and an object) refused naming `description` instead of stored empty; a refused write stores nothing and an update leaves the stored row intact, in both stores. No truncation and no read-time re-validation |
| New catalogue keys and locale parity | `services/rates/internal/messages/messages_test.go:20-58` (byte-identical sample assertions), the catalogue at `services/rates/internal/messages/en.json:146-162` (the `rates.validation` and `rates.state` keys) | Missing: one plain key per new refusal wording (the boolean, the overflow, the field bound), added to the canonical `messages/en.json`, byte-identical in all eight runtime mirrors, and at parity in `messages/vi.json` with matching placeholders; `script/catalogue-coverage-check.sh` stays green and no sentence renders an envelope code |
| Contract lines and no new code token | `script/contract-check.sh` over `contracts/http/UpsertRestriction.json`, `CheckSellableCount.json`, `QuotePrice.json`, and `UpsertRatePlan.json`; fixtures `services/rates/contract-tests/*.json` | `architect` refreshes the `totalUnits` description (advisory-only), adds `NOT_FOUND` to `UpsertRestriction`'s error list, and adds `STATE_ILLEGAL` to `QuotePrice`'s; the fixture `CheckSellableCount.json` keeps `totalUnits: 1` and passes with the field inert. No new enum token |
| No-change gates (desk, data model, migrate, e2e) | `app/src/views/ManageView.vue` (the plan create and save calls), no migration file added under `services/rates/migrations/`, `script/e2e-desk-loop.sh:290`, `script/e2e-perf-check.sh:179` (both send `totalUnits` and assert status only) | Covered by re-run: no desk control, route, label, state, or copy changes; no schema or migration; the two e2e invocations keep answering 200 for a priced type while the field is inert. A new field, status, catalogue key, schema, or desk assertion is a re-tier finding (section 38.6) |

Per-flow implementation diagram (T2). The architecture-side view is the
LLD section 37 delta and the refreshed Rates flowcharts
(`docs/architecture/services/rates.md` sections 3-4); this is the
requirements-side view of the same flows, citing the code edges this
section was written against:

```mermaid
flowchart TD
    A[UpsertRestriction  handler.go:208-241] --> B{closedToArrival present and a JSON boolean}
    B -- non-boolean: string, number, null --> R1[400 VALIDATION_FAILED naming closedToArrival, plain sentence  handler.go:234 new]
    R1 --> N1[Nothing stored, no restriction-changed event  store.go:210-213, postgres.go:168-175]
    B -- yes or omitted --> C{roomTypeId a UUID}
    C -- no --> R2[400 VALIDATION_FAILED naming roomTypeId, must_be_uuid  postgres.go:170-172 already, store.go:198 new]
    C -- yes --> D{Any rate price row for the type}
    D -- no --> R3[404 NOT_FOUND naming roomTypeId  store.go:357-363 new, postgres.go:396-401 new]
    D -- yes --> E[Store the window and emit restriction-changed  store.go:210-213, postgres.go:168-175]
    E --> F[CheckRestrictions unchanged: STATE_ILLEGAL naming closed-to-arrival or min-stay  store.go:313-327]
    R2 --> N1
    R3 --> N1
    G[CheckSellableCount  handler.go:298-332] --> H{totalUnits present and an integer at or above zero}
    H -- no --> R4[400 VALIDATION_FAILED naming totalUnits, rates.validation.total_units  handler.go:315-323]
    H -- yes or absent --> I{Any rate price row for the type}
    I -- no --> R5[404 NOT_FOUND naming the type, with or without the field  store.go:364-369 new, postgres.go:402-406 new]
    I -- yes --> J[count is the first plan in name order with defaultUnits that prices the type, else 0  store.go:348-355, postgres.go:381-396]
    J --> K[200 counts exactly as today; totalUnits never read  handler.go:324-331]
    L[QuotePrice  handler.go:267-297] --> M{Sum, percent multiply, and amount subtract inside int64}
    M -- no --> R6[422 STATE_ILLEGAL naming roomTypeId, details.reason total_overflow, no total, no nights  store.go:274-289 new, postgres.go:289-308 new]
    M -- yes --> O[200 nights and total exactly as today  store.go:274-289]
    P[UpsertRatePlan  handler.go:157-177] --> Q{name and description are strings inside 64 and 2 000 code points}
    Q -- no --> R7[400 VALIDATION_FAILED naming the field, plain sentence carrying the bound  handler.go:158-163 new]
    Q -- yes --> S[Upsert exactly as today  store.go:161-176, postgres.go:83-113]
    R7 --> N2[Nothing stored, overwritten, or truncated]
```

Failure/rollback path: every refusal is decided before any write, so a
refused restriction, plan, or quote leaves no row appended, overwritten,
or truncated, no `restriction-changed` or `rate-plan-changed` event, and
no total served; `CheckRestrictions` still applies exactly the stored
windows it applied before, and `CheckSellableCount` still answers the
same counts for a priced type. The whole change reverts with the single
implementation PR — the boolean check, the priced-type check, the inert
`totalUnits` read, the overflow guard, the two bounds, the catalogue
keys, and the guards disappear together — and every request the service
accepted before is accepted again, with the coercion and the unchecked
arithmetic returning. No migration, backfill, or data repair is needed
in either direction, because no stored value is rewritten; a window
already stored with a coerced `false` and a price already stored above
the guard's range stay exactly as stored (R-23).

### 38.6 Explicitly not specified here (plus gate dependencies)

- Implementation — the boolean check, the priced-type check, the inert
  `totalUnits` read, the overflow guard, the two bounds, the catalogue
  keys, and the guards — is the downstream `dev` PR for #633, not this
  section.
- Acceptance criteria, the scope decision, and the recorded risk are
  `product-owner` work (`AC-RTE-6`..`AC-RTE-10`, D-42, R-23); the HLD
  section 29 and LLD section 37 deltas, the refreshed Rates flowcharts
  and error-mapping rows, and the contract description and error-list
  lines are `architect` work; the guard mapping above is `qa-lead` work
  (traceability matrix section 30); the release and rollback note is
  `release-manager` work. `spec-reviewer` gates the set.
- Refusal precedence between two invalid fields at once is not decided
  here: the existing required-field and date-shape refusals keep their
  order, and each new check sits where its field is read; no guard may
  depend on one refusal outranking another across fields.
- Out of scope: the Reservations-side availability decision (a separate
  issue), rate-plan semantics beyond the two text bounds (season and
  day granularity, plan precedence, discount stacking), a write-time
  price ceiling or a stored-price migration, removing `totalUnits` or
  `defaultUnits` from the contract (a later contract change), the
  `UpsertRatePrice` room-type shape check (the same class but not named
  by #633), any read-side re-validation or data repair, and the other
  audit findings.
- No UI contract section applies: no desk screen, control, route, state,
  catalogue key, or copy is added or changed, and no desk surface sends
  the two operations whose refusals move.
- No implementation PR opens until `SPEC-GATE PASS` on #633.

## 39. Room and room-type capacity is a whole number of at least 1 (Refs #637)

Requirements delta for the #637 change (audit finding M3, capacity
half): both room inventory writes carry a declared capacity rule the
service never enforces. `UpsertRoomType` and `UpsertRoom` keep a
`capacity` only when `typeof input.capacity === "number"`
(`services/rooms/src/store.ts:248`, `:279`; the same two lines in the
Postgres store at `services/rooms/src/pgstore.ts:146`, `:207`), so a
negative, zero, fractional, or non-finite value passes the check, and a
present non-number (`"2"`, `null`, `true`, `[2]`) fails it and is
silently dropped to the stored value and reported as success. The two
stores then do something different with an unusable value: the
in-memory store keeps it verbatim; Postgres writes it into an `INT`
column with no `CHECK` (`services/rooms/migrations/002_schema.sql:20`,
`:38`), so `2.5` is rounded by the assignment cast and `1e999` — which
`JSON.parse` turns into `Infinity` — fails the driver and surfaces as
the service's `INTERNAL_ERROR` 500 (`services/rooms/src/server.ts:91-100`)
instead of a refusal. Meanwhile the service's own contract already
declares the rule — `capacity` is `{"type": "integer", "minimum": 1}`
(`contracts/http/UpsertRoom.json:19`,
`contracts/http/UpsertRoomType.json:16`) — and the LLD already lists
`VALIDATION_FAILED` as the answer of both operations
(`docs/architecture/lld.md:236`). The desk is aligned except one
sentence: `ManageView` refuses anything outside its `1..20` form range
before it sends (`app/src/views/ManageView.vue:1071-1085`,
`:1300-1309`), while the onboarding wizard's capacity rule accepts a
whole number "of 0 or more" (`app/src/views/OnboardingView.vue:857-864`,
the sentence at `messages/en.json:700` and `messages/vi.json:700`). One
rule: a present capacity is a whole number of at least 1, or the write
is refused by name.

The scope decision, the accepted done-conditions, the UI contract, and
the recorded risk are `product-owner` work:
`docs/product/acceptance-criteria.md`
[section 31](../product/acceptance-criteria.md) (`AC-CAP-1`..`AC-CAP-4`,
with the `AC-RMS-4`, `AC-MANAGE-3`, `AC-MANAGE-4`, and `AC-DSK-10`
pointers), D-43 in `docs/project/decision-log.md`
[the decision log](../project/decision-log.md), and R-24 in
`docs/project/risk-register.md` [the risk register](../project/risk-register.md).
The architecture half is the HLD delta (`docs/architecture/hld.md`
[section 30](../architecture/hld.md)), the LLD delta
(`docs/architecture/lld.md` [section 38](../architecture/lld.md)), the
`errors[].when` lines in `contracts/http/UpsertRoom.json` and
`UpsertRoomType.json`, and the note in `docs/technical/api-spec.md`
[section 2](../technical/api-spec.md) — the sibling sections this change
set adds. Guard traceability is the `qa-lead` handoff
(`docs/testing/traceability-matrix.md`
[section 31](../testing/traceability-matrix.md), the sibling section
this change set adds); the release note and the rollback pointer are
the `release-manager` handoff. This section words the requirements
half: the decision (39.1), the explicit no-change statements (39.2),
the behaviour-scoped FRs (39.3), the NFR no-change statement (39.4),
the traceability handoff with its per-flow diagram (39.5), and the gate
dependencies plus the out-of-scope list (39.6). No `docs/README.md` row
flips: all three requirements files this change touches are already
`active`, and the index rows gain the section and rule references only.

The change is tier T2 as `product-owner` recorded: two existing
operations gain a caller-visible refusal for a value they used to store
or silently drop, and one reader-visible onboarding sentence changes;
no operation, route, request or response field, status set, schema
table, lifecycle state, migration, desk control, or print rule is added
or removed, and every refusal uses `VALIDATION_FAILED`, already in the
shared enum. The single reader-visible move carries a UI contract in
the product section 31, so no UI-contract gap applies.

### 39.1 Decision: one shared whole-number-of-at-least-1 check inside the store, before any write

As-built trace at this spec head (pre-change), read-only. The pins
below are the state this requirement was written against and are
refreshed at the merged head by `qa-lead`.

- **The check is a type assertion, not a rule.** `upsertRoomType`
  reads the name and actor through `requireString` and then keeps the
  capacity only when it is a `number`
  (`services/rooms/src/store.ts:239-248`); `upsertRoom` does the same
  (`:266-279`). The Postgres twins repeat the assertion
  (`services/rooms/src/pgstore.ts:146`, `:207`), so `-1`, `0`, `2.5`,
  `Infinity`, and `NaN` all pass the check in both stores. `NaN` only
  arrives through a direct store call (JSON cannot carry it), but
  `1e999` parses to `Infinity` in `JSON.parse`, so the HTTP surface
  reaches a non-finite value too.
- **Each store then does something different with an unusable value.**
  The in-memory store saves it verbatim in its `room_types` and `rooms`
  records (`store.ts:248`, `:279`); the Postgres store writes it into
  an `INT` column with no `CHECK`
  (`services/rooms/migrations/002_schema.sql:20`, `:38`), so a negative
  or zero is stored, `2.5` is rounded by the assignment cast
  (`pgstore.ts:164-178`, `:219-248`), and `Infinity` fails the driver
  and surfaces through the catch-all in `server.ts:91-100` as
  `INTERNAL_ERROR` 500. Two stores, two effects, and neither refuses a
  value the service's own contract forbids.
- **A present non-number is silently accepted as "no change".** A
  `capacity` of `"2"`, `null`, `true`, or `[2]` fails the `typeof`
  test and falls through to the stored value
  (`store.ts:248`, `:279`; the Postgres type update merges with
  `capacity ?? current.capacity` at `pgstore.ts:160`, the room update
  uses `COALESCE($5, capacity)` at `:221`, and a create writes `null`
  at `:245-248`), so the caller's unusable value is answered as success
  with the old or null capacity — the same fail-closed defect class
  #633, #639, and #640 closed elsewhere.
- **Omitting the field is how the desk says "leave it alone".** The
  same fallbacks are today's specified meaning: a create stores no
  capacity (`null`), and an update keeps the stored one
  (`store.ts:248`, `:279`; `pgstore.ts:160`, `:221`).
- **Both contracts and the LLD already promise the rule.**
  `UpsertRoom.json:19` and `UpsertRoomType.json:16` type `capacity` as
  an integer with a minimum of 1, and `lld.md:236` lists
  `VALIDATION_FAILED` as the answer of both operations; what the
  service actually answers today is the type assertion's outcome, and
  each contract's `VALIDATION_FAILED` line names only the
  missing-required-field case (`UpsertRoom.json:37`,
  `UpsertRoomType.json:35`).
- **No desk surface offers an unusable value, except one.** `ManageView`
  refuses anything outside `1..20` before it sends
  (`app/src/views/ManageView.vue:1071-1085` for a room type,
  `:1300-1309` for a room), and the contract fixtures, the e2e scripts,
  and the deployment set all send whole numbers
  (`services/rooms/contract-tests/UpsertRoom.json`,
  `UpsertRoomType.json`; `script/e2e-desk-loop.sh:271`;
  `deploy/config/hotel.example.json:23-25`). The exception is the
  onboarding wizard, whose capacity rule accepts any run of digits —
  `0` included (`app/src/views/OnboardingView.vue:579-581`,
  `:857-864`) — and posts `Number(...)` of it (`:915-917`), so a
  manager who types `0` there would newly meet a server refusal.
- **No guard drives an unusable capacity.** The Rooms suites on disk
  send whole capacities only — `services/rooms/src/server.test.ts:268-303`
  (capacity `2` stored and re-read), `:355-368` (capacity `4` answered
  by `UpsertRoomType` and read by `ListRoomTypes`),
  `services/rooms/src/pgstore.test.ts:25-31` and `:232` (capacity `2`
  through the Postgres store) — so today's suite cannot tell a refusal
  from a value silently kept or dropped.

The decided behaviour, in five parts:

1. **A present capacity is a whole number of at least 1.** It must be a
   JSON number whose value is an integer (`Number.isInteger`) and at or
   above `1`; no upper bound is added, so `1`, `2`, and `21` are all
   stored verbatim and read back unchanged, because the contract sets
   only a minimum and the manage form's `1..20` stays a client sanity
   bound (`FR-MGMT-3`, `AC-MANAGE-3`), never a server rule. A whole
   value written with a decimal point (`2.0`) counts as whole, exactly
   as it already would after JSON parsing.
2. **An omitted capacity keeps today's meaning.** A create stores no
   capacity (`null`), and an update keeps the stored one, because
   omitting the field is how the desk says "leave this alone"; a
   present `null` is a caller's mistake, not an omission, and is
   refused under part 3.
3. **An unusable capacity is refused by name, never coerced or
   dropped.** A negative (`-1`), zero (`0`), fractional (`2.5`),
   non-finite (`1e999` over HTTP, `Infinity` directly), `NaN` (a direct
   store call), or non-number (`"2"`, `null`, `true`, `[2]`) value is
   refused with `VALIDATION_FAILED` (400), `details.field` `capacity`,
   and one plain catalogue sentence stating the whole-number-of-at-least-1
   rule, in both `UpsertRoom` and `UpsertRoomType` and in both stores.
   Nothing is written: no row is created, an existing row keeps every
   one of its fields and its state, and no `room-upserted` event is
   emitted, so a refused write can never be read as a successful save.
   The same request gets the same answer from both stores, and a value
   this service can name never becomes an `INTERNAL_ERROR` 500.
4. **One shared check inside the store, before any write.** The rule is
   a single module-level check beside the existing `requireString` and
   `requireDate` helpers (`services/rooms/src/store.ts:98-110`), used
   by `RoomStore` and `PostgresRoomStore` before they build a record or
   open a transaction, so the two answers agree by construction and the
   store chosen at boot is not observable in the capacity. It is module
   logic, not schema: no migration, `CHECK` constraint, backfill,
   truncation, or read-time re-validation is added, and a value already
   stored outside the rule keeps reading exactly as today (R-24).
5. **The onboarding wizard's sentence matches the floor.** Its capacity
   rule accepts a whole number of at least 1, or empty for "no
   capacity", and refuses anything else in plain words before it sends
   anything, in English and Vietnamese; the refusal resolves through the
   existing `desk.onboarding.capacity_invalid` key, whose sentence is
   updated in the canonical catalogue and, byte-identically, in every
   runtime mirror, with the Vietnamese sentence at parity. The manage
   screen's own `1..20` rule, its sentences, and every other wizard
   field keep working exactly as today.

Named consequences, not decided here: values already stored outside the
rule — a negative, zero, rounded fraction, or `Infinity` accepted by an
earlier release — are neither rewritten nor repaired and keep reading
exactly as today, so a manager who wants one corrected re-saves the
room or type; `features` stays unbounded, its 65 536-byte body ceiling
(#630) being its only bound (superseded for `features` by section 43,
`FR-FEA-1`..`FR-FEA-4`, `BR-73`, `AC-FEA-1`..`AC-FEA-3`, Refs #774: a
present `features` carries the declared object bound while the capacity
rule and every other part of this clause stand); and the `ReleaseRoom`
path, its targets, and `ALLOWED_TRANSITIONS` are untouched by this
change (section 24; `FR-REA-1`, `FR-REA-3`).

### 39.2 Explicit no-change statements

- `FR-RMS-4` and `FR-MGMT-3` keep their capability wording. They already
  promise that a saved capacity appears in the inventory and that the
  type form sends only the filled fields; this change makes the service
  honour the contract those FRs sit on rather than widening them, so the
  new obligations live in `FR-CAP-1`..`FR-CAP-4` (`BR-69`), and both
  capability statements gain an amendment pointer only.
- `BR-30` stands as written ("capacity … saved per room and room type
  appear[s] in the room inventory"); the new rule is `BR-69`
  (`docs/requirements/business-rules.md` section 6), and section 9
  records it as a fixed code rule rather than a per-hotel setting.
- `FR-RMS-1`, `FR-RMS-2`, `FR-RMS-3`, and the state vocabulary stand: no
  room state is added, removed, or renamed and no state-machine
  transition moves.
- `NFR-CON-1` holds: no booking, availability, or room-assignment
  decision is touched, the #631 ceiling is derived exactly as today, and
  the new check is one comparison before a write the service already
  makes.
- `NFR-PERF-1` and `NFR-PERF-2` hold: one integer test per write on the
  request the service already serves — no round trip, no poll, no extra
  screen read, and no new blocking.
- `NFR-AVL-1` holds: the refusal is decided inside the service
  on-premise, so no caller gains a dependency outside the host.
- `NFR-I18N-1` holds: the server refusal resolves through the message
  catalogue and renders no envelope code, status number, or stack text;
  the wizard sentence is updated in the canonical catalogue, all eight
  byte-identical runtime mirrors, and the Vietnamese catalogue at
  parity, so `script/catalogue-coverage-check.sh` stays green.
- `NFR-BND-1`..`NFR-BND-3` hold: no route, body ceiling, parse refusal,
  or server bound moves; the capacity rule is a field rule inside an
  already-bounded body.
- `NFR-AUD-1` and `NFR-TZ-1` hold: a refused write stores nothing and
  emits no event, a committed write records its actor exactly as today,
  and no date or display form changes.
- Response shapes and statuses are unchanged. `UpsertRoomType` still
  answers `id`, `name`, `capacity`, `bedType`, `features`;
  `UpsertRoom` still answers `id`, `number`, `roomTypeId`, `state`; no
  response field is added, lost, or renamed, and no accepted request
  changes status or body.
- The error vocabulary is unchanged. No code token is added to the
  shared contract enum, and `VALIDATION_FAILED` keeps its meaning; the
  two contracts' `errors[].when` lines gain the capacity case, which is
  `architect` work.
- No data model change: no table, column, migration, `CHECK`, backfill,
  truncation, stored value, or data-dictionary entry is added or
  changed by the implementation, and no stored row is rewritten.
- No upper bound is added. The contract sets a minimum only, and the
  `1..20` range the manage form enforces stays a client sanity bound.
- `features` stays unbounded: both contracts say
  `additionalProperties: true`, and the body ceiling is its only bound.
  (Superseded for `features` by section 43, `FR-FEA-1`..`FR-FEA-4`,
  `BR-73`, `AC-FEA-1`..`AC-FEA-3`, Refs #774: a present `features`
  carries the declared object bound; the rest of this clause stands.)
- The release path and the transition table are untouched:
  `ReleaseRoom`'s explicit `toState`, `vacant-inspected` as a release
  target, and `ALLOWED_TRANSITIONS` keep their meaning, and the
  release-target enum is not narrowed here.
- The FR capability rows are unchanged: this constrains two existing
  writes, not a new capability, so the 40-capability count in section 4
  stands; the two handoff rows gain only the capacity clause.

### 39.3 Behaviour-scoped functional requirements

Ids use the `CAP` (capacity) namespace, continuing the slice-scoped
pattern of sections 10–38; `RMS` stays the room-inventory namespace,
`MGMT` the desk management screen, and `OVB` the booking guard. Each of
the four behaviour-scoped requirements maps to an accepted done-condition
in `AC-CAP-1`..`AC-CAP-4`.

FR-CAP-1 — A whole capacity of at least 1 is stored verbatim.
Given an `UpsertRoomType` or `UpsertRoom` write with `capacity` present
as an integer at or above `1`; when the write is accepted; then the
value is stored verbatim and comes back unchanged — the
`UpsertRoomType` response carries it and the next `ListRoomTypes` read
returns it for a room type, and a room's stored value is readable from
its row exactly as today — including a value above the manage form's
`20` sanity bound such as `21`, and every other field is written exactly
as today. Given `capacity` is omitted; then a create stores no capacity
and an update keeps the stored one, and no state, number, floor, bed
type, or features value moves. Traces to: `AC-CAP-1`; FR-RMS-4,
FR-MGMT-3, FR-ADM-3; `BR-69`.

FR-CAP-2 — An unusable capacity is refused by name in both operations
and both stores, with nothing written.
Given an `UpsertRoomType` or `UpsertRoom` write with `capacity` present;
when the value is negative (`-1`), zero (`0`), fractional (`2.5`),
non-finite (`1e999` over HTTP, `Infinity` directly), `NaN` (a direct
store call), or any non-number (`"2"`, `null`, `true`, `[2]`); then the
write is refused with `VALIDATION_FAILED` (400), `details.field`
`capacity`, and one plain catalogue sentence stating the rule; nothing
is created or overwritten, an existing room or type keeps every stored
field and its state, no `room-upserted` event is emitted, and the same
request gets the same answer from the in-memory and the Postgres store —
never a success carrying the old value, and never an `INTERNAL_ERROR`
500. Traces to: `AC-CAP-2`; FR-RMS-4, FR-MGMT-3, FR-ADM-3;
NFR-I18N-1; `BR-69`.

FR-CAP-3 — The rule is one shared check inside the store, and the
stored rows do not move.
Given either store; when a write is refused under FR-CAP-2; then it is
refused by the same module-level check that `RoomStore` and
`PostgresRoomStore` both run before they build a record or open a
transaction, so the store chosen at boot is not observable in the
capacity answer or in the stored value; the stored rows are byte-identical
to before the request, and a capacity stored before this change —
whatever value it carries — keeps reading exactly as today, because no
migration, `CHECK` constraint, backfill, truncation, or read-time
re-validation exists. Given an accepted request runs against both
stores; then both answer the same status and store the same value.
Traces to: `AC-CAP-3`, `AC-CAP-1`; FR-RMS-4; NFR-CON-1; `BR-69`.

FR-CAP-4 — The onboarding wizard refuses a capacity below the server
floor before sending, in both locales.
Given the onboarding wizard's step 3; when a manager enters a capacity;
then the field's rule matches the server floor — a whole number of `1`
or more, or empty for "no capacity" — and a value outside it (`0`, a
fraction, a negative number, or non-digits) is refused in plain words
before anything is sent, in English and Vietnamese, naming the capacity
field; the manage screen's own `1..20` rule, its sentences, and every
other wizard field keep working exactly as today. Traces to:
`AC-CAP-4`; FR-ADM-3, FR-MGMT-3; NFR-I18N-1; `BR-69`.

### 39.4 Non-functional requirements delta: no-change statement

No new NFR is added and no existing NFR changes. The NFRs above hold as
written for this change:

- Response performance (`NFR-PERF-1`, `NFR-PERF-2` hold): the rule is
  one integer test per write inside the request the service already
  serves — no round trip, no scan, no poll, and no new screen read — so
  neither the desk target nor the report target moves.
- Concurrency and safety (`NFR-CON-1` hold): no new concurrent write
  path appears, the #631 count-and-insert comparison is untouched, and
  the check runs before any write, so nothing is claimed, locked, or
  serialised that is not today.
- Availability (`NFR-AVL-1` holds): every refusal is decided inside the
  service on-premise, so no caller gains a dependency outside the host.
- Internationalisation (`NFR-I18N-1` holds): the new server refusal and
  the updated wizard sentence resolve through the message catalogue, no
  sentence renders an envelope code, status number, or stack text, and
  the English and Vietnamese key sets stay at parity with matching
  placeholders, so `script/catalogue-coverage-check.sh` stays green.
- Transport bounds (`NFR-BND-1`..`NFR-BND-3` hold): no route, body
  ceiling, parse refusal, header, body-read, response-write, or idle
  bound moves; the capacity rule is a field rule inside the existing
  65 536-byte body ceiling.
- Audit and time (`NFR-AUD-1`, `NFR-TZ-1` hold): a refused write records
  nothing and emits no event, a committed write keeps its actor exactly
  as today, and no date or display form changes.

The capacity floor is a fixed code rule, not per-hotel configuration:
the fixed/configurable split in `docs/requirements/business-rules.md`
section 9 records it as fixed, so no owner setting, deployment file, or
environment variable carries it.

### 39.5 Traceability handoff for `qa-lead`

Each row traces to `AC-CAP-1`..`AC-CAP-4`, to this section's four FRs,
and to `BR-69`. Guards that exist are cited `file:line` against the tree
this requirement was written on; where no guard exists yet, the row
names the missing guard explicitly and the implementation PR creates it,
for `qa-lead` to re-pin at the merged head.

| Item | Guard (on disk today; a row marked missing is created by the implementation PR) | Handoff note for `qa-lead` |
|---|---|---|
| FR-CAP-1 a whole capacity round-trips | `services/rooms/src/server.test.ts:268-303` (capacity `2` sent to `UpsertRoomType` and carried by the sellability reply), `:355-368` (capacity `4` answered by `UpsertRoomType` and read back by `ListRoomTypes`); `services/rooms/src/pgstore.test.ts:25-31` (capacity `2` persisted), `:232` (capacity `2` seeded on the Postgres store); `app/src/views/OnboardingView.test.ts:674-711` (the wizard posts `capacity: 2`) | Missing guard `C1`: `1` and `21` accepted on both `UpsertRoomType` and `UpsertRoom`, stored verbatim and read back unchanged above the form's `20` bound; an omitted capacity on a create stores none and on an update keeps the stored one. The existing round-trip guards must pass without an assertion change |
| FR-CAP-2 every unusable value refused | `services/rooms/src/server.test.ts:227-238` (the 400 envelope with `details.field` for a missing `actor`), `:789-800` and the fault-store cases after it (an unexpected exception answers `INTERNAL_ERROR`, not `VALIDATION_FAILED`) | Missing guard `C2`: `-1`, `0`, `2.5`, `1e999` (raw JSON so `JSON.parse` yields `Infinity`), `Infinity` and `NaN` through a direct store call, `"2"`, `null`, `true`, and `[2]` each answer 400 `VALIDATION_FAILED`, `details.field` `capacity`, the plain sentence, and a fresh `traceId`, on both operations and both stores; never a 5xx, and never a success carrying the old value |
| FR-CAP-2 nothing written and no event | `services/rooms/src/server.test.ts:227-238` (the refusal is answered before any store call), `services/rooms/src/pgstore.test.ts:25-31` (a write's stored row and its outbox event are asserted) | Missing guard `C3`: an existing room or type is written, then a refused update for each value in `C2` leaves the row's every field and state byte-identical, the outbox holds no new `room-upserted`, and a refused create leaves no row at all; both stores |
| FR-CAP-3 one shared check; stored values unchanged | `services/rooms/src/store.ts:98-110` (the shared `requireDate`/`requireString` helper shape the check joins); `services/rooms/src/pgstore.test.ts:25-31` (the Postgres store reads back what it wrote) | Missing guard `C4`: the same accepted request against both stores answers the same status and value, and each refusal is the same code, field, and sentence; a value stored before the change (for example `0`) still reads back unchanged, proving no read-time re-validation. No migration file is added under `services/rooms/migrations/` for this change |
| FR-CAP-4 the wizard refuses below 1 | `app/src/views/OnboardingView.test.ts:579-598` (a refused step renders its plain sentence and sends no `UpsertRoomType`/`UpsertRoom`), `:601-620`, `:622-649`, `:651-670` (the same zero-request pattern for other fields), `:674-711` (the accepted payload) | Missing guard `C5`: a capacity of `0`, `2.5`, `-1`, and `abc` each renders the plain capacity sentence, keeps the wizard on step 3, and sends no request; an empty capacity sends no `capacity` member; the Vietnamese locale renders its own sentence; the manage screen's `1..20` guards (`app/src/views/ManageView.test.ts:414-433`) pass unchanged |
| The catalogue sentence and locale parity | `script/catalogue-coverage-check.sh`; `messages/en.json:700` (the `desk.onboarding.capacity_invalid` sentence, byte-identical in the eight runtime mirrors), `messages/vi.json:700` (its Vietnamese twin) | Missing: the wizard sentence updated in the canonical catalogue and all eight byte-identical mirrors, at parity in `messages/vi.json`; one new plain server sentence key for the capacity refusal, added the same way; the check stays green and no sentence renders an envelope code |
| Contract lines and no new code token | `script/contract-check.sh` over `contracts/http/UpsertRoom.json` and `UpsertRoomType.json`; fixtures `services/rooms/contract-tests/UpsertRoom.json`, `UpsertRoomType.json` | `architect` adds the capacity case to each `errors[].when` line; the fixtures keep their whole-number capacities and pass unchanged. No new enum token, and no request or response field moves |
| No-change gates (data model, state machine, release path, desk, e2e) | no migration file under `services/rooms/migrations/` for this change; `services/rooms/src/server.test.ts` state-transition and release suites; `app/src/views/ManageView.test.ts:414-433`; `app/e2e/manage.spec.ts:78-89`; `script/e2e-desk-loop.sh:271` | Covered by re-run: no schema, migration, state, release target, desk control, route, label, state, or copy changes; the manage form's `1..20` refusal and the e2e write of capacity `2` stay as they are. A new field, status, catalogue key outside the two named, schema, or desk assertion is a re-tier finding (section 39.6) |

Per-flow implementation diagram (T2). The architecture-side view is the
LLD section 38 delta and the refreshed inventory-write edges on
`docs/architecture/services/rooms.md`; the reader-visible view is the
UI contract in the product section 31. This is the requirements-side
view of the same flows, citing the code edges this section was written
against:

```mermaid
flowchart TD
    A[Desk or wizard posts UpsertRoomType or UpsertRoom  server.ts:139-160, ManageView.vue:1071-1085, :1300-1309, OnboardingView.vue:915-917] --> B{capacity present}
    B -- omitted --> C[Store as today: create stores null, update keeps the stored value  store.ts:248, :279, pgstore.ts:160, :221, :245-248]
    B -- present --> D{An integer at or above 1  new shared check in store.ts}
    D -- no: negative, zero, fractional, non-finite, NaN, non-number --> R1[400 VALIDATION_FAILED naming capacity, one plain sentence  new]
    R1 --> N1[Nothing written, existing row keeps every field and state, no room-upserted event  store.ts:257-263, :289-295, pgstore.ts:152-201, :213-267]
    D -- yes --> E[Store the value verbatim, then emit room-upserted  store.ts:248-263, :279-295, pgstore.ts:146-201, :207-267]
    E --> F[200 with today's response fields; the next read returns the stored value  server.ts:139-160]
    G[Onboarding wizard step 3  OnboardingView.vue:857-864] --> H{A whole number of at least 1, or empty}
    H -- no --> R2[Plain capacity sentence, nothing sent  messages/en.json:700, messages/vi.json:700]
    H -- yes --> I[Continue the step and post the types, then the rooms  OnboardingView.vue:915-917]
    R2 --> J[Manager corrects the field on step 3; no UpsertRoomType or UpsertRoom call is made]
```

Failure/rollback path: every refusal is decided before any write, so a
refused upsert creates no row, overwrites no field, and emits no
`room-upserted` event; a non-finite value that used to reach the driver
now stops at the shared check instead of answering an
`INTERNAL_ERROR` 500. The wizard refuses below `1` in plain words and
sends nothing, so the desk cannot reach the server refusal from its own
screens. The whole change reverts with the single implementation PR —
the shared check and the guards disappear together, the type assertion
(`typeof input.capacity === "number"`) and the wizard's `0`-accepting
sentence return, and every request the service accepted before is
accepted again. No migration, `CHECK`, backfill, or data repair exists
in either direction, so a capacity already stored outside the rule keeps
reading exactly as stored (R-24).

### 39.6 Explicitly not specified here (plus gate dependencies)

- Implementation — the shared check, the two call sites, the catalogue
  sentence, the wizard rule, and the guards — is the downstream `dev`
  PR for #637, not this section.
- Acceptance criteria, the scope decision, the UI contract, and the
  recorded risk are `product-owner` work
  (`AC-CAP-1`..`AC-CAP-4`, D-43, R-24); the HLD section 30 and LLD
  section 38 deltas, the contract `errors[].when` lines, and the
  `docs/technical/api-spec.md` section 2 note are `architect` work; the
  guard mapping above is `qa-lead` work (traceability matrix section
  31); the release and rollback note is `release-manager` work.
  `spec-reviewer` gates the set.
- Refusal precedence between two invalid fields at once is not decided
  here: the existing `requireString` refusals for `name`, `number`,
  `roomType`, and `actor` keep their order, and the capacity check sits
  where its field is read; no guard may depend on one refusal
  outranking another across fields.
- Out of scope: routing `releaseRoom` through `ALLOWED_TRANSITIONS` and
  every other change to the transition table or release targets; the
  release-target enum narrowing (`vacant-clean`, `out-of-order`); a
  bound on `features` (superseded by section 43, Refs #774, which owns
  that bound); an upper capacity bound; a migration, `CHECK`,
  backfill, truncation, or read-time re-validation; repairing values
  already stored outside the rule; the sellability fix (#636, landed);
  and the other audit findings.
- No UI contract gap applies: the one reader-visible move — the
  onboarding capacity sentence — carries a UI contract in the product
  section 31, and no route, shell, layout, component, token, or print
  surface changes.
- No implementation PR opens until `SPEC-GATE PASS` on #637.

## 40. Admin refuses to boot without its per-sale secrets (Refs #638)

Requirements delta for the #638 change (audit finding A1, security): two
Admin secrets fall back to published constants when their environment
variable is unset. The session signing key becomes
`"dev-only-change-me"` (`services/admin/src/store.ts:234`, the same
expression at `services/admin/src/pgstore.ts:72`), and the boot owner
secret becomes `"change-me"` (`services/admin/src/server.ts:119-123`,
seeded through `ensureBootUser`,
`services/admin/src/store.ts:262-280`). A deployment that forgets
either variable therefore boots instead of refusing — with a signing
key anyone can read in this repository, and an owner account whose
password is public — which is a fail-open default, not a dev
convenience. Boot order is store, migrations, seed, listen
(`services/admin/src/index.ts:16-38`), so a refusal placed at the top of
`main` has no side effect to undo and no port to close. Nothing in the
bundle provisions the signing key at all: `deploy/compose.yaml:141-149`
passes only `ADMIN_BOOT_IDENTITY` and `ADMIN_BOOT_SECRET` (with the
fallback `change-me-dev-only`), the CI e2e jobs set the boot secret only
(`.github/workflows/ci.yml:500`, `:575`, `:676`), no script under
`script/` names `ADMIN_TOKEN_KEY`, and both production gates check two
secrets and not three (`script/preflight.sh:63-73`,
`deploy/ansible/playbook.yaml:37-43`). Meanwhile every Admin suite
already passes an explicit key and seeds the owner directly
(`services/admin/src/server.test.ts:28-32`,
`services/admin/src/auth.test.ts:44-47`,
`services/admin/src/pgstore.test.ts:33-38`,
`services/admin/src/bodyBound.test.ts:112`,
`services/admin/src/migrate.test.ts:38-39`), so the no-environment path
is a test-path question, not an operation-coverage question. One rule:
no published default survives a boot, and one explicit switch is the
only way back.

The scope decision, the accepted done-conditions, and the recorded
risk are `product-owner` work: `docs/product/acceptance-criteria.md`
[section 32](../product/acceptance-criteria.md) (`AC-BOOT-1`..`AC-BOOT-5`),
D-44 in `docs/project/decision-log.md` [the decision log](../project/decision-log.md),
and R-25 in `docs/project/risk-register.md` [the risk register](../project/risk-register.md).
The architecture half is the HLD delta (`docs/architecture/hld.md`
[section 31](../architecture/hld.md)), the LLD delta
(`docs/architecture/lld.md` [section 39](../architecture/lld.md)) with
the boot-refusal diagram, and the refreshed Admin operations section —
the sibling sections this change set adds. The deployment, environment,
runbook, release, and rollback documents are `release-manager` work; the
bundle files and the boot guards are `dev` work; guard traceability is
the `qa-lead` handoff (`docs/testing/traceability-matrix.md`
[section 32](../testing/traceability-matrix.md), the sibling section
this change set adds). This section words the requirements half: the
decision (40.1), the explicit no-change statements (40.2), the
behaviour-scoped FRs (40.3), the NFR no-change statement (40.4), the
traceability handoff with its per-flow diagram (40.5), and the gate
dependencies plus the out-of-scope list (40.6). No `docs/README.md` row
flips: both requirements files this change touches are already
`active`, and the index rows gain the section and rule references only.

The change is tier T4 as `product-owner` recorded: a boot-time
behaviour change plus a deployment and environment contract change —
one new per-sale secret, one removed bundle fallback, and the
pre-flight/install/upgrade deltas that keep the gates honest. No new
subsystem, data model, lifecycle state, operation, contract field,
error code, schema, migration, desk screen, control, catalogue key, or
print rule is added, so the applicable lower set is T2 carried with the
T4 deployment, environment, runbook, release-note, and rollback deltas.
No ADR: no architectural decision moves — the signing key is
provisioned the way the two existing per-sale secrets already are, and
no subsystem, boundary, or data model changes.

### 40.1 Decision: fail closed at boot, with one explicit dev switch

As-built trace at this spec head (pre-change), read-only. The pins
below are the state this requirement was written against and are
refreshed at the merged head by `qa-lead`.

- **The signing key is load-bearing.** `signSessionToken` and
  `verifySessionToken` HMAC the token with `this.key`
  (`services/admin/src/store.ts:79-98`), and every authenticated call
  verifies through them (`store.ts:320-322`,
  `services/admin/src/pgstore.ts:163-176`). The signature covers only
  the token id, and that id is a random UUID resolved against a live
  session (`store.ts:309-318`, `pgstore.ts:168-176`), so a published
  key does not by itself mint a session — but it makes the signature
  prove nothing and leaves the token id as the only gate, which is
  exactly the value that leaks (a logged or pasted token, a browser
  history entry). The fail-open key is therefore a latent
  authentication bypass, not a cosmetic default.
- **The boot secret is the direct hole.** `bootStoreFromEnvironment`
  reads `ADMIN_BOOT_IDENTITY` (default `owner`) and `ADMIN_BOOT_SECRET`
  (default `change-me`) and seeds that account
  (`services/admin/src/server.ts:119-123`), storing only the secret's
  hash (`store.ts:262-280`). A boot on the default therefore creates a
  live owner account whose password is published — a full takeover of
  the booking, folio, and user-administration functions.
- **Nothing in the bundle provisions the signing key.**
  `deploy/compose.yaml:141-149` passes `ADMIN_BOOT_IDENTITY` and
  `ADMIN_BOOT_SECRET` (with the fallback `change-me-dev-only`) and
  never `ADMIN_TOKEN_KEY`; the CI e2e jobs set the boot secret only
  (`.github/workflows/ci.yml:500`, `:575`, `:676`); no script under
  `script/` names it. Every installation built from this bundle
  therefore signs sessions with the published default today.
- **Both production gates check two secrets, not three.**
  `script/preflight.sh:56-73` and the Ansible pre-check
  (`deploy/ansible/playbook.yaml:37-43`) refuse a default
  `DB_PASSWORD` or `ADMIN_BOOT_SECRET` and never look at the signing
  key, so an unprovisioned key passes the install and the upgrade
  silently. The compose fallback `change-me-dev-only` is on both gates'
  denylist, so the boot-secret half is still stopped at the gate; the
  signing-key half is not.
- **Refusal can precede every side effect.** `main` builds the store,
  applies the Postgres migrations, calls `bootStoreFromEnvironment`,
  and only then listens (`services/admin/src/index.ts:16-38`), so a
  check at the top of `main` runs before a connection, a migration, a
  seeded user, or an open port — and a container that cannot boot reads
  unhealthy instead of healthy with published credentials.
- **The suites never touch the fallbacks.** Every Admin suite passes an
  explicit key or seeds the owner directly
  (`services/admin/src/server.test.ts:28-32`,
  `auth.test.ts:44-47`, `pgstore.test.ts:33-38`,
  `bodyBound.test.ts:112`, `migrate.test.ts:38-39`), so a fail-closed
  boot breaks no existing guard and the no-environment path stays
  available behind the switch.

The decided behaviour, in five parts:

1. **Fail closed is the default.** Outside the explicit switch, Admin
   refuses to boot when `ADMIN_TOKEN_KEY` or `ADMIN_BOOT_SECRET` is
   unset or empty, and no fallback constant exists on that path.
2. **One explicit switch re-opens the dev defaults.**
   `ADMIN_DEV_MODE=1` is the only way to run on them: it is read by the
   Admin service alone; a missing key uses `dev-only-change-me`, a
   missing boot secret uses `change-me`, a provided value still wins,
   and the boot logs one warning naming the switch and both fallbacks
   in use. Any other value — absent, empty, `0`, or anything else —
   gets the fail-closed rules unchanged. `NODE_ENV` decides nothing in
   either direction: the production image sets it
   (`services/admin/Dockerfile:13`) and a local run does not, so a gate
   on it would either re-open the hole for a host that forgets it or
   break the local path.
3. **A published default is not a secret.** Outside the switch, both
   secrets also refuse the deployment's existing denylist —
   `change-me`, `change-me-dev-only`, `password`, `hotel`,
   `hotel-dev-only` (`script/preflight.sh:56-61`) — so the compose
   fallback can no longer reach a running service as an owner password.
   The check uses one list, applies to both secrets, and never prints
   the offending value.
4. **Refuse before any side effect and before the port opens.** The
   check runs at the top of the boot, before the store is built, a
   migration is applied, a user is seeded, or the server listens. It
   exits non-zero and prints one plain English operator line naming the
   unusable variable and the two ways forward (provision the per-sale
   secret, or set the switch for dev/test), never a secret value; no
   owner account is created, `/healthz` never answers, and no request
   is ever signed or verified with a fallback key.
5. **The signing key becomes the third per-sale secret in the same
   release.** `ADMIN_TOKEN_KEY` is provisioned and gated exactly like
   `DB_PASSWORD` and `ADMIN_BOOT_SECRET`: the bundle passes it,
   `deploy/compose.yaml` stops supplying a fallback for either Admin
   secret, `script/preflight.sh` and the Ansible pre-check add it to
   the denylist, the install, upgrade, demo, and e2e entry points carry
   it, and the two production gates refuse a boot with `ADMIN_DEV_MODE`
   set, so the switch cannot travel into a sale. The first boot with a
   real key invalidates any session token minted with the old default,
   so staff sign in again once — bounded by the 15-minute idle rule and
   expected, not a defect.

Named consequences, not decided here: an existing installation that
relied on either default now refuses to boot until it provisions the
variable, so an upgrade that skips `ADMIN_TOKEN_KEY` leaves the desk
unable to sign in (R-25); the rollback is the single implementation PR,
which restores the published defaults and therefore re-opens the
fail-open boot for that release, making it an emergency measure until a
corrected release ships; and a deployment that keeps the extra
`ADMIN_TOKEN_KEY` in its env file is unaffected by a rollback because
the old code ignores it.

### 40.2 Explicit no-change statements

- `FR-ADM-1`, `FR-ADM-2`, and `FR-ADM-4` keep their capability
  wording. They already promise that an owner signs in and administers
  the hotel; this change makes the sign-in service refuse a boot it
  cannot secure rather than widening them, so the new obligations live
  in `FR-BOOT-1`..`FR-BOOT-5` (`BR-70`), and the capability statements
  gain an amendment pointer only.
- `BR-35` and `BR-42` stand as written: the three roles, their reach,
  the 5-strike lockout, and the 15-minute idle sign-out are untouched.
  The new rule is `BR-70` (`docs/requirements/business-rules.md`
  section 8), and section 9 records the boot secrets as
  deployment-provided fixed inputs rather than per-hotel settings.
- `NFR-SEC-1` holds: no function's role reach moves, and no guest
  sign-in appears.
- `NFR-SEC-2` holds: sign-in, lockout, idle expiry, token verification,
  revocation, and role authorization are unchanged; only the source of
  the key a token is signed and verified with at boot changes.
- `NFR-DEP-1` holds: one installation still serves one property, and
  the refusal is decided inside the service on-premise, so no caller
  gains a dependency outside the host.
- `NFR-AVL-1` holds: no runtime availability path or offline-first read
  moves; a boot that would have been insecure now stops instead of
  serving.
- `NFR-AUD-1` holds: the boot seed keeps its server-side `boot` actor
  (`services/admin/src/store.ts:262-280`), a refused boot writes no
  audit entry, and no recorded shape changes.
- `NFR-I18N-1` holds: the refusal line is a boot-time operator log line
  in plain English, not a reader-visible desk sentence, so no catalogue
  key, Vietnamese twin, or message mirror is added, and no sentence
  renders an envelope code, status number, or stack text.
- `NFR-BND-1`..`NFR-BND-3` hold: no route, body ceiling, parse refusal,
  or server bound moves, and a boot that succeeds keeps `/healthz` and
  every operation exactly as today.
- Response shapes and statuses are unchanged. `SignIn`,
  `GetHotelConfig`, `UpdateHotelConfig`, and every other operation keep
  their status set, envelope, and fields; no code token is added to the
  shared contract enum, and no contract file changes.
- No data model change: no table, column, migration, `CHECK`, backfill,
  or stored value is added, changed, or rewritten.
- No reader-visible surface changes: no route, shell, layout, control,
  screen state, copy sentence, print rule, or e2e desk step moves.
- The release path has no data migration: the whole change reverts with
  the single implementation PR.
- The FR capability rows are unchanged: this constrains a boot, not a
  new capability, so the capability count and the section 4 handoff
  rows stand.

### 40.3 Behaviour-scoped functional requirements

Ids use the `BOOT` namespace, continuing the slice-scoped pattern of
sections 10–39; `ADM` stays the administration namespace and `SEC` the
identity namespace. Each of the five behaviour-scoped requirements maps
to one accepted done-condition in `AC-BOOT-1`..`AC-BOOT-5`.

FR-BOOT-1 — A boot without a signing key is refused before any side
effect.
Given the Admin service started outside `ADMIN_DEV_MODE=1`; when
`ADMIN_TOKEN_KEY` is unset or empty; then the process exits non-zero
before it builds the store, connects to Postgres, applies a migration,
seeds a user, or listens, prints one plain English operator line naming
`ADMIN_TOKEN_KEY` and the two ways forward and never its value, answers
no request, and signs or verifies no token with a fallback key. Given a
provisioned non-default key; then the service boots exactly as today
and signs and verifies with that key. Traces to: `AC-BOOT-1`; FR-ADM-2;
NFR-SEC-1; NFR-SEC-2; `BR-70`.

FR-BOOT-2 — A boot without a usable boot secret is refused, and no
published default seeds an owner.
Given the Admin service started outside `ADMIN_DEV_MODE=1`; when
`ADMIN_BOOT_SECRET` is unset, empty, or holds a value on the
deployment's denylist (`change-me`, `change-me-dev-only`, `password`,
`hotel`, `hotel-dev-only`); then the process exits non-zero on the same
terms as `FR-BOOT-1` with one plain line naming `ADMIN_BOOT_SECRET` and
never the value, no owner account is created, and neither the
`change-me` seed nor the `change-me-dev-only` compose fallback can
reach a running service. Given a provisioned non-default value; then
the owner is seeded exactly as today, with the same `boot` actor and
hash-only storage. Traces to: `AC-BOOT-2`; FR-ADM-2; NFR-SEC-2;
NFR-DEP-1; `BR-70`.

FR-BOOT-3 — The explicit dev switch is the only path back to the dev
fallbacks.
Given the Admin service with `ADMIN_DEV_MODE=1`; when either variable
is absent; then a missing `ADMIN_TOKEN_KEY` uses
`dev-only-change-me` and a missing `ADMIN_BOOT_SECRET` uses
`change-me`, a provided value still wins over the fallback, and the
boot logs one warning naming the switch and both fallbacks in use.
Given the switch absent, empty, `0`, or any other value; then the
fail-closed rules of `FR-BOOT-1` and `FR-BOOT-2` apply unchanged. No
other environment variable, including `NODE_ENV`, enables the
fallbacks. Traces to: `AC-BOOT-3`; NFR-SEC-2; `BR-70`.

FR-BOOT-4 — The local test path still boots without the variables.
Given a checkout with neither `ADMIN_TOKEN_KEY` nor `ADMIN_BOOT_SECRET`
exported; when `npm test` runs in `services/admin`; then the suite is
green — explicit keys and direct seeding cover the operation suites and
`ADMIN_DEV_MODE=1` covers any suite that exercises the real boot — and
the existing Admin suites (`server.test.ts`, `auth.test.ts`,
`bodyBound.test.ts`, `pgstore.test.ts`, `migrate.test.ts`,
`messages.test.ts`) keep their assertions. Traces to: `AC-BOOT-4`;
NFR-SEC-2; `BR-70`.

FR-BOOT-5 — The release bundle carries the third secret and never the
switch.
Given the release bundle installed or upgraded; then `ADMIN_TOKEN_KEY`
is the third per-sale secret in the deployment contract,
`deploy/compose.yaml` supplies no fallback for either Admin secret and
passes the key through, the CI e2e jobs set an explicit non-default
`ADMIN_TOKEN_KEY` beside the existing boot secret and boot with no dev
switch, `script/preflight.sh` and the Ansible pre-check refuse a
missing or default `ADMIN_TOKEN_KEY` and refuse `ADMIN_DEV_MODE`, the
local-dev/env-file, deployment, runbook, release-note, and rollback
documents name the third secret and the new failure mode, and the two
fail-closed boots plus the switch path are covered by tests. Nothing
else moves: no envelope, status, error code, catalogue key, contract
file, schema, migration, desk screen, control, route, print rule, or
stored value changes. Traces to: `AC-BOOT-5`; NFR-DEP-1; NFR-SEC-1;
NFR-SEC-2; `BR-70`.

### 40.4 Non-functional requirements delta: no-change statement

No new NFR is added and no existing NFR changes. The NFRs above hold as
written for this change:

- Access control (`NFR-SEC-1` holds): no function's role reach moves;
  the service refuses to start when it cannot secure the session rather
  than serving with a published key, and it never widens or narrows who
  may call a function.
- Authentication (`NFR-SEC-2` holds): lockout, idle expiry, token
  verification, revocation, and role authorization are unchanged; the
  only move is where the signing key and the boot secret come from when
  they are absent — from a published constant to a refusal, or, under
  the switch, the same constant with a warning.
- On-premise availability (`NFR-AVL-1` holds): every decision is local
  to the Admin process at boot; no network read, provider, or external
  service is introduced, and a boot that would have been insecure stops
  instead of serving.
- Deployment (`NFR-DEP-1` holds): no new host, port, dependency, or
  per-property data path appears; one installation still serves one
  property, and the environment contract adds one variable to the two
  it already carries.
- Audit (`NFR-AUD-1` holds): the boot seed keeps its `boot` actor, a
  refused boot writes nothing, and no recorded shape changes.
- Internationalisation (`NFR-I18N-1` holds): the failure is one plain
  English operator log line, not a catalogue sentence or a desk string;
  the English and Vietnamese catalogue key sets stay at parity because
  neither is touched, so `script/catalogue-coverage-check.sh` stays
  green.
- Transport bounds (`NFR-BND-1`..`NFR-BND-3` hold): no route, body
  ceiling, parse refusal, header, body-read, response-write, or idle
  bound moves; `/healthz` and every operation are served exactly as
  today when the boot succeeds.
- Response performance (`NFR-PERF-1`, `NFR-PERF-2` hold): the check is
  one environment read at boot on the process's own startup path, so no
  desk or report read moves.
- Data retention and time (`NFR-RET-1`, `NFR-TZ-1` hold): no stored
  record, timestamp, or display form changes; a refused boot writes no
  data at all.

### 40.5 Traceability handoff for `qa-lead`

Each row traces to `AC-BOOT-1`..`AC-BOOT-5`, to this section's five
FRs, and to `BR-70`. Guards that exist are cited `file:line` against
the tree this requirement was written on; where no guard exists yet, the
row names the missing guard explicitly and the implementation PR
creates it, for `qa-lead` to re-pin at the merged head.

| Item | Guard (on disk today; a row marked missing is created by the implementation PR) | Handoff note for `qa-lead` |
|---|---|---|
| FR-BOOT-1 a production boot has no fallback signing key | `services/admin/src/store.ts:234`, `services/admin/src/pgstore.ts:72` (the two fallback expressions the guard removes from the production path); `services/admin/src/server.test.ts:28-32`, `auth.test.ts:44-47`, `bodyBound.test.ts:112`, `pgstore.test.ts:33-38`, `migrate.test.ts:38-39` (every suite passes an explicit key, so none depends on the fallback) | Missing guard `BOOT1`: boot `services/admin` with `ADMIN_TOKEN_KEY` unset, `ADMIN_BOOT_SECRET` provisioned, and no switch; assert non-zero exit, one operator line naming `ADMIN_TOKEN_KEY`, no listen, no store call, and no token signed or verified. The Postgres half sets `DATABASE_URL` and proves no migration ran, which shows the refusal precedes the connection |
| FR-BOOT-2 a production boot has no fallback owner secret and no denylisted value | `services/admin/src/server.ts:119-123`, `store.ts:262-280` (the `change-me` seed); `script/preflight.sh:56-61` (the one denylist the check reuses) | Missing guard `BOOT2`: with a provisioned key, boot with `ADMIN_BOOT_SECRET` absent, then once per denylist entry; assert non-zero exit, one line naming `ADMIN_BOOT_SECRET` and never the value, no owner record or row created in either store, and `/healthz` refused. Control: a non-default secret seeds the owner exactly as today (`server.test.ts:28-32`) |
| FR-BOOT-3 the switch is the only way to the dev fallbacks | `services/admin/src/index.ts:16-38` (the boot order the switch joins) | Missing guard `BOOT3`: with `ADMIN_DEV_MODE=1` and both variables absent, the service boots, signs and verifies with `dev-only-change-me`, seeds `change-me`, and logs one warning naming the switch and both fallbacks; a provided value wins; with the switch absent, empty, and `0` each boot refuses; with `NODE_ENV=production` and no switch it still refuses |
| FR-BOOT-4 the suite is green with neither variable exported | the suites themselves: `services/admin/src/server.test.ts:28-32`, `auth.test.ts:44-47`, `bodyBound.test.ts:112`, `pgstore.test.ts:33-38`, `migrate.test.ts:38-39` (explicit key and direct seed); `services/admin/src/messages.test.ts` (catalogue parity) | Missing guard `BOOT4`: `env -u ADMIN_TOKEN_KEY -u ADMIN_BOOT_SECRET npm test` in `services/admin` exits 0; any suite that exercises the real boot sets `ADMIN_DEV_MODE=1` for that process, and no existing assertion changes. The CI Admin job runs with neither variable exported |
| FR-BOOT-5 the bundle carries the third secret and no switch | `deploy/compose.yaml:141-149`, `.github/workflows/ci.yml:500`/`:575`/`:676`, `script/preflight.sh:63-73`, `deploy/ansible/playbook.yaml:37-43`, `script/test-preflight-fail-closed.sh:29-56` | Missing guard `BOOT5`: a bundle-level assertion that compose supplies no fallback for either Admin secret and passes `ADMIN_TOKEN_KEY`, that `preflight.sh` and the Ansible pre-check refuse a missing or default key and refuse `ADMIN_DEV_MODE`, and that the e2e jobs boot with explicit non-default values and no switch. `release-manager` owns the document deltas; `qa-lead` pins the assertions at the merged head |
| No-change gates (contract, envelope, catalogue, schema, desk, e2e) | all seven Admin suites under `services/admin/src/`; `script/catalogue-coverage-check.sh`; `script/e2e-desk-loop.sh`; `app/e2e/*.spec.ts` | Covered by re-run: no route, envelope, status, catalogue key, contract, schema, migration, desk, or print change; `script/test-preflight-fail-closed.sh` keeps its existing two-secret cases and gains the key and switch cases. A new code token, catalogue key, contract field, schema, or desk assertion is a re-tier finding (section 40.6) |

Per-flow implementation diagram (T4, requirements side). The
architecture-side view is the LLD section 39 delta with its boot-refusal
diagram; this is the requirements-side view of the same flows, citing
the code edges this section was written against:

```mermaid
flowchart TD
    A[Release bundle starts the Admin container, or a local run starts index.ts  index.ts:16-38, Dockerfile:13] --> B{ADMIN_DEV_MODE is exactly 1}
    B -- no: absent, empty, 0, or any other value --> C{ADMIN_TOKEN_KEY unset or empty}
    C -- yes --> R1[Exit non-zero before the store, a database connection, a migration, a seed, or the port; one plain line names ADMIN_TOKEN_KEY and never its value  new]
    C -- no --> D{ADMIN_TOKEN_KEY on the deployment denylist  preflight.sh:56-61}
    D -- yes --> R1
    D -- no --> E{ADMIN_BOOT_SECRET unset or empty}
    E -- yes --> R2[Exit non-zero on the same terms; one plain line names ADMIN_BOOT_SECRET and never its value  new]
    E -- no --> F{ADMIN_BOOT_SECRET on the deployment denylist}
    F -- yes --> R2
    F -- no --> G[Build the store with the provisioned key  store.ts:234, pgstore.ts:72]
    G --> H[Apply the Postgres migrations when DATABASE_URL is set  index.ts:18-30]
    H --> I[Seed the owner with the provisioned secret and the boot actor  server.ts:119-123, store.ts:262-280]
    I --> J[Listen on PORT, answer /healthz, sign and verify with the provisioned key  index.ts:32-38, store.ts:79-98]
    B -- yes --> K{One or both variables absent}
    K -- no --> G
    K -- yes --> L[A missing key uses dev-only-change-me and a missing secret uses change-me; a provided value wins  new]
    L --> M[Log one warning naming the switch and both fallbacks in use  new]
    M --> G
    R1 --> N[Nothing is written and nothing answers: no migration, no owner account, no session token, no /healthz  new]
    R2 --> N
    O[Install or upgrade pre-flight  preflight.sh:63-73, playbook.yaml:37-43] --> P{Both Admin secrets provisioned and non-default, ADMIN_DEV_MODE absent}
    P -- no --> Q[Refuse the install or upgrade before the bundle starts  test-preflight-fail-closed.sh:29-56]
    P -- yes --> A
```

Failure/rollback path: every refusal is decided at the top of the boot,
before the store is built, a migration is applied, an owner is seeded,
or the port opens, so a refused boot writes nothing and never answers
`/healthz` — a container that cannot boot reads unhealthy instead of
healthy with published credentials. A deployment that skips
`ADMIN_TOKEN_KEY` therefore stops at start-up rather than signing
sessions with a published key, and one that skips
`ADMIN_BOOT_SECRET` never creates an owner whose password is public. The
whole change reverts with the single implementation PR: the two
fallback expressions and the two boot defaults return, no data
migration or backfill exists in either direction, and a deployment that
keeps the extra `ADMIN_TOKEN_KEY` in its env file is unaffected because
the old code ignores it. Reverting re-opens the fail-open boot for that
release, so rollback is an emergency measure until a corrected release
ships (R-25). The first boot with a real key invalidates session tokens
minted with the old default, so staff sign in again once.

### 40.6 Explicitly not specified here (plus gate dependencies)

- Implementation — the boot check, the dev switch, the denylist, the
  operator line, the bundle and pre-flight deltas, and the three boot
  guards — is the downstream `dev` PR for #638, not this section.
- Acceptance criteria, the scope decision, and the recorded risk are
  `product-owner` work (`AC-BOOT-1`..`AC-BOOT-5`, D-44, R-25); the HLD
  section 31 and LLD section 39 deltas with the boot-refusal diagram and
  the refreshed Admin operations section are `architect` work; the
  deployment, environment, runbook, release-note, and rollback deltas
  are `release-manager` work; the guard mapping above is `qa-lead` work
  (traceability matrix section 32); `spec-reviewer` gates the set.
- Out of scope: secret rotation, secret storage or a secret manager, a
  minimum key length or strength policy (no bound exists in the tree and
  inventing one is its own decision, so a short but unpublished value is
  accepted here), the planned identity-hardening slice that replaces the
  token and its HMAC verification, the `DB_PASSWORD` default
  (`deploy/compose.yaml:143`), which the same pre-flight already refuses
  on a provisioned install, `NODE_ENV` semantics, and the other audit
  findings.
- No UI contract gap applies: no reader-visible surface changes; the
  failure is one plain operator log line at boot, with no route, shell,
  layout, component, token, state, copy, or print surface moving.
- No implementation PR opens until `SPEC-GATE PASS` on #638.

## 41. A failed rate-plan write is refused, never reported as success (Refs #767)

Requirements delta for the #767 fix: the Rates Postgres store reports a
successful rate-plan write even when the driver write failed.
`Postgres.UpsertRatePlan` discards the `Scan` error and returns the
request-shaped plan
(`services/rates/internal/store/postgres.go:104-110`), so the handler
answers `200` with an empty `id`
(`services/rates/internal/handler/handler.go:226-231`) while no
`rates.rate_plans` row was stored and no `rate-plan-changed` outbox row
was emitted; the next `UpsertRatePrice` for that name refuses
`NOT_FOUND` (`services/rates/internal/store/postgres.go:135`). One
rule: a write the store could not perform is a failure, and it is never
reported as a stored plan.

What #633 already settled, and what this section does not reopen:

- **The refused shape is already in place.** `#633` changed the
  `Repository` interface and both stores to `(*RatePlan, *OpError)`
  (`services/rates/internal/store/store.go:242`), so the signature this
  fix needs exists; the in-memory store has no driver to fail and
  already writes under its mutex and emits only after the write
  (`services/rates/internal/store/store.go:270-287`), so only the
  Postgres error branch disagrees and this section must not duplicate
  the signature change.
- **The store-failure answer already exists.** `storeFailure()`
  (`services/rates/internal/store/postgres.go:58-60`) is the service's
  answer for a driver failure, and `UpsertRatePrice` maps its failed
  plan lookup (`:135`) and its failed insert (`:150`) to it. The plan
  upsert is the one write path that answers a fabricated success
  instead.
- **No contract, schema, code-token, or session change.** The refusal
  reuses the existing envelope (HTTP 500, the plain
  `rates.store.unavailable` sentence, empty `details`, a fresh
  `traceId`), the request and response schemas keep their fields, and
  no table, column, migration, route, or catalogue key is added.
- **The store-failure token is a pre-existing Rates-wide question, not
  moved here.** `storeFailure()` answers `code: "VALIDATION_FAILED"` at
  status 500, while `BR-59`
  (`docs/requirements/business-rules.md`) and
  `docs/technical/error-handling.md` section 1 reserve `INTERNAL_ERROR`
  for a store or driver failure; `FR-ERR-1` words that rule for the four
  Node services only. Changing it moves every Rates write's failure
  answer, so it is one separate change across all `storeFailure()` call
  sites, recorded as R-26's re-tier trigger rather than widened
  silently inside this fix.

The scope decision, the accepted done-conditions, and the recorded risk
are `product-owner` work: `docs/product/acceptance-criteria.md`
[section 33](../product/acceptance-criteria.md)
(`AC-PLN-1`..`AC-PLN-4`, with the `AC-MANAGE-7` and `AC-RTE-10`
pointers), D-45 in `docs/project/decision-log.md`
[the decision log](../project/decision-log.md), and R-26 in
`docs/project/risk-register.md` [the risk register](../project/risk-register.md).
The architecture half is the HLD delta (`docs/architecture/hld.md`
[section 32](../architecture/hld.md)), the LLD delta
(`docs/architecture/lld.md` [section 40](../architecture/lld.md)), and
the refreshed Rates flowcharts and error-mapping row
(`docs/architecture/services/rates.md` sections 3, 4, and 6, refreshed
by the implementation PR per maintain-with-code) — the sibling sections
this change set adds, `architect` work. The LLD delta carries the
failure diagram, and the Rates service-design error-mapping row names
the store-failure answer as-built; the LLD's own section 37.6 is where
the fault was recorded as out of scope for #633
(`docs/architecture/lld.md`). Guard traceability is the `qa-lead`
handoff (`docs/testing/traceability-matrix.md`
[section 33](../testing/traceability-matrix.md), the sibling section
this change set adds); the release note and the rollback pointer are
the `release-manager` handoff. This section words the requirements
half: the decision (41.1), the explicit no-change statements (41.2),
the behaviour-scoped FRs (41.3), the NFR no-change statement (41.4),
the traceability handoff with its per-flow diagram (41.5), and the gate
dependencies plus the out-of-scope list (41.6). No `docs/README.md` row
flips: both requirements files this change touches are already
`active`, and the index rows gain the section and rule references only.

The change is tier T2 as `product-owner` recorded: one existing
operation changes a caller-visible answer — a store failure where a
fabricated success was returned — while no operation, route, request or
response field, status set, schema table, migration, lifecycle state,
desk screen, control, catalogue key, or print rule is added or removed.
The refusal uses the service's existing store-failure answer, so no new
code, field, or route is added; the Manage screen's plan-create paths
already render their existing plain failure sentence on a rejected
write, so no UI contract section applies.

### 41.1 Decision: return the store-failure answer when the plan write fails, and leave the success path alone

As-built trace at this spec head (pre-change), read-only. The pins
below are the state this requirement was written against and are
refreshed at the merged head by `qa-lead`.

- **The Postgres plan upsert discards its only write error.**
  `UpsertRatePlan` builds the request-shaped plan
  (`services/rates/internal/store/postgres.go:88`), runs the
  insert/update with `RETURNING id, default_units` (`:95-103`), and on a
  driver error returns that plan with a `nil` error (`:104-110`, the
  `return plan, nil` at `:109`). `plan.ID` therefore stays the zero
  string, the `rate-plan-changed` outbox write never runs (`:118`), and
  the caller receives a record the database never accepted.
- **The handler cannot tell the difference.** It answers `200` with the
  returned record's `id`, `name`, and `description`
  (`services/rates/internal/handler/handler.go:226-231`), so the
  success envelope carries `id: ""` — a value the operation's own
  response schema forbids, because it requires `id` as a UUID
  (`contracts/http/UpsertRatePlan.json`, response
  `required: ["id", "name"]`).
- **Every sibling write already refuses.** `storeFailure()`
  (`services/rates/internal/store/postgres.go:58-60`) is the service's
  answer for a driver failure — HTTP 500, the plain
  `rates.store.unavailable` sentence
  (`services/rates/internal/messages/en.json:166`), empty `details` —
  and `UpsertRatePrice` maps its failed plan lookup
  (`services/rates/internal/store/postgres.go:135`) and its failed
  insert (`services/rates/internal/store/postgres.go:150`) to it. The
  plan upsert is the one write path that answers a fabricated success
  instead.
- **The in-memory store cannot show the fault, and already carries the
  refused shape.** `Store.UpsertRatePlan`
  (`services/rates/internal/store/store.go:270-287`) writes under its
  mutex and emits the event only after the write, with no driver to
  fail; both stores already return `(*RatePlan, *OpError)` (interface
  at `services/rates/internal/store/store.go:242`), so the signature
  #633 introduced is in place and only the Postgres error branch
  disagrees.
- **The desk follows whatever answer it is given.** The Manage screen's
  two plan-create paths (`app/src/views/ManageView.vue:1816-1840` for
  the read-path create, `:1852-1876` for the explicit one) render the
  existing generic failure sentence on a rejected write (`:1833`,
  `:1869`) and stop, while a resolved write stores the plan name and
  re-reads prices (`:1838`) or retries the pending nights (`:1874-1875`).
  A phantom `200` therefore advances the desk to price writes that can
  only fail, while a real failure lands in the sentence the screen
  already carries.
- **The Postgres outbox helper is best-effort and stays so.** It
  ignores its `Exec` error (`services/rates/internal/store/postgres.go:70-79`),
  so a committed plan write can still miss its event today. This fix
  does not change that helper: it only stops the failure branch from
  reaching the success path at all.

The decided behaviour, in three parts:

1. **A driver failure is a failure, not a plan.** When the plan
   insert/update or its `RETURNING` scan fails for any reason — a closed
   pool, a cancelled context, a revoked privilege, a missing schema —
   `Postgres.UpsertRatePlan` returns `(nil, storeFailure())`, exactly as
   `UpsertRatePrice` answers the same class of failure
   (`services/rates/internal/store/postgres.go:135`, `:150`), and never
   returns a `RatePlan`. No request-shaped plan, empty `id`, or partial
   record reaches the caller, and the error is never discarded.
2. **The answer is the existing store-failure envelope, and it is never
   a success.** The handler answers the operation's existing failure
   answer — HTTP 500, the plain `rates.store.unavailable` sentence,
   empty `details`, and a fresh `traceId`
   (`services/rates/internal/handler/handler.go:34-41`) — and never a
   2xx envelope. The failure class is "the store could not perform the
   write", not a refusal of the caller's input: the request is valid
   and a retry after the database recovers creates the plan normally.
   Nothing is written, so no phantom plan can be read, priced, or
   quoted between the failure and the retry. No new code token, field,
   status mapping, route, or catalogue sentence is introduced, and the
   token `storeFailure()` carries today does not move here (BR-59
   alignment is the separate change recorded in R-26).
3. **The success path is untouched.** A healthy write stores the same
   row — name as the key, the sent description, and on an update the
   stored `defaultUnits` when the request omits it — emits the same
   outbox event the store emits today (one `rate-plan-changed` row on
   the Postgres path for every successful plan write; the in-memory
   store's existing create-only emit), and answers the same `200` body
   with the stored `id`, `name`, and `description`. The in-memory
   store, the `Repository` interface, and the handler's success branch
   do not change.

Named consequences, not decided here: a plan the fault previously
"created" was never stored, so there is no row to migrate, repair, or
backfill; the plan name the Manage screen remembers after a create is a
browser-local value and stays local; and the best-effort outbox helper
(`services/rates/internal/store/postgres.go:70-79`) keeps its
current behaviour for a committed write.

### 41.2 Explicit no-change statements

- `FR-RTE-1` and `FR-RTE-10` keep their capability wording. They
  already promise that a saved nightly price is quoted and that a plan
  write stores the values the service accepted; this change makes the
  service report a write it could not perform as a failure rather than
  widening either FR, so the new obligations live in
  `FR-PLN-1`..`FR-PLN-5` (`BR-71`).
- `BR-9`, `BR-10`, `BR-13`, `BR-14`, `BR-44`, `BR-47`, `BR-52`, and
  `BR-68` stand as written; the new rule is `BR-71`
  (`docs/requirements/business-rules.md` section 3), and section 9
  records it as a fixed code rule.
- `NFR-CON-1` holds: no new concurrent write path appears, no lock,
  transaction, or serialisation point is added or moved, and the
  Postgres plan write's single insert/update stays the same statement.
- `NFR-PERF-1` and `NFR-PERF-2` hold: the only addition is one error
  branch on the write the service already serves — no round trip, no
  poll, no extra screen read, and no new blocking — so neither the desk
  target nor the report target moves.
- `NFR-AVL-1` holds: the failure is decided inside the service
  on-premise, so no caller gains a dependency outside the host and a
  retry goes to the same local database.
- `NFR-I18N-1` holds: the answer reuses the existing
  `rates.store.unavailable` catalogue sentence, no sentence renders an
  envelope code, status number, or driver/SQL/host/stack text, and no
  new key is added to the catalogue or its runtime mirrors.
- `NFR-BND-1`..`NFR-BND-3` hold: no route, body ceiling, parse
  refusal, header, body-read, response-write, or idle bound moves; the
  failure is answered inside the request the service already bounds.
- `NFR-AUD-1` and `NFR-TZ-1` hold: a failed write records nothing and
  emits no event, a committed write records its actor exactly as today,
  and no date or display form changes.
- Response shapes and statuses are unchanged. A healthy create or
  update still answers `200` with `id`, `name`, and `description`
  (`services/rates/internal/handler/handler.go:231`); the failure uses
  the shared envelope, and no response field is added, lost, or
  renamed.
- The error vocabulary is unchanged. No code token is added to the
  shared contract enum, and `VALIDATION_FAILED` keeps its meaning; the
  store-failure token stays exactly as `storeFailure()` carries today,
  and the `INTERNAL_ERROR` alignment `BR-59` asks for is the separate
  Rates-wide change recorded in R-26.
- No data model change: no table, column, migration, backfill, stored
  value, or data-dictionary entry is added or changed, and no stored
  row is rewritten by this change.
- No reader-visible surface changes: the Manage screen's plan-create
  paths already report a rejected write in their existing failure
  sentence and do not advance (`app/src/views/ManageView.vue:1833`,
  `:1869`), so no layout, component, token, route, label, state, or
  print rule moves and no UI contract section applies.
- The capability rows are unchanged: this constrains one existing
  write rather than adding a capability, so the 40-capability count in
  section 4 stands.

### 41.3 Behaviour-scoped functional requirements

Ids use the `PLN` (plan write) namespace, continuing the slice-scoped
pattern of sections 10–39; `RTE` stays the rates-and-availability
capability family. Each FR maps to an accepted done-condition in
`AC-PLN-1`..`AC-PLN-3`; `AC-PLN-4` is the guard done-condition and is
carried by the traceability handoff in section 41.5.

FR-PLN-1 — A failed plan write returns the store-failure answer and no
plan.
Given `Postgres.UpsertRatePlan` is called with a valid name and
description; when the insert/update or its `RETURNING` scan fails for
any reason — a closed pool, a cancelled context, a revoked privilege, a
missing schema; then the call returns a `nil` plan and a non-nil
`*OpError` carrying the service's existing store-failure answer (code
`VALIDATION_FAILED`, status 500, the `rates.store.unavailable`
sentence, empty `details`, a fresh `traceId`) — the same answer
`UpsertRatePrice` gives on the same class of failure — and it never
returns the request-shaped plan, a record with an empty `id`, or a
partial record. Traces to: `AC-PLN-1`; FR-RTE-1; `BR-59`, `BR-71`.

FR-PLN-2 — Nothing is stored and no `rate-plan-changed` event is
emitted on a failed write.
Given the failure in FR-PLN-1; then the refused write creates no
`rates.rate_plans` row and changes no stored row for the named failure
classes, because the statement never commits, and the failure branch
returns before the outbox call (`services/rates/internal/store/postgres.go:118`),
so no `rate-plan-changed` row joins `rates.outbox` in any case. No
phantom plan can therefore be read, priced, or quoted between the
failure and a retry, and the stored plan set is exactly what it was
before the request. Traces to: `AC-PLN-1`; FR-RTE-1; `NFR-AUD-1`;
`BR-71`.

FR-PLN-3 — The handler answers the store-failure envelope, never a
success with an empty `id`.
Given the same failing database; when `POST /v1/rates/UpsertRatePlan`
runs with a valid body; then the handler answers the store-failure
status (HTTP 500) with the shared envelope — the
`rates.store.unavailable` sentence, empty `details`, and a fresh
`traceId` — and never `200` with an empty or fabricated `id`, so no
client is told a plan exists. The Manage screen's plan-create action
shows its existing plain failure sentence and does not advance to the
nightly-price write. Traces to: `AC-PLN-2`; FR-RTE-1, FR-ADM-4;
`BR-59`, `BR-71`.

FR-PLN-4 — A retry after the database recovers creates the plan
normally.
Given the failed request in FR-PLN-3; when the database can write again
and the same request is repeated; then the plan is created or updated
exactly as a healthy write — the stored row, the same outbox event the
store emits today, and a `200` body with the stored `id`, `name`, and
`description` — with no replay, repair, or duplicate of the failed
attempt, and no `rate-plan-changed` row from that attempt. Traces to:
`AC-PLN-2`; FR-RTE-1; `BR-71`.

FR-PLN-5 — The healthy create and update path is unchanged.
Given a healthy database; when the plan write runs as a create and as
an update; then the stored row's values are identical to today's — name
as the key, the sent description, and an update omitting
`defaultUnits` keeping the stored one — the same outbox event the
store emits today is written, and the `200` response body carries the
stored `id`, `name`, and `description`; the in-memory store answers
exactly as it does now, and no contract shape, schema, migration,
status set, catalogue key, desk control, or print rule moves. Traces
to: `AC-PLN-3`; FR-RTE-1, FR-RTE-10; `BR-71`.

### 41.4 Non-functional requirements delta: no-change statement

No new NFR is added and no existing NFR changes. The NFRs above hold as
written for this change:

- Desk response (`NFR-PERF-1`, `NFR-PERF-2` hold): the only addition is
  one error test on a write the service already performs — no round
  trip, no poll, no extra screen read, and no new blocking — so
  neither the desk target nor the report target moves.
- Concurrency and safety (`NFR-CON-1` holds): no new concurrent write
  path appears, no lock or transaction is added, and the single
  insert/update keeps its shape.
- Availability (`NFR-AVL-1` holds): the failure is decided inside the
  service on-premise, so no caller gains a dependency outside the host.
- Internationalisation (`NFR-I18N-1` holds): the answer reuses the
  existing `rates.store.unavailable` sentence, renders no envelope
  code, status number, or driver/SQL/host/stack text, and adds no
  catalogue key, so `script/catalogue-coverage-check.sh` stays green.
- Transport bounds (`NFR-BND-1`..`NFR-BND-3` hold): no route, body
  ceiling, parse refusal, header, body-read, response-write, or idle
  bound moves.
- Audit and time (`NFR-AUD-1`, `NFR-TZ-1` hold): a refused write
  records nothing and emits no event, a committed write keeps its actor
  exactly as today, and no date or display form changes.

The store-failure answer and the success path are fixed code behaviour,
not per-hotel configuration: the fixed/configurable split in
`docs/requirements/business-rules.md` section 9 records the rule as
fixed, so no owner setting, deployment file, or environment variable
can make a failed write report success or make a healthy write refuse.

### 41.5 Traceability handoff for `qa-lead`

Each row traces to `AC-PLN-1`..`AC-PLN-4`, to this section's five FRs,
and to `BR-71`. Guards that exist are cited `file:line` against the tree
this requirement was written on; where no guard exists yet, the row
names the missing guard explicitly and the implementation PR creates it,
for `qa-lead` to re-pin at the merged head.

| Item | Guard (on disk today; a row marked missing is created by the implementation PR) | Handoff note for `qa-lead` |
|---|---|---|
| FR-PLN-1 the store refuses | `services/rates/internal/store/postgres_test.go:58-98` (the healthy plan write the refusal must not disturb, against the real schema), `services/rates/internal/store/store_test.go:21-48` (the in-memory plan write), `services/rates/internal/store/postgres.go:58-60` (the answer the refusal reuses) | Missing guard `PLN-1`: a `Postgres` store over a closed pool (or a scratch database where the insert cannot succeed: revoked `INSERT`, a dropped schema, or a cancelled context) is called with a valid name and description; the call returns a `nil` plan and a non-nil `*OpError` with code `VALIDATION_FAILED`, status 500, the `rates.store.unavailable` sentence, empty `details`, and a fresh `traceId`, never the request-shaped plan and never an empty `id`. It must fail if the error is swallowed again |
| FR-PLN-2 nothing stored, no event | `services/rates/internal/store/postgres_test.go:58-98` (a healthy write's stored plan, prices, and restriction rows are asserted) | Missing guard `PLN-2`: count `rates.rate_plans` and `rates.outbox` before and after the failed call (a second connection or a reopened pool after the forced failure), and assert the plan count is unchanged and no `rate-plan-changed` row was added; the same check after the retry in `PLN-4` proves the event belongs to the successful write only |
| FR-PLN-3 the handler envelope | `services/rates/internal/handler/handler_test.go:205-211` (the shared-envelope shape with `code` and a fresh `traceId`), `:36-37` (the healthy plan-create path) | Missing guard `PLN-3`: a repository stub (or a Postgres store over a closed pool) whose plan write returns the store failure answers one HTTP 500 envelope with `code` `VALIDATION_FAILED`, the `rates.store.unavailable` sentence, empty `details`, and a fresh `traceId`, never `200`; the desk guard adds a failed plan-write backend response and asserts the existing failure sentence renders and no `UpsertRatePrice` call follows (`app/src/views/ManageView.test.ts:633-662` is the success-path twin) |
| FR-PLN-4 retry after recovery | `app/src/views/ManageView.test.ts:775-786` (the desk's plan-create retry path) | Missing guard `PLN-4`: after the forced failure, repeat the same request against a healthy database and assert `200` with a non-empty UUID `id`, the stored row, and exactly the outbox event a healthy write emits — with no row or event left by the failed attempt |
| FR-PLN-5 healthy create and update unchanged | `services/rates/internal/store/postgres_test.go:58-98` (the Postgres plan write), `services/rates/internal/handler/handler_test.go:36-45` (plan create then price writes), `services/rates/internal/store/store_test.go:21-48` (the in-memory plan write), `app/src/views/ManageView.test.ts:633-662` and `:775-786` (both desk create paths) | Covered by re-run: the stored row, the outbox event, and the `200` body must stay byte-identical; an update omitting `defaultUnits` keeps the stored value; the in-memory store's create-only emit and today's Postgres behaviour stay. Add the update case if the existing guards only create |
| Contract lines and no new code token | `script/contract-check.sh` over `contracts/http/UpsertRatePlan.json` (response requires `id` as a UUID; the error list gains no new token), fixtures `services/rates/contract-tests/UpsertRatePlan.json` | `architect` refreshes the Rates error-mapping row (`docs/architecture/services/rates.md` section 6) so the existing store-failure answer is documented; no request or response field, status set, or enum token moves. The contract's error list is not widened with a new code here |
| No-change gates (data model, desk, e2e, suite) | no migration file under `services/rates/migrations/` for this change; `app/src/views/ManageView.test.ts`; `script/e2e-desk-loop.sh` | Covered by re-run: no schema, migration, desk control, route, label, state, or copy changes, and `go test ./...` in `services/rates` stays green with and without `TEST_PG_URL`. The failure guard must run without that variable (closed-pool/stub shape), so the suite cannot silently skip it |

Per-flow implementation diagram (T2). The architecture-side view is the
LLD section 40 delta and the refreshed Rates flowcharts
(`docs/architecture/services/rates.md` sections 3-4). This is the
requirements-side view of the same flows, citing the code edges this
section was written against:

```mermaid
flowchart TD
    A[POST /v1/rates/UpsertRatePlan  services/rates/internal/handler/handler.go:178-232] --> B[Repository.UpsertRatePlan  services/rates/internal/store/store.go:242]
    B --> P[Postgres.UpsertRatePlan builds the request-shaped plan  services/rates/internal/store/postgres.go:84-88]
    P --> W{Insert/update and RETURNING scan succeed  services/rates/internal/store/postgres.go:95-103}
    W -- no: closed pool, cancelled context, revoked privilege, missing schema --> R1[storeFailure: 500 VALIDATION_FAILED, rates.store.unavailable, empty details  services/rates/internal/store/postgres.go:58-60, new return at services/rates/internal/store/postgres.go:104-110]
    R1 --> H1[Handler writes the failure envelope, never 200  services/rates/internal/handler/handler.go:227-230]
    H1 --> N1[Nothing stored; outbox never reached  services/rates/internal/store/postgres.go:118]
    N1 --> D1[Desk shows its existing failure sentence and does not advance  app/src/views/ManageView.vue:1833, app/src/views/ManageView.vue:1869]
    W -- yes --> S[Plan row written and rate-plan-changed emitted  services/rates/internal/store/postgres.go:111-118]
    S --> OK[200 id, name, description  services/rates/internal/handler/handler.go:231]
    OK --> D2[Desk stores the plan name and continues  app/src/views/ManageView.vue:1838, app/src/views/ManageView.vue:1874-1875]
    D1 --> RT[Same request retried after the database recovers]
    RT --> W
```

Failure/rollback path: every driver failure returns before the outbox
write and before the success response, so a refused write leaves the
stored plan set, its prices, and its events exactly as they were; no
phantom plan can be read, priced, or quoted, and the desk stops on its
existing failure sentence instead of advancing to price writes that
cannot succeed. A retry after recovery is the ordinary healthy write,
with no repair or replay of the failed attempt. The whole change reverts
with the single implementation PR — the error branch, the refusal, and
the guards disappear together, the discarded error and fabricated `200`
return, and every request the service accepted before is accepted
again. No migration, backfill, or data repair exists in either
direction, because no stored value is rewritten; a plan the fault
previously "created" was never stored, so there is nothing to migrate.

### 41.6 Explicitly not specified here (plus gate dependencies)

- Implementation — the error branch in `Postgres.UpsertRatePlan`, the
  handler expectation, and the guards — is the downstream `dev` PR for
  #767, not this section. It lands on the `(*RatePlan, *OpError)`
  signature #633 introduced and does not duplicate that signature
  change.
- Acceptance criteria, the scope decision, and the recorded risk are
  `product-owner` work (`AC-PLN-1`..`AC-PLN-4`, D-45, R-26); the HLD
  section 32 and LLD section 40 deltas, the refreshed Rates flowcharts
  and the error-mapping row, and the failure diagram are `architect`
  work; the guard mapping above is `qa-lead` work (traceability matrix
  section 33); the release and rollback note is `release-manager` work.
  `spec-reviewer` gates the set.
- Out of scope: aligning the store-failure token with `INTERNAL_ERROR`
  as `BR-59` asks (a separate change across every Rates `storeFailure()`
  call site, recorded as R-26's re-tier trigger, not this fix); the
  other `storeFailure()` call sites; the `UpsertRatePrice` success path;
  the best-effort outbox helper
  (`services/rates/internal/store/postgres.go:70-79`), which stays
  best-effort and unchanged; any success-path, contract, schema,
  migration, backfill, or data-dictionary change; and the Manage desk
  screen's layout, controls, copy, or states.
- No refusal precedence is decided here: the existing plan-text
  refusals (`FR-RTE-10`) keep their order and run before the store
  write, and the new failure answer applies only after they pass; no
  guard may depend on one refusal outranking another.
- No UI contract gap applies: no desk screen, control, route, state,
  catalogue key, or copy is added or changed, and the Manage screen's
  plan-create paths already render the existing failure sentence.
- No implementation PR opens until `SPEC-GATE PASS` on #767.

## 42. ReleaseRoom accepts only the two specified release targets (Refs #773)

Requirements delta for the #773 fix: `ReleaseRoom`'s contract and both
stores admit any room state as an explicit `toState`, while the state
machine names exactly two release targets. The change narrows the
accepted set to those two, refuses every other explicit target with
`VALIDATION_FAILED`, and leaves the two specified paths — including the
compensating `occupied -> vacant-inspected` release #647 shipped —
exactly as they are. One rule: a release has the two targets a stay flow
can produce, an absent target still means `vacant-dirty`, and any other
explicit target is the caller's mistake, refused with nothing written.

What #637 and #647 already settled, and what this section does not
reopen:

- **The two release targets are decided and shipped.** `occupied ->
  vacant-dirty` is the room a stay really held (check-out or move) and
  `occupied -> vacant-inspected` is the room an aborted desk action
  assigned and nobody used (`FR-REA-1`, `FR-REA-3`; `BR-18`, `BR-19`;
  `docs/architecture/state-machine.md` section 2.1). The release
  operation stays the only way an occupied room reaches
  `vacant-inspected`.
- **No caller sends either extra target.** The desk's release helper is
  typed to the two (`app/src/views/StayView.vue:1383`, used at `:1415`,
  `:1738`, `:1786`, and `:2101`), and the e2e scripts omit `toState` and
  take the `vacant-dirty` default (`script/e2e-desk-loop.sh:358`,
  `:464`; `script/e2e-perf-check.sh:247`, `:258`). The change therefore
  refuses no flow the desk or the lab actually runs.
- **The compensating release must not be re-routed.** Routing
  `ReleaseRoom` through `ALLOWED_TRANSITIONS`
  (`services/rooms/src/store.ts:45-52`, whose `occupied` row admits only
  `vacant-dirty`) would refuse the specified `occupied ->
  vacant-inspected` release and regress `FR-REA-1`/`FR-REA-3`. This
  section keeps the operation outside that table, exactly as the #647
  change shipped it.
- **The refusal vocabulary already exists.** The contract already words
  an unknown `toState` as `VALIDATION_FAILED` (400)
  (`contracts/http/ReleaseRoom.json:33`), and the operation already
  refuses an explicit `occupied` target under that code
  (`services/rooms/src/store.ts:499-501`). This change widens one
  existing refusal to the whole out-of-set class; it adds no token.

As-built trace at this spec head (pre-change), read-only. The pins below
are the state this requirement was written against; the implementation
PR refreshes them per maintain-with-code.

- **The contract admits four targets.** `toState` is a string enum of
  `vacant-dirty`, `vacant-clean`, `vacant-inspected`, and
  `out-of-order`, defaulting to `vacant-dirty`
  (`contracts/http/ReleaseRoom.json:16`).
- **Both stores accept any state name.** `releaseRoom` takes the request
  value when it is a string in `ROOM_STATES` and otherwise falls back to
  `vacant-dirty`, refusing only `occupied`
  (`services/rooms/src/store.ts:495-501`; Postgres parity
  `services/rooms/src/pgstore.ts:522-527`). A `vacant-clean` or
  `out-of-order` target therefore writes the room, a history row, and a
  `room.state-changed` event (`services/rooms/src/store.ts:502-509`;
  `services/rooms/src/pgstore.ts:544-561`).
- **The state machine names two.** Section 2.1
  (`docs/architecture/state-machine.md:129-166`) names the pair, and
  out-of-order is a date-ranged block entered only from a vacant state,
  never from `occupied` (`:119-122`; `docs/technical/schema.md:120-122`).
- **The default and the pair are already guarded.**
  `services/rooms/src/server.test.ts:741-751` releases without a
  `toState` and asserts `occupied -> vacant-dirty`, the contract fixture
  covers the explicit `vacant-dirty` happy path
  (`services/rooms/contract-tests/ReleaseRoom.json`), and
  `services/rooms/src/pgstore.test.ts:187` exercises the explicit
  `vacant-inspected` compensating target.
- **The two stores do not agree on the room-check order today.** The
  in-memory store reads the room first and refuses a non-occupied room
  with `STATE_ILLEGAL` before it looks at the target
  (`services/rooms/src/store.ts:485-494`); the Postgres store resolves
  and refuses the target before it opens its transaction and reads the
  room (`services/rooms/src/pgstore.ts:522-529`, the not-occupied check
  at `:538-542`). A free room sent `occupied` therefore answers
  `STATE_ILLEGAL` in the in-memory store and `VALIDATION_FAILED` in the
  Postgres store today. The requirement below decides the order they
  must both serve.
- **The LLD names only the transition refusal.** Its operation row lists
  `STATE_ILLEGAL` (illegal transition) as `ReleaseRoom`'s only error
  (`docs/architecture/lld.md:232`); the out-of-set target and its
  `VALIDATION_FAILED` answer are the `architect` handoff.

Tier T2, as `product-owner` recorded: one existing operation gains a
caller-visible refusal while no state, transition, operation, request or
response field, status set, schema table, migration, screen, control,
catalogue key, or print rule is added or removed. The refusal reuses the
operation's existing `VALIDATION_FAILED` answer, so the contract enum
and its status mapping stay inside today's vocabulary. No UI contract
section applies: no desk surface offers the refused targets, the desk's
release helper is already typed to the two accepted ones, and no screen,
state, copy, or layout changes.

The scope decision, the accepted done-conditions, and the recorded risk
are `product-owner` work: `docs/product/acceptance-criteria.md`
[section 34](../product/acceptance-criteria.md) (`AC-REL-1`..`AC-REL-5`),
D-46 in `docs/project/decision-log.md`
[the decision log](../project/decision-log.md), and R-27 in
`docs/project/risk-register.md`
[the risk register](../project/risk-register.md). The architecture half
is the contract enum, the LLD error row and its section 41 delta, the
`docs/technical/api-spec.md` section 2 note, and the refreshed
state-machine line pins — `architect` work. Guard mapping is the
`qa-lead` handoff (`docs/testing/traceability-matrix.md`
[section 34](../testing/traceability-matrix.md)); the release and
rollback note is the `release-manager` handoff. This section words the
requirements half: the decision (42.1), the explicit no-change
statements (42.2), the behaviour-scoped FRs (42.3), the NFR no-change
statement (42.4), the traceability handoff with its per-flow diagram
(42.5), and the gate dependencies plus the out-of-scope list (42.6). No
`docs/README.md` row flips: both requirements files this change touches
are already `active`, and the index rows gain the section and rule
references only.

### 42.1 Decision: two targets, `VALIDATION_FAILED` outside them, nothing written on a refusal

The decided behaviour, in three parts:

1. **Two release targets, and only two.** `vacant-dirty` — the room a
   stay really held, released by a check-out or a room move — and
   `vacant-inspected` — the room an aborted desk action assigned and
   nobody used — are the accepted explicit targets. An absent `toState`
   still means `vacant-dirty`. `vacant-clean` and `out-of-order` are
   refused, because no flow specifies them: housekeeping reaches clean
   through `UpdateRoomState`, and out-of-order is entered only from a
   vacant state through a date-ranged block, never from `occupied`.
2. **An out-of-set target is `VALIDATION_FAILED` (400), not
   `STATE_ILLEGAL` (422).** A present `toState` outside the pair —
   another state name, any other string, a non-string value, or `null` —
   answers the shared envelope with `code: "VALIDATION_FAILED"`,
   `details.toState` carrying the received value, and one plain
   catalogue sentence naming the two accepted targets. Absent means
   missing or `undefined` only; a present `null` is refused rather than
   defaulted, the same fail-closed rule #633, #637, and #640 apply
   elsewhere.
   The room's state is legal (`occupied`); the target is what is not, so
   `STATE_ILLEGAL` keeps its meaning "the room is not occupied" and
   moves nowhere.
3. **A refusal writes nothing, and the two accepted paths do not
   move.** The refusal changes no room state and writes no
   `room_status_history` row and no `room.state-changed` event, in
   either store. An explicit `vacant-dirty` or `vacant-inspected` keeps
   today's behaviour byte for byte, including the compensating
   `occupied -> vacant-inspected` release #647 shipped;
   `ReleaseRoom` stays outside `ALLOWED_TRANSITIONS`, and no migration,
   backfill, or stored-value change is involved.

The room checks precede the target check in both stores. The in-memory
store already reads the room first; the Postgres store resolves the
target before it reads the room today, so the parity requirement below
moves its unknown-room and not-occupied answers ahead of the target
check. A free room then answers `STATE_ILLEGAL` and an unknown room
`NOT_FOUND` for any target, and the two stores agree.

### 42.2 Explicit no-change statements

- `FR-FDK-2` and `FR-FDK-3` keep their capability wording. They already
  promise the check-out release and the move release; this change
  constrains that operation's accepted targets rather than widening
  either FR, so the new obligations live in
  `FR-REL-1`..`FR-REL-5` (`BR-72`).
- `FR-REA-1` and `FR-REA-3` keep their wording and their compensating
  `occupied -> vacant-inspected` release exactly as shipped. The target
  it uses becomes one of the two accepted explicit targets; nothing
  about when the desk calls it, or what it writes, moves.
- `FR-RMS-1` and `FR-RMS-2` keep the room state set, the housekeeping
  walk, and the "only inspected rooms are offered" rule. No state,
  transition, `ALLOWED_TRANSITIONS` row, or `UpdateRoomState` behaviour
  changes; `ReleaseRoom` stays outside the transition table.
- `BR-18`, `BR-19`, `BR-28`, `BR-29`, and `BR-69` stand as written; the
  new rule is `BR-72` (`docs/requirements/business-rules.md` section 6),
  and section 9 records the target pair as a fixed code rule.
- No data model change: the room state vocabulary, `room_status_history`
  shape, `room_blocks`, tables, columns, migrations, backfills, and
  data-dictionary entries are unchanged, and no stored row is rewritten.
- No request, response, route, or status change: `toState` keeps its
  string shape and its `vacant-dirty` default, the receipt keeps
  `roomNumber`, `oldState`, and `newState`, and no code token joins the
  shared enum — the refusal reuses `VALIDATION_FAILED`, and no catalogue
  key is added or removed.
- No desk surface change: the release helper is already typed to the two
  targets and the e2e scripts already take the default, so no screen,
  control, route, label, copy, state, or print rule moves and no UI
  contract section applies.
- No data repair: a room released to `vacant-clean` or `out-of-order`
  before this change sits in a state both the housekeeping walk and the
  block path can legitimately produce, so nothing is stranded and no
  backfill is specified. The change refuses new calls only.
- The capability rows are unchanged: this constrains one existing
  operation rather than adding a capability, so the 40-capability count
  in section 4 stands.

### 42.3 Behaviour-scoped functional requirements

Ids use the `REL` (release target) namespace, continuing the
slice-scoped pattern of sections 10–41; `FDK` stays the lifecycle
namespace and `REA` the reassignment namespace. Each FR maps to an
accepted done-condition in `AC-REL-1`..`AC-REL-5`.

FR-REL-1 — ReleaseRoom accepts exactly the two specified release
targets, and an absent target still means `vacant-dirty`.
Given an occupied room; when `ReleaseRoom` carries an explicit `toState`
of `vacant-dirty` or `vacant-inspected`; then the call succeeds with
`oldState: "occupied"` and `newState` that target, one
`room_status_history` row records the `occupied -> <target>` step, one
`room.state-changed` event carries it, and both stores answer the same.
Given the request carries no `toState` (missing or `undefined`); then
the call releases `occupied -> vacant-dirty` exactly as today, with the
same receipt, history row, and event. Given a present `null`, a
non-string value, or any string outside the pair; then a present value
is never defaulted and the refusal in `FR-REL-2` applies. Traces to:
`AC-REL-2`, `AC-REL-3`; `FR-FDK-2`, `FR-FDK-3`, `FR-REA-1`,
`FR-REA-3`; `BR-72`.

FR-REL-2 — An explicit target outside the pair is refused with
`VALIDATION_FAILED` and writes nothing.
Given an occupied room; when `ReleaseRoom` carries a present `toState`
other than `vacant-dirty` or `vacant-inspected` — `vacant-clean`,
`out-of-order`, another state name, any other string, a non-string
value, or `null`; then the call is refused with HTTP 400 and the shared
envelope, `code: "VALIDATION_FAILED"`, `details.toState` carrying the
received value, and one plain catalogue sentence naming the two
accepted targets; the room still reads `occupied`; and in both stores
no room row changes, no `room_status_history` row is added, and no
`room.state-changed` event is emitted. An explicit `occupied` target is
one instance of this rule, never a separate path, and its existing
refusal stays. Traces to: `AC-REL-1`; `FR-FDK-2`; `NFR-AUD-1`;
`BR-72`.

FR-REL-3 — The room's own answers keep precedence over the target
check, and both stores agree.
Given a room number that names no room; when `ReleaseRoom` is called
with any target — accepted, out-of-set, a non-string, or `null`; then
the answer stays `NOT_FOUND` (404) with today's details and nothing is
written. Given a room that exists and is not `occupied`; then the
answer stays `STATE_ILLEGAL` (422) with today's sentence and `details`,
whatever target was sent, so a room-state conflict is never re-reported
as `VALIDATION_FAILED`; and the in-memory and Postgres stores answer
the same code, status, and details for the same request. Traces to:
`AC-REL-4`; `FR-FDK-2`, `FR-RMS-1`; `BR-72`.

FR-REL-4 — The check-out release and the #647 compensating release
keep their behaviour.
Given an occupied room an aborted check-in or reassignment assigned;
when the desk releases it with an explicit `vacant-inspected`; then the
call succeeds exactly as today — the room reaches `vacant-inspected`,
one history row records `occupied -> vacant-inspected`, one
`room.state-changed` event carries it — because `vacant-inspected` is
one of the two accepted targets and `ReleaseRoom` stays outside
`ALLOWED_TRANSITIONS`. Given the check-out release, with an explicit
`vacant-dirty` or the absent default; then it succeeds exactly as
today. The desk's two-target helper, the release ordering, and the
refusal sentences around the check-out and reassignment flows do not
change. Traces to: `AC-REL-3`; `FR-REA-1`, `FR-REA-3`, `FR-FDK-2`;
`BR-18`, `BR-19`, `BR-72`.

FR-REL-5 — The aligned artefacts and the guards ship together.
Given the change ships; when verification runs; then the contract enum
lists exactly `vacant-dirty` and `vacant-inspected`; the LLD row names
the `VALIDATION_FAILED` out-of-set case beside `STATE_ILLEGAL`; the
`docs/technical/api-spec.md` section 2 note states the pair and the
default; the refreshed `docs/architecture/state-machine.md` line pins
cite the current `releaseRoom` location; both stores carry guards for
the refused values (`vacant-clean`, `out-of-order`, another string, a
non-string, and `null`) and for the preserved absent default, and the
guards prove the nothing-written half (no state change, no history row,
no event); and the existing guards — the absent default, the explicit
`vacant-inspected` release, the two-target desk helper, the #588
check-out release, and the #647 reassignment guards — stay green in the
Rooms suite with and without `TEST_PG_URL`. Traces to: `AC-REL-5`;
`FR-FDK-2`, `FR-REA-1`, `FR-REA-3`; `BR-72`.

### 42.4 Non-functional requirements delta: no-change statement

No new NFR is added and no existing NFR changes. The NFRs above hold as
written for this change:

- Audit and time (`NFR-AUD-1`, `NFR-TZ-1` hold): a refused target
  records nothing and emits no event; an accepted release records the
  authenticated actor and its timestamp exactly as today; no date or
  display form moves.
- Concurrency (`NFR-CON-1` holds): no new concurrent write path appears
  and no lock, transaction, or serialisation point is added — the
  Postgres check reuses the transaction the operation already opens —
  and a release stays one room's single state change.
- Desk response (`NFR-PERF-1`, `NFR-PERF-2` hold): the check is one
  in-process comparison (and, on the Postgres path, no extra query
  beyond the room read the operation already performs), so neither the
  desk target nor the report target moves.
- Availability (`NFR-AVL-1` holds): the refusal is decided inside the
  Rooms service on-premise, so no caller gains a dependency outside the
  host.
- Internationalisation (`NFR-I18N-1` holds): the refusal is one plain
  catalogue sentence naming the two accepted targets, renders no
  envelope code, status number, or driver/SQL/host/stack text, and
  `script/catalogue-coverage-check.sh` stays green.
- Transport bounds (`NFR-BND-1`..`NFR-BND-3` hold): no route, body
  ceiling, parse refusal, header, body-read, response-write, or idle
  bound moves.
- Security (`NFR-SEC-1`, `NFR-SEC-2` hold): the operation keeps its
  session guard and its recorded-actor rule; a refused request writes
  nothing and reveals no more than the refusal already does.

The target pair is fixed code behaviour, not per-hotel configuration:
the fixed/configurable split in `docs/requirements/business-rules.md`
section 9 records the rule as fixed, so no owner setting, deployment
file, or environment variable can widen the accepted targets.

### 42.5 Traceability handoff for `qa-lead`

Each row traces to `AC-REL-1`..`AC-REL-5`, to this section's five FRs,
and to `BR-72`. Guards that exist are cited `file:line` against the tree
this requirement was written on; where no guard exists yet, the row
names the missing guard explicitly and the implementation PR creates
it, for `qa-lead` to re-pin at the merged head.

| Item | Guard (on disk today; a row marked missing is created by the implementation PR) | Handoff note for `qa-lead` |
|---|---|---|
| FR-REL-1 accepted pair and absent default | `services/rooms/src/server.test.ts:741-751` (absent `toState` releases `occupied -> vacant-dirty`), `services/rooms/contract-tests/ReleaseRoom.json` (explicit `vacant-dirty` fixture), `services/rooms/src/pgstore.test.ts:187` (explicit `vacant-inspected`) | Missing guard `REL-1`: both stores, an occupied room, explicit `vacant-dirty` and explicit `vacant-inspected` answer 200 with `oldState`/`newState`, one history row, and one event; the absent default still answers `vacant-dirty`; the proof must fail if a present value is defaulted instead of refused |
| FR-REL-2 refused targets write nothing | `services/rooms/src/store.ts:495-501` and `services/rooms/src/pgstore.ts:522-527` (the tolerant resolution the refusal replaces), `services/rooms/src/server.ts:201-202` (the dispatch the guards drive) | Missing guards `REL-2`: for each of `vacant-clean`, `out-of-order`, another string, a number, a boolean, an array, an object, and `null`, on an occupied room, assert HTTP 400, `code` `VALIDATION_FAILED`, `details.toState` the received value, the room still `occupied`, no new `room_status_history` row, and no `room.state-changed` event; the Postgres twin counts history rows and outbox rows before and after and asserts both unchanged |
| FR-REL-3 precedence and store parity | `services/rooms/src/store.ts:489-494` (in-memory not-occupied refusal), `services/rooms/src/pgstore.ts:538-542` (Postgres not-occupied refusal inside the transaction) | Missing guards `REL-3`: a free room sent `vacant-clean`, `out-of-order`, or `null` answers `STATE_ILLEGAL` 422 with today's sentence and details in both stores, never `VALIDATION_FAILED`; an unknown room answers `NOT_FOUND` for an out-of-set target too; the in-memory and Postgres answers are compared field for field |
| FR-REL-4 #647 compensating and check-out releases unchanged | `services/rooms/src/pgstore.test.ts:187`, `app/src/views/StayView.vue:1383`, `:1415`, `:1738`, `:1786`, `:2101`, `script/e2e-desk-loop.sh:358`, `:464`, `script/e2e-perf-check.sh:247`, `:258` | Covered by re-run plus one explicit guard: the `vacant-inspected` release succeeds and `ReleaseRoom` never consults `ALLOWED_TRANSITIONS`; the desk helper still sends only the two targets; the check-out release and the e2e scripts stay green |
| FR-REL-5 artefacts and suite | `script/contract-check.sh` over `contracts/http/ReleaseRoom.json`, `docs/architecture/lld.md:232`, `docs/technical/api-spec.md` section 2, `docs/architecture/state-machine.md:129-166` | `architect` moves the contract enum to the pair, names the `VALIDATION_FAILED` row in the LLD, adds the API-spec section 2 note, and re-pins state-machine `:134`, `:137`, and `:166-167` to the current `releaseRoom`; `qa-lead` maps the section; the Rooms suite stays green with and without `TEST_PG_URL` |

Per-flow implementation diagram (T2). The architecture-side view is the
LLD section 41 delta and the refreshed state-machine section 2.1; this
is the requirements-side view of the same flow, citing the code edges
this section was written against. The in-memory edge is
`services/rooms/src/store.ts:480-511`; the Postgres twin is
`services/rooms/src/pgstore.ts:514-563`.

```mermaid
flowchart TD
    A[POST /v1/rooms/ReleaseRoom  services/rooms/src/server.ts:201-202] --> B{Room known and occupied?  services/rooms/src/store.ts:485-494, services/rooms/src/pgstore.ts:530-543}
    B -- unknown room --> Z1[NOT_FOUND 404, nothing written  services/rooms/src/pgstore.ts:530-535]
    B -- not occupied --> Z2[STATE_ILLEGAL 422, nothing written  services/rooms/src/store.ts:489-494, services/rooms/src/pgstore.ts:538-542]
    B -- yes --> C{toState present and in the accepted pair?  services/rooms/src/store.ts:495-500, services/rooms/src/pgstore.ts:522-527}
    C -- absent or undefined --> T1[vacant-dirty, the default every e2e call takes  script/e2e-desk-loop.sh:358]
    C -- vacant-dirty or vacant-inspected --> T2[that target, including the #647 compensating release  services/rooms/src/pgstore.test.ts:187]
    C -- vacant-clean, out-of-order, another string, non-string, or null --> R[VALIDATION_FAILED 400, details.toState, sentence names the pair]
    R --> N[Nothing written: no room row, no room_status_history row, no room.state-changed event]
    T1 --> W[room.state = target, one history row, one room.state-changed event  services/rooms/src/store.ts:502-509, services/rooms/src/pgstore.ts:544-561]
    T2 --> W
    W --> OK[200 roomNumber, oldState occupied, newState target]
```

Failure/rollback path: an out-of-set target is refused before any write,
so the room keeps its state, its history, and its events, and a retry
with one of the two targets — or with no target at all — is an ordinary
release. The whole change reverts with the single implementation PR:
the contract enum, the refusal branch, the guards, and the doc alignment
disappear together, and every request the service accepted before is
accepted again. No migration, backfill, or data repair exists in either
direction; a room released to `vacant-clean` or `out-of-order` before the
change is in a state the housekeeping walk and the block path can both
produce, so there is nothing to migrate.

### 42.6 Explicitly not specified here (plus gate dependencies)

- Implementation — the target check in both stores, the refusal wiring,
  and the guards — is the downstream `dev` PR for #773, not this
  section.
- Acceptance criteria, the scope decision, and the recorded risk are
  `product-owner` work (`AC-REL-1`..`AC-REL-5`, D-46, R-27); the
  contract enum, the LLD error row and section 41 delta, the API-spec
  section 2 note, and the state-machine line pins are `architect` work;
  the guard mapping above is `qa-lead` work (traceability matrix section
  34); the release and rollback note is `release-manager` work.
  `spec-reviewer` gates the set.
- Out of scope: routing `ReleaseRoom` through `ALLOWED_TRANSITIONS`;
  changing the `occupied -> vacant-inspected` compensating path or the
  #588 check-out release; adding a state, transition, operation, route,
  request or response field, status, catalogue key, or print rule;
  changing `UpdateRoomState`, the housekeeping walk, or the
  block path; a schema, migration, backfill, or data-dictionary change;
  and any desk layout, control, copy, or state change.
- No UI contract gap applies: the desk's release helper already sends
  only the two accepted targets and no screen, control, route, state,
  catalogue value, or copy is added or changed.
- No implementation PR opens until `SPEC-GATE PASS` on #773.

## 43. Room and room-type features carry a declared object bound (Refs #774)

Requirements delta for the #774 change: `UpsertRoom` and `UpsertRoomType`
keep any non-null object as `features`, while a present non-object
silently keeps the stored object or `{}`, and the only ceiling the
column has is the 65 536-byte request body (`BR-60`, #630). The LLD
already promises `VALIDATION_FAILED` for both operations
(`docs/architecture/lld.md:236`). The owner picked **option B** on
2026-12-15: a present `features` is one plain object within the #640
`contact`/`preferences` shape — at most 16 own string keys of 1–64
UTF-16 code units, values exactly a string of at most 256 UTF-16 code
units, a finite number, or a boolean — and every out-of-bound or
non-object present value is refused by name with nothing written, while
an absent `features`, every read, and objects already stored outside the
rule stay exactly as today. One rule on two existing inventory writes,
and nothing else moves.

The scope decision, the accepted done-conditions, and the recorded risk
are `product-owner` work: `docs/product/acceptance-criteria.md`
[section 35](../product/acceptance-criteria.md) (`AC-FEA-1`..`AC-FEA-3`),
D-47 in `docs/project/decision-log.md`
[the decision log](../project/decision-log.md), and R-28 in
`docs/project/risk-register.md`
[the risk register](../project/risk-register.md). The architecture half
is the `features` schema and `errors[].when` lines in both contracts, LLD
section 42 plus the operation row at `:236`, the API-spec section-2
note, the schema note (rule in module logic; no migration or `CHECK`),
and the supersede note for the three LLD `features`-bound statements —
`architect` work. Guard mapping is the `qa-lead` handoff
(`docs/testing/traceability-matrix.md` section 35, cases FEA-1..FEA-8);
the release and rollback note is the `release-manager` handoff. This
section words the requirements half: the decision (43.1), the explicit
no-change statements (43.2), the behaviour-scoped FRs (43.3), the NFR
no-change statement (43.4), the traceability handoff with its per-flow
diagram (43.5), and the gate dependencies plus the out-of-scope list
(43.6). No `docs/README.md` row flips: the requirements files this
change touches are already `active`, and the index rows gain the
section, rule, and data-dictionary references only.

What #637 and #640 already settled, and what this section does not
reopen:

- **The capacity rule is decided and shipped.** `BR-69` and
  `FR-CAP-1`..`FR-CAP-4` keep the whole-number-of-at-least-1 rule, the
  onboarding wizard sentence, and the manage form's `1..20` client
  sanity bound exactly as they stand. This change touches `features`
  only; capacity, floor, bed type, and state are not reworded.
- **The guest shape precedent is decided and shipped.** `BR-63` and
  `FR-GID-2` already bound the guest `contact` and `preferences` objects
  to at most 16 own keys of 1–64 code units with string values of at
  most 256 code units, finite numbers, or booleans
  (`services/guests/src/store.ts:173-176`, `validGuestPayloadObject` at
  `:183-217`). Option B reuses that shape and those constants rather
  than inventing a new pattern. One deliberate difference: the guest
  helper coerces a present `null` to `{}` (`:187-189`), while this rule
  refuses a present `null` rather than silently wiping a stored object.
  The guest helper and its guards do not move.
- **No desk surface sends `features`.** The manage screen posts only the
  fields the manager filled and never `features`
  (`app/src/views/ManageView.vue:1092`; the product spec records the
  same at `docs/product/rooms-rates-management.md:126`), so the refusal
  cannot refuse a desk action and an absent `features` preserves the
  stored object.
- **Existing fixtures are boolean flags inside the bound.** The
  `extraBed: true`, `balcony: true`, and `seaView: true` fixtures and
  the `{}` fixture satisfy the shape with wide headroom
  (`services/rooms/src/server.test.ts:361`, `:1161`;
  `services/rooms/contract-tests/UpsertRoomType.json:5`;
  `services/rooms/contract-tests/UpsertRoom.json:5`).
- **No rate-plan `features` field exists.** `RatePlan` carries only
  `ID`, `Name`, `Description`, and `DefaultUnits`
  (`services/rates/internal/store/store.go:173-178`), and
  `contracts/http/UpsertRatePlan.json` declares only `name`,
  `description`, and `defaultUnits`. A rate-plan feature concept would
  need its own issue and stays out of scope.

As-built trace at this spec head (pre-change), read-only. The pins below
are the state this requirement was written against; the implementation
PR refreshes them per maintain-with-code.

- **The LLD promise exists; the bound and its refusal do not.** The LLD
  operation row lists `VALIDATION_FAILED` for `UpsertRoom` and
  `UpsertRoomType` (`docs/architecture/lld.md:236`), while the contracts'
  `errors[].when` lines name only missing fields and the #637 capacity
  rule (`contracts/http/UpsertRoom.json:37`,
  `contracts/http/UpsertRoomType.json:35`). Both requests declare
  `features` as an open object with no key count, key shape, value type,
  or size (`contracts/http/UpsertRoom.json:20`;
  `contracts/http/UpsertRoomType.json:18`), and the room-type response
  declares the same open object (`contracts/http/UpsertRoomType.json:30`).
- **Both stores keep any object and silently drop a present
  non-object.** Each write keeps `features` when
  `typeof input.features === "object" && input.features !== null` and
  otherwise falls through to the stored object or `{}` —
  `services/rooms/src/store.ts:288-291` (`UpsertRoomType`), `:319-322`
  (`UpsertRoom`); Postgres parity `services/rooms/src/pgstore.ts:150-153`,
  `:210-213` (merging with `features ?? current.features` at `:164` and
  `COALESCE($6::jsonb, features)` at `:224`). An array passes the
  in-memory test; a string, number, boolean, or explicit `null` is
  reported as success with the stored object or `{}`.
- **The column is plain JSONB and the body ceiling is its only bound.**
  `features` is JSONB on `rooms.room_types` and `rooms.rooms`
  (`docs/technical/schema.md:109`, `:113`), there is no `CHECK` or
  migration rule for it, and the 65 536-byte request body (`BR-60`) is
  the only declared ceiling today.
- **The refusal vocabulary and envelope shape already exist.**
  `VALIDATION_FAILED` (400) is already in the shared enum and already
  promised by the LLD, and the Rooms service already answers the shared
  envelope with `details.field` for a field refusal
  (`services/rooms/src/server.ts:89-102`;
  `services/rooms/src/store.ts:118-128`, the #637 capacity check).
- **No guard exercises the `features` bound today.** The existing Rooms
  guards accept `features` as an unconstrained object in the fixtures
  above; the guest shape guards test only the guests service
  (`services/guests/src/server.test.ts:423-910`). The missing guards are
  named row by row in 43.5.

Tier T2, as `product-owner` recorded: two existing write operations gain
one caller-visible field refusal while no operation, route, request or
response field, status set, schema table, lifecycle state, migration,
desk screen, control, catalogue key, or print rule is added or removed;
every refusal uses `VALIDATION_FAILED` (400), already in the shared enum
and already promised by the LLD. Not T1 because a caller-visible answer
moves, and not T3 because the JSONB column, its readers, and both stores
keep today's shape and no data model or workflow changes. No UI contract
section applies: no desk surface offers a `features` value and no
screen, state, copy, or layout changes, so a refused write reaches no
desk flow.

### 43.1 Decision: one plain object within the #640 shape, refused by name outside it, and reads unchanged

The decided behaviour, in three parts:

1. **A present `features` is one plain object within the #640 shape, or
   it is refused; an absent `features` keeps today's meaning.** A
   present `features` must be one plain object — not `null`, not an
   array, not a string, number, or boolean — with at most **16** own
   string keys, every key of **1–64** UTF-16 code units, and every value
   exactly one of a string of at most **256** UTF-16 code units, a
   **finite** number, or a **boolean**. A nested object, an array
   value, a `null` entry, or a non-finite number is refused. The worst
   case is about 5.2 KiB, far under the 65 536-byte body ceiling, so the
   field rule — not the transport ceiling — becomes the operative bound.
   An absent `features` means missing or `undefined` only: a create
   stores `{}` and an update keeps the stored object, because omitting
   the field is how the desk preserves an existing value.
2. **An out-of-bound or non-object present `features` is refused by
   name, never coerced or dropped, with nothing written.** A present
   `null` is refused rather than coerced to `{}`, because coercing it
   would silently wipe a stored object; a present string, number,
   boolean, or array is refused rather than silently falling through to
   the stored value or `{}`. Every violation — wrong top-level type,
   more than 16 keys, an empty key or a key over 64 code units, a string
   value over 256 code units, a nested object, an array or `null` entry,
   or a non-finite number (`1e999` over HTTP, `Infinity` directly, `NaN`
   on a direct store call) — answers the shared envelope with HTTP 400,
   `code: "VALIDATION_FAILED"`, `details.field: "features"`, and one
   plain catalogue sentence, in both `UpsertRoom` and `UpsertRoomType`.
   Nothing is created or overwritten: an existing room or type keeps
   every stored field and its state, and no `room-upserted` event is
   emitted, so a refused write can never be read as a successful save;
   a value the service can name never becomes an `INTERNAL_ERROR` 500.
3. **Both stores refuse identically from one shared check, and reads
   and stored values do not move.** The rule is one shared check in
   `store.ts` used by both `RoomStore` and `PostgresRoomStore`, running
   before any record build or transaction, so the in-memory and Postgres
   answers agree and the store chosen at boot is not observable in the
   `features` answer or in the stored value. No migration, `CHECK`
   constraint, backfill, truncation, or read-time re-validation is added:
   an object already stored outside the rule — including an array, a
   nested object, a non-finite number, or an over-long value written
   before this change — keeps reading exactly as today and is never
   rewritten, migrated, or repaired, so a manager corrects it by
   re-saving it inside the shape. Responses and reads (`ListRoomTypes`,
   `ListRoomsByState`, and the room records) keep their shapes and
   behaviour.

### 43.2 Explicit no-change statements

- `FR-RMS-4` and `FR-ADM-3` keep their capability wording. They already
  promise that saved features appear in the room inventory; this change
  constrains what a write accepts rather than widening either FR, so the
  new obligations live in `FR-FEA-1`..`FR-FEA-4` (`BR-73`), and
  `FR-RMS-4` gains an amendment pointer only.
- `FR-CAP-1`..`FR-CAP-4`, `BR-69`, `FR-MGMT-3`, and the manage form's
  `1..20` capacity rule stand as written; the onboarding wizard sentence
  is untouched.
- `FR-GID-2` and `BR-63` stand as written for guest `contact` and
  `preferences`, including the guest helper's present-`null` coercion to
  `{}` (`services/guests/src/store.ts:187-189`); this rule deliberately
  differs for a present `null` `features` and does not change the guest
  helper.
- `BR-30` stands as written ("capacity … features saved per room and
  room type appear in the room inventory"); the new rule is `BR-73`
  (`docs/requirements/business-rules.md` section 6), and section 9
  records the bound as a fixed code rule rather than a per-hotel setting.
- No data model change: the two `features` JSONB columns and their
  shapes, tables, columns, migrations, `CHECK` constraints, backfills,
  truncations, stored values, and data-dictionary entries are not added
  or changed by the implementation, and no stored row is rewritten. The
  data dictionary records the new write rule in its Room and Room type
  entries (sections 8 and 9) without inventing an entity or field.
- No request, response, route, or status change: `features` keeps its
  place in both requests and the room-type response, no field is added,
  lost, or renamed, no response status moves, no code token joins the
  shared enum, and no desk-visible catalogue key, screen, control, or
  print rule is added or removed. The refusal sentence is one plain
  catalogue sentence under `NFR-I18N-1`.
- No desk surface change: `features` is absent on every screen write
  (`app/src/views/ManageView.vue:1092`;
  `docs/product/rooms-rates-management.md:126`), so no screen, control,
  route, label, copy, state, or print rule moves and no UI contract
  section applies.
- No data repair or read-time rule: an object already stored outside the
  bound keeps reading exactly as today, and no migration, `CHECK`,
  backfill, truncation, or re-validation is specified. The change
  refuses new out-of-bound writes only.
- The capability rows are unchanged: this constrains two existing
  writes rather than adding a capability, so the 40-capability count in
  section 4 stands.

### 43.3 Behaviour-scoped functional requirements

Ids use the `FEA` (features) namespace, continuing the slice-scoped
pattern of sections 10–42; `RMS` stays the room-inventory namespace and
`ADM` the owner setup namespace. Each FR maps to an accepted
done-condition in `AC-FEA-1`..`AC-FEA-3`; the `FEA-1`..`FEA-8` cases in
the `qa-lead` traceability matrix are guard cases, not these FR ids.

FR-FEA-1 — A present `features` within the declared shape is stored
verbatim, and an absent `features` keeps its create-`{}`/update-keeps
meaning.
Given an `UpsertRoomType` or `UpsertRoom` write with `features` present
as one plain object — not `null`, an array, a string, a number, or a
boolean — with at most 16 own string keys, every key of 1–64 UTF-16 code
units, and every value a string of at most 256 UTF-16 code units, a
finite number, or a boolean, including the fixtures
`{"extraBed": true, "balcony": true, "seaView": true}` and
`{"view": "sea"}` and the exact boundaries of 16 keys, a 64-code-unit
key, and a 256-code-unit string value; when the write is accepted; then
the object is stored verbatim and comes back unchanged in both stores,
with every other field written exactly as today. Given `features` is
absent (omitted or `undefined`); then a create stores `{}` and an update
keeps the stored object, and the existing room or type's fields, state,
and `features` value do not move. The published request, response, and
read shapes are unchanged. Traces to: `AC-FEA-1`; FR-RMS-4, FR-ADM-3;
`BR-73`.

FR-FEA-2 — Any out-of-bound or non-object present `features` is refused
by name in both operations and both stores, with nothing written.
Given an `UpsertRoomType` or `UpsertRoom` write with `features` present;
when the value is not a plain object — a string, a number, a boolean, an
array, or `null` — or has more than 16 own keys, has an empty key or a
key over 64 UTF-16 code units, has a string value over 256 UTF-16 code
units, a nested object, an array or `null` entry, or a non-finite
number (`1e999` over HTTP, `Infinity` directly, `NaN` on a direct store
call); then the write is refused with HTTP 400 and the shared envelope,
`code: "VALIDATION_FAILED"`, `details.field: "features"`, and one plain
catalogue sentence; a present `null` is never coerced to `{}` and a
present non-object is never silently dropped; nothing is created or
overwritten, an existing room or type keeps every stored field and its
state, no `room-upserted` event is emitted, and the same request gets
the same answer from the in-memory and the Postgres store — never a
success carrying the old value or `{}`, and never an `INTERNAL_ERROR`
500. Traces to: `AC-FEA-2`; FR-RMS-4, FR-ADM-3; NFR-I18N-1;
NFR-CON-1; `BR-73`.

FR-FEA-3 — The rule is one shared check inside the store; both stores
agree and the stored rows and reads do not move.
Given either store; when a write is refused under FR-FEA-2; then it is
refused by the same module-level check in `store.ts` that `RoomStore`
and `PostgresRoomStore` both run before they build a record or open a
transaction, so the store chosen at boot is not observable in the
`features` answer or in the stored value; the stored rows are
byte-identical to before the request; and a `features` object already
stored outside the bound — including an array, a nested object, a
non-finite number, or an over-long value written before this change —
keeps reading exactly as today, because no migration, `CHECK`
constraint, backfill, truncation, or read-time re-validation exists.
Given the same accepted request runs against both stores; then both
answer the same status and store the same values, and the reads
(`ListRoomTypes`, `ListRoomsByState`, and room-type/room reads) keep
their shapes and behaviour. Traces to: `AC-FEA-3`, `AC-FEA-1`;
FR-RMS-4; NFR-CON-1; `BR-73`.

FR-FEA-4 — The aligned artefacts and the guards ship together.
Given the change ships; when verification runs; then the `features`
schema and `errors[].when` lines in both contracts name the declared
shape and the `features` refusal; the LLD section 42 delta and the
operation row at `:236` name the bound and refusal; the
`docs/technical/api-spec.md` section-2 note and the schema note (rule in
module logic; no migration or `CHECK`) are aligned; the three LLD
`features`-bound statements carry their supersede note; the three
requirements "`features` stays unbounded" clauses carry their supersede
pointers to this section; both stores carry guards for every accepted
boundary and every refusal class (over 16 keys, empty and 65-code-unit
keys, 257-code-unit value, nested object, array, `null` entry,
non-finite number, present non-object, absent-keeps-stored), proving the
nothing-written and no-`room-upserted` half; and the existing guards —
the #640 guest payload shape guards, the #637 capacity guards, and the
existing Rooms fixtures — stay green in the Rooms and Guests suites
with and without `TEST_PG_URL`. Traces to:
`AC-FEA-1`..`AC-FEA-3`; FR-RMS-4, FR-ADM-3; NFR-I18N-1; `BR-73`.

### 43.4 Non-functional requirements delta: no-change statement

No new NFR is added and no existing NFR changes. The NFRs above hold as
written for this change:

- Response performance (`NFR-PERF-1`, `NFR-PERF-2` hold): the rule is
  one in-process object check per write inside the request the service
  already serves — no round trip, no scan, no poll, and no new screen
  read — so neither the desk target nor the report target moves.
- Concurrency and safety (`NFR-CON-1` hold): no new concurrent write
  path appears, no lock, transaction, or serialisation point is added,
  the #631 count-and-insert comparison is untouched, and the check runs
  before any write, so nothing is claimed, locked, or serialised that is
  not today.
- Availability (`NFR-AVL-1` holds): every refusal is decided inside the
  Rooms service on-premise, so no caller gains a dependency outside the
  host.
- Internationalisation (`NFR-I18N-1` holds): the refusal is one plain
  catalogue sentence naming the field rule, renders no envelope code,
  status number, or driver/SQL/host/stack text, and the English and
  Vietnamese key sets stay at parity with matching placeholders, so
  `script/catalogue-coverage-check.sh` stays green.
- Transport bounds (`NFR-BND-1`..`NFR-BND-3` hold): no route, body
  ceiling, parse refusal, header, body-read, response-write, or idle
  bound moves; the `features` bound is a field rule inside the existing
  65 536-byte body ceiling, and its worst case is about 5.2 KiB.
- Audit and time (`NFR-AUD-1`, `NFR-TZ-1` hold): a refused write records
  nothing and emits no event, a committed write keeps its actor exactly
  as today, and no date or display form changes.
- Security (`NFR-SEC-1`, `NFR-SEC-2` hold): both operations keep their
  session guard and recorded-actor rule; a refused request writes
  nothing and reveals no more than the refusal already does.

The shape bounds are fixed code constants and the rule is fixed code
behaviour, not per-hotel configuration: the fixed/configurable split in
`docs/requirements/business-rules.md` section 9 records the rule as
fixed, so no owner setting, deployment file, or environment variable can
widen or narrow the accepted shape.

### 43.5 Traceability handoff for `qa-lead`

Each row traces to `AC-FEA-1`..`AC-FEA-3`, to this section's four FRs,
and to `BR-73`. Guards that exist are cited `file:line` against the tree
this requirement was written on; where no guard exists yet, the row
names the missing guard explicitly and the implementation PR creates it,
for `qa-lead` to re-pin at the merged head.

| Item | Guard (on disk today; a row marked missing is created by the implementation PR) | Handoff note for `qa-lead` |
|---|---|---|
| FR-FEA-1 accepted shape and absent meaning | `services/rooms/src/server.test.ts:349-368` (`features: { extraBed: true }` accepted on `UpsertRoomType`), `:1152-1175` (`features: { balcony: true }` accepted on `UpsertRoomType`), `services/rooms/contract-tests/UpsertRoomType.json:5` (`features: { seaView: true }`), `services/rooms/contract-tests/UpsertRoom.json:5` (`features: {}`) | Missing guard `G-FEA-1`: both operations and both stores accept the boundary shape — 16 keys, a 64-code-unit key, a 256-code-unit string value, a finite number, a boolean, `{"extraBed": true, "balcony": true, "seaView": true}`, and `{"view": "sea"}` — and return the object verbatim; an absent `features` on a create stores `{}` and on an update keeps the stored object while every other field and state stay unchanged |
| FR-FEA-2 every refused class writes nothing | `services/rooms/src/server.test.ts:1261-1321` (the #637 refusal matrix shape and raw-JSON non-finite input), `:1323-1367` (the #637 nothing-written and no-event proof), `services/rooms/src/pgstore.test.ts:384-452` (the Postgres twins) | Missing guards `G-FEA-2`: for each of a string, number, boolean, array, and `null` top-level `features`; 17 keys; an empty key; a 65-code-unit key; a 257-code-unit string value; a nested object; an array entry; a `null` entry; and a non-finite number (`1e999` over HTTP, `Infinity` directly, `NaN` on a direct store call), on both operations and both stores, assert HTTP 400, `code` `VALIDATION_FAILED`, `details.field` `features`, the plain catalogue sentence, and a fresh `traceId`, and never a 5xx; assert an existing room or type keeps every stored field and state byte-identical, no new `room-upserted` event joins the outbox, and a refused create leaves no row at all. Include present `null` refused, not coerced to `{}`, and a present non-object never silently keeping the old object |
| FR-FEA-3 one shared check, store parity, stored objects unchanged | `services/rooms/src/store.ts:288-291`, `:319-322` and `services/rooms/src/pgstore.ts:150-153`, `:210-213` (the three-line `typeof` guard the refusal replaces); `services/rooms/src/server.test.ts:1369-1433` and `services/rooms/src/pgstore.test.ts:454-469` (the #637 shared-check and never-re-validate pattern); `services/rooms/src/server.ts:89-102` (the dispatch the guards drive) | Missing guard `G-FEA-3`: the same accepted request against both stores answers the same status and stores the same values, and each refusal answers the same code, field, and sentence; a room with pre-existing out-of-bound `features` (an array, a nested object, a non-finite number, or an over-long value seeded directly or through SQL) still reads back unchanged after a refused update and after an ordinary read, proving no read-time re-validation; no migration or `CHECK` is added under `services/rooms/migrations/`; the in-memory and Postgres answers are compared field for field |
| FR-FEA-4 aligned artefacts and suite | `script/contract-check.sh` over `contracts/http/UpsertRoom.json` and `UpsertRoomType.json`; `services/rooms/contract-tests/UpsertRoom.json`, `UpsertRoomType.json`; `docs/architecture/lld.md:236`; `docs/technical/schema.md:109`, `:113`; `services/guests/src/server.test.ts:501-910` (the #640 shape precedent stays green) | `architect` updates the `features` schema and `errors[].when` lines in both contracts, LLD section 42 plus the operation row at `:236`, the API-spec section-2 note, the schema note (rule in module logic; no migration or `CHECK`), and the supersede note for the three LLD `features`-bound statements; `qa-lead` maps the section and the FEA-1..FEA-8 cases; the Rooms suite stays green with and without `TEST_PG_URL`, and the #640 guest payload guards pass without an assertion change |
| The catalogue sentence and locale parity | `script/catalogue-coverage-check.sh`; `services/rooms/src/messages.en.json:180-181` (the #637 capacity sentence precedent), `services/rooms/src/messages.test.ts` | Missing: one plain sentence for the `features` refusal, resolving through the message catalogue at English/Vietnamese parity with matching placeholders, rendering no envelope code, status number, or stack text; no desk-visible key changes |
| No-change gates (data model, state machine, desk, e2e, guest helper) | no migration file under `services/rooms/migrations/` for this change; `services/rooms/src/server.test.ts:1469` and `services/rooms/src/pgstore.test.ts:476` (the #773 release targets stay as shipped); `app/src/views/ManageView.test.ts:414-433`; `app/e2e/manage.spec.ts:78-89`; `services/guests/src/server.test.ts:903-910` (the #640 bounds stay as declared) | Covered by re-run: no schema, migration, state, release target, desk control, route, label, state, catalogue-visible copy, or print change; the manage form still sends no `features`, the guest helper still coerces its own present `null` to `{}` and keeps its guards green, and the e2e manage flow stays green. A new field, status, schema, or desk assertion is a re-tier finding (section 43.6) |

Per-flow implementation diagram (T2). The architecture-side view is the
LLD section 42 delta and the refreshed inventory-write edges on
`docs/architecture/services/rooms.md`; this is the requirements-side view
of the same flow, citing the code edges this section was written
against. The in-memory write edges are
`services/rooms/src/store.ts:276-335`; the Postgres twins are
`services/rooms/src/pgstore.ts:143-267`.

```mermaid
flowchart TD
    A[POST /v1/rooms/UpsertRoom or /v1/rooms/UpsertRoomType  services/rooms/src/server.ts:139-160] --> B{features present?}
    B -- omitted or undefined --> C[Store as today: create stores an empty object, update keeps the stored object, then emit room-upserted  services/rooms/src/store.ts:288-291, :319-322, services/rooms/src/pgstore.ts:150-153, :210-213]
    B -- present --> D{One plain object within the declared shape  new shared check in store.ts}
    D -- yes: at most 16 own keys, key 1-64 code units, value string up to 256 code units, finite number, or boolean --> W[Store the object verbatim, then emit room-upserted  services/rooms/src/store.ts:283-300, :312-334, services/rooms/src/pgstore.ts:154-198, :214-267]
    D -- no: null, array, string, number, boolean, over 16 keys, empty or 65-code-unit key, 257-code-unit value, nested object, array or null entry, non-finite number --> R[400 VALIDATION_FAILED, details.field features, one plain catalogue sentence]
    R --> N[Nothing written: no row created or overwritten, existing room or type keeps every field and state, no room-upserted event  services/rooms/src/store.ts:288-291, :319-322, services/rooms/src/pgstore.ts:150-153, :210-213]
    C --> OK[200 with today's response fields; reads unchanged  services/rooms/src/server.ts:139-160]
    W --> OK
    N --> G[Manager re-saves inside the shape; a features object stored before the change keeps reading exactly as stored]
```

Failure/rollback path: every refusal is decided before any row is built
or any transaction opens, so a refused upsert creates no row, overwrites
no field, changes no state, and emits no `room-upserted` event in either
store; a non-finite value that could reach the driver now stops at the
shared check instead of becoming an `INTERNAL_ERROR` 500 or a coerced
stored value. No desk surface sends `features`, so the desk cannot reach
the refusal from its own screens. The whole change reverts with the
single implementation PR — the shared check, its two call sites, the
catalogue sentence, the guards, and the contract/LLD text disappear
together, and the three-line `typeof` guard and every request the
service accepted before are restored. No migration, `CHECK`, backfill,
or data repair exists in either direction: a `features` object already
stored outside the bound keeps reading exactly as stored before and
after the change, and a manager corrects it by re-saving it inside the
shape (R-28). The #640 guest helper and its present-`null` coercion are
not part of the revert.

### 43.6 Explicitly not specified here (plus gate dependencies)

- Implementation — the shared check in `store.ts`, its two call sites,
  the catalogue sentence, and the guards — is the downstream `dev` PR
  for #774, not this section.
- Acceptance criteria, the scope decision, and the recorded risk are
  `product-owner` work (`AC-FEA-1`..`AC-FEA-3`, D-47, R-28); the
  `features` schema and `errors[].when` lines in both contracts, LLD
  section 42 plus the operation row at `:236`, the API-spec section-2
  note, the schema note (rule in module logic; no migration or `CHECK`),
  and the supersede note for the three LLD `features`-bound statements
  are `architect` work; the guard mapping above is `qa-lead` work
  (traceability matrix section 35, cases FEA-1..FEA-8); the release and
  rollback note is `release-manager` work. `spec-reviewer` gates the
  set.
- Refusal precedence between two invalid fields at once is not decided
  here: the existing `requireString` and `requireCapacity` refusals for
  `name`, `number`, `roomType`, `actor`, and `capacity` keep their order,
  and the `features` check sits where its field is read; no guard may
  depend on one refusal outranking another across fields.
- Out of scope: a rate-plan `features` field or concept (no such field
  exists today); nested feature values, arrays, or longer feature
  values; an upper capacity bound; a migration, `CHECK`, backfill,
  truncation, or read-time re-validation; repairing a `features` object
  already stored outside the bound; changing the #640 guest
  `contact`/`preferences` helper or its present-`null` coercion; the
  #637 capacity rules; and any desk screen, control, copy, or layout
  change.
- No UI contract gap applies: no desk surface offers or sends
  `features`, the product spec records the same at
  `docs/product/rooms-rates-management.md:126`, and no screen, control,
  route, state, catalogue-visible copy, or layout changes.
- No implementation PR opens until `SPEC-GATE PASS` on #774.

<!-- ao-role: business-analyst -->
Role: business-analyst · AO session hotel-mgmt-1215

<!-- ao-role: business-analyst -->
Role: business-analyst · AO session hotel-mgmt-1247

<!-- ao-role: business-analyst -->
Role: business-analyst · AO session hotel-mgmt-1261

<!-- ao-role: business-analyst -->
Role: business-analyst · AO session hotel-mgmt-1278

<!-- ao-role: business-analyst -->
Role: business-analyst · AO session hotel-mgmt-1287

<!-- ao-role: business-analyst -->
Role: business-analyst · AO session hotel-mgmt-1326

<!-- ao-role: business-analyst -->
Role: business-analyst · AO session hotel-mgmt-1378

## 44. Desk UI 100% board parity (Refs #830)

Requirements delta for the #830 owner directive of 2026-12-20 (D-48):
after the refreshed #563 audit at master `1195b9b` (issue comment
6722330389, evidence under `docs/testing/evidence/563/`), the desk UI
must match the owner design boards at 100% rather than "nearly
identical", and stay readable as live data renders. The directive
closes the eight app-vs-board gaps recorded in #563 that were not
owner-requested/approved: G-MG-1 (Manage numbered `h2` section
headings), G-MN-1 (Main separate `Chờ kiểm tra` card), G-MN-2 (Main
table headers), G-MN-3 (Main copy `Làm mới` / `Phòng ngừng sử dụng`),
G-OB-1 (Onboarding `Thiết lập khách sạn` setup header), G-RM-1 (Rooms
bare chip labels), G-ST-2 (Stay blank check-in status strip), and
G-AD-2 (Admin curated three-row config summary).

Tier T2 (reader-visible UI/copy/layout parity only; no product
behaviour, API, backend, data-model, refusal, or token change). The
product-owner scope, UI contract delta, catalogue table, preserved
list, guard/evidence requirements, and done-conditions are
`docs/product/desk-ui-design-rollout.md` [section 6.23](../product/desk-ui-design-rollout.md)
and `docs/product/acceptance-criteria.md` [section 36](../product/acceptance-criteria.md)
(`AC-PAR-1`..`AC-PAR-10`), with the decision recorded as D-48 in
`docs/project/decision-log.md`. This section records the requirements
half: the decision (44.1), the explicit no-change statements (44.2),
the presentation-scoped FRs `FR-PAR-1`..`FR-PAR-10` (44.3), the NFR
delta as a no-change statement (44.4), the traceability handoff and
per-flow implementation diagram (44.5), and the gate dependencies plus
out-of-scope list (44.6). The existing MVP FRs in sections 1–2 keep
their wording and the section 4 capability count (40) is unchanged;
the parity obligations live in the `PAR` slice namespace and the
amended clauses below carry pointers to this section. No
`docs/README.md` row flips: the requirements files this change touches
are already `active`, and the MVP-requirements index row gains the
section reference only.

As-built trace at this spec head (pre-change), read-only. The pins
below are the state this requirement was written against; the
implementation PR refreshes them per maintain-with-code.

- **Manage (G-MG-1).** Section A opens directly on the card `h3`
  (`app/src/views/ManageView.vue:50-57`), section B on its card `h3`
  (`:209-217`), and section C on its card `h3` (`:419-427`); no
  numbered section `h2` exists. `app/src/views/ManageView.test.ts:286-304`
  pins the three section hooks and card `h3` labels; the board
  wireframe and numbered `h2` lines live in
  `docs/design/RoomsRates.dc.md` section 4.
- **Main (G-MN-1, G-MN-2, G-MN-3).** The need-cleaning card renders one
  mixed `desk-cleanup-list` holding dirty rows (clean action) and
  awaiting-inspection rows (inspect action) with one shared empty line
  (`app/src/views/DeskView.vue:125-181`); there is no separate
  awaiting-inspection card. The three stay cards render DataTable
  column headers (`Khách` / `Hạng phòng` / `Trả phòng`) at
  `app/src/views/DeskView.vue:57-118`. The Main copy keys carry
  `Tải lại` and `Ngưng bán`: `messages/vi.json:377` (`desk.today.refresh`),
  `:383` (`desk.today.out_of_order`), `:409` (`desk.board.intro`),
  `:646` (`desk.today.empty_outoforder`), and `:725`
  (`desk.rooms.intro`), with English at `messages/en.json:377`,
  `:383`, `:409`, `:646`, `:725`. Existing guards pin the merged list
  (`app/src/views/DeskView.test.ts:311-319`, `:409-418`, `:484`,
  `:493-500`), the two-column headers (`app/e2e/design-facts.ts:214-238`,
  `app/e2e/design-facts.spec.ts:183-241`), and the Main heading/button
  copy (`app/e2e/design-facts.ts:197-212`).
- **Onboarding (G-OB-1).** Every signed-in route renders the same
  `shell-nav` with tabs (`app/src/App.vue:126-223`); `/onboarding`
  carries no setup header label, and `app/src/App.test.ts:412-423`
  asserts `shell-nav` exists there. The Onboarding decided content
  pins only the step-1 h3, Continue, and input
  (`app/e2e/design-facts.ts:299-308`), and the allowlist records the
  header as shell-owned with no app counterpart
  (`docs/testing/dom-diff-allowlist.md`, Onboarding evidence
  paragraph).
- **Rooms (G-RM-1).** The shared `desk.rooms.chip_*` keys carry the
  qualified app labels: `messages/vi.json:732-736`,
  `messages/en.json:732-736`, consumed by the Rooms map
  (`app/src/views/RoomsView.vue:365-377`) and the Main room-map
  (`app/src/views/DeskView.vue:978-990`). `app/src/views/RoomsView.test.ts:619`
  pins the qualified VI label, and `app/e2e/design-facts.ts:245-253`
  pins the five qualified Main room-map chip labels.
- **Stay (G-ST-2).** The check-in card always renders the empty status
  paragraph under the check-in button (`app/src/views/StayView.vue:90-95`),
  reserving vertical space even when `checkinStatus` is empty;
  `app/src/stay-restyle.test.ts:58-72` pins the hook, and the parity
  suite asserts its populated text (`app/src/views/StayView.test.ts:440`,
  `:460`, `:2524`).
- **Admin (G-AD-2).** The configuration card renders the three board
  rows and then every remaining live config entry under its raw key
  (`app/src/views/AdminView.vue:221-263`), built from
  `otherConfigEntries` (`:503-511`) and the full `GetHotelConfig` value
  map (`:589-593`). `app/src/views/AdminView.test.ts:254-257` pins the
  raw `timezone` row and its value; `app/src/admin-restyle.test.ts:77-80`
  and `:105-107` pin the hooks and `otherConfigEntries`.
- **Gates and evidence.** Design-facts pins the Main, Onboarding,
  Rooms, and Admin facts at `app/e2e/design-facts.ts:193-254`,
  `:299-328`, and `:425-432`; the DOM-diff allowlist wires Main DD-01
  through DD-07 (`app/e2e/dom-diff.ts:115-147`) and Rooms DD-17 through
  DD-20 (`:311-360`, notes at `:335-339`); the catalogue check enforces
  the eight runtime mirrors byte-identical to `messages/en.json`
  (`script/catalogue-coverage-check.sh:105-123`); and the living audit
  record is the refreshed #563 comment with evidence indexed at
  [README.md](../testing/evidence/563/README.md).

### 44.1 Decision: the owner boards win for the eight gaps, every other recorded decision stands

The decided behaviour, in three parts:

1. **For the eight listed gaps the owner boards are authoritative, in
   both locales.** Each gap closes to the board's rendered layout and
   copy at the one `1200px` content width: Manage shows the approved
   markdown board's three numbered `h2` headings above the card groups;
   Main shows the separate `Chờ kiểm tra` / `Awaiting inspection` card,
   headerless plain two-cell stay rows, and the board copy `Làm mới` /
   `Refresh` and `Phòng ngừng sử dụng` / `Rooms out of service`;
   Onboarding shows the slim setup header labelled `Thiết lập khách
   sạn` / `Hotel setup` in place of the tabbed shell; Rooms and the Main
   room-map use the board's bare chip labels; Stay renders the check-in
   status paragraph only when it has text; and Admin shows only the
   board's curated three-row configuration summary. The per-screen
   clauses and catalogue delta are `FR-PAR-1`..`FR-PAR-8`, mapped
   one-to-one to `AC-PAR-1`..`AC-PAR-8`; the #563 accepted-divergence
   dispositions for these eight gaps are superseded by D-48 and this
   section.
2. **Every other owner-requested or decided divergence and app-required
   extra stays unchanged.** The preserved set is: G-ST-1 reviewer role
   select (`#567`), G-BK-1 app-localized Book DatePicker (`#581`),
   G-SH-4 narrow nav spacing (D-29 / `#648`), G-BM-1 / D-28 booking
   decisions (`#648`), G-SH-5 with `docs/design/*` read-only and
   untouched, the sign-in gate and account disclosure, the offline
   banner, the app-only Manage and Bookings tabs, the DailySheet
   cross-check line, the Move room card (`#647` / D-27), the app-only
   five-lane room board and Main room-map section (their shared chip
   labels move with the Rooms keys; the sections themselves stay), the
   unknown-floor group and Rooms housekeeping buttons, wizard steps 2–4,
   and the recorded flow states. No re-litigation, removal, or behaviour
   change is in scope for any of them.
3. **Catalogue copy lands once in both locales and every guard is
   updated, never weakened.** The changed or new visible strings are the
   keys below; both `messages/vi.json` and `messages/en.json` keep exact
   key and placeholder parity, and the eight runtime mirrors stay
   byte-identical to `messages/en.json`
   (`script/catalogue-coverage-check.sh`). The Admin summary reuses
   `desk.admin.config_version_label`, `desk.admin.config_checkin_label`,
   and `desk.admin.config_checkout_label`; `desk.rooms.refresh` is
   already `Làm mới` / `Refresh` and stays unchanged. The header keys
   `desk.today.th_guest`, `desk.today.th_room_type`, and
   `desk.today.th_checkout` no longer render on Main (removal of the
   now-unused keys follows the normal catalogue process if the
   implementation removes them; parity rules still apply). The
   design-facts and DOM-diff gates remain in place and green with
   assertions/allowlist entries updated to pin the closed gaps, the
   component/unit/browser suites are updated, and the #563 living
   record, disposition table, and affected side-by-side evidence images
   are refreshed in the same change; `docs/design/*` stays
   byte-identical.

| Key | Change | Vietnamese | English |
|---|---|---|---|
| `desk.manage.section_types` | new | `1. Loại phòng` | `1. Room types` |
| `desk.manage.section_rooms` | new | `2. Phòng và tầng` | `2. Rooms and floors` |
| `desk.manage.section_rates` | new | `3. Giá theo ngày` | `3. Nightly prices` |
| `desk.today.awaiting_inspection` | new | `Chờ kiểm tra` | `Awaiting inspection` |
| `desk.today.empty_awaiting_inspection` | new | `Hiện không có phòng chờ kiểm tra. Phòng đã dọn sẽ hiện ở đây.` | `No rooms awaiting inspection right now. Cleaned rooms appear here.` |
| `desk.today.refresh` | changed VI | `Làm mới` | `Refresh` |
| `desk.today.out_of_order` | changed | `Phòng ngừng sử dụng` | `Rooms out of service` |
| `desk.today.empty_outoforder` | changed | `Hiện không có phòng ngừng sử dụng.` | `No rooms out of service right now.` |
| `desk.board.intro` | changed VI | `Toàn cảnh mọi phòng trong nháy mắt, nhóm theo trạng thái. Nhấn Làm mới để cập nhật.` | `Every room at a glance, grouped by state. Refresh to update.` |
| `desk.rooms.intro` | changed VI | `Toàn cảnh mọi phòng trong nháy mắt, nhóm theo tầng. Nhấn Làm mới để cập nhật.` | `Every room at a glance, grouped by floor. Refresh to update.` |
| `desk.shell.setup_header` | new | `Thiết lập khách sạn` | `Hotel setup` |
| `desk.rooms.chip_ready` | changed | `Sẵn sàng` | `Ready` |
| `desk.rooms.chip_occupied` | changed VI | `Có khách` | `Occupied` |
| `desk.rooms.chip_needs_cleaning` | changed | `Cần dọn` | `Needs cleaning` |
| `desk.rooms.chip_awaiting_inspection` | changed | `Chờ kiểm tra` | `Awaiting inspection` |
| `desk.rooms.chip_out_of_service` | changed | `Ngừng sử dụng` | `Out of service` |

### 44.2 Explicit no-change statements

- **Existing MVP requirements keep their wording.** `FR-RES-*`,
  `FR-FDK-*`, `FR-RMS-*`, `FR-RTE-*`, `FR-GST-*`, `FR-BIL-*`,
  `FR-RPT-*`, `FR-ADM-*`, and `FR-CUS-*` in sections 1–2 are unchanged;
  the parity obligations live in `FR-PAR-1`..`FR-PAR-10`, and
  `FR-DSK-1`, `FR-DSK-2`, `FR-DSK-6`, `FR-RST-1`, `FR-RST-2`,
  `FR-RST-4`, `FR-RST-6`, `FR-RST-7`, and `FR-MGMT-1` gain amendment
  pointers only. No new MVP capability, story, or section 4 traceability
  row is added; the 40-capability count stands.
- **No product behaviour or API change.** Every operation, route,
  request and response field, status set, validation, refusal
  condition, state transition, event, audit row, idempotency key, read
  call, poll, persistence path, and print output stays exactly as
  today. The Main housekeeping buttons still drive the existing
  dirty-to-clean-to-inspected transitions with count refresh; the Stay
  check-in, arrival-pick, move-room, checkout, and refusal flows are
  unchanged; the Admin config read/write and role gate are unchanged;
  the Manage list/form/grid operations and partial-save behaviour are
  unchanged; and the Onboarding launch gating, steps 1–4, validation,
  and persistence are unchanged.
- **No data-model or schema change.** No entity, field, table, column,
  index, migration, backfill, or stored value moves
  (`data-dictionary.md` unchanged).
- **No business-rule change.** No domain policy is added or changed
  (`business-rules.md` unchanged); the copy/layout parity clauses
  restate existing capabilities and add no per-hotel setting.
- **No token or component-family change.** `app/src/theme/tokens.ts`
  is untouched; the `18px` `h2` value, teal header, primary, ink, muted,
  card, border, radius, and 44px target values come from the existing
  shared token set. No new route, nav tab, print route, or print
  template is added.
- **No print change.** `FR-DSP-4`, `FR-BIL-4`, `NFR-DSK-2`, and
  `NFR-RST-2` hold: no print route or document is touched, and no
  screen styling or copy leaks into print.
- **No change to the preserved decisions or extras.** G-ST-1 (`#567`),
  G-BK-1 (`#581`), G-SH-4 / D-29 (`#648`), G-BM-1 / D-28 (`#648`),
  G-SH-5, the sign-in gate and account disclosure, the offline banner,
  the app-only Manage and Bookings tabs, the DailySheet line, the Move
  room card, the app-only five-lane room board, the Main room-map
  section, the unknown-floor group, the Rooms housekeeping buttons,
  wizard steps 2–4, and the recorded flow states all stay.
- **No design-file change.** `docs/design/*` (the seven `.dc.html`
  boards, `manifest.json`, and the approved `RoomsRates.dc.md`) stays
  read-only and byte-identical.
- **No new NFR.** NFR targets are unchanged; the no-change statement is
  section 44.4.
- **No data-load robustness or performance change.** The owner's
  "smooth when data renders" requirement is met on this issue by the
  board-parity layout/copy obligations above; the data-load robustness
  audit is a separate issue (#831) and no loading state, read count,
  poll cadence, timeout, or error path changes here.

### 44.3 Presentation-scoped functional requirements

Ids use the `PAR` (desk UI board parity) namespace, tracing one-to-one
to `AC-PAR-1`..`AC-PAR-10`. They constrain presentation and copy only:
routes, APIs, reads, writes, refusal conditions, state transitions,
values, and print output stay intact, and no new screen or flow beyond
the affected desk surfaces is specified here.

FR-PAR-1 — Manage renders the approved board's numbered section
headings in setup order.
Given a manager of any hotel role opens `/app/manage` in either locale;
when the screen renders; then each card group sits under the approved
`RoomsRates.dc.md` board's numbered `h2` heading in setup order —
`1. Loại phòng` / `1. Room types` above the room-types group,
`2. Phòng và tầng` / `2. Rooms and floors` above the rooms-and-floors
group, and `3. Giá theo ngày` / `3. Nightly prices` above the nightly
prices group — at the shared `18px` `h2` value with the existing tokens
and section spacing and stable test hooks, in both locales. The card
`h3` headings (`Loại phòng ({count})`, `Thêm phòng`, `Phòng theo tầng`,
`Giá theo ngày`) stay; every list, form, grid control, empty and
no-price state, refusal path, and operation behaves exactly as today.
Traces to: `AC-PAR-1`; FR-ADM-3, FR-RMS-4, FR-MGMT-1, FR-MGMT-2;
`NFR-I18N-1`; `BR-30`.

FR-PAR-2 — Main restores the separate `Chờ kiểm tra` card and removes
the merged clean-up list.
Given the Main board has rooms in the dirty and/or awaiting-inspection
states (or either list is empty); when staff open the Main board; then
the second card row renders three cards in board order — `Phòng cần
dọn` (dirty rooms only), `Chờ kiểm tra` / `Awaiting inspection`
(awaiting-inspection rooms only, new card), and `Phòng ngừng sử dụng`
(out-of-service rooms) — with each housekeeping card owning its own row
list, its row action (`mark cleaned` on the dirty card, `mark
inspected` on the awaiting-inspection card), and its own empty line;
the dirty empty line keeps `desk.today.empty_dirty` and the awaiting
card uses `desk.today.empty_awaiting_inspection`; no merged clean-up
list remains. The existing read calls, housekeeping transitions, count
refresh, busy state, error line, and out-of-service reason/date note
behave exactly as today; the app-only five-lane room board keeps its
own `desk.board.lane_*` labels. Traces to: `AC-PAR-2`; FR-FDK-5,
FR-RMS-2, FR-DSK-2, FR-RST-2; `NFR-I18N-1`.

FR-PAR-3 — Main renders the three stay cards as plain headerless
two-cell rows.
Given arrivals, in-house stays, or departures render on the Main board
(or a card is empty); when staff read the three stay cards; then no
`thead` or column-header row renders on any of the three cards,
including no rendered `Khách` / `Hạng phòng` / `Trả phòng` header, and
every populated row is the board's plain two-cell row with the same
primary cell on the left and secondary cell on the right and the same
values and order as today (guest plus booking code and booked room type
for arrivals; guest, room number, and planned checkout date for
in-house; guest, room type, or the existing fallbacks for departures);
when a card has no rows, the existing empty-state sentence still
renders. Every read call, payload, and row value is unchanged. The
design-facts table assertion is updated to pin the headerless two-cell
shape plus the empty wording, never dropped. Traces to: `AC-PAR-3`;
FR-FDK-5, FR-DSK-2, FR-RST-2; `NFR-I18N-1`.

FR-PAR-4 — Main copy matches the board, and no other screen's copy
moves.
Given staff read the Main board in either locale; when the screen
renders; then the refresh action reads `Làm mới` in VI (`Refresh` in
EN) through `desk.today.refresh`, the out-of-service card heading reads
`Phòng ngừng sử dụng` in VI (`Rooms out of service` in EN) through
`desk.today.out_of_order`, its empty line reads `Hiện không có phòng
ngừng sử dụng.` in VI (`No rooms out of service right now.` in EN)
through `desk.today.empty_outoforder`, and the refresh-action
instruction sentences `desk.board.intro` and `desk.rooms.intro` use
`Làm mới` in VI (`Refresh` in EN) — all through the catalogue, with VI
and EN parity and matching placeholders. The Rooms and Admin refresh
labels (`desk.rooms.refresh`, `desk.admin.refresh`) already read `Làm
mới` / `Refresh` and stay unchanged; no other screen's prose, button,
label, or control changes. Traces to: `AC-PAR-4`; FR-FDK-5, FR-DSK-2,
FR-RST-2; `NFR-I18N-1`, `NFR-DSK-1`, `NFR-RST-1`.

FR-PAR-5 — Onboarding renders the board's slim setup header.
Given the owner or manager opens the `/onboarding` route in either
locale; when the wizard renders; then the shell shows the owner board's
slim setup header — a `60px` teal `#0F4C47` bar with `padding: 0 24px`
and the `18px/700` label `Thiết lập khách sạn` in VI (`Hotel setup` in
EN) through `desk.shell.setup_header` — instead of the nine-tab nav, so
no `shell-nav` or tab row renders on that route; the app-required
locale pill and account disclosure remain at the right end of the bar
so the signed-in owner can switch locale and sign out; every other
route keeps the shared nine-tab shell and the D-29 narrow-band spacing
rule. The document title (`First-time setup` / `Thiết lập lần đầu`),
the centred `560px` wizard column, progress, steps 1–4, back/continue
navigation, per-step validation, persistence, and every existing step
sentence stay exactly as today; step naming and progress formatting are
not reworded. Traces to: `AC-PAR-5`; FR-ADM-1, FR-ADM-3, FR-DSK-1,
FR-DSK-7, FR-RST-1, FR-RST-7; `NFR-I18N-1`, `NFR-RST-1`.

FR-PAR-6 — Rooms uses the board's bare chip labels through the shared
keys.
Given rooms span the five display statuses; when staff read the Rooms
map (and the Main room-map section and card badges that share the
`desk.rooms.chip_*` keys); then the chips render the owner board's bare
labels — `Sẵn sàng`, `Có khách`, `Cần dọn`, `Chờ kiểm tra`, `Ngừng sử
dụng` in VI (`Ready`, `Occupied`, `Needs cleaning`, `Awaiting
inspection`, `Out of service` in EN) — in both locales through the
shared catalogue keys. The summary counts still equal the rendered
cards, and the status accents/tints, room type and live note lines,
housekeeping buttons, floor grouping, and unknown-floor group behave
exactly as today; the Main five-lane room board's own
`desk.board.lane_*` labels stay unchanged. Traces to: `AC-PAR-6`;
FR-RMS-1, FR-RMS-2, FR-RMS-3, FR-DSK-6, FR-RST-6; `NFR-I18N-1`,
`NFR-DSK-1`.

FR-PAR-7 — Stay removes the always-rendered blank check-in status
strip.
Given the Stay check-in card is idle with no check-in status text; when
staff open Stay; then no `stay-checkin-status` paragraph or reserved
blank vertical strip renders under the check-in button; given a
check-in status has text; then the existing status line renders with
its existing catalogue wording, test id `stay-checkin-status`, and
`role="status"` live region. The check-in, arrival-pick candidate load,
move-room, check-out, approval, refusal, and error flows behave exactly
as today. Traces to: `AC-PAR-7`; FR-FDK-1, FR-FDK-2, FR-DSK-4, FR-RST-4;
`NFR-I18N-1`.

FR-PAR-8 — Admin shows only the curated three-row configuration
summary.
Given the signed-in owner or manager opens Admin with a live
`GetHotelConfig` answer; when the hotel-configuration card renders;
then it shows only the curated three-row summary in board order:
Config version / `Phiên bản cấu hình` (`schemaVersion`), Check-in time /
`Giờ nhận phòng` (`standardCheckinTime`), and Check-out time / `Giờ trả
phòng` (`standardCheckoutTime`), through the existing
`desk.admin.config_version_label`, `desk.admin.config_checkin_label`,
and `desk.admin.config_checkout_label` keys with no new key. A missing
time value renders the plain missing placeholder `—` (never a raw key or
invented time). No other live config entry (`name`, `timezone`,
`requiredGuestFields`, `retentionFloorDays`, or any other) renders, and
no raw camelCase key or JSON value appears in the card; the card
heading, users/create/audit cards, loading/error states, role gate, and
every config read and write behave exactly as today. Traces to:
`AC-PAR-8`; FR-ADM-1, FR-ADM-4; `NFR-I18N-1`, `NFR-DSK-1`.

FR-PAR-9 — Preserved decisions, extras, and no behaviour drift stay
green.
Given the change ships; when it is verified; then no product
behaviour, API, backend, data-model, refusal, or token change is
introduced, every changed or new visible string resolves through the
VI-primary catalogue in both locales with matching placeholders and
`script/catalogue-coverage-check.sh` green (including the eight runtime
mirrors byte-identical), and every preserved owner-requested/decided
divergence and app-required extra stays unchanged: G-ST-1 reviewer role
select (`#567`), G-BK-1 app-localized Book DatePicker (`#581`), G-SH-4
narrow nav spacing (D-29 / `#648`), G-BM-1 / D-28 booking decisions
(`#648`), G-SH-5 with `docs/design/*` read-only and untouched, the
sign-in gate and account disclosure, the offline banner, the app-only
Manage and Bookings tabs, the DailySheet cross-check line, the Move
room card, the app-only five-lane room board, the Main room-map
section, the unknown-floor group, the Rooms housekeeping buttons,
wizard steps 2–4, and the recorded flow states. Traces to:
`AC-PAR-9`; FR-FDK-1, FR-FDK-2, FR-FDK-5, FR-RMS-1, FR-RMS-2,
FR-RMS-3, FR-RMS-4, FR-ADM-1, FR-ADM-3, FR-ADM-4; `NFR-I18N-1`,
`NFR-DSK-1`, `NFR-RST-1`.

FR-PAR-10 — The guards, tests, living audit record, and evidence are
updated with the change and never weakened.
Given an implementation PR for #830 is reviewed; when verification
runs; then the design-facts and DOM-diff gates remain in place and
green with their assertions and allowlist entries updated to pin the
closed gaps (Manage numbered headings, separate awaiting-inspection
card order, headerless two-cell stay rows, Main board copy, Onboarding
setup header, bare chip labels, conditional Stay status line, Admin
three-row summary) without deleting or weakening any guard; the
component/unit/browser tests (`ManageView`, `DeskView`, `RoomsView`,
`OnboardingView` / onboarding restyle, `StayView` / stay restyle,
`AdminView` / admin restyle, shell suites, and the design-facts / DOM
diff suites) pin the new layout and copy; the #563 living audit record,
gap disposition table, and affected `1200px` VI side-by-side evidence
images (with EN captures where the changed copy is affected) are
refreshed in the same change and `docs/testing/evidence/563/README.md`
is updated; and `docs/design/*` is byte-identical. Traces to:
`AC-PAR-10`; FR-FDK-5, FR-RMS-1, FR-RMS-2, FR-ADM-1, FR-ADM-3;
`NFR-I18N-1`.

### 44.4 Non-functional requirements delta: no-change statement

No new NFR is added and no existing NFR target changes. The NFRs above
hold as written for this change:

- Internationalisation and catalogue coverage (`NFR-I18N-1`,
  `NFR-DSK-1`, `NFR-RST-1` hold): every changed or new visible string
  resolves through the catalogue in both locales with matching
  placeholders and the runtime mirrors stay byte-identical, so
  `script/catalogue-coverage-check.sh` stays green; no hardcoded
  user-visible copy or hotel name is introduced.
- Response performance (`NFR-PERF-1`, `NFR-PERF-2` hold): the change
  adds no read, poll, write, round trip, or screen load; every screen
  keeps the same calls and reads the same payloads, and the layout/copy
  change does not move the desk or report targets.
- Concurrency and availability (`NFR-CON-1`, `NFR-CON-2`, `NFR-AVL-1`
  hold): no new concurrent path, lock, transaction, or external
  dependency is added; a failed read renders the existing plain
  read-error state with its retry and no write is queued or replayed.
- Security and audit (`NFR-SEC-1`, `NFR-SEC-2`, `NFR-AUD-1` hold): the
  sign-in gate, session expiry, role gate, recorded actor, and audit
  rows are unchanged; the Admin summary reads the same
  `GetHotelConfig` payload and writes nothing.
- Time, money, and locale (`NFR-TZ-1`, `NFR-I18N-1`, `BR-43` hold):
  the business-date display, desk dates, VND money shape, and catalogue
  sourcing stay as decided; no date, amount, or timezone rule moves.
- Touch, keyboard, and print (`NFR-DSP-3`, `NFR-DSK-3`, `NFR-DSK-2`,
  `NFR-RST-2`, `NFR-RST-3` hold): every interactive target keeps its
  `44px` minimum and no per-surface token fork appears; no print route,
  template, or document is touched and print isolation holds.

### 44.5 Traceability handoff for `qa-lead`

Each row traces to `AC-PAR-1`..`AC-PAR-10`, to this section's FRs, and
to the underlying MVP FRs. Guards that exist are cited `file:line`
against the tree this requirement was written on; where no guard exists
yet, the row names the missing guard explicitly and the implementation
PR creates it, for `qa-lead` to re-pin at the merged head.

| Item | Guard (on disk today; a row marked missing is created by the implementation PR) | Handoff note for `qa-lead` |
|---|---|---|
| FR-PAR-1 Manage numbered `h2` headings | `app/src/views/ManageView.test.ts:286-304` (section hooks and card `h3` labels in both locales), `app/e2e/manage.spec.ts:65-75` (route and section visibility), design source `docs/design/RoomsRates.dc.md` section 4 | Missing guard `G-PAR-1`: both locales render the three numbered `h2` headings in setup order (`1. Loại phòng` / `1. Room types`, `2. Phòng và tầng` / `2. Rooms and floors`, `3. Giá theo ngày` / `3. Nightly prices`) above their card groups at the `18px` `h2` value, with the card `h3` titles, every control, empty/no-price/refusal state, and operation unchanged; the browser flow pins the headings at `1200px` and refreshes `manage-vi.png` with EN evidence where affected |
| FR-PAR-2 Main separate `Chờ kiểm tra` card | `app/src/views/DeskView.test.ts:286-334` (cards, housekeeping buttons, VI copy), `:403-420` (clean-to-inspect flow), `:484-500` (retry/re-read rows), `app/e2e/design-facts.ts:193-212` (Main heading prefix) | Missing guard `G-PAR-2`: the second card row renders three cards in board order with separate dirty and awaiting-inspection lists, each owning its rows, action, and empty line (`empty_dirty` / `empty_awaiting_inspection`), no `desk-cleanup-list` mixed list remains, and count refresh, transitions, busy, error line, and out-of-service note stay green; update the design-facts heading prefix and DOM-diff Main allowlist notes/entries without weakening them |
| FR-PAR-3 Main headerless two-cell rows | `app/e2e/design-facts.ts:214-238` (decided table headers/empty wording), `app/e2e/design-facts.spec.ts:183-241` (table extraction), `app/src/views/DeskView.test.ts:248-268` (row values) | Missing guard `G-PAR-3`: no `thead`/column-header row renders on any of the three stay cards; populated rows are plain two-cell rows with the same primary/secondary values and order, the empty sentence still renders, and the design-facts table pin asserts the headerless two-cell shape plus empty wording instead of being dropped |
| FR-PAR-4 Main board copy | `messages/vi.json:377`, `:383`, `:409`, `:646`, `:725`; `messages/en.json:377`, `:383`, `:409`, `:646`, `:725`; `app/e2e/design-facts.ts:201-212` (heading and button copy) | Missing guard `G-PAR-4`: Main renders `Làm mới` / `Refresh`, `Phòng ngừng sử dụng` / `Rooms out of service`, `Hiện không có phòng ngừng sử dụng.` / `No rooms out of service right now.`, and the `Làm mới` refresh instruction in both locales; no `Tải lại` or `Ngưng bán` renders on Main; other screens' copy assertions stay green; catalogue parity and mirrors stay green |
| FR-PAR-5 Onboarding setup header | `app/src/views/OnboardingView.test.ts:61` (step 1), `:124` (seeded redirect), `:198` (persist and advance); `app/src/onboarding-restyle.test.ts:58-89` (hooks), `:49-54` (header token); `app/src/App.test.ts:412-423` (current `shell-nav` on `/onboarding`); `app/e2e/design-facts.ts:299-308` (Onboarding decided content) | Missing guard `G-PAR-5`: on `/onboarding` the shell renders the slim setup header with `Thiết lập khách sạn` / `Hotel setup` (`desk.shell.setup_header`), `60px` `#0F4C47`, `padding: 0 24px`, `18px/700`, no `shell-nav`/tab row, and the locale pill plus account disclosure remain; every other route keeps the nine-tab shell and D-29 narrow rule; update the design-facts Onboarding header/token handling and DOM-diff Onboarding evidence without widening exemptions; add EN and VI 1200px evidence |
| FR-PAR-6 Rooms bare chip labels | `app/src/views/RoomsView.test.ts:193` (counts-match-cards invariant), `:619` (ready chip VI label), `app/e2e/design-facts.ts:240-253` (Main room-map chips), `app/e2e/design-facts.spec.ts:263-311` (room-map fixtures), `app/src/views/DeskView.vue:978-990` and `app/src/views/RoomsView.vue:365-377` (shared keys) | Missing guard `G-PAR-6`: the five chips render the bare labels in both locales on Rooms and Main room-map chips/card badges through the shared `desk.rooms.chip_*` keys; counts-equal-cards, tints/accents, notes, actions, floor grouping, and unknown-floor group stay green; update the qualified-label fixtures in `design-facts.ts`/`design-facts.spec.ts` and the DOM-diff DD-19/DD-07 notes without weakening entries |
| FR-PAR-7 Stay conditional status line | `app/src/stay-restyle.test.ts:58-72` (hooks), `app/src/views/StayView.test.ts:440`, `:460`, `:2524` (populated/cleared status text), `app/src/views/StayView.vue:90-95` (current always-rendered paragraph) | Missing guard `G-PAR-7`: the idle check-in card renders no `stay-checkin-status` paragraph/blank strip; a populated status renders that line with its test id, `role="status"`, and existing wording; check-in, arrival-pick, move-room, check-out, approval, refusal, and error flows stay green |
| FR-PAR-8 Admin three-row config summary | `app/src/views/AdminView.test.ts:254-257` (current raw `timezone` row), `app/src/admin-restyle.test.ts:77-80` (hooks), `:105-107` (`checkinEntry`/`checkoutEntry`/`otherConfigEntries`), `app/e2e/design-facts.ts:425-432` (Admin headings/buttons) | Missing guard `G-PAR-8`: the config card renders only the three rows in board order with existing label keys and live `GetHotelConfig` values, a missing time renders `—`, no other config entry and no raw camelCase key or JSON value renders; users/create/audit cards, role gate, loading/error states, reads/writes stay green; update the restyle guard's `otherConfigEntries` expectation and Admin DOM-diff notes without weakening guards |
| FR-PAR-9 Preserved decisions, extras, and catalogue parity | `script/catalogue-coverage-check.sh:105-123` (mirrors), catalogue key parity check, existing guards for G-ST-1 (`StayView.test.ts`), G-BK-1 (`BookView.test.ts` / `book-restyle.test.ts`), G-SH-4 (`shell-restyle.test.ts:40-47`), G-BM-1 / D-28 (`BookingsView.test.ts`), the gate/account/offline banner hooks (`App.test.ts`), DailySheet and Move room hooks (`DeskView.test.ts`, `StayView.test.ts`) | Missing guard `G-PAR-9`: both catalogues and all eight mirrors carry the new/changed keys with matching placeholders and the catalogue coverage gate passes; every preserved decision and extra assertion keeps passing unchanged (no assertion deleted or relaxed), and the changed copy leaves no hardcoded string or hotel name |
| FR-PAR-10 Guards, tests, #563 record, evidence, read-only designs | `app/e2e/design-facts.ts:193-254`, `:299-328`, `:425-432`; `app/e2e/design-facts.spec.ts`; `app/e2e/dom-diff.ts:115-147`, `:311-360`; `docs/testing/dom-diff-allowlist.md` DD-01..DD-20 and evidence paragraphs; `docs/testing/evidence/563/README.md`; #563 audit comment staleness list | Missing guard `G-PAR-10`: design-facts and DOM-diff gates stay in place and green with closed-gap assertions and re-pointed/retired allowlist entries (never widened or blanket-exempted); component/unit/browser suites pin the new layout/copy; the #563 living record, disposition table, affected `1200px` VI side-by-side images (plus EN where changed copy is affected), and evidence README are refreshed in the same PR; `docs/design/*` stays byte-identical |

Per-flow implementation diagram (T2). The architecture-side view (LLD
delta and Onboarding route branch) is the `architect` handoff; this is
the requirements-side view of the same render-and-verify flow, citing
the code edges this section was written against. The shared shell/nav
is `app/src/App.vue:126-235`; the per-screen render bodies are
`app/src/views/ManageView.vue:50-427`,
`app/src/views/DeskView.vue:47-203`,
`app/src/views/RoomsView.vue:69-101`,
`app/src/views/StayView.vue:16-115`, and
`app/src/views/AdminView.vue:205-266`.

```mermaid
flowchart TD
    A[Signed-in route renders in the shared shell  app/src/App.vue:126-235] --> B{Route}
    B -- /onboarding --> C[Slim setup header: Thiết lập khách sạn / Hotel setup, 60px teal, no tab row; locale pill + account disclosure kept  app/src/App.vue:126-235; FR-PAR-5]
    B -- /manage --> D[Three card groups under numbered h2 headings 1. Loại phòng / 2. Phòng và tầng / 3. Giá theo ngày  app/src/views/ManageView.vue:50-427; FR-PAR-1]
    B -- / --> E[Main: three stay cards with headerless two-cell rows, separate Phòng cần dọn / Chờ kiểm tra / Phòng ngừng sử dụng cards, board copy  app/src/views/DeskView.vue:47-203; FR-PAR-2..FR-PAR-4]
    B -- /rooms --> F[Rooms map + Main room-map chips with bare labels Sẵn sàng / Có khách / Cần dọn / Chờ kiểm tra / Ngừng sử dụng  app/src/views/RoomsView.vue:69-101; FR-PAR-6]
    B -- /stay --> G[Check-in card renders stay-checkin-status only when checkinStatus has text  app/src/views/StayView.vue:89-100; FR-PAR-7]
    B -- /admin --> H[Config card renders only Config version, Check-in time, Check-out time with live values or —  app/src/views/AdminView.vue:208-266; FR-PAR-8]
    C --> R[Existing reads, controls, state transitions, role gate, and print output unchanged]
    D --> R
    E --> R
    F --> R
    G --> R
    H --> R
    R --> T[Strings resolve through messages/vi.json and messages/en.json + eight runtime mirrors  script/catalogue-coverage-check.sh:105-123]
    T --> V[Refreshed tests, design-facts / DOM-diff pins, #563 record and 1200px evidence; docs/design/* byte-identical  FR-PAR-10]
    V --> OK[Screen renders with board parity verified in VI and EN where affected  AC-PAR-1..AC-PAR-10]
    R -- a read fails or input is refused --> S[Existing plain-word loading/empty/error/refusal state; retry path unchanged; no write queued  FR-DSP-3; FR-PAR-9]
    S --> S2[No layout regression from the parity change; state copy unchanged]
    S2 --> OK
    X[Rollback: revert the single implementation PR] --> Y[Previous markup and copy return; design-facts / DOM-diff assertions and catalogue keys revert together]
    Y --> Z[No schema, stored data, migration, API, or print surface to undo  FR-PAR-9]
```

Failure/rollback path: the change touches only templates, styles,
catalogue strings, tests, design-facts/DOM-diff assertions, the #563
record, and evidence images; every existing loading, empty, error, and
refusal branch keeps its current plain-word sentence and behaviour, so
a failed read or refused action still renders the same state it does
today. The whole change reverts with the single implementation PR: the
previous markup and copy return, the updated catalogue keys, tests,
design-facts/DOM-diff pins, audit record, and evidence images revert
together, and there is no schema, stored data, migration, API
compatibility surface, or print output to undo.

### 44.6 Explicitly not specified here (plus gate dependencies)

- Implementation — catalogue strings, template/style changes,
  component/unit/browser tests, design-facts/DOM-diff assertion and
  allowlist updates, the #563 record/evidence refresh, and the
  refreshed capture — is the downstream `dev` PR for #830, not this
  section.
- The product scope, UI contract delta, catalogue table, preserved
  list, and done-conditions are `product-owner` work
  (`docs/product/desk-ui-design-rollout.md` section 6.23,
  `docs/product/acceptance-criteria.md` section 36 `AC-PAR-1`..
  `AC-PAR-10`, D-48); the LLD delta and per-flow route detail are
  `architect` work; the guard mapping, DOM-diff allowlist entries, and
  evidence rule are `qa-lead` work; the release and rollback note is
  `release-manager` work; `spec-reviewer` gates the set with one
  `SPEC-GATE PASS` verdict before the implementation PR opens.
- No UI contract gap applies: the T2 UI contract delta exists with the
  product-owner scope in `docs/product/desk-ui-design-rollout.md`
  section 6.23 (layout shell and navigation scope, component mapping,
  design-token scope, plain-word states, print rules) and is referenced
  here, never reworded around absent expectations.
- Out of scope: editing the owner design files under `docs/design/`
  (read-only); product behaviour, API, backend, data-model, refusal,
  schema, migration, or token changes; the data-load robustness audit
  (#831); re-litigating or changing G-ST-1 (`#567`), G-BK-1 (`#581`),
  G-SH-4 / D-29 (`#648`), G-BM-1 / D-28 (`#648`), G-SH-5, the
  app-required extras listed in FR-PAR-9, or the other recorded
  decisions; and any new MVP story, capability, business rule, data
  dictionary entity, or NFR.
- No implementation PR opens until `SPEC-GATE PASS` on #830.

<!-- ao-role: business-analyst -->
Role: business-analyst · AO session hotel-mgmt-1426
