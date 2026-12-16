# Reporting — as-built design

Status: active. Source page for the reporting module (single source of truth; `services/reporting/README.md` is a thin stub pointing here). Owned by `architect` (Closes #181).

## 1. Purpose

Occupancy, revenue, daily-sheet, and housekeeping reads over its own rebuilt read model (FR-RPT-1..4).

Links: `docs/architecture/lld.md` [section 7](../lld.md); `docs/requirements/sequence-diagrams.md` [section 9](../../requirements/sequence-diagrams.md) (check-out feeds revenue) and section 12 (housekeeping loop, future); FR-RPT-1..3.

## 2. Pattern and layers as-built

Go `handler / service / store`, where the service is a thin validation-and-delegate step and the store owns the event-sourced projections, wired in `services/reporting/cmd/server/main.go`.

| Layer | Files | Responsibility |
|---|---|---|
| Transport + auth + body decoding | `internal/handler/handler.go` | `NewMux(svc)` routes `POST /v1/reporting/<Operation>`; Bearer presence check; date-window required-field checks before delegating |
| Read step order | `internal/service/service.go` | validates nothing itself beyond delegating: `OccupancyReport` (:31), `RevenueSummary` (:37), `DailySheet` (:43), `HousekeepingReport` (:49) straight to the store; never reads other modules' stores |
| Projections + storage | `internal/store/store.go` (`Store`, the in-memory read model) | `Apply` ingests one domain event into the published set (:218, fold :230), `Rebuild` replays the log into a private candidate and swaps it in (:262, driven live by the outbox syncer, section 10), `project` routes by event type (:275); `Occupancy` (:504), `Revenue` (:560), `Sheet` (:588), `Housekeeping` (:665) serve the current set with its as-of timestamp. The migrated read-model tables (`services/reporting/migrations/000002_schema.up.sql`) are not yet read or written by the process — persistence hardens in a later slice (section 9) |
| Health | `internal/health/` | `GET /healthz` with the module identity (`cmd/server/main.go:56`) |
| Boot | `cmd/server/main.go` | store wiring exposed for the rebuild job (`service.Store()`), mounts health + read routes (`newMux`, `:54-60`); when `DATABASE_URL` is set opens Postgres and starts the outbox syncer (`:34-43`, section 10) |
| Outbox sync | `internal/outbox/` | polls owning-module outbox tables (`source.go`), normalizes rows to domain events (`normalize.go`), and publishes a rebuilt candidate through `Store.Rebuild` (`sync.go`, section 10) |

The routing table (`internal/handler/handler.go`): `OccupancyReport` (:136), `RevenueSummary` (:162), `DailySheet` (:188), `HousekeepingReport` (:218). Every report carries `asOf` so staleness is visible.

## 3. Happy-path flowchart

OccupancyReport (`POST /v1/reporting/OccupancyReport`):

```mermaid
flowchart TD
    A[Bearer token present] --> B[Decode JSON body]
    B --> C[dateFrom + dateTo present]
    C --> D[Store serves projection]
    D --> E[200 nights + asOf]
```

Edge trace (every edge cites code):

- A–B: Bearer presence + JSON decode (`internal/handler/handler.go:114-133`).
- C: `dateFrom`/`dateTo` required (:136-139); the store validates the window shape and span (`internal/store/store.go:478`).
- D: per-night, per-type occupied/available counts served from the rebuilt projection — the service never touches another module's rows (`internal/service/service.go:31-35`) — and the set served is one complete set, the one the last successful rebuild installed (section 9), never a partially built candidate; on a live stack the outbox syncer feeds that rebuild job (section 10).
- E: `nights` plus the read-model `asOf` timestamp returned so freshness is explicit (`internal/handler/handler.go:147-160`).

## 4. Failure/rollback flowchart

Bad windows and event application — the rebuild side:

```mermaid
flowchart TD
    W[Missing, malformed, or out-of-order window] --> R400[400 VALIDATION_FAILED, no read]
    C[Window wider than 730 nights] --> R400B[400 VALIDATION_FAILED, details field dateTo, no lock taken, no date walked]
    V[Unknown businessDate] --> R404[404 NOT_FOUND via Sheet]
    J[Apply refuses an event] --> R422[refused, published projection untouched]
    K[Rebuild projects the slice into a private candidate] --> M{Every event projects?}
    M -->|yes| L[One swap installs the complete candidate]
    M -->|no, mid-stream| N[candidate discarded; refusal returned; published rows, offsets, and asOf keep their pre-rebuild values]
```

Edge trace:

- W: missing `dateFrom`/`dateTo`/`businessDate` → `VALIDATION_FAILED` before any store call (`internal/handler/handler.go:136-229`); malformed or over-wide windows refused in `Occupancy`/`Revenue`/`Sheet`/`Housekeeping` (`internal/store/store.go:504-665`).
- C (from #641): a window whose `dateTo` is more than 730 nights after `dateFrom` is refused in `parseRange` (`internal/store/store.go:478-495`) before `Occupancy` takes the lock (`:509`) and before either loop runs (`:525`, `:569`), so the refused read holds no mutex and walks no date; details: [section 8](#8-delta--report-date-ranges-carry-a-declared-span-cap-refs-641) and `docs/architecture/lld.md` [section 31](../lld.md#31-reporting-date-ranges-carry-a-declared-span-cap-refs-641).
- V: `Sheet` on an unknown business date surfaces `NOT_FOUND` (`internal/store/store.go:588`).
- J–K–M–L/N: `Apply` ingests one event at a time and `project` routes known types only — `reservation.created` (:281), `reservation.cancelled`/`no-show` (:305), `stay.checked-in` (:313), `stay.checked-out` (:337), `rate.availability-set` (:369), `folio.charge-posted` (:383), `folio.payment-recorded` (:411), `config.changed` (:421), and the four room events (:425, :435, :449, :463). `Rebuild` projects the whole slice into a candidate set built aside (`:262-273`) and publishes it in one swap after the last event projects; an event it cannot project discards the candidate and returns today's refusal, so the published rows, offsets, and `asOf` keep their pre-rebuild values (section 9).

Rollback: none needed for a read — reads never mutate; a failed rebuild replaces nothing and publishes nothing, and the whole change reverts with the single implementation PR (section 9).

## 5. Outbound dependencies

None — by design the service never reads other modules' business tables (`internal/service/service.go:13-51`). Its only input is the domain-event log via `Apply`/`Rebuild`: when `DATABASE_URL` is set the outbox source polls the owning modules' `<schema>.outbox` tables (section 10) and never queries their business rows. Hotel values come from `AdminService.GetHotelConfig` with a cached offline-first fallback (LLD [section 0](../lld.md)).

See also: [deployment](../system-architecture.md) (section 1), [C4 containers](../c4-containers.md), and [event flow](../event-flow.md) (this service's event consumption and rebuild).

## 6. Error mapping

Envelope `{code, message, details, traceId}` (same shape as reservations) to `docs/technical/error-handling.md` [section 1](../../technical/error-handling.md). Constructor (`internal/store/store.go:30`):

| Code | Status | Raised when |
|---|---|---|
| `VALIDATION_FAILED` | 400 | missing/malformed date window or business date (`internal/handler/handler.go:136-229`; `internal/store/store.go:504-665`); from #641 a window wider than 730 nights, naming `dateTo` (`internal/store/store.go:478-495`, section 8) |
| `UNAUTHENTICATED` | 401 | missing session token (`internal/handler/handler.go:118-128`) |
| `NOT_FOUND` | 404 | unknown business date for the daily sheet (`internal/store/store.go:588`) |

A failed rebuild answers its caller — the outbox syncer, not a read
route — with the same `VALIDATION_FAILED` refusal it returns today (same
code, status, message, and `details.field` naming the offending field);
the syncer logs it and keeps serving the last good set (section 10); no
read route and no response field reports rebuild state (section 9).

## 7. Operations

Run from `services/reporting`. Build and test:

```sh
go build ./...
go test ./...
```

Vet and format (`gofmt -l .` must print nothing):

```sh
go vet ./...
gofmt -l .
```

Migrate (golang-migrate, forward-only in production; `down` files are local-dev only):

```sh
migrate -path migrations -database "$DATABASE_URL" up
```

Run:

```sh
go run ./cmd/server
```

Configuration via environment: `PORT` (default `8083`); `DATABASE_URL` (already set in `deploy/compose.yaml`) enables the live outbox syncer (section 10), and without it the service boots with an empty in-memory read model for local runs and tests. Hotel values come from `AdminService.GetHotelConfig` with a cached offline-first fallback (see LLD [section 0](../lld.md)) and land in later slices.

Docker:

```sh
docker build -t hotel-reporting .
```

Contract tests: `contract-tests/` holds fixtures per provided/consumed operation once the first slice lands (see `contract-tests/README.md`). Run the repo gate from the repo root before opening a PR:

```sh
script/contract-check.sh
```

Ingress bounds (Refs #630): `internal/handler` caps a request body at
65 536 bytes (`maxBodyBytes`) through `http.MaxBytesReader` and refuses an
oversized body with the shared envelope (`VALIDATION_FAILED`, `details`
naming `body`) before parsing; `cmd/server/main.go` runs an `http.Server`
with `ReadHeaderTimeout` 5 s, `ReadTimeout` 10 s, `WriteTimeout` 15 s, and
`IdleTimeout` 60 s. No environment variable overrides either value.
Details: LLD
[section 29](../lld.md#29-bounded-request-bodies-and-finite-server-timeouts-refs-630).

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-249

## 8. Delta — report date ranges carry a declared span cap (Refs #641)

Before this change `parseRange` checked a window's shape and order only:
both ends parsed, a malformed one refused naming the field, and
`dateTo` before `dateFrom` refused naming `dateTo`
(`internal/store/store.go:440-453`). Nothing compared the distance
between the ends, and both range reads then walk every date in the
window inclusively under the store mutex — `Occupancy` locks at `:465`
and loops at `:480`, `Revenue` locks at `:520` and loops at `:523` — so
a `0001-01-01`..`9999-12-31` window runs millions of iterations holding
a lock every other report read needs.

As specified by #641 (the implementation PR lands the guard and then
refreshes these line pins per maintain-with-code):

- **One span cap for both range reports: 730 nights** between `dateFrom`
  and `dateTo`, 731 inclusive dates — the two-year window `NFR-PERF-2`
  documents and the perf guard already drives, and the same bound Rates
  applies to a stay range (`services/rates/internal/store/store.go:254-256`).
  It is one named store constant, not configuration.
- **The refusal is `VALIDATION_FAILED` (400)** with `details` naming
  `dateTo`, a fresh `traceId`, and the new
  `reporting.validation.date_range_span` sentence ("dateTo must be at
  most {max} nights after dateFrom.") with `{max}` rendered from the
  constant through `messages.Num`, raised in `parseRange` as its last
  check — after the format and order refusals, after the handler's
  session and presence checks, and before `s.mu.Lock()` at `:479`/`:534`.
  A refused window therefore takes no lock, walks no date, and reads no
  projection.
- **Nothing inside the cap changes**, and nothing moves for
  `DailySheet` (`:556`) or `HousekeepingReport` (`:632`): same rows, row
  order, zero-filled dates, and `asOf`; same missing, malformed, and
  out-of-order sentences; the catalogue gains one key and no code token,
  operation, request or response field, event, or contract file changes
  (the contract decision is LLD
  [section 31.5](../lld.md#315-contract-decision-no-token-no-schema-no-fixture-no-version-change)).

Design: `docs/architecture/lld.md`
[section 31](../lld.md#31-reporting-date-ranges-carry-a-declared-span-cap-refs-641);
product conditions `AC-RPT-5`..`AC-RPT-7` in
`docs/product/acceptance-criteria.md` section 24; NFR `NFR-RPT-1` in
`docs/requirements/mvp-requirements.md` section 32; business rule BR-62;
the refusal in the taxonomy: `docs/technical/error-handling.md`
section 1.3. Rollback: revert the single implementation PR — the
constant, the comparison, and the sentence go together, and every window
the service accepted before is accepted again; no migration or data
repair exists in either direction.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-1130

## 9. Delta — a failed rebuild keeps the last good read model (Refs #642)

Before this change `Rebuild` emptied the published read model before it
replayed anything: it took the mutex, replaced `seen`, `offsets`, `asOf`,
and all six projection maps with empty values
(`internal/store/store.go:225-235`), released the mutex (`:236`), and
only then fed the slice through `Apply` (`:237-241`), returning the first
refused event unchanged (`:239`). Reads take the same mutex per call and
never refuse (`internal/handler/handler.go:1-8`; `Occupancy` locks at
`internal/store/store.go:479`, `Revenue` at `:534`, `Sheet` at `:560`,
`Housekeeping` at `:633`), so a read issued between two replay steps saw
the half-built model, and a rebuild that aborted part-way left the desk
reading an empty or partial set whose `asOf` was the newest event that
did apply (`:215-217`) — occupancy and revenue reading as zero or short
behind a plausible freshness stamp.

As built by #642 (this branch; the pins below are the landed
`file:line`, and the "before this change" paragraph above keeps the
pre-change head it cited):

- **One publication seam.** The seen record, the per-subscription
  offsets, the as-of stamp, and the six projection maps became one
  replaceable set, `snapshot`, behind the store mutex
  (`internal/store/store.go:143-153`, built by `newSnapshot` at
  `:157-168`; `Store` holds only `mu` plus the current set at `:174-177`,
  published by `New` at `:180-182`). `Rebuild` fills a private candidate
  — no lock held, unreachable from any read — and installs it in one
  critical-section assignment after the last event projects (`:262-273`,
  the swap at `:269-271`). The slice is folded by the same per-event
  `project` (`:275-472`) through `fold` (`:230-248`), the fold `Apply`
  also drives (`:218-222`), so a rebuilt row is the row it produced
  before.
- **An aborted rebuild publishes nothing.** On the first refused event
  the candidate is dropped and the refusal is returned unchanged — same
  `VALIDATION_FAILED`, status 400, message, and `details.field`, through
  `validation(field, message)` (`:30-32`) — while the published
  projections, seen record, offsets, and `asOf` keep their pre-rebuild
  values. A retry replays from the same record because `Offsets()`
  (`:683-692`) reads the untouched published set. There is one store in
  this module today (the in-memory `Store`); the migrated read-model
  tables (`services/reporting/migrations/000002_schema.up.sql:19-56`) are
  not yet read or written by the process, and the persisted store must
  meet the same rule by staging the candidate rows and committing them in
  one transaction (LLD
  [section 35.2](../../architecture/lld.md#352-what-publishes-nothing-means-per-store)).
- **Reads never refuse and never report a rebuild.** The four reads keep
  their 200 responses and their set's `asOf` (`internal/handler/handler.go:160`,
  `:185`, `:210-214`, `:228-231`); no response field, route, status field,
  catalogue key, contract file, schema, or migration is added, and
  `docs/technical/error-handling.md` and `docs/technical/api-spec.md` are
  untouched because no token or operation moves. The operator sees the
  failure through the rebuild call's returned error and the unchanged
  last-good `asOf`.
- **A successful rebuild stays byte-identical.** The candidate is filled
  by the same `project` code in the same slice order, and row order comes
  from the reads' own sorts (`Occupancy` `:548-553`, `Sheet` `:629-640`,
  `Housekeeping` `:676`) with `Revenue` walking the requested dates in
  order (`:560-579`), so rows, row order, zero-filled dates, revenue
  totals, daily-sheet groups, housekeeping list, `asOf`, and the
  per-subscription offsets are today's clear-and-replay output; duplicate
  ids stay no-ops (`:234-236`).

Design: `docs/architecture/lld.md`
[section 35](../../architecture/lld.md#35-a-failed-reporting-rebuild-keeps-the-last-good-read-model-refs-642)
and HLD [section 27](../../architecture/hld.md#27-a-failed-reporting-rebuild-keeps-the-last-good-read-model-refs-642);
product conditions `AC-RPT-8`..`AC-RPT-10` in
`docs/product/acceptance-criteria.md` section 28; FR `FR-RPT-5`..`FR-RPT-7`
in `docs/requirements/mvp-requirements.md` section 36; business rule
BR-66; guard traceability `docs/testing/traceability-matrix.md`
section 28. Risk R-21 records both the serving-stale and the wrong-swap
direction. Rollback: revert the single implementation PR — the candidate
build, the swap, and the guards disappear together and the
clear-and-replay path returns; no migration, backfill, or data repair
exists in either direction, because the read model is rebuilt from the
event log.

<!-- ao-role: architect -->
Role: architect · AO session hotel-mgmt-1207

## 10. Delta — live outbox wiring for the read model (Refs #825)

Before this change the running binary mounted only `/healthz` and the
four read routes: `Store.Apply`/`Store.Rebuild` were exercised only by
tests, no ingest route or outbox reader existed, so every live report
answered empty rows with `asOf: 0001-01-01T00:00:00Z` and the Desk
showed "Report figures are not available yet (no report time)".

As built by #825:

- **One rebuild job, fed by an outbox poller.** When `DATABASE_URL` is
  set, `cmd/server/main.go:34-43` opens the shared PostgreSQL engine
  (`internal/outbox/source.go:55` `OpenPostgres`) and starts `outbox.Syncer`
  (`internal/outbox/sync.go:49`), which runs immediately and then every
  `DefaultPollInterval` (1 s). `PostgresSource.Fetch`
  (`internal/outbox/source.go:94-144`) reads each of the complete
  `reservations`, `stay`, `rooms`, `rates`, `billing`, `guests`, and
  `admin` outbox logs ordered by `occurred_at` and `id`, then globally
  sorts the combined rows by `occurred_at` with schema table order and
  ID as deterministic tie-breakers via `rowLessWithSchemaOrder`
  (`internal/outbox/source.go:141-143`,
  `internal/outbox/normalize.go:86-94`), consistent with
  `Normalize`; it never reads another module's business tables and
  never mutates another schema's `dispatched_at`, because the in-memory
  read model rebuilds from the full log after a restart. With no
  `DATABASE_URL` the read routes boot empty exactly as before, so unit
  tests and local runs are unchanged.
- **Rows are normalized to the consumer's event shapes.** `Normalize`
  (`internal/outbox/normalize.go`) maps each schema's `event_type` to
  the Reporting event name (`reservation.created` incl. modified,
  `stay.checked-in`/`checked-out`, `room.*`, `folio.*`, ...), takes the
  stay check-in/check-out date from the row's `occurred_at` UTC day
  when the payload omits it, pairs each stay with its reservation
  reference from Reservations' `checked-in` row (`{reservationRef,
  stayId}`), defaults a new room's state to `vacant-inspected` and
  infers `occupied` for AssignRoom's `state-changed` row (which carries
  `stayLink` but no `newState`), and keeps non-projected rows
  (room-type metadata, unknown future types) recorded-seen so `asOf`
  advances without refusing the rebuild. Legacy billing rows written
  before the payload fields below existed are recorded-seen instead of
  blocking the first live rebuild.
- **Billing revenue events carry the reporting fields.** `FolioWriter`
  (`services/billing/src/main/java/com/hotel/billing/service/FolioWriter.java:57-107`, helpers `:136-144`)
  appends `businessDate` (UTC day, same boundary as day-close), `kind`
  (`room` for `nightly-room-charge`, `extra` for `charge-item`), and
  `amountMinor` (line amount plus tax and fee for charges, payment
  amount for payments) to `folio.charge-posted` /
  `folio.payment-recorded` after the existing `folioId`/`lineId` or
  `paymentId` keys. Without those fields `RevenueSummary` could only
  ever read zero.
- **Publication and failure stay all-or-nothing.** `Syncer.Sync`
  (`internal/outbox/sync.go:33-44`) calls `Store.Rebuild` with the
  normalized slice, so the one-swap publication and last-good retention
  of section 9 still hold; a fetch or rebuild failure is logged (only
  when the error changes) and the loop retries without touching the
  published set. The event id is `<schema>:<outbox row id>`, so repeated
  polls and duplicate delivery are idempotent.
- **Tests cover the live path.** `internal/outbox/outbox_test.go` builds
  the owning-module outbox row shapes the Desk loop emits, runs the
  syncer, and reads all four routes over HTTP: DailySheet returns real
  arrivals/departures/in-house/open balances with a non-zero `asOf`,
  OccupancyReport returns the occupied night rows, RevenueSummary has
  real room/extra totals, and HousekeepingReport lists real dirty/clean
  rooms. A second sync is
  proven idempotent; a failed fetch keeps the last good set; legacy
  billing rows stay non-blocking. `services/billing`'s
  `BillingServiceTest.revenueOutboxPayloadsCarryReportingFields` pins
  the Billing payload fields.
- **Known limitations kept visible.** `rate.availability-set` still has
  no emitter in Rates (`docs/architecture/event-flow.md` section 2 gap
  2), so `OccupancyReport` fills `occupied` from reservations but keeps
  `available` at 0 until that event is emitted; `config.changed` still
  reaches consumers synchronously through `GetHotelConfig` (gap 1); and
  the migrated read-model tables remain out of scope for this wiring
  (section 9).

<!-- ao-role: dev -->
Role: dev · AO session hotel-mgmt-1410
