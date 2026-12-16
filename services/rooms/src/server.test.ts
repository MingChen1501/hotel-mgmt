import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { createServiceServer } from "./server.js";
import { HttpError } from "./errors.js";
import { msg } from "./messages.js";
import {
  type RoomStoreAPI,
  ALLOWED_TRANSITIONS,
  RoomStore,
  requireFeatures,
} from "./store.js";

const TOKEN = "skeleton-test-token";

async function request(
  port: number,
  method: string,
  path: string,
  body?: unknown,
  token: string | null = TOKEN,
): Promise<{ status: number; body: unknown }> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token !== null) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  const res = await fetch(`http://127.0.0.1:${port}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

async function withServer(
  run: (port: number) => Promise<void>,
  store?: RoomStoreAPI,
): Promise<void> {
  const server = createServiceServer("rooms", store);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const port = (server.address() as { port: number }).port;
  try {
    await run(port);
  } finally {
    server.close();
  }
}

// #643 / BR-65: the recorded audit actor is the authenticated session,
// never the request's actor; a disagreeing value survives only as the
// additive requestActor annotation on a JSON outbox payload.
type RoomOutboxEntry = { eventType: string; payload: Record<string, unknown>; createdBy: string };
type RoomHistoryEntry = { createdBy: string; oldState: string; newState: string };

function roomsInternals(store: RoomStore): {
  outbox: RoomOutboxEntry[];
  history: RoomHistoryEntry[];
  blocks: { createdBy: string }[];
} {
  return store as unknown as {
    outbox: RoomOutboxEntry[];
    history: RoomHistoryEntry[];
    blocks: { createdBy: string }[];
  };
}

async function seedVacantRoom(store: RoomStore): Promise<void> {
  await store.upsertRoomType({ name: "Deluxe", actor: "manager" }, TOKEN);
  await store.upsertRoom({ number: "101", roomType: "Deluxe", actor: "manager" }, TOKEN);
}

describe("session-derived audit actor (#643)", () => {
  it("records the session token on UpsertRoomType (SEC6)", async () => {
    const store = new RoomStore();
    await withServer(async (port) => {
      const created = await request(port, "POST", "/v1/rooms/UpsertRoomType", {
        name: "Deluxe",
        actor: "mallory",
      });
      assert.equal(created.status, 200);
      const event = roomsInternals(store).outbox.find((entry) => entry.eventType === "room-upserted");
      assert.ok(event);
      assert.equal(event.payload["actor"], TOKEN);
      assert.equal(event.payload["requestActor"], "mallory");
      assert.equal(event.createdBy, TOKEN);
    }, store);
  });

  it("records the session token on UpsertRoom (SEC7)", async () => {
    const store = new RoomStore();
    await store.upsertRoomType({ name: "Deluxe", actor: "manager" }, TOKEN);
    await withServer(async (port) => {
      const created = await request(port, "POST", "/v1/rooms/UpsertRoom", {
        number: "101",
        roomType: "Deluxe",
        actor: "mallory",
      });
      assert.equal(created.status, 200);
      const event = roomsInternals(store).outbox.at(-1);
      assert.ok(event);
      assert.equal(event.eventType, "room-upserted");
      assert.deepEqual(Object.keys(event.payload).sort(), ["requestActor", "roomNumber", "roomTypeId"]);
      assert.equal(event.payload["requestActor"], "mallory");
      assert.equal(event.createdBy, TOKEN);
    }, store);
  });

  it("records the session token in state history and the outbox on UpdateRoomState (SEC8, SEC30)", async () => {
    const store = new RoomStore();
    await seedVacantRoom(store);
    await withServer(async (port) => {
      const changed = await request(port, "POST", "/v1/rooms/UpdateRoomState", {
        roomNumber: "101",
        newState: "occupied",
        actor: "mallory",
      });
      assert.equal(changed.status, 200);
      const state = roomsInternals(store);
      const history = state.history.at(-1);
      assert.ok(history);
      assert.equal(history.createdBy, TOKEN);
      assert.deepEqual(Object.keys(history).sort(), ["createdAt", "createdBy", "newState", "oldState", "roomId"]);
      const event = state.outbox.at(-1);
      assert.ok(event);
      assert.equal(event.payload["actor"], TOKEN);
      assert.equal(event.payload["requestActor"], "mallory");
      assert.equal(event.createdBy, TOKEN);
    }, store);
  });

  it("records the session token on AssignRoom (SEC9)", async () => {
    const store = new RoomStore();
    await seedVacantRoom(store);
    await withServer(async (port) => {
      const assigned = await request(port, "POST", "/v1/rooms/AssignRoom", {
        roomNumber: "101",
        businessDate: "2026-11-01",
        stayLink: "stay-1",
        actor: "mallory",
      });
      assert.equal(assigned.status, 200);
      const state = roomsInternals(store);
      assert.equal(state.history.at(-1)?.createdBy, TOKEN);
      assert.equal(state.outbox.at(-1)?.payload["actor"], TOKEN);
      assert.equal(state.outbox.at(-1)?.payload["requestActor"], "mallory");
    }, store);
  });

  it("records the session token on ReleaseRoom (SEC10)", async () => {
    const store = new RoomStore();
    await seedVacantRoom(store);
    await store.assignRoom(
      { roomNumber: "101", businessDate: "2026-11-01", stayLink: "stay-1", actor: "front-desk" },
      TOKEN,
    );
    await withServer(async (port) => {
      const released = await request(port, "POST", "/v1/rooms/ReleaseRoom", {
        roomNumber: "101",
        actor: "mallory",
      });
      assert.equal(released.status, 200);
      const state = roomsInternals(store);
      assert.equal(state.history.at(-1)?.createdBy, TOKEN);
      assert.equal(state.outbox.at(-1)?.payload["actor"], TOKEN);
      assert.equal(state.outbox.at(-1)?.payload["requestActor"], "mallory");
    }, store);
  });

  it("records the session token on the block row and outbox on BlockRoom (SEC11)", async () => {
    const store = new RoomStore();
    await seedVacantRoom(store);
    await withServer(async (port) => {
      const blocked = await request(port, "POST", "/v1/rooms/BlockRoom", {
        roomNumber: "101",
        dateFrom: "2026-11-01",
        dateTo: "2026-11-05",
        reason: "Plumbing repair",
        actor: "mallory",
      });
      assert.equal(blocked.status, 200);
      const state = roomsInternals(store);
      assert.equal(state.blocks[0]?.createdBy, TOKEN);
      assert.equal(state.outbox.at(-1)?.payload["actor"], TOKEN);
      assert.equal(state.outbox.at(-1)?.payload["requestActor"], "mallory");
    }, store);
  });

  it("records the session token on ReleaseBlock (SEC12)", async () => {
    const store = new RoomStore();
    await seedVacantRoom(store);
    await store.blockRoom(
      { roomNumber: "101", dateFrom: "2026-11-01", dateTo: "2026-11-05", reason: "Plumbing repair", actor: "manager" },
      TOKEN,
    );
    await withServer(async (port) => {
      const released = await request(port, "POST", "/v1/rooms/ReleaseBlock", {
        roomNumber: "101",
        dateFrom: "2026-11-01",
        dateTo: "2026-11-05",
        actor: "mallory",
      });
      assert.equal(released.status, 200);
      const event = roomsInternals(store).outbox.at(-1);
      assert.ok(event);
      assert.equal(event.payload["actor"], TOKEN);
      assert.equal(event.payload["requestActor"], "mallory");
    }, store);
  });

  it("keeps an honest payload byte-identical with no requestActor key (SEC29)", async () => {
    const store = new RoomStore();
    await withServer(async (port) => {
      const created = await request(port, "POST", "/v1/rooms/UpsertRoomType", {
        name: "Deluxe",
        actor: TOKEN,
      });
      assert.equal(created.status, 200);
      const event = roomsInternals(store).outbox.at(-1);
      assert.ok(event);
      assert.deepEqual(Object.keys(event.payload).sort(), ["actor", "name", "roomTypeId"]);
      // UpsertRoom's own payload never carries an `actor` key: the
      // session lives on the outbox `created_by`, so both twins keep
      // the same key set (AC-SEC-2/AC-SEC-5, B2).
      const room = await request(port, "POST", "/v1/rooms/UpsertRoom", {
        number: "101",
        roomType: "Deluxe",
        actor: TOKEN,
      });
      assert.equal(room.status, 200);
      const roomEvent = roomsInternals(store).outbox.at(-1);
      assert.ok(roomEvent);
      assert.deepEqual(Object.keys(roomEvent.payload).sort(), ["roomNumber", "roomTypeId"]);
      assert.equal(roomEvent.createdBy, TOKEN);
    }, store);
  });

  it("keeps the missing-actor refusal and adds no disagreement refusal (SEC31)", async () => {
    await withServer(async (port) => {
      const missing = await request(port, "POST", "/v1/rooms/UpsertRoomType", { name: "Deluxe" });
      assert.equal(missing.status, 400);
      assert.equal((missing.body as { code: string }).code, "VALIDATION_FAILED");
      assert.equal((missing.body as { details: { field: string } }).details.field, "actor");
    }, new RoomStore());
  });
});

describe("health", () => {
  it("answers /healthz with the service identity", async () => {
    await withServer(async (port) => {
      const { status, body } = await request(port, "GET", "/healthz");
      assert.equal(status, 200);
      assert.deepEqual(body, { service: "rooms", status: "ok" });
    });
  });

  it("refuses unknown paths with the NOT_FOUND envelope", async () => {
    await withServer(async (port) => {
      const { status, body } = await request(port, "GET", "/v1/rooms/CheckIn");
      assert.equal(status, 404);
      assert.equal((body as { code: string }).code, "NOT_FOUND");
    });
  });
});

describe("desk loop", () => {
  it("refuses /v1 calls without a session token", async () => {
    await withServer(async (port) => {
      const { status, body } = await request(port, "POST", "/v1/rooms/ListRoomsByState", { state: "occupied" }, null);
      assert.equal(status, 401);
      assert.equal((body as { code: string }).code, "UNAUTHENTICATED");
    });
  });

  it("creates a room type and room, then reports sellability", async () => {
    await withServer(async (port) => {
      const typeRes = await request(port, "POST", "/v1/rooms/UpsertRoomType", {
        name: "Deluxe",
        capacity: 2,
        bedType: "king",
        features: {},
        actor: "manager",
      });
      assert.equal(typeRes.status, 200);

      const roomRes = await request(port, "POST", "/v1/rooms/UpsertRoom", {
        number: "101",
        roomType: "Deluxe",
        floor: "1",
        actor: "manager",
      });
      assert.equal(roomRes.status, 200);
      assert.equal((roomRes.body as { state: string }).state, "vacant-inspected");

      const sell = await request(port, "POST", "/v1/rooms/CheckRoomTypeSellability", {
        roomType: "Deluxe",
        dateFrom: "2026-11-01",
        dateTo: "2026-11-03",
      });
      assert.equal(sell.status, 200);
      assert.deepEqual(sell.body, {
        roomTypeId: (typeRes.body as { id: string }).id,
        dateFrom: "2026-11-01",
        dateTo: "2026-11-03",
        totalCount: 1,
        sellableCount: 1,
        blockedRooms: [],
      });
    });
  });

  it("lists room types with names for the desk picker", async () => {
    await withServer(async (port) => {
      // Name order keeps the desk picker stable (issue #372).
      for (const name of ["Standard", "Deluxe"]) {
        const created = await request(port, "POST", "/v1/rooms/UpsertRoomType", {
          name,
          capacity: 2,
          actor: "manager",
        });
        assert.equal(created.status, 200);
      }
      const { status, body } = await request(port, "POST", "/v1/rooms/ListRoomTypes", {});
      assert.equal(status, 200);
      const types = (body as { roomTypes: Array<{ id: string; name: string }> }).roomTypes;
      assert.deepEqual(
        types.map((type) => type.name),
        ["Deluxe", "Standard"],
      );
      for (const type of types) {
        assert.match(type.id, /^[0-9a-f-]{36}$/);
      }
    });
  });

  it("lists no room types for a property with none defined", async () => {
    await withServer(async (port) => {
      const { status, body } = await request(port, "POST", "/v1/rooms/ListRoomTypes", {});
      assert.equal(status, 200);
      assert.deepEqual((body as { roomTypes: unknown[] }).roomTypes, []);
    });
  });

  it("refuses an unknown room type with NOT_FOUND", async () => {
    await withServer(async (port) => {
      const { status, body } = await request(port, "POST", "/v1/rooms/UpsertRoom", {
        number: "999",
        roomType: "NoSuchType",
        actor: "manager",
      });
      assert.equal(status, 404);
      assert.equal((body as { code: string }).code, "NOT_FOUND");
    });
  });

  it("defines rooms as owner and shows them in inventory and availability", async () => {
    // FR-ADM-3: the owner defines the property's rooms, types, and
    // capacity; the rooms appear in the inventory, in availability,
    // and (via the e2e desk loop, which books a defined type and
    // reads it back on the calendar) in calendar uptake. The owner
    // actor is what distinguishes this guard from the FR-RMS-4
    // manager-side setup coverage.
    await withServer(async (port) => {
      const typeRes = await request(port, "POST", "/v1/rooms/UpsertRoomType", {
        name: "Family",
        capacity: 4,
        bedType: "queen",
        features: { extraBed: true },
        actor: "owner",
      });
      assert.equal(typeRes.status, 200);
      assert.equal((typeRes.body as { capacity: number }).capacity, 4);
      const typeId = (typeRes.body as { id: string }).id;
      assert.ok(typeId);

      const roomRes = await request(port, "POST", "/v1/rooms/UpsertRoom", {
        number: "301",
        roomType: "Family",
        floor: "3",
        actor: "owner",
      });
      assert.equal(roomRes.status, 200);
      assert.equal((roomRes.body as { state: string }).state, "vacant-inspected");
      const roomId = (roomRes.body as { id: string }).id;
      assert.match(roomId, /^[0-9a-f-]{36}$/i);

      const inventory = await request(port, "POST", "/v1/rooms/ListRoomsByState", {
        state: "vacant-inspected",
      });
      assert.equal(inventory.status, 200);
      const rooms = (inventory.body as { rooms: { roomId: string; number: string; roomTypeId: string }[] }).rooms;
      assert.ok(rooms.some((room) => room.number === "301" && room.roomTypeId === typeId && room.roomId === roomId));

      const sell = await request(port, "POST", "/v1/rooms/CheckRoomTypeSellability", {
        roomType: "Family",
        dateFrom: "2026-11-01",
        dateTo: "2026-11-03",
      });
      assert.equal(sell.status, 200);
      assert.deepEqual(sell.body, {
        roomTypeId: typeId,
        dateFrom: "2026-11-01",
        dateTo: "2026-11-03",
        totalCount: 1,
        sellableCount: 1,
        blockedRooms: [],
      });
    });
  });

  it("emits the stable room UUID in inventory rows and the assignment echo", async () => {
    // Issue #256: the desk UI assembles CheckIn.roomId and
    // MoveRoom.toRoomId from these fields, so both responses carry
    // the same UUID the UpsertRoom call created.
    await withServer(async (port) => {
      await request(port, "POST", "/v1/rooms/UpsertRoomType", { name: "Deluxe", actor: "manager" });
      const roomRes = await request(port, "POST", "/v1/rooms/UpsertRoom", {
        number: "101",
        roomType: "Deluxe",
        actor: "manager",
      });
      const roomId = (roomRes.body as { id: string }).id;
      assert.match(roomId, /^[0-9a-f-]{36}$/i);

      const inventory = await request(port, "POST", "/v1/rooms/ListRoomsByState", {
        state: "vacant-inspected",
      });
      assert.equal(inventory.status, 200);
      const rows = (inventory.body as { rooms: { roomId: string; number: string }[] }).rooms;
      assert.ok(rows.some((row) => row.number === "101" && row.roomId === roomId));

      const assigned = await request(port, "POST", "/v1/rooms/AssignRoom", {
        roomNumber: "101",
        businessDate: "2026-11-01",
        stayLink: "stay-1",
        actor: "front-desk",
      });
      assert.equal(assigned.status, 200);
      assert.deepEqual(assigned.body, {
        roomId,
        roomNumber: "101",
        stayLink: "stay-1",
        state: "occupied",
      });
    });
  });

  it("includes the stored floor in inventory rows when set", async () => {
    // Issue #436: the floor is an additive optional field — rooms with
    // a stored floor carry it, rooms without one omit it so existing
    // consumers keep working unchanged.
    await withServer(async (port) => {
      await request(port, "POST", "/v1/rooms/UpsertRoomType", { name: "Deluxe", actor: "manager" });
      await request(port, "POST", "/v1/rooms/UpsertRoom", {
        number: "201",
        roomType: "Deluxe",
        floor: "2",
        actor: "manager",
      });
      await request(port, "POST", "/v1/rooms/UpsertRoom", {
        number: "202",
        roomType: "Deluxe",
        actor: "manager",
      });

      const inventory = await request(port, "POST", "/v1/rooms/ListRoomsByState", {
        state: "vacant-inspected",
      });
      assert.equal(inventory.status, 200);
      const rooms = (inventory.body as { rooms: Record<string, unknown>[] }).rooms;
      const floored = rooms.find((room) => room["number"] === "201");
      const unfloored = rooms.find((room) => room["number"] === "202");
      assert.equal(floored?.["floor"], "2");
      assert.ok(unfloored && !("floor" in unfloored));
    });
  });

  it("walks dirty to inspected and refuses dirty straight to inspected", async () => {
    const store = new RoomStore();
    await store.upsertRoomType({ name: "Standard", actor: "owner" }, TOKEN);
    const created = await store.upsertRoom({ number: "201", roomType: "Standard", actor: "owner" }, TOKEN);
    await store.updateRoomState({ roomNumber: created.number, newState: "occupied", actor: "front-desk" }, TOKEN);
    await store.releaseRoom({ roomNumber: created.number, actor: "front-desk" }, TOKEN);
    await withServer(async (port) => {
      const illegal = await request(port, "POST", "/v1/rooms/UpdateRoomState", {
        roomNumber: "201",
        newState: "vacant-inspected",
        actor: "housekeeping",
      });
      assert.equal(illegal.status, 422);
      assert.equal((illegal.body as { code: string }).code, "STATE_ILLEGAL");

      const clean = await request(port, "POST", "/v1/rooms/UpdateRoomState", {
        roomNumber: "201",
        newState: "vacant-clean",
        actor: "housekeeping",
      });
      assert.equal(clean.status, 200);
      const inspected = await request(port, "POST", "/v1/rooms/UpdateRoomState", {
        roomNumber: "201",
        newState: "vacant-inspected",
        actor: "housekeeping",
      });
      assert.equal(inspected.status, 200);
      assert.equal((inspected.body as { newState: string }).newState, "vacant-inspected");
    }, store);
  });

  it("names the block when a blocked room is checked", async () => {
    const store = new RoomStore();
    await store.upsertRoomType({ name: "Deluxe", actor: "manager" }, TOKEN);
    await store.upsertRoom({ number: "101", roomType: "Deluxe", actor: "manager" }, TOKEN);
    await withServer(async (port) => {
      const blocked = await request(port, "POST", "/v1/rooms/BlockRoom", {
        roomNumber: "101",
        dateFrom: "2026-11-01",
        dateTo: "2026-11-05",
        reason: "Plumbing repair",
        actor: "manager",
      });
      assert.equal(blocked.status, 200);

      const sell = await request(port, "POST", "/v1/rooms/CheckRoomTypeSellability", {
        roomType: "Deluxe",
        dateFrom: "2026-11-01",
        dateTo: "2026-11-03",
        roomNumber: "101",
      });
      assert.equal(sell.status, 422);
      assert.equal((sell.body as { code: string }).code, "STATE_ILLEGAL");
      assert.equal((sell.body as { details: { reason: string } }).details.reason, "Plumbing repair");
    }, store);
  });

  it("grants exactly one winner for paired simultaneous assignments (NFR-CON-2)", async () => {
    const store = new RoomStore();
    await store.upsertRoomType({ name: "Deluxe", actor: "manager" }, TOKEN);
    await store.upsertRoom({ number: "101", roomType: "Deluxe", actor: "manager" }, TOKEN);
    await withServer(async (port) => {
      const attempts = await Promise.all([
        request(port, "POST", "/v1/rooms/AssignRoom", {
          roomNumber: "101",
          businessDate: "2026-11-01",
          stayLink: "stay-1",
          actor: "front-desk",
        }),
        request(port, "POST", "/v1/rooms/AssignRoom", {
          roomNumber: "101",
          businessDate: "2026-11-01",
          stayLink: "stay-2",
          actor: "front-desk",
        }),
      ]);
      const winners = attempts.filter((attempt) => attempt.status === 200);
      const losers = attempts.filter((attempt) => attempt.status === 409);
      assert.equal(winners.length, 1);
      assert.equal(losers.length, 1);
      assert.equal((losers[0]?.body as { code: string }).code, "CONFLICT");
    }, store);
  });

  it("replays an idempotent assignment receipt instead of double-booking", async () => {
    await withServer(async (port) => {
      await request(port, "POST", "/v1/rooms/UpsertRoomType", { name: "Deluxe", actor: "manager" });
      await request(port, "POST", "/v1/rooms/UpsertRoom", {
        number: "101",
        roomType: "Deluxe",
        actor: "manager",
      });
      const first = await request(port, "POST", "/v1/rooms/AssignRoom", {
        roomNumber: "101",
        businessDate: "2026-11-01",
        stayLink: "stay-1",
        idempotencyKey: "checkin-1",
        actor: "front-desk",
      });
      const replay = await request(port, "POST", "/v1/rooms/AssignRoom", {
        roomNumber: "101",
        businessDate: "2026-11-01",
        stayLink: "stay-1",
        idempotencyKey: "checkin-1",
        actor: "front-desk",
      });
      assert.equal(first.status, 200);
      assert.deepEqual(replay.body, first.body);
    });
  });

  it("scopes an assignment key per room so the same key assigns another room", async () => {
    const store = new RoomStore();
    await store.upsertRoomType({ name: "Deluxe", actor: "manager" }, TOKEN);
    await store.upsertRoom({ number: "101", roomType: "Deluxe", actor: "manager" }, TOKEN);
    await store.upsertRoom({ number: "102", roomType: "Deluxe", actor: "manager" }, TOKEN);
    await withServer(async (port) => {
      const first = await request(port, "POST", "/v1/rooms/AssignRoom", {
        roomNumber: "101",
        businessDate: "2026-11-01",
        stayLink: "stay-1",
        idempotencyKey: "checkin-1",
        actor: "front-desk",
      });
      const second = await request(port, "POST", "/v1/rooms/AssignRoom", {
        roomNumber: "102",
        businessDate: "2026-11-01",
        stayLink: "stay-1",
        idempotencyKey: "checkin-1",
        actor: "front-desk",
      });
      assert.equal(first.status, 200);
      assert.equal(second.status, 200);
      assert.equal((first.body as { roomNumber: string }).roomNumber, "101");
      assert.equal((second.body as { roomNumber: string }).roomNumber, "102");
      const replay = await request(port, "POST", "/v1/rooms/AssignRoom", {
        roomNumber: "101",
        businessDate: "2026-11-01",
        stayLink: "stay-1",
        idempotencyKey: "checkin-1",
        actor: "front-desk",
      });
      assert.deepEqual(replay.body, first.body);
    }, store);
  });

  it("runs the target room's check for an assignment key reused from another room", async () => {
    const store = new RoomStore();
    await store.upsertRoomType({ name: "Deluxe", actor: "manager" }, TOKEN);
    await store.upsertRoom({ number: "101", roomType: "Deluxe", actor: "manager" }, TOKEN);
    await store.upsertRoom({ number: "102", roomType: "Deluxe", actor: "manager" }, TOKEN);
    await store.updateRoomState({ roomNumber: "102", newState: "vacant-dirty", actor: "housekeeping" }, TOKEN);
    await withServer(async (port) => {
      const first = await request(port, "POST", "/v1/rooms/AssignRoom", {
        roomNumber: "101",
        businessDate: "2026-11-01",
        stayLink: "stay-1",
        idempotencyKey: "checkin-1",
        actor: "front-desk",
      });
      assert.equal(first.status, 200);
      const otherRoom = await request(port, "POST", "/v1/rooms/AssignRoom", {
        roomNumber: "102",
        businessDate: "2026-11-01",
        stayLink: "stay-1",
        idempotencyKey: "checkin-1",
        actor: "front-desk",
      });
      assert.equal(otherRoom.status, 422);
      assert.equal((otherRoom.body as { code: string }).code, "STATE_ILLEGAL");
      assert.equal((otherRoom.body as { details: { roomNumber: string } }).details.roomNumber, "102");
    }, store);
  });

  it("blocks a range, releases it, and returns the room to sale", async () => {
    const store = new RoomStore();
    await store.upsertRoomType({ name: "Deluxe", actor: "manager" }, TOKEN);
    await store.upsertRoom({ number: "101", roomType: "Deluxe", actor: "manager" }, TOKEN);
    await withServer(async (port) => {
      const blocked = await request(port, "POST", "/v1/rooms/BlockRoom", {
        roomNumber: "101",
        dateFrom: "2026-11-01",
        dateTo: "2026-11-05",
        reason: "Plumbing repair",
        actor: "manager",
      });
      assert.equal(blocked.status, 200);

      const refused = await request(port, "POST", "/v1/rooms/CheckRoomTypeSellability", {
        roomType: "Deluxe",
        dateFrom: "2026-11-01",
        dateTo: "2026-11-03",
      });
      assert.equal(refused.status, 200);
      assert.deepEqual((refused.body as { blockedRooms: string[] }).blockedRooms, ["101"]);
      assert.equal((refused.body as { sellableCount: number }).sellableCount, 0);

      const released = await request(port, "POST", "/v1/rooms/ReleaseBlock", {
        roomNumber: "101",
        dateFrom: "2026-11-01",
        dateTo: "2026-11-05",
        actor: "manager",
      });
      assert.equal(released.status, 200);
      assert.deepEqual(released.body, {
        roomNumber: "101",
        dateFrom: "2026-11-01",
        dateTo: "2026-11-05",
        reason: "Plumbing repair",
      });

      const sell = await request(port, "POST", "/v1/rooms/CheckRoomTypeSellability", {
        roomType: "Deluxe",
        dateFrom: "2026-11-01",
        dateTo: "2026-11-03",
      });
      assert.equal(sell.status, 200);
      assert.equal((sell.body as { sellableCount: number }).sellableCount, 1);
      assert.deepEqual((sell.body as { blockedRooms: string[] }).blockedRooms, []);
    }, store);
  });

  it("refuses to release a range with no covering block", async () => {
    const store = new RoomStore();
    await store.upsertRoomType({ name: "Deluxe", actor: "manager" }, TOKEN);
    await store.upsertRoom({ number: "101", roomType: "Deluxe", actor: "manager" }, TOKEN);
    await withServer(async (port) => {
      const release = await request(port, "POST", "/v1/rooms/ReleaseBlock", {
        roomNumber: "101",
        dateFrom: "2026-11-01",
        dateTo: "2026-11-05",
        actor: "manager",
      });
      assert.equal(release.status, 422);
      assert.equal((release.body as { code: string }).code, "STATE_ILLEGAL");

      const unknown = await request(port, "POST", "/v1/rooms/ReleaseBlock", {
        roomNumber: "999",
        dateFrom: "2026-11-01",
        dateTo: "2026-11-05",
        actor: "manager",
      });
      assert.equal(unknown.status, 404);
      assert.equal((unknown.body as { code: string }).code, "NOT_FOUND");
    }, store);
  });

  it("coordinates a room move end to end on the rooms side (FR-FDK-3)", async () => {
    const store = new RoomStore();
    await store.upsertRoomType({ name: "Deluxe", actor: "manager" }, TOKEN);
    await store.upsertRoom({ number: "101", roomType: "Deluxe", actor: "manager" }, TOKEN);
    await store.upsertRoom({ number: "102", roomType: "Deluxe", actor: "manager" }, TOKEN);
    await withServer(async (port) => {
      const firstStay = await request(port, "POST", "/v1/rooms/AssignRoom", {
        roomNumber: "101",
        businessDate: "2026-11-01",
        stayLink: "stay-1",
        actor: "front-desk",
      });
      assert.equal(firstStay.status, 200);

      // The desk assigns the new room, then releases the old one
      // around the stay-side MoveRoom call.
      const newRoom = await request(port, "POST", "/v1/rooms/AssignRoom", {
        roomNumber: "102",
        businessDate: "2026-11-01",
        stayLink: "stay-1",
        actor: "front-desk",
      });
      assert.equal(newRoom.status, 200);
      const released = await request(port, "POST", "/v1/rooms/ReleaseRoom", {
        roomNumber: "101",
        actor: "front-desk",
      });
      assert.equal(released.status, 200);
      assert.deepEqual(released.body, {
        roomNumber: "101",
        oldState: "occupied",
        newState: "vacant-dirty",
      });

      // Housekeeping walks the old room back to inspected, and the
      // room is offered for check-in assignment again.
      assert.equal(
        (await request(port, "POST", "/v1/rooms/UpdateRoomState", {
          roomNumber: "101",
          newState: "vacant-clean",
          actor: "housekeeping",
        })).status,
        200,
      );
      assert.equal(
        (await request(port, "POST", "/v1/rooms/UpdateRoomState", {
          roomNumber: "101",
          newState: "vacant-inspected",
          actor: "housekeeping",
        })).status,
        200,
      );
      const ready = await request(port, "POST", "/v1/rooms/ListRoomsByState", {
        state: "vacant-inspected",
      });
      assert.equal(ready.status, 200);
      assert.ok(
        ((ready.body as { rooms: { number: string }[] }).rooms ?? []).some((room) => room.number === "101"),
      );
      const nextStay = await request(port, "POST", "/v1/rooms/AssignRoom", {
        roomNumber: "101",
        businessDate: "2026-11-02",
        stayLink: "stay-2",
        actor: "front-desk",
      });
      assert.equal(nextStay.status, 200);
    }, store);
  });
});

// ERR3 (issue #627): the same fault contract as Stay — an unexpected
// exception answers INTERNAL_ERROR, not VALIDATION_FAILED.
const FAULT_ROOM_NUMBER = "999";

class FaultRoomStore extends RoomStore {
  override async releaseRoom(): Promise<never> {
    throw new Error("connect ECONNREFUSED 127.0.0.1:5432 rooms.rooms");
  }
}

class RefusingRoomStore extends RoomStore {
  override async releaseRoom(): Promise<never> {
    throw new HttpError("NOT_FOUND", msg("rooms.notfound.room", { roomNumber: FAULT_ROOM_NUMBER }), {
      roomNumber: FAULT_ROOM_NUMBER,
    });
  }
}

describe("room state counts in sellability (#636)", () => {
  const SELL_RANGE = { dateFrom: "2026-11-01", dateTo: "2026-11-03" };

  async function seedType(store: RoomStore, name = "Deluxe"): Promise<void> {
    await store.upsertRoomType({ name, actor: "manager" }, TOKEN);
  }

  async function addRoom(store: RoomStore, number: string, roomType = "Deluxe"): Promise<void> {
    await store.upsertRoom({ number, roomType, actor: "manager" }, TOKEN);
  }

  async function sell(port: number, roomType = "Deluxe", roomNumber?: string) {
    return request(port, "POST", "/v1/rooms/CheckRoomTypeSellability", {
      roomType,
      ...SELL_RANGE,
      ...(roomNumber === undefined ? {} : { roomNumber }),
    });
  }

  it("does not count an out-of-order room as sellable (SL1)", async () => {
    const store = new RoomStore();
    await seedType(store);
    for (const number of ["101", "102", "103"]) {
      await addRoom(store, number);
    }
    await store.updateRoomState({ roomNumber: "103", newState: "out-of-order", actor: "manager" }, TOKEN);
    await withServer(async (port) => {
      const before = await sell(port);
      assert.equal(before.status, 200);
      assert.equal((before.body as { totalCount: number }).totalCount, 3);
      assert.equal((before.body as { sellableCount: number }).sellableCount, 2);
      assert.deepEqual((before.body as { blockedRooms: string[] }).blockedRooms, []);

      await store.updateRoomState({ roomNumber: "103", newState: "vacant-dirty", actor: "housekeeping" }, TOKEN);
      const after = await sell(port);
      assert.equal((after.body as { sellableCount: number }).sellableCount, 3);
    }, store);
  });

  it("does not count an occupied room as sellable (SL2)", async () => {
    const store = new RoomStore();
    await seedType(store);
    await addRoom(store, "101");
    await addRoom(store, "102");
    const assigned = await store.assignRoom(
      { roomNumber: "102", businessDate: "2026-11-01", stayLink: "stay-1", actor: "front-desk" },
      TOKEN,
    );
    assert.equal(assigned.state, "occupied");
    await withServer(async (port) => {
      const before = await sell(port);
      assert.equal(before.status, 200);
      assert.equal((before.body as { totalCount: number }).totalCount, 2);
      assert.equal((before.body as { sellableCount: number }).sellableCount, 1);
      assert.deepEqual((before.body as { blockedRooms: string[] }).blockedRooms, []);

      await store.releaseRoom({ roomNumber: "102", actor: "front-desk" }, TOKEN);
      const after = await sell(port);
      assert.equal((after.body as { sellableCount: number }).sellableCount, 2);
    }, store);
  });

  it("subtracts a block-covered non-sellable room once, never below zero (SL3)", async () => {
    const store = new RoomStore();
    await seedType(store);
    for (const number of ["201", "202", "203"]) {
      await addRoom(store, number);
    }
    await store.updateRoomState({ roomNumber: "201", newState: "out-of-order", actor: "manager" }, TOKEN);
    await store.blockRoom(
      { roomNumber: "201", dateFrom: "2026-11-01", dateTo: "2026-11-05", reason: "Plumbing repair", actor: "manager" },
      TOKEN,
    );
    await withServer(async (port) => {
      const covered = await sell(port);
      assert.equal(covered.status, 200);
      assert.equal((covered.body as { totalCount: number }).totalCount, 3);
      assert.equal((covered.body as { sellableCount: number }).sellableCount, 2);
      assert.deepEqual((covered.body as { blockedRooms: string[] }).blockedRooms, ["201"]);
    }, store);

    const allNonSellable = new RoomStore();
    await seedType(allNonSellable);
    for (const number of ["301", "302"]) {
      await addRoom(allNonSellable, number);
      await allNonSellable.updateRoomState({ roomNumber: number, newState: "out-of-order", actor: "manager" }, TOKEN);
    }
    await withServer(async (port) => {
      const none = await sell(port);
      assert.equal((none.body as { totalCount: number }).totalCount, 2);
      assert.equal((none.body as { sellableCount: number }).sellableCount, 0);
    }, allNonSellable);
  });

  it("keeps every vacant state sellable and an empty type at zero (SL4)", async () => {
    const store = new RoomStore();
    await seedType(store);
    await addRoom(store, "401");
    await addRoom(store, "402");
    await store.updateRoomState({ roomNumber: "402", newState: "vacant-dirty", actor: "housekeeping" }, TOKEN);
    await addRoom(store, "403");
    await store.updateRoomState({ roomNumber: "403", newState: "vacant-dirty", actor: "housekeeping" }, TOKEN);
    await store.updateRoomState({ roomNumber: "403", newState: "vacant-clean", actor: "housekeeping" }, TOKEN);
    await seedType(store, "Suite");
    await withServer(async (port) => {
      const all = await sell(port);
      assert.equal((all.body as { totalCount: number }).totalCount, 3);
      assert.equal((all.body as { sellableCount: number }).sellableCount, 3);
      for (const number of ["401", "402", "403"]) {
        const one = await sell(port, "Deluxe", number);
        assert.equal(one.status, 200);
        assert.equal((one.body as { sellableCount: number }).sellableCount, 1);
      }

      const empty = await sell(port, "Suite");
      assert.equal(empty.status, 200);
      assert.equal((empty.body as { totalCount: number }).totalCount, 0);
      assert.equal((empty.body as { sellableCount: number }).sellableCount, 0);
    }, store);
  });

  // In-memory half of SL5: the same recorded-state fixture the Postgres half
  // seeds in pgstore.test.ts, asserted to the same exact triple. This half
  // runs in CI without TEST_PG_URL; the two halves still pin the stores to
  // one set of numbers, so a drift in either fails.
  it("counts the recorded-state fixture as 5 sellable 2 with 103 blocked (SL5)", async () => {
    const store = new RoomStore();
    await seedType(store);
    for (const number of ["101", "102", "103", "104", "105"]) {
      await addRoom(store, number);
    }
    // 101 out-of-order; 102 occupied through the public assign path;
    // 103 out-of-order and block-covered; 104/105 remain vacant-inspected.
    await store.updateRoomState({ roomNumber: "101", newState: "out-of-order", actor: "manager" }, TOKEN);
    const assigned = await store.assignRoom(
      { roomNumber: "102", businessDate: "2026-11-01", stayLink: "stay-1", actor: "front-desk" },
      TOKEN,
    );
    assert.equal(assigned.state, "occupied");
    await store.updateRoomState({ roomNumber: "103", newState: "out-of-order", actor: "manager" }, TOKEN);
    await store.blockRoom(
      { roomNumber: "103", dateFrom: "2026-11-01", dateTo: "2026-11-05", reason: "Plumbing repair", actor: "manager" },
      TOKEN,
    );
    const aggregate = await store.checkSellability({ roomType: "Deluxe", ...SELL_RANGE });
    assert.equal(aggregate.totalCount, 5);
    assert.equal(aggregate.sellableCount, 2);
    assert.deepEqual(aggregate.blockedRooms, ["103"]);

    const roomTypeId = (await store.resolveRoomType("Deluxe")).id;
    const single = await store.checkSellability({ roomType: "Deluxe", ...SELL_RANGE, roomNumber: "101" });
    assert.deepEqual(single, {
      roomTypeId,
      ...SELL_RANGE,
      totalCount: 1,
      sellableCount: 0,
      blockedRooms: [],
    });
  });

  it("reports sellableCount 0 for a block-free non-sellable single room (SL6)", async () => {
    const store = new RoomStore();
    await seedType(store);
    await addRoom(store, "501");
    await addRoom(store, "502");
    await store.updateRoomState({ roomNumber: "502", newState: "out-of-order", actor: "manager" }, TOKEN);
    const roomTypeId = (await store.resolveRoomType("Deluxe")).id;
    await withServer(async (port) => {
      const outOfOrder = await sell(port, "Deluxe", "502");
      assert.equal(outOfOrder.status, 200);
      assert.deepEqual(outOfOrder.body, {
        roomTypeId,
        ...SELL_RANGE,
        totalCount: 1,
        sellableCount: 0,
        blockedRooms: [],
      });

      await store.assignRoom(
        { roomNumber: "501", businessDate: "2026-11-01", stayLink: "stay-1", actor: "front-desk" },
        TOKEN,
      );
      const occupied = await sell(port, "Deluxe", "501");
      assert.equal(occupied.status, 200);
      assert.deepEqual(occupied.body, {
        roomTypeId,
        ...SELL_RANGE,
        totalCount: 1,
        sellableCount: 0,
        blockedRooms: [],
      });

      await store.releaseRoom({ roomNumber: "501", actor: "front-desk" }, TOKEN);
      const vacant = await sell(port, "Deluxe", "501");
      assert.equal((vacant.body as { sellableCount: number }).sellableCount, 1);
    }, store);
  });

  it("keeps the block refusal ahead of the state answer (SL7)", async () => {
    const store = new RoomStore();
    await seedType(store);
    await addRoom(store, "601");
    await store.updateRoomState({ roomNumber: "601", newState: "out-of-order", actor: "manager" }, TOKEN);
    await store.blockRoom(
      { roomNumber: "601", dateFrom: "2026-11-01", dateTo: "2026-11-05", reason: "Plumbing repair", actor: "manager" },
      TOKEN,
    );
    await withServer(async (port) => {
      const refused = await sell(port, "Deluxe", "601");
      assert.equal(refused.status, 422);
      assert.equal((refused.body as { code: string }).code, "STATE_ILLEGAL");
      assert.deepEqual((refused.body as { details: unknown }).details, {
        roomNumber: "601",
        dateFrom: "2026-11-01",
        dateTo: "2026-11-05",
        reason: "Plumbing repair",
      });
    }, store);
  });

  it("returns a released room to sale only when its state is sellable (SL8)", async () => {
    const store = new RoomStore();
    await seedType(store);
    await addRoom(store, "701");
    await store.updateRoomState({ roomNumber: "701", newState: "out-of-order", actor: "manager" }, TOKEN);
    await store.blockRoom(
      { roomNumber: "701", dateFrom: "2026-11-01", dateTo: "2026-11-05", reason: "Plumbing repair", actor: "manager" },
      TOKEN,
    );
    await withServer(async (port) => {
      const blocked = await sell(port);
      assert.deepEqual((blocked.body as { blockedRooms: string[] }).blockedRooms, ["701"]);
      assert.equal((blocked.body as { sellableCount: number }).sellableCount, 0);

      const released = await request(port, "POST", "/v1/rooms/ReleaseBlock", {
        roomNumber: "701",
        dateFrom: "2026-11-01",
        dateTo: "2026-11-05",
        actor: "manager",
      });
      assert.equal(released.status, 200);
      const afterRelease = await sell(port);
      assert.deepEqual((afterRelease.body as { blockedRooms: string[] }).blockedRooms, []);
      assert.equal((afterRelease.body as { sellableCount: number }).sellableCount, 0);

      await store.updateRoomState({ roomNumber: "701", newState: "vacant-dirty", actor: "housekeeping" }, TOKEN);
      const sellable = await sell(port);
      assert.equal((sellable.body as { sellableCount: number }).sellableCount, 1);
    }, store);
  });
});

describe("internal error envelope (#627)", () => {
  it("answers an unexpected exception with INTERNAL_ERROR and keeps serving", async () => {
    await withServer(async (port) => {
      const { status, body } = await request(port, "POST", "/v1/rooms/ReleaseRoom", {
        roomNumber: FAULT_ROOM_NUMBER,
        toState: "vacant-dirty",
        actor: "housekeeping",
      });
      assert.equal(status, 500);
      assert.deepEqual(Object.keys(body as Record<string, unknown>).sort(), [
        "code",
        "details",
        "message",
        "traceId",
      ]);
      const envelope = body as { code: string; message: string; details: unknown; traceId: string };
      assert.equal(envelope.code, "INTERNAL_ERROR");
      assert.notEqual(envelope.code, "VALIDATION_FAILED");
      assert.equal(envelope.message, msg("error.transport.unexpected", {}));
      assert.deepEqual(envelope.details, {});
      assert.equal(typeof envelope.traceId, "string");
      assert.ok(envelope.traceId.length > 0);

      const next = await request(port, "GET", "/healthz");
      assert.equal(next.status, 200);
    }, new FaultRoomStore());
  });

  it("keeps an HttpError refusal on the same route on its own code and status", async () => {
    await withServer(async (port) => {
      const { status, body } = await request(port, "POST", "/v1/rooms/ReleaseRoom", {
        roomNumber: FAULT_ROOM_NUMBER,
        toState: "vacant-dirty",
        actor: "housekeeping",
      });
      assert.equal(status, 404);
      assert.equal((body as { code: string }).code, "NOT_FOUND");
      assert.deepEqual((body as { details: unknown }).details, { roomNumber: FAULT_ROOM_NUMBER });
    }, new RefusingRoomStore());
  });
});

// Contract guards for the #637 capacity rule (BR-69): a present
// capacity is a whole number of at least 1 stored verbatim, every
// other present value is refused VALIDATION_FAILED naming capacity
// with nothing written and no room-upserted event. Both operations,
// in-memory store, request level; the Postgres twins live in
// pgstore.test.ts and skip without TEST_PG_URL.
type CapacityErrorEnvelope = {
  code: string;
  message: string;
  details: { field?: string };
  traceId: string;
};

const CAPACITY_MESSAGE = msg("rooms.validation.capacity", { field: "capacity" });

async function requestRawBody(
  port: number,
  path: string,
  body: string,
): Promise<{ status: number; body: unknown }> {
  const res = await fetch(`http://127.0.0.1:${port}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN}` },
    body,
  });
  return { status: res.status, body: await res.json() };
}

function assertCapacityRefusal(result: { status: number; body: unknown }): void {
  assert.equal(result.status, 400);
  const envelope = result.body as CapacityErrorEnvelope;
  assert.equal(envelope.code, "VALIDATION_FAILED");
  assert.equal(envelope.details.field, "capacity");
  assert.equal(envelope.message, CAPACITY_MESSAGE);
  assert.equal(typeof envelope.traceId, "string");
  assert.ok(envelope.traceId.length > 0);
}

const REFUSED_CAPACITIES: unknown[] = [
  -1,
  0,
  -2147483648,
  2.5,
  0.5,
  1e-1,
  "2",
  null,
  true,
  [2],
  {},
];

describe("room capacity validation (#637, CAP1-CAP5, CAP10)", () => {
  it("stores an accepted capacity verbatim and reads it back (CAP1, AC-CAP-1)", async () => {
    const store = new RoomStore();
    await withServer(async (port) => {
      for (const capacity of [1, 21]) {
        const created = await request(port, "POST", "/v1/rooms/UpsertRoomType", {
          name: `Type${capacity}`,
          capacity,
          bedType: "queen",
          features: { balcony: true },
          actor: "manager",
        });
        assert.equal(created.status, 200);
        assert.equal((created.body as { capacity: number }).capacity, capacity);
      }
      // 21 sits above the manage form's client-side 20 bound: no
      // server ceiling is applied.
      const listed = await request(port, "POST", "/v1/rooms/ListRoomTypes", {});
      const byName = new Map(
        (listed.body as { roomTypes: Array<{ name: string; capacity: number | null }> }).roomTypes.map((type) => [
          type.name,
          type.capacity,
        ]),
      );
      assert.equal(byName.get("Type1"), 1);
      assert.equal(byName.get("Type21"), 21);

      // A later accepted update overwrites the stored value, so the
      // value is stored, not merely echoed.
      const updated = await request(port, "POST", "/v1/rooms/UpsertRoomType", {
        name: "Type21",
        capacity: 7,
        actor: "manager",
      });
      assert.equal(updated.status, 200);
      assert.equal((updated.body as { capacity: number }).capacity, 7);

      // 2.0 in raw JSON arrives as 2 and is whole.
      const decimal = await requestRawBody(
        port,
        "/v1/rooms/UpsertRoomType",
        `{"name":"Decimal","capacity":2.0,"actor":"manager"}`,
      );
      assert.equal(decimal.status, 200);
      assert.equal((decimal.body as { capacity: number }).capacity, 2);

      const roomOne = await request(port, "POST", "/v1/rooms/UpsertRoom", {
        number: "101",
        roomType: "Type1",
        capacity: 1,
        floor: "1",
        actor: "manager",
      });
      assert.equal(roomOne.status, 200);
      assert.equal((await store.findRoom("101")).capacity, 1);
      await request(port, "POST", "/v1/rooms/UpsertRoom", {
        number: "101",
        roomType: "Type1",
        capacity: 21,
        actor: "manager",
      });
      assert.equal((await store.findRoom("101")).capacity, 21);
    }, store);
  });

  it("keeps an omitted capacity as create-none and update-keeps (CAP2, AC-CAP-1)", async () => {
    const store = new RoomStore();
    await withServer(async (port) => {
      const created = await request(port, "POST", "/v1/rooms/UpsertRoomType", {
        name: "Sparse",
        actor: "manager",
      });
      assert.equal(created.status, 200);
      assert.equal((created.body as { capacity: number | null }).capacity, null);

      const updated = await request(port, "POST", "/v1/rooms/UpsertRoomType", {
        name: "Sparse",
        capacity: 3,
        actor: "manager",
      });
      assert.equal((updated.body as { capacity: number }).capacity, 3);
      const kept = await request(port, "POST", "/v1/rooms/UpsertRoomType", {
        name: "Sparse",
        actor: "manager",
      });
      assert.equal((kept.body as { capacity: number }).capacity, 3);

      await request(port, "POST", "/v1/rooms/UpsertRoom", {
        number: "201",
        roomType: "Sparse",
        actor: "manager",
      });
      assert.equal((await store.findRoom("201")).capacity, null);
      await request(port, "POST", "/v1/rooms/UpsertRoom", {
        number: "201",
        roomType: "Sparse",
        capacity: 4,
        actor: "manager",
      });
      assert.equal((await store.findRoom("201")).capacity, 4);
      await request(port, "POST", "/v1/rooms/UpsertRoom", {
        number: "201",
        roomType: "Sparse",
        actor: "manager",
      });
      assert.equal((await store.findRoom("201")).capacity, 4);
    }, store);
  });

  it("refuses every unusable capacity on both operations and never answers a 500 (CAP3, AC-CAP-2)", async () => {
    const store = new RoomStore();
    await store.upsertRoomType({ name: "Deluxe", capacity: 2, actor: "manager" }, TOKEN);
    await withServer(async (port) => {
      for (const capacity of REFUSED_CAPACITIES) {
        const type = await request(port, "POST", "/v1/rooms/UpsertRoomType", {
          name: "Deluxe",
          capacity,
          actor: "manager",
        });
        assertCapacityRefusal(type);

        const room = await request(port, "POST", "/v1/rooms/UpsertRoom", {
          number: "101",
          roomType: "Deluxe",
          capacity,
          actor: "manager",
        });
        assertCapacityRefusal(room);
      }

      // 1e999 must travel as raw JSON so JSON.parse yields Infinity.
      const nonFinite = await requestRawBody(
        port,
        "/v1/rooms/UpsertRoomType",
        `{"name":"Deluxe","capacity":1e999,"actor":"manager"}`,
      );
      assertCapacityRefusal(nonFinite);
      const nonFiniteRoom = await requestRawBody(
        port,
        "/v1/rooms/UpsertRoom",
        `{"number":"101","roomType":"Deluxe","capacity":1e999,"actor":"manager"}`,
      );
      assertCapacityRefusal(nonFiniteRoom);
    }, store);

    // Infinity, -Infinity, and NaN never arrive over JSON, so they
    // are driven through direct store calls on both operations.
    for (const capacity of [Infinity, -Infinity, NaN]) {
      await assert.rejects(
        () => store.upsertRoomType({ name: "Deluxe", capacity, actor: "manager" }, TOKEN),
        (err: unknown) => {
          const http = err as HttpError;
          assert.equal(http.code, "VALIDATION_FAILED");
          assert.equal(http.message, CAPACITY_MESSAGE);
          assert.deepEqual(http.details, { field: "capacity" });
          return true;
        },
      );
      await assert.rejects(
        () => store.upsertRoom({ number: "101", roomType: "Deluxe", capacity, actor: "manager" }, TOKEN),
        (err: unknown) => {
          const http = err as HttpError;
          assert.equal(http.code, "VALIDATION_FAILED");
          assert.equal(http.message, CAPACITY_MESSAGE);
          assert.deepEqual(http.details, { field: "capacity" });
          return true;
        },
      );
    }
  });

  it("writes nothing and emits no room-upserted event on a refusal (CAP4, AC-CAP-2)", async () => {
    const store = new RoomStore();
    await store.upsertRoomType({ name: "Deluxe", capacity: 2, bedType: "king", actor: "manager" }, TOKEN);
    await store.upsertRoom({ number: "101", roomType: "Deluxe", capacity: 2, floor: "1", actor: "manager" }, TOKEN);
    const eventCount = roomsInternals(store).outbox.length;
    const typeBefore = (await store.listRoomTypes()).find((type) => type.name === "Deluxe");
    const roomBefore = await store.findRoom("101");

    await withServer(async (port) => {
      for (const capacity of REFUSED_CAPACITIES) {
        await request(port, "POST", "/v1/rooms/UpsertRoomType", {
          name: "Deluxe",
          capacity,
          actor: "manager",
        });
        await request(port, "POST", "/v1/rooms/UpsertRoom", {
          number: "101",
          roomType: "Deluxe",
          capacity,
          actor: "manager",
        });
      }
      await requestRawBody(
        port,
        "/v1/rooms/UpsertRoomType",
        `{"name":"Deluxe","capacity":1e999,"actor":"manager"}`,
      );
      // A refused create leaves no row at all.
      await request(port, "POST", "/v1/rooms/UpsertRoomType", {
        name: "Rejected",
        capacity: 0,
        actor: "manager",
      });
      const list = await request(port, "POST", "/v1/rooms/ListRoomTypes", {});
      assert.equal(
        (list.body as { roomTypes: Array<{ name: string }> }).roomTypes.some((type) => type.name === "Rejected"),
        false,
      );
    }, store);

    assert.deepEqual(roomsInternals(store).outbox.length, eventCount);
    const typeAfter = (await store.listRoomTypes()).find((type) => type.name === "Deluxe");
    assert.deepEqual(typeAfter, typeBefore);
    assert.deepEqual(await store.findRoom("101"), roomBefore);
  });

  it("refuses identically from the one shared check and never re-validates a stored value (CAP5, AC-CAP-3)", async () => {
    const store = new RoomStore();
    // A capacity written before the change (a zero) stays readable
    // exactly as stored: no read-time rule, no repair.
    const internals = store as unknown as {
      roomTypes: Map<string, { id: string; name: string; capacity: number | null; bedType: string | null; features: Record<string, unknown> }>;
      roomTypesByName: Map<string, { id: string; name: string; capacity: number | null; bedType: string | null; features: Record<string, unknown> }>;
    };
    const legacyRecord = {
      id: "legacy-id",
      name: "Legacy",
      capacity: 0,
      bedType: null,
      features: {},
    };
    internals.roomTypes.set("legacy", legacyRecord);
    internals.roomTypesByName.set("Legacy", legacyRecord);
    const legacy = await store.resolveRoomType("Legacy");
    assert.equal(legacy.capacity, 0);
    assert.equal((await store.listRoomTypes()).find((type) => type.name === "Legacy")?.capacity, 0);

    // Every refusal and every accepted value answers the same way on
    // the type and room paths because both call requireCapacity.
    await store.upsertRoomType({ name: "Deluxe", capacity: 2, actor: "manager" }, TOKEN);
    await assert.rejects(
      () => store.upsertRoomType({ name: "Deluxe", capacity: 0, actor: "manager" }, TOKEN),
      (err: unknown) => (err as HttpError).code === "VALIDATION_FAILED",
    );
    await assert.rejects(
      () => store.upsertRoom({ number: "101", roomType: "Deluxe", capacity: 0, actor: "manager" }, TOKEN),
      (err: unknown) => (err as HttpError).code === "VALIDATION_FAILED",
    );
  });

  it("keeps the existing refusal order and the capacity placement (CAP10)", async () => {
    await withServer(async (port) => {
      const missingName = await request(port, "POST", "/v1/rooms/UpsertRoomType", { actor: "manager" });
      assert.equal(missingName.status, 400);
      assert.equal((missingName.body as CapacityErrorEnvelope).details.field, "name");

      const missingTypeActor = await request(port, "POST", "/v1/rooms/UpsertRoomType", {
        name: "Deluxe",
        capacity: 2,
      });
      assert.equal(missingTypeActor.status, 400);
      assert.equal((missingTypeActor.body as CapacityErrorEnvelope).details.field, "actor");

      const missingNumber = await request(port, "POST", "/v1/rooms/UpsertRoom", {
        roomType: "Deluxe",
        actor: "manager",
      });
      assert.equal(missingNumber.status, 400);
      assert.equal((missingNumber.body as CapacityErrorEnvelope).details.field, "number");

      const unknownType = await request(port, "POST", "/v1/rooms/UpsertRoom", {
        number: "101",
        roomType: "NoSuchType",
        capacity: 2,
        actor: "manager",
      });
      assert.equal(unknownType.status, 404);
      assert.equal((unknownType.body as CapacityErrorEnvelope).code, "NOT_FOUND");
    }, new RoomStore());
  });
});

// ReleaseRoom accepts exactly the two specified release targets (#773,
// BR-72; REL-1-REL-4, REL-7, REL-9, REL-12). These guards pin the
// accepted pair, the preserved absent default, the out-of-set refusal
// shape, and the nothing-written half; the Postgres twin lives in
// pgstore.test.ts behind TEST_PG_URL.
const REFUSED_RELEASE_TARGETS: unknown[] = [
  "vacant-clean",
  "out-of-order",
  "occupied",
  "Vacant-Dirty",
  "clean",
  42,
  true,
  ["vacant-dirty"],
  { state: "vacant-dirty" },
  null,
];

const RELEASE_TARGET_MESSAGE = "Release target must be vacant-dirty or vacant-inspected.";

type ReleaseErrorEnvelope = {
  code: string;
  message: string;
  details: { toState?: unknown; roomNumber?: string; state?: string };
};

async function seedOccupiedReleaseRoom(store: RoomStore, number: string): Promise<void> {
  await store.upsertRoom({ number, roomType: "Deluxe", actor: "manager" }, TOKEN);
  await store.assignRoom(
    { roomNumber: number, businessDate: "2026-11-01", stayLink: `stay-${number}`, actor: "front-desk" },
    TOKEN,
  );
}

describe("ReleaseRoom release targets (#773, REL-1-REL-4, REL-7, REL-9, REL-12)", () => {
  it("accepts exactly the two targets and keeps the absent default (REL-1)", async () => {
    const store = new RoomStore();
    await store.upsertRoomType({ name: "Deluxe", actor: "manager" }, TOKEN);
    await seedOccupiedReleaseRoom(store, "101");
    await seedOccupiedReleaseRoom(store, "102");
    await seedOccupiedReleaseRoom(store, "103");
    await withServer(async (port) => {
      const dirty = await request(port, "POST", "/v1/rooms/ReleaseRoom", {
        roomNumber: "101",
        toState: "vacant-dirty",
        actor: "front-desk",
      });
      assert.equal(dirty.status, 200);
      assert.deepEqual(dirty.body, { roomNumber: "101", oldState: "occupied", newState: "vacant-dirty" });

      const inspected = await request(port, "POST", "/v1/rooms/ReleaseRoom", {
        roomNumber: "102",
        toState: "vacant-inspected",
        actor: "front-desk",
      });
      assert.equal(inspected.status, 200);
      assert.deepEqual(inspected.body, { roomNumber: "102", oldState: "occupied", newState: "vacant-inspected" });

      const absent = await request(port, "POST", "/v1/rooms/ReleaseRoom", {
        roomNumber: "103",
        actor: "front-desk",
      });
      assert.equal(absent.status, 200);
      assert.deepEqual(absent.body, { roomNumber: "103", oldState: "occupied", newState: "vacant-dirty" });
    }, store);
  });

  it("records one history row and one event per accepted release (REL-2, REL-9)", async () => {
    const store = new RoomStore();
    await store.upsertRoomType({ name: "Deluxe", actor: "manager" }, TOKEN);
    await seedOccupiedReleaseRoom(store, "101");
    const room = await store.findRoom("101");
    const historyBefore = await store.historyForRoomId(room.id);
    const outboxBefore = roomsInternals(store).outbox.length;

    await withServer(async (port) => {
      // The explicit vacant-inspected target is the #647 compensating
      // release: it must keep succeeding outside ALLOWED_TRANSITIONS.
      const released = await request(port, "POST", "/v1/rooms/ReleaseRoom", {
        roomNumber: "101",
        toState: "vacant-inspected",
        actor: "front-desk",
      });
      assert.equal(released.status, 200);
    }, store);

    assert.equal((await store.findRoom("101")).state, "vacant-inspected");
    const historyAfter = await store.historyForRoomId(room.id);
    assert.equal(historyAfter.length, historyBefore.length + 1);
    const entry = historyAfter.at(-1);
    assert.equal(entry?.oldState, "occupied");
    assert.equal(entry?.newState, "vacant-inspected");
    assert.equal(entry?.createdBy, TOKEN);

    const events = roomsInternals(store).outbox;
    assert.equal(events.length, outboxBefore + 1);
    const event = events.at(-1);
    assert.equal(event?.eventType, "state-changed");
    assert.equal(event?.payload["roomNumber"], "101");
    assert.equal(event?.payload["newState"], "vacant-inspected");
    assert.equal(event?.payload["actor"], TOKEN);
    assert.equal(event?.createdBy, TOKEN);
  });

  it("refuses every present target outside the pair and writes nothing (REL-3, REL-4, REL-12)", async () => {
    const store = new RoomStore();
    await store.upsertRoomType({ name: "Deluxe", actor: "manager" }, TOKEN);
    await seedOccupiedReleaseRoom(store, "101");
    const room = await store.findRoom("101");
    // findRoom returns the live record, so snapshot a copy before the
    // refusal loop; comparing the live record with itself would pass
    // even if the refusal mutated the room.
    const roomBefore = { ...(await store.findRoom("101")) };
    const historyBefore = await store.historyForRoomId(room.id);
    const outboxBefore = roomsInternals(store).outbox.length;

    await withServer(async (port) => {
      for (const target of REFUSED_RELEASE_TARGETS) {
        const refused = await request(port, "POST", "/v1/rooms/ReleaseRoom", {
          roomNumber: "101",
          toState: target,
          actor: "front-desk",
        });
        const label = `toState=${JSON.stringify(target)}`;
        assert.equal(refused.status, 400, label);
        const body = refused.body as ReleaseErrorEnvelope;
        assert.equal(body.code, "VALIDATION_FAILED", label);
        assert.deepEqual(body.details, { toState: target }, label);
        assert.equal(body.message, RELEASE_TARGET_MESSAGE, label);
        assert.match(body.message, /vacant-dirty/, label);
        assert.match(body.message, /vacant-inspected/, label);
        assert.equal((await store.findRoom("101")).state, "occupied", label);
      }
    }, store);

    assert.deepEqual(await store.findRoom("101"), roomBefore);
    assert.deepEqual(await store.historyForRoomId(room.id), historyBefore);
    assert.equal(roomsInternals(store).outbox.length, outboxBefore);
  });

  it("keeps the room's own answers ahead of the target check (REL-7)", async () => {
    const store = new RoomStore();
    await store.upsertRoomType({ name: "Deluxe", actor: "manager" }, TOKEN);
    await store.upsertRoom({ number: "102", roomType: "Deluxe", actor: "manager" }, TOKEN);
    const room = await store.findRoom("102");
    const historyBefore = await store.historyForRoomId(room.id);
    const outboxBefore = roomsInternals(store).outbox.length;

    await withServer(async (port) => {
      for (const target of ["vacant-clean", "out-of-order", "occupied", null] as unknown[]) {
        const free = await request(port, "POST", "/v1/rooms/ReleaseRoom", {
          roomNumber: "102",
          toState: target,
          actor: "front-desk",
        });
        assert.equal(free.status, 422, `free room toState=${JSON.stringify(target)}`);
        assert.equal((free.body as ReleaseErrorEnvelope).code, "STATE_ILLEGAL");
        assert.deepEqual((free.body as ReleaseErrorEnvelope).details, {
          roomNumber: "102",
          state: "vacant-inspected",
        });

        const unknown = await request(port, "POST", "/v1/rooms/ReleaseRoom", {
          roomNumber: "999",
          toState: target,
          actor: "front-desk",
        });
        assert.equal(unknown.status, 404, `unknown room toState=${JSON.stringify(target)}`);
        assert.equal((unknown.body as ReleaseErrorEnvelope).code, "NOT_FOUND");
        assert.deepEqual((unknown.body as ReleaseErrorEnvelope).details, { roomNumber: "999" });
      }

      // An accepted target does not change the room's own answer either.
      const unknownAccepted = await request(port, "POST", "/v1/rooms/ReleaseRoom", {
        roomNumber: "999",
        toState: "vacant-dirty",
        actor: "front-desk",
      });
      assert.equal(unknownAccepted.status, 404);
      assert.equal((unknownAccepted.body as ReleaseErrorEnvelope).code, "NOT_FOUND");
    }, store);

    assert.equal((await store.findRoom("102")).state, "vacant-inspected");
    assert.deepEqual(await store.historyForRoomId(room.id), historyBefore);
    assert.equal(roomsInternals(store).outbox.length, outboxBefore);
  });

  it("keeps ReleaseRoom outside the housekeeping transition table (REL-9)", () => {
    // The occupied row admits only vacant-dirty, so routing releaseRoom
    // through the table would refuse the #647 compensating release.
    assert.deepEqual(ALLOWED_TRANSITIONS["occupied"], ["vacant-dirty"]);
  });
});

// Contract guards for the #774 features bound (BR-73; AC-FEA-1..3,
// FR-FEA-1..4, G-FEA-1..4, G-FEA-6..8, G-FEA-10..12). A present
// features is one plain object of at most 16 own string keys (1-64
// UTF-16 code units) with string (<=256 code units), finite-number, or
// boolean values; every other present value is refused
// VALIDATION_FAILED naming features with nothing written. An omitted
// features keeps create-{}/update-keeps meaning. The Postgres twins
// live in pgstore.test.ts behind TEST_PG_URL.
type FeaturesErrorEnvelope = {
  code: string;
  message: string;
  details: { field?: string };
  traceId: string;
};

const FEATURES_MESSAGE = msg("rooms.validation.features", {});

function assertFeaturesRefusal(result: { status: number; body: unknown }): FeaturesErrorEnvelope {
  assert.equal(result.status, 400);
  const envelope = result.body as FeaturesErrorEnvelope;
  assert.equal(envelope.code, "VALIDATION_FAILED");
  assert.deepEqual(envelope.details, { field: "features" });
  assert.equal(envelope.message, FEATURES_MESSAGE);
  assert.equal(typeof envelope.traceId, "string");
  assert.ok(envelope.traceId.length > 0);
  return envelope;
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

const FEATURES_FIXTURES: unknown[] = [
  { extraBed: true, balcony: true, seaView: true },
  { view: "sea" },
  { count: 2, ratio: 1.5, negative: -4 },
  { flag: false },
  { label: "s".repeat(256) },
  Object.fromEntries(Array.from({ length: 16 }, (_, i) => [`k${i}`, i % 2 === 0 ? true : `v${i}`])),
  { ["k".repeat(64)]: "v" },
];

const REFUSED_FEATURES_NON_OBJECTS: unknown[] = [
  null,
  "sea",
  7,
  true,
  ["sea"],
];

const REFUSED_FEATURES_OBJECTS: unknown[] = [
  Object.fromEntries(Array.from({ length: 17 }, (_, i) => [`k${i}`, i])),
  { "": "empty" },
  { ["k".repeat(65)]: "v" },
  { long: "s".repeat(257) },
  { view: { side: "sea" } },
  { tags: ["a"] },
  { floor: null },
];

describe("room and room-type features bound (#774, G-FEA-1..G-FEA-4, G-FEA-6..G-FEA-8)", () => {
  it("stores the accepted shape verbatim and keeps the absent create/update meaning (G-FEA-1, AC-FEA-1, FR-FEA-1)", async () => {
    const store = new RoomStore();
    await withServer(async (port) => {
      for (const [index, features] of FEATURES_FIXTURES.entries()) {
        const typeName = `Type${index}`;
        const typeRes = await request(port, "POST", "/v1/rooms/UpsertRoomType", {
          name: typeName,
          capacity: 2,
          bedType: "queen",
          features,
          actor: "manager",
        });
        assert.equal(typeRes.status, 200, typeName);
        assert.deepEqual((typeRes.body as { features: unknown }).features, features, typeName);
        const storedType = await store.resolveRoomType(typeName);
        assert.deepEqual(storedType.features, features, typeName);
        assert.equal(storedType.capacity, 2, typeName);
        assert.equal(storedType.bedType, "queen", typeName);

        const number = `1${String(index).padStart(2, "0")}`;
        const roomRes = await request(port, "POST", "/v1/rooms/UpsertRoom", {
          number,
          roomType: typeName,
          floor: "1",
          features,
          actor: "manager",
        });
        assert.equal(roomRes.status, 200, number);
        const storedRoom = await store.findRoom(number);
        assert.deepEqual(storedRoom.features, features, number);
        assert.equal(storedRoom.floor, "1", number);
        assert.equal(storedRoom.roomTypeId, storedType.id, number);
      }

      // Omitted on create stores {} on both operations.
      const emptyType = await request(port, "POST", "/v1/rooms/UpsertRoomType", {
        name: "Empty",
        actor: "manager",
      });
      assert.equal(emptyType.status, 200);
      assert.deepEqual((emptyType.body as { features: unknown }).features, {});
      const emptyRoom = await request(port, "POST", "/v1/rooms/UpsertRoom", {
        number: "900",
        roomType: "Empty",
        actor: "manager",
      });
      assert.equal(emptyRoom.status, 200);
      assert.deepEqual((await store.findRoom("900")).features, {});

      // Omitted on update keeps the stored object while other fields
      // and the room state move as today.
      const typeUpdate = await request(port, "POST", "/v1/rooms/UpsertRoomType", {
        name: "Type0",
        capacity: 4,
        actor: "manager",
      });
      assert.equal(typeUpdate.status, 200);
      assert.deepEqual((typeUpdate.body as { features: unknown }).features, FEATURES_FIXTURES[0]);
      assert.equal((typeUpdate.body as { capacity: number }).capacity, 4);
      const beforeState = (await store.findRoom("100")).state;
      const roomUpdate = await request(port, "POST", "/v1/rooms/UpsertRoom", {
        number: "100",
        roomType: "Type0",
        floor: "2",
        actor: "manager",
      });
      assert.equal(roomUpdate.status, 200);
      const updatedRoom = await store.findRoom("100");
      assert.deepEqual(updatedRoom.features, FEATURES_FIXTURES[0]);
      assert.equal(updatedRoom.floor, "2");
      assert.equal(updatedRoom.state, beforeState);
    }, store);
  });

  it("refuses every present non-object features on both operations and never coerces or drops it (G-FEA-2, AC-FEA-2, FR-FEA-2)", async () => {
    const store = new RoomStore();
    await store.upsertRoomType(
      { name: "Deluxe", capacity: 2, features: { seaView: true }, actor: "manager" },
      TOKEN,
    );
    await store.upsertRoom(
      { number: "101", roomType: "Deluxe", features: { extraBed: true }, actor: "manager" },
      TOKEN,
    );
    const typeBefore = cloneJson((await store.listRoomTypes()).find((type) => type.name === "Deluxe"));
    const roomBefore = cloneJson(await store.findRoom("101"));
    const traceIds = new Set<string>();

    await withServer(async (port) => {
      for (const features of REFUSED_FEATURES_NON_OBJECTS) {
        const label = `features=${JSON.stringify(features)}`;
        const type = await request(port, "POST", "/v1/rooms/UpsertRoomType", {
          name: "Deluxe",
          features,
          actor: "manager",
        });
        const typeEnvelope = assertFeaturesRefusal(type);
        assert.ok(!traceIds.has(typeEnvelope.traceId), label);
        traceIds.add(typeEnvelope.traceId);
        assert.deepEqual(await store.resolveRoomType("Deluxe"), typeBefore, label);

        const room = await request(port, "POST", "/v1/rooms/UpsertRoom", {
          number: "101",
          roomType: "Deluxe",
          features,
          actor: "manager",
        });
        const roomEnvelope = assertFeaturesRefusal(room);
        assert.ok(!traceIds.has(roomEnvelope.traceId), label);
        traceIds.add(roomEnvelope.traceId);
        assert.deepEqual(await store.findRoom("101"), roomBefore, label);
      }

      // A present null never coerces to {} or wipes the stored object.
      assert.deepEqual((await store.resolveRoomType("Deluxe")).features, { seaView: true });
      assert.deepEqual((await store.findRoom("101")).features, { extraBed: true });

      // A refused create leaves no row at all.
      const rejected = await request(port, "POST", "/v1/rooms/UpsertRoomType", {
        name: "Rejected",
        features: null,
        actor: "manager",
      });
      assertFeaturesRefusal(rejected);
      const list = await request(port, "POST", "/v1/rooms/ListRoomTypes", {});
      assert.equal(
        (list.body as { roomTypes: Array<{ name: string }> }).roomTypes.some((type) => type.name === "Rejected"),
        false,
      );
    }, store);

    assert.deepEqual(await store.resolveRoomType("Deluxe"), typeBefore);
    assert.deepEqual(await store.findRoom("101"), roomBefore);
  });

  it("refuses every out-of-bound object and non-finite value on both operations (G-FEA-3, AC-FEA-2, FR-FEA-2)", async () => {
    const store = new RoomStore();
    await store.upsertRoomType(
      { name: "Deluxe", capacity: 2, features: { seaView: true }, actor: "manager" },
      TOKEN,
    );
    await store.upsertRoom(
      { number: "101", roomType: "Deluxe", features: { extraBed: true }, actor: "manager" },
      TOKEN,
    );
    const typeBefore = cloneJson((await store.listRoomTypes()).find((type) => type.name === "Deluxe"));
    const roomBefore = cloneJson(await store.findRoom("101"));
    const traceIds = new Set<string>();

    await withServer(async (port) => {
      for (const features of REFUSED_FEATURES_OBJECTS) {
        const label = `features=${JSON.stringify(features)}`;
        const type = await request(port, "POST", "/v1/rooms/UpsertRoomType", {
          name: "Deluxe",
          features,
          actor: "manager",
        });
        const typeEnvelope = assertFeaturesRefusal(type);
        assert.ok(!traceIds.has(typeEnvelope.traceId), label);
        traceIds.add(typeEnvelope.traceId);
        assert.deepEqual(await store.resolveRoomType("Deluxe"), typeBefore, label);

        const room = await request(port, "POST", "/v1/rooms/UpsertRoom", {
          number: "101",
          roomType: "Deluxe",
          features,
          actor: "manager",
        });
        const roomEnvelope = assertFeaturesRefusal(room);
        assert.ok(!traceIds.has(roomEnvelope.traceId), label);
        traceIds.add(roomEnvelope.traceId);
        assert.deepEqual(await store.findRoom("101"), roomBefore, label);
      }

      // 1e999 must travel as raw JSON so JSON.parse yields Infinity.
      const nonFiniteType = await requestRawBody(
        port,
        "/v1/rooms/UpsertRoomType",
        `{"name":"Deluxe","features":{"count":1e999},"actor":"manager"}`,
      );
      assertFeaturesRefusal(nonFiniteType);
      const nonFiniteRoom = await requestRawBody(
        port,
        "/v1/rooms/UpsertRoom",
        `{"number":"101","roomType":"Deluxe","features":{"count":1e999},"actor":"manager"}`,
      );
      assertFeaturesRefusal(nonFiniteRoom);

      // A refused create leaves no row for either operation.
      const rejectedType = await request(port, "POST", "/v1/rooms/UpsertRoomType", {
        name: "Rejected",
        features: REFUSED_FEATURES_OBJECTS[0],
        actor: "manager",
      });
      assertFeaturesRefusal(rejectedType);
      const rejectedRoom = await request(port, "POST", "/v1/rooms/UpsertRoom", {
        number: "999",
        roomType: "Deluxe",
        features: REFUSED_FEATURES_OBJECTS[1],
        actor: "manager",
      });
      assertFeaturesRefusal(rejectedRoom);
      const list = await request(port, "POST", "/v1/rooms/ListRoomTypes", {});
      assert.equal(
        (list.body as { roomTypes: Array<{ name: string }> }).roomTypes.some((type) => type.name === "Rejected"),
        false,
      );
      await assert.rejects(() => store.findRoom("999"), (err: unknown) => (err as HttpError).code === "NOT_FOUND");
    }, store);

    // Infinity and NaN never arrive over JSON, so they are driven
    // through direct store calls on both operations.
    for (const value of [Infinity, -Infinity, NaN]) {
      for (const features of [{ count: value }, value]) {
        await assert.rejects(
          () => store.upsertRoomType({ name: "Deluxe", features, actor: "manager" }, TOKEN),
          (err: unknown) => {
            const http = err as HttpError;
            assert.equal(http.code, "VALIDATION_FAILED");
            assert.equal(http.status, 400);
            assert.equal(http.message, FEATURES_MESSAGE);
            assert.deepEqual(http.details, { field: "features" });
            return true;
          },
        );
        await assert.rejects(
          () => store.upsertRoom({ number: "101", roomType: "Deluxe", features, actor: "manager" }, TOKEN),
          (err: unknown) => {
            const http = err as HttpError;
            assert.equal(http.code, "VALIDATION_FAILED");
            assert.equal(http.status, 400);
            assert.equal(http.message, FEATURES_MESSAGE);
            assert.deepEqual(http.details, { field: "features" });
            return true;
          },
        );
      }
    }
    assert.deepEqual(await store.resolveRoomType("Deluxe"), typeBefore);
    assert.deepEqual(await store.findRoom("101"), roomBefore);
  });

  it("writes nothing and emits no room-upserted event on every refusal (G-FEA-4, AC-FEA-2, FR-FEA-2)", async () => {
    const store = new RoomStore();
    await store.upsertRoomType(
      { name: "Deluxe", capacity: 2, bedType: "king", features: { seaView: true }, actor: "manager" },
      TOKEN,
    );
    await store.upsertRoom(
      { number: "101", roomType: "Deluxe", capacity: 2, floor: "1", features: { extraBed: true }, actor: "manager" },
      TOKEN,
    );
    const typeBefore = cloneJson((await store.listRoomTypes()).find((type) => type.name === "Deluxe"));
    const roomBefore = cloneJson(await store.findRoom("101"));
    const eventCount = roomsInternals(store).outbox.length;
    const allRefusals = [...REFUSED_FEATURES_NON_OBJECTS, ...REFUSED_FEATURES_OBJECTS];

    await withServer(async (port) => {
      for (const features of allRefusals) {
        assertFeaturesRefusal(
          await request(port, "POST", "/v1/rooms/UpsertRoomType", {
            name: "Deluxe",
            capacity: 9,
            features,
            actor: "manager",
          }),
        );
        assertFeaturesRefusal(
          await request(port, "POST", "/v1/rooms/UpsertRoom", {
            number: "101",
            roomType: "Deluxe",
            floor: "9",
            features,
            actor: "manager",
          }),
        );
        assertFeaturesRefusal(
          await requestRawBody(
            port,
            "/v1/rooms/UpsertRoomType",
            `{"name":"Deluxe","features":{"count":1e999},"actor":"manager"}`,
          ),
        );
        assertFeaturesRefusal(
          await requestRawBody(
            port,
            "/v1/rooms/UpsertRoom",
            `{"number":"101","roomType":"Deluxe","features":{"count":1e999},"actor":"manager"}`,
          ),
        );
        assertFeaturesRefusal(
          await request(port, "POST", "/v1/rooms/UpsertRoomType", {
            name: "Rejected",
            features,
            actor: "manager",
          }),
        );
        assertFeaturesRefusal(
          await request(port, "POST", "/v1/rooms/UpsertRoom", {
            number: "999",
            roomType: "Deluxe",
            features,
            actor: "manager",
          }),
        );
        assert.deepEqual(await store.resolveRoomType("Deluxe"), typeBefore);
        assert.deepEqual(await store.findRoom("101"), roomBefore);
        assert.equal(roomsInternals(store).outbox.length, eventCount);
      }
    }, store);

    assert.deepEqual((await store.listRoomTypes()).find((type) => type.name === "Deluxe"), typeBefore);
    assert.deepEqual(await store.findRoom("101"), roomBefore);
    assert.equal(roomsInternals(store).outbox.length, eventCount);
    assert.equal((await store.listRoomTypes()).some((type) => type.name === "Rejected"), false);
    await assert.rejects(() => store.findRoom("999"), (err: unknown) => (err as HttpError).code === "NOT_FOUND");
  });

  it("keeps one shared check, the refusal order, and roomType precedence (G-FEA-6, FR-FEA-3)", async () => {
    // One exported helper beside requireCapacity/releaseTarget; no
    // tolerant typeof-only features check survives in either store.
    assert.equal(typeof requireFeatures, "function");
    assert.equal(requireFeatures(undefined), undefined);
    assert.deepEqual(requireFeatures({ seaView: true }), { seaView: true });
    assert.throws(() => requireFeatures(null), (err: unknown) => (err as HttpError).details["field"] === "features");
    const storeSource = readFileSync(join(__dirname, "..", "src", "store.ts"), "utf8");
    const pgSource = readFileSync(join(__dirname, "..", "src", "pgstore.ts"), "utf8");
    assert.equal(storeSource.includes("typeof input.features"), false);
    assert.equal(pgSource.includes("typeof input.features"), false);
    assert.match(pgSource, /requireFeatures\(input\.features\)/);
    assert.match(storeSource, /export function requireFeatures/);

    const store = new RoomStore();
    await store.upsertRoomType({ name: "Deluxe", capacity: 2, actor: "manager" }, TOKEN);
    await store.upsertRoom({ number: "101", roomType: "Deluxe", actor: "manager" }, TOKEN);
    await withServer(async (port) => {
      // Existing checks keep their order and messages.
      const missingName = await request(port, "POST", "/v1/rooms/UpsertRoomType", {
        features: { tags: ["a"] },
        actor: "manager",
      });
      assert.equal(missingName.status, 400);
      assert.equal((missingName.body as FeaturesErrorEnvelope).details.field, "name");

      const missingActor = await request(port, "POST", "/v1/rooms/UpsertRoomType", {
        name: "Deluxe",
        features: { tags: ["a"] },
      });
      assert.equal(missingActor.status, 400);
      assert.equal((missingActor.body as FeaturesErrorEnvelope).details.field, "actor");

      const badCapacity = await request(port, "POST", "/v1/rooms/UpsertRoomType", {
        name: "Deluxe",
        capacity: 0,
        features: { tags: ["a"] },
        actor: "manager",
      });
      assert.equal(badCapacity.status, 400);
      assert.equal((badCapacity.body as FeaturesErrorEnvelope).details.field, "capacity");

      // Unknown roomType keeps precedence ahead of features.
      const unknownType = await request(port, "POST", "/v1/rooms/UpsertRoom", {
        number: "101",
        roomType: "NoSuchType",
        features: { tags: ["a"] },
        actor: "manager",
      });
      assert.equal(unknownType.status, 404);
      assert.equal((unknownType.body as FeaturesErrorEnvelope).code, "NOT_FOUND");
    }, store);
  });

  it("keeps stored objects outside the bound reading unchanged with no migration or CHECK (G-FEA-7, AC-FEA-3, FR-FEA-3)", async () => {
    const store = new RoomStore();
    const internals = store as unknown as {
      roomTypes: Map<string, { id: string; name: string; capacity: number | null; bedType: string | null; features: unknown }>;
      roomTypesByName: Map<string, { id: string; name: string; capacity: number | null; bedType: string | null; features: unknown }>;
      rooms: Map<string, { id: string; number: string; roomTypeId: string; floor: string | null; bedType: string | null; capacity: number | null; features: unknown; state: string }>;
    };
    const legacyType = {
      id: "00000000-0000-4000-8000-000000000774",
      name: "Legacy",
      capacity: 2,
      bedType: null,
      features: ["sea"],
    };
    internals.roomTypes.set(legacyType.id, legacyType);
    internals.roomTypesByName.set("Legacy", legacyType);
    const legacyRooms = [
      { number: "701", features: { view: { side: "sea" } } },
      { number: "702", features: { note: "x".repeat(300) } },
      { number: "703", features: Object.fromEntries(Array.from({ length: 17 }, (_, i) => [`k${i}`, i])) },
    ].map(({ number, features }) => ({
      id: `00000000-0000-4000-8000-0000000007${number.slice(-2)}`,
      number,
      roomTypeId: legacyType.id,
      floor: "7",
      bedType: null,
      capacity: 2,
      features,
      state: "vacant-inspected",
    }));
    for (const room of legacyRooms) {
      internals.rooms.set(room.number, room);
    }

    assert.deepEqual((await store.resolveRoomType("Legacy")).features, ["sea"]);
    assert.deepEqual((await store.listRoomTypes()).find((type) => type.name === "Legacy")?.features, ["sea"]);
    for (const room of legacyRooms) {
      assert.deepEqual((await store.findRoom(room.number)).features, room.features);
    }
    const listed = await store.listRoomsByState("vacant-inspected");
    for (const room of legacyRooms) {
      assert.deepEqual(listed.find((item) => item.number === room.number)?.features, room.features);
    }

    // An ordinary read and a refused update do not repair or rewrite.
    await withServer(async (port) => {
      const refused = await request(port, "POST", "/v1/rooms/UpsertRoomType", {
        name: "Legacy",
        features: null,
        actor: "manager",
      });
      assertFeaturesRefusal(refused);
    }, store);
    assert.deepEqual((await store.resolveRoomType("Legacy")).features, ["sea"]);
    for (const room of legacyRooms) {
      assert.deepEqual((await store.findRoom(room.number)).features, room.features);
    }

    // No migration or CHECK was added under services/rooms/migrations.
    const migrationsDir = join(__dirname, "..", "migrations");
    assert.deepEqual(readdirSync(migrationsDir).sort(), ["001_boot.sql", "002_schema.sql"]);
    const schemaSql = readFileSync(join(migrationsDir, "002_schema.sql"), "utf8");
    const featureLines = schemaSql.split("\n").filter((line) => line.includes("features"));
    assert.equal(featureLines.length, 2);
    for (const line of featureLines) {
      assert.match(line, /features JSONB NOT NULL DEFAULT '\{\}'/);
      assert.equal(line.includes("CHECK"), false);
    }
  });

  it("answers one plain catalogue sentence with EN/VI parity and no leaked internals (G-FEA-8, AC-FEA-2, NFR-I18N-1)", () => {
    assert.equal(FEATURES_MESSAGE, "features must be an object of at most 16 fields whose values are text up to 256 characters, numbers, or true/false.");
    for (const forbidden of ["VALIDATION_FAILED", "400", "INTERNAL_ERROR", "SQL", "stack", "postgres", "driver"]) {
      assert.equal(FEATURES_MESSAGE.includes(forbidden), false, forbidden);
    }
    const repoRoot = join(__dirname, "..", "..", "..");
    const en = JSON.parse(readFileSync(join(repoRoot, "messages", "en.json"), "utf8")) as {
      messages: Record<string, string>;
    };
    const vi = JSON.parse(readFileSync(join(repoRoot, "messages", "vi.json"), "utf8")) as {
      messages: Record<string, string>;
    };
    assert.equal(en.messages["rooms.validation.features"], FEATURES_MESSAGE);
    assert.ok((vi.messages["rooms.validation.features"] ?? "").length > 0);
    const placeholders = (pattern: string): string[] => [...pattern.matchAll(/\{([A-Za-z0-9_]+)\}/g)].map((match) => match[1]);
    assert.deepEqual(placeholders(vi.messages["rooms.validation.features"]), placeholders(en.messages["rooms.validation.features"]));
  });
});
