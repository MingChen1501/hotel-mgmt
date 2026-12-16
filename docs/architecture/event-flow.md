# Event / data flow — outbox to reporting rebuild

Status: active (Closes #193). Owned by `architect`. How domain events
travel from the owning modules' transactional outbox tables into the
reporting read model. Contract rules live in
`docs/technical/integration.md` (sections C9, 7: at-least-once, ordered per
aggregate, idempotent apply by event id); payloads are the JSON
Schemas in `contracts/events/`. Every node/edge cites its source;
unresolved gaps are flagged, never filled in.

## 1. Flow diagram

```mermaid
flowchart LR
    subgraph EMIT[Owning modules — outbox INSERT in the same commit as the write]
        RES[(reservations.outbox<br/>aggregate reservation:<br/>created, checked-in,<br/>modified, cancelled, no-show<br/>postgres.go:268,385,560,653,730)]
        STAY[(stay.outbox<br/>aggregate stay:<br/>checked-in, checked-out,<br/>moved, actual-times-recorded<br/>pgstore.ts:97,201,286,349<br/>helper :460-468)]
        ROOMS[(rooms.outbox<br/>aggregates room, room-type:<br/>room-upserted, state-changed,<br/>blocked, block-released<br/>pgstore.ts:169,307,588,634<br/>helper :56-64)]
        RATES[(rates.outbox<br/>aggregates rate-plan,<br/>restriction, discount:<br/>rate-plan-changed,<br/>restriction-changed,<br/>discount-changed<br/>postgres.go:110,144,175,201<br/>helper :70-75)]
        GUESTS[(guests outbox, in-memory push<br/>aggregate guest:<br/>guest-upserted, stay-linked<br/>store.ts:216,257-261<br/>pgstore has no outbox writer yet;<br/>the guests.outbox table exists)]
        BILL[(billing outbox<br/>aggregates folio, day-close:<br/>charge-posted, payment-recorded,<br/>day-close-completed,<br/>approval-recorded<br/>services/billing/src/main/java/com/hotel/billing/service/FolioWriter.java:83,104,130; BillingService.java:232)]
    end
    DISP[Outbox syncer — full outbox poll every 1 s<br/>services/reporting/internal/outbox/source.go:94-144<br/>services/reporting/internal/outbox/normalize.go<br/>services/reporting/internal/outbox/sync.go:33-44<br/>services/reporting/cmd/server/main.go:34-43<br/>system-architecture.md section 1: no Kafka]
    subgraph RPT[Reporting read model — services/reporting]
        APPLY[Apply — folds one event,<br/>idempotent by event id,<br/>advances per-subscription offset<br/>store.go:218-248]
        REBUILD[Rebuild — full outbox replay<br/>into a private candidate,<br/>swapped in only when every event projects<br/>store.go:262-273]
        PROJ[(Projections<br/>known types only:<br/>reservation.created / cancelled / no-show :281,305<br/>stay.checked-in / checked-out :313,337<br/>rate.availability-set :369<br/>folio.charge-posted :383<br/>folio.payment-recorded :411<br/>config.changed :421<br/>room.room-upserted / state-changed / blocked / block-released :425,435,449,463<br/>main.go:4-10 in-memory, Postgres later)]
    end
    EMIT -->|full log read, per-aggregate order<br/>integration.md section 7| DISP
    DISP --> APPLY
    DISP -->|full-slice replay| REBUILD
    APPLY --> PROJ
    REBUILD --> PROJ
```

The live wiring landed in #825 (`services/reporting/internal/outbox/`).
Every poll reads the complete outbox log of each emitting schema
(`reservations`, `stay`, `rooms`, `rates`, `billing`, `guests`,
`admin`) and rebuilds the in-memory read model through `Store.Rebuild`;
it never reads another module's business tables and never mutates
`dispatched_at`, because the in-memory store rebuilds from the full log
after a restart. `normalize.go` maps each outbox `event_type` to the
consumer event name and fills fields the emitters leave implicit: stay
check-in/out dates from `occurred_at`, the stay-to-reservation link
from Reservations' `checked-in` event, default/inferred room states,
and Billing's revenue payload (now carrying `businessDate`, `kind`, and
`amountMinor` from `FolioWriter`). Legacy billing rows without those
fields, room-type metadata, and unknown future types stay recorded-seen
so they neither block the rebuild nor hide their `asOf` advance.

Unknown future event types are recorded as seen (offset advances,
payload otherwise ignored) — the seen/offset/`asOf` advance at
`store.go:240-246` and the default ignore at `:470-472` — so new
emitters cannot break the consumer.

## 2. Flagged gaps (resolved in favour of code, Phase 2 note)

These consumer cases have no emitter found in code; the diagram above
shows only the emitters that exist. Do not treat the consumer case
names below as proof of an emitter:

1. `config.changed` (`store.go:383`; `integration.md` section C9
   `ConfigChangedEvents`): the only config writer in
   `services/admin/src/` is the HTTP path — the Postgres store
   writes `admin.users`, `admin.sessions`, `admin.hotel_profile`,
   and `admin.hotel_config_values` (`pgstore.ts`) but no outbox
   rows (the `admin.outbox` table exists per the migrations).
   Config reaches other modules synchronously via
   `GetHotelConfig` (LLD [section 0](lld.md)), not via outbox rows in code.
2. `rate.availability-set` (`store.go:331`): the rates outbox writer
   (`postgres.go:70-75`) emits only `rate-plan-changed`,
   `restriction-changed`, and `discount-changed` (:110,144,175,201).
   The #825 syncer keeps reading `rates.outbox` for `asOf` freshness,
   but no `availability-set` row is emitted, so `OccupancyReport`
   `available` stays 0 until a Rates emitter lands.
3. Schema inventory: `contracts/events/` holds 5 schemas
   (`config-changed`, `rate`, `reservation`, `room-state`, `stay`);
   `integration.md` [section 7](../technical/integration.md) names 7 families (Guest and Folio files are
   not on disk). `guests/src/store.ts:141` and
   `BillingService.java:153,179` are the code sources for those two
   families until schemas land.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-257
