package outbox

import (
	"context"
	"fmt"
	"log"
	"time"

	"github.com/MingChen1501/hotel-mgmt/services/reporting/internal/store"
)

// DefaultPollInterval is how often the rebuild job reconciles the
// in-memory read model with the owning-module outbox log.
const DefaultPollInterval = time.Second

// Syncer rebuilds the Reporting read model from a Source. Every poll
// replays the complete outbox slice through store.Rebuild, which
// publishes a complete candidate only after every event projects and
// keeps the last good set on failure.
type Syncer struct {
	source  Source
	store   *store.Store
	logger  *log.Logger
	lastErr string
}

// NewSyncer returns a Syncer writing into st. A nil logger discards
// poll errors.
func NewSyncer(source Source, st *store.Store, logger *log.Logger) *Syncer {
	return &Syncer{source: source, store: st, logger: logger}
}

// Sync fetches the outbox slice and publishes the rebuilt read model
// in one swap.
func (s *Syncer) Sync(ctx context.Context) error {
	rows, err := s.source.Fetch(ctx)
	if err != nil {
		return err
	}
	if oerr := s.store.Rebuild(Normalize(rows)); oerr != nil {
		return fmt.Errorf("rebuild reporting read model: %s", oerr.Message)
	}
	return nil
}

// Run polls immediately and then every interval until ctx ends. Poll
// errors are logged when they change and keep the previously
// published read model intact; the loop retries on the next tick.
func (s *Syncer) Run(ctx context.Context, interval time.Duration) {
	if interval <= 0 {
		interval = DefaultPollInterval
	}
	s.syncAndLog(ctx)
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			s.syncAndLog(ctx)
		}
	}
}

func (s *Syncer) syncAndLog(ctx context.Context) {
	err := s.Sync(ctx)
	if err != nil {
		if s.logger != nil && err.Error() != s.lastErr {
			s.logger.Printf("reporting read model sync failed (keeping last good set): %v", err)
		}
		s.lastErr = err.Error()
		return
	}
	if s.logger != nil && s.lastErr != "" {
		s.logger.Printf("reporting read model synced with owning-module outbox events")
	}
	s.lastErr = ""
}
