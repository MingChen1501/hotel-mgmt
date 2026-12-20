# Desk UI 100% board parity test traceability (Refs #830)

Status: active. Testing spec for the T2 desk UI board-parity
change ([issue #830](https://github.com/MingChen1501/hotel-mgmt/issues/830)),
owned by `qa-lead`. It maps the ten done-conditions `AC-PAR-1`..
`AC-PAR-10` (owned by `product-owner` in
`docs/product/acceptance-criteria.md`
[section 36](../product/acceptance-criteria.md#36-desk-ui-100-board-parity-refs-830))
and the ten presentation-scoped requirements `FR-PAR-1`..`FR-PAR-10`
(owned by `business-analyst` in `docs/requirements/mvp-requirements.md`
[section 44](../requirements/mvp-requirements.md#44-desk-ui-100-board-parity-refs-830))
to their guards: the existing pins that are on disk at this spec head,
the guard registry `G-PAR-1`–`G-PAR-10` (obligations the implementation
PR creates or extends), the owner cases `PAR-C1`–`PAR-C10`, and the
evidence rule `PAR-E1`.

Companion specs: the product-owner scope, UI contract delta, catalogue
table, preserved decisions, and guard/evidence requirements in
`docs/product/desk-ui-design-rollout.md` section 6.23; the acceptance
conditions in `docs/product/acceptance-criteria.md` section 36 and the
amendment pointers on `AC-RST-1`, `AC-RST-2`, `AC-RST-4`, `AC-RST-6`,
`AC-RST-7`, and `AC-MANAGE-2`; the requirements and no-change statements
in `docs/requirements/mvp-requirements.md` section 44; the decision D-48
in `docs/project/decision-log.md`; the architecture delta and per-flow
diagrams in `docs/architecture/hld.md` section 34 and
`docs/architecture/lld.md` section 43; the living #563 audit record
(`https://github.com/MingChen1501/hotel-mgmt/issues/563#issuecomment-6722330389`)
with its evidence index `docs/testing/evidence/563/README.md`; and the
existing desk testing specs `desk-restyle-test-traceability.md`
(`AC-RST` / `FR-RST` / `NFR-RST`), `desk-ui-rollout-test-traceability.md`
(`AC-DSK` / `FR-DSK`), and `rooms-rates-management-test-traceability.md`
(`AC-MANAGE` / `FR-MGMT`, guards `M1`–`M10` and evidence rule `MR-1`).
This spec implements no screen, changes no guard, adds no catalogue key,
and moves no MVP row.

This spec is written before the implementation PR. The existing pins
below prove today's pre-parity markup and tests; every `G-PAR-*` guard
is a **pending obligation** at this head, not a passing guard. No row
marks a guard complete, and the slice is not complete until the
implementation PR merges and `qa-lead` re-pins every row with
`file:line` at the merged head (the accepted `#588` → `#599`, `#601`,
`#631`, `#633`, `#637`, `#767`, `#773`, `#774` spec-first pattern).

## 1. Scope, tier, and no-change statements

- Tier T2 confirmed by `product-owner` (D-48) and `architect` (LLD 43):
  reader-visible UI/copy/layout parity only. The change closes the eight
  app-vs-board gaps the refreshed #563 audit recorded at master
  `1195b9b`: G-MG-1 (Manage numbered `h2` section headings), G-MN-1
  (Main's separate `Chờ kiểm tra` card), G-MN-2 (Main headerless
  two-cell stay rows), G-MN-3 (Main copy `Làm mới` / `Phòng ngừng sử
  dụng`), G-OB-1 (Onboarding `Thiết lập khách sạn` setup header),
  G-RM-1 (Rooms bare chip labels), G-ST-2 (Stay conditional check-in
  status line), and G-AD-2 (Admin curated three-row configuration
  summary). No product behaviour, operation, route, request/response
  field, status set, error envelope, schema, migration, stored value,
  lifecycle state, event, token, component family, or print output
  changes.
- No MVP row moves. The 57-row MVP coverage count in
  `traceability-matrix.md` stands unchanged at 57/57; this slice adds no
  MVP capability or FR wording change. `FR-PAR-1`..`FR-PAR-10` are
  presentation-scoped obligations in requirements 44.3, and no existing
  MVP row may cite this slice as its guard. The slice rows live in
  `traceability-matrix.md` section 36.
- No new NFR and no business rule: requirements 44.4 is a no-change
  statement, and `docs/requirements/business-rules.md` and
  `docs/requirements/data-dictionary.md` are untouched.
- Every recorded decision and app-required extra outside the eight
  closed gaps stands unchanged: G-ST-1 reviewer role select (#567),
  G-BK-1 app-localized Book DatePicker (#581), G-SH-4 narrow nav spacing
  (D-29 / #648), G-BM-1 / D-28 booking decisions (#648), G-SH-5 with
  `docs/design/*` read-only and untouched, the sign-in gate and account
  disclosure, the offline banner, the app-only Manage/Bookings tabs, the
  DailySheet cross-check line, the Move room card (#647 / D-27), the
  app-only five-lane room board and Main room-map section, the
  unknown-floor group and Rooms housekeeping buttons, wizard steps 2–4,
  and the recorded flow states.
- Guards are extended, never deleted or weakened: every existing
  assertion in the affected unit/component/browser suites is updated or
  extended with a `#830` note, and design-facts/DOM-diff gates stay in
  place and green with their assertions and allowlist entries pinned to
  the closed gaps. `docs/design/*` stays byte-identical.
- The data-load robustness audit (#831) is out of scope; no guard here
  asserts a loading, read-count, poll, timeout, or error-path change.
  The owner's "smooth when data renders" requirement is covered on this
  issue by the board-parity layout/copy obligations only.

## 2. Pins on disk at this spec head

Every `file:line` below was read on this branch head (the stack's
architecture commit `b8f4311`; the code tree is byte-identical to
`origin/master` `b1718bd`, because the spec stack touches only `docs/`).
They prove today's pre-parity state; the implementation PR extends or
rewrites them in place with `#830` notes, updates the asserted values,
and never deletes a case without a replacement.

| Surface | Existing pins (`file:line`) | What they prove today / what the implementation PR updates |
|---|---|---|
| Manage pre-parity layout | `app/src/views/ManageView.vue:50-57` (section A opens directly on the card `h3`), `:209-217` (section B card `h3`), `:419-427` (section C card `h3`); `app/src/views/ManageView.test.ts:279-304` (title, intro, three section hooks, both locales, card `h3` labels); `app/e2e/manage.spec.ts:64-76` (route, three section hooks, nine-tab shell); design source `docs/design/RoomsRates.dc.md` section 4 | No numbered section `h2` renders today. `G-PAR-1` adds the three `h2` headings above the groups and extends these pins; the card `h3` titles, controls, empty/no-price/refusal states, and operations stay unchanged |
| Main cards and housekeeping | `app/src/views/DeskView.vue:123-181` (one `desk-cleanup-list` mixing dirty and awaiting-inspection rows with one empty line), `:183-203` (out-of-service card); `app/src/views/DeskView.test.ts:291-335` (five cards, unify note, per-row buttons, VI copy), `:409-421` (clean transition and re-read), `:487-507` (attention lists plus DailySheet line), `:617-669` (empty states); `app/e2e/design-facts.ts:193-212` (Main heading prefix and button) | The merged clean-up list is the accepted #540 divergence D-48 supersedes. `G-PAR-2` splits it into `Phòng cần dọn`, `Chờ kiểm tra` / `Awaiting inspection`, and `Phòng ngừng sử dụng`, updates the decided heading/button prefix and DOM-diff Main notes, and keeps transitions, counts, busy/error, DailySheet, and out-of-service note green |
| Main stay rows | `app/src/views/DeskView.vue:53-119` (three DataTables with `th_guest` / `th_room_type` / `th_checkout` column headers), `app/e2e/design-facts.ts:214-239` (decided table headers and empty wording), `app/e2e/design-facts.spec.ts:183-244` (table-fact extraction tests), `:816-849` (live decided-table assertions); `app/src/views/DeskView.test.ts:239-268` (row primary/secondary values) | Three tables render table headers today. `G-PAR-3` removes the `thead`/header row so rows are plain two-cell rows with the same values and order, updates the table-fact assertions to pin the headerless two-cell shape plus empty wording, and never drops the table assertions |
| Main copy | `messages/vi.json:377`, `:383`, `:409`, `:646`, `:725` and the same lines in `messages/en.json` (`desk.today.refresh`, `desk.today.out_of_order`, `desk.board.intro`, `desk.today.empty_outoforder`, `desk.rooms.intro`); `app/src/views/DeskView.vue:23`, `:185`, `:198`, `:206`; `app/e2e/design-facts.ts:201-212` (heading prefix and `Tải lại` button) | Main currently renders `Tải lại` / `Ngưng bán` and `Hiện không có phòng ngưng bán.`. `G-PAR-4` updates the shared keys to `Làm mới`, `Phòng ngừng sử dụng`, and the aligned empty/instruction copy in both locales, and keeps Rooms/Admin refresh copy and every other screen untouched |
| Onboarding shell and wizard | `app/src/App.vue:125-228` (one signed-in `shell-nav` for every route, `:151-179` locale pill, `:187-222` account disclosure), `:534-546` (shared teal 60px header rule), `:2742-2751` (D-29 narrow band); `app/src/App.test.ts:412-428` (asserts `shell-nav` on `/onboarding`); `app/src/shell-restyle.test.ts:25-30` (nine-tab arrays), `:40-49` (narrow-band reader), `:118-133` (D-29 narrow case), `:328-341` (sign-in gate); `app/src/onboarding-restyle.test.ts:47-62` (header token and Onboarding tokens), `:64-122` (hooks and zero-extras pins); `app/e2e/design-facts.ts:299-308` (Onboarding decided content) | `/onboarding` currently renders the nine-tab shell. `G-PAR-5` adds the route-scoped slim setup header (`desk.shell.setup_header`), updates the `App.test.ts`/shell/Onboarding pins and the design-facts Onboarding header handling, keeps the locale pill/account disclosure and wizard steps 1–4, and keeps every other route's nine-tab shell and D-29 rule |
| Rooms chips and Main room map | `app/src/views/RoomsView.vue:73-100` (summary chip row), `:365-377` (`chipLabel` shared keys); `app/src/views/DeskView.vue:978-990` (`mapChipLabel` shared keys); `app/src/views/RoomsView.test.ts:197-227` (counts-match-cards invariant), `:232-261` (per-card chips/type/notes), `:608-620` (VI qualified ready chip); `app/src/rooms-restyle.test.ts:153-190` (chip-row design values); `app/e2e/design-facts.ts:240-254` (Main room-map chip labels), `app/e2e/design-facts.spec.ts:246-313` (room-map extraction fixtures/expectations), `:850-861` (live room-map diff) | Shared `desk.rooms.chip_*` keys currently carry qualified labels (`Sẵn sàng (đã kiểm tra)`, `Đang có khách`, `Phòng bẩn`, `Sạch, chờ kiểm tra`, `Ngưng bán`). `G-PAR-6` changes the keys to the bare board labels in both locales, updates every qualified fixture in these unit/design-facts pins and the DOM-diff DD-07/DD-19 notes, and preserves counts, tints, notes, actions, floor grouping, unknown-floor group, and the app-only `desk.board.lane_*` labels |
| Stay check-in status | `app/src/views/StayView.vue:90-95` (always-rendered status paragraph), `app/src/views/StayView.test.ts:421-470` (populated status text at `:440`, `:460`), `:2514-2525` (cleared status text expectation); `app/src/stay-restyle.test.ts:56-85` (hook list includes `stay-checkin-status`); `app/e2e/stay.spec.ts:96-107` (populated status in the browser flow) | The empty paragraph always renders under the check-in button. `G-PAR-7` renders it only when `checkinStatus` has non-empty text, updates the idle and cleared assertions to assert absence while keeping the populated test id, `role="status"`, and wording, and keeps check-in, arrival-pick, move-room, check-out, approval, and refusal flows green |
| Admin configuration card | `app/src/views/AdminView.vue:221-263` (three curated rows plus `otherConfigEntries` loop and raw key), `:500-511` (`checkinEntry` / `checkoutEntry` / `otherConfigEntries`), `:583-593` (`GetHotelConfig` read and entries map), `:745-756` (exposed symbols); `app/src/views/AdminView.test.ts:229-264` (raw `timezone` / `Asia/Ho_Chi_Minh` assertions at `:256-257`), `:487-516` (front-desk gate); `app/src/admin-restyle.test.ts:57-113` (hooks and logic including `otherConfigEntries` at `:107`); `app/e2e/design-facts.ts:425-439` (Admin decided content) | The card renders every live config entry under its raw key today. `G-PAR-8` keeps only Config version, Check-in time, and Check-out time in board order with existing label keys, renders `—` for an absent time, drops `otherConfigEntries` and every raw key/JSON value, updates the `AdminView`/`admin-restyle`/design-facts/DOM-diff pins, and keeps users/create/audit cards, role gate, loading/error states, and config reads/writes unchanged |
| Design-facts gate | `app/e2e/design-facts.ts:109-117` (`SCREEN_TABLE`, seven boards), `:193-255` (Main), `:299-308` (Onboarding), `:320-329` (Rooms), `:425-439` (Admin); `app/e2e/design-facts.spec.ts:159-178` (matching DOM for every screen), `:697-861` (live decided heading/input/button/table/room-map assertions) | The gate is on disk and green at the base; the implementation PR updates the decided content for the closed gaps, keeps all seven boards asserted, and never removes a screen, heading, input, button, table, or room-map check |
| DOM-diff dynamic data | `app/e2e/dom-diff.ts:115-147` (`MAIN_SCREEN_ALLOWLIST`, DD-01..DD-07), `:311-365` (`ROOMS_SCREEN_ALLOWLIST`, DD-17..DD-20), `app/e2e/dom-diff.spec.ts:317-402` (Main allowlist shape/length 22), `:665-753` (Rooms allowlist shape/length 17), `:879-905` (live per-screen allowlist selection); `docs/testing/dom-diff-allowlist.md` sections 2–3 and 5–6 | The gate and its owner-approved allowlist stay in place. `G-PAR-10` re-points/retires entries only from observed live output, updates affected notes, and never widens, blanket-exempts, or pre-approves a new exemption; any new dynamic entry goes through the section 5 approval path |
| Catalogue and mirrors | `script/catalogue-coverage-check.sh:105-123` (runtime mirrors must be byte-identical to `messages/en.json`), `messages/en.json:132-134` (existing Admin label keys), `messages/vi.json:132-134` (VI twins), `messages/en.json:377`, `:383`, `:409`, `:646`, `:725`, `:732-736`, and `messages/vi.json` at the same lines (current Main/Rooms copy) | One VI-primary catalogue with EN parity plus eight byte-identical runtime mirrors. `G-PAR-9` updates/adds only the section 6.23 keys in both locales, with matching placeholders and no hardcoded copy; the coverage check is green on the implementation PR |
| Preserved decisions and extras | G-ST-1: `app/src/views/StayView.test.ts:1680-1706`, `app/e2e/design-facts.ts:268-289` (reviewer select); G-BK-1: `app/src/views/BookView.test.ts:499-625`, `app/e2e/design-facts.ts:350-363` (picker fields/ISO); G-SH-4: `app/src/shell-restyle.test.ts:118-133`, `app/src/App.vue:2742-2751` (D-29 narrow band); G-BM-1/D-28: `app/src/views/BookingsView.test.ts:333-379`, `app/src/bookings-restyle.test.ts:26-70`, `app/e2e/design-facts.ts:510-526` (bookings allowance); sign-in gate/account/offline: `app/src/App.test.ts:17-135`, `:445-516`, `:625-634`, `app/src/shell-restyle.test.ts:328-341`; DailySheet line: `app/src/views/DeskView.test.ts:487-507`, `app/e2e/desk.spec.ts:23-48`; Move room card: `app/src/views/StayView.test.ts:358-383`, `:3067-3169`, `app/e2e/design-facts.ts:268-289`; unknown floor/actions: `app/src/views/RoomsView.test.ts:266-289`, `:495-521`; wizard steps 2–4: `app/src/views/OnboardingView.test.ts:341-399` | All stay byte-identical in behaviour and assertions; the implementation PR may add `#830` notes but must not delete, relax, or rewrite a preserved guard. The app-only five-lane board keeps its own `desk.board.lane_*` labels (separate from the shared `desk.rooms.chip_*` keys) |
| Evidence baseline | `docs/testing/evidence/563/README.md` (capture method, affected image table, living-record rule); the #563 audit comment (sections 1–9 and gap disposition table) | This spec head carries the #829 refresh at master `1195b9b`. `PAR-E1` requires the implementation PR to refresh the affected images, this README, and the #563 living record and disposition table in the same change |

Pass evidence for the existing guards at this spec head: the code tree
is byte-identical to `origin/master` `b1718bd`, where the existing
`app-build`, `browser-e2e`, `dom-diff`, `catalogue-coverage`, and
document gates are the baseline the implementation PR re-runs. This
spec PR changes documentation only, so it adds no code/guard evidence
of its own; the implementation PR supplies the fresh runs for every
`G-PAR-*` obligation and `PAR-E1`.

## 3. Guard registry G-PAR-1–G-PAR-10, owner cases PAR-C1–PAR-C10, and evidence rule PAR-E1

Naming: the guard registry uses `G-PAR-1`–`G-PAR-10` (matching the
`qa-lead` handoff in requirements 44.5) and the owner cases use
`PAR-C1`–`PAR-C10`, so neither collides with `FR-PAR-*`, `AC-PAR-*`,
`D-48`, `DD-*`, or the sibling registries (`M1`–`M10`, `D1`–`D19`,
`R1`–`R9`, `BM1`–`BM16`, `RR*`, `REL-*`). All ten guards are **pending
obligations** at this spec head: the implementation PR creates or
extends each one and `qa-lead` re-pins it with `file:line` at the merged
head. Every guard fails if an existing assertion is deleted, skipped, or
relaxed to make room for the parity change.

| Guard | Owner case and obligation | Lands in (implementation PR) |
|---|---|---|
| `G-PAR-1` | `PAR-C1` — Manage numbered section headings. In both VI and EN, `/app/manage` renders the three board `h2` headings in setup order above their card groups: `1. Loại phòng` / `1. Room types`, `2. Phòng và tầng` / `2. Rooms and floors`, `3. Giá theo ngày` / `3. Nightly prices`; each is an `h2` at the shared `18px` h2 value with existing section spacing and a stable hook, the card `h3` titles (`Loại phòng ({count})`, `Thêm phòng`, `Phòng theo tầng`, `Giá theo ngày`) remain, and every operation, empty/no-price state, partial-save resume, and refusal path behaves as today. The browser flow pins the headings at `1200px`; `manage-vi.png` is refreshed and EN is captured where the changed copy is affected | `app/src/views/ManageView.vue`, `app/src/views/ManageView.test.ts` (extend `:279-304`), `app/e2e/manage.spec.ts` (extend `:64-76`), `docs/testing/evidence/563/` |
| `G-PAR-2` | `PAR-C2` — Main separate awaiting-inspection card. The second card row renders three cards in board order: `Phòng cần dọn` (dirty only), `Chờ kiểm tra` / `Awaiting inspection` (awaiting-inspection only, new heading key `desk.today.awaiting_inspection`), and `Phòng ngừng sử dụng` (out-of-service); each housekeeping card owns its own list, per-row action (`mark cleaned` / `mark inspected`), and empty line (`desk.today.empty_dirty`; await card new `desk.today.empty_awaiting_inspection`); no merged `desk-cleanup-list` remains. Existing reads, transitions, count refresh, busy state, error line, out-of-service note, and DailySheet line stay green; the app-only five-lane board labels stay | `app/src/views/DeskView.vue`, `app/src/views/DeskView.test.ts` (rewrite with `#830` note `:291-335`, `:409-421`, `:487-507`, `:617-669`), `app/e2e/design-facts.ts` (Main heading prefix), `app/e2e/dom-diff.ts` Main notes/paths from observed output |
| `G-PAR-3` | `PAR-C3` — Main headerless two-cell stay rows. No `thead` or column-header row renders on `desk-arrivals-table`, `desk-inhouse-table`, or `desk-departures-table` (including no `Khách` / `Hạng phòng` / `Trả phòng` header); every populated row is the board's plain two-cell row with the same primary and secondary values and order as today; each card's existing empty sentence still renders when empty. `design-facts` keeps the three table assertions and changes them to assert the headerless two-cell row shape plus empty wording; the table-fact extraction fixtures/tests are updated, never dropped | `app/src/views/DeskView.vue`, `app/src/views/DeskView.test.ts` (extend `:239-268`, add headerless assertion), `app/e2e/design-facts.ts:214-239`, `app/e2e/design-facts.spec.ts` (`:183-244`, `:816-849`) |
| `G-PAR-4` | `PAR-C4` — Main board copy. In VI/EN, Main renders `Làm mới` / `Refresh` via `desk.today.refresh`, `Phòng ngừng sử dụng` / `Rooms out of service` via `desk.today.out_of_order`, `Hiện không có phòng ngừng sử dụng.` / `No rooms out of service right now.` via `desk.today.empty_outoforder`, and `Làm mới` / `Refresh` in the `desk.board.intro` and `desk.rooms.intro` instructions; no `Tải lại` or `Ngưng bán` renders on Main. Other screens' copy (`desk.rooms.refresh`, `desk.admin.refresh`, etc.) stays unchanged; catalogue parity and mirrors stay green | `messages/vi.json`, `messages/en.json`, `app/src/views/DeskView.test.ts` (extended locale assertions), `app/e2e/design-facts.ts:201-212`, `script/catalogue-coverage-check.sh` re-run |
| `G-PAR-5` | `PAR-C5` — Onboarding slim setup header. On `/onboarding` the signed-in shell renders a `60px` teal `#0F4C47` bar with `padding: 0 24px` and the `18px/700` `Thiết lập khách sạn` / `Hotel setup` label from new `desk.shell.setup_header`, with no `shell-nav` or tab row; the existing locale pill and account disclosure stay available at the right end of the bar. Every other route keeps the nine-tab shell and D-29 narrow-band spacing; the wizard document title, `560px` column, steps 1–4, progress, validation, persistence, and step-1 copy stay unchanged. `App.test.ts` changes the `/onboarding` expectation from `shell-nav` present to absent and asserts the setup header; design-facts Onboarding/header handling and DOM-diff evidence are updated without widening exemptions | `app/src/App.vue`, `messages/vi.json`, `messages/en.json`, `app/src/App.test.ts` (`:412-428` rewrite with `#830` note), `app/src/shell-restyle.test.ts`, `app/src/onboarding-restyle.test.ts`, `app/e2e/design-facts.ts:299-308`, `app/e2e/dom-diff.ts` Onboarding evidence/notes |
| `G-PAR-6` | `PAR-C6` — Rooms bare chip labels. The five shared `desk.rooms.chip_*` keys resolve to the board's bare labels in both locales — `Sẵn sàng`, `Có khách`, `Cần dọn`, `Chờ kiểm tra`, `Ngừng sử dụng` (EN `Ready`, `Occupied`, `Needs cleaning`, `Awaiting inspection`, `Out of service`) — on the Rooms summary chips, Rooms card badges, Main room-map chips, and Main card badges that share those keys. Counts still equal rendered cards; status tints/accents, room-type and live note lines, housekeeping buttons, floor grouping, and the unknown-floor group stay unchanged; the app-only five-lane board keeps its qualified `desk.board.lane_*` labels. Update every qualified fixture in `RoomsView.test.ts`, `design-facts.ts`, `design-facts.spec.ts`, and the DOM-diff DD-07/DD-19 notes | `messages/vi.json`, `messages/en.json`, `app/src/views/RoomsView.vue`, `app/src/views/DeskView.vue`, `app/src/views/RoomsView.test.ts`, `app/src/views/DeskView.test.ts`, `app/e2e/design-facts.ts:240-254`, `app/e2e/design-facts.spec.ts:246-313`, `app/e2e/dom-diff.ts`, `docs/testing/dom-diff-allowlist.md` |
| `G-PAR-7` | `PAR-C7` — Stay conditional check-in status line. With no check-in status text (idle card, cleared panel, reset after panel change), the check-in card renders no `stay-checkin-status` paragraph, no empty reserved blank strip under the check-in button; when `checkinStatus` has text, the existing paragraph renders with its test id, `role="status"`, and existing catalogue wording (e.g. `Booked: Standard` / `Checked in`). Check-in, arrival-pick, move-room, check-out, approval, refusal, and error flows stay green; the cleared-status case changes from expecting the node to expecting absence, and a populated case asserts the node/role/text | `app/src/views/StayView.vue:90-95` (conditional render), `app/src/views/StayView.test.ts` (rewrite `:2514-2525` with `#830` note; extend `:421-470` with role/hook assertion), `app/src/stay-restyle.test.ts:56-85`, `app/e2e/stay.spec.ts` re-run |
| `G-PAR-8` | `PAR-C8` — Admin curated three-row configuration summary. The config card renders only `Config version` / `Phiên bản cấu hình` (`schemaVersion`), `Check-in time` / `Giờ nhận phòng` (`standardCheckinTime`), and `Check-out time` / `Giờ trả phòng` (`standardCheckoutTime`) in that order through the existing label keys and live `GetHotelConfig` values; an absent time value renders the plain missing placeholder `—` and never an invented time; no other live config entry and no raw camelCase key or JSON value renders. Remove `otherConfigEntries` and its loop; update the old raw `timezone`/`Asia/Ho_Chi_Minh` assertions to assert presence of the three rows and absence of raw keys/values, with a missing-time `—` case; keep card heading/users/create/audit cards, role gate, loading/error states, and reads/writes green | `app/src/views/AdminView.vue:221-263`, `:500-511`, `app/src/views/AdminView.test.ts:254-257` (rewrite with `#830` note plus missing-time case), `app/src/admin-restyle.test.ts:57-113`, `app/e2e/design-facts.ts:425-439`, `app/e2e/dom-diff.ts` Admin notes/observed entries |
| `G-PAR-9` | `PAR-C9` — Preserved decisions, extras, catalogue parity, and no behaviour/API change. Both catalogues carry every changed/new key from section 6.23 with matching placeholders, the eight runtime mirrors stay byte-identical to `messages/en.json`, and `script/catalogue-coverage-check.sh` passes; no hardcoded visible string or design example hotel name is added. Every preserved decision/extra guard in the section 2 row keeps passing unchanged: G-ST-1 select, G-BK-1 DatePicker, G-SH-4/D-29 narrow band, G-BM-1/D-28 booking register, sign-in gate/account disclosure/offline banner, app-only Manage/Bookings tabs, DailySheet line, Move room card, app-only five-lane board, Main room-map section, unknown-floor group, Rooms housekeeping buttons, wizard steps 2–4, and the recorded flow states. Diff gates confirm no change under `services/`, `contracts/`, `docs/technical/api-spec.md`, `docs/technical/schema.md`, `docs/technical/desk-ui-fact-schema.md`, `app/src/theme/tokens.ts`, `app/src/router.ts`, or print output; no request/response field, status, error code, schema, migration, stored value, lifecycle state, or event moves | `messages/vi.json`, `messages/en.json`, the eight runtime mirrors, `script/catalogue-coverage-check.sh`, existing preserved suites (`App.test.ts`, `shell-restyle.test.ts`, `StayView.test.ts`, `BookView.test.ts`, `BookingsView.test.ts`, `bookings-restyle.test.ts`, `RoomsView.test.ts`, `DeskView.test.ts`, `OnboardingView.test.ts`, `app/e2e/book.spec.ts`, `folio.spec.ts`, `print.spec.ts`, `bookings.spec.ts`, `stay.spec.ts`), diff review |
| `G-PAR-10` | `PAR-C10` — Gates, tests, living record, evidence, read-only designs. Design-facts and DOM-diff gates remain in place and green (`app-build`, `browser-e2e`, `dom-diff`, `catalogue-coverage`, `doc-pins`), with assertions/allowlist notes updated to pin the closed gaps and no guard deleted or weakened; every affected component/unit/browser test is updated and passes. The #563 living audit comment's matching sections, gap disposition table, and change log are refreshed in the implementation PR to record the eight gaps fixed in #830 (D-48) and the preserved decisions; the affected `1200px` VI side-by-side images (`side-by-side-Main-vi.png`, `side-by-side-Stay-vi.png`, `side-by-side-Onboarding-vi.png`, `side-by-side-Rooms-vi.png`, `side-by-side-Admin-vi.png`, and `manage-vi.png`) are replaced with EN captures where changed copy is affected, and `docs/testing/evidence/563/README.md` records the refresh. `docs/design/*` is byte-identical | `app/e2e/design-facts.ts`, `app/e2e/design-facts.spec.ts`, `app/e2e/dom-diff.ts`, `app/e2e/dom-diff.spec.ts`, `docs/testing/dom-diff-allowlist.md`, affected Vitest/Playwright suites, `docs/testing/evidence/563/*`, #563 audit comment, `PAR-E1` |

`PAR-E1` — Evidence rule (pending the implementation PR, not a separate
test file): the implementation PR records in its body and in
`docs/testing/evidence/563/README.md` the refreshed `1200px` VI capture
(and EN where the changed copy is affected) for each of Manage, Main,
Stay, Onboarding, Rooms, and Admin; the exact test/CI runs proving the
updated design-facts, DOM-diff, unit/component, browser, catalogue, and
document gates; the #563 living-record comment edit link/date; and the
`docs/design/*` byte-identical proof (`git diff --exit-code`). No new
`docs/testing/evidence/830/` directory is promised: the existing #563
directory and #563 audit comment are the living evidence surface.

`PAR-R1` — Residual-risk note (recorded, not guarded): this is a
presentation-only parity change, so its residual risk is a wrong CSS
value or a missed stale label on a screen outside the audited list;
`G-PAR-9`'s preserved-suite re-runs and `G-PAR-10`'s design-facts/DOM-diff
gates catch drift on covered surfaces, while no guard asserts product
behaviour or data-load timing (the data-load robustness audit is #831).
Rollback is a single revert of the implementation PR: previous markup,
copy, catalogue keys, tests, design-facts/DOM-diff pins, #563 record,
and evidence images revert together, with no schema or stored data to
undo.

## 4. Traceability map (AC-PAR and FR-PAR to guards)

Every row is **Pending** the implementation PR's `G-PAR-*` guard; the
existing pins named in parentheses are the pre-parity baseline that the
implementation PR extends with a `#830` note. All rows trace to the
existing MVP FRs and NFRs named in acceptance-criteria section 36 and
requirements section 44.3; no row adds an MVP capability and no MVP row
cites this slice as its guard.

| Item | Required guard type | Guard and status |
|---|---|---|
| `AC-PAR-1` — Manage renders the three numbered `h2` headings in setup order with existing `h3`/controls/states/operations unchanged | L1 component/unit + browser at `1200px` + evidence | **Pending** — `G-PAR-1`; baseline `ManageView.test.ts:279-304`, `manage.spec.ts:64-76`, `ManageView.vue:50-57`, `:209-217`, `:419-427` |
| `AC-PAR-2` — Main second card row has separate `Phòng cần dọn`, `Chờ kiểm tra`, and `Phòng ngừng sử dụng` cards with own lists/actions/empty lines and unchanged transitions | L1 component/unit + browser + design-facts/DOM-diff update | **Pending** — `G-PAR-2`; baseline `DeskView.test.ts:291-335`, `:409-421`, `:487-507`, `:617-669`, `DeskView.vue:123-203` |
| `AC-PAR-3` — Main stay cards render headerless plain two-cell rows with unchanged values/order and empty wording | L1 component/unit + table-fact extraction + live design-facts | **Pending** — `G-PAR-3`; baseline `DeskView.vue:53-119`, `DeskView.test.ts:239-268`, `design-facts.ts:214-239`, `design-facts.spec.ts:183-244`, `:816-849` |
| `AC-PAR-4` — Main copy uses `Làm mới`, `Phòng ngừng sử dụng`, aligned empty/instruction copy in both locales; no other screen copy moves | L1 component/unit both locales + catalogue parity | **Pending** — `G-PAR-4`; baseline `messages/vi.json:377,383,409,646,725`, `messages/en.json` same lines, `design-facts.ts:201-212` |
| `AC-PAR-5` — Onboarding route renders slim setup header (`Thiết lập khách sạn` / `Hotel setup`, teal 60px, padding 24px, 18px/700, no tabs) with locale pill/account disclosure; other routes keep nine-tab shell and D-29 | L1 shell/component tests + design-facts/DOM-diff + VI/EN evidence | **Pending** — `G-PAR-5`; baseline `App.vue:125-228`, `:534-546`, `App.test.ts:412-428`, `shell-restyle.test.ts:25-30,118-133,328-341`, `onboarding-restyle.test.ts:47-122`, `design-facts.ts:299-308` |
| `AC-PAR-6` — Rooms map/Main room-map chips and badges render bare labels in both locales; counts/tints/notes/actions/grouping unchanged | L1 component/unit both locales + design-facts + DOM-diff note update | **Pending** — `G-PAR-6`; baseline `RoomsView.vue:365-377`, `DeskView.vue:978-990`, `RoomsView.test.ts:197-227`, `:232-261`, `:608-620`, `design-facts.ts:240-254`, `design-facts.spec.ts:246-313`, `:850-861` |
| `AC-PAR-7` — Stay idle check-in card renders no empty status paragraph/blank strip; populated status keeps id/role/wording; flows unchanged | L1 component/unit + browser flow | **Pending** — `G-PAR-7`; baseline `StayView.vue:90-95`, `StayView.test.ts:421-470`, `:2514-2525`, `stay-restyle.test.ts:56-85`, `stay.spec.ts:96-107` |
| `AC-PAR-8` — Admin config card shows only the curated three rows in board order with live values or `—`; no raw key/JSON or extra entry; other cards/role gate/reads unchanged | L1 component/unit + design-facts/DOM-diff | **Pending** — `G-PAR-8`; baseline `AdminView.vue:221-263`, `:500-511`, `:583-593`, `AdminView.test.ts:229-264`, `:487-516`, `admin-restyle.test.ts:57-113`, `design-facts.ts:425-439` |
| `AC-PAR-9` — No product/API/schema/token/print change; changed/new copy in both catalogues with matching placeholders and mirrors; every preserved decision/extra unchanged | Catalogue gate + diff gate + preserved-guard re-runs | **Pending** — `G-PAR-9`; baseline `script/catalogue-coverage-check.sh:105-123` and preserved pins in the section 2 row |
| `AC-PAR-10` — Design-facts/DOM-diff gates remain green with updated assertions/allowlist notes; unit/browser tests updated; #563 record, disposition table, and affected VI/EN evidence refreshed; `docs/design/*` untouched | Gate re-runs + evidence rule + diff gate | **Pending** — `G-PAR-10` and `PAR-E1`; baseline `design-facts.spec.ts:159-178,697-861`, `dom-diff.spec.ts:317-402,665-753,879-905`, `docs/testing/evidence/563/README.md` |
| `FR-PAR-1` — Manage renders the approved board's numbered `h2` section headings in setup order, existing controls/states/operations unchanged | L1 component/unit + browser | **Pending** — `G-PAR-1` |
| `FR-PAR-2` — Main restores the separate `Chờ kiểm tra` card and removes the merged clean-up list while keeping reads/transitions/counts/error unchanged | L1 component/unit + browser + design-facts/DOM-diff | **Pending** — `G-PAR-2` |
| `FR-PAR-3` — Main renders headerless plain two-cell stay rows with unchanged values/order and empty wording | L1 component/unit + table-fact/design-facts | **Pending** — `G-PAR-3` |
| `FR-PAR-4` — Main copy matches the board (`Làm mới`, `Phòng ngừng sử dụng`, aligned empty/instruction) and no other screen copy moves | L1 component/unit both locales + catalogue | **Pending** — `G-PAR-4` |
| `FR-PAR-5` — Onboarding route renders the board's slim setup header instead of the nine-tab nav, preserving locale pill/account disclosure and all other routes' shell | L1 shell/component tests + design-facts/DOM-diff + evidence | **Pending** — `G-PAR-5` |
| `FR-PAR-6` — Rooms uses the board's bare chip labels through the shared `desk.rooms.chip_*` keys, including Main room-map chips/badges | L1 component/unit both locales + design-facts/DOM-diff notes | **Pending** — `G-PAR-6` |
| `FR-PAR-7` — Stay renders the check-in status paragraph only when it has text; populated line keeps existing wording/role/id | L1 component/unit + browser | **Pending** — `G-PAR-7` |
| `FR-PAR-8` — Admin restores the curated three-row configuration summary with live values/`—`, dropping extra raw-key/JSON rows | L1 component/unit + design-facts/DOM-diff | **Pending** — `G-PAR-8` |
| `FR-PAR-9` — Preserved decisions/extras, catalogue parity, and no product behaviour/API/schema/token/print change | Catalogue + diff gates + preserved-guard re-runs | **Pending** — `G-PAR-9` |
| `FR-PAR-10` — Guards/tests/evidence/#563 disposition refresh ship together; `docs/design/*` stays byte-identical | Gate re-runs + `PAR-E1` + diff gate | **Pending** — `G-PAR-10`, `PAR-E1` |

## 5. Implementation PR handoff checklist

1. **Catalogue and mirror parity.** Add/change exactly the section 6.23
   keys in `messages/vi.json` and `messages/en.json` (VI-primary values,
   EN twins matching placeholders): `desk.manage.section_types`,
   `desk.manage.section_rooms`, `desk.manage.section_rates`,
   `desk.today.awaiting_inspection`,
   `desk.today.empty_awaiting_inspection`, `desk.today.refresh` (VI
   `Làm mới`), `desk.today.out_of_order` (`Phòng ngừng sử dụng` /
   `Rooms out of service`), `desk.today.empty_outoforder`,
   `desk.board.intro`, `desk.rooms.intro`,
   `desk.shell.setup_header` (`Thiết lập khách sạn` / `Hotel setup`),
   and `desk.rooms.chip_ready` / `chip_occupied` /
   `chip_needs_cleaning` / `chip_awaiting_inspection` /
   `chip_out_of_service`. Keep `desk.rooms.refresh` (`Làm mới`) and the
   three existing Admin config label keys unchanged. Update the eight
   runtime mirrors byte-identically and run
   `script/catalogue-coverage-check.sh`.
2. **Screen edits and tests.** Implement the eight per-screen changes
   exactly as scoped in product spec 6.23/LLD 43; update each affected
   unit/component suite in place (`ManageView.test.ts`,
   `DeskView.test.ts`, `RoomsView.test.ts`, `StayView.test.ts`,
   `AdminView.test.ts`, `App.test.ts`, `shell-restyle.test.ts`,
   `onboarding-restyle.test.ts`, `stay-restyle.test.ts`,
   `rooms-restyle.test.ts`, `admin-restyle.test.ts`) with `#830` notes
   where an old expectation is rewritten; add the missing headerless-row,
   separate-awaiting-card, setup-header, conditional-status,
   bare-chip-label, and three-row-config/`—` assertions; keep every
   existing assertion's meaning, and run the preserved suites unchanged.
3. **Design-facts and DOM-diff.** Update `app/e2e/design-facts.ts` and
   `app/e2e/design-facts.spec.ts` decided content/assertions for Main's
   split cards, headerless two-cell rows, `Làm mới` / `Phòng ngừng sử
   dụng`, bare room-map chips, Onboarding setup header/token handling,
   and Admin config summary/DOM state; keep all seven `SCREEN_TABLE`
   screens asserted and never delete a heading/input/button/table/room-map
   check. Re-run `app/e2e/dom-diff.ts`/`dom-diff.spec.ts` against a live
   lab, update Main/Rooms/Onboarding/Admin notes and allowlist entries
   only from observed output (retire/re-point stale entries through
   `docs/testing/dom-diff-allowlist.md` section 5; never widen or
   blanket-exempt); `docs/design/*` stays byte-identical. Run
   `node tests/design-facts/extract-design-facts.mjs --out /tmp/design-facts`
   and the Playwright design-facts and DOM-diff suites.
4. **Evidence and living record.** Replace the affected `1200px` VI
   side-by-sides (`side-by-side-Main-vi.png`,
   `side-by-side-Stay-vi.png`, `side-by-side-Onboarding-vi.png`,
   `side-by-side-Rooms-vi.png`, `side-by-side-Admin-vi.png`, and
   `manage-vi.png`) with fresh captures in the isolated-lab discipline
   from `docs/testing/evidence/563/README.md`; add EN captures where the
   changed copy is affected; update the README's capture method/image
   table; refresh the #563 audit comment's matching sections, gap
   disposition table, and change log (record the eight gaps fixed in
   #830/D-48 and name the preserved decisions). Record `PAR-E1` in the
   implementation PR body.
5. **Verification commands.** Run the affected app unit/component suite,
   `app` lint/build, the Playwright browser-e2e/design-facts/DOM-diff
   suites, `script/catalogue-coverage-check.sh`,
   `script/markdown-link-check.sh`, `script/doc-pin-check.sh` over the
   touched docs, and `git diff --check`; include the command/CI evidence
   in the implementation PR body. The data-load robustness audit remains
   #831 and is not asserted here.

## 6. Exit criteria

1. Every `G-PAR-1`–`G-PAR-10` guard exists and passes at the
   implementation head (`app-build`, `browser-e2e`, `dom-diff`,
   `catalogue-coverage`, `doc-pins`), with `file:line` pins refreshed by
   `qa-lead` at the merged head.
2. The `AC-PAR-1`..`AC-PAR-10` / `FR-PAR-1`..`FR-PAR-10` rows in
   `traceability-matrix.md` section 36 flip from `Pending` to covered
   only after the implementation PR lands and the evidence rule `PAR-E1`
   is recorded.
3. Every existing guard named in section 2 still passes unchanged in
   meaning; no guard is deleted, skipped, or relaxed; `docs/design/*` is
   byte-identical; the 57/57 MVP coverage count stands unchanged.
