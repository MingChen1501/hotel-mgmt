// Heavy-data layout robustness guard (issue #831).
//
// The 1200px desk must stay inside the viewport and keep its cards,
// tables, and controls usable when realistic long names and long
// lists arrive. This spec intercepts every desk read after sign-in
// with deterministic heavy fixtures (~50 rooms, 190-character
// Vietnamese guest names, long room-type/rate-plan names, 50 folio
// lines, 50 bookings, 25 accounts, 50 audit rows) and asserts the
// fixed layout contract: no horizontal overflow, no element past the
// viewport, no clipped card/button/label text (the recorded shell
// brand ellipsis stays excluded), equal folio columns, six-column
// room grids, five-lane Main board, and a bounded Print stay select.
import { expect, test, type Page, type Route } from '@playwright/test';
import { installLoopbackGuard, type LoopbackGuard } from './loopback-guard';
import { signInThroughGate } from './desk-flow';

// Every assertion runs at the 1200px desk-kiosk width the audit uses.
test.use({ viewport: { width: 1200, height: 1000 } });

const LONG_HOTEL =
  'Lab 1435 Grand Riverside Hotel & Conference Centre - Chi Nhánh Trung Tâm Thành Phố Hồ Chí Minh';
const LONG_GUEST =
  'Khách00NguyễnThịHoàngMinhPhươngQuốcBảoTrầnVănAnLêThùyDươngKhánhLinhPhạmVănĐứcHảiThanhMai' +
  'NguyễnThịHoàngMinhPhươngQuốcBảoTrầnVănAnLêThùyDươngKhánhLinhPhạmVănĐứcHảiThanhMai';
const LONG_TYPE =
  'Phòng Deluxe Hướng Sông & Ban Công Riêng Kèm Bữa Sáng Buffet Cho Hai Người Lớn Và Trẻ Em';
const LONG_ITEM =
  'Phụ thu dịch vụ phòng nâng cấp hướng sông và ban công riêng cho gia đình có trẻ nhỏ';

const TYPE_IDS = [
  '40000000-0000-4000-8000-000000000001',
  '40000000-0000-4000-8000-000000000002',
  '40000000-0000-4000-8000-000000000003',
];
const HEAVY_STAY_ID = '20000000-0000-4000-8000-000000000001';
const HEAVY_GUEST_ID = '10000000-0000-4000-8000-000000000001';
const HEAVY_ROOM_ID = '00000000-0000-4000-8000-000000000001';
const FOLIO_ID = '50000000-0000-4000-8000-000000000001';

function id(prefix: string, index: number): string {
  return `${prefix}0000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y as number, (m as number) - 1, d as number);
  date.setDate(date.getDate() + days);
  const pad = (value: number): string => (value < 10 ? '0' : '') + String(value);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function todayLocal(): string {
  const now = new Date();
  const pad = (value: number): string => (value < 10 ? '0' : '') + String(value);
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

interface MockRoom {
  roomId: string;
  number: string;
  roomTypeId: string;
  state: string;
  floor: string;
}

function heavyRooms(): MockRoom[] {
  const states = ['occupied', 'vacant-dirty', 'vacant-clean', 'vacant-inspected', 'out-of-order'];
  const rooms: MockRoom[] = [];
  for (let i = 0; i < 50; i++) {
    const floor = String(Math.floor(i / 8) + 1);
    const sequence = String((i % 8) + 1).padStart(2, '0');
    const state =
      i < 24 ? states[0] : i < 34 ? states[1] : i < 39 ? states[2] : i < 47 ? states[3] : states[4];
    rooms.push({
      roomId: id('0', i + 1),
      number: `${floor}${sequence}`,
      roomTypeId: (TYPE_IDS[i % 3] as string),
      state: state as string,
      floor,
    });
  }
  return rooms;
}

function heavyStays(rooms: MockRoom[], label: 'in-house' | 'closed', idBase = 1) {
  return rooms.slice(0, 24).map((room, index) => ({
    stayId: idBase === 1 && index === 0 ? HEAVY_STAY_ID : id('2', idBase + index),
    reservationId: id('3', idBase + index),
    guestId: idBase === 1 && index === 0 ? HEAVY_GUEST_ID : id('1', idBase + index),
    roomId: room.roomId,
    currentRoomId: room.roomId,
    state: label,
    actualArrival: `${todayLocal()}T08:00:00Z`,
    actualDeparture: label === 'closed' ? `${todayLocal()}T10:00:00Z` : null,
  }));
}

function heavyFolio() {
  const charges = Array.from({ length: 38 }, (_, index) => ({
    itemKind: index < 30 ? 'charge-item' : 'nightly-room-charge',
    itemName: LONG_ITEM,
    amountMinor: 125000 + index * 1000,
    postedAt: `2026-12-20T10:${String(index).padStart(2, '0')}:00Z`,
  }));
  const payments = Array.from({ length: 12 }, (_, index) => ({
    method: index % 2 === 0 ? 'cash' : 'card',
    amountMinor: 500000,
    paidAt: `2026-12-20T11:${String(index).padStart(2, '0')}:00Z`,
    paymentId: id('6', index + 1),
  }));
  return {
    folioId: FOLIO_ID,
    stayId: HEAVY_STAY_ID,
    balanceMinor: 7785000,
    charges,
    payments,
  };
}

async function installHeavyFixtures(page: Page): Promise<void> {
  const today = todayLocal();
  const tomorrow = addDays(today, 1);
  const rooms = heavyRooms();
  const inHouse = heavyStays(rooms, 'in-house');
  const departures = rooms.slice(0, 3).map((room, index) => ({
    stayId: id('2', 101 + index),
    reservationId: id('3', 101 + index),
    guestId: id('1', 101 + index),
    roomId: room.roomId,
    currentRoomId: room.roomId,
    state: 'closed',
    actualArrival: `${today}T08:00:00Z`,
    actualDeparture: `${today}T10:00:00Z`,
  }));
  const folio = heavyFolio();
  const reservations = Array.from({ length: 50 }, (_, index) => {
    const ref = `RSV-${String(index + 1).padStart(6, '0')}`;
    const checkedIn = index < 24;
    const state = checkedIn ? 'checked-in' : index % 8 === 0 ? 'cancelled' : 'confirmed';
    return {
      reservationRef: ref,
      roomTypeId: TYPE_IDS[index % 3] as string,
      arrivalDate: today,
      departureDate: tomorrow,
      state,
      stayId: checkedIn ? (inHouse[index]?.stayId ?? null) : null,
    };
  });
  const reservationByRef = new Map(reservations.map((entry, index) => [entry.reservationRef, { ...entry, index }]));

  await page.route('**/v1/**', async (route: Route) => {
    const request = route.request();
    const operation = new URL(request.url()).pathname.split('/').pop() ?? '';
    if (operation === 'SignIn') {
      await route.continue();
      return;
    }
    let body: Record<string, unknown> = {};
    try {
      body = (request.postDataJSON() as Record<string, unknown>) ?? {};
    } catch {
      body = {};
    }
    const json = (value: unknown) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(value),
      });
    switch (operation) {
      case 'GetHotelConfig':
        return json({
          schemaVersion: 1,
          values: {
            name: LONG_HOTEL,
            timezone: 'Asia/Ho_Chi_Minh',
            standardCheckinTime: '14:00',
            standardCheckoutTime: '12:00',
            retentionFloorDays: 30,
          },
        });
      case 'ListRoomTypes':
        return json({
          roomTypes: [
            { id: TYPE_IDS[0], name: LONG_TYPE, capacity: 2, bedType: 'double' },
            { id: TYPE_IDS[1], name: 'Standard Double', capacity: 2, bedType: 'double' },
            {
              id: TYPE_IDS[2],
              name: 'Suite Gia Đình Góc Phố Có Bếp Nhỏ, Phòng Khách Riêng, Bồn Tắm Đứng Và Khu Vực Làm Việc Yên Tĩnh',
              capacity: 4,
              bedType: 'king',
            },
          ],
        });
      case 'ListRoomsByState': {
        const state = typeof body.state === 'string' ? body.state : '';
        return json({ state, rooms: rooms.filter((room) => room.state === state) });
      }
      case 'ListArrivalsDepartures':
        return json({
          businessDate: typeof body.businessDate === 'string' ? body.businessDate : today,
          arrivals: inHouse,
          inHouse,
          departures,
        });
      case 'QueryCalendar':
        return json({
          dateFrom: typeof body.dateFrom === 'string' ? body.dateFrom : today,
          dateTo: typeof body.dateTo === 'string' ? body.dateTo : addDays(today, 6),
          reservations,
        });
      case 'GetGuest': {
        const guestId = typeof body.guestId === 'string' ? body.guestId : HEAVY_GUEST_ID;
        return json({
          id: guestId,
          guestId,
          fullName: LONG_GUEST,
          contact: {},
          preferences: {},
          notes: '',
          returningFlag: false,
          pastStayCount: 0,
        });
      }
      case 'DailySheet':
        return json({
          businessDate: today,
          arrivals: Array.from({ length: 27 }, () => ({})),
          inHouse: Array.from({ length: 24 }, () => ({})),
          departures: Array.from({ length: 3 }, () => ({})),
          openBalances: Array.from({ length: 24 }, () => ({})),
          asOf: `${today}T10:00:00Z`,
        });
      case 'CheckRoomTypeSellability':
        return json({
          roomTypeId: typeof body.roomType === 'string' ? body.roomType : TYPE_IDS[0],
          dateFrom: typeof body.dateFrom === 'string' ? body.dateFrom : today,
          dateTo: typeof body.dateTo === 'string' ? body.dateTo : today,
          totalCount: 50,
          sellableCount: 1,
          blockedRooms: [],
        });
      case 'GetStay':
        return json({
          stayId: HEAVY_STAY_ID,
          reservationId: id('3', 1),
          guestId: HEAVY_GUEST_ID,
          roomId: HEAVY_ROOM_ID,
          currentRoomId: HEAVY_ROOM_ID,
          state: 'in-house',
          actualArrival: `${today}T08:00:00Z`,
          actualDeparture: null,
        });
      case 'GetFolioBalance':
        return json(folio);
      case 'ProduceInvoice':
        return json({
          invoiceId: FOLIO_ID,
          folioId: FOLIO_ID,
          stayId: HEAVY_STAY_ID,
          balanceMinor: folio.balanceMinor,
          charges: folio.charges,
          payments: folio.payments,
          producedAt: `${today}T12:00:00Z`,
        });
      case 'ListUsers':
        return json({
          users: Array.from({ length: 25 }, (_, index) => ({
            userId: id('7', index + 1),
            displayName: `Nhân Viên ${String(index + 1).padStart(2, '0')} ${LONG_GUEST}`,
            signinIdentity: `lab.staff.${String(index + 1).padStart(2, '0')}.${'x'.repeat(28)}`,
            role: index === 0 ? 'owner' : index % 3 === 0 ? 'manager' : 'front-desk',
            locked: index > 0 && index % 9 === 0,
          })),
        });
      case 'QueryAuditLog':
        return json({
          entries: Array.from({ length: 50 }, (_, index) => ({
            at: `${today}T09:${String(index % 60).padStart(2, '0')}:00Z`,
            actor: `lab.staff.${String(index + 1).padStart(2, '0')}.${'x'.repeat(32)}`,
            action: 'config.updated',
            entity: 'hotel_profile',
            detail: '',
          })),
        });
      case 'QuotePrice':
        return json({
          roomTypeId: typeof body.roomTypeId === 'string' ? body.roomTypeId : TYPE_IDS[0],
          arrivalDate: typeof body.arrivalDate === 'string' ? body.arrivalDate : today,
          departureDate: typeof body.departureDate === 'string' ? body.departureDate : tomorrow,
          discountName: null,
          nights: [
            {
              nightDate: typeof body.arrivalDate === 'string' ? body.arrivalDate : today,
              priceMinor: 1350000,
            },
          ],
          totalMinor: 1350000,
        });
      case 'GetReservation': {
        const ref = typeof body.reservationRef === 'string' ? body.reservationRef : '';
        const entry = reservationByRef.get(ref);
        const index = entry?.index ?? 0;
        return json({
          reservationRef: ref,
          reservationId: id('8', index + 1),
          roomTypeId: entry?.roomTypeId ?? TYPE_IDS[0],
          arrivalDate: today,
          departureDate: tomorrow,
          state: entry?.state ?? 'confirmed',
          stayId: entry?.stayId ?? null,
          guest: { guestId: id('1', index + 1), fullName: LONG_GUEST },
          priceBasis: { totalMinor: 120000000 },
        });
      }
      default:
        return route.fulfill({
          status: 404,
          contentType: 'application/json',
          body: JSON.stringify({ code: 'NOT_FOUND', message: `unmocked ${operation}`, details: {}, traceId: 'test' }),
        });
    }
  });
}

async function expectLayoutSane(page: Page, screen: string): Promise<void> {
  const report = await page.evaluate(() => {
    const vw = window.innerWidth;
    const offscreen: string[] = [];
    const clipped: string[] = [];
    for (const el of document.querySelectorAll('#shell *')) {
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) === 0) {
        continue;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      // The recorded shell brand ellipsis (D-29) is the one deliberate clip.
      if (el.closest('[data-testid="shell-brand"]')) continue;
      const testid = el.getAttribute('data-testid');
      const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
      const label = `${el.tagName.toLowerCase()}${testid ? `[data-testid="${testid}"]` : ''}${cls ? `.${cls}` : ''}`;
      if (rect.right > vw + 1 || rect.left < -1) offscreen.push(label);
      const skipped = ['INPUT', 'SELECT', 'OPTION', 'TEXTAREA', 'SVG', 'PATH'];
      if (!skipped.includes(el.tagName)) {
        if (
          (style.overflowX === 'hidden' || style.overflowX === 'clip') &&
          el.scrollWidth > el.clientWidth + 1
        ) {
          clipped.push(`${label} (x ${el.scrollWidth}/${el.clientWidth})`);
        }
        if (
          (style.overflowY === 'hidden' || style.overflowY === 'clip') &&
          el.scrollHeight > el.clientHeight + 1
        ) {
          clipped.push(`${label} (y ${el.scrollHeight}/${el.clientHeight})`);
        }
      }
    }
    return {
      vw,
      scrollWidth: document.documentElement.scrollWidth,
      bodyScrollWidth: document.body.scrollWidth,
      offscreen: offscreen.slice(0, 20),
      clipped: clipped.slice(0, 20),
    };
  });
  expect(report.scrollWidth, `${screen}: document scrollWidth ${report.scrollWidth} > ${report.vw}`).toBeLessThanOrEqual(report.vw);
  expect(report.bodyScrollWidth, `${screen}: body scrollWidth ${report.bodyScrollWidth} > ${report.vw}`).toBeLessThanOrEqual(report.vw);
  expect(report.offscreen, `${screen}: elements past the 1200px viewport`).toEqual([]);
  expect(report.clipped, `${screen}: clipped text/cards`).toEqual([]);
}

async function expectNoClippedButtons(page: Page, screen: string): Promise<void> {
  const clipped = await page.evaluate(() =>
    [...document.querySelectorAll('#shell button')]
      .filter((button) => {
        const style = getComputedStyle(button);
        if (style.display === 'none' || style.visibility === 'hidden') return false;
        return button.scrollWidth > button.clientWidth + 1;
      })
      .map((button) => {
        const testid = button.getAttribute('data-testid');
        return `${testid ?? button.tagName.toLowerCase()}: ${button.scrollWidth}/${button.clientWidth}`;
      }),
  );
  expect(clipped, `${screen}: button labels must not be clipped`).toEqual([]);
}

let guard!: LoopbackGuard;

test.beforeEach(async ({ page }) => {
  guard = installLoopbackGuard(page);
  await installHeavyFixtures(page);
});

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  guard.assertClean();
});

test('Main and Rooms stay inside 1200px with 50 heavy rooms and long names', async ({ page }) => {
  await signInThroughGate(page);
  await page.goto('/app/');
  await page.getByTestId('desk-roommap').waitFor({ state: 'visible', timeout: 20000 });
  await page.waitForFunction(() => !document.querySelector('[data-testid="desk-loading"]'), undefined, {
    timeout: 20000,
  });
  await expectLayoutSane(page, 'Main');
  const mainGrids = await page.evaluate(() => {
    const board = document.querySelector('[data-testid="desk-board"]');
    const map = document.querySelector('[data-testid="desk-roommap"] .rooms-grid');
    const cards = [...document.querySelectorAll('[data-testid^="desk-roommap-room-"]')];
    return {
      boardDisplay: board ? getComputedStyle(board).display : '',
      boardColumns: board ? getComputedStyle(board).gridTemplateColumns.split(' ').filter(Boolean).length : 0,
      mapDisplay: map ? getComputedStyle(map).display : '',
      mapColumns: map ? getComputedStyle(map).gridTemplateColumns.split(' ').filter(Boolean).length : 0,
      cardCount: cards.length,
      maxCardWidth: Math.max(0, ...cards.map((card) => card.getBoundingClientRect().width)),
    };
  });
  expect(mainGrids.boardDisplay).toBe('grid');
  expect(mainGrids.boardColumns).toBe(5);
  expect(mainGrids.mapDisplay).toBe('grid');
  expect(mainGrids.mapColumns).toBe(6);
  expect(mainGrids.cardCount).toBe(50);
  expect(mainGrids.maxCardWidth).toBeLessThan(300);

  await page.goto('/app/rooms');
  await page.getByTestId('rooms-summary').waitFor({ state: 'visible', timeout: 20000 });
  await page.waitForFunction(
    () => document.querySelectorAll('[data-testid^="rooms-card-"].room-card').length === 50,
    undefined,
    { timeout: 20000 },
  );
  await expectLayoutSane(page, 'Rooms');
  const rooms = await page.evaluate(() => {
    const grid = document.querySelector('[data-testid="rooms-view"] .rooms-grid');
    const cards = [...document.querySelectorAll('[data-testid^="rooms-card-"].room-card')];
    return {
      display: grid ? getComputedStyle(grid).display : '',
      columns: grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length : 0,
      widths: cards.map((card) => Math.round(card.getBoundingClientRect().width)),
    };
  });
  expect(rooms.display).toBe('grid');
  expect(rooms.columns).toBe(6);
  expect(Math.max(...rooms.widths) - Math.min(...rooms.widths)).toBeLessThanOrEqual(1);
  expect(Math.max(...rooms.widths)).toBeLessThan(260);
});

test('Folio keeps equal 1fr 1fr columns with long title and 50 lines', async ({ page }) => {
  await signInThroughGate(page);
  await page.goto('/app/folio');
  await page.getByTestId('folio-view').waitFor({ state: 'visible', timeout: 20000 });
  await page.waitForFunction(
    () => ((document.querySelector('[data-testid="folio-stay-select"]') as HTMLSelectElement | null)?.options.length ?? 0) > 1,
    undefined,
    { timeout: 20000 },
  );
  await page.getByTestId('folio-stay-select').selectOption(HEAVY_STAY_ID);
  await page.getByTestId('folio-open').click();
  await page.getByTestId('folio-charges-card').waitFor({ state: 'visible', timeout: 20000 });
  await page.waitForFunction(
    () =>
      document.querySelectorAll('[data-testid="folio-charge-lines"] .folio-line').length >= 38 &&
      document.querySelectorAll('[data-testid="folio-payment-lines"] .folio-line').length >= 12,
    undefined,
    { timeout: 20000 },
  );
  await expectLayoutSane(page, 'Folio');
  const columns = await page.evaluate(() => {
    const charges = document.querySelector('[data-testid="folio-charges-card"]')?.getBoundingClientRect();
    const payments = document.querySelector('[data-testid="folio-payments-card"]')?.getBoundingClientRect();
    return { charges: charges?.width ?? 0, payments: payments?.width ?? 0 };
  });
  expect(columns.charges).toBeGreaterThan(400);
  expect(columns.payments).toBeGreaterThan(400);
  expect(Math.abs(columns.charges - columns.payments)).toBeLessThanOrEqual(2);
});

test('Admin and Manage keep buttons and rows unclipped with long names', async ({ page }) => {
  await signInThroughGate(page);
  await page.goto('/app/admin');
  await page.getByTestId('admin-console').waitFor({ state: 'visible', timeout: 20000 });
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="admin-user-row"]').length > 1, undefined, {
    timeout: 20000,
  });
  await expectLayoutSane(page, 'Admin');
  await expectNoClippedButtons(page, 'Admin');

  await page.goto('/app/manage');
  await page.getByTestId('manage-types').waitFor({ state: 'visible', timeout: 20000 });
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="manage-room-row"]').length === 50, undefined, {
    timeout: 20000,
  });
  await expectLayoutSane(page, 'Manage');
  await expectNoClippedButtons(page, 'Manage');
});

test('Bookings and Print stay inside 1200px with long names and long lists', async ({ page }) => {
  await signInThroughGate(page);
  await page.goto('/app/bookings');
  await page.getByTestId('bookings-view').waitFor({ state: 'visible', timeout: 20000 });
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="bookings-row"]').length > 1, undefined, {
    timeout: 30000,
  });
  await page.locator('[data-testid="bookings-row-open"]').first().click();
  await page.getByTestId('bookings-detail').waitFor({ state: 'visible', timeout: 15000 });
  await expectLayoutSane(page, 'Bookings');

  await page.goto('/app/print');
  await page.getByTestId('print-view').waitFor({ state: 'visible', timeout: 20000 });
  await page.waitForFunction(
    () => ((document.querySelector('[data-testid="print-stay-select"]') as HTMLSelectElement | null)?.options.length ?? 0) > 1,
    undefined,
    { timeout: 20000 },
  );
  await page.getByTestId('print-stay-select').selectOption(HEAVY_STAY_ID);
  await page.getByTestId('print-open').click();
  await page.getByTestId('print-folio-table').waitFor({ state: 'visible', timeout: 20000 });
  await page.getByTestId('print-invoice').click();
  await page.getByTestId('print-invoice-document').waitFor({ state: 'visible', timeout: 20000 });
  await expectLayoutSane(page, 'Print');
  const select = await page.evaluate(() => {
    const node = document.querySelector('[data-testid="print-stay-select"]') as HTMLElement;
    const parent = node.parentElement as HTMLElement;
    return {
      width: node.getBoundingClientRect().width,
      parentWidth: parent.getBoundingClientRect().width,
    };
  });
  expect(select.width).toBeLessThanOrEqual(select.parentWidth + 1);
});
