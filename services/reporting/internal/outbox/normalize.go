package outbox

import (
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/MingChen1501/hotel-mgmt/services/reporting/internal/store"
)

const dateLayout = "2006-01-02"

var schemaOrder = map[string]int{
	"reservations": 0,
	"stay":         1,
	"rooms":        2,
	"rates":        3,
	"billing":      4,
	"guests":       5,
	"admin":        6,
}

func subscriptionFor(schema string) string {
	switch schema {
	case "reservations":
		return "reservation"
	case "stay":
		return "stay"
	case "rooms":
		return "room"
	case "rates":
		return "rate"
	case "billing":
		return "folio"
	case "guests":
		return "guest"
	case "admin":
		return "config"
	default:
		return schema
	}
}

func clonePayload(payload map[string]any) map[string]any {
	out := make(map[string]any, len(payload))
	for key, value := range payload {
		out[key] = value
	}
	return out
}

func stringField(payload map[string]any, field string) (string, bool) {
	value, ok := payload[field].(string)
	return value, ok && strings.TrimSpace(value) != ""
}

func nonNegativeIntField(payload map[string]any, field string) bool {
	raw, ok := payload[field]
	if !ok {
		return false
	}
	switch value := raw.(type) {
	case int:
		return value >= 0
	case int64:
		return value >= 0
	case float64:
		return value >= 0 && value == float64(int64(value))
	default:
		return false
	}
}

func utcDay(moment time.Time) string {
	if moment.IsZero() {
		return ""
	}
	return moment.UTC().Format(dateLayout)
}

func rowLess(left, right Row) bool {
	return rowLessWithSchemaOrder(left, right, schemaOrder)
}

func rowLessWithSchemaOrder(left, right Row, order map[string]int) bool {
	if !left.OccurredAt.Equal(right.OccurredAt) {
		return left.OccurredAt.Before(right.OccurredAt)
	}
	if order[left.Schema] != order[right.Schema] {
		return order[left.Schema] < order[right.Schema]
	}
	return left.ID < right.ID
}

// Normalize maps raw owning-module outbox rows to the normalized
// domain events store.Rebuild folds. It translates each schema's
// event_type to the consumer event name, fills fields that the
// existing emitters carry in the row rather than the JSON payload
// (stay dates from occurred_at, room state defaults, the stay ->
// reservation link from Reservations' checked-in event), and keeps
// forward-compatible rows as recorded-seen events instead of letting
// them refuse the whole rebuild.
func Normalize(rows []Row) []store.Event {
	ordered := make([]Row, len(rows))
	copy(ordered, rows)
	sort.SliceStable(ordered, func(i, j int) bool {
		return rowLess(ordered[i], ordered[j])
	})

	// Reservations.CheckIn writes {reservationRef, stayId}; Stay.CheckIn
	// carries only reservationId. Pair them by stayId so the daily sheet
	// can link a stay row to its reservation.
	stayReservationRef := map[string]string{}
	for _, row := range ordered {
		if row.Schema != "reservations" || row.EventType != "checked-in" {
			continue
		}
		ref, hasRef := stringField(row.Payload, "reservationRef")
		stayID, hasStay := stringField(row.Payload, "stayId")
		if hasRef && hasStay {
			stayReservationRef[stayID] = ref
		}
	}

	roomStates := map[string]string{}
	events := make([]store.Event, 0, len(ordered))
	for _, row := range ordered {
		payload := clonePayload(row.Payload)
		eventType := normalizeEventType(row, payload, stayReservationRef, roomStates)
		events = append(events, store.Event{
			ID:           row.Schema + ":" + strconv.FormatInt(row.ID, 10),
			Subscription: subscriptionFor(row.Schema),
			Type:         eventType,
			OccurredAt:   row.OccurredAt,
			Payload:      payload,
		})
	}
	return events
}

func normalizeEventType(row Row, payload map[string]any, stayReservationRef, roomStates map[string]string) string {
	switch row.Schema {
	case "reservations":
		switch row.EventType {
		case "created", "modified":
			return "reservation.created"
		case "cancelled", "no-show":
			return "reservation." + row.EventType
		case "checked-in":
			// Reservations' checked-in event links the stay; its own
			// projection is updated through stay.checked-in below.
			return "reservation.checked-in"
		default:
			return "reservation." + row.EventType
		}
	case "stay":
		switch row.EventType {
		case "checked-in":
			if _, ok := stringField(payload, "date"); !ok {
				payload["date"] = utcDay(row.OccurredAt)
			}
			if stayID, ok := stringField(payload, "stayId"); ok {
				if ref, found := stayReservationRef[stayID]; found {
					if _, hasRef := stringField(payload, "reservationRef"); !hasRef {
						payload["reservationRef"] = ref
					}
				}
			}
			return "stay.checked-in"
		case "checked-out":
			if _, ok := stringField(payload, "date"); !ok {
				payload["date"] = utcDay(row.OccurredAt)
			}
			if stayID, ok := stringField(payload, "stayId"); ok {
				if ref, found := stayReservationRef[stayID]; found {
					if _, hasRef := stringField(payload, "reservationRef"); !hasRef {
						payload["reservationRef"] = ref
					}
				}
			}
			return "stay.checked-out"
		default:
			return "stay." + row.EventType
		}
	case "rooms":
		if row.Aggregate == "room-type" {
			// Room-type metadata is not a housekeeping state; keep the
			// row recorded-seen so asOf advances without projecting it.
			return "room-type." + row.EventType
		}
		switch row.EventType {
		case "room-upserted":
			roomNumber, _ := stringField(payload, "roomNumber")
			state, hasState := stringField(payload, "state")
			if !hasState {
				state = roomStates[roomNumber]
				if state == "" {
					// Rooms created by UpsertRoom start vacant-inspected
					// (services/rooms/src/pgstore.ts); later state events
					// replace this default.
					state = "vacant-inspected"
				}
				payload["state"] = state
			}
			if roomNumber != "" {
				roomStates[roomNumber] = state
			}
			return "room.room-upserted"
		case "state-changed":
			roomNumber, _ := stringField(payload, "roomNumber")
			newState, hasState := stringField(payload, "newState")
			if !hasState {
				// AssignRoom writes state-changed with stayLink but no
				// newState; the room it links is occupied. Other callers
				// keep the current state when newState is absent.
				if _, linked := stringField(payload, "stayLink"); linked {
					newState = "occupied"
				} else if current := roomStates[roomNumber]; current != "" {
					newState = current
				} else {
					newState = "vacant-inspected"
				}
				payload["newState"] = newState
			}
			if roomNumber != "" {
				roomStates[roomNumber] = newState
			}
			return "room.state-changed"
		case "blocked":
			if roomNumber, _ := stringField(payload, "roomNumber"); roomNumber != "" {
				// store.project maps a block to out-of-order; track it so
				// later room updates without a state fall back to it.
				roomStates[roomNumber] = "out-of-order"
			}
			return "room.blocked"
		case "block-released":
			if roomNumber, _ := stringField(payload, "roomNumber"); roomNumber != "" {
				// store.project returns a released room through dirty;
				// track that as the fallback until a later state event.
				roomStates[roomNumber] = "vacant-dirty"
			}
			return "room.block-released"
		default:
			return "room." + row.EventType
		}
	case "rates":
		return "rate." + row.EventType
	case "billing":
		switch row.EventType {
		case "charge-posted":
			if validChargePayload(payload) {
				return "folio.charge-posted"
			}
			// Payloads written before the revenue fields were added stay
			// recorded-seen instead of aborting the whole rebuild.
			return "folio.charge-posted.legacy"
		case "payment-recorded":
			if validPaymentPayload(payload) {
				return "folio.payment-recorded"
			}
			return "folio.payment-recorded.legacy"
		default:
			return "folio." + row.EventType
		}
	case "guests":
		return "guest." + row.EventType
	case "admin":
		switch row.EventType {
		case "changed", "config-changed", "config.changed":
			return "config.changed"
		default:
			return "config." + row.EventType
		}
	default:
		return row.Schema + "." + row.EventType
	}
}

func validChargePayload(payload map[string]any) bool {
	_, hasFolio := stringField(payload, "folioId")
	_, hasDay := stringField(payload, "businessDate")
	kind, hasKind := stringField(payload, "kind")
	return hasFolio && hasDay && hasKind && (kind == "room" || kind == "extra") && nonNegativeIntField(payload, "amountMinor")
}

func validPaymentPayload(payload map[string]any) bool {
	_, hasFolio := stringField(payload, "folioId")
	return hasFolio && nonNegativeIntField(payload, "amountMinor")
}
