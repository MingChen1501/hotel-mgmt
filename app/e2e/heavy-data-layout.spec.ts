// Heavy-data layout robustness guard (issue #831, Refs D-49).
//
// The 1200px desk must stay inside the viewport and keep its cards,
// tables, and controls usable when realistic long names and long
// lists arrive. This spec intercepts every desk read after sign-in
// with deterministic heavy fixtures (~50 rooms, 190-character
// Vietnamese guest names, long room-type/rate-plan names, 50 folio
// lines, 60 bookings in the default range, 25 accounts, 50 audit
// rows) and asserts the fixed layout contract on every audited desk
// surface plus Print:
// - no document/body horizontal overflow or element past the viewport;
// - no clipped/cut-off text or controls (only the recorded shell
//   brand ellipsis is excluded);
// - no text/control or adjacent-target bounding-box overlaps;
// - zero-minimum grid tracks and preserved board proportions;
// - bounded selects/inputs and 100% of interactive controls at least
//   44x44 CSS px;
// - long tokens wrap inside their box (overwrap anywhere, no
//   ellipsis on identifying values);
// - usable page-level vertical scrolling with no nested scroll trap;
// - no material layout shift (CLS < 0.1) and no long task > 200 ms
//   beyond the recorded master baseline.
import { expect, test, type Page, type Route } from '@playwright/test';
import { installLoopbackGuard, type LoopbackGuard } from './loopback-guard';
import { signInThroughGate } from './desk-flow';

// Every assertion runs at the 1200px desk-kiosk width the audit uses.
test.use({ viewport: { width: 1200, height: 1000 } });

const LONG_HOTEL =
  'Lab 1445 Grand Riverside Hotel & Conference Centre - Chi Nhánh Trung Tâm Thành Phố Hồ Chí Minh';
const LONG_GUEST =
  'Khách00NguyễnThịHoàngMinhPhươngQuốcBảoTrầnVănAnLêThùyDươngKhánhLinhPhạmVănĐứcHảiThanhMai' +
  'NguyễnThịHoàngMinhPhươngQuốcBảoTrầnVănAnLêThùyDươngKhánhLinhPhạmVănĐứcHảiThanhMai';
const LONG_TYPE =
  'Phòng Deluxe Hướng Sông & Ban Công Riêng Kèm Bữa Sáng Buffet Cho Hai Người Lớn Và Trẻ Em';
const LONG_TYPE_2 =
  'Suite Gia Đình Góc Phố Có Bếp Nhỏ, Phòng Khách Riêng, Bồn Tắm Đứng Và Khu Vực Làm Việc Yên Tĩnh';
const LONG_ITEM =
  'Phụ thu dịch vụ phòng nâng cấp hướng sông và ban công riêng cho gia đình có trẻ nhỏ';
const LONG_PLAN = 'Giá Linh Hoạt Mùa Cao Điểm Cuối Tuần Có Bữa Sáng';
const LONG_TEXT_TOKENS = [LONG_GUEST, LONG_TYPE, LONG_TYPE_2, LONG_ITEM, LONG_PLAN];

const TYPE_IDS = [
  '40000000-0000-4000-8000-000000000001',
  '40000000-0000-4000-8000-000000000002',
  '40000000-0000-4000-8000-000000000003',
];
const HEAVY_STAY_ID = '20000000-0000-4000-8000-000000000001';
const HEAVY_GUEST_ID = '10000000-0000-4000-8000-000000000001';
const HEAVY_ROOM_ID = '00000000-0000-4000-8000-000000000001';
const FOLIO_ID = '50000000-0000-4000-8000-000000000001';
const LONG_ROOM_TYPE_ID = TYPE_IDS[0] as string;
const BOOKINGS_COUNT = 60;
const USERS_COUNT = 25;
const AUDIT_COUNT = 50;
const LOCALES = ['vi', 'en'] as const;
type DeskLocale = (typeof LOCALES)[number];
type GuardScreen =
  | 'Shell/nav'
  | 'Main'
  | 'Stay'
  | 'Rooms'
  | 'Book'
  | 'Folio'
  | 'Admin'
  | 'Manage'
  | 'Bookings'
  | 'Print'
  | 'Onboarding'
  | 'Onboarding step 2';

// Recorded master baseline max long-task values per screen and locale,
// copied from `docs/testing/evidence/831/measurements.json`
// (`locales.<locale>.screens.<screen>.masterBaseline.maxLongTaskMs`).
// Baseline commit `fc69f5c`: `origin/master` build served against the
// same isolated `hotel-lab-1445` heavy seed, max of two runs per
// screen. Spec G-ROB-4 caps the heavy-fixture max long task at 1.2x
// the same-screen baseline (20% regression budget).
const MASTER_BASELINE_MAX_LONG_TASK_MS: Record<DeskLocale, Record<GuardScreen, number>> = {
  vi: {
    'Shell/nav': 98,
    Main: 98,
    Stay: 72,
    Rooms: 61,
    Book: 75,
    Folio: 64,
    Admin: 88,
    Manage: 94,
    Bookings: 77,
    Print: 113,
    Onboarding: 108,
    'Onboarding step 2': 108,
  },
  en: {
    'Shell/nav': 96,
    Main: 96,
    Stay: 61,
    Rooms: 69,
    Book: 83,
    Folio: 67,
    Admin: 73,
    Manage: 76,
    Bookings: 115,
    Print: 104,
    Onboarding: 80,
    'Onboarding step 2': 80,
  },
};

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

function deskDate(iso: string, locale: DeskLocale): string {
  const [year, month, day] = iso.split('-');
  return locale === 'vi' ? `${day}/${month}/${year}` : `${month}/${day}/${year}`;
}

interface MockRoom {
  roomId: string;
  number: string;
  roomTypeId: string;
  state: string;
  floor?: string;
}

function heavyRooms(): MockRoom[] {
  const states = ['occupied', 'vacant-dirty', 'vacant-clean', 'vacant-inspected', 'out-of-order'];
  const rooms: MockRoom[] = [];
  for (let i = 0; i < 50; i++) {
    const floor = String(Math.floor(i / 8) + 1);
    const sequence = String((i % 8) + 1).padStart(2, '0');
    const state =
      i < 24 ? states[0] : i < 34 ? states[1] : i < 39 ? states[2] : i < 47 ? states[3] : states[4];
    const room: MockRoom = {
      roomId: id('0', i + 1),
      number: `${floor}${sequence}`,
      roomTypeId: TYPE_IDS[i % 3] as string,
      state: state as string,
      floor,
    };
    // One floorless room per the heavy profile (Rooms unknown-floor group).
    if (i === 49) {
      delete room.floor;
    }
    rooms.push(room);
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

function quoteNights(arrival: string, departure: string): Array<{ nightDate: string; priceMinor: number }> {
  const nights: Array<{ nightDate: string; priceMinor: number }> = [];
  let cursor = arrival;
  while (cursor < departure && nights.length < 60) {
    nights.push({ nightDate: cursor, priceMinor: 1350000 });
    cursor = addDays(cursor, 1);
  }
  if (nights.length === 0) {
    nights.push({ nightDate: arrival, priceMinor: 1350000 });
  }
  return nights;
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
  // 60 default-range bookings: 30 today + 25 tomorrow + 5 cancelled today.
  const reservations = Array.from({ length: BOOKINGS_COUNT }, (_, index) => {
    const ref = `RSV-${String(index + 1).padStart(6, '0')}`;
    const checkedIn = index < 24;
    const isCancelled = index >= 55;
    const state = checkedIn ? 'checked-in' : isCancelled ? 'cancelled' : 'confirmed';
    return {
      reservationRef: ref,
      roomTypeId: TYPE_IDS[index % 3] as string,
      arrivalDate: index < 30 || isCancelled ? today : tomorrow,
      departureDate: index < 30 || isCancelled ? tomorrow : addDays(today, 2),
      state,
      stayId: checkedIn ? (inHouse[index]?.stayId ?? null) : null,
    };
  });
  const reservationByRef = new Map(
    reservations.map((entry, index) => [entry.reservationRef, { ...entry, index }]),
  );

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
            { id: TYPE_IDS[2], name: LONG_TYPE_2, capacity: 4, bedType: 'king' },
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
      case 'IdentifyGuest':
        return json({
          guestId: HEAVY_GUEST_ID,
          fullName: typeof body.fullName === 'string' && body.fullName !== '' ? body.fullName : LONG_GUEST,
          pastStayCount: 3,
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
          users: Array.from({ length: USERS_COUNT }, (_, index) => ({
            userId: id('7', index + 1),
            displayName: `Nhân Viên ${String(index + 1).padStart(2, '0')} ${LONG_GUEST}`,
            signinIdentity: `lab.staff.${String(index + 1).padStart(2, '0')}.${'x'.repeat(28)}`,
            role: index === 0 ? 'owner' : index % 3 === 0 ? 'manager' : 'front-desk',
            locked: index > 0 && index % 9 === 0,
          })),
        });
      case 'QueryAuditLog':
        return json({
          entries: Array.from({ length: AUDIT_COUNT }, (_, index) => ({
            at: `${today}T09:${String(index % 60).padStart(2, '0')}:00Z`,
            actor: `lab.staff.${String(index + 1).padStart(2, '0')}.${'x'.repeat(32)}`,
            action: 'config.updated',
            entity: 'hotel_profile',
            detail: '',
          })),
        });
      case 'QuotePrice': {
        const roomTypeId = typeof body.roomTypeId === 'string' ? body.roomTypeId : TYPE_IDS[0];
        const arrivalDate = typeof body.arrivalDate === 'string' ? body.arrivalDate : today;
        const departureDate = typeof body.departureDate === 'string' ? body.departureDate : tomorrow;
        const nights = quoteNights(arrivalDate, departureDate);
        return json({
          roomTypeId,
          arrivalDate,
          departureDate,
          discountName: typeof body.discountName === 'string' ? body.discountName : null,
          nights,
          totalMinor: nights.length * 1350000,
        });
      }
      case 'GetReservation': {
        const ref = typeof body.reservationRef === 'string' ? body.reservationRef : '';
        const entry = reservationByRef.get(ref);
        const index = entry?.index ?? 0;
        return json({
          reservationRef: ref,
          reservationId: id('8', index + 1),
          roomTypeId: entry?.roomTypeId ?? TYPE_IDS[0],
          arrivalDate: entry?.arrivalDate ?? today,
          departureDate: entry?.departureDate ?? tomorrow,
          state: entry?.state ?? 'confirmed',
          stayId: entry?.stayId ?? null,
          guest: { guestId: id('1', index + 1), fullName: LONG_GUEST },
          priceBasis: { totalMinor: 1200000000 },
        });
      }
      default:
        return route.fulfill({
          status: 404,
          contentType: 'application/json',
          body: JSON.stringify({
            code: 'NOT_FOUND',
            message: `unmocked ${operation}`,
            details: {},
            traceId: 'test',
          }),
        });
    }
  });
}

async function setAuditLocale(page: Page, locale: DeskLocale): Promise<void> {
  await page.addInitScript((loc) => {
    window.localStorage.setItem('hotel-mgmt.desk.locale', loc);
  }, locale);
}

interface LayoutReport {
  viewportWidth: number;
  documentScrollWidth: number;
  bodyScrollWidth: number;
  horizontalOverflowPx: number;
  documentScrollHeight: number;
  offscreen: string[];
  clipped: string[];
  overflowVisible: string[];
  textControlOverlaps: string[];
  textTextOverlaps: string[];
  targetOverlaps: string[];
  controlsTotal: number;
  controlsUnder44: string[];
  longTokenIssues: string[];
  nestedScrollTrap: string[];
  scrollTest: { scrollable: boolean; scrolledY: number; scrollHeight: number; innerHeight: number };
  cls: number;
  layoutShifts: Array<{ value: number; startTime: number }>;
  longTasks: Array<{ duration: number; startTime: number }>;
  loadEventEnd: number;
}

async function collectLayoutReport(page: Page): Promise<LayoutReport> {
  return page.evaluate((tokens: string[]) => {
    const vw = window.innerWidth;
    const doc = document.documentElement;
    const body = document.body;
    const shell = document.querySelector('#shell') as HTMLElement | null;
    const root = shell ?? document.body;

    const isVisible = (el: Element): boolean => {
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) === 0) {
        return false;
      }
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    };

    const selectorOf = (el: Element | null): string => {
      if (!el) return '';
      const testid = el.getAttribute('data-testid');
      const cls =
        typeof (el as HTMLElement).className === 'string'
          ? (el as HTMLElement).className
              .trim()
              .split(/\s+/)
              .slice(0, 2)
              .join('.')
          : '';
      return `${el.tagName.toLowerCase()}${testid ? `[data-testid="${testid}"]` : ''}${cls ? `.${cls}` : ''}`;
    };

    const inScrollAncestor = (el: Element): boolean => {
      let parent = el.parentElement;
      while (parent && parent !== body && parent !== doc) {
        const style = getComputedStyle(parent);
        if (['auto', 'scroll'].includes(style.overflowX) || ['auto', 'scroll'].includes(style.overflowY)) {
          return true;
        }
        parent = parent.parentElement;
      }
      return false;
    };

    const offscreen: string[] = [];
    const clipped: string[] = [];
    const overflowVisible: string[] = [];
    const nestedScrollTrap: string[] = [];
    const formTags = new Set(['INPUT', 'SELECT', 'OPTION', 'TEXTAREA', 'SVG', 'PATH']);
    const textElements: Element[] = [];

    for (const el of Array.from(root.querySelectorAll('*'))) {
      if (!isVisible(el)) continue;
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      const label = selectorOf(el);
      if (el.closest('[data-testid="shell-brand"]')) continue;
      if (
        el.classList.contains('p-hidden-accessible') ||
        el.getAttribute('aria-hidden') === 'true' ||
        (rect.width <= 2 && rect.height <= 2)
      ) {
        continue;
      }
      const text = ((el as HTMLElement).innerText ?? '').trim();
      if (!inScrollAncestor(el) && (rect.right > vw + 1 || rect.left < -1)) {
        offscreen.push(`${label} left=${Math.round(rect.left)} right=${Math.round(rect.right)}`);
      }
      if (
        !formTags.has(el.tagName) &&
        !inScrollAncestor(el) &&
        style.overflowX === 'visible' &&
        el.scrollWidth > el.clientWidth + 1 &&
        style.whiteSpace !== 'normal'
      ) {
        overflowVisible.push(`${label} (x ${el.scrollWidth}/${el.clientWidth})`);
      }
      if (!formTags.has(el.tagName) && text.length > 0) {
        textElements.push(el);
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
        if (style.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1) {
          clipped.push(`${label} (ellipsis ${el.scrollWidth}/${el.clientWidth})`);
        }
      }
      if (
        !formTags.has(el.tagName) &&
        el.tagName !== 'HTML' &&
        el.tagName !== 'BODY' &&
        ['auto', 'scroll'].includes(style.overflowY) &&
        el.scrollHeight > el.clientHeight + 1
      ) {
        nestedScrollTrap.push(`${label} (y ${el.scrollHeight}/${el.clientHeight})`);
      }
    }

    // Clipped control labels (buttons/links), excluding native form
    // controls whose internal text scrolling is native behaviour.
    const controls = Array.from(
      root.querySelectorAll(
        'button, a[href], select, input:not([type="hidden"]), textarea, [role="button"], [role="link"], [role="tab"], summary, [tabindex]:not([tabindex="-1"])',
      ),
    ).filter(isVisible);
    const controlSet = Array.from(new Set(controls));
    for (const control of controlSet) {
      if (!['INPUT', 'SELECT', 'TEXTAREA'].includes(control.tagName)) {
        if (control.scrollWidth > control.clientWidth + 1 || control.scrollHeight > control.clientHeight + 1) {
          clipped.push(
            `${selectorOf(control)} control (${control.scrollWidth}/${control.clientWidth} x ${control.scrollHeight}/${control.clientHeight})`,
          );
        }
      }
    }

    const controlsUnder44: string[] = [];
    for (const control of controlSet) {
      if (control.closest('[data-testid="shell-brand"]')) continue;
      const rect = control.getBoundingClientRect();
      if (rect.width < 43.5 || rect.height < 43.5) {
        controlsUnder44.push(
          `${selectorOf(control)} ${Math.round(rect.width)}x${Math.round(rect.height)}`,
        );
      }
    }

    // Real bounding-box intersection probes.
    interface Box {
      left: number;
      right: number;
      top: number;
      bottom: number;
    }
    const overlap = (a: Box, b: Box): { w: number; h: number; area: number } => {
      const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      return { w, h, area: w > 0 && h > 0 ? w * h : 0 };
    };
    interface TextBox extends Box {
      parent: Element;
      text: string;
    }
    const textBoxes: TextBox[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node: Node | null = walker.nextNode();
    while (node) {
      const value = (node.nodeValue ?? '').trim();
      const parent = node.parentElement;
      if (value !== '' && parent !== null) {
        const tag = parent.tagName;
        if (
          !['SCRIPT', 'STYLE', 'NOSCRIPT', 'OPTION', 'TEXTAREA'].includes(tag) &&
          !parent.closest('[data-testid="shell-brand"]') &&
          isVisible(parent)
        ) {
          const range = document.createRange();
          range.selectNodeContents(node);
          for (const rect of Array.from(range.getClientRects())) {
            if (rect.width > 1 && rect.height > 1) {
              textBoxes.push({
                left: rect.left,
                right: rect.right,
                top: rect.top,
                bottom: rect.bottom,
                parent,
                text: value.slice(0, 50),
              });
            }
          }
        }
      }
      node = walker.nextNode();
    }
    const textTextOverlaps: string[] = [];
    const seenText = new Set<string>();
    for (let i = 0; i < textBoxes.length; i++) {
      for (let j = i + 1; j < textBoxes.length; j++) {
        const a = textBoxes[i] as TextBox;
        const b = textBoxes[j] as TextBox;
        if (a.parent === b.parent && a.text === b.text) continue;
        const hit = overlap(a, b);
        if (hit.w > 1 && hit.h > 1) {
          const key = `${a.text}|${b.text}|${Math.round(hit.w)}x${Math.round(hit.h)}`;
          if (seenText.has(key)) continue;
          seenText.add(key);
          textTextOverlaps.push(
            `"${a.text}" (${selectorOf(a.parent)}) overlaps "${b.text}" (${selectorOf(b.parent)}) by ${Math.round(hit.w)}x${Math.round(hit.h)}`,
          );
        }
      }
    }
    const textControlOverlaps: string[] = [];
    const seenTextControl = new Set<string>();
    for (const textBox of textBoxes) {
      for (const control of controlSet) {
        if (control.contains(textBox.parent)) continue;
        const rect = control.getBoundingClientRect();
        const hit = overlap(textBox, rect);
        if (hit.w > 1 && hit.h > 1) {
          const key = `${textBox.text}|${selectorOf(control)}`;
          if (seenTextControl.has(key)) continue;
          seenTextControl.add(key);
          textControlOverlaps.push(
            `"${textBox.text}" overlaps control ${selectorOf(control)} by ${Math.round(hit.w)}x${Math.round(hit.h)}`,
          );
        }
      }
    }
    const targetOverlaps: string[] = [];
    const seenTarget = new Set<string>();
    for (let i = 0; i < controlSet.length; i++) {
      for (let j = i + 1; j < controlSet.length; j++) {
        const a = controlSet[i] as Element;
        const b = controlSet[j] as Element;
        if (a.contains(b) || b.contains(a)) continue;
        const hit = overlap(a.getBoundingClientRect(), b.getBoundingClientRect());
        if (hit.w > 1 && hit.h > 1) {
          const key = `${selectorOf(a)}|${selectorOf(b)}`;
          if (seenTarget.has(key)) continue;
          seenTarget.add(key);
          targetOverlaps.push(
            `${selectorOf(a)} overlaps ${selectorOf(b)} by ${Math.round(hit.w)}x${Math.round(hit.h)}`,
          );
        }
      }
    }

    // Long-token wrap readability: any rendered text carrying one of the
    // heavy profile tokens must wrap inside its box, never ellipsize away.
    const longTokenIssues: string[] = [];
    const longElements = new Set<Element>();
    for (const el of textElements) {
      if (el.closest('[data-testid="shell-brand"]')) continue;
      if (['SELECT', 'OPTION', 'INPUT', 'TEXTAREA'].includes(el.tagName)) continue;
      const text = (el as HTMLElement).innerText ?? '';
      if (!tokens.some((token) => text.includes(token))) continue;
      // Keep the deepest text-bearing elements so parent containers do
      // not duplicate the same finding.
      if (Array.from(el.children).some((child) => tokens.some((token) => ((child as HTMLElement).innerText ?? '').includes(token)))) {
        continue;
      }
      longElements.add(el);
    }
    for (const el of longElements) {
      const style = getComputedStyle(el);
      const label = selectorOf(el);
      const wraps =
        style.overflowWrap === 'anywhere' ||
        style.overflowWrap === 'break-word' ||
        style.wordBreak === 'break-word' ||
        style.wordBreak === 'break-all';
      if (!wraps) {
        longTokenIssues.push(`${label} lacks long-token wrap (overflow-wrap=${style.overflowWrap})`);
      }
      if (style.textOverflow === 'ellipsis') {
        longTokenIssues.push(`${label} ellipsizes a long identifying value`);
      }
      if (el.scrollWidth > el.clientWidth + 1) {
        longTokenIssues.push(`${label} long token overflows (${el.scrollWidth}/${el.clientWidth})`);
      }
    }

    // Page-level scroll usability: long pages must scroll vertically at
    // the document level, with no nested trap on desk content.
    const oldX = window.scrollX;
    const oldY = window.scrollY;
    const scrollable = doc.scrollHeight > window.innerHeight + 1;
    window.scrollTo(0, doc.scrollHeight);
    const scrolledY = window.scrollY;
    window.scrollTo(oldX, oldY);
    const scrollTest = {
      scrollable,
      scrolledY,
      scrollHeight: doc.scrollHeight,
      innerHeight: window.innerHeight,
    };
    if (scrollable && scrolledY <= 0) {
      nestedScrollTrap.push('document vertical scroll did not move');
    }

    const audit = (window as unknown as { __audit?: { cls: number; shifts: Array<{ value: number; startTime: number }>; longTasks: Array<{ duration: number; startTime: number }> } }).__audit;
    const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    return {
      viewportWidth: vw,
      documentScrollWidth: doc.scrollWidth,
      bodyScrollWidth: body.scrollWidth,
      horizontalOverflowPx: Math.max(0, doc.scrollWidth - vw),
      documentScrollHeight: doc.scrollHeight,
      offscreen: offscreen.slice(0, 20),
      clipped: Array.from(new Set(clipped)).slice(0, 20),
      overflowVisible: Array.from(new Set(overflowVisible)).slice(0, 20),
      textControlOverlaps: textControlOverlaps.slice(0, 20),
      textTextOverlaps: textTextOverlaps.slice(0, 20),
      targetOverlaps: targetOverlaps.slice(0, 20),
      controlsTotal: controlSet.length,
      controlsUnder44: controlsUnder44.slice(0, 20),
      longTokenIssues: longTokenIssues.slice(0, 20),
      nestedScrollTrap: Array.from(new Set(nestedScrollTrap)).slice(0, 20),
      scrollTest,
      cls: Math.round((audit?.cls ?? 0) * 10000) / 10000,
      layoutShifts: (audit?.shifts ?? []).slice(0, 20),
      longTasks: (audit?.longTasks ?? []).slice(0, 20),
      loadEventEnd: Math.round(navigation?.loadEventEnd ?? 0),
    };
  }, LONG_TEXT_TOKENS);
}

async function assertLayoutSane(
  page: Page,
  screen: GuardScreen,
  locale: DeskLocale,
): Promise<void> {
  // Let a just-triggered field/selection/PrimeVue message transition
  // settle before measuring the painted layout.
  await page.waitForTimeout(350);
  const report = await collectLayoutReport(page);
  expect(report.horizontalOverflowPx, `${screen}: horizontal overflow px`).toBe(0);
  expect(report.documentScrollWidth, `${screen}: document scrollWidth > viewport`).toBeLessThanOrEqual(
    report.viewportWidth,
  );
  expect(report.bodyScrollWidth, `${screen}: body scrollWidth > viewport`).toBeLessThanOrEqual(
    report.viewportWidth,
  );
  expect(report.offscreen, `${screen}: elements past the 1200px viewport`).toEqual([]);
  expect(report.clipped, `${screen}: clipped text or controls`).toEqual([]);
  expect(report.overflowVisible, `${screen}: visible overflow without wrapping`).toEqual([]);
  expect(report.textControlOverlaps, `${screen}: text/control overlaps`).toEqual([]);
  expect(report.textTextOverlaps, `${screen}: text/text overlaps`).toEqual([]);
  expect(report.targetOverlaps, `${screen}: adjacent target overlaps`).toEqual([]);
  expect(report.controlsTotal, `${screen}: interactive controls counted`).toBeGreaterThan(0);
  expect(report.controlsUnder44, `${screen}: interactive controls under 44x44`).toEqual([]);
  expect(report.longTokenIssues, `${screen}: long identifying text must wrap inside its box`).toEqual([]);
  expect(report.nestedScrollTrap, `${screen}: nested scroll trap / blocked scroll`).toEqual([]);
  if (report.scrollTest.scrollable) {
    expect(report.scrollTest.scrolledY, `${screen}: page must scroll vertically`).toBeGreaterThan(0);
  }
  expect(report.cls, `${screen}: cumulative layout shift must stay below 0.1`).toBeLessThan(0.1);
  const baselineMax = MASTER_BASELINE_MAX_LONG_TASK_MS[locale][screen];
  // The G-ROB-4 baseline comparison covers the screen's heavy-data
  // interaction/render long tasks. The initial document-load script
  // evaluation is still bounded by the 200 ms ceiling below, but is not
  // compared to the lab-captured baseline because Playwright's route
  // interception forces a cold bundle evaluation per navigation that is
  // host-dependent rather than a heavy-data regression.
  const heavyTasks = report.longTasks.filter((task) => task.startTime >= report.loadEventEnd);
  const heavyMax = heavyTasks.reduce((max, task) => Math.max(max, task.duration), 0);
  const over200 = report.longTasks.filter((task) => task.duration > 200);
  expect(
    over200,
    `${screen}: no new long task over 200ms (observed ${JSON.stringify(report.longTasks)})`,
  ).toEqual([]);
  expect(
    heavyMax,
    `${screen} [${locale}]: heavy max long task ${heavyMax}ms must stay within 1.2x the recorded master baseline ${baselineMax}ms (observed ${JSON.stringify(heavyTasks)})`,
  ).toBeLessThanOrEqual(baselineMax * 1.2);
}

let guard!: LoopbackGuard;

test.beforeEach(async ({ page }) => {
  guard = installLoopbackGuard(page);
  await page.addInitScript(() => {
    const audit = { cls: 0, shifts: [] as Array<{ value: number; startTime: number }>, longTasks: [] as Array<{ duration: number; startTime: number }> };
    const describeSource = (node: Node | null): string => {
      if (!node) return '';
      const el = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : (node.parentElement as Element | null);
      if (!el) return node.nodeName;
      const testid = el.getAttribute('data-testid');
      const cls = typeof (el as HTMLElement).className === 'string' ? (el as HTMLElement).className.trim().split(/\s+/).slice(0, 2).join('.') : '';
      return `${el.tagName.toLowerCase()}${testid ? `[data-testid="${testid}"]` : ''}${cls ? '.' + cls : ''}`;
    };
    (window as unknown as { __audit: typeof audit }).__audit = audit;
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as unknown as Array<{ value?: number; hadRecentInput?: boolean; startTime: number; sources?: Array<{ node: Node | null; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }> }>) {
          if (!entry.hadRecentInput && typeof entry.value === 'number') {
            audit.cls += entry.value;
            const sources = (entry.sources ?? []).map((src) => ({
              node: describeSource(src.node),
              prev: [Math.round(src.previousRect.x), Math.round(src.previousRect.y), Math.round(src.previousRect.width), Math.round(src.previousRect.height)],
              curr: [Math.round(src.currentRect.x), Math.round(src.currentRect.y), Math.round(src.currentRect.width), Math.round(src.currentRect.height)],
            }));
            (audit.shifts as unknown as Array<Record<string, unknown>>).push({ value: entry.value, startTime: Math.round(entry.startTime), sources });
          }
        }
      }).observe({ type: 'layout-shift', buffered: true });
    } catch {
      // Layout-shift unsupported: cls stays 0.
    }
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          audit.longTasks.push({ duration: Math.round(entry.duration), startTime: Math.round(entry.startTime) });
        }
      }).observe({ type: 'longtask', buffered: true });
    } catch {
      // longtask unsupported: stay empty.
    }
  });
  await installHeavyFixtures(page);
});

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  guard.assertClean();
});

for (const locale of LOCALES) {
  test(`[${locale}] shell/nav stays a single 60px row with long hotel name`, async ({ page }) => {
    await setAuditLocale(page, locale);
    await signInThroughGate(page);
    await page.goto('/app/');
    await page.getByTestId('desk-dashboard').waitFor({ state: 'visible', timeout: 20000 });
    await page.getByTestId('desk-roommap').waitFor({ state: 'visible', timeout: 30000 });
    await page.waitForFunction(() => !document.querySelector('[data-testid="desk-loading"]'), undefined, { timeout: 20000 });
    await expect(page.getByTestId('shell-nav')).toBeVisible();
    await expect(page.getByTestId('shell-nav-rooms')).toBeVisible();
    await expect(page.getByTestId('shell-nav-bookings')).toBeVisible();
    await expect(page.getByTestId('locale-switcher')).toBeVisible();
    await expect(page.getByTestId('shell-session-trigger')).toBeVisible();
    const shell = await page.evaluate(() => {
      const nav = document.querySelector('[data-testid="shell-nav"]') as HTMLElement;
      const brand = document.querySelector('[data-testid="shell-brand"]') as HTMLElement;
      const tabs = [...document.querySelectorAll('[data-testid="shell-nav"] .shell-nav-item')];
      const navRect = nav.getBoundingClientRect();
      const brandRect = brand.getBoundingClientRect();
      const style = getComputedStyle(nav);
      return {
        navHeight: navRect.height,
        flexWrap: style.flexWrap,
        tabCount: tabs.length,
        tabsInside:
          tabs.every((tab) => {
            const rect = tab.getBoundingClientRect();
            return rect.left >= navRect.left - 1 && rect.right <= navRect.right + 1 && rect.height >= 44;
          }) &&
          navRect.left >= -1 &&
          navRect.right <= window.innerWidth + 1,
        brandInside: brandRect.left >= navRect.left - 1 && brandRect.right <= navRect.right + 1,
        brandWidth: brandRect.width,
        brandEllipsis: getComputedStyle(brand).textOverflow,
      };
    });
    expect(shell.navHeight).toBeLessThanOrEqual(61);
    expect(shell.navHeight).toBeGreaterThanOrEqual(59);
    expect(shell.flexWrap).toBe('nowrap');
    expect(shell.tabCount).toBe(9);
    expect(shell.tabsInside).toBe(true);
    expect(shell.brandInside).toBe(true);
    expect(shell.brandWidth).toBeGreaterThan(0);
    expect(shell.brandEllipsis).toBe('ellipsis');
    await assertLayoutSane(page, 'Shell/nav', locale);
  });

  test(`[${locale}] Main and Rooms stay inside 1200px with 50 heavy rooms and long names`, async ({ page }) => {
    await setAuditLocale(page, locale);
    await signInThroughGate(page);
    await page.goto('/app/');
    await page.getByTestId('desk-roommap').waitFor({ state: 'visible', timeout: 20000 });
    await page.waitForFunction(() => !document.querySelector('[data-testid="desk-loading"]'), undefined, { timeout: 20000 });
    await assertLayoutSane(page, 'Main', locale);

    const mainGrids = await page.evaluate((untilText) => {
      const board = document.querySelector('[data-testid="desk-board"]');
      const map = document.querySelector('[data-testid="desk-roommap"] .rooms-grid');
      const cardsGrid = document.querySelector('.desk-cards');
      const cards = [...document.querySelectorAll('[data-testid^="desk-roommap-room-"]')];
      const columnsOf = (node: Element | null): number =>
        node ? getComputedStyle(node).gridTemplateColumns.split(' ').filter(Boolean).length : 0;
      const inhouseCells = [...document.querySelectorAll('[data-testid="desk-inhouse-table"] td')];
      const inhouseText = document.querySelector('[data-testid="desk-inhouse-table"]')?.textContent ?? '';
      return {
        cardsColumns: columnsOf(cardsGrid),
        boardDisplay: board ? getComputedStyle(board).display : '',
        boardColumns: columnsOf(board),
        mapDisplay: map ? getComputedStyle(map).display : '',
        mapColumns: columnsOf(map),
        cardCount: cards.length,
        maxCardWidth: Math.max(0, ...cards.map((card) => card.getBoundingClientRect().width)),
        inhouseCellCount: inhouseCells.length,
        inhouseHasDepartureDate: inhouseText.includes(untilText),
      };
    }, locale === 'vi' ? 'đến' : 'until');
    expect(mainGrids.cardsColumns).toBe(3);
    expect(mainGrids.boardDisplay).toBe('grid');
    expect(mainGrids.boardColumns).toBe(5);
    expect(mainGrids.mapDisplay).toBe('grid');
    expect(mainGrids.mapColumns).toBe(6);
    expect(mainGrids.cardCount).toBe(50);
    expect(mainGrids.maxCardWidth).toBeLessThan(300);
    expect(mainGrids.inhouseCellCount).toBeGreaterThanOrEqual(48);
    expect(mainGrids.inhouseHasDepartureDate).toBe(true);

    await page.goto('/app/rooms');
    await page.getByTestId('rooms-summary').waitFor({ state: 'visible', timeout: 20000 });
    await page.waitForFunction(
      () => document.querySelectorAll('[data-testid^="rooms-card-"].room-card').length === 50,
      undefined,
      { timeout: 20000 },
    );
    await assertLayoutSane(page, 'Rooms', locale);
    const rooms = await page.evaluate(() => {
      const grid = document.querySelector('[data-testid="rooms-view"] .rooms-grid');
      const cards = [...document.querySelectorAll('[data-testid^="rooms-card-"].room-card')];
      const widths = cards.map((card) => Math.round(card.getBoundingClientRect().width));
      const cardContainersOk = cards.every((card) => {
        const cardRect = card.getBoundingClientRect();
        const controls = [...card.querySelectorAll('button, .p-tag')];
        return controls.every((control) => {
          const rect = control.getBoundingClientRect();
          return rect.left >= cardRect.left - 1 && rect.right <= cardRect.right + 1;
        });
      });
      return {
        display: grid ? getComputedStyle(grid).display : '',
        columns: grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length : 0,
        widths,
        cardContainersOk,
      };
    });
    expect(rooms.display).toBe('grid');
    expect(rooms.columns).toBe(6);
    expect(Math.max(...rooms.widths) - Math.min(...rooms.widths)).toBeLessThanOrEqual(1);
    expect(Math.max(...rooms.widths)).toBeLessThan(260);
    expect(rooms.cardContainersOk).toBe(true);
  });

  test(`[${locale}] Stay and Book keep long names bounded in panels and selects`, async ({ page }) => {
    await setAuditLocale(page, locale);
    await signInThroughGate(page);
    await page.goto('/app/stay');
    await page.getByTestId('stay-panels').waitFor({ state: 'visible', timeout: 20000 });
    await page.waitForFunction(
      () => {
        const select = document.querySelector('[data-testid="stay-checkin-arrival"]') as HTMLSelectElement | null;
        return (select?.options.length ?? 0) > 1;
      },
      undefined,
      { timeout: 20000 },
    );
    const arrival = page.getByTestId('stay-checkin-arrival');
    const arrivals = await arrival.locator('option').evaluateAll((options) =>
      options.map((option) => (option as HTMLOptionElement).value).filter((value) => value !== ''),
    );
    if (arrivals.length > 0) {
      await arrival.selectOption(arrivals[0] as string);
    }
    const checkout = page.getByTestId('stay-checkout-stay');
    const checkoutOptions = await checkout.locator('option').evaluateAll((options) =>
      options.map((option) => (option as HTMLOptionElement).value).filter((value) => value !== ''),
    );
    if (checkoutOptions.length > 0) {
      await checkout.selectOption(checkoutOptions[0] as string);
    }
    await assertLayoutSane(page, 'Stay', locale);
    const stay = await page.evaluate(() => {
      const panels = document.querySelector('[data-testid="stay-panels"]') as HTMLElement;
      const checkin = document.querySelector('[data-testid="stay-checkin-card"]') as HTMLElement;
      const checkoutCard = document.querySelector('[data-testid="stay-checkout-card"]') as HTMLElement;
      const selects = [...document.querySelectorAll('[data-testid="stay-view"] select')];
      const columnCount = getComputedStyle(panels).gridTemplateColumns.split(' ').filter(Boolean).length;
      return {
        display: getComputedStyle(panels).display,
        columnCount,
        checkinWidth: checkin.getBoundingClientRect().width,
        checkoutWidth: checkoutCard.getBoundingClientRect().width,
        selectsBounded: selects.every((select) => {
          const parent = select.parentElement as HTMLElement;
          return select.getBoundingClientRect().width <= parent.getBoundingClientRect().width + 1;
        }),
      };
    });
    expect(stay.display).toBe('grid');
    expect(stay.columnCount).toBe(2);
    expect(Math.abs(stay.checkinWidth - stay.checkoutWidth)).toBeLessThanOrEqual(2);
    expect(stay.selectsBounded).toBe(true);

    await page.goto('/app/book');
    await page.getByTestId('book-view').waitFor({ state: 'visible', timeout: 20000 });
    await page.waitForFunction(
      () => {
        const select = document.querySelector('[data-testid="book-room-type-id"]') as HTMLSelectElement | null;
        return (select?.options.length ?? 0) > 1;
      },
      undefined,
      { timeout: 20000 },
    );
    await page.getByTestId('book-guest-name').fill(LONG_GUEST);
    await page.getByTestId('book-find-guest').click();
    await expect(page.getByTestId('book-guest-status')).toContainText(LONG_GUEST);
    const arrivalIso = addDays(todayLocal(), 1);
    const departureIso = addDays(todayLocal(), 3);
    await page.getByTestId('book-arrival-date').fill(deskDate(arrivalIso, locale));
    await page.getByTestId('book-arrival-date').press('Tab');
    await page.getByTestId('book-departure-date').fill(deskDate(departureIso, locale));
    await page.getByTestId('book-departure-date').press('Tab');
    await page.getByTestId('book-room-type-id').selectOption(LONG_ROOM_TYPE_ID);
    await page.getByTestId('book-quote').click();
    await page.getByTestId('book-quote-section').waitFor({ state: 'visible', timeout: 15000 });
    await assertLayoutSane(page, 'Book', locale);
    const book = await page.evaluate(() => {
      const layout = document.querySelector('[data-testid="book-layout"]') as HTMLElement;
      const stayGrid = document.querySelector('.book-stay-grid') as HTMLElement;
      const guestCard = document.querySelector('[data-testid="book-guest-card"]') as HTMLElement;
      const quoteCard = document.querySelector('[data-testid="book-quote-card"]') as HTMLElement;
      const controls = [...document.querySelectorAll('[data-testid="book-view"] label input, [data-testid="book-view"] label select')];
      return {
        layoutDisplay: getComputedStyle(layout).display,
        layoutColumns: getComputedStyle(layout).gridTemplateColumns.split(' ').filter(Boolean).length,
        guestWidth: guestCard.getBoundingClientRect().width,
        quoteWidth: quoteCard.getBoundingClientRect().width,
        stayColumns: getComputedStyle(stayGrid).gridTemplateColumns.split(' ').filter(Boolean).length,
        controlsBounded: controls.every((control) => {
          const parent = control.closest('label') as HTMLElement;
          return control.getBoundingClientRect().width <= parent.getBoundingClientRect().width + 1;
        }),
      };
    });
    expect(book.layoutDisplay).toBe('grid');
    expect(book.layoutColumns).toBe(2);
    expect(book.guestWidth).toBeGreaterThan(book.quoteWidth);
    expect(book.stayColumns).toBe(4);
    expect(book.controlsBounded).toBe(true);
  });

  test(`[${locale}] Folio keeps equal 1fr 1fr columns with long title and 50 lines`, async ({ page }) => {
    await setAuditLocale(page, locale);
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
    await assertLayoutSane(page, 'Folio', locale);
    const columns = await page.evaluate(() => {
      const charges = document.querySelector('[data-testid="folio-charges-card"]')?.getBoundingClientRect();
      const payments = document.querySelector('[data-testid="folio-payments-card"]')?.getBoundingClientRect();
      const layout = document.querySelector('[data-testid="folio-layout"]') as HTMLElement;
      return {
        charges: charges?.width ?? 0,
        payments: payments?.width ?? 0,
        gridColumns: getComputedStyle(layout).gridTemplateColumns.split(' ').filter(Boolean).length,
      };
    });
    expect(columns.gridColumns).toBe(2);
    expect(columns.charges).toBeGreaterThan(400);
    expect(columns.payments).toBeGreaterThan(400);
    expect(Math.abs(columns.charges - columns.payments)).toBeLessThanOrEqual(2);
  });

  test(`[${locale}] Admin and Manage keep buttons and rows unclipped with long names`, async ({ page }) => {
    await setAuditLocale(page, locale);
    await signInThroughGate(page);
    await page.goto('/app/admin');
    await page.getByTestId('admin-console').waitFor({ state: 'visible', timeout: 20000 });
    await page.waitForFunction(
      () =>
        document.querySelectorAll('[data-testid="admin-user-row"]').length === 25 &&
        document.querySelectorAll('[data-testid="admin-audit-row"]').length === 50,
      undefined,
      { timeout: 20000 },
    );
    await assertLayoutSane(page, 'Admin', locale);
    const admin = await page.evaluate(() => {
      const top = document.querySelector('.admin-grid-top') as HTMLElement;
      const bottom = document.querySelector('.admin-grid-bottom') as HTMLElement;
      const users = document.querySelector('[data-testid="admin-users-card"]') as HTMLElement;
      const create = document.querySelector('[data-testid="admin-create-card"]') as HTMLElement;
      const config = document.querySelector('[data-testid="admin-config-card"]') as HTMLElement;
      const audit = document.querySelector('[data-testid="admin-audit-card"]') as HTMLElement;
      return {
        topColumns: getComputedStyle(top).gridTemplateColumns.split(' ').filter(Boolean).length,
        bottomColumns: getComputedStyle(bottom).gridTemplateColumns.split(' ').filter(Boolean).length,
        usersWidth: users.getBoundingClientRect().width,
        createWidth: create.getBoundingClientRect().width,
        configWidth: config.getBoundingClientRect().width,
        auditWidth: audit.getBoundingClientRect().width,
      };
    });
    expect(admin.topColumns).toBe(2);
    expect(admin.bottomColumns).toBe(2);
    expect(admin.usersWidth).toBeGreaterThan(admin.createWidth);
    expect(Math.abs(admin.configWidth - admin.auditWidth)).toBeLessThanOrEqual(2);

    await page.goto('/app/manage');
    await page.getByTestId('manage-types').waitFor({ state: 'visible', timeout: 20000 });
    await page.waitForFunction(
      () => document.querySelectorAll('[data-testid="manage-room-row"]').length === 50,
      undefined,
      { timeout: 20000 },
    );
    await page.getByTestId('manage-rate-type').selectOption(LONG_ROOM_TYPE_ID);
    await page.getByTestId('manage-rate-plan').fill(LONG_PLAN);
    await page.getByTestId('manage-rate-from').fill(deskDate(addDays(todayLocal(), 1), locale));
    await page.getByTestId('manage-rate-from').press('Tab');
    await page.getByTestId('manage-rate-to').fill(deskDate(addDays(todayLocal(), 7), locale));
    await page.getByTestId('manage-rate-to').press('Tab');
    await page.getByTestId('manage-rate-read').click();
    await page.getByTestId('manage-rate-grid').waitFor({ state: 'visible', timeout: 20000 });
    await page.waitForFunction(
      () => document.querySelectorAll('[data-testid="manage-rate-cell"]').length === 7,
      undefined,
      { timeout: 20000 },
    );
    await assertLayoutSane(page, 'Manage', locale);
    const manage = await page.evaluate(() => {
      const types = document.querySelector('.manage-grid-types') as HTMLElement;
      const cards = [...document.querySelectorAll('.manage-grid-types > *')].map(
        (node) => node.getBoundingClientRect().width,
      );
      const rateGrid = document.querySelector('[data-testid="manage-rate-grid"]') as HTMLElement;
      const labelledControls = [...document.querySelectorAll('[data-testid="manage-view"] label input, [data-testid="manage-view"] label select')];
      const rowControls = [...document.querySelectorAll('[data-testid="manage-room-row"] input, [data-testid="manage-room-row"] select, [data-testid="manage-room-row"] .p-button')];
      const within = (control: Element, container: Element): boolean => {
        const rect = control.getBoundingClientRect();
        const box = container.getBoundingClientRect();
        return rect.left >= box.left - 1 && rect.right <= box.right + 1;
      };
      return {
        typeColumns: getComputedStyle(types).gridTemplateColumns.split(' ').filter(Boolean).length,
        typeLeftWidth: cards[0] ?? 0,
        typeRightWidth: cards[1] ?? 0,
        rateColumns: getComputedStyle(rateGrid).gridTemplateColumns.split(' ').filter(Boolean).length,
        controlsBounded: labelledControls.every((control) => within(control, control.closest('label') as Element))
          && rowControls.every((control) => within(control, control.closest('[data-testid="manage-room-row"]') as Element)),
      };
    });
    expect(manage.typeColumns).toBe(2);
    expect(manage.typeLeftWidth).toBeGreaterThan(manage.typeRightWidth);
    expect(manage.rateColumns).toBe(7);
    expect(manage.controlsBounded).toBe(true);
  });

  test(`[${locale}] Bookings and Print stay inside 1200px with long names and long lists`, async ({ page }) => {
    await setAuditLocale(page, locale);
    await signInThroughGate(page);
    await page.goto('/app/bookings');
    await page.getByTestId('bookings-view').waitFor({ state: 'visible', timeout: 20000 });
    await page.waitForFunction(
      (expected) => document.querySelectorAll('[data-testid="bookings-row"]').length === expected,
      50,
      { timeout: 30000 },
    );
    await page.locator('[data-testid="bookings-row-open"]').first().click();
    await page.getByTestId('bookings-detail').waitFor({ state: 'visible', timeout: 15000 });
    await assertLayoutSane(page, 'Bookings', locale);
    const bookings = await page.evaluate(() => {
      const row = document.querySelector('[data-testid="bookings-row"]') as HTMLElement;
      const header = document.querySelector('[data-testid="bookings-header"]') as HTMLElement;
      const detail = document.querySelector('[data-testid="bookings-detail"]') as HTMLElement;
      const detailValues = [...document.querySelectorAll('[data-testid="bookings-detail"] dd')];
      return {
        rowDisplay: getComputedStyle(row).display,
        rowColumns: getComputedStyle(row).gridTemplateColumns.split(' ').filter(Boolean).length,
        headerColumns: getComputedStyle(header).gridTemplateColumns.split(' ').filter(Boolean).length,
        detailWidth: detail.getBoundingClientRect().width,
        detailInside: detailValues.every((value) => {
          const rect = value.getBoundingClientRect();
          return rect.right <= detail.getBoundingClientRect().right + 1;
        }),
      };
    });
    expect(bookings.rowDisplay).toBe('grid');
    expect(bookings.rowColumns).toBe(8);
    expect(bookings.headerColumns).toBe(8);
    expect(bookings.detailInside).toBe(true);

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
    await assertLayoutSane(page, 'Print', locale);
    const print = await page.evaluate(() => {
      const select = document.querySelector('[data-testid="print-stay-select"]') as HTMLElement;
      const parent = select.parentElement as HTMLElement;
      const table = document.querySelector('[data-testid="print-folio-table"]') as HTMLElement;
      const card = table.closest('.p-card') as HTMLElement | null;
      return {
        selectWidth: select.getBoundingClientRect().width,
        parentWidth: parent.getBoundingClientRect().width,
        tableWidth: table.getBoundingClientRect().width,
        cardWidth: card?.getBoundingClientRect().width ?? window.innerWidth,
      };
    });
    expect(print.selectWidth).toBeLessThanOrEqual(print.parentWidth + 1);
    expect(print.tableWidth).toBeLessThanOrEqual(print.cardWidth + 1);
  });

  test(`[${locale}] Onboarding stays inside the 560px column with a long hotel name`, async ({ page }) => {
    await setAuditLocale(page, locale);
    let configReads = 0;
    await page.route('**/v1/admin/GetHotelConfig', (route) => {
      configReads += 1;
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ schemaVersion: 1, values: { name: '' } }),
      });
    });
    await page.route('**/v1/admin/UpdateHotelConfig', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ schemaVersion: 1, values: { name: LONG_HOTEL } }),
      }),
    );
    await signInThroughGate(page);
    await page.goto('/app/onboarding');
    await expect(page.getByTestId('onboarding-view')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('shell-setup-header')).toBeVisible();
    expect(configReads, 'onboarding gate must consult GetHotelConfig').toBeGreaterThan(0);
    expect(page.url(), 'unconfigured onboarding must stay on /app/onboarding').toContain('/app/onboarding');
    await page.getByTestId('onboarding-hotel-name').fill(LONG_HOTEL);
    await assertLayoutSane(page, 'Onboarding', locale);
    await page.getByTestId('onboarding-continue').click();
    await page.getByTestId('onboarding-step-2').waitFor({ state: 'visible', timeout: 15000 });
    await assertLayoutSane(page, 'Onboarding step 2', locale);
    const onboarding = await page.evaluate(() => {
      const view = document.querySelector('[data-testid="onboarding-view"]') as HTMLElement;
      const card = document.querySelector('.onboarding-card') as HTMLElement;
      const controls = [...document.querySelectorAll('[data-testid="onboarding-view"] input, [data-testid="onboarding-view"] select')];
      return {
        viewWidth: view.getBoundingClientRect().width,
        cardWidth: card.getBoundingClientRect().width,
        controlsBounded: controls.every((control) => {
          const rect = control.getBoundingClientRect();
          return rect.left >= card.getBoundingClientRect().left - 1 && rect.right <= card.getBoundingClientRect().right + 1;
        }),
      };
    });
    expect(onboarding.viewWidth).toBeLessThanOrEqual(560);
    expect(onboarding.viewWidth).toBeGreaterThan(540);
    expect(onboarding.controlsBounded).toBe(true);
  });
}
