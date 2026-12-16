# Room and room-type features bound test traceability (Refs #774)

Status: active. Testing spec for the T2 `features`-bound change
([issue #774](https://github.com/MingChen1501/hotel-mgmt/issues/774)),
owned by `qa-lead`. It maps the change's done-conditions —
`AC-FEA-1`..`AC-FEA-3`, owned by `product-owner` in
`docs/product/acceptance-criteria.md`
[section 35](../product/acceptance-criteria.md#35-room-and-room-type-features-carry-a-declared-object-bound-refs-774)
— and the behaviour-scoped requirements `FR-FEA-1`..`FR-FEA-4` plus the
business rule `BR-73`, owned by `business-analyst` in
`docs/requirements/mvp-requirements.md`
[section 43](../requirements/mvp-requirements.md#43-room-and-room-type-features-carry-a-declared-object-bound-refs-774)
and `docs/requirements/business-rules.md`
[the business rules](../requirements/business-rules.md), to their
guards: the pins that exist on disk at this spec head, the guard
registry `G-FEA-1`–`G-FEA-12`, the owner cases `FEA-1`..`FEA-8`, the
residual-risk record `FEA-R1`, and the evidence rule `FEA-E1`.

Written before the implementation PR. The change replaces the
`typeof`-only `features` fallback in two stores with one shared check
that refuses every present value outside the declared object shape, so
most registry guards are **named, missing obligations** at this head:
the Rooms suite accepts `features` only as booleans or `{}` and holds
no `features`-refusal guard and no nothing-written proof for this
field. No row marks a guard complete, and the slice is not complete
until the implementation PR merges and `qa-lead` re-pins every row at
the merged head (the `#588` → `#599`, `#601`, `#631`, `#633`, `#637`,
`#773` pattern). Section 2 cites what is on disk today and what it
proves; section 5 says which rows the implementation PR creates and
which pins it must keep byte-identical.

Companion specs: acceptance-criteria section 35 (three conditions, with
`AC-RMS-4` gaining the `AC-FEA-1`..`AC-FEA-3` pointers and section 31's
"`features` stays unbounded" clause superseded); requirements section
43 (the four FRs, the decision in 43.1, the no-change statements in 43.2,
the NFR statement in 43.4, and its own `qa-lead` handoff in 43.5);
`BR-73` and the data-dictionary Room and Room type entries
(`docs/requirements/data-dictionary.md` sections 8 and 9); LLD
[section 42](../architecture/lld.md#42-room-and-room-type-features-carry-a-declared-object-bound-refs-774)
(where the shared `requireFeatures` check sits beside `requireCapacity`
and `releaseTarget`, the accepted shape, the refusal contract, the
nothing-written and no-event proof, the per-flow diagram, the
contract/API/schema edits, and the residual risks); the as-built delta
in the Rooms design note
([section 13](../architecture/services/rooms.md#13-as-built-delta--room-and-room-type-features-carry-a-declared-object-bound-refs-774));
the updated `features` schema in `contracts/http/UpsertRoom.json` and
`UpsertRoomType.json`; the `RoomInventoryService` note in
`docs/technical/api-spec.md` section 2 and the schema note in
`docs/technical/schema.md` section 3; D-47 in
[the decision log](../project/decision-log.md) and R-28 in
[the risk register](../project/risk-register.md); and the sibling
testing specs this change must not disturb:
`capacity-validation-test-traceability.md` (#637, registry
`CAP1`–`CAP10`, whose "`features` stays unbounded" clause this change
supersedes), `release-target-test-traceability.md` (#773, registry
`REL-1`–`REL-14`, which shares the same Rooms write surface), and
`audit-actor-test-traceability.md` (#643, registry `SEC1`–`SEC36`,
whose Rooms actor guards cover the same two writes). This spec
implements no code, changes no guard, adds no catalogue key, and moves
no MVP row.

## 1. Scope, tier, and no-change statements

- Tier T2, confirmed by `product-owner` (D-47) and `architect` (LLD
  42): two existing write operations (`UpsertRoom` and `UpsertRoomType`)
  gain one caller-visible field refusal while no operation, route,
  request or response field, status set, envelope token, schema table,
  lifecycle state, migration, desk screen, control, catalogue key, or
  print rule is added or removed. Every refusal uses `VALIDATION_FAILED`
  (400), already in the shared enum and already promised by the LLD.
  No UI contract section applies because no desk surface offers or
  sends a `features` value.
- No MVP row moves. `FR-RMS-4`, `FR-ADM-3`, and `AC-RMS-4` keep their
  wording and their existing guards and gain only the amendment
  pointer; `FR-CAP-1`..`FR-CAP-4`, `BR-69`, and the manage form's `1..20`
  client bound stand as written, and section 31's "`features` stays
  unbounded" clause is superseded by section 35. The 57-row MVP
  coverage count in `traceability-matrix.md` stands unchanged at 57/57,
  and no MVP row may cite this slice as its guard. The slice rows live
  in `traceability-matrix.md` section 35.
- No new NFR. Requirements 43.4 is a no-change statement: response
  performance, concurrency and safety, availability, internationalisation,
  transport bounds, audit and time, and security all hold with the
  existing guards.
- Contract: both request manifests now declare the `features` bound
  (`maxProperties: 16`, `propertyNames` of 1–64 code units,
  `additionalProperties` restricted to a string of at most 256 code
  units, a number, or a boolean) and both `VALIDATION_FAILED` `when`
  lines name the refusal; the room-type response keeps the open object
  deliberately because an object stored before the rule may fall
  outside it and reads unchanged. No error entry, status, response
  field, or envelope token is added, so the matrix keeps no per-row LC
  cell (the `contract-check` stage is a re-run, per the matrix's LC
  convention).
- Guards are extended, never deleted. The existing accepted writes
  (`services/rooms/src/server.test.ts:268-303`, `:349-368`,
  `:1152-1175`), the existing contract fixtures
  (`services/rooms/contract-tests/UpsertRoom.json:5`,
  `UpsertRoomType.json:5`), the #637 capacity guards
  (`services/rooms/src/server.test.ts:1140-1433`;
  `services/rooms/src/pgstore.test.ts:384-469`), the #773 release-target
  guards (`services/rooms/src/server.test.ts:1435-1627`), the #640 guest
  payload bounds (`services/guests/src/server.test.ts:501-910`), the
  manage screen guard (`app/src/views/ManageView.test.ts:409-438`), and
  the e2e manage flow (`app/e2e/manage.spec.ts:78-89`) keep their
  assertions. The implementation PR may tighten them with a `#774` note
  but must not drop a case.
- One deliberate difference from the guest precedent: the guest helper
  coerces a present `null` to `{}`
  (`services/guests/src/store.ts:187-189`), while this rule refuses a
  present `null` rather than silently wiping a stored object. The guest
  helper and its guards do not move.
- No migration, `CHECK`, backfill, truncation, or read-time
  re-validation is added. An object already stored outside the bound —
  including an array, a nested object, a non-finite number, or an
  over-long value written before this change — keeps reading exactly as
  today and is never rewritten, migrated, or repaired.
- The Postgres half runs in the `postgres-parity (rooms, node)` CI job,
  which applies the Rooms migrations, exports `TEST_PG_URL`, and fails
  on any skipped case; `FEA-E1` records that job's run.

## 2. Pins on disk at this spec head

Every `file:line` below was read on this branch head (the stack's
architecture commit `27dd608`; the code tree is identical to
`origin/master` at `a0f5f4f`, because the three sibling spec PRs touch
only `docs/` and `contracts/http/UpsertRoom.json` /
`UpsertRoomType.json` — `git diff --name-only a0f5f4f..27dd608 -- services
app messages` is empty). They prove today's tolerant behaviour; the
implementation PR extends them in place, with a `#774` note, and never
deletes one.

| Pin | What it proves today | Note for the implementation PR |
|---|---|---|
| `services/rooms/src/store.ts:276-302` (`upsertRoomType`), `:304-335` (`upsertRoom`) | The in-memory writes: required-field and capacity checks (`:277-279`, `:305-310`), room-type resolution before `features` in `upsertRoom` (`:309`), the `features` fallback (`:288-291`, `:319-322`), then record write and `room-upserted` emit (`:293-300`, `:327-334`) | The two `features` fallbacks become calls to the one shared check; `G-FEA-1`–`G-FEA-3` assert the accepted shape, every refusal, and the nothing-written half |
| `services/rooms/src/store.ts:288-291`, `:319-322` | The `typeof input.features === "object" && input.features !== null` guard: any object (an array included) is kept, and a string, number, boolean, or explicit `null` falls through to the existing stored object or `{}` | The tolerant fallback this change replaces; `G-FEA-2` fails if it survives, and `G-FEA-6` asserts one shared check rather than a second copy |
| `services/rooms/src/pgstore.ts:143-199` (`upsertRoomType`), `:201-271` (`upsertRoom`) | The Postgres twins: existing checks (`:144-146`, `:202-207`), room-type resolution (`:206`), the same `features` fallback before `withTx` (`:150-153`, `:210-213`, `:154`, `:214`), merging via `features ?? current.features` (`:164`) and `COALESCE($6::jsonb, features)` (`:224`), and parameter binding (`:171`, `:187`, `:233`, `:258`) | The `features` reads call the shared check before `withTx`; `G-FEA-1`/`G-FEA-4` assert the Postgres accepted shape and refusal matrix; `G-FEA-5` compares the two stores |
| `services/rooms/src/store.ts:118-128` (`requireCapacity`), `:139-147` (`releaseTarget`), `services/rooms/src/pgstore.ts:12` (import) | The existing shared-check pattern beside which `requireFeatures` sits; both stores import and call the one helper | `G-FEA-6` observes the shared helper and its two call sites in both stores; a second copy of the rule fails the diff review and `G-FEA-6` |
| `services/rooms/src/server.ts:89-102` (dispatch), `:92-93` (`HttpError` branch), `:96` (`INTERNAL_ERROR`), `:121` (route), `:132-136` (session actor), `:139-159` (the two routes), `:146` (`features` response field) | The shared handler answers `HttpError` with its status (`:92-93`) and only unexpected errors with 500 (`:96`); both operations share one route (`:121`, `:139-159`) and the room-type response carries `features` (`:146`) | Unchanged; `G-FEA-2`/`G-FEA-4` drive both operations through the route and direct store calls, assert 400 (never 500) with `details.field: "features"`, and `G-FEA-9` asserts the response shape does not move |
| `services/rooms/src/server.test.ts:349-368` (owner defines rooms), `:1152-1175` (capacity suite), `:268-303` (create/read) | Existing accepted writes carry boolean/`{}` fixtures: `features: { extraBed: true }` (`:361`), `{ balcony: true }` (`:1161`), and `{}` (`:274`) | Stay green; `G-FEA-1` extends them with the exact boundaries (16 keys, 64-code-unit key, 256-code-unit string value, finite number, boolean), the fixture objects, and the absent create/update cases |
| `services/rooms/src/server.test.ts:1261-1321`, `:1323-1367`, `:1369-1433` | The #637 refusal-matrix shape, the raw-JSON `1e999` path, the nothing-written/no-event proof (`roomsInternals(store).outbox` before/after; records deep-equal), the shared-check placement, and the never-re-validate pattern; `roomsInternals` is at `:49-59` | `G-FEA-2`–`G-FEA-4` and `G-FEA-6`/`G-FEA-7` reuse these shapes for `features` on both operations and both stores; the capacity assertions stay untouched |
| `services/rooms/src/pgstore.test.ts:384-405`, `:407-452`, `:454-469` (and `:16-22` wipe, `:24` skip guard) | The Postgres refusal matrix, the row/outbox before/after proof, and the never-re-validate pattern; the suite wipes `rooms.*` per test and skips without `TEST_PG_URL` | `G-FEA-1`, `G-FEA-4`, `G-FEA-5`, and `G-FEA-7` add the Postgres twins and parity comparator; no existing case is removed and no new guard may skip silently |
| `services/rooms/src/server.test.ts:1435-1627`, `services/rooms/src/pgstore.test.ts:472-734` | The #773 release-target guards share the same operations' refusal and nothing-written machinery | Stay green; `G-FEA-10` re-runs them unchanged and `G-FEA-11` fails a diff that changes `ReleaseRoom` or `ALLOWED_TRANSITIONS` |
| `contracts/http/UpsertRoom.json:5`, `:20`, `:37`; `contracts/http/UpsertRoomType.json:5`, `:18`, `:30`, `:35` | The architecture half declares the bounded `features` request schema (`maxProperties: 16`, `propertyNames` 1–64, `additionalProperties` string ≤256 / number / boolean), names the `features` refusal in `VALIDATION_FAILED` `when`, keeps the room-type response `features` open (`:30`), and lists LLD section 42, `FR-FEA-1`..`FR-FEA-4`, and `BR-73` in `traces` (`:5`) | `G-FEA-9` asserts these lines and that no error entry, status, response field, or ledger token moves; `script/contract-check.sh` re-runs |
| `services/rooms/contract-tests/UpsertRoom.json:5`, `UpsertRoomType.json:5` | The happy-path fixtures send `features: {}` and `features: { "seaView": true }`, both inside the declared shape | Unchanged and must pass `script/contract-check.sh`; `G-FEA-1` and `G-FEA-9` assert they are not edited |
| `docs/architecture/lld.md:236`, section 42 | The operation row already promises `VALIDATION_FAILED` and now names the `features` shape (section 42); section 42.6 records R-28 and the re-tier triggers | Unchanged by the implementation PR except for as-built line pins; `G-FEA-9`/`G-FEA-11` re-read the aligned text and `FEA-R1` records the risk |
| `docs/technical/schema.md:109`, `:113`, `:118-128`; `docs/technical/api-spec.md:118`; `docs/architecture/services/rooms.md:475-565` | The schema note keeps both `features` columns plain JSONB and records the module-logic rule with no migration, `CHECK`, backfill, or read-time re-validation; the API-spec `RoomInventoryService` row and Rooms design section 13 state the same | Unchanged by implementation except as-built line pins; `G-FEA-11` asserts no migration or `CHECK` appears under `services/rooms/migrations/` (`services/rooms/migrations/002_schema.sql:22`, `:39` stay plain JSONB) |
| `services/guests/src/store.ts:173-176`, `:183-218`, `:187-189`; `services/guests/src/server.test.ts:501-910`, `:903-910` | The #640 shape precedent: constants 16/64/256, `validGuestPayloadObject` with the same key/value rules, and its deliberate present-`null` coercion to `{}`; the guest bounds guards declare and prove that shape | Unchanged; `G-FEA-10` re-runs the guest bounds and asserts the guest helper still coerces its own present `null` to `{}` |
| `app/src/views/ManageView.vue:1092-1095`, `app/src/views/ManageView.test.ts:409-438`, `app/e2e/manage.spec.ts:78-89` | The manage screen posts only the fields the manager filled and never `features` (`:1092`); the screen guard sees the exact payload without `features` (`:409-418`) and the capacity refusal (`:421-438`); the e2e flow creates a type with capacity `2` | Unchanged; `G-FEA-10` re-runs the desk guard, the e2e flow, and the diff gate that no desk surface sends `features` |
| `services/rooms/src/messages.en.json:181`, `messages/en.json:181`, `messages/vi.json:181`, `services/rooms/src/messages.test.ts:16-46` | The #637 `rooms.validation.capacity` sentence precedent in the canonical catalogue, the runtime mirror, and the Vietnamese twin at placeholder parity; the sampled message guard renders it byte-identically (`messages.test.ts:37` covers the #773 release sentence) | `G-FEA-8` requires one plain catalogue sentence for the `features` refusal at EN/VI parity with matching placeholders, no envelope code, status number, driver, SQL, host, or stack text, and a green `script/catalogue-coverage-check.sh`; the key name is the implementation's choice |
| `services/rooms/src/server.test.ts:49-59` (`roomsInternals`), `:143-161` (SEC10 actor), `:67-80` (SEC6) | The outbox/history internals helper, the session-actor rule on these writes, and the `requestActor` annotation are pinned today | `G-FEA-3` uses the helper for the in-memory nothing-written/no-event proof; `G-FEA-12` re-runs the actor guards unchanged |

Pass evidence for the covered-by-re-run rows at this head: the code
tree is `origin/master` `a0f5f4f`, where every check-run reports
`success` (`node-build (rooms)`, `postgres-parity (rooms, node)`,
`app-build`, `contract-check`, `ci`, `doc-pins`, `e2e-single-host`,
`browser-e2e`, `migrate-check`, and the other module matrices; read with
`gh api repos/MingChen1501/hotel-mgmt/commits/a0f5f4f/check-runs`). This
stack is docs-and-contract only — its diff against `origin/master` is
empty under `services/rooms/`, `services/guests/`, `app/`, and
`messages/` — so every code pin above is byte-identical to that green
base. The architecture half changes the two `features` contract
manifests only, which `script/contract-check.sh` re-validates. The
implementation PR supplies the `node-build (rooms)` evidence for the new
guards; the Postgres halves run in the `postgres-parity (rooms, node)`
job, which is why `FEA-E1` records that job's run.

## 3. Guard registry G-FEA-1–G-FEA-12, the residual-risk record FEA-R1, and the evidence rule FEA-E1

Naming: the guard registry uses `G-FEA-*` (carrying the three guard ids
`G-FEA-1`..`G-FEA-3` named by the requirements handoff at 43.5 and
extending them through `G-FEA-12`) and the owner cases use `FEA-1`..`FEA-8`
(section 6), so neither collides with the `FR-FEA-*` / `AC-FEA-*`
requirement and condition ids, with `BR-73`, or with a sibling slice's
registry — `CAP1`–`CAP10` names the #637 capacity guards and
`REL-1`–`REL-14` the #773 release-target guards. All guards are **created
or extended by the #774 implementation PR**; they are listed `pending`
in section 4 until `qa-lead` re-pins them with `file:line` at the merged
head.

Every refusal is asserted on the payload, not only on the status: a 400
must carry `code: "VALIDATION_FAILED"`, `details.field: "features"`, the
one plain catalogue sentence naming the field rule, and a fresh
`traceId`, and must never be a 5xx. The in-memory halves run with
`TEST_PG_URL` unset and must never skip; the Postgres halves run in the
`postgres-parity (rooms, node)` job (a fresh scratch database through
`TEST_PG_URL`), which fails on a skipped case, and no key claim of this
slice rests on a skipped half alone.

| Guard | Obligation (case) | Lands in |
|---|---|---|
| `G-FEA-1` | The accepted shape is stored verbatim and read back unchanged on both operations and both stores. For each of `UpsertRoomType` and `UpsertRoom`: `{"extraBed": true, "balcony": true, "seaView": true}`, `{"view": "sea"}`, a finite number value, a boolean value, a string value of exactly 256 UTF-16 code units, an object with exactly 16 own keys, and an object with a key of exactly 64 UTF-16 code units are accepted, returned/read verbatim (keys and values unchanged), and every other field is written as today. An absent `features` on a create stores `{}`; an absent `features` on an update keeps the stored object while every other supplied field and the room state stay unchanged. The guard would fail if a boundary value is refused, if a value is coerced, normalized, truncated, or dropped, or if an omitted `features` wipes the stored object. Covered by re-run today only for the existing boolean/`{}` fixtures (`services/rooms/src/server.test.ts:268-303`, `:349-368`, `:1152-1175`); the exact boundaries and absent cases are pending | `services/rooms/src/server.test.ts` (extend, HTTP route through `withServer`) and `services/rooms/src/pgstore.test.ts` (extend under `TEST_PG_URL`) |
| `G-FEA-2` | Present non-objects are refused, never coerced or dropped, on the in-memory route for both operations. For each of a top-level `null`, string, number, boolean, and array: exactly one `400` with `code: "VALIDATION_FAILED"`, `details.field: "features"`, the plain catalogue sentence, and a fresh `traceId`; never `200`, never `INTERNAL_ERROR` 500. A present `null` is refused rather than coerced to `{}` (the guest helper precedent is not copied), and a present non-object is refused rather than silently keeping the stored object. The guard fails if `200` is returned for any of these, or if an existing value is replaced by `{}` or echoed as a success | `services/rooms/src/server.test.ts` (extend, one table-driven case over both operations) |
| `G-FEA-3` | Every out-of-bound plain object is refused on the in-memory route for both operations: over 16 own keys (17 keys); an empty key (`""`); a key over 64 UTF-16 code units (65 code units); a string value over 256 UTF-16 code units (257 code units); a nested object value; an array value; a `null` entry; and a non-finite number (`1e999` through raw JSON on the route, and `Infinity` and `NaN` through direct store calls on both operations, which never arrive over JSON). Each answers `400` `VALIDATION_FAILED`, `details.field: "features"`, the plain sentence, and a fresh `traceId`; each direct store call rejects with an `HttpError` of that code and `details`, never a 5xx. A refused write on an existing room or type keeps every stored field and its state byte-identical; a refused create leaves no row at all. The guard fails if any class is accepted or silently stored | `services/rooms/src/server.test.ts` (extend, table over both operations; raw-JSON helper `requestRawBody` as in `:1283-1294`) |
| `G-FEA-4` | Refusal writes nothing and emits no `room-upserted` event in memory. For every refusal class of `G-FEA-2`/`G-FEA-3` on both operations: `roomsInternals(store).outbox.length` is unchanged, the existing room-type and room records read byte-identical to before (every field, `features`, and room state), and a refused create leaves no room type or room in `ListRoomTypes`/`ListRoomsByState`/`findRoom`. The guard uses the CAP4 before/after shape (`services/rooms/src/server.test.ts:1323-1367`) and fails if the shared check moves after the record build, `this.rooms.set`, or `this.emit` | `services/rooms/src/server.test.ts` (extend, same refusal table as `G-FEA-2`/`G-FEA-3`) |
| `G-FEA-5` | The Postgres store refuses identically and writes nothing. Against `TEST_PG_URL`, for every refused class of `G-FEA-2`/`G-FEA-3` on both operations, `PostgresRoomStore` rejects with `HttpError` `VALIDATION_FAILED` carrying `details.field: "features"` and the same catalogue sentence; before/after queries prove `rooms.room_types` and `rooms.rooms` rows byte-identical, `rooms.outbox` has no new `room-upserted` row, and a refused create inserts no row. Direct `Infinity`/`NaN` calls are refused before the driver; the guard fails if any refusal answers 500, stores a value, or emits an outbox row. Skips without `TEST_PG_URL` (the job fails on skips) | `services/rooms/src/pgstore.test.ts` (extend, same table parameterised over both stores as in `:384-452`) |
| `G-FEA-6` | The two stores answer the same request the same way and share one check. For an accepted boundary shape and every refusal class, the in-memory and Postgres answers agree on status/code, `details.field`, sentence, fresh `traceId` presence on the route, and stored values read back field for field; a parity comparator compares the two stores' answers over the shared tables. The rule is one exported helper in `store.ts` imported and called by both stores before any record build or transaction — no second copy and no surviving `typeof`-only `features` check; the existing `requireString`/`requireCapacity` order stays, unknown `roomType` still answers `NOT_FOUND` ahead of `features`, and no guard asserts one invalid field outranking another across fields. Skips the Postgres half without `TEST_PG_URL`, and then the in-memory half still carries the accepted/refused assertions | `services/rooms/src/server.test.ts` and `services/rooms/src/pgstore.test.ts` (extend, parity comparator over the shared tables); `store.ts`/`pgstore.ts` diff review |
| `G-FEA-7` | Stored objects outside the bound keep reading unchanged: no read-time rule, no repair. Seed a room type and a room with pre-existing out-of-bound `features` — an array, a nested object, a non-finite number, and an over-long value — directly in memory and through SQL in Postgres; each reads back exactly as stored on `ListRoomTypes`, `ListRoomsByState`, and the room/room-type reads, before and after an ordinary read and after a refused update. No migration or `CHECK` is added under `services/rooms/migrations/` (`002_schema.sql:22`, `:39` stay plain JSONB), and no backfill or truncation appears. The guard fails if a stored object is rejected, rewritten, repaired, or normalized on read, or if a migration/`CHECK` appears | `services/rooms/src/server.test.ts` (extend, in-memory internals seeding as in `:1369-1401`) and `services/rooms/src/pgstore.test.ts` (extend, SQL seed as in `:454-469`) |
| `G-FEA-8` | The refusal sentence is one plain catalogue sentence in both locales. The sentence the refusal returns names the field rule, resolves through `msg(...)` in EN and the Vietnamese twin at key and placeholder parity, and carries no envelope code, status number, driver, SQL, host, or stack text; no desk-visible key is added or changed; `script/catalogue-coverage-check.sh` is green. The guard fails if the sentence leaks code/status/driver text, if EN/VI placeholders drift, or if the key is missing from any runtime mirror | `services/rooms/src/server.test.ts` (`G-FEA-2`/`G-FEA-3` read the sentence), `messages/en.json`, `messages/vi.json`, `services/rooms/src/messages.en.json`, `services/rooms/src/messages.test.ts`, and `script/catalogue-coverage-check.sh` |
| `G-FEA-9` | The contracts and fixtures match the shape and nothing else moves. In both `contracts/http/UpsertRoom.json` and `UpsertRoomType.json`: `features` carries `maxProperties: 16`, `propertyNames {minLength: 1, maxLength: 64}`, and `additionalProperties` restricted to a string ≤256 / number / boolean; the `VALIDATION_FAILED` `when` line names the shape and `features` while keeping the #637 capacity clause; `traces` lists LLD section 42, `FR-FEA-1`..`FR-FEA-4`, and `BR-73`; the room-type response keeps the open object and its description. No error entry, code, status, response property, required list, transport, version, or envelope token is added or removed; both contract fixtures parse and remain valid inside the shape; `script/contract-check.sh` is green. No per-row LC cell (matrix convention) | `script/contract-check.sh` + contract diff review; pins `contracts/http/UpsertRoom.json:20`, `:37` and `UpsertRoomType.json:18`, `:30`, `:35` |
| `G-FEA-10` | No desk, guest, release, or capacity regression. The manage screen still sends no `features` (`app/src/views/ManageView.vue:1092-1095`); `app/src/views/ManageView.test.ts:409-438` still sees the exact payload and the `1..20` capacity refusal; `app/e2e/manage.spec.ts:78-89` and the e2e manage flow stay green; the #640 guest helper still coerces its own present `null` to `{}` and its bounds guards pass (`services/guests/src/server.test.ts:501-910`); the #637 capacity guards and #773 release-target guards pass unchanged; every existing Rooms fixture (`extraBed`, `balcony`, `seaView`, `{}`) is accepted and edited in no assertion. The guard fails if a desk file changes, if a desk path sends `features`, if the guest helper's null handling moves, or if capacity/release guards change | `app` suite and e2e re-run; `services/guests` and `services/rooms` re-run; diff gate |
| `G-FEA-11` | No configuration, migration, or movement beyond the one field rule. The diff adds only: the shared `requireFeatures` check (beside `requireCapacity`/`releaseTarget`), its two call sites in each store, the catalogue sentence, the guard code, and as-built doc/contract alignment. The 16/64/256 bounds are fixed code constants — no environment variable, `deploy/` file, compose key, or per-hotel setting; no migration file under `services/rooms/migrations/`, no `CHECK`/column/index, no backfill, truncation, or stored-value rewrite, no read-time re-validation, no new route/request/response field/status/envelope token, no rate-plan change, and no desk copy/control/label/print change | Diff gate over `git diff --name-only`; `git diff` review checklist; fixed side `docs/requirements/business-rules.md` section 9 (`BR-73`) |
| `G-FEA-12` | The no-change NFR group re-runs green. `NFR-AUD-1` (a refusal records no row and no `room-upserted` event; an accepted write keeps the authenticated actor and timestamp), `NFR-I18N-1` (`G-FEA-8`), `NFR-CON-1`/`NFR-CON-2` (no new concurrent write path, lock, or serialisation point; the check runs before any write), `NFR-PERF-1`/`NFR-PERF-2` (one in-process object check, no extra query or read; timed desk/report runs unchanged), `NFR-AVL-1` (decided on-premise), `NFR-TZ-1` (no date/display change), `NFR-SEC-1`/`NFR-SEC-2` (session guard and recorded actor stay), and `NFR-BND-1`..`NFR-BND-3` (no route or body bound moves; worst-case object about 5.2 KiB under the 65 536-byte ceiling). Covered by re-run of the existing actor, bound, and timed-run guards; a new route, migration, or bound fails `G-FEA-11` | Existing suites and gates, re-run |
| `FEA-R1` | Residual-risk record, not a guard. Over-tightening is possible for a future feature shape (a nested label, array of tags, or long value is now refused), a caller that previously sent an out-of-bound object is refused, and an object already stored outside the bound keeps its value and is never rewritten, migrated, or repaired — a manager corrects it by re-saving inside the shape. The in-memory nothing-written guarantee rests on the check's position ahead of the first mutation (the store is not transactional), so that position is a `dev-peer-review` point; the Postgres half is guaranteed because the check runs before `this.withTx`. A non-finite number now answers `VALIDATION_FAILED` instead of reaching the driver or being stored. No guard may assert a repair, backfill, truncation, or read-time re-validation | Recorded: R-28, D-47, LLD 42.6, this row |
| `FEA-E1` | Evidence rule: the implementation PR records, in `docs/testing/evidence/774/README.md` (created by that PR, same capture method as the `#631`, `#633`, `#636`, `#637`, `#642`, `#767`, and `#773` records), the before/after pairs, the nothing-written/no-event proof in both stores, the accepted boundary shape and preserved absent meanings, the legacy-object read proof, the parity table, and the `postgres-parity (rooms, node)` run; and adds the slice row to `docs/testing/test-report.md` (`test-strategy.md` section 3 exit criterion 6). Stays pending until recorded | Evidence record + `test-report.md` |

## 4. Traceability map

Each row traces to `AC-FEA-1`..`AC-FEA-3`, to the four FRs of
requirements section 43.3, and to `BR-73`. Status is `pending` where the
guard does not exist at this spec head; rows marked covered by re-run
rest on pins that exist and pass today (base `origin/master` `a0f5f4f`,
all check-runs `success`) and must keep passing untouched. The slice
adds no MVP capability, so the 57-row MVP count stands unchanged.

| Item | Required guard type | Guard |
|---|---|---|
| `AC-FEA-1` — a present `features` within the declared shape is stored verbatim and read back unchanged in both stores, and an absent `features` keeps create-`{}`/update-keeps meaning while other fields, state, and published shapes do not move (traces to US-RMS-4, US-ADM-2, US-ADM-3; `FR-RMS-4`, `FR-ADM-3`) | L1 acceptance: exact boundaries and fixtures on both operations and both stores, plus the absent create/update cases | **Pending** — `G-FEA-1`, `G-FEA-5`; **covered by re-run today** only for the existing boolean/`{}` fixtures (`services/rooms/src/server.test.ts:268-303`, `:349-368`, `:1152-1175`) |
| `AC-FEA-2` — any present value that is not a plain object within the bound is refused `VALIDATION_FAILED` (400) naming `features` with one plain sentence, never coerced or dropped, never a 5xx, with nothing created or overwritten, no `room-upserted` event, and identical answers from both stores (traces to US-RMS-4, US-ADM-2, US-ADM-3; `FR-RMS-4`, `FR-ADM-3`, `NFR-I18N-1`, `NFR-CON-1`) | L1 acceptance: the full refusal matrix on both operations and both stores, the nothing-written/no-event proof, the sentence, and the parity comparator | **Pending** — `G-FEA-2`, `G-FEA-3`, `G-FEA-4`, `G-FEA-5`, `G-FEA-6`, `G-FEA-8`; **pinned today** only for the tolerant `typeof` fallback the refusal replaces (`services/rooms/src/store.ts:288-291`, `:319-322`; `services/rooms/src/pgstore.ts:150-153`, `:210-213`) |
| `AC-FEA-3` — stored rows stay byte-identical on a refusal, an object already stored outside the bound keeps reading unchanged with no migration/`CHECK`/backfill/read-time re-validation, both stores answer the same accepted request the same way, and both stores carry guards for every accepted boundary and refusal class proving the nothing-written/no-`room-upserted` half (traces to `FR-RMS-4`, `FR-ADM-3`, `NFR-CON-1`, `NFR-I18N-1`) | L1 acceptance + `TEST_PG_URL` parity + diff gates | **Pending** — `G-FEA-1`, `G-FEA-4`, `G-FEA-5`, `G-FEA-6`, `G-FEA-7`, `G-FEA-9`, `G-FEA-11`; **covered by re-run today** for the existing read paths and shared-check pattern only (`services/rooms/src/server.test.ts:1369-1433`; `services/rooms/src/pgstore.test.ts:454-469`) |
| `FR-FEA-1` — a present `features` within the declared shape is stored verbatim, and an absent `features` keeps create-`{}`/update-keeps meaning (requirements 43.3) | L1 acceptance, both operations and both stores | **Pending** — `G-FEA-1`, `G-FEA-5`, `G-FEA-6`; **covered by re-run today** for the existing accepted fixtures (`services/rooms/src/server.test.ts:349-368`, `:1152-1175`) |
| `FR-FEA-2` — any out-of-bound or non-object present `features` is refused by name in both operations and both stores with nothing written and no `room-upserted` event (requirements 43.3) | L1 acceptance + nothing-written proof + `TEST_PG_URL` parity | **Pending** — `G-FEA-2`, `G-FEA-3`, `G-FEA-4`, `G-FEA-5`, `G-FEA-6`, `G-FEA-8` |
| `FR-FEA-3` — the rule is one shared check inside the store, both stores agree, and stored rows and reads do not move (requirements 43.3) | L1 acceptance + parity + no-read-time-rule proof | **Pending** — `G-FEA-5`, `G-FEA-6`, `G-FEA-7`, `G-FEA-11` |
| `FR-FEA-4` — the aligned artefacts and the guards ship together; existing guards stay green with and without `TEST_PG_URL` (requirements 43.3) | Gates + re-run + evidence | **Pending** — `G-FEA-8`, `G-FEA-9`, `G-FEA-10`, `G-FEA-11`, `G-FEA-12`, `FEA-E1`; **covered by re-run today** for the existing Rooms suite, the #637/#773/#640 guards, and the contract gate (`script/contract-check.sh` on the base tree) |
| `BR-73` — a present `features` is one plain bounded object or the write is refused by name with nothing written, an omitted `features` keeps its meaning, both stores share one check, reads and stored objects do not move, and the bounds are fixed code (business rules section 6; section 9 fixed row) | L1 acceptance + diff gates + evidence | **Pending** — `G-FEA-1`–`G-FEA-12`, `FEA-E1`; **covered by re-run today** for the fixed side's existing pins and capacity/release precedent |
| Both stores write nothing on a refusal — the in-memory proof (`G-FEA-4`) and the Postgres row/outbox proof (`G-FEA-5`) each leave existing room and room-type rows, their fields, and the room state unchanged, emit no `room-upserted` event, and leave no row for a refused create | L1 acceptance + `TEST_PG_URL` parity | **Pending** — `G-FEA-4`, `G-FEA-5`; **covered by re-run today** for the shared CAP4 before/after shape (`services/rooms/src/server.test.ts:1323-1367`; `services/rooms/src/pgstore.test.ts:407-452`) |
| `FR-RMS-4` / `FR-ADM-3` (MVP rows, unchanged) — saved `features` appear in the room inventory and owner setup; this change constrains what a write accepts rather than widening either FR, and both rows gain only the amendment pointer | L1 re-run: the MVP guard slots in section 1, unedited | **Covered by re-run today** — the existing Rooms write/read guards (`services/rooms/src/server.test.ts:268-303`, `:349-368`, `:1152-1175`) and the MVP rows in section 1; those rows stand unchanged and may not cite this slice as their guard |
| `AC-RMS-4` pointer and section 31 capacity rule (unchanged) — saved `features` obeys the declared bound and an out-of-bound value is refused; the #637 capacity rule and every other section 31 clause stand as written, with only the "`features` stays unbounded" clause superseded | L1 re-run + pointer check | **Covered by re-run today** for the #637 capacity guards (`services/rooms/src/server.test.ts:1140-1433`; `services/rooms/src/pgstore.test.ts:384-469`) and the `AC-RMS-4` pointer in acceptance-criteria section 35; the new `features` half is pending `G-FEA-1`–`G-FEA-8` |
| `NFR-AUD-1`, `NFR-I18N-1`, `NFR-CON-1`/`NFR-CON-2`, `NFR-PERF-1`/`NFR-PERF-2`, `NFR-AVL-1`, `NFR-TZ-1`, `NFR-SEC-1`/`NFR-SEC-2`, `NFR-BND-1`..`NFR-BND-3` (unchanged) — no route, body ceiling, timeout, lock, transaction, round trip, outside dependency, date format, actor rule, or session guard moves; the check is one in-process object check before any write and adds no catalogue key requirement beyond the refusal sentence | No-change re-run | **Covered by re-run today** — the actor pins (`services/rooms/src/server.test.ts:67-80`, `:143-161`), the body-bound and session guards, the timed desk run (`script/e2e-perf-check.sh`), and the catalogue gate; a new route, bound, or migration fails `G-FEA-11` |
| Catalogue sentence and locale parity | Real delta: one plain sentence for the `features` refusal in EN and VI at key and placeholder parity, no envelope code/status/driver/SQL/host/stack text, no desk-visible key change | **Pending** — `G-FEA-8`; **covered by re-run today** for the existing capacity/release sentence pattern (`messages/en.json:181`, `messages/vi.json:181`, `services/rooms/src/messages.test.ts:16-46`) and `script/catalogue-coverage-check.sh` |
| Contract and LC | Real delta: both request schemas declare the `features` bound and both `VALIDATION_FAILED` `when` lines name the refusal; the room-type response keeps the open object; no error code, status, response field, or envelope token is added (architect half, LLD 42.5) | **Pending gate** — `G-FEA-9`; no per-row LC cell (the `contract-check` stage re-runs) |
| No-configuration and no-migration gate | Real delta: none. The 16/64/256 bounds are fixed code carried by no environment variable, `deploy/` file, compose file, or per-hotel setting; no migration, column, `CHECK`, backfill, truncation, index, stored-value rewrite, or read-time re-validation is added | **Pending diff gate** — `G-FEA-11`; the fixed side is `docs/requirements/business-rules.md` section 9 (`BR-73`) |
| No-desk / no-guest-helper / no-release / no-capacity regression gate | Real delta: none. The manage screen still sends no `features` (`app/src/views/ManageView.vue:1092-1095`); the guest helper still coerces its own present `null` to `{}`; the #637 capacity rule and #773 release-target pair are untouched | **Covered by re-run today** — `app/src/views/ManageView.test.ts:409-438`, `app/e2e/manage.spec.ts:78-89`, `services/guests/src/server.test.ts:501-910`, and the #637/#773 Rooms guards; a desk, guest-helper, capacity, or release change fails `G-FEA-10`/`G-FEA-11` |
| MVP no-change statement | No new MVP row, story, or FR; no `FR-*` or `NFR-*` capability wording moves; `FR-FEA-1`..`FR-FEA-4` are behaviour-scoped additions outside the counted capability set (requirements 43.2, 43.3) | **Pending gate** — the 57-row MVP coverage count stands unchanged at 57/57 and no MVP row cites this slice as its guard |
| Residual risk `FEA-R1` | A future nested/array/long feature shape is refused; an out-of-bound stored object keeps its value and is never repaired; the in-memory nothing-written guarantee rests on the check position (not a transaction); a non-finite number now stops at the shared check | **Recorded, not guarded** — R-28, D-47, LLD 42.6, and this row; no guard may assert a repair or backfill |
| Evidence cross-reference (`FEA-E1`) | The before/after pairs, the nothing-written/no-event proof in both stores, the accepted boundaries and absent meanings, the legacy-object read proof, the parity table, and the `postgres-parity (rooms, node)` run | **Pending** — `docs/testing/evidence/774/README.md` and the `test-report.md` row are created by the implementation PR |

Slice coverage (Refs #774): 19 rows mapped to `AC-FEA-1`..`AC-FEA-3`,
`FR-FEA-1`..`FR-FEA-4`, `BR-73`, the both-stores nothing-written row,
the unchanged MVP rows `FR-RMS-4`/`FR-ADM-3`, the unchanged `AC-RMS-4`
pointer and section 31 capacity rule, the no-change NFR group, the
catalogue sentence, the contract/LC gate, the configuration/migration
gate, the no-desk/no-guest/no-release/no-capacity regression gate, the
MVP no-change gate, the residual-risk record `FEA-R1`, and `FEA-E1`.
Eleven rows carry a covered-by-re-run half (the unchanged MVP row, the
unchanged `AC-RMS-4`/section 31 row, the NFR row, the catalogue row,
the no-desk regression row, and the accepted/precedent halves inside
`AC-FEA-1`, `AC-FEA-3`, `FR-FEA-1`, `FR-FEA-4`, `BR-73`, and the
both-stores nothing-written row); seven rows are **pending** the
implementation PR (`AC-FEA-2`, `FR-FEA-2`, `FR-FEA-3`, the contract/LC
gate, the configuration/migration gate, the MVP no-change gate, and
`FEA-E1`); and one row is recorded, not guarded (`FEA-R1`). The slice is
**not complete** at this spec head; it completes when the implementation
PR merges with `G-FEA-1`–`G-FEA-12` green, the Postgres halves recorded
in the `postgres-parity (rooms, node)` job, `FEA-E1` recorded, and
`qa-lead` re-pins the rows at the merged head. The MVP Coverage line
below stands unchanged at 57/57.

## 5. Test plan

### Levels and suites

| Level / suite | Guards | Command | Where |
|---|---|---|---|
| L1 in-memory route, Rooms | `G-FEA-1` (memory half), `G-FEA-2`, `G-FEA-3`, `G-FEA-4`, `G-FEA-6` (memory half), `G-FEA-7` (memory half), `G-FEA-8` | `cd services/rooms && npm run build && npm run lint && npm test` | CI `node-build (rooms)`; `TEST_PG_URL` unset, the in-memory guards must not skip |
| L1 Postgres parity, Rooms | `G-FEA-1` (Postgres half), `G-FEA-5`, `G-FEA-6` (parity), `G-FEA-7` (Postgres half) | `cd services/rooms && npm run build && npm test` with `TEST_PG_URL` exported by the job; the cases skip without it | CI `postgres-parity (rooms, node)`, which applies the Rooms migrations to a fresh `postgres:16-alpine` service and fails on any skipped case |
| L1 Guests regression | `G-FEA-10` (guest helper and bounds) | `cd services/guests && npm run build && npm test` | CI `node-build (guests)` / `postgres-parity (guests, node)` |
| L1 desk regression, app | `G-FEA-10` | `cd app && npm run build && npm run lint && npm test` | CI `app-build` |
| LC contract | `G-FEA-9` | `script/contract-check.sh` | CI `contract-check` |
| Catalogue | `G-FEA-8` | `script/catalogue-coverage-check.sh` | CI `ci` |
| Docs and harness | this spec | `script/markdown-link-check.sh`, `script/harness-conventions-check.sh`, `script/doc-pin-check.sh --keywords script/doc-pin-keywords.tsv --allow script/doc-pin-allowlist.tsv docs/architecture docs/testing docs/requirements` | CI `doc-pins` / `ci` |
| Deployment-shaped e2e | `G-FEA-10` | `script/e2e-perf-check.sh --base-url http://127.0.0.1`; the desk loop `script/e2e-desk-loop.sh` | CI `e2e-single-host` for the timed run; the desk loop on the lab |
| Browser e2e, Manage | `G-FEA-10` | `app/e2e/manage.spec.ts` via the Playwright browser suite | CI `browser-e2e` |

### Execution order

1. In-memory accepted shape and absent meaning first (`G-FEA-1`):
   hermetic boundary and fixture cases on both operations, proving the
   object is stored verbatim and omitted keeps its meaning.
2. The in-memory refusal table (`G-FEA-2`, `G-FEA-3`) and its
   nothing-written/no-event proof (`G-FEA-4`) in the same suite, using
   `roomsInternals` and the CAP4 before/after shape.
3. The catalogue sentence (`G-FEA-8`) within the same in-memory run, so
   the refusal payload is checked field for field against EN/VI.
4. The Postgres twins and parity comparator (`G-FEA-5`, `G-FEA-6`)
   under `postgres-parity (rooms, node)`, in the same run as the existing
   `pgstore.test.ts` suite (a fresh `wipe` per case,
   `services/rooms/src/pgstore.test.ts:16-22`).
5. The legacy-object read proof (`G-FEA-7`) on both stores.
6. The untouched-suite re-runs (`G-FEA-10`, `G-FEA-12`) and the repo
   gates (`G-FEA-9`, `G-FEA-11`).

### Entry criteria

- The implementation PR carries the shared `requireFeatures` check and
  both call sites in `store.ts`/`pgstore.ts`, the refusal sentence in
  EN and VI, and the guards above.
- The spec stack is landed: acceptance-criteria section 35,
  requirements section 43, `BR-73` and the data-dictionary entries, LLD
  section 42, the Rooms design section 13, the bounded contracts, and
  the schema/API-spec notes.

### Exit criteria

- `cd services/rooms && npm test` is green with `TEST_PG_URL` unset and
  with it set on a scratch database, and no new guard skips.
- `G-FEA-1`–`G-FEA-8` exist and fail if the tolerant fallback is
  restored, if a present non-object or `null` is coerced/dropped, if any
  over-limit key/value or nested/array/null/non-finite value is accepted,
  if a refusal writes a row or emits `room-upserted`, if the two stores
  answer differently, or if a stored out-of-bound object is
  rejected/rewritten on read.
- The existing pins of section 2 pass byte-identically, the contract and
  catalogue gates are green, and the diff shows no movement from
  `G-FEA-11`.
- `FEA-E1` is recorded in `docs/testing/evidence/774/README.md` and the
  `test-report.md` slice row exists.

### Negative controls

- Restore the `typeof input.features === "object" && input.features
  !== null` fallback in either store (`services/rooms/src/store.ts:288-291`,
  `:319-322`; `services/rooms/src/pgstore.ts:150-153`, `:210-213`) and
  `G-FEA-2`/`G-FEA-3`/`G-FEA-5` must fail with a `200` or a stored value.
- Coerce a present `null` to `{}` and `G-FEA-2` must fail with `200` and
  a wiped stored object.
- Move the shared check after the in-memory record build or emit and
  `G-FEA-4` must fail on the outbox count or stored record; move the
  Postgres check inside `withTx` after the first write and `G-FEA-5`
  must fail on row counts or the refusal answer.
- Add a migration or `CHECK` on either `features` column and
  `G-FEA-7`/`G-FEA-11` must fail; add read-time validation and
  `G-FEA-7` must fail on the legacy array/nested/over-long object.

## 6. Owner verification cases (FEA-1..FEA-8)

Owner-facing cases, verifiable from this document and the PR diff
without reading code. `FEA` is the domain code for this family; the JSON
bodies are the operations' request shape
(`contracts/http/UpsertRoom.json`, `UpsertRoomType.json`).

| Case | Precondition | Request | Expected |
|---|---|---|---|
| `FEA-1` | No stored type or room with the boundary values yet | On both `UpsertRoomType` and `UpsertRoom`: send `features` as `{"extraBed": true, "balcony": true, "seaView": true}`, `{"view": "sea"}`, an object with exactly 16 keys, an object with a 64-code-unit key, an object with a 256-code-unit string value, a finite number value, and a boolean value | Each answers `200`; the object is stored verbatim and reads back unchanged in both stores; every other field is written as before |
| `FEA-2` | Room 101 and type Deluxe exist with stored `features`; a new name/number is unused | On both operations: send `"features": null`, `"features": "sea"`, `"features": 7`, `"features": true`, and `"features": ["sea"]` | Each answers `400` `VALIDATION_FAILED`, `details.field: "features"`, one plain catalogue sentence, fresh `traceId`; never `200` and never 500; the stored `features` is unchanged (a present `null` does not wipe it to `{}`); a refused create leaves no row; no `room-upserted` event |
| `FEA-3` | Same existing room/type | Send `features` with 17 keys, an empty key `""`, a 65-code-unit key, and a 257-code-unit string value | Each answers `400` `VALIDATION_FAILED` naming `features` with the plain sentence; every stored field, state, and `features` is byte-identical; no `room-upserted` event; no row for a refused create |
| `FEA-4` | Same existing room/type | Send `features` as `{"view": {"side": "sea"}}`, `{"tags": ["a"]}`, and `{"floor": null}` | Each answers `400` `VALIDATION_FAILED` naming `features`; nested objects, array entries, and `null` entries are refused; nothing is written and no event is emitted |
| `FEA-5` | Same existing room/type; Postgres twin on a scratch database | Send `features: {"count": 1e999}` as raw JSON over HTTP; call the store directly with `Infinity` and `NaN` values on both operations | All answer `400`/rejects as `VALIDATION_FAILED` naming `features`, never `INTERNAL_ERROR` 500; nothing is stored, no `room-upserted` event, and both stores agree |
| `FEA-6` | Type Deluxe already has `features: {"seaView": true}` and room 101 has `features: {"extraBed": true}` | Create a new type and room with the `features` key omitted; update an existing type/room with the key omitted and another field changed; use the manage screen form | Create stores `{}`; update keeps the stored object while the supplied field changes and state stays unchanged; the manage screen sends no `features` and the stored object is preserved |
| `FEA-7` | The same requests run against the Postgres store on a scratch database | Repeat the accepted cases of `FEA-1` and the refusals of `FEA-2`..`FEA-5` | Status, code, `details.field`, sentence, and stored values match the in-memory answer field for field; row counts of `rooms.room_types`, `rooms.rooms`, and `rooms.outbox` prove the accepted and nothing-written/no-event halves |
| `FEA-8` | The change is implemented; a pre-existing row holds `features` as an array, a nested object, a non-finite number, or an over-long value | Read the legacy rows, attempt a refused update, and run the gates | Legacy objects keep reading exactly as stored in both stores; no migration or `CHECK` appears under `services/rooms/migrations/` and no read-time re-validation exists; `contracts/http/UpsertRoom.json` and `UpsertRoomType.json` carry the bounded shape and `features` error text; EN/VI catalogue sentence parity holds; `script/contract-check.sh`, `script/catalogue-coverage-check.sh`, the #640 guest bounds, the #637 capacity and #773 release guards, the manage screen guard, and the e2e manage flow are green |

## 7. Evidence rule FEA-E1

The implementation PR records, in `docs/testing/evidence/774/README.md`:

1. **Before/after pairs.** On the pre-change build, a present
   non-object `features` (`null`, a string, a number, a boolean, an
   array) answers `200` and either keeps the stored object or stores
   `{}`/the array; an object with 17 keys, an empty or over-long key, an
   over-long string, a nested object, an array/`null` entry, or a
   non-finite value is accepted or reaches the driver as a 500. On the
   change, the same requests answer `400 VALIDATION_FAILED` with
   `details.field: "features"`, the stored room/type unchanged, and the
   outbox row count unchanged.
2. **The accepted shape and absent meanings.** The boundary shape (16
   keys, 64-code-unit key, 256-code-unit string value, finite number,
   boolean), the fixture objects, and absent-on-create (`{}`) /
   absent-on-update (keeps stored) answers are captured on both
   operations and both stores.
3. **The nothing-written/no-event proof.** In-memory outbox length and
   stored records, and Postgres row and `rooms.outbox` counts, show no
   new row and no `room-upserted` event for every refusal class,
   including no row for a refused create.
4. **The legacy-object read proof.** Rows seeded with an array, a nested
   object, a non-finite number, or an over-long value through SQL (and
   the in-memory internals) read back unchanged before and after a
   refused update and an ordinary read, proving no read-time
   re-validation, migration, backfill, or truncation.
5. **The parity and Postgres run.** The green `postgres-parity (rooms,
   node)` job recorded, with the scratch-database name and the row-count
   evidence; the in-memory and Postgres answers agree field for field.
6. **The suite row.** A slice row in `docs/testing/test-report.md`
   recording the commands, the green runs, and the evidence file
   (`test-strategy.md` section 3 exit criterion 6).

The evidence file uses the same capture method as
`docs/testing/evidence/767/README.md` and
`docs/testing/evidence/773/README.md`: every request through the public
`RoomInventoryService` contract with a bearer token, count queries
issued as the database owner, and no claim resting on a skipped half.

## 8. Slice status and the re-pin rule

Status: **spec complete, guards pending.** The acceptance conditions,
the requirements, `BR-73`, the data-dictionary entries, the architecture
delta, the bounded contracts, and this traceability map are ready for
the `spec-reviewer` gate. The implementation PR for #774 creates
`G-FEA-1`–`G-FEA-12`, records `FEA-E1`, and keeps every pin of section 2
green; `qa-lead` then re-pins each pending row with its `file:line` at
the merged head and flips the slice to complete. Until then no row
reads "complete", and the MVP Coverage line in
`traceability-matrix.md` stays at 57/57.


<!-- ao-role: qa-lead -->
Role: qa-lead · AO session hotel-mgmt-1387
