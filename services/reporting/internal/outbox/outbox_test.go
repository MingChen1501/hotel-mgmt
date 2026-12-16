package outbox

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"time"

	"github.com/MingChen1501/hotel-mgmt/services/reporting/internal/handler"
	"github.com/MingChen1501/hotel-mgmt/services/reporting/internal/service"
	"github.com/MingChen1501/hotel-mgmt/services/reporting/internal/store"
)

type fakeSource struct {
	rows []Row
	err  error
}

func (f *fakeSource) Fetch(context.Context) ([]Row, error) {
	if f.err != nil {
		return nil, f.err
	}
	return f.rows, nil
}

func moment(day, clock string) time.Time {
	value, err := time.Parse(time.RFC3339, day+"T"+clock+"Z")
	if err != nil {
		panic(err)
	}
	return value
}

// labRows mirrors the owning-module outbox payload shapes the live desk
// loop emits (reservations, stay, rooms, rates, billing), including the
// fields the emitters leave in columns or omit and the dispatcher must
// normalize for the reporting projections.
func labRows() []Row {
	const day = "2026-12-16"
	return []Row{
		{Schema: "reservations", ID: 1, Aggregate: "reservation", EventType: "created", OccurredAt: moment(day, "09:00:00"), Payload: map[string]any{
			"reservationRef": "RSV-1", "roomTypeId": "deluxe", "arrivalDate": day, "departureDate": "2026-12-18", "guestId": "guest-1",
		}},
		{Schema: "reservations", ID: 2, Aggregate: "reservation", EventType: "created", OccurredAt: moment(day, "09:01:00"), Payload: map[string]any{
			"reservationRef": "RSV-2", "roomTypeId": "deluxe", "arrivalDate": day, "departureDate": "2026-12-17", "guestId": "guest-2",
		}},
		{Schema: "reservations", ID: 3, Aggregate: "reservation", EventType: "created", OccurredAt: moment(day, "09:02:00"), Payload: map[string]any{
			"reservationRef": "RSV-3", "roomTypeId": "standard", "arrivalDate": day, "departureDate": "2026-12-19", "guestId": "guest-3",
		}},
		{Schema: "reservations", ID: 4, Aggregate: "reservation", EventType: "checked-in", OccurredAt: moment(day, "10:00:00"), Payload: map[string]any{
			"reservationRef": "RSV-1", "stayId": "stay-1",
		}},
		{Schema: "reservations", ID: 5, Aggregate: "reservation", EventType: "checked-in", OccurredAt: moment(day, "10:05:00"), Payload: map[string]any{
			"reservationRef": "RSV-2", "stayId": "stay-2",
		}},
		{Schema: "reservations", ID: 6, Aggregate: "reservation", EventType: "checked-in", OccurredAt: moment(day, "10:10:00"), Payload: map[string]any{
			"reservationRef": "RSV-3", "stayId": "stay-3",
		}},
		{Schema: "stay", ID: 1, Aggregate: "stay", EventType: "checked-in", OccurredAt: moment(day, "10:00:00"), Payload: map[string]any{
			"stayId": "stay-1", "reservationId": "res-1", "roomId": "101",
		}},
		{Schema: "stay", ID: 2, Aggregate: "stay", EventType: "checked-out", OccurredAt: moment(day, "15:00:00"), Payload: map[string]any{
			"stayId": "stay-1", "folioId": "folio-1",
		}},
		{Schema: "stay", ID: 3, Aggregate: "stay", EventType: "checked-in", OccurredAt: moment(day, "10:05:00"), Payload: map[string]any{
			"stayId": "stay-2", "reservationId": "res-2", "roomId": "102",
		}},
		{Schema: "stay", ID: 4, Aggregate: "stay", EventType: "checked-out", OccurredAt: moment(day, "15:01:00"), Payload: map[string]any{
			"stayId": "stay-2", "folioId": "folio-2",
		}},
		{Schema: "stay", ID: 5, Aggregate: "stay", EventType: "checked-in", OccurredAt: moment(day, "10:10:00"), Payload: map[string]any{
			"stayId": "stay-3", "reservationId": "res-3", "roomId": "103",
		}},
		{Schema: "rooms", ID: 1, Aggregate: "room-type", EventType: "room-upserted", OccurredAt: moment(day, "08:00:00"), Payload: map[string]any{
			"roomTypeId": "type-1", "name": "Standard",
		}},
		{Schema: "rooms", ID: 2, Aggregate: "room", EventType: "room-upserted", OccurredAt: moment(day, "08:01:00"), Payload: map[string]any{
			"roomNumber": "101", "roomTypeId": "type-1",
		}},
		{Schema: "rooms", ID: 3, Aggregate: "room", EventType: "room-upserted", OccurredAt: moment(day, "08:02:00"), Payload: map[string]any{
			"roomNumber": "102", "roomTypeId": "type-1",
		}},
		{Schema: "rooms", ID: 4, Aggregate: "room", EventType: "room-upserted", OccurredAt: moment(day, "08:03:00"), Payload: map[string]any{
			"roomNumber": "103", "roomTypeId": "type-1",
		}},
		{Schema: "rooms", ID: 5, Aggregate: "room", EventType: "state-changed", OccurredAt: moment(day, "10:00:00"), Payload: map[string]any{
			"roomNumber": "101", "stayLink": "stay-1",
		}},
		{Schema: "rooms", ID: 6, Aggregate: "room", EventType: "state-changed", OccurredAt: moment(day, "10:05:00"), Payload: map[string]any{
			"roomNumber": "102", "stayLink": "stay-2",
		}},
		{Schema: "rooms", ID: 7, Aggregate: "room", EventType: "state-changed", OccurredAt: moment(day, "10:10:00"), Payload: map[string]any{
			"roomNumber": "103", "stayLink": "stay-3",
		}},
		{Schema: "rooms", ID: 8, Aggregate: "room", EventType: "state-changed", OccurredAt: moment(day, "15:00:00"), Payload: map[string]any{
			"roomNumber": "101", "newState": "vacant-dirty",
		}},
		{Schema: "rooms", ID: 9, Aggregate: "room", EventType: "state-changed", OccurredAt: moment(day, "15:01:00"), Payload: map[string]any{
			"roomNumber": "102", "newState": "vacant-clean",
		}},
		{Schema: "rates", ID: 1, Aggregate: "rate-plan", EventType: "rate-plan-changed", OccurredAt: moment(day, "08:10:00"), Payload: map[string]any{
			"ratePlanName": "RACK",
		}},
		{Schema: "billing", ID: 1, Aggregate: "folio", EventType: "charge-posted", OccurredAt: moment(day, "11:00:00"), Payload: map[string]any{
			"folioId": "folio-1", "lineId": "line-1", "businessDate": day, "kind": "room", "amountMinor": float64(120000),
		}},
		{Schema: "billing", ID: 2, Aggregate: "folio", EventType: "charge-posted", OccurredAt: moment(day, "11:05:00"), Payload: map[string]any{
			"folioId": "folio-1", "lineId": "line-2", "businessDate": day, "kind": "extra", "amountMinor": float64(2500),
		}},
		{Schema: "billing", ID: 3, Aggregate: "folio", EventType: "payment-recorded", OccurredAt: moment(day, "11:10:00"), Payload: map[string]any{
			"folioId": "folio-1", "paymentId": "payment-1", "businessDate": day, "amountMinor": float64(60000),
		}},
		{Schema: "billing", ID: 4, Aggregate: "folio", EventType: "charge-posted", OccurredAt: moment(day, "11:20:00"), Payload: map[string]any{
			"folioId": "folio-2", "lineId": "line-3", "businessDate": day, "kind": "room", "amountMinor": float64(90000),
		}},
	}
}

func post(t *testing.T, mux http.Handler, path string, body map[string]any) map[string]any {
	t.Helper()
	encoded, err := json.Marshal(body)
	if err != nil {
		t.Fatalf("marshal body: %v", err)
	}
	req := httptest.NewRequest(http.MethodPost, path, bytes.NewReader(encoded))
	req.Header.Set("Authorization", "Bearer desk-token")
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("%s status = %d: %s", path, rec.Code, rec.Body.String())
	}
	var decoded map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &decoded); err != nil {
		t.Fatalf("%s response is not JSON: %v", path, err)
	}
	return decoded
}

func requireNonZeroAsOf(t *testing.T, name string, body map[string]any) {
	t.Helper()
	asOf, ok := body["asOf"].(string)
	if !ok || asOf == "" || asOf[:4] == "0001" {
		t.Fatalf("%s asOf = %v, want a non-zero report time", name, body["asOf"])
	}
}

// TestLiveOutboxSyncPopulatesAllReports is the #825 wiring guard: the
// syncer reads owning-module outbox rows, rebuilds the in-memory read
// model, and all four read routes answer real figures with a non-zero
// asOf. Before the wiring the store stays empty and every report has
// zero rows and a zero stamp.
func TestLiveOutboxSyncPopulatesAllReports(t *testing.T) {
	st := store.New()
	syncer := NewSyncer(&fakeSource{rows: labRows()}, st, nil)
	if err := syncer.Sync(context.Background()); err != nil {
		t.Fatalf("Sync: %v", err)
	}
	mux := handler.NewMux(service.New(st))

	sheet := post(t, mux, "/v1/reporting/DailySheet", map[string]any{"businessDate": "2026-12-16"})
	requireNonZeroAsOf(t, "DailySheet", sheet)
	arrivals, _ := sheet["arrivals"].([]any)
	if len(arrivals) != 3 {
		t.Fatalf("DailySheet arrivals = %v, want RSV-1, RSV-2, RSV-3", sheet["arrivals"])
	}
	departures, _ := sheet["departures"].([]any)
	if len(departures) != 2 {
		t.Fatalf("DailySheet departures = %v, want stay-1 and stay-2", sheet["departures"])
	}
	inHouse, _ := sheet["inHouse"].([]any)
	if len(inHouse) != 1 {
		t.Fatalf("DailySheet inHouse = %v, want stay-3", sheet["inHouse"])
	}
	balances, _ := sheet["openBalances"].([]any)
	if len(balances) != 2 {
		t.Fatalf("DailySheet openBalances = %v, want folio-1 and folio-2", sheet["openBalances"])
	}
	firstBalance, _ := balances[0].(map[string]any)
	if firstBalance["folioId"] != "folio-1" || firstBalance["balanceMinor"] != float64(62500) {
		t.Fatalf("first open balance = %v, want folio-1 at 62500", firstBalance)
	}

	occupancy := post(t, mux, "/v1/reporting/OccupancyReport", map[string]any{"dateFrom": "2026-12-16", "dateTo": "2026-12-16"})
	requireNonZeroAsOf(t, "OccupancyReport", occupancy)
	nights, _ := occupancy["nights"].([]any)
	if len(nights) != 2 {
		t.Fatalf("OccupancyReport nights = %v, want deluxe and standard rows", occupancy["nights"])
	}
	occupied := map[string]float64{}
	for _, raw := range nights {
		row, _ := raw.(map[string]any)
		occupied[row["roomTypeId"].(string)], _ = row["occupied"].(float64)
	}
	if occupied["deluxe"] != 2 || occupied["standard"] != 1 {
		t.Fatalf("OccupancyReport occupied = %v, want deluxe 2 standard 1", occupied)
	}

	revenue := post(t, mux, "/v1/reporting/RevenueSummary", map[string]any{"dateFrom": "2026-12-16", "dateTo": "2026-12-16"})
	requireNonZeroAsOf(t, "RevenueSummary", revenue)
	days, _ := revenue["days"].([]any)
	day, _ := days[0].(map[string]any)
	if day["roomRevenue"] != float64(210000) || day["extraRevenue"] != float64(2500) {
		t.Fatalf("RevenueSummary day = %v, want room 210000 extra 2500", day)
	}

	housekeeping := post(t, mux, "/v1/reporting/HousekeepingReport", map[string]any{})
	requireNonZeroAsOf(t, "HousekeepingReport", housekeeping)
	rooms, _ := housekeeping["rooms"].([]any)
	if len(rooms) != 2 {
		t.Fatalf("HousekeepingReport rooms = %v, want 101 dirty and 102 clean", housekeeping["rooms"])
	}
	firstRoom, _ := rooms[0].(map[string]any)
	if firstRoom["roomNumber"] != "101" || firstRoom["state"] != "vacant-dirty" {
		t.Fatalf("first housekeeping room = %v, want 101 vacant-dirty", firstRoom)
	}

	// A second poll over the same log is idempotent: duplicate ids
	// never double-count rows or revenue.
	if err := syncer.Sync(context.Background()); err != nil {
		t.Fatalf("second Sync: %v", err)
	}
	again := post(t, mux, "/v1/reporting/RevenueSummary", map[string]any{"dateFrom": "2026-12-16", "dateTo": "2026-12-16"})
	againDays, _ := again["days"].([]any)
	againDay, _ := againDays[0].(map[string]any)
	if againDay["roomRevenue"] != float64(210000) || againDay["extraRevenue"] != float64(2500) {
		t.Fatalf("revenue after duplicate sync = %v, want unchanged totals", againDay)
	}
}

func TestNormalizeKeepsLegacyBillingRowsNonBlocking(t *testing.T) {
	rows := append(labRows(), Row{
		Schema: "billing", ID: 99, Aggregate: "folio", EventType: "charge-posted",
		OccurredAt: moment("2026-12-16", "12:00:00"),
		Payload:    map[string]any{"folioId": "folio-legacy", "lineId": "line-legacy"},
	})
	events := Normalize(rows)
	var legacy string
	for _, event := range events {
		if event.ID == "billing:99" {
			legacy = event.Type
		}
	}
	if legacy != "folio.charge-posted.legacy" {
		t.Fatalf("legacy billing event type = %q, want folio.charge-posted.legacy", legacy)
	}
	st := store.New()
	if oerr := st.Rebuild(events); oerr != nil {
		t.Fatalf("Rebuild refused a legacy billing row: %v", oerr)
	}
	if st.AsOf().IsZero() {
		t.Fatal("legacy row did not advance asOf")
	}
}

func TestNormalizeTracksBlockTransitionsForStateFallback(t *testing.T) {
	rows := []Row{
		{Schema: "rooms", ID: 1, Aggregate: "room", EventType: "room-upserted",
			OccurredAt: moment("2026-12-16", "08:00:00"),
			Payload:    map[string]any{"roomNumber": "201", "roomTypeId": "type-1", "state": "vacant-clean"}},
		{Schema: "rooms", ID: 2, Aggregate: "room", EventType: "blocked",
			OccurredAt: moment("2026-12-16", "09:00:00"),
			Payload:    map[string]any{"roomNumber": "201", "dateFrom": "2026-12-16", "dateTo": "2026-12-18", "reason": "maintenance"}},
		{Schema: "rooms", ID: 3, Aggregate: "room", EventType: "block-released",
			OccurredAt: moment("2026-12-16", "10:00:00"),
			Payload:    map[string]any{"roomNumber": "201", "dateFrom": "2026-12-16", "dateTo": "2026-12-18", "reason": "fixed"}},
		{Schema: "rooms", ID: 4, Aggregate: "room", EventType: "room-upserted",
			OccurredAt: moment("2026-12-16", "11:00:00"),
			Payload:    map[string]any{"roomNumber": "201", "roomTypeId": "type-1"}},
		{Schema: "rooms", ID: 5, Aggregate: "room", EventType: "room-upserted",
			OccurredAt: moment("2026-12-16", "08:00:00"),
			Payload:    map[string]any{"roomNumber": "202", "roomTypeId": "type-1", "state": "vacant-clean"}},
		{Schema: "rooms", ID: 6, Aggregate: "room", EventType: "blocked",
			OccurredAt: moment("2026-12-16", "09:00:00"),
			Payload:    map[string]any{"roomNumber": "202", "dateFrom": "2026-12-16", "dateTo": "2026-12-18", "reason": "maintenance"}},
		{Schema: "rooms", ID: 7, Aggregate: "room", EventType: "room-upserted",
			OccurredAt: moment("2026-12-16", "11:00:00"),
			Payload:    map[string]any{"roomNumber": "202", "roomTypeId": "type-1"}},
	}
	events := Normalize(rows)
	states := map[string]any{}
	for _, event := range events {
		if event.ID == "rooms:4" || event.ID == "rooms:7" {
			states[event.ID] = event.Payload["state"]
		}
	}
	if states["rooms:4"] != "vacant-dirty" {
		t.Fatalf("room state after block-released fallback = %v, want vacant-dirty", states["rooms:4"])
	}
	if states["rooms:7"] != "out-of-order" {
		t.Fatalf("room state after blocked-only fallback = %v, want out-of-order", states["rooms:7"])
	}
}

func TestNormalizeEqualTimestampTieBreak(t *testing.T) {
	at := moment("2026-12-16", "09:00:00")
	rows := []Row{
		{Schema: "rooms", ID: 2, Aggregate: "room", EventType: "room-upserted", OccurredAt: at,
			Payload: map[string]any{"roomNumber": "102", "state": "vacant-clean"}},
		{Schema: "reservations", ID: 3, Aggregate: "reservation", EventType: "created", OccurredAt: at,
			Payload: map[string]any{"reservationRef": "RSV-3", "roomTypeId": "standard", "arrivalDate": "2026-12-16", "departureDate": "2026-12-17"}},
		{Schema: "reservations", ID: 1, Aggregate: "reservation", EventType: "created", OccurredAt: at,
			Payload: map[string]any{"reservationRef": "RSV-1", "roomTypeId": "standard", "arrivalDate": "2026-12-16", "departureDate": "2026-12-17"}},
		{Schema: "rooms", ID: 1, Aggregate: "room", EventType: "room-upserted", OccurredAt: at,
			Payload: map[string]any{"roomNumber": "101", "state": "vacant-clean"}},
	}
	events := Normalize(rows)
	wantIDs := []string{"reservations:1", "reservations:3", "rooms:1", "rooms:2"}
	for i, want := range wantIDs {
		if events[i].ID != want {
			t.Fatalf("event %d id = %s, want %s (schema order, then id)", i, events[i].ID, want)
		}
	}
}

// TestPostgresSourceFetchReadsAndSortsOutboxRows exercises the
// PostgresSource.Fetch SQL and scanning path against a real engine
// when DATABASE_URL is set; it skips otherwise so `go test ./...`
// stays green without a database. Each run uses uniquely named
// throwaway schemas so it never reads or mutates the real outbox
// tables.
func TestPostgresSourceFetchReadsAndSortsOutboxRows(t *testing.T) {
	url := os.Getenv("DATABASE_URL")
	if url == "" {
		t.Skip("DATABASE_URL unset; skipping Postgres source test.")
	}
	db, err := OpenPostgres(url)
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })

	suffix := fmt.Sprintf("%d", time.Now().UnixNano())
	schemas := []string{
		"outbox_test_reservations_" + suffix,
		"outbox_test_rooms_" + suffix,
	}
	for _, schema := range schemas {
		if _, err := db.Exec(fmt.Sprintf(`CREATE SCHEMA %s`, schema)); err != nil {
			t.Fatalf("create schema %s: %v", schema, err)
		}
		schema := schema
		t.Cleanup(func() {
			_, _ = db.Exec(fmt.Sprintf(`DROP SCHEMA IF EXISTS %s CASCADE`, schema))
		})
		if _, err := db.Exec(fmt.Sprintf(`
			CREATE TABLE %s.outbox (
				id BIGSERIAL PRIMARY KEY,
				aggregate TEXT NOT NULL,
				event_type TEXT NOT NULL,
				payload JSONB NOT NULL,
				occurred_at TIMESTAMPTZ NOT NULL
			)`, schema)); err != nil {
			t.Fatalf("create table %s.outbox: %v", schema, err)
		}
	}

	base := time.Date(2026, 12, 16, 10, 0, 0, 0, time.UTC)
	insert := func(schema string, id int64, aggregate, eventType, payload string, at time.Time) {
		t.Helper()
		if _, err := db.Exec(
			fmt.Sprintf(`INSERT INTO %s.outbox (id, aggregate, event_type, payload, occurred_at) VALUES ($1, $2, $3, $4, $5)`, schema),
			id, aggregate, eventType, payload, at,
		); err != nil {
			t.Fatalf("insert %s.outbox row %d: %v", schema, id, err)
		}
	}
	insert(schemas[0], 1, "reservation", "created", `{"reservationRef":"RSV-1"}`, base)
	insert(schemas[1], 1, "room", "room-upserted", `{"roomNumber":"101"}`, base.Add(time.Minute))
	insert(schemas[0], 2, "reservation", "created", `null`, base.Add(2*time.Minute))
	// Equal occurred_at rows exercise the global schema-order and ID
	// tie-breakers, not just the per-schema SQL order.
	insert(schemas[1], 2, "room", "room-upserted", `{"roomNumber":"102"}`, base.Add(2*time.Minute))
	insert(schemas[0], 3, "reservation", "created", `{"reservationRef":"RSV-3"}`, base.Add(2*time.Minute))

	source := &PostgresSource{db: db, tables: schemas}
	rows, err := source.Fetch(context.Background())
	if err != nil {
		t.Fatalf("Fetch: %v", err)
	}
	if len(rows) != 5 {
		t.Fatalf("Fetch returned %d rows, want 5: %+v", len(rows), rows)
	}
	wantSchemas := []string{schemas[0], schemas[1], schemas[0], schemas[0], schemas[1]}
	wantIDs := []int64{1, 1, 2, 3, 2}
	wantTimes := []time.Time{base, base.Add(time.Minute), base.Add(2 * time.Minute), base.Add(2 * time.Minute), base.Add(2 * time.Minute)}
	for i, row := range rows {
		if row.Schema != wantSchemas[i] || row.ID != wantIDs[i] {
			t.Fatalf("row %d = %s:%d, want %s:%d", i, row.Schema, row.ID, wantSchemas[i], wantIDs[i])
		}
		if !row.OccurredAt.Equal(wantTimes[i]) {
			t.Fatalf("row %d occurred_at = %s, want %s", i, row.OccurredAt, wantTimes[i])
		}
	}
	if rows[0].Aggregate != "reservation" || rows[0].EventType != "created" || rows[0].Payload["reservationRef"] != "RSV-1" {
		t.Fatalf("row 0 = %+v, want decoded reservation.created payload", rows[0])
	}
	if rows[1].Payload["roomNumber"] != "101" {
		t.Fatalf("row 1 payload = %v, want roomNumber 101", rows[1].Payload)
	}
	if len(rows[2].Payload) != 0 {
		t.Fatalf("row 2 payload = %v, want empty map for null payload", rows[2].Payload)
	}
}

func TestSyncFailureKeepsLastGoodReadModel(t *testing.T) {
	source := &fakeSource{rows: labRows()}
	st := store.New()
	syncer := NewSyncer(source, st, nil)
	if err := syncer.Sync(context.Background()); err != nil {
		t.Fatalf("Sync: %v", err)
	}
	before := st.AsOf()
	source.err = errors.New("database unavailable")
	if err := syncer.Sync(context.Background()); err == nil {
		t.Fatal("Sync succeeded with a failed outbox read")
	}
	if !st.AsOf().Equal(before) {
		t.Fatalf("asOf moved after failed sync: %s -> %s", before, st.AsOf())
	}
}
