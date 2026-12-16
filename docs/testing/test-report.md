# Test report — full-MVP consolidation

Status: active. Consolidated QA record for the hotel-mgmt MVP,
written for issue #214 (Closes #214). It verifies all 57
traceability cells (43 FR + 14 NFR) with pass evidence: every claim
below cites a CI run/job, a test location, or a fixture. It
supersedes the #182-only report by consolidation — the #182 PERF
measurements are carried over unchanged in sections 3–4, and the
#189/#190/#191/#192/#201 slices that filled the remaining cells are
recorded with their evidence in sections 1–2 and the closure map in
section 8. Guard wording is condensed here; the full guard text per
cell lives in `traceability-matrix.md` [section 1](traceability-matrix.md) (FR) and section 2
(NFR). Levels L1–L5 and LC are defined in `test-strategy.md`.

## 0. Method and CI evidence

Each slice below names its slice issue, its merged PR, and the
passing guard. CI evidence is the merge commit of each PR: `gh api
repos/MingChen1501/hotel-mgmt/commits/<sha>/check-runs` returns
`success` for every listed check-run on all 22 slice merges. The
per-module jobs that matter per slice are named in the pass-evidence
column (`go-build (reservations|rates|reporting)`, `node-build
(admin|rooms|stay|guests)`, `billing-build`, `contract-check`,
`migrate-check`, `e2e-single-host`, `perf-reporting-variant`, `app-build`
(Node 22 + `npm ci` + build + lint + test over `app/`),
`browser-e2e` (Playwright over the served Vue SPA), and the
always-run `ci` job, which also runs
`script/catalogue-coverage-check.sh` and
`script/markdown-link-check.sh`).

| Slice issue | PR | Merge commit | Merged | CI check-runs |
|---|---|---|---|---|
| #112 skeleton endpoints | #115 | `1b33c8b5` | 2026-10-23 | all 11 success (go x3, node x4, billing, contract, migrate, ci) |
| #113 skeleton E2E | #118 | `5a8ac999` | 2026-10-23 | all 12 success (+ e2e-single-host; E2E run 39903179394) |
| #116 backup-report surface | #119 | `5d5ec6aa` | 2026-10-23 | all 12 success (+ e2e-single-host) |
| #117 restore-drill state proof | #166 | `a776aa3c` | 2026-10-24 | all 13 success (+ changes, e2e-single-host) |
| #149 persistence + restore | #164 | `074023a6` | 2026-10-24 | all 13 success (+ e2e-single-host) |
| #150 stay flow | #168 | `a1ccb728` | 2026-10-24 | all 13 success (+ e2e-single-host) |
| #151 invoice + receipt | #169 | `7bb69ab5` | 2026-10-24 | all 13 success (+ e2e-single-host) |
| #153 pilot readiness (RET/AVL) | #178 | `b6d94aaf` | 2026-10-24 | all 13 success (+ e2e-single-host) |
| #156 reporting read model | #170 | `c7558505` | 2026-10-24 | all 13 success (+ e2e-single-host) |
| #157 guest lookup + notes | #171 | `c36d0527` | 2026-10-24 | all 13 success (+ e2e-single-host) |
| #158 per-hotel config | #172 | `3f38cfd0` | 2026-10-24 | all 13 success (+ e2e-single-host) |
| #159 reservation lifecycle | #173 | `89467b28` | 2026-10-24 | all 13 success (+ e2e-single-host) |
| #160 block release + move coord | #174 | `41e0e7df` | 2026-10-24 | all 13 success (+ e2e-single-host) |
| #161 full rates handling | #175 | `b5e45f93` | 2026-10-24 | all 13 success (+ e2e-single-host) |
| #162 guest profiles + history | #176 | `fb9201bd` | 2026-10-24 | all 13 success (+ e2e-single-host) |
| #163 admin console + audit | #177 | `56204fe1` | 2026-10-24 | all 13 success (+ e2e-single-host) |
| #182 backfill + PERF + report | #194 | `2367943b` | 2026-10-24 | all 14 success (+ e2e-single-host, perf-reporting-variant; run 40072283932) |
| #189 ProduceConfirmation | #198 | `e9b6de4c` | 2026-10-24 | all 14 success (+ e2e-single-host, perf-reporting-variant) |
| #190 tax/fee derivation | #199 | `da15d819` | 2026-10-24 | all 14 success (+ e2e-single-host, perf-reporting-variant) |
| #191 housekeeping read model | #200 | `3cf46eb2` | 2026-10-24 | all 14 success (+ e2e-single-host, perf-reporting-variant) |
| #192 message catalogue | #202 | `68176cad` | 2026-10-24 | all 14 success (+ e2e-single-host, perf-reporting-variant) |
| #201 catalogue remainder | #207 | `e5d56d60` | 2026-10-24 | all 14 success (+ e2e-single-host, perf-reporting-variant) |

Every slice PR body carries its own Test evidence section with the
local suite results (counts quoted per slice below); the merge-commit
check-runs above are the CI pass record. `contract-check` is
`success` on all 22 merges.

## 1. L1 FR acceptance — per-slice guard summary

### 1.1 Skeleton endpoints (#112 → PR #115, merge `1b33c8b5`)

| Cell | Guard (test location + case) | Pass evidence |
|---|---|---|
| FR-RES-1 direct booking | `services/reservations` handler `TestDeskLoopBookThenOverbookingRefused` (book + `CONFLICT` overbooking refusal) + fixtures `CreateReservation.json`, `CreateReservation-conflict.json`; L3 pair `TestPairedBookingExactlyOneWins` | PR #115 local: desk loop proven live (booked RSV-6NZD2JE3, second booking refused `409 CONFLICT`); merge `1b33c8b5` all 11 check-runs success |
| FR-RMS-1 inventory | `services/rooms` `creates a room type and room, then reports sellability` + fixtures `UpsertRoomType.json`, `UpsertRoom.json`, `ListRoomsByState.json`, `CheckRoomTypeSellability.json` | PR #115 local: `npm test` rooms 9 pass; merge `1b33c8b5` `node-build (rooms)` success |
| FR-RMS-2 housekeeping updates | `services/rooms` `walks dirty to inspected and refuses dirty straight to inspected` + fixtures `UpdateRoomState.json`, `UpdateRoomState-illegal.json` | PR #115 local: rooms suite green; merge `1b33c8b5` `node-build (rooms)` success |
| FR-RMS-3 blocks | `services/rooms` `names the block when a blocked room is checked` + fixtures `BlockRoom.json`, `CheckRoomTypeSellability-blocked.json` | PR #115 local: rooms suite green; merge `1b33c8b5` `node-build (rooms)` success |
| FR-RMS-4 setup | `services/rooms` floor/bed/features setup + assignment visibility (`AssignRoom` happy path) + fixtures `UpsertRoomType.json`, `UpsertRoom.json`, `AssignRoom.json` | PR #115 local: rooms suite green; merge `1b33c8b5` `node-build (rooms)` success |
| FR-RTE-1 rate plans | `services/rates` `TestDeskLoopSetRateSearchQuote` (plan + nightly prices drive the quote) + fixtures `UpsertRatePlan.json`, `UpsertRatePrice.json`, `QuotePrice.json` | PR #115 local: `go test ./...` rates green; merge `1b33c8b5` `go-build (rates)` success |
| FR-RTE-2 availability | `services/rates` `TestDeskLoopSetRateSearchQuote` (per-date counts) + fixtures `CheckSellableCount.json`, `CheckRoomTypeSellability-consumed.json` | PR #115 local: rates suite green; merge `1b33c8b5` `go-build (rates)` success |
| FR-RTE-4 restrictions (base) | `services/reservations` restriction refusal seam (extended by #161, section 1.11) | PR #115 local: reservations suite green; extended guard in #161 |
| FR-RTE-5 price basis (base) | `services/rates` quoted total frozen on the reservation + `TestQuoteBreakdownSumsToTotal` (extended by #161, section 1.11) | PR #115 local: rates suite green; extended guard in #161 |
| FR-ADM-1 profile (base) | `services/admin` hotel-profile save/read; deployment extension in #158 (section 1.8) | PR #115 local: `npm test` admin 6 pass; extended guard in #158 |
| FR-ADM-2 users/roles (base) | `services/admin` owner boot sign-in, per-role create + `FORBIDDEN` reach, 5-strike lockout + fixtures `SignIn.json`, `CreateUser.json`, `CreateUser-duplicate.json` | PR #115 local: admin 6 pass; merge `1b33c8b5` `node-build (admin)` success; extended guard in #163 |
| FR-CUS-1 mandatory fields | `services/reservations` `TestMissingMandatoryGuestFieldNamesField` (refusal names `fullName`) + fixture `CreateReservation-missing-guest-field.json` | PR #115 local: reservations suite green; merge `1b33c8b5` `go-build (reservations)` success |
| NFR-CON-1 pairs | `TestPairedBookingExactlyOneWins` (`services/reservations` store): paired simultaneous attempts, 0 double-bookings, exactly one wins with `CONFLICT` | PR #115 local: paired test green; merge `1b33c8b5` `go-build (reservations)` success; modify-path extension in #159 |
| NFR-CON-2 pairs (rooms side) | `grants exactly one winner for paired simultaneous assignments` (`services/rooms` server + pgstore tests): paired `AssignRoom`, 0 double assignments, loser gets `CONFLICT` | PR #115 local: rooms suite green; merge `1b33c8b5` `node-build (rooms)` success; stay-side extension in #150 |

Desk-loop proof for the slice (PR #115 body): live SignIn → GetHotelConfig → UpsertRoomType/UpsertRoom → UpsertRatePlan/prices → QuotePrice (totalMinor 24000) → CheckSellableCount → CheckRoomTypeSellability → CreateReservation (confirmed) → second CreateReservation refused `409 CONFLICT` → GetReservation + QueryCalendar read-back.

### 1.2 Persistence + restore (#149 → PR #164, merge `074023a6`)

| Cell | Guard (test location + case) | Pass evidence |
|---|---|---|
| FR-FDK-1 check-in | `services/stay` CheckIn/GetStay round-trip (memory + pg `pgstore.test.ts`) + e2e same-day AssignRoom → CheckIn → CheckInReservation with the restored `stay.stays` row | PR #164 merge `074023a6` all 13 check-runs success incl. `node-build (stay)`, `migrate-check`, `e2e-single-host` |
| FR-FDK-5 arrivals/departures | e2e QueryCalendar arrivals + stay QueryStays in-house listing compared to the pre-failure record by `restore.sh --expect-file` | PR #164 merge `074023a6` `e2e-single-host` success |
| FR-BIL-1 folio | `BillingServiceTest` getFolioBalance + controller folio route + e2e folio persists with running balance, restore drill `billing.folios` row | PR #164 merge `074023a6` `billing-build` + `e2e-single-host` success |
| FR-BIL-2 charges | `BillingServiceTest` postCharge (`postChargeRequiresDefinedChargeItems`, `postChargeReplaysTheOriginalLine`) + controller + e2e nightly-room-charge line, restore drill | PR #164 merge `074023a6` `billing-build` + `e2e-single-host` success |
| FR-BIL-3 payments | `BillingServiceTest` `postChargeRefusesUnknownPaymentMethodShapes` + controller + e2e cash payment, restore drill | PR #164 merge `074023a6` `billing-build` + `e2e-single-host` success |
| FR-BIL-6 day-close | `BillingServiceTest` `runDayCloseAgreesWithFolioLines` + e2e RunDayClose/GetDayClose compared to the restored `billing.day_close_runs` row | PR #164 merge `074023a6` `billing-build` + `e2e-single-host` success |
| FR-ADM-5 export/backup | e2e backup artifact + `restore.sh --verify-only --expect-file` proves arrivals, the in-house stay, and day-close totals survive, with the visible success report; config-row comparison added by #117 (section 1.13) | PR #164 merge `074023a6` `e2e-single-host` success |
| FR-RES-1 persistence ext | pg persistence + `CheckInReservation` round-trip (memory + pg) and fixture | PR #164 merge `074023a6` `go-build (reservations)` + `migrate-check` success |
| NFR-BKP-1/2 drills | Daily full backup of the shared engine + restore drill from the latest verified copy (RPO 24 h schedule target); drill elapsed inside the 4 h RTO with the elapsed time printed; every run writes a visible success-or-failure report | PR #164 merge `074023a6` `e2e-single-host` success; drill numbers in section 5 |
| NFR-AUD-1 sampling | `restore.sh --expect-file` asserts created_by/created_at non-null on restored reservations, stays, folios, day-close rows; history tables persist change rows | PR #164 merge `074023a6` `e2e-single-host` success; read-only view extension in #163 |
| NFR-TZ-1 offsets | timestamptz columns on every touched table; drill sample carries UTC offsets on the hotel-local day | PR #164 merge `074023a6` `migrate-check` + `e2e-single-host` success |

### 1.3 Stay flow (#150 → PR #168, merge `a1ccb728`)

| Cell | Guard (test location + case) | Pass evidence |
|---|---|---|
| FR-FDK-2 check-out | `services/stay` CheckOut/GetStay round-trip (settled close, open-balance `SETTLEMENT_REQUIRED` refusal, approved close, idempotent replay, second-close `STATE_ILLEGAL`, paired-simultaneous exactly-one-winner) + fixtures `CheckOut.json`, `CheckOut-open-balance.json`, `CheckOut-approved.json`, `CheckOut-repeat.json`; pg `closes, moves, and times the stay row`; e2e refusal-then-approved-checkout → `ReleaseRoom` vacant-dirty with the restored closed `stay.stays` row | PR #168 merge `a1ccb728` all 13 check-runs success incl. `node-build (stay)`, `e2e-single-host` |
| FR-FDK-3 moves | `services/stay` MoveRoom tests (new room link, `move.fromRoomId/toRoomId/movedAt`, unknown/closed/same-room refusals) + fixtures `MoveRoom.json`, `MoveRoom-room-taken.json`; pg move round-trip with the `stay_moves` row; e2e AssignRoom → MoveRoom → ReleaseRoom with both room states; rooms-side `coordinates a room move end to end on the rooms side` (PR #160) | PR #168 + PR #174 merges `a1ccb728`, `41e0e7df` all check-runs success |
| FR-FDK-4 actual times | `services/stay` RecordActualTimes tests (kept times, departure-before-arrival and malformed refusals) + fixtures `RecordActualTimes.json`, `RecordActualTimes-implausible.json`; e2e actual-times step with list visibility | PR #168 merge `a1ccb728` `node-build (stay)` + `e2e-single-host` success |
| FR-BIL-7 settlement gate | `BillingServiceTest` approval record/replay/refusal (`recordApprovalRequiresApproverAndRole`, `recordApprovalStoresTheRecord`, `recordApprovalReplaysTheOriginalRecord`) + controller approval route + fixture `RecordOpenBalanceApproval.json`; stay-side gate tests (settled/approved/refused) + e2e refusal-then-approved-checkout | PR #168 merge `a1ccb728` `billing-build` + `node-build (stay)` + `e2e-single-host` success |
| NFR-CON-2 stay-side ext | `grants exactly one winner for paired simultaneous check-outs` (`services/stay` server test) + conditional in-house `UPDATE` in `PostgresStayStore` | PR #168 merge `a1ccb728` `node-build (stay)` success |

### 1.4 Invoice + receipt (#151 → PR #169, merge `7bb69ab5`)

| Cell | Guard (test location + case) | Pass evidence |
|---|---|---|
| FR-BIL-4 invoice/receipt | `BillingServiceTest` `produceInvoiceMatchesFolioLinesAndBalance` + unknown-folio refusal, `produceReceiptMatchesTheRecordedPayment` + unknown-payment refusal + controller invoice/receipt routes + fixtures `ProduceInvoice.json`, `ProduceInvoice-unknown-folio.json`, `ProduceReceipt.json`, `ProduceReceipt-unknown-payment.json` + e2e invoice-matches-folio and receipt-matches-payment asserts | PR #169 merge `7bb69ab5` all 13 check-runs success incl. `billing-build`, `e2e-single-host` |
| FR-CUS-3 charge items | `BillingServiceTest` postCharge (+`postChargeRequiresDefinedChargeItems` refusal) + `UpsertChargeItem.json` fixture + e2e defined-item post with invoice naming assert | PR #169 merge `7bb69ab5` `billing-build` + `e2e-single-host` success |

### 1.5 Reporting read model (#156 → PR #170, merge `c7558505`)

| Cell | Guard (test location + case) | Pass evidence |
|---|---|---|
| FR-RPT-1 occupancy | `services/reporting` `TestRebuildMatchesSourceRows` (occupancy rows match seeded bookings after rebuild; cancelled booking excluded) + `TestDuplicateDeliveryNeverDoubleCounts` + `TestDeskLoopReadsRebuiltReports` + fixture `OccupancyReport.json` | PR #170 merge `c7558505` all 13 check-runs success incl. `go-build (reporting)` |
| FR-RPT-2 revenue | `services/reporting` `TestRebuildMatchesSourceRows` (room/extra totals match seeded folio charges) + duplicate-delivery + desk-loop tests + fixture `RevenueSummary.json` | PR #170 merge `c7558505` `go-build (reporting)` success |
| FR-RPT-3 daily sheet | `services/reporting` `TestRebuildMatchesSourceRows` (arrivals, in-house, departures, open balances match seeded records; settled folio excluded) + duplicate-delivery + desk-loop tests + fixture `DailySheet.json` | PR #170 merge `c7558505` `go-build (reporting)` success |

### 1.6 Guest lookup + notes (#157 → PR #171, merge `c36d0527`; extended by #162 → PR #176, merge `fb9201bd`)

| Cell | Guard (test location + case) | Pass evidence |
|---|---|---|
| FR-GST-1 profiles + history | `services/guests` `looks a guest up by full-name search key with stay links and the returning flag` (IdentifyGuest by id and by name) + `refuses lookups for unknown guests...` + fixtures `IdentifyGuest.json`, `IdentifyGuest-by-name.json`, `IdentifyGuest-unknown-guest.json`; `returns the full profile with mandatory-field status by guest link` (GetGuest + stayLinks + mandatoryFieldStatus) + `links stays from stay lifecycle events and flags returning guests` + `refuses profile and stay-link writes for unknown guests` + fixtures `GetGuest.json`, `GetGuest-unknown-guest.json`, `GetGuest-missing-field.json` (#162, no contract change) | PR #171 + PR #176 merges `c36d0527`, `fb9201bd` all 13 check-runs success incl. `node-build (guests)` |
| FR-GST-2 preferences/notes | `services/guests` `saves notes and shows them in booking context before confirmation` (UpsertGuest notes round-trip through GetBookingContext) + fixtures `UpsertGuest.json`, `UpsertGuest-missing-field.json`, `GetBookingContext.json`, `GetBookingContext-unknown-guest.json` | PR #171 merge `c36d0527` `node-build (guests)` success |
| FR-GST-3 repeat recognition | `services/guests` returningFlag + pastStayCount on every IdentifyGuest + `links stays from stay lifecycle events...` (flag + count derive from linked stays) (#162) | PR #171 + PR #176 merges `c36d0527`, `fb9201bd` `node-build (guests)` success |

### 1.7 Pilot readiness: installer, config, restore drill (#153 → PR #178, merge `b6d94aaf`; #116 → PR #119, merge `5d5ec6aa`; #117 → PR #166, merge `a776aa3c`)

| Cell | Guard (test location + case) | Pass evidence |
|---|---|---|
| NFR-RET-1 retention floor | Installer applies the hotel's configured retention floor with the configuration set (`script/install.sh` → `script/apply-hotel-config.sh`); restore drill confirms the floor value survives backup and restore | PR #178 merge `b6d94aaf` all 13 check-runs success; PR #178 body: `test-preflight-fail-closed.sh` 4 passed / 0 failed |
| NFR-AVL-1 offline desk | Pilot runbook walkthrough (`docs/operations/pilot-exit-checklist.md` part A, `runbook.md` [section 4](../operations/runbook.md)): booking, check-in, check-out, charge posting, payment recording, invoice printing all complete with no outside connectivity, confirmed with a non-technical stand-in | PR #178 merge `b6d94aaf` all check-runs success |
| NFR-BKP-2 desk surface ext (#116) | `script/publish-backup-report.sh` renders the newest staging report to `frontend/backup-report.json` (success line / failure line + support pointer; missing report = failure); `script/e2e-desk-loop.sh` asserts the success outcome through the proxy | PR #119 merge `5d5ec6aa` `e2e-single-host` success (publisher verified locally against crafted staging areas + python-stub E2E asserts, per PR #119 body) |
| Restore drill state ext (#117) | Drill extension proves the config rows survive (hotel profile name, room states, rate prices) against runbook section 5 owner checks | PR #166 merge `a776aa3c` all 13 check-runs success |

### 1.8 Per-hotel config (#158 → PR #172, merge `3f38cfd0`)

| Cell | Guard (test location + case) | Pass evidence |
|---|---|---|
| NFR-DEP-1 single-property install | Documented install path with a hotel config (`deploy/config/README.md`): pre-flight and Ansible validation fail closed on defaults/placeholders; `script/apply-hotel-config.sh` saves the set idempotently through Admin with read-back verification; e2e desk loop asserts the hotel's own identity and times in effect on a fresh install | PR #172 merge `3f38cfd0` all 13 check-runs success incl. `e2e-single-host` |
| FR-ADM-4 config level | Pre-flight validates standard-time formats (strict 24-hour HH:MM via `script/validate-hotel-config.sh`, fails closed on defaults) + `services/admin` name/times round-trip with blank-name `VALIDATION_FAILED` refusal + e2e apply verifies the hotel's own times in effect via GetHotelConfig | PR #172 merge `3f38cfd0` `node-build (admin)` + `e2e-single-host` success |
| FR-ADM-1 deployment ext | Deployment set applied reproducibly via `script/apply-hotel-config.sh` (validates, saves through `UpdateHotelConfig` including the profile `name`, verifies the read-back) + e2e hotel-values-in-effect assert on a fresh install | PR #172 merge `3f38cfd0` `e2e-single-host` success |

### 1.9 Reservation lifecycle (#159 → PR #173, merge `89467b28`)

| Cell | Guard (test location + case) | Pass evidence |
|---|---|---|
| FR-RES-2 modify | `TestDeskLifecycleModifyCancelNoShowCalendar` (book + modify with repriced total + cancel-refused-after) + service tests (reprice-required, restriction-cause, unknown-ref NOT_FOUND) + store `TestModifyRepricesAndRecordsChange` + `TestModifyCheckedInRefused` + fixtures `ModifyReservation.json`, `ModifyReservation-checked-in.json`, `ModifyReservation-conflict.json`; pg modify round-trip with the restored `reservations.reservations` row | PR #173 merge `89467b28` all 13 check-runs success incl. `go-build (reservations)`, `migrate-check` |
| FR-RES-3 cancel | `TestDeskLifecycleModifyCancelNoShowCalendar` (missing-reason VALIDATION_FAILED + cancel with kept reason + rebook of released dates) + service tests + store `TestCancelKeepsReasonAndReleases` + `TestCancelRefusals` + fixtures `CancelReservation.json`, `CancelReservation-missing-reason.json`, `CancelReservation-checked-in.json`; pg cancel round-trip with outbox `cancelled` row | PR #173 merge `89467b28` `go-build (reservations)` + `e2e-single-host` success |
| FR-RES-5 calendar | `TestDeskLifecycleModifyCancelNoShowCalendar` (seeded cancelled + confirmed + no-show entries across ranges, per-state placement, GetReservation drill-down) + fixture `QueryCalendar.json` | PR #173 merge `89467b28` `go-build (reservations)` success |
| FR-RES-6 no-show | `TestDeskLifecycleModifyCancelNoShowCalendar` (too-early STATE_ILLEGAL + past-arrival mark with kept reason) + service tests + store `TestMarkNoShowReleasesAndKeepsHistory` + `TestMarkNoShowRefusals` + fixtures `MarkNoShow.json`, `MarkNoShow-too-early.json`, `MarkNoShow-in-house.json`; pg no-show round-trip with outbox `no-show` row | PR #173 merge `89467b28` `go-build (reservations)` success |
| NFR-CON-1 modify-path ext | `TestPairedModifyExactlyOneWins`: paired simultaneous moves onto the last sellable unit, exactly one wins with `CONFLICT` naming type+dates | PR #173 merge `89467b28` `go-build (reservations)` success |

### 1.10 Block release + move coordination (#160 → PR #174, merge `41e0e7df`)

| Cell | Guard (test location + case) | Pass evidence |
|---|---|---|
| FR-RMS-3 release ext | `services/rooms` `blocks a range, releases it, and returns the room to sale` + `refuses to release a range with no covering block` (unknown room `NOT_FOUND`) + fixtures `ReleaseBlock.json`, `ReleaseBlock-no-block.json` + `block-released` outbox event; pg block/release round-trip | PR #174 merge `41e0e7df` all 13 check-runs success incl. `node-build (rooms)` |
| FR-FDK-3 rooms-side ext | `services/rooms` `coordinates a room move end to end on the rooms side` (assign new room, release old to vacant-dirty, walk back to inspected, re-assign) | PR #174 merge `41e0e7df` `node-build (rooms)` success |

### 1.11 Full rates handling (#161 → PR #175, merge `b5e45f93`)

| Cell | Guard (test location + case) | Pass evidence |
|---|---|---|
| FR-RTE-3 discounts | `services/rates` `TestQuoteAppliesNamedDiscount` (percent kept by name + unknown discount `VALIDATION_FAILED`), `TestQuoteAppliesAmountDiscount` (amount kept by name + floor at zero), `TestQuoteBreakdownSumsToTotal` + fixtures `UpsertDiscount.json`, `QuotePrice-discounted.json`, `QuotePrice-amount-discount.json`, `QuotePrice-unknown-discount.json`; pg parity `TestPostgresQuoteDiscounts` | PR #175 merge `b5e45f93` all 13 check-runs success incl. `go-build (rates)` |
| FR-RTE-4 restrictions ext | `services/rates` `TestRestrictionRefusalNamesRestriction` (min-stay refused naming the restriction) + `TestClosedToArrivalRefusalNamesRestriction` + `services/reservations` `TestRestrictionViolationRefusesWithCause` + fixtures `UpsertRestriction.json`, `CheckRestrictions-violated.json`, `CheckRestrictions-closed-to-arrival.json`; pg parity `TestPostgresRestrictionRefusalNamesRestriction`, `TestPostgresClosedToArrivalRefusal` | PR #175 merge `b5e45f93` `go-build (rates)` + `go-build (reservations)` success |
| FR-RTE-5 breakdown ext | `TestQuoteBreakdownSumsToTotal` (one entry per night, entries sum to the undiscounted total, discounted total follows the kept name) + fixtures; pg parity `TestPostgresQuoteBreakdown` | PR #175 merge `b5e45f93` `go-build (rates)` success |

### 1.12 Admin console + audit (#163 → PR #177, merge `56204fe1`)

| Cell | Guard (test location + case) | Pass evidence |
|---|---|---|
| FR-ADM-2 roles ext | `updates a user role and guards self-change plus the last owner`, `refuses to demote the last remaining owner`, `refuses role changes from front-desk accounts`, `unlocks a locked identity so sign-in works again`, `ends the session on sign-out`, `lists users with lock state and never leaks secret hashes` + fixtures `UpdateUserRole.json`, `UpdateUserRole-forbidden.json`, `UnlockIdentity.json`, `UnlockIdentity-forbidden.json`, `SignOut.json`, `ListUsers.json`, plus the desk `frontend/admin.html` console wired to these ops | PR #177 merge `56204fe1` all 13 check-runs success incl. `node-build (admin)` |
| NFR-SEC-1 role matrix | `services/admin` tests refuse every user/role and audit op for front-desk callers + `UpdateUserRole-forbidden.json`, `UnlockIdentity-forbidden.json` fixtures; 0 guest sign-ins holds (every op except `SignIn` requires a session token) | PR #177 merge `56204fe1` `node-build (admin)` success |
| NFR-SEC-2 auth | Existing 5-strike lockout test + `unlocks a locked identity...` (owner/manager `UnlockIdentity` round trip) + `ends the session on sign-out` (token refused after `SignOut`); 15-minute idle expiry unchanged in both stores | PR #177 merge `56204fe1` `node-build (admin)` success |
| NFR-AUD-1 read-only view ext | `services/admin` `shows account and config changes with actor and time, newest first` + `refuses the audit log for front-desk accounts and bad limits`, fixtures `QueryAuditLog.json` + `QueryAuditLog-empty.json`, surfaced in `frontend/admin.html`; recording semantics unchanged | PR #177 merge `56204fe1` `node-build (admin)` success |

### 1.13 Backfill + PERF (#182 → PR #194, merge `2367943b`)

| Cell | Guard (test location + case) | Pass evidence |
|---|---|---|
| FR-RES-4 walk-in | `TestWalkInSameDayBookingConfirmedAndOnArrivals` + fixture `CreateReservation-walk-in.json` | PR #194 local: `go test ./...` reservations green; CI run 40072283932 `go-build (reservations)` SUCCESS; merge `2367943b` all 14 check-runs success |
| FR-ADM-3 room setup | `services/rooms` `defines rooms as owner and shows them in inventory and availability` | PR #194 local: rooms 13/13; CI run 40072283932 `node-build (rooms)` SUCCESS; merge `2367943b` all 14 success |
| FR-CUS-2 stay policies | `services/admin` `saves stay times and cancellation wording and shows them back` + `apply-hotel-config.sh` wording verification | PR #194 local: admin 17 pass + 1 pre-existing pg skip; CI run 40072283932 `node-build (admin)` SUCCESS; merge `2367943b` all 14 success |
| NFR-PERF-1 desk timing | `script/e2e-perf-check.sh` timed run (section 3) | PR #194 CI run 40072283932 `e2e-single-host` SUCCESS (12 view + 9 action timings, env `ci-e2e-variant`); merge `2367943b` `e2e-single-host` success |
| NFR-PERF-2 report timing | `TestPerfTwoYearReportsRecordTimings` (section 4; HousekeepingReport timed by #216, gap G1 closed) | PR #194 CI run 40072283932 `perf-reporting-variant` SUCCESS (rebuild 71 ms over 126,050 events); merge `2367943b` `perf-reporting-variant` success; #216 re-runs the variant with the housekeeping timing |

### 1.14 Follow-up slices (#189 → PR #198; #190 → PR #199; #191 → PR #200; #192 → PR #202; #201 → PR #207)

| Cell | Guard (test location + case) | Pass evidence |
|---|---|---|
| FR-GST-4 confirmation | `services/guests` `produces the confirmation record for a known reservation ref` (record matches hotel, guest, dates, type, price exactly) + `refuses confirmation for an unknown reservation ref with NOT_FOUND` + fixtures `ProduceConfirmation.json`, `ProduceConfirmation-unknown.json` (+ contract `contracts/http/ProduceConfirmation.json`) | PR #198 merge `e9b6de4c` all 14 check-runs success incl. `node-build (guests)`, `contract-check` |
| FR-BIL-5 taxes/fees | `BillingServiceTest.postChargeDerivesTaxAndFeeFromHotelRules` (+`upsertTaxFeeRuleRefusesBadInput`) + controller taxed `PostCharge` route and `UpsertTaxFeeRule` route + fixture `PostCharge-taxed.json` | PR #199 local: `mvn test` 25 run / 0 failures (14 `BillingServiceTest`); merge `da15d819` all 14 check-runs success incl. `billing-build` |
| FR-RPT-4 housekeeping | `services/reporting` `TestRebuildTracksRoomsNeedingWork` (dirty + clean-but-uninspected appear; inspected + out-of-order excluded; duplicate delivery unchanged) + `TestDeskLoopReadsHousekeepingReport` + fixture `HousekeepingReport.json` (+ contract `contracts/http/HousekeepingReport.json`) | PR #200 local: `go test ./...` reporting all ok; `script/contract-check.sh` PASSED; merge `3cf46eb2` all 14 check-runs success incl. `go-build (reporting)`, `contract-check` |
| NFR-I18N-1 catalogue | `messages/en.json` catalogue + `messages/sample.json`, enforced by `script/catalogue-coverage-check.sh` in the always-run CI `ci` job (keys/params/call-sites, byte-identical mirrors, default-locale rendering) + per-stack loader/formatter unit tests (`messages_test.go`, `messages.test.ts`, `MessagesTest`, frontend loader smoke); #201 extends rates/reporting/rooms/stay/guests + `script/` wording to the same pattern | PR #202 local: coverage script PASS (103 keys; 99/99 sample; 4 mirrors byte-identical), go/node/spring suites green, `contract-check.sh` PASSED, frontend byte-identical proof; re-verified on master at report time: `catalogue-coverage-check: PASS` (313 keys; 309/309 sample keys resolve with exact params and call sites; 9 mirrors byte-identical; 147 shell call sites match across preflight/backup/restore/e2e-desk-loop). Merges `68176cad`, `e5d56d60` all 14 check-runs success incl. `ci` |

### 1.15 Departure release and same-day reuse (#646 → PR #664; merge pending)

| Cell | Guard (test location + case) | Pass evidence |
|---|---|---|
| `AC-DEP-1` / `FR-DEP-1` completion | `services/reservations` `TestCheckOutReservationCompletesBooking`, `TestCheckOutReservationIsIdempotent`, `TestPostgresCheckOutReservationParity`; handler `TestDeskCheckOutReservationCompletesBooking`; Stay `completes the booking with the caller token forwarded (DR7)`, `re-attempts the completion on a replayed close (DR9)` | Implementation PR local: `go test ./...` reservations green; `npm test` stay 31/31 (Postgres parity cases skip without `TEST_PG_URL`); isolated lab (evidence `docs/testing/evidence/646/README.md`) read back the booking `closed` with `bookingCompletion.state = completed` |
| `AC-DEP-2` / `FR-DEP-2` availability release | `services/reservations` `TestCompletedBookingReleasesAvailability`, `TestCheckedInBookingStillConsumesAvailability` (negative control), `TestEarlyDepartureReleasesBookedNights`; handler `TestEarlyDepartureUnblocksSameDayBooking`; `TestPostgresCheckOutReservationParity` | Local suites green; lab: pre-fix B booking `409 CONFLICT`, fixed B booking `200` and check-in `200` |
| `AC-DEP-3` / `FR-DEP-4` same-day turnover | `app/src/views/desk-edge-guards.test.ts` "same-day departure reuse chain" (release -> clean -> inspected -> offered -> assigned -> checked in), `services/rooms/src/server.test.ts` per-step halves unchanged, `app/src/views/RoomsView.test.ts` button pair unchanged | Local: `vitest` desk-edge-guards 24/24; lab: room released `vacant-dirty`, marked clean and inspected, assigned to B, B checked in the same day |
| `AC-DEP-4` / `FR-DEP-3` terminal reads | `services/reservations` `TestCompletedBookingReadsTerminal`; handler refusals for check-in/modify/cancel/no-show on a completed booking | Local suites green; no reopen operation in the handler surface |
| `AC-DEP-5` / `FR-DEP-5` refusals and split | Stay `reports a split instead of failing the committed close (DR8)`, `reports an unwired completion client without inventing a refusal`, `sends no completion call for a refused close`, plus the completion-client mapping cases in `src/reservationsClient.test.ts` (envelope code, unreadable 5xx, abort, bounded wait, `200` without `reservationRef`); desk `reports a booking completion that could not be recorded without claiming it` (`DR13`) | Local: stay 31/31, StayView 71/71; the refused-close paths keep the #588/#600/#601 assertions unchanged |
| Contract and no-change gates | `contracts/http/CheckOutReservation.json` (new), `contracts/http/CheckOut.json` 1.0 -> 1.1, `script/contract-check.sh`, `script/openapi-route-check.sh`, `script/catalogue-coverage-check.sh`, `script/markdown-link-check.sh` | Local: all four scripts PASS; no event-schema, schema, or migration change |

### 1.16 Arrival room reassignment and stale-hold release (#647; merge pending)

| Cell | Guard (test location + case) | Pass evidence |
|---|---|---|
| `AC-REA-1` / `FR-REA-1` switch after preload and arrival compensation | `app/src/views/StayView.test.ts` `RR1` (preload assigns nothing; the switched room is the room assigned, with `stayLink` equal to the generated stay id), `RR2`/`RR3` (a definitive booking-read or stay-write refusal runs one `ReleaseRoom` `vacant-inspected`), `RR4` (a reservation-link failure after the stay landed releases nothing), `RR5` (the full unreadable matrix — offline throw, 5xx envelope, and non-envelope reply at the assignment, the booking read, and the stay write — releases nothing, with same-fixture positive controls that a definitive refusal on the same step does release, and a `408`/non-envelope `4xx` read as unreadable), `RR6` (a failed compensation is named; a not-occupied answer reads as already free) | Implementation PR local: `app-build` suite green (`vitest` 554/554 at this head; `qa-lead` re-pins the count at the merged head); isolated lab (`docs/testing/evidence/647/README.md`) replayed the move and release through the public contract |
| `AC-REA-2` / `FR-REA-2` reassign and release the vacated room | `StayView.test.ts` `RR7` (assign -> move -> release order, receipt names both rooms and the time), `app/e2e/stay.spec.ts` switch-after-commit scenario (`RR11`: stay in house in 102, 101 `vacant-dirty`, board and Rooms map show only 102) | Local unit suite green; lab: `ReleaseRoom` 101 `occupied -> vacant-dirty`, only 102 occupied afterwards; browser scenario runs in CI `browser-e2e` |
| `AC-REA-3` / `FR-REA-3` no room occupied by an aborted attempt | `StayView.test.ts` `RR9` (lead refusal writes nothing; a stay-side refusal compensates the target once; a failed release after the move rolls nothing back; unreadable outcome names both rooms; double-click assigns once), `RR6` (stuck target sentence) | Local unit suite green; the compensation uses the existing occupied-only `ReleaseRoom` guard unchanged |
| `AC-REA-4` / `FR-REA-4` mid-stay move on the same path | `StayView.test.ts` `RR8` (the release follows the echo's `fromRoomId`, not the panel's stale row), the same `RR7` call-order guard; `app/src/stay-restyle.test.ts` re-pins the one decided card (`RR10`) | Local suites green; service move pins unchanged (`services/stay/src/server.test.ts`) |
| `AC-REA-5` / `FR-REA-5` recorded, visible, and guarded | `RR7`/`RR8` receipts, `RR10` retired-pin re-pin, `RR11` browser switch scenarios, `app/e2e/design-facts.ts` `DECIDED_CONTENT` records the additive card (`RR12`), `messages/en.json`/`messages/vi.json` carry the 20 keys (`RR13`, `script/catalogue-coverage-check.sh` PASS) | Local: catalogue coverage PASS (778 keys, both locales, 8 mirrors byte-identical); `app` lint/build green |
| Contract and no-change gates | `contracts/http/AssignRoom.json`, `MoveRoom.json`, `ReleaseRoom.json`, `contracts/errors/envelope.json` unchanged; `script/contract-check.sh`, `script/openapi-route-check.sh`, `script/markdown-link-check.sh` | Re-run only: no operation, field, error code, event, schema, or migration change (LLD 23.7) |

### 1.17 Booking management desk view (#648; merge pending)

| Cell | Guard (test location + case) | Pass evidence |
|---|---|---|
| `AC-BMV-1` / `FR-BMV-1` entry and read-only surface | `app/src/App.test.ts` nine-tab list with `Bookings` between `Book` and `Stay`; `app/src/shell-restyle.test.ts` `EN_NAV`/`VI_NAV`; `app/src/i18n/locale-switch.test.ts` both locales; `app/src/router.test.ts` the `bookings` route and `desk.shell.doc_title_bookings`; `app/src/shell-titles.test.ts` the served title; `BookingsView.test.ts` `BM1` (title and intro) and `BM2` (call set, no write control) | Implementation PR local: `vitest` 588/588 (27 in the new register suite, 4 in the new `app/src/bookings-restyle.test.ts` design pin), `app` lint/build green; 1200px nine-tab measurement in both locales recorded in `docs/testing/evidence/648/measurements.json` |
| `AC-BMV-2` / `FR-BMV-2` rows, order, cap | `BM5` (every cell from the five reads, one `GetReservation` per capped row, no `GetGuest`), `BM6` (assigned room only for an in-house stay both reads agree on, `—` otherwise), `BM7` (sort by arrival then reference, 51 bookings render 50 and the 51st is never read, and the apply's total read count is pinned at 54 — one calendar, one room-type list, the two in-house pair calls, 50 row reads), `BM8` (all five states plus the unknown fallback, inactive rows muted) | Local suite green; `app/e2e/bookings.spec.ts` reads a created booking back with guest, type, dates, nights, and total in CI `browser-e2e` |
| `AC-BMV-3` / `FR-BMV-3` inclusive night filter | `BM3` (default range = business date through six nights, `dateFrom` = first night, `dateTo` = last night + 1 day, both boundaries: a booking staying the last night is listed and one departing on the first night is not), `BM4` (inverted range sends nothing; one read per apply; fields and action disabled in flight; selection and detail cleared) | Local suite green; the contract rule it maps onto is `services/reservations/internal/store/store.go` `overlaps`, unchanged |
| `AC-BMV-4` / `FR-BMV-4` empty range | `BM9` (one muted sentence naming the applied range in `dd/mm/yyyy` — the range the list was read for, never the pickers' live values — no invented row, filter still reads again; a picker edit or a refused inverted apply leaves the sentence on the range it last read) | Local suite green; browser half: `app/e2e/bookings.spec.ts` far-future range |
| `AC-BMV-5` / `FR-BMV-5` read-back detail | `BM12` (fresh `GetReservation` on selection, every read-back field including the recorded discount, no action in the card, second selection replaces, new range clears, no card before a selection, the failure names the booking with a retry and keeps the list, and a read-back with no total reads the unreadable wording instead of `0 đ`) | Local suite green; browser half: `app/e2e/bookings.spec.ts` opens the row and reads the same booking back |
| `AC-BMV-6` / `FR-BMV-6` failure classes | `BM10` (offline, `5xx` envelope, and non-envelope list failures render one plain sentence plus a retry that re-runs the same range; a `401` rethrows to the gate; no code or stack trace), `BM11` (a failed row keeps its calendar cells, reads `could not read` in guest and total, and is counted; a failed room-type, in-house, or occupied read names its column, and a successful room-type read that lacks a row's id names that column too; neither partial class carries a retry; an empty in-house read is not a partial row) | Local suite green; browser half: route interception in `app/e2e/bookings.spec.ts` |
| `AC-BMV-7` / `FR-BMV-7` read-only, catalogue, design facts, owner review | `BM2` (only the five reads, no write affordance, no edit link), `BM15` (the 41 keys in both catalogues with matching placeholders; `script/catalogue-coverage-check.sh` PASS), `BM14` (`app/e2e/design-facts.ts` `NAV_TAB_ALLOWANCES` second entry, gate green in `browser-e2e`/`dom-diff`), `BM-E1` (`docs/testing/evidence/648/README.md`) | Local: catalogue check PASS, 819 keys in both locales, eight mirrors byte-identical; design facts run in CI; owner acceptance recorded in the [screen/gap note on #648](https://github.com/MingChen1501/hotel-mgmt/issues/648#issuecomment-6809532757) |
| Contract and no-change gates | `contracts/http/{QueryCalendar,GetReservation,ListRoomTypes,ListArrivalsDepartures,ListRoomsByState}.json` unchanged; `script/contract-check.sh`, `script/openapi-route-check.sh`, `script/markdown-link-check.sh`, `script/harness-conventions-check.sh` | Re-run only: no operation, field, error code, event, schema, or migration change (LLD 24.7) |

### 1.18 Server-side reservation availability (#631; merge pending)

| Cell | Guard (test location + case) | Pass evidence |
|---|---|---|
| `AC-OVB-1` / `FR-OVB-1` recorded capacity is the ceiling | Reservations `store_test.go` `TestDerivedCeilingInflatedRequestBuysNoUnit` (`O1`), `TestPairedBookingExactlyOneWins`, `TestDerivedCeilingRefusesInflatedModifyIntoHeldCapacity` (`O4`), `TestCountedStatesStayConfirmedAndCheckedIn` (`O10`); `handler_availability_test.go` `TestInflatedSellableUnitsCannotOverbook` (`O2`), `TestAdvisorySellableUnitsCannotRefuseOrMalform` (`O3`), `TestInflatedModifyRefusedKeepsReservation` (`O4`) | Local: `cd services/reservations && go build ./... && go test ./... && go vet ./... && gofmt -l .` green; lab pair 1 (`docs/testing/evidence/631/README.md`): before `200` overbook, after `409 CONFLICT` |
| `AC-OVB-2` / `FR-OVB-3` / `BR-48` unreadable capacity fails closed | `availability/client_test.go` `TestCeilingFailsClosedWhenRoomsUnreachable`, `TestCeilingFailsClosedOnTimeout`, `TestCeilingFailsClosedOnServerError`, `TestCeilingFailsClosedOnUnreadableReply`, `TestCeilingSurfacesProviderRefusalUnchanged`, `TestCeilingFailsClosedOnUnparseableRefusal` (`O6`, `O7`); `service_test.go` `TestCreateNilAvailabilityHookFailsClosed`, `TestUnreadableCapacityWritesNothing`; `handler_availability_test.go` `TestUnwiredCapacityRefusesBooking`, `TestZeroCapacityIsSoldOutNotAnOutage` (`O5`), `TestUnknownRoomTypeSurfacesNotFound` (the 4xx pass-through answers the contract's 404 on create and modify) | Local suites green; lab pair 2: before `200` with Rooms down, after `503 UPSTREAM_UNAVAILABLE` naming rooms and `CheckRoomTypeSellability` |
| `AC-OVB-3` / `FR-OVB-4` / `BR-49` atomic guard and replay | `store_test.go` `TestPairedBookingExactlyOneWins`, `TestPairedModifyExactlyOneWins`, `TestReplayWithDerivedCeilingConsumesNoSecondUnit` (`O8`, `O9`); `postgres_test.go` `TestPostgresPairedBookingExactlyOneWins`, `TestPostgresDerivedCeilingParity` (`O11`) | Local: memory suite green; Postgres parity run against a throwaway `postgres:16` container with the module migrations applied — all `TestPostgres*` cases pass, including `TestPostgresDerivedCeilingParity` |
| `FR-OVB-2` / `BR-47` modification decided on the same ceiling | `store_test.go` `TestDerivedCeilingRefusesInflatedModifyIntoHeldCapacity`; `service_test.go` `TestCapacityReadUsesEffectiveModifyValues` (the read uses the effective type and dates); release pins `TestCancelKeepsReasonAndReleases`, `TestMarkNoShowReleasesAndKeepsHistory`, `TestCompletedBookingReleasesAvailability`, keep pin `TestCheckedInBookingStillConsumesAvailability` | Local suites green; no change-history row or event on a refused modification |
| Contract and LC gate | `contracts/http/CreateReservation.json` 1.1 -> 1.2 and `contracts/http/ModifyReservation.json` 1.0 -> 1.1 (optional advisory `sellableUnits`, new `NOT_FOUND` 404 row for an unknown room type, new `UPSTREAM_UNAVAILABLE` 503 row), the `contracts/openapi.yaml` desk-loop entry plus its byte-identical `frontend/docs/openapi.yaml` mirror, the new `CreateReservation-advisory-sellable-units.json` fixture, and the derived-ceiling expectation recorded in `CheckRoomTypeSellability-consumed.json` (`O13`; the gate parses fixtures and checks the operation name, it asserts no payload value) | Local: `script/contract-check.sh` and `script/openapi-route-check.sh` PASS; envelope enum and `statusMapping` unchanged since #627 (`contracts/errors/envelope.json:9`, `:27`) |
| Desk and no-change gates | `O12` desk pins unchanged (`app/src/views/BookView.test.ts:556`, `:770`, `:919`, `:1093`, `:1158`, `app/e2e/book.spec.ts:51`, `:102`, `script/e2e-desk-loop.sh:299`, `:332`); no schema, table, migration, event, catalogue-key, or MVP-row change | No desk file in the diff; `app-build`, `browser-e2e`, and `e2e-single-host` run unchanged in CI; MVP coverage stays 57/57 |

### 1.19 Folio writes verify the stay (#634; merge pending)

| Cell | Guard (test location + case) | Pass evidence |
|---|---|---|
| `AC-FWV-1` / `FR-FWV-1` / `BR-50` unknown stay writes nothing | Billing `BillingServiceTest` `fw2UnknownStayRefuses…` (`FW2`: post charge, keyed post charge, payment, approval, repeat) and `fw1VerificationPrecedes…` (`FW1`: charge, keyed charge, payment, approval) — `NOT_FOUND` and `verifyNoInteractions(repo)`, with and without an idempotency key; `fw9UnknownStayRendersNotFoundNamingTheStay` (`FW9`) | Local `mvn verify` green; lab (`docs/testing/evidence/634/README.md`): before `200` orphan folio, after `404 NOT_FOUND` and `folios/charges/payments/outbox = 0`; loop `FW13` confirms `0` `billing.folios` rows for an unknown id |
| `AC-FWV-2` / `FR-FWV-2` / `BR-51` closed stay refuses every write | `fw3ClosedStayRefuses…` (`FW3`: no folio, existing folio kept unchanged, payment, approval, retry-after-close); `fw9ClosedStayRendersStateIllegalNamingTheState` (`FW9`) | Local suite green; lab: after `422 STATE_ILLEGAL`, existing rows unchanged; loop `FW13` reads the unchanged `billing.folios` / `folio_charge_lines` / `folio_payment_lines` counts |
| `AC-FWV-3` / `FR-FWV-3` unreadable Stay fails closed | `fw4UnreadableStayRefuses…` (`FW4`: charge, payment, approval, folio-less read, retry-commits-once); `StayClientTest` `fw5…` (`FW5`: correct-id `404`, wrong-id `404`, `422`, `401` pass-through, `5xx`, malformed body, timeout, refused connection, unwired client); `StayClientWiringTest` `fw5TheConfiguredConstructorWiresTheClient`; `fw9…` (`FW9`) | Local suite green; lab: with the stub stopped, `503 UPSTREAM_UNAVAILABLE` and no row written |
| `AC-FWV-4` / `FR-FWV-4` fresh check-in keeps its folio | `fw6FreshCheckInStillCreatesItsFolioOnTheFirstRead` (`FW6`), `fw6VerifiedStayWritesCommitWithTheirLineBalanceAndEvent` (`FW6`) | Lab: `GetFolioBalance` created the folio at zero, then the charge committed |
| `AC-FWV-5` / `FR-FWV-5` departed-stay reads and print | `fw7ExistingFolioReadsInEveryStayStateWithoutCallingStay`, `fw7ClosedStayWithNoFolioRefusesTheReadAndCreatesNothing`, `fw7InvoiceAndReceiptStillMatchTheStoredRows` (`FW7`); desk `app/src/views/FolioView.test.ts` refusal mappings | Local suite green; lab: second balance read of an existing folio made no Stay call |
| `AC-FWV-7` / `FR-FWV-5` bounded call path | `fw8VerificationRunsOutsideTheTransactionalWriter` (`FW8`) — `InOrder` verify → `ensureFolio`, reflection pins the `FolioWriter` transaction boundary and that the writer carries no client dependency; `FW13` in `script/e2e-desk-loop.sh` | Local suite green; loop green |
| Contract and no-change gates | `contracts/http/{GetFolioBalance,PostCharge,RecordPayment,RecordOpenBalanceApproval}.json` 1.0 -> 1.1 (three new error rows each); `contracts/errors/envelope.json` unchanged (`UPSTREAM_UNAVAILABLE` and 503 registered by #627) | `script/contract-check.sh`, `script/openapi-route-check.sh`, `script/catalogue-coverage-check.sh`, `script/markdown-link-check.sh` PASS |
| Desk copy and no-change gates | Three `desk.folio.*` keys in both catalogues plus every en mirror; `app/src/views/FolioView.vue` maps the three refusal codes through them | `app/src/views/FolioView.test.ts` 41 tests green; catalogue check PASS; no schema, migration, operation, request/response field, or event change |

## 2. L2 NFR verification (numeric targets)

- NFR-PERF-1/2: sections 3–4 (measured numbers with environment labels; bounds asserted only on the 2*4*50 reference host).
- NFR-SEC-1: role-matrix checks — 100% of out-of-role attempts refused (section 1.12). NFR-SEC-2: lockout after 5 consecutive failures, sign-out ends the session (section 1.12); 15-minute idle expiry unchanged in both stores.
- NFR-AUD-1: sampled-change checks — 100% of sampled changes carry an unaltered actor and timestamp (sections 1.2, 1.12).
- NFR-RET-1: purge floor — 24 months minimum retrievable, 0 records removed from within the floor (section 1.7).
- NFR-TZ-1: 100% of sampled records carry a UTC offset and render on the correct local date (section 1.2).
- NFR-I18N-1: 100% of user-visible strings from the catalogue, locale formatting, no behaviour on English wording (section 1.14).
- NFR-AVL-1: full desk flow with no outside connectivity (section 1.7).

## 3. NFR-PERF-1 — timed desk checks (CI variant)

Carried over from the #182 report (PR #194, CI run 40071918989, job `e2e-single-host` 120807026129):

- Method: `script/e2e-perf-check.sh` runs after the installer in the `e2e-single-host` job. Seed: 50 PERF rooms, PERF rate plan, one quoted total, 47 pre-booked units + 1 setup stay + 2 timed check-ins (full 50-unit book for tonight), 5 signed-in staff with tokens rotated across the timed calls. Each named view/action timed with nanosecond clocks; bounds (2 s views, 3 s actions) asserted only with `REFERENCE_HOST=1`.
- Environment: `nproc=2 mem=8127864kB disk=10687MiB-avail label=ci-e2e-variant referenceHost=0` (GitHub-hosted runner, not the 2*4*50 reference host — variant per the test strategy, never compared against single-host bounds).

Named views (bound 2000 ms on the reference host only):

| Operation | Measured (ms, 3 reps) |
|---|---|
| QueryCalendar (full-book range) | 34, 34, 34 |
| CheckSellableCount (50 units) | 33, 33, 33 |
| ListArrivalsDepartures (tonight) | 35, 35, 34 |
| GetFolioBalance (open folio) | 53, 48, 38 |

Named actions (bound 3000 ms on the reference host only):

| Operation | Measured (ms) |
|---|---|
| CheckIn (2 reps, fresh booking + room each) | 50, 36 |
| PostCharge (3 reps, folio with balance) | 39, 39, 42 |
| RecordPayment (2 reps, cash) | 43, 41 |
| CheckOut (2 reps, settled folios) | 43, 35 |

No bound was asserted on this run (`referenceHost=0`); the numbers are recorded as the CI variant. Bound assertion on the 2*4*50 reference host is deferred to the owner POC-demo environment.

## 4. NFR-PERF-2 — standard reports on two years of 50-room data (CI variant)

Carried over from the #182 report (PR #194, CI run 40071918989, job `perf-reporting-variant` 120807003314):

- Method: `TestPerfTwoYearReportsRecordTimings` generates two years of 50-room operating data as domain events (731 days, 2024-01-01 to 2025-12-31, 126,100 events: availability baselines, reservations, stay check-ins/check-outs, room/extra charges, payments, plus 50 room-state seeds so the housekeeping report scans a realistic 50-room floor), folds them through the real `Rebuild` path, and times each standard report over the full window. Scale-correctness is asserted (row counts, spot occupancy, revenue totals, daily-sheet groups, and the housekeeping room set agree with the generated source rows); the 5 s bound is asserted only with `REFERENCE_HOST=1`.
- Note: the reporting service rebuilds its in-memory read model through the live outbox syncer added in #825 (`services/reporting/internal/outbox/sync.go`): when `DATABASE_URL` is set, the syncer polls the owning modules' outbox tables and calls `store.Rebuild`, and without it the service boots empty. This performance run populates the read model directly via `Rebuild` (the same code path the #825 syncer uses) rather than SQL-seeding the `rpt_*` tables. The measured object is exactly what NFR-PERF-2 bounds: the standard-report read path over two years of 50-room data.
- Environment: `label=ci-e2e-variant go=go1.24.13 cpus=2 mem=8128876kB disk=13335MiB-avail` (GitHub-hosted runner — variant, never compared against single-host bounds).

| Report | Measured | Window |
|---|---|---|
| Rebuild (126,050 events, for context) | 71 ms | — |
| OccupancyReport | 505 ms | 731 days × 1 type (731 rows) |
| RevenueSummary | 0 ms | 731 days (731 rows) |
| DailySheet | 5 ms | spot business date |
| HousekeepingReport | 0 ms local run (`label=ci-e2e-variant go=go1.24.7 cpus=8`; CI variant refreshes on the #221 PR run) | 50-room floor (30 rooms needing work) |

## 5. L3 overbooking concurrency

- NFR-CON-1: `TestPairedBookingExactlyOneWins` (PR #112 slice) + modify-path `TestPairedModifyExactlyOneWins` (PR #159 slice) — paired simultaneous attempts, 0 double-bookings, exactly one succeeds with `CONFLICT` naming type+dates (sections 1.1, 1.9).
- NFR-CON-2: paired `AssignRoom` winner test (rooms server + pgstore, PR #112 slice) + paired `CheckOut` winner test with conditional in-house `UPDATE` in `PostgresStayStore` (PR #150 slice) — 0 double assignments, exactly one takes the room / closes the stay (sections 1.1, 1.3).

## 6. L4 install, backup, and restore drills

- Skeleton E2E proof (PR #118, CI run 39903179394, job `e2e-single-host`, 2026-10-23): fresh compose bring-up with `nginx -t` proxy-config gate, preflight gate, then `script/e2e-desk-loop.sh` end to end — all 8 modules answered through the proxy, owner sign-in returned a session token, room type sellable (1 unit, 2026-11-22 to 2026-11-24), quoted total 240000 minor units for 2 nights, booked reservation RSV-8WFQX497 confirmed, GetReservation + QueryCalendar verified, backup succeeded (hotel-20261023-050108-e2e.sql, 38982 bytes, read-back verified), restore drill SUCCEEDED in 1 s (RTO budget 4 h; 26 user tables, 1 hotel profile row), booking still confirmed after the drill, whole loop elapsed 158 s.
- NFR-DEP-1 install drill: per-hotel config applied reproducibly on a fresh install (section 1.8).
- NFR-BKP-1/2 drills: daily full backup + restore from the latest verified copy (RPO 24 h schedule target; RTO at most 4 h with elapsed time printed); desk backup-report surface (section 1.7).
- FR-ADM-5 drill: arrivals, in-house stay, day-close totals, and config rows survive restore (sections 1.2, 1.7).

## 7. L5 per-hotel configuration matrix + LC contract guards

- L5: each L5-tagged row names the two-setup matrix in its guard cell (FR-RES-3/6 reason lists and no-show rules, FR-RTE-3/4 named discounts and restriction types, FR-ADM-1/4 hotel identity/times, FR-BIL-5/7 tax rules and approval setups, FR-CUS-1/2/3 mandatory fields, wording, charge items). Mechanism evidence: `script/validate-hotel-config.sh` (fails closed on defaults), `script/apply-hotel-config.sh` (idempotent save + read-back verification), e2e hotel-values-in-effect asserts (section 1.8). Fixed MVP behaviour (section 3.2) is re-confirmed by the same suites — no slice unlocks what the MVP fixes.
- LC: every slice touching a module seam passes the per-module contract-check stage against `docs/technical/api-spec.md` [section 2](../technical/api-spec.md). Evidence: `contract-check` is `success` on all 22 merge commits in section 0; all 81 fixture files referenced by the matrix guard cells exist in the tree (verified by filename inventory at report time); `script/contract-check.sh` PASSED locally on the #191 and #192 slices (PR #200, PR #202 bodies).

## 8. Follow-up closure map

| Follow-up | Landed in | Merged | Matrix cell |
|---|---|---|---|
| #189 `ProduceConfirmation` op | PR #198 | 2026-10-24 (`e9b6de4c`) | FR-GST-4 filled |
| #190 tax derivation | PR #199 | 2026-10-24 (`da15d819`) | FR-BIL-5 filled |
| #191 housekeeping read model + read op | PR #200 | 2026-10-24 (`3cf46eb2`) | FR-RPT-4 filled |
| #192 message catalogue | PR #202 | 2026-10-24 (`68176cad`) | NFR-I18N-1 filled |
| #201 remaining catalogue surfaces | PR #207 | 2026-10-24 (`e5d56d60`) | NFR-I18N-1 extended (rates/reporting/rooms/stay/guests + `script/` wording) |

### 8.1 Post-#214 guard extensions (matrix-only, no new gaps)

Slices merged after #207 that extended already-filled matrix cells
(all recorded in the `traceability-matrix.md` guard cells; the
57/57 count stands, and the per-slice sections above stay the
consolidation of record for their own slices):

| Follow-up | Landed in | Matrix cell extended |
|---|---|---|
| #216 HousekeepingReport PERF timing (issue #216) | PR #221 (timed in the same harness; the section 4 row above carries the refreshed number) | NFR-PERF-2 harness |
| #256 stable room UUID in inventory rows and the assignment echo | PR #257 | FR-RMS-1, FR-RMS-4 |
| #284 self-service secret rotation | PR #315 | FR-ADM-2 |
| #321/#322 book-confirm payload (guest name + searched sellable count) | PRs #327/#328 | FR-RES-1, FR-CUS-1 |
| #323 ProduceConfirmation end-to-end wiring | PR #329 | FR-GST-4 |
| #330/#332 IDENTITY_LOCKED contract naming + #325 locked-specific sign-in message | PRs #325/#330/#332 | NFR-SEC-2 |
| #627 backend-fault vocabulary (`INTERNAL_ERROR` on the 5xx path, three tokens registered, four maps aligned) | PR #704 | `traceability-matrix.md` section 21 — guards `ERR1`–`ERR9` plus evidence rule `ERR-E1`; MVP count stands at 57/57 |
| #630 request-body ceiling and finite server timeouts (all eight backend services) | PR #713 | `traceability-matrix.md` section 22 — guards `BND1`–`BND28` plus evidence rule `BND-E1` (`docs/testing/evidence/630/README.md`); MVP count stands at 57/57 |
| #631 server-side reservation availability (Reservations -> Rooms capacity read) | implementation PR (merge pending) | `traceability-matrix.md` section 18 — guards `O1`–`O13` plus evidence rule `OR-1` (`docs/testing/evidence/631/README.md`); MVP count stands at 57/57 |
| #635 money amount bounds (whole-number and ceiling refusals on Billing's money adapters) | implementation PR (merge pending) | `traceability-matrix.md` section 23 — guards `AMT1`–`AMT20` plus evidence rule `AMT-E1` (`docs/testing/evidence/635/README.md`); MVP count stands at 57/57 |
| #641 report date-range cap (730-night span refusal on Reporting's occupancy and revenue reads) | PR #727 | `traceability-matrix.md` section 24 — guards `RPT1`–`RPT14` plus evidence rule `RPT-E1` (`docs/testing/evidence/641/README.md`); MVP count stands at 57/57 |
| #642 failed-rebuild consistency (Reporting rebuilds into a private candidate and swaps it in only after every event projects, so an aborted rebuild publishes nothing and the last good read model keeps being served) | PR #755 | `traceability-matrix.md` section 28 — guards `RB1`–`RB12` plus evidence rule `RB-E1` (`docs/testing/evidence/642/README.md`); MVP count stands at 57/57 |
| #636 room state sellability (Rooms counts a room as sellable only when no block covers the range and its recorded state is neither `out-of-order` nor `occupied`, in both the aggregate and the single-room reply, while blocks and the reservation ceiling stay unchanged) | implementation PR (merge pending) | `traceability-matrix.md` section 29 — guards `SL1`–`SL12` plus evidence rule `SL-E1` (`docs/testing/evidence/636/README.md`); MVP count stands at 57/57 |
| #640 guest identity ambiguity and payload bounds (counted name lookup, declared `contact`/`preferences` shape and `notes` length, calendar-valid confirmation dates) | implementation PR (merge pending) | `guest-identity-test-traceability.md` — guards `GID1`–`GID14` plus evidence rule `GID-E1` (`docs/testing/evidence/640/README.md`); MVP count stands at 57/57 |
| #639 Admin authenticate-before-parse and config-shape refusal (the session check precedes the body read on every operation except `SignIn`; the BR-64 per-key table refuses a malformed `UpdateHotelConfig` value naming the key with nothing written) | implementation PR (merge pending) | `admin-auth-config-test-traceability.md` — guards `CFG1`–`CFG24` plus evidence rule `CFG-E1` (`docs/testing/evidence/639/README.md`); MVP count stands at 57/57 |
| #643 session-derived audit actor (every audited write records the authenticated session — the resolved `signinIdentity` in Admin, the presented token elsewhere — and a disagreeing request `actor`/`updatedBy` is demoted to the additive `requestActor` annotation without a refusal or a shape change) | implementation PR (merge pending) | `audit-actor-test-traceability.md` — guards `SEC1`–`SEC36` plus evidence rule `SEC-E1` (`docs/testing/evidence/643/README.md`); MVP count stands at 57/57 |
| #632 server-side reservation price basis (Reservations re-derives the frozen total and applied discount name from the Rates quote on Create and Modify; a disagreeing assertion is refused `PRICE_CHANGED` 409, an unreadable Pricing is refused `UPSTREAM_UNAVAILABLE` 503, and a booking that already exists is returned without a second quote) | implementation PR (merge pending) | `price-authority-test-traceability.md` — guards `PA1`–`PA14` plus evidence rule `PA-E1` (`docs/testing/evidence/632/README.md`); MVP count stands at 57/57 |
| #633 fail-closed Rates restriction and availability input (a present `closedToArrival` must be a JSON boolean, a restriction needs a priced UUID room type, `CheckSellableCount` answers the plan `defaultUnits` else `0` with the request `totalUnits` inert, an overflowing quote is refused `STATE_ILLEGAL` `total_overflow` with no total or nights, and rate-plan `name`/`description` are bounded at 64/2 000 code points with non-strings refused) | implementation PR (merge pending) | `rates-input-refusal-test-traceability.md` — guard registry `RTE1`–`RTE14` plus evidence rule `RTE-E1` (before/after pairs in `docs/testing/evidence/633/README.md`); `traceability-matrix.md` section 30; MVP count stands at 57/57 |
| #637 room capacity validation (both inventory writes accept a present `capacity` only as a whole number of at least 1 in both stores, before any write; every other present value is refused `VALIDATION_FAILED` naming `capacity` with nothing written and no `room-upserted` event, and the onboarding wizard matches the floor in both locales) | implementation PR (merge pending) | `capacity-validation-test-traceability.md` — guard registry `CAP1`–`CAP10` plus evidence rule `CAP-E1` (before/after pairs in `docs/testing/evidence/637/README.md`); `traceability-matrix.md` section 31; MVP count stands at 57/57 |
| #638 Admin fail-closed boot (the service resolves `ADMIN_TOKEN_KEY` and `ADMIN_BOOT_SECRET` at the top of `main` and exits `1` before the store, a migration, the owner seed, or the port when either is missing, empty, or one of the five published defaults outside the `ADMIN_DEV_MODE=1` switch; the switch is the only path back to the dev fallbacks and logs one warning; the bundle supplies no Admin-secret fallback and both production gates refuse the switch) | implementation PR (merge pending) | `admin-fail-closed-boot-test-traceability.md` — guards `BOOT1`–`BOOT5` plus evidence rule `BOOT-E1` (before/after pairs in `docs/testing/evidence/638/README.md`); `traceability-matrix.md` section 32; MVP count stands at 57/57 |
| #767 failed rate-plan write (Rates `Postgres.UpsertRatePlan` returns `nil, storeFailure()` when the plan driver write fails instead of the request-shaped plan, so `POST /v1/rates/UpsertRatePlan` answers the 500 store-failure envelope, nothing is stored, no `rate-plan-changed` row is emitted, no phantom plan is readable, priceable, or quotable, and the same request retries into the ordinary upsert; the healthy create/update row values, event, and `200` body are unchanged) | implementation PR (merge pending) | `plan-upsert-failure-test-traceability.md` — guards `PLN-1`–`PLN-9` plus evidence rule `PLN-E1` (before/after pairs, the `TEST_PG_URL` parity run, and the `PLN-8` desk cases in `docs/testing/evidence/767/README.md`); `traceability-matrix.md` section 33; MVP count stands at 57/57 |
| #773 ReleaseRoom release targets (both stores accept exactly `vacant-dirty` and `vacant-inspected`, an absent `toState` still defaults to `vacant-dirty`, every other present value answers `400 VALIDATION_FAILED` with `details.toState` and nothing written, the room's own `NOT_FOUND`/`STATE_ILLEGAL` answers keep precedence, and the #647 compensating `occupied -> vacant-inspected` release stays outside `ALLOWED_TRANSITIONS`) | implementation PR (merge pending) | `release-target-test-traceability.md` — guards `REL-1`–`REL-14` plus evidence rule `REL-E1` (before/after pairs, the both-store nothing-written proofs, and the `TEST_PG_URL` parity run in `docs/testing/evidence/773/README.md`); `traceability-matrix.md` section 34; MVP count stands at 57/57 |
| #774 Room and room-type features bound (a present `features` on `UpsertRoom` or `UpsertRoomType` is one plain object of at most 16 own string keys (1–64 UTF-16 code units) with string (≤256 code units), finite-number, or boolean values, every other present value answers `400 VALIDATION_FAILED` with `details.field: "features"` and nothing written and no `room-upserted` event in both stores, an omitted `features` keeps create-`{}`/update-keeps meaning, and objects already stored outside the bound keep reading unchanged with no migration, `CHECK`, backfill, or read-time re-validation) | implementation PR (merge pending) | `features-bounds-test-traceability.md` — guards `G-FEA-1`–`G-FEA-12` plus evidence rule `FEA-E1` (before/after pairs, the both-store nothing-written proofs, the legacy-object read proof, and the `TEST_PG_URL` parity run in `docs/testing/evidence/774/README.md`); `traceability-matrix.md` section 35; MVP count stands at 57/57 |
| #807 Admin Postgres parity suite (the last-owner case reaches the last-owner guard through a second owner as the caller, both stores report a profile-column config write as `config.updated` with the caller as actor, the suite is green with `TEST_PG_URL` and zero skipped cases, and `admin` is back in the `postgres-parity` matrix) | implementation PR (merge pending) | `admin-auth-config-test-traceability.md` (`CFG18` parity) and `audit-actor-test-traceability.md` (`SEC28`); evidence record in `docs/testing/evidence/807/README.md` (the recorded master failure, both green suite runs, and the workflow hold-out removal); MVP count stands at 57/57 |

## 9. Open gaps and reproduce pointers

- G1 (closed by #216): `HousekeepingReport` was untimed in the PERF-2 harness — the #191 slice landed the read op but `services/reporting/internal/service/perf_test.go:10` still deferred the timing. The #216 slice times it in the same harness (50 room-state seeds, same `timed` helper and `REFERENCE_HOST=1` 5 s bound, scale-correctness asserted) and fills the section 4 row above.
- No other gaps: 57/57 cells filled with passing guards; strategy and index reconciled by this change (matrix footer corrected to the verified live total 57; `test-plan.md` / `test-cases.md` / `test-data.md` stub promises dropped from the strategy and index per the #214 DROP decision; test-report index row flipped to active).
- Reproduce: NFR-PERF-1 — bring up the lab per `docs/devops/deployment.md` (or `script/install.sh`), then run `script/e2e-perf-check.sh --base-url http://127.0.0.1`; on a 2*4*50 reference host add `REFERENCE_HOST=1`, otherwise the run records a `ci-e2e-variant`-labelled run (override with `PERF_ENV_LABEL`). NFR-PERF-2 — `go test -v -run TestPerfTwoYearReportsRecordTimings ./internal/service/` from `services/reporting` (add `REFERENCE_HOST=1` on the reference host to assert the 5 s bound). Catalogue — `bash script/catalogue-coverage-check.sh` (also runs in the always-run CI `ci` job).

<!-- ao-role: dev -->
Role: dev · AO session hotel-mgmt-1009
