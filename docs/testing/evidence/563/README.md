# #563 desk UI audit — evidence index

Side-by-side renders for the desk-UI-vs-owner-design audit of
[issue #563](https://github.com/MingChen1501/hotel-mgmt/issues/563).
The authoritative audit record, including the board `sha256` table, is the
[audit comment](https://github.com/MingChen1501/hotel-mgmt/issues/563#issuecomment-6722330389);
this file only indexes the images and how they were captured, so the two
do not drift.

## Capture method

- Chromium at 1200px content width; each capture runs in the app locale
  the image shows, and the browser UI locale is set per bullet below
  (the #581 Book pair deliberately runs the browser in the opposite UI
  locale). Each side-by-side pairs the
  design board at 1200px on the left with the live app at 1200px on the
  right across a 20px gutter, so every side-by-side is 2420px wide.
- The live half comes from an isolated compose lab (isolated project and
  volumes, example data seeded through the public contract), signed in as
  `owner` with a lab-only boot secret; the gate image keeps the form empty,
  so no lab secret is in the picture.
- Audited commit `121ffdd` (master). `side-by-side-Main-vi.png` was
  refreshed at `c02553e` after the `G-MN-4` zero-`asOf` fix.
  `side-by-side-shell-nav-vi.png` was refreshed for the `G-SH-1` /
  `G-SH-2` fix (#564) in that PR: the live half now measures the
  design's 60px single row at 1200px, with the compact `VI | EN` pill
  and the closed account disclosure's `Tài khoản` trigger at the end of
  the row (the panel is an overflow layer, so the capture shows the
  bar, not the open menu). That refresh used the built bundle with the
  hotel-config read answered locally (the shell half carries no
  per-screen data), the same technique as the gate image below, and
  keeps the audit's configured hotel name so the pair stays
  comparable.
- `app-signin-gate-vi.png` was refreshed for the `G-SH-3` fix (#571) from the
  built bundle at 1200px in `vi`: the gate frame is signed out and carries no
  backend data, so the boot config call was answered locally instead of
  standing up a lab (Chromium, viewport 1200×1000, locale pill switched to VI
  before load).
- `side-by-side-Book-vi.png` and `side-by-side-Folio-vi.png` were refreshed
  for the `G-BK-2` / `G-FO-2` fix (#565) from an isolated compose lab
  (`hotel-lab-804`, isolated project and volumes, example data seeded through
  the public contract, signed in as `owner` with a lab-only boot secret) and
  the built app bundle at 1200px in `vi` (Chromium, viewport 1200×1016). The
  live halves now show the design money/date shape: the Book quote reads
  `Đêm 08/12/2026: 1.200 đ` / `Tổng cộng: 2.400 đ` instead of raw ISO dates
  and two-decimal figures, and the Folio lines and balance read `12.000 đ` /
  `6.000 đ`. Values are unchanged; the capture data mirrors the pre-fix image
  (same guest, dates, and amounts) so only the presentation differs.
- `side-by-side-Book-vi.png` was refreshed for the `G-BK-1` fix (#566) from
  an isolated compose lab (`hotel-lab-813`, isolated project and volumes, boot
  seed plus a lab-only rate plan, signed in as `owner` with a lab-only boot
  secret) and the built app bundle at 1200px in `vi` (Chromium, viewport
  1200×1016). The arrival/departure fields are now text fields bound to the
  desk form: the live half shows `08/12/2026` / `10/12/2026` — the design's
  `dd/mm/yyyy` shape (`docs/design/Book.dc.html:3` draws `29/10/2026` /
  `31/10/2026`) — instead of the native picker's `12/08/2026` (mm/dd/yyyy)
  and clock icons. The capture data mirrors the pre-#565 image (same guest,
  dates, and amounts) so only the field shape differs; the submitted payload
  stays the canonical ISO date.
- `side-by-side-Book-vi.png` / `side-by-side-Book-en.png` were refreshed
  for the `G-BK-1` date-picker fix (#581) from the built app bundle at
  1200px (Chromium, viewport 1200×1016) with the shell and book reads
  answered locally — the same technique as the Stay/Folio/Admin pairs —
  and the design board at the same width. The date fields are now
  PrimeVue DatePickers whose inner input keeps the board's text shape
  and adds the picker calendar affordance. Both captures deliberately
  pair the APP locale against the OPPOSITE browser UI locale: the VI
  pair runs under an `en-US` browser and still reads `dd/mm/yyyy`
  (`08/12/2026` / `10/12/2026`), the EN pair runs under a `vi-VN`
  browser and reads `mm/dd/yyyy` (`12/08/2026` / `12/10/2026`) — the
  browser-locale mismatch that removed the native picker in #566 can
  no longer reach these fields. `book-datepicker-vi.png` /
  `book-datepicker-en.png` show the opened calendars in the same
  locales (`Tháng 12 2026`, T2…CN vs `December 2026`, S…S), so the
  month/weekday wording also follows the app locale. The submitted
  payload stays the canonical ISO date; the capture data mirrors the
  pre-#565 image (same guest, dates, and amounts) so only the control
  shape differs. Known boundary recorded for the #581 follow-up: the
  overlay's screen-reader strings (`Choose date`, `Previous month`,
  `Next month`, …) are still PrimeVue's English defaults, because
  mapping them needs catalogue keys of their own (a spec-owned slice);
  every visible string on the field is catalogue-owned.
- `side-by-side-Stay-vi.png` was refreshed for the `G-ST-1` fix (#567) from
  the built app bundle at 1200px in `vi` (Chromium, viewport 1200×1016) and
  the design board at the same width. The reviewer field is a panel control,
  so the live half needed no flow state: the Stay panel reads were answered
  locally with the board's example arrival/departure rows instead of standing
  up a lab. The live half now shows the reviewer as a role select whose
  options carry the catalogue labels (`Quản lý` / `Chủ` / `Lễ tân`) instead
  of a free-text input. The board half draws `Người duyệt` as a prefilled
  text input (`Quản lý ca`, `docs/design/Stay.dc.html:3`), so the select is a
  deliberate divergence requested by #567 and recorded in the audit record.
  The pair also shows the current shell (the #564 account disclosure), so the
  pre-fix image's older shell is superseded too.
- `side-by-side-Folio-vi.png` was refreshed for the open-folio context fix
  (#568) from the built app bundle at 1200px in `vi` (Chromium, viewport
  1200×1016) and the design board at the same width. The Folio screen opens
  through a stay-ID read, so the live half's reads were answered locally with
  the board's example folio (guest `Lê Minh`, room `201`, `Tiền phòng 2 đêm`
  `1.800.000 đ`, `Nước uống` `60.000 đ`, `Tiền mặt` `900.000 đ`, balance
  `960.000 đ`) instead of standing up a lab — the same technique as the Stay
  pair. The live half now titles the charges card `Khoản phí · Lê Minh ·
  P.201` like the board; before the fix it kept a static `Khoản phí` and
  named the stay only through opaque IDs in the closed reference disclosure.
- `side-by-side-Folio-vi.png` and `side-by-side-Folio-en.png` were refreshed
  for the list-backed stay picker (#582) from the built app bundle at 1200px
  (Chromium, viewport 1200×1016) with the shell and Folio reads answered
  locally — the same technique as the #568 Folio pair — and the unchanged
  design board half reused from that pair. The live halves now lead the open
  step with the `In-house stay` / `Kỳ lưu trú đang ở` select of the business
  date's in-house stays (`Lê Minh · Room 201` / `Lê Minh · P.201`), and keep
  the `Stay ID` / `Mã lưu trú` text field directly below as the manual
  fallback for a stay outside that list. The VI pair runs in the app `vi`
  locale and the new EN pair in the app `en` locale; the open step is flow
  state with no board counterpart, so the board half is unchanged.
- `side-by-side-Admin-vi.png` was refreshed for the `G-AD-1` fix (#569) from
  the built app bundle at 1200px in `vi` (Chromium, viewport 1200×1000) and
  the design board at the same width. The Admin screen reads account, config,
  and audit state, so the live half's reads were answered locally with the
  board's example activity rows (`an.nguyen`, `binh.tran`, `hoa.pham`) instead
  of standing up a lab — the same technique as the Stay and Folio pairs. The
  live half now shows catalogue VI summaries and short desk times (`09:12`
  today, `Hôm qua` yesterday, `dd/mm/yyyy` before that) instead of dotted
  event names and ISO timestamps; the raw action, entity, and timestamp stay
  behind the reference disclosure. The pair also shows the current shell (the
  #564 account disclosure), so the pre-fix image's older shell is superseded
  too.
- **2026-12-20 refresh against master `1195b9b`.** All seven VI
  side-by-sides (`side-by-side-*-vi.png`), the shell/nav pair, the sign-in
  gate, and the two app-only screens (`manage-vi.png`, `bookings-vi.png`)
  were re-captured from the built `app/dist` of master `1195b9b` at a
  1200px viewport in the app `vi` locale (Chromium, Playwright 1.64.1).
  The design halves are the unchanged owner board files rendered at 1200px
  from `docs/design/*.dc.html` (board sha256 table unchanged); the new
  `RoomsRates.dc.md` board is an approved markdown board with no `.dc.html`
  canvas, and Bookings has no owner board, so those two are 1200px app-only
  captures. Two isolated compose labs, each guard-checked and torn down
  after: `hotel-lab-1420` (proxy host port 8142) with the deployment set
  applied from a temporary lab-only copy of `hotel.example.json` (`Lab 1420
  Hotel`, `LAB1420-001`) and example data seeded through the public contract
  (room types `Standard Double`, `Deluxe`, `Suite`; rooms `101`/`102`/`201`/
  `202`/`203`/`301`/`302`; rate plan `Giá chuẩn` priced for `2026-12-18` to
  `2026-12-28` with one Deluxe gap on `24/12`; guests `Nguyễn Văn An`, `Lê
  Minh`, `Phạm Quốc Bảo`, `Trần Thu Hà`; `Lê Minh` in house in `P.202` with
  a `3.600.000 đ` charge and `1.800.000 đ` cash payment; `Phạm Quốc Bảo`
  checked out today with its room released dirty; one lab manager account),
  and `hotel-lab-1420-onb` (proxy host port 8143) with only the boot seed
  so the first-run wizard renders on the placeholder hotel. Reporting is
  wired to the domain-event outbox on live stacks (#826): the Main capture
  shows the real DailySheet counts and non-zero `asOf` instead of the old
  no-report-time sentence. `app-signin-gate-vi.png` was re-captured in the
  same refresh and is byte-identical to the #571 image. The `side-by-side-
  Book-en.png` / `side-by-side-Folio-en.png` / `book-datepicker-*.png`
  files remain the earlier EN locale-pair evidence from #581/#582 (not part
  of this VI refresh).
- **2026-12-20 #830 desk-parity refresh.** The six affected screens
  (`Main`, `Stay`, `Onboarding`, `Rooms`, `Admin`, plus the app-only
  `Manage`) were re-captured from this branch's built `app/dist` at a
  1200px viewport (Chromium, Playwright 1.64.1) with the shell and
  screen reads answered locally from the same `Lab 1420 Hotel` seed
  discipline as the #829 refresh (room types `Standard Double`,
  `Deluxe`, `Suite`; rooms `101`/`102`/`201`/`202`/`203`/`301`/`302`;
  guests `Nguyễn Văn An`, `Lê Minh`, `Phạm Quốc Bảo`, `Trần Thu Hà`;
  Manage rate grid priced `18/12/2026`–`24/12/2026` with the `24/12`
  gap), using the local-read technique recorded for #567/#568/#581/#582.
  The design halves are the unchanged owner board files rendered at
  1200px (board sha256 table unchanged); `RoomsRates.dc.md` and
  Bookings have no `.dc.html` canvas, so Manage is a 1200px app-only
  capture. VI pairs refreshed: `side-by-side-Main-vi.png`,
  `side-by-side-Stay-vi.png`, `side-by-side-Onboarding-vi.png`,
  `side-by-side-Rooms-vi.png`, `side-by-side-Admin-vi.png`,
  `manage-vi.png`; EN pairs added where the changed copy is affected:
  `side-by-side-Main-en.png`, `side-by-side-Onboarding-en.png`,
  `side-by-side-Rooms-en.png`, `side-by-side-Admin-en.png`,
  `manage-en.png` (Stay's gap is layout only, so its VI pair is
  refreshed). Captures pin the eight closed #830/D-48 gaps: Manage
  `1. Loại phòng` / `2. Phòng và tầng` / `3. Giá theo ngày` h2
  headings; Main's separate `Chờ kiểm tra` card, headerless two-cell
  stay rows, and `Làm mới` / `Phòng ngừng sử dụng` copy; Onboarding
  `Thiết lập khách sạn` / `Hotel setup` setup header; Rooms bare status
  chips; Stay's removed blank status strip; Admin's curated three-row
  configuration summary. The live `design-facts` (30/30) and `dom-diff`
  (29/29; observed counts in `docs/testing/dom-diff-allowlist.md`
  board-parity note) gates passed against isolated `hotel-lab-1433`;
  `docs/design/*` is byte-identical.
- **2026-12-20 #831 heavy-data layout-robustness refresh.** The
  data-load audit (#831) fixed 1200px layout breaks under long
  guest/room-type/rate names and long lists, and confirmed zero
  overflow/clipping/overlap plus usable scrolling and load stability
  on every desk surface. The affected #563 images were re-captured in
  the same change on isolated `hotel-lab-1445-gates` (proxy host port
  18096, guard-checked, example seed through the public contract:
  `Standard Double` / `Deluxe` / `Suite`, rooms
  `101`/`102`/`201`/`202`/`203`/`301`/`302`, in-house `Lê Minh` in
  `P.202` with reservation `2026-12-19`–`2026-12-21` and a
  `3.600.000 đ` charge / `1.800.000 đ` cash payment, in-house
  `Nguyễn Văn An` in `P.201` with reservation `2026-12-19`–`2026-12-21`,
  `Trần Thu Hà` checked out today from `P.301`, `302` out of order
  with block note, rate plan `Giá chuẩn`, owner account only (no
  extra staff account, 14 audit entries; contract read-back: 3
  arrivals, 2 in house, 1 departure); both isolated labs `down -v`
  after capture). The in-house reservations span the business date so
  the Main pair shows the design departure-date secondary cells
  (`đến 21/12` / `until 12/21`), not fallback room labels. Refreshed
  at 1200px in `vi` and `en`: all seven paired screens
  (`side-by-side-Main-{vi,en}.png`, `side-by-side-Stay-vi.png`,
  `side-by-side-Onboarding-{vi,en}.png`, `side-by-side-Rooms-{vi,en}.png`,
  `side-by-side-Book-{vi,en}.png`, `side-by-side-Folio-{vi,en}.png`,
  `side-by-side-Admin-{vi,en}.png`), `side-by-side-shell-nav-vi.png`,
  and the app-only `manage-{vi,en}.png` / `bookings-vi.png`. Layout-only
  CSS keeps all interactive targets at 44×44 (nav tabs, locale pill,
  buttons, room-map links, Onboarding/Print fields), preserves the
  recorded board ratios, and paints loading-to-content states without
  CLS. The full heavy-data audit evidence lives in
  `docs/testing/evidence/831/`; the design halves are the unchanged
  owner boards and `docs/design/*` stays byte-identical.

## Images

| Screen | File | Size | Shows |
|---|---|---|---|
| Shell/nav | [side-by-side-shell-nav-vi.png](side-by-side-shell-nav-vi.png) | 2420×60 | Refreshed 2026-12-20 (#831): design's 60px single row with seven tabs vs the current nine-tab app row (`Quản lý` after `Rooms`, `Sổ đặt phòng` after `Book`), compact `VI \| EN` pill, account disclosure, brand truncated to `Lab 1…` at 1200px under D-29; all tabs and pill buttons keep 44×44; `G-SH-1`…`G-SH-5` |
| Sign-in gate | [app-signin-gate-vi.png](app-signin-gate-vi.png) | 1200×1000 | App-only gate state; `G-SH-3` fixed (#571), re-captured 2026-12-20 unchanged |
| Main | [side-by-side-Main-vi.png](side-by-side-Main-vi.png) | 2420×2569 | Refreshed 2026-12-20 (#830, #831): separate `Phòng cần dọn` / `Chờ kiểm tra` / `Phòng ngừng sử dụng` cards, headerless two-cell stay rows with departure-date secondary cells (`đến 21/12`), `Làm mới` copy, bare room-map chips, five-lane room board, six-column room map (44px room links), DailySheet line; `G-MN-1`…`G-MN-4` closed/preserved |
| Main (EN) | [side-by-side-Main-en.png](side-by-side-Main-en.png) | 2420×2541 | 2026-12-20 #830/#831 EN capture: `Refresh` / `Rooms out of service`, separate awaiting-inspection card, headerless rows with `until 12/21` date cells, bare chips, five-lane board, six-column room map |
| Stay | [side-by-side-Stay-vi.png](side-by-side-Stay-vi.png) | 2420×1016 | Refreshed 2026-12-20 (#830, #831): no blank status strip under Check in (`G-ST-2` closed); two-panel check-in/check-out plus additive `Chuyển phòng` / `Move room` card (#647, D-27); reviewer role select `G-ST-1` preserved; 44px targets and bounded selects; current nine-tab shell |
| Onboarding | [side-by-side-Onboarding-vi.png](side-by-side-Onboarding-vi.png) | 2420×1016 | Refreshed 2026-12-20 (#830, #831): Step-1 setup wizard on the unconfigured state with the slim `Thiết lập khách sạn` setup header, 44px hotel-name input, locale pill, and account disclosure; `G-OB-1` closed |
| Onboarding (EN) | [side-by-side-Onboarding-en.png](side-by-side-Onboarding-en.png) | 2420×1016 | 2026-12-20 #830/#831 EN setup-header capture (`Hotel setup`) with the 44px hotel-name input |
| Rooms | [side-by-side-Rooms-vi.png](side-by-side-Rooms-vi.png) | 2420×1016 | Refreshed 2026-12-20 (#830, #831): bare status chips (`Sẵn sàng`, `Có khách`, `Cần dọn`, `Chờ kiểm tra`, `Ngừng sử dụng`), floor groups, floorless group, six-column grid; `G-RM-1` closed, `G-RM-2` dynamic |
| Rooms (EN) | [side-by-side-Rooms-en.png](side-by-side-Rooms-en.png) | 2420×1016 | 2026-12-20 #830/#831 EN bare-chip capture (`Ready`, `Occupied`, `Needs cleaning`, `Awaiting inspection`, `Out of service`) |
| Book | [side-by-side-Book-vi.png](side-by-side-Book-vi.png) | 2420×1016 | Refreshed 2026-12-20 (#831): booking form with `Lê Minh` found and a two-night quote; app-localized PrimeVue DatePickers (`22/12/2026` / `24/12/2026`), VND quote rows, guest status line, current nine-tab shell; `G-BK-1`, `G-BK-2`, `G-BK-3` |
| Book (EN) | [side-by-side-Book-en.png](side-by-side-Book-en.png) | 2420×1016 | Refreshed 2026-12-20 (#831): EN booking form with quote and app-localized date fields (`12/22/2026` / `12/24/2026`) |
| Book picker (VI) | [book-datepicker-vi.png](book-datepicker-vi.png) | 1200×1016 | Earlier #581 opened arrival calendar in VI under an `en-US` browser — `Tháng 12 2026`, `T2`…`CN` |
| Book picker (EN) | [book-datepicker-en.png](book-datepicker-en.png) | 1200×1016 | Earlier #581 opened arrival calendar in EN under a `vi-VN` browser — `December 2026`, `S`…`S` |
| Folio | [side-by-side-Folio-vi.png](side-by-side-Folio-vi.png) | 2420×1016 | Refreshed 2026-12-20 (#831): Folio opened from the list-backed in-house stay select (`Lê Minh · P.202`), charges title `Khoản phí · Lê Minh · P.202`, `3.600.000 đ` charges / `1.800.000 đ` payment / `1.800.000 đ` balance, equal `1fr 1fr` columns; `G-FO-1`, `G-FO-2` |
| Folio (EN) | [side-by-side-Folio-en.png](side-by-side-Folio-en.png) | 2420×1016 | Refreshed 2026-12-20 (#831): list-backed stay select, equal folio columns, and wrapped line titles in EN |
| Admin | [side-by-side-Admin-vi.png](side-by-side-Admin-vi.png) | 2420×1202 | Refreshed 2026-12-20 (#830, #831): owner user row, create form, curated three-row config summary (`Phiên bản cấu hình`, `Giờ nhận phòng`, `Giờ trả phòng`), catalogue-worded audit rows with short desk times; `G-AD-1` preserved, `G-AD-2` closed |
| Admin (EN) | [side-by-side-Admin-en.png](side-by-side-Admin-en.png) | 2420×1202 | 2026-12-20 #830/#831 EN three-row config summary (`Config version`, `Check-in time`, `Check-out time`) |
| Manage | [manage-vi.png](manage-vi.png) | 1200×2254 | Refreshed 2026-12-20 (#830, #831) app-only 1200px VI capture of the approved team-owned `RoomsRates.dc.md` screen (`/app/manage`): numbered `1. Loại phòng` / `2. Phòng và tầng` / `3. Giá theo ngày` h2 headings above the card groups, floor grouping with floorless room, bounded nightly-price grid; `G-MG-1` closed |
| Manage (EN) | [manage-en.png](manage-en.png) | 1200×2254 | 2026-12-20 #830/#831 EN capture with `1. Room types` / `2. Rooms and floors` / `3. Nightly prices` headings and bounded grid |
| Bookings | [bookings-vi.png](bookings-vi.png) | 1200×1024 | Refreshed 2026-12-20 (#831) app-only 1200px VI capture of the read-only booking register (`/app/bookings`, D-28 / #648): range filter, booking rows, selected row read-back detail; no owner design board exists |

## Living record

- The audit comment stays the authoritative UI-vs-design record: when a desk
  screen changes, refresh its image here and append a dated line to the
  record's change log in the same change.
- The current shell carries nine tabs: the seven owner boards' tabs plus
  the app-only `Quản lý` / `Manage` (`RoomsRates.dc.md`, #590 O-1 / D-23)
  and `Sổ đặt phòng` / `Bookings` (#648, D-28). At the 1200px band the
  two extra tabs (nine tabs total, one extra tab row over the board's
  seven) are paid for by the D-29 narrow-width spacing rule
  (gap 4px, side padding 12px, brand still the only shrinkable item): that
  is a recorded divergence, not a new board value.
- Two screens are app-only and have no owner `.dc.html` canvas: Manage is
  governed by the owner-approved team-owned markdown board
  `docs/design/RoomsRates.dc.md` (D-22/D-23), and Bookings has no board
  (D-28, owner-reviewed against the shared shell/card/row/chip/picker
  patterns). Their evidence images are 1200px app-only captures; if the
  owner later supplies a `.dc.html` board, pair them like the seven boards.
- `docs/design/*.dc.html` is owner-supplied and read-only; deliberate
  divergences are recorded in the audit comment with their decision link.
  #581 is one such divergence: the Book board draws the two date fields as
  plain text inputs (`docs/design/Book.dc.html:3`), while the app renders
  the PrimeVue DatePicker in the board's text shape plus the calendar
  affordance; the gate still records the inner control as a `text` input.

## Recorded scope exception

`G-MN-4` is the one finding whose fix ships in the audit PR itself
(#570) instead of a split PR: the DailySheet zero-`asOf` defect was found by
this audit's own evidence. The orchestrator recorded that as a single-case
relaxation of the "audit issues carry no product code" rule in a
[comment on #563](https://github.com/MingChen1501/hotel-mgmt/issues/563#issuecomment-6723063195);
the audit comment's change log carries the matching dated row.

<!-- ao-role: dev -->
Role: dev · AO session hotel-mgmt-1435
