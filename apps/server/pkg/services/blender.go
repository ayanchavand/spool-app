package services

import (
	"crypto/rand"
	"encoding/hex"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"reference-vault/server/pkg/models"
)

type BlenderBridgeHub struct {
	mu          sync.RWMutex
	items       []models.BlenderItem
	maxHistory  int
	lastSeen    int64
	subscribers map[chan models.BlenderItem]struct{}
	notifyCh    chan struct{}
}

var (
	blenderHubInstance *BlenderBridgeHub
	blenderHubOnce     sync.Once
)

func GetBlenderHub() *BlenderBridgeHub {
	blenderHubOnce.Do(func() {
		blenderHubInstance = &BlenderBridgeHub{
			items:       make([]models.BlenderItem, 0, 100),
			maxHistory:  100,
			lastSeen:    0,
			subscribers: make(map[chan models.BlenderItem]struct{}),
			notifyCh:    make(chan struct{}, 1),
		}
	})
	return blenderHubInstance
}

func randomBridgeID() string {
	b := make([]byte, 6)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

var archetypeNames = map[string]string{
	"key":          "Key",
	"breakdown":    "Breakdown",
	"anticipation": "Anticipation",
	"contact":      "Contact",
}

// maxMarkerName keeps marker names within Blender's 63-byte limit.
const maxMarkerName = 63

// BlenderMarkers turns analyzer marks into timeline markers for the frames from startFrame
// up to (not including) endFrame, renumbered so the clip starts at 0.
func BlenderMarkers(marks map[int]models.BlenderFrameMark, startFrame, endFrame int) []models.BlenderMarker {
	markers := []models.BlenderMarker{}
	for frame, mark := range marks {
		if frame < startFrame || frame >= endFrame {
			continue
		}
		note := strings.Join(strings.Fields(mark.Note), " ")
		name := archetypeNames[mark.Archetype]
		if name == "" && mark.Sketch {
			name = "Sketch"
		}
		switch {
		case name == "" && note == "":
			continue
		case name == "":
			name = note
		case note != "":
			name += ": " + note
		}
		if len(name) > maxMarkerName {
			cut := maxMarkerName - len("...")
			for cut > 0 && !utf8.RuneStart(name[cut]) {
				cut--
			}
			name = name[:cut] + "..."
		}
		markers = append(markers, models.BlenderMarker{Frame: frame - startFrame, Name: name})
	}
	sort.Slice(markers, func(i, j int) bool { return markers[i].Frame < markers[j].Frame })
	return markers
}

// SendItem adds a new media item to the bridge queue and notifies subscribers
func (h *BlenderBridgeHub) SendItem(req models.BlenderSendRequest) models.BlenderItem {
	h.mu.Lock()
	defer h.mu.Unlock()

	mediaType := req.MediaType
	if mediaType == "" {
		mediaType = inferMediaType(req.MediaPath)
	}

	title := req.Title
	if title == "" {
		title = filepath.Base(req.MediaPath)
	}

	scale := req.Scale
	if scale <= 0 {
		scale = 2.0
	}

	item := models.BlenderItem{
		ID:         "blend_" + randomBridgeID(),
		RootPath:   filepath.ToSlash(req.RootPath),
		MediaPath:  filepath.ToSlash(req.MediaPath),
		Title:      title,
		MediaType:  mediaType,
		ImportMode: req.ImportMode,
		Scale:      scale,
		Timestamp:  time.Now().UnixMilli(),

		BlenderAnalysis: req.Analysis,
	}

	h.items = append(h.items, item)
	if len(h.items) > h.maxHistory {
		h.items = h.items[len(h.items)-h.maxHistory:]
	}

	// Broadcast to all active SSE subscribers
	for ch := range h.subscribers {
		select {
		case ch <- item:
		default:
		}
	}

	// Signal long-poll waiters
	select {
	case h.notifyCh <- struct{}{}:
	default:
	}

	return item
}

// PollItems returns all items with timestamp > since. If none and timeout > 0, waits up to timeout.
func (h *BlenderBridgeHub) PollItems(since int64, timeout time.Duration) ([]models.BlenderItem, int64) {
	// Fast path: check if any items exist since timestamp
	h.mu.RLock()
	var newItems []models.BlenderItem
	for _, it := range h.items {
		if it.Timestamp > since {
			newItems = append(newItems, it)
		}
	}
	h.mu.RUnlock()

	if len(newItems) > 0 || timeout <= 0 {
		now := time.Now().UnixMilli()
		return newItems, now
	}

	// Wait for notification or timeout
	timer := time.NewTimer(timeout)
	defer timer.Stop()

	select {
	case <-h.notifyCh:
		h.mu.RLock()
		defer h.mu.RUnlock()
		for _, it := range h.items {
			if it.Timestamp > since {
				newItems = append(newItems, it)
			}
		}
		return newItems, time.Now().UnixMilli()
	case <-timer.C:
		return []models.BlenderItem{}, time.Now().UnixMilli()
	}
}

// RecordHeartbeat updates the last seen timestamp from an active Blender instance
func (h *BlenderBridgeHub) RecordHeartbeat() {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.lastSeen = time.Now().Unix()
}

// GetStatus returns the current connection and queue status
func (h *BlenderBridgeHub) GetStatus() models.BlenderStatusResponse {
	h.mu.RLock()
	defer h.mu.RUnlock()

	now := time.Now().Unix()
	var lastSeenAgo int64
	if h.lastSeen > 0 {
		lastSeenAgo = now - h.lastSeen
	} else {
		lastSeenAgo = 999999
	}

	// Connected if heartbeat seen in last 15 seconds or active subscribers exist
	connected := (lastSeenAgo < 15 && h.lastSeen > 0) || len(h.subscribers) > 0

	clientCount := 0
	if connected {
		clientCount = 1
		if len(h.subscribers) > 1 {
			clientCount = len(h.subscribers)
		}
	}

	return models.BlenderStatusResponse{
		Connected:      connected,
		ClientCount:    clientCount,
		LastSeenAgoSec: lastSeenAgo,
		QueueLength:    len(h.items),
		ServerTime:     time.Now().UnixMilli(),
	}
}

// Subscribe registers a channel for live SSE event streaming
func (h *BlenderBridgeHub) Subscribe() chan models.BlenderItem {
	h.mu.Lock()
	defer h.mu.Unlock()
	ch := make(chan models.BlenderItem, 16)
	h.subscribers[ch] = struct{}{}
	h.lastSeen = time.Now().Unix()
	return ch
}

// Unsubscribe unregisters an SSE channel
func (h *BlenderBridgeHub) Unsubscribe(ch chan models.BlenderItem) {
	h.mu.Lock()
	defer h.mu.Unlock()
	delete(h.subscribers, ch)
	close(ch)
}

// Clear removes all queued items
func (h *BlenderBridgeHub) Clear() {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.items = make([]models.BlenderItem, 0, 100)
}
