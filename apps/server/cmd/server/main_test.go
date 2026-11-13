package main

import (
	"net"
	"net/http"
	"testing"
	"time"
)

// A client that never finishes its request headers must be disconnected.
func TestServerDropsSlowHeaderClients(t *testing.T) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	srv := newHTTPServer(ln.Addr().String(), http.NotFoundHandler())
	srv.ReadHeaderTimeout = 300 * time.Millisecond // shorten for the test; production value is asserted below
	go func() { _ = srv.Serve(ln) }()
	defer srv.Close()

	if newHTTPServer("", nil).ReadHeaderTimeout <= 0 {
		t.Fatal("ReadHeaderTimeout not configured")
	}

	conn, err := net.Dial("tcp", ln.Addr().String())
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	_, _ = conn.Write([]byte("GET / HTTP/1.1\r\nHost: x\r\n")) // never send the final CRLF

	_ = conn.SetReadDeadline(time.Now().Add(5 * time.Second))
	buf := make([]byte, 512)
	start := time.Now()
	for {
		if _, err := conn.Read(buf); err != nil {
			if ne, ok := err.(net.Error); ok && ne.Timeout() {
				t.Fatalf("server kept slow-header connection open for %v", time.Since(start))
			}
			return // EOF/reset: server closed it
		}
	}
}
