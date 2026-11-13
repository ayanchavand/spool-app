package services

import (
	"fmt"
	"sync"
	"testing"

	"reference-vault/server/pkg/models"
)

// An SSE client disconnecting (Unsubscribe) while the import pipeline broadcasts
// progress must not panic with "send on closed channel". In production the
// broadcast runs inside download worker goroutines with no recover, so a panic
// there terminates the whole server.
func TestImportJobBroadcastUnsubscribeNoPanic(t *testing.T) {
	t.Parallel()
	job := &ImportJob{
		ID:        "test",
		Listeners: make(map[chan models.PinterestImportProgress]struct{}),
	}

	var panicked sync.Once
	var panicMsg string
	stop := make(chan struct{})
	var wg sync.WaitGroup

	for i := 0; i < 4; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			defer func() {
				if r := recover(); r != nil {
					panicked.Do(func() { panicMsg = fmt.Sprint(r) })
				}
			}()
			for {
				select {
				case <-stop:
					return
				default:
				}
				job.update(func(p *models.PinterestImportProgress) { p.DownloadedCount++ })
			}
		}()
	}

	for i := 0; i < 20000 && panicMsg == ""; i++ {
		ch := job.Subscribe()
		job.Unsubscribe(ch)
	}
	close(stop)
	wg.Wait()

	if panicMsg != "" {
		t.Fatalf("broadcast panicked: %s", panicMsg)
	}
}
