# Data dictionary — small-hotel property management system

Status: active. Shared definitions of the MVP data entities and
fields, owned by `business-analyst`. This document invents no new
behaviour: each entry uses the audit one-term-per-concept decisions
from `docs/requirements/domain-consistency-audit.md` ([section 6](domain-consistency-audit.md)),
defines the concept, lists its key fields, and names the owning FRs
from `docs/requirements/mvp-requirements.md`. Behavioural rules that
constrain these entities live in
`docs/requirements/business-rules.md`; lifecycle states live in
`docs/architecture/state-machine.md`.

Conventions: **reservation** is the stored record (**booking** only
for the act of creating one); **room** is the physical sellable unit
and **room type** the priced category; **folio** is the running
account per stay, **invoice** the final printed account presented at
check-out, **receipt** the proof of one payment; **charge item** is a
hotel-defined sellable entity and **charge** a posted folio line;
**price basis** is what a reservation was quoted from; **hotel** is
the business and **property** the deployment/data-isolation context.
A **booking register** is the desk's read-only list of the reservations
staying in a chosen night range: a view of the section 1 records that
holds no field of its own.

## 1. Reservation

A stored record of a guest's planned stay: dates, room type, guest,
and price basis, held against the hotel's availability until check-in,
cancellation, or no-show.

Key fields: unique reference; arrival and departure dates; room type;
guest link; quoted price with nightly breakdown and rate plan used
(price basis); state (confirmed, checked-in, closed, cancelled,
no-show); cancellation or no-show reason where applicable; change
history with actor and timestamp.

The unit a reservation holds is decided against the capacity the hotel
records for the room type and those dates, never against a number the
request carries: `sellableUnits` on a create or modify request is
advisory input, not a reservation field, and a reservation is refused
with `CONFLICT` naming the room type and dates once the recorded
capacity is reached (`BR-47`). A booking whose capacity source cannot
be read is refused fail-closed and no reservation is stored (`BR-48`).

Owning FRs: FR-RES-1, FR-RES-2, FR-RES-3, FR-RES-4, FR-RES-5,
FR-RES-6, FR-RTE-5, FR-CUS-1, FR-CUS-2, FR-BMV-2, FR-BMV-5,
FR-BMV-6, FR-OVB-1, FR-OVB-2.

A reservation is **active** — and therefore holds sellable
availability — only in `confirmed` and `checked-in`; a `closed`,
`cancelled`, or no-show reservation holds nothing for the dates it
covers. On check-out the stay's close completes the reservation to the
terminal `closed` state, which is never reopened, and the recorded
dates are not rewritten by an early departure: the state records that
the stay ended while the dates keep recording what was booked
(`FR-DEP-1`..`FR-DEP-3`, `BR-1`).

The booking register reads these records and introduces no field of its
own: the guest name and the quoted total come from the reservation, the
room type from the type list, and the assigned room — only while the
guest is in house — from the stay's room link resolved through the
occupied room list. A reservation holds a room type, not a room, so a
`confirmed` row shows no assigned room, and no read exposes the room a
departed guest held, so a `closed` row shows none either; a register
cell a read could not fill states that it could not be read rather than
guessing (`FR-BMV-2`, `FR-BMV-5`, `FR-BMV-6`, `BR-19`).

The quoted total a reservation carries is the Pricing quote taken when
the booking or change committed, never a value the request supplied,
and a later rate change does not alter it (`FR-PRC-1`, `FR-PRC-4`,
`BR-13`, `BR-52`). A booking whose request total disagreed with that
quote was never stored (`FR-PRC-2`).

## 2. Stay

An in-house record created at check-in from a confirmed reservation,
linking the guest to one room at a time until check-out closes it. A
stay exists only between check-in and check-out; the lifecycle order
reservation precedes check-in precedes stay precedes check-out is
fixed.

Key fields: link to the originating reservation; guest link; current
room link; actual arrival and departure times (including recorded
early arrival and late departure); room-move history with both room
numbers and times; state (in house, closed).

A stay reaches `closed` only through the settlement gate, and that
gate is decided on the folio the system holds: the stored balance and
the approval recorded against it, never a balance or approval a
request supplies (`BR-46`). A stay whose folio cannot be read stays in
house. A committed close completes the booking behind the stay
(`FR-DEP-1`), so the completed booking keeps its link to this closed
stay.

The stay's room is the desk's assignment, never a booking fact: a
check-in commit assigns only the room the guest is in and takes back
the room it assigned when that commit does not land while no stay was
recorded, and a change of room keeps the stay in house and records the
from-room, the to-room, and the time in its move history (`FR-REA-1`,
`FR-REA-2`, `FR-REA-4`).

Owning FRs: FR-FDK-1, FR-FDK-2, FR-FDK-3, FR-FDK-4, FR-FDK-5,
FR-REA-1, FR-REA-2, FR-REA-3, FR-REA-4.

## 3. Folio

The single running account per stay, collecting room charges and
charge items on one side and payments on the other, with a running
balance. Exactly one folio exists per stay; folios cannot be split
across payers in the MVP.

Key fields: stay link; charge lines (item, amount, posting time, tax
and fee amounts); payment lines (method, amount, time); running
balance; authorised open-balance approval where recorded, carrying
the approver identity, the role held, the reason where one was
given, and the recorded time.

The folio is the only authority for the two facts the check-out gate
reads: its running balance and its open-balance approval. Once
recorded, the approval is part of the folio record — the role must be
one of the hotel's fixed three and the recorded time is written by
the service, not supplied by a caller — and a close decides on those
stored values alone (`BR-46`). A `folioBalanceMinor` or
`openBalanceApproval` travelling on a check-out request is advisory
input, not a folio field: it is neither stored nor trusted.

Owning FRs: FR-BIL-1, FR-BIL-2, FR-BIL-3, FR-BIL-5, FR-BIL-7.

## 4. Invoice

The final printed account presented to the guest at check-out. The
invoice matches the folio lines and balance exactly; it is a
presentation of the folio, not a separate account.

Key fields: hotel identity; guest; stay dates; every folio charge and
payment line; total balance; hotel cancellation wording and local
settings where applicable.

Owning FRs: FR-BIL-4, FR-FDK-2, FR-ADM-1.

## 5. Receipt

The proof of one recorded payment against a folio. Each receipt
matches exactly one recorded payment.

Key fields: folio link; payment method (cash or card); amount; time;
hotel identity.

Owning FRs: FR-BIL-4, FR-BIL-3.

## 6. Charge item

A hotel-defined sellable entity (for example breakfast, laundry, or
minibar) with a name and price, set by the manager. Only defined
charge items can be posted to a folio; invoices show the hotel's own
names.

Key fields: name; price; defining manager and time.

Owning FRs: FR-CUS-3, FR-BIL-2.

## 7. Charge

A posted folio line: one nightly room charge or one posted charge
item, with tax and fee amounts derived from the hotel's rules. Each
charge increases the folio balance by its line amount.

Key fields: folio link; item (nightly room charge or charge item);
amount; posting time; derived tax and fee amounts.

Owning FRs: FR-BIL-2, FR-BIL-5.

A stay carries at most one nightly room charge line (`BR-45`): the
desk check-out posts it at the stay's frozen quoted total when the
folio carries none, one line for the whole stay rather than one line
per night, and never a second one. That amount is the price basis
total of the booking the stay was checked in against (section 11), not
a re-derived figure, and a stay quoted at zero carries no room charge.

## 8. Room

The physical sellable unit of the hotel: one numbered space a guest
occupies. The room is the only sellable unit; beds are attributes,
never separately sellable.

Key fields: room number; room type; floor; bed type; capacity;
features; current state (occupied, vacant dirty, vacant clean,
vacant inspected, out of order); state-change history with actor and
timestamp.

A room reads `occupied` only while a stay names it. The assigned room
is released to `vacant-dirty` when the stay that used it leaves it —
on check-out or on a move — and back to `vacant-inspected` when the
assignment never became a stay, because no guest was in it (`FR-REA-1`,
`FR-REA-2`, `FR-REA-3`; `BR-19`).

A room's `capacity` is the guest count the room sleeps, written under
one rule shared with the room type (`BR-69`): a present value is an
integer at or above `1` stored verbatim with no upper bound, any other
present value — negative, zero, fractional, non-finite, or not a number
— is refused `VALIDATION_FAILED` naming `capacity` with nothing written
and no `room-upserted` event, and an omitted value leaves a create
without one and an update with the stored one. A value already stored
outside the rule is not rewritten or re-validated on read
(`FR-CAP-1`..`FR-CAP-3`).

A room's `features` is written under one object bound shared with the
room type (`BR-73`): a present value is one plain object of at most 16
own string keys (each 1–64 UTF-16 code units) whose values are a string
of at most 256 UTF-16 code units, a finite number, or a boolean; any
other present value — `null`, an array, a string, a number, a boolean,
an over-limit key count, key, or value, a nested object, an array or
`null` entry, or a non-finite number — is refused `VALIDATION_FAILED`
naming `features` with nothing written and no `room-upserted` event,
while an omitted value leaves a create storing `{}` and an update
keeping the stored object. A `features` object already stored outside
the rule is not re-validated, rewritten, migrated, or backfilled on
read (`FR-FEA-1`..`FR-FEA-3`).

Owning FRs: FR-RMS-1, FR-RMS-2, FR-RMS-3, FR-RMS-4, FR-ADM-3,
FR-FDK-1, FR-FDK-3, FR-REA-1, FR-REA-2, FR-REA-3, FR-REA-4.

## 9. Room type

The priced category of rooms (for example single, double, suite)
that rate plans, availability counts, and reservations are expressed
in. Individual rooms are assigned from the booked type at check-in.

Key fields: name; capacity; bed type and features; nightly prices per
season and day (rate plan); stay restrictions (minimum stay,
closed-to-arrival days) per date range.

A room type's `capacity` is the guest count the type is sold as
sleeping, stored and refused under the same rule as a room's
(`BR-69`): an integer at or above `1` is stored verbatim with no upper
bound, any other present value is refused `VALIDATION_FAILED` naming
`capacity` in both stores with nothing written, and an omitted value
keeps today's meaning. The onboarding wizard and the manage screen
both honour that floor, the wizard in plain words before sending
(`FR-CAP-1`..`FR-CAP-4`).

A room type's `features` is stored and refused under the same object
bound as a room's (`BR-73`): a present value is one plain object of at
most 16 own string keys (each 1–64 UTF-16 code units) whose values are a
string of at most 256 UTF-16 code units, a finite number, or a boolean;
any other present value — `null`, an array, a string, a number, a
boolean, an over-limit key count, key, or value, a nested object, an
array or `null` entry, or a non-finite number — is refused
`VALIDATION_FAILED` naming `features` in both stores with nothing
written and no `room-upserted` event, while an omitted value leaves a
create storing `{}` and an update keeping the stored object. A
`features` object already stored outside the rule is not re-validated,
rewritten, migrated, or backfilled on read (`FR-FEA-1`..`FR-FEA-4`).

Availability for a room type and a date range is a derived fact from
the room inventory: the rooms of the type less the rooms blocked for
those dates (`BR-9`). That derived capacity is the overbooking
guard's ceiling, read on every booking attempt and never taken from a
request (`BR-47`, `BR-48`); a type with no such unit for the dates is
sold out, which is a conflict and not an outage.

Owning FRs: FR-RTE-1, FR-RTE-2, FR-RTE-4, FR-RES-1, FR-ADM-3,
FR-ADM-4, FR-OVB-1, FR-OVB-3.

## 10. Guest

The person staying: one record per guest carrying details with every
past and upcoming stay linked to it. Guests are not system users;
staff book on their behalf.

Key fields: identifying details (which are mandatory is set per
hotel); contact details; preferences and notes; stay history with
past-stay count; returning flag.

Owning FRs: FR-GST-1, FR-GST-2, FR-GST-3, FR-CUS-1.

## 11. Price basis

What a reservation was quoted from: the rate plan in force at booking
time with the nightly breakdown. The price basis is recorded on the
reservation so a later rate change does not alter the quoted price
unless staff explicitly recalculate it by modifying the reservation.

The quoted total and the applied discount name are the ones Pricing
quotes for the reservation's effective room type, dates, and named
discount at the moment the booking or change was committed, not a
total the caller supplies (`FR-PRC-1`, `FR-PRC-4`, `BR-52`). A
request's `priceBasis.totalMinor` is advisory input: it is compared
with that quote and never stored, and a total that disagrees is
refused with `PRICE_CHANGED` while nothing is written (`FR-PRC-2`); a
quote that cannot be read refuses the booking rather than freezing an
unverified total (`FR-PRC-3`).

Key fields: rate plan reference; nightly breakdown; quoted total;
applied named discount or special price where applicable.

Owning FRs: FR-RTE-5, FR-RES-1, FR-RES-2, FR-RTE-1, FR-RTE-3.

## 12. Hotel

The business: identity, contact details, and local settings that
govern dates, times, and stay policies hotel-wide and appear on
confirmations, invoices, and receipts.

Key fields: identity (name); contact details; local settings
(timezone, standard check-in and check-out times, retention floor);
cancellation wording; cancellation and no-show reason lists; required
guest-field choices; tax and fee rules; open-balance approval rule.

Owning FRs: FR-ADM-1, FR-CUS-1, FR-CUS-2, FR-BIL-5, FR-BIL-7,
FR-GST-4.

## 13. Property

The deployment and data-isolation context: one installation serves
exactly one hotel property, and that property's rooms, reservations,
guests, and folios belong to it alone. Multi-property operation of
any kind is excluded from the MVP.

Key fields: property identity; on-premise installation reference;
complete data copy source for export and backup (reservations,
stays, folios, payments).

Owning FRs: FR-ADM-3, FR-ADM-5; NFR-DEP-1, NFR-BKP-1, NFR-BKP-2.

## 14. Business date

The hotel's operating calendar day: the single date every
daily desk list, report, and day-close run keys on. The
canonical form is `YYYY-MM-DD` (stored and transmitted;
see BR-43); the desk header renders the locale long-weekday
form derived from it (see FR-DSK-11).

Key fields: canonical date (`YYYY-MM-DD` on the hotel's
local calendar day, `NFR-TZ-1`); derived display form per
active locale (`FR-DSK-11` — VI `Thứ Tư, 28/10/2026`,
EN `Wednesday, 10/28/2026` for 2026-10-28).

Owning FRs: FR-BIL-6, FR-FDK-5, FR-RPT-3, FR-DSK-11.

## 15. Nightly price

The sellable price of one room type for one night under one rate
plan: the unit a reservation is quoted from and the record the
management screen writes. Exactly one nightly price exists per rate
plan, room type, and night date; a range is a run of these records,
never a single range record, and a night with no record has no price
(BR-44). The price is money in integer minor units, and changes to a
nightly price never alter a reservation already quoted from it
(BR-13).

Key fields: rate plan name; room type; night date (`YYYY-MM-DD`,
`NFR-TZ-1`); price in integer minor units.

Owning FRs: FR-RTE-1, FR-RTE-5, FR-MGMT-6, FR-MGMT-7, FR-MGMT-8,
FR-MGMT-9.

## 16. Coverage statement

Every audit terminology concept (T-1 reservation/booking, T-2
room/room type/bed type, T-3 folio/invoice/receipt, T-4 guest, T-5
charge item/charge/extra, T-6 price basis, T-7 hotel/property)
appears above with a definition, key fields, and owning FRs. Bare
**bill** is deprecated per T-3 and appears nowhere as a term;
**extra/extras** is kept only as informal prose shorthand, never in
normative wording, per T-5. No entry introduces behaviour beyond the
owning FRs. The Business date entry (section 14) defines a
previously undefined term referenced by `FR-BIL-6`; it adds no
behaviour beyond the owning FRs. The Nightly price entry (section 15)
defines the per-night price record the #590 management screen writes,
tracing `FR-RTE-1` and `BR-44`, and adds no behaviour beyond them. The
Charge entry (section 7) gains the once-per-stay room-charge statement
the #600 desk check-out relies on (`BR-45`, `FR-CKP-1`..`FR-CKP-5`) and
adds no entry, field, or behaviour beyond those sources. The Folio
entry (section 3) states which of its fields the #601 settlement gate
decides on, and the Stay entry (section 2) states that the close is
decided on those stored facts (`BR-46`, `FR-CKS-1`..`FR-CKS-5`); both
add no entry, field, or behaviour beyond those sources. The
Reservation entry (section 1) and the Stay entry (section 2) state the
active set the #646 departure release relies on — a completed booking
holds nothing and never reopens (`FR-DEP-1`..`FR-DEP-3`, `BR-1`) — and
add no entry, field, or behaviour beyond those sources. The Stay entry
(section 2) and the Room entry (section 8) state the assignment and
release obligation the #647 reassignment relies on — the room is the
desk's assignment, a used room is released to housekeeping, and a room
whose assignment never became a stay returns to ready (`FR-REA-1`..
`FR-REA-4`, `BR-19`) — and add no entry, field, or behaviour beyond
those sources. The Reservation entry (section 1) defines the **booking
register** the #648 desk view renders — a read-only list of reservations
staying in a chosen night range, with no field of its own — and states
which read supplies each cell, including why a `confirmed` or `closed`
row shows no assigned room (`FR-BMV-2`, `FR-BMV-5`, `FR-BMV-6`); it
adds no entry, field, or behaviour beyond those sources. The Price
basis entry (section 11) and the Reservation entry (section 1) state
the price-authority obligation the #632 recompute relies on — the
frozen total and applied discount name are the Pricing quote, a request
total is advisory, and a reprice is recorded — and add no entry, field,
or behaviour beyond those sources (`FR-PRC-1`..`FR-PRC-5`, `BR-52`).
The #630 request-body ceiling adds no entry or field either: it is a
transport bound, and the refusal's `details` field `body` names the
whole request body in the shared envelope
(`docs/technical/error-handling.md` section 1.1), not a domain field of
any entity, so the 15 entries stand unchanged (`NFR-BND-1`, `BR-60`).
Reservation entry (section 1) and the Room type entry (section 9)
state where a booking's capacity ceiling comes from — the recorded
room inventory, never the request's `sellableUnits` (`BR-47`,
`BR-48`, `FR-OVB-1`, `FR-OVB-3`) — and add no entry, field, or
behaviour beyond those sources.
The Room entry (section 8) and the Room type entry (section 9) state the
write rule the `capacity` field carries — an integer at or above `1`
stored verbatim with no upper bound, every other present value refused
naming the field with nothing written, an omitted value keeping today's
meaning, a stored value never rewritten or re-validated on read — and
add no entry, field, or behaviour beyond `BR-69` and
`FR-CAP-1`..`FR-CAP-4` (Refs #637).
The Room entry (section 8) and the Room type entry (section 9) state the
object bound the `features` field carries — one plain object of at most
16 own string keys (1–64 UTF-16 code units) with string (≤256 code
units), finite-number, or boolean values, every other present value
refused naming `features` with nothing written and no `room-upserted`
event, an omitted value keeping today's create-`{}`/update-keeps
meaning, a stored object never re-validated, rewritten, migrated, or
backfilled on read — and add no entry, field, or behaviour beyond
`BR-73` and `FR-FEA-1`..`FR-FEA-4` (Refs #774).

Counts: 15 dictionary entries covering the 7 entity terminology concepts (T-1..T-7); T-8 is a spelling convention with no entry.

<!-- ao-role: business-analyst -->
Role: business-analyst · AO session hotel-mgmt-991

<!-- ao-role: business-analyst -->
Role: business-analyst · AO session hotel-mgmt-1079

<!-- ao-role: business-analyst -->
Role: business-analyst · AO session hotel-mgmt-1261

<!-- ao-role: business-analyst -->
Role: business-analyst · AO session hotel-mgmt-1378
