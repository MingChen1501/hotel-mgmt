// Package outbox feeds the Reporting read model from the owning
// modules' transactional outbox tables (LLD sections 0 and 7; issue
// #825). The rebuild job polls the append-only outbox log, maps each
// row to a normalized domain event, and swaps a complete candidate
// read model in through store.Rebuild. Reporting never reads another
// module's business tables: the outbox rows are its only input.
package outbox

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"sort"
	"strings"
	"time"

	_ "github.com/lib/pq"
)

// Row is one owning-module outbox row as stored in <schema>.outbox.
type Row struct {
	Schema     string
	ID         int64
	Aggregate  string
	EventType  string
	Payload    map[string]any
	OccurredAt time.Time
}

// Source returns the complete outbox slice the read model is rebuilt
// from. The interface keeps the live SQL source testable without a
// database.
type Source interface {
	Fetch(ctx context.Context) ([]Row, error)
}

// outboxTables lists the owning-module outbox tables Reporting
// consumes. Each schema owns its own transactional outbox; the order
// here is only a deterministic tie-breaker for equal timestamps.
var outboxTables = []string{
	"reservations",
	"stay",
	"rooms",
	"rates",
	"billing",
	"guests",
	"admin",
}

// OpenPostgres opens and pings the shared engine. The URL is the
// DATABASE_URL already wired in deploy/compose.yaml. lib/pq
// negotiates SSL by default, so a URL without an explicit sslmode
// dials plaintext on the hotel LAN, matching the other Go modules.
func OpenPostgres(url string) (*sql.DB, error) {
	if !strings.Contains(url, "sslmode=") {
		separator := "?"
		if strings.Contains(url, "?") {
			separator = "&"
		}
		url += separator + "sslmode=disable"
	}
	db, err := sql.Open("postgres", url)
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(10)
	if err := db.Ping(); err != nil {
		_ = db.Close()
		return nil, err
	}
	return db, nil
}

// PostgresSource reads every consumed outbox table from the shared
// PostgreSQL engine.
type PostgresSource struct {
	db     *sql.DB
	tables []string
}

// NewPostgresSource returns a Source over db.
func NewPostgresSource(db *sql.DB) *PostgresSource {
	return &PostgresSource{db: db, tables: outboxTables}
}

// Fetch reads the complete outbox slice ordered by occurred_at and
// id inside each schema, then returns the rows sorted globally by
// occurred_at with schema table order and then id as deterministic
// tie-breakers, consistent with Normalize. Reading all rows (not only
// dispatched_at IS NULL) is deliberate:
// the read model is in memory and rebuilds from the full log after a
// restart, while this job never mutates another schema's outbox.
func (s *PostgresSource) Fetch(ctx context.Context) ([]Row, error) {
	tables := s.tables
	if len(tables) == 0 {
		tables = outboxTables
	}
	var rows []Row
	for _, schema := range tables {
		query := fmt.Sprintf(
			`SELECT id, aggregate, event_type, payload, occurred_at FROM %s.outbox ORDER BY occurred_at, id`,
			schema,
		)
		result, err := s.db.QueryContext(ctx, query)
		if err != nil {
			return nil, fmt.Errorf("read %s.outbox: %w", schema, err)
		}
		for result.Next() {
			var row Row
			var payload []byte
			row.Schema = schema
			if err := result.Scan(&row.ID, &row.Aggregate, &row.EventType, &payload, &row.OccurredAt); err != nil {
				_ = result.Close()
				return nil, fmt.Errorf("scan %s.outbox: %w", schema, err)
			}
			row.Payload = map[string]any{}
			if len(payload) > 0 {
				if err := json.Unmarshal(payload, &row.Payload); err != nil {
					_ = result.Close()
					return nil, fmt.Errorf("decode %s.outbox row %d payload: %w", schema, row.ID, err)
				}
				if row.Payload == nil {
					row.Payload = map[string]any{}
				}
			}
			rows = append(rows, row)
		}
		if err := result.Err(); err != nil {
			_ = result.Close()
			return nil, fmt.Errorf("read %s.outbox: %w", schema, err)
		}
		if err := result.Close(); err != nil {
			return nil, fmt.Errorf("close %s.outbox: %w", schema, err)
		}
	}
	ranks := make(map[string]int, len(tables))
	for index, schema := range tables {
		ranks[schema] = index
	}
	sort.SliceStable(rows, func(i, j int) bool {
		return rowLessWithSchemaOrder(rows[i], rows[j], ranks)
	})
	return rows, nil
}
