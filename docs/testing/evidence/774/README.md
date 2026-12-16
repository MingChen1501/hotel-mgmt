# #774 Room and room-type features bound — evidence

Before/after lab record for
[issue #774](https://github.com/MingChen1501/hotel-mgmt/issues/774)
(`AC-FEA-1`..`AC-FEA-3`, `FR-FEA-1`..`FR-FEA-4`, `BR-73`, LLD
[section 42](../../../architecture/lld.md)). This is the `FEA-E1`
evidence rule
([features-bounds-test-traceability.md](../../features-bounds-test-traceability.md)
section 7): the before/after refusal pairs, the accepted boundary shape
and preserved absent meanings, the nothing-written/no-event proof in
both stores, the legacy-object read proof, and the `TEST_PG_URL` parity
run.

## Builds and lab

| Half | Build | Notes |
|---|---|---|
| Before | The spec-stack top `29fd9a0` (code tree identical to `origin/master` `a0f5f4f`), `services/rooms` built in a clean worktree (`npm run build`) | both stores keep any non-null object and silently drop a present non-object |
| After | This branch, `services/rooms` (`npm run build`) | one shared `requireFeatures` check called by both stores before any record build or transaction |
| Store | Both halves run the Postgres-backed store (`DATABASE_URL` set), a fresh process per half on ports `18174` (before) and `18175` (after) | same boot path as `docs/architecture/services/rooms.md` section 7 |
| Postgres | A throwaway `postgres:16-alpine` container created for this session (`rooms-pg-1400`, `127.0.0.1:55480`) with the Rooms migrations (`001_boot`, `002_schema`) applied | the owner's shared `hotel-mgmt` lab and compose project were not touched |

Every request below was driven through `POST /v1/rooms/...` with
`Authorization: Bearer ev774-lab-token`, the same recipe as
`script/e2e-desk-loop.sh`. The database counts were issued as the
database owner (`hotel`) and read `rooms.room_types`, `rooms.rooms`, and
`rooms.outbox`. The seed is `UpsertRoomType Deluxe` with
`features: {"seaView": true}` then `UpsertRoom 101` with
`features: {"extraBed": true}`, so the clean baseline is
`type_rows=1 | room_rows=1 | outbox=2`.

## Pair 1 — present non-object and out-of-bound values: `200` before, `400` after

| Request | Before (`29fd9a0`) | After (this branch) |
|---|---|---|
| `UpsertRoomType {"name":"Deluxe","features":null}` | `200`, stored `features` stays `{"seaView": true}` | `400 VALIDATION_FAILED`, `details.field: "features"`, one plain catalogue sentence, fresh `traceId` |
| `UpsertRoom {"number":"101","roomType":"Deluxe","features":"sea"}` | `200`, stored `features` stays `{"extraBed": true}` | `400 VALIDATION_FAILED`, `details.field: "features"` |
| `UpsertRoom {"number":"101","roomType":"Deluxe","features":["sea"]}` | `200`, stored `features` becomes `["sea"]` | `400 VALIDATION_FAILED`, `details.field: "features"` |
| `UpsertRoomType {"name":"Deluxe","features":{17 keys}}` | `200`, stored `features` becomes the 17-key object | `400 VALIDATION_FAILED`, `details.field: "features"` |
| `UpsertRoom {"number":"101","roomType":"Deluxe","features":{"view":{"side":"sea"}}}` | `200`, stored `features` becomes the nested object | `400 VALIDATION_FAILED`, `details.field: "features"` |
| `UpsertRoomType {"name":"Deluxe","features":{"note":"x"×257}}` | `200`, stored `features` becomes `{"note":"xxx…"}` (257 chars) | `400 VALIDATION_FAILED`, `details.field: "features"` |
| `UpsertRoom` raw JSON `{"number":"101","roomType":"Deluxe","features":{"count":1e999},"actor":"manager"}` | `200`, stored `features` becomes `{"count": null}` (driver-bound `JSON.stringify(Infinity)`) | `400 VALIDATION_FAILED`, `details.field: "features"`, never `INTERNAL_ERROR` 500 |

After response shape (identical for both operations and every refusal
class above apart from `traceId`):

```json
{"code":"VALIDATION_FAILED","message":"features must be an object of at most 16 fields whose values are text up to 256 characters, numbers, or true/false.","details":{"field":"features"},"traceId":"b8788091-b415-4764-830f-3be54ba74d9c"}
```

After-refusal database state:

| Half | `room_types.features` (Deluxe) | `rooms.features` (101) | `room_types` rows | `rooms` rows | `outbox` rows |
|---|---|---|---|---|---|
| Before | `{"note": "xxx…"}` (257 chars) | `{"count": null}` | `1` | `1` | `9` (2 seed + 7 accepted writes) |
| After | `{"seaView": true}` | `{"extraBed": true}` | `1` | `1` | `2` (seed only) |

The in-memory nothing-written/no-event proof is `G-FEA-4` in
`services/rooms/src/server.test.ts`: `roomsInternals(store).outbox.length`
is unchanged, both existing records read byte-identical after every
refusal class, and a refused create leaves no row.

## Pair 2 — accepted shape and the preserved absent meanings

The boundary shape (16 keys, a 64-code-unit key, a 256-code-unit string
value, a finite number, a boolean, and the fixtures
`{"extraBed":true,"balcony":true,"seaView":true}` and `{"view":"sea"}`)
is accepted in both halves and stored verbatim on both operations and
both stores (`G-FEA-1`; live after run below).

| Request (after) | Response | Stored rows after |
|---|---|---|
| `UpsertRoomType {"name":"Deluxe","features":{16 keys}}` | `200`, `features` echoes the exact 16-key object | `room_types.features` = same 16-key object |
| `UpsertRoom {"number":"101","roomType":"Deluxe","features":{"view":"sea"}}` | `200`, state `vacant-inspected` | `rooms.features` = `{"view":"sea"}` |
| `UpsertRoomType {"name":"Empty"}` (no `features`) | `200`, `features: {}` | `room_types.features` = `{}` |
| `UpsertRoom {"number":"900","roomType":"Empty"}` (no `features`) | `200` | `rooms.features` = `{}` |
| `UpsertRoomType {"name":"Deluxe","capacity":4}` (no `features`) | `200`, `capacity: 4`, `features` echoes the stored 16-key object | `room_types.features` unchanged |
| `UpsertRoom {"number":"101","roomType":"Deluxe","floor":"2"}` (no `features`) | `200`, state stays `vacant-inspected` | `rooms.features` stays `{"view":"sea"}`, `floor` = `"2"` |

The live after run ended with `room_type_rows=2`, `room_rows=2`,
`outbox_rows=8` (the seed plus the four accepted upserts and the two
absent-update upserts).

## Pair 3 — legacy stored objects keep reading unchanged

`G-FEA-7` in both stores seeds pre-existing out-of-bound objects: the
in-memory test installs a legacy room type with `features` `["sea"]` and
rooms 701–703 with a nested object, a 300-character string value, and 17
keys; the Postgres test inserts the same objects through SQL. Both
stores read them back exactly as stored through `resolveRoomType`,
`listRoomTypes`, `findRoom`, and `listRoomsByState`, before and after an
ordinary read and after refused updates, and the refused update leaves
the stored rows byte-identical.

No migration or `CHECK` constraint exists under
`services/rooms/migrations/`: the directory still contains only
`001_boot.sql` and `002_schema.sql`, and both `features` columns remain
plain `JSONB NOT NULL DEFAULT '{}'` (`G-FEA-7` asserts both lines). No
read-time re-validation, backfill, truncation, or rewrite was added.

## Parity and Postgres run (`G-FEA-5`, `G-FEA-6`)

The scratch database was the throwaway container above, migrated with
`DATABASE_URL=postgresql://hotel:change-me@127.0.0.1:55480/hotel npm run
migrate -- up`.

```sh
cd services/rooms
npm run build
npm run lint
TEST_PG_URL=postgresql://hotel:change-me@127.0.0.1:55480/hotel npm test
```

Result with `TEST_PG_URL`: `tests 89`, `pass 89`, `fail 0`, `skipped 0`
(without `TEST_PG_URL`: `tests 70`, `pass 70`, `fail 0`, `skipped 0`
for the in-memory suite plus the skipped Postgres block). `G-FEA-1`, `G-FEA-6`, and `G-FEA-7` run both their in-memory and
Postgres halves, while `G-FEA-5` is the Postgres-only guard; `G-FEA-6`
compares the two stores' answers field for field across every accepted
boundary, every refused class, and the omitted `features` case, and
`G-FEA-5` compares the row and outbox counts before and after every
refusal.

The repo gates also pass on this branch:
`script/contract-check.sh` PASSED (bounded contracts and fixtures),
`script/catalogue-coverage-check.sh` PASS (EN/VI parity, all runtime
mirrors byte-identical), `script/markdown-link-check.sh` PASS,
`script/harness-conventions-check.sh` PASS, and
`script/doc-pin-check.sh --keywords script/doc-pin-keywords.tsv
--allow script/doc-pin-allowlist.tsv docs/architecture docs/testing
docs/requirements` PASS with `findings=0`.

## Suite row

The slice row is recorded in
[docs/testing/test-report.md](../../test-report.md) (`FEA-E1`), with the
commands and the green runs above.

<!-- ao-role: dev-takeover -->
Role: dev-takeover · AO session hotel-mgmt-1400
