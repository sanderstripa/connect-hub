// Connect Hub native Sudoku read-only controller monitoring. GPL-3.0.
package sudoku

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"
)

type MonitorTraffic struct{ Up, Down, UpTotal, DownTotal uint64 }
type MonitorMemory struct{ Inuse uint64 }
type MonitorUser struct {
	Name                                      string `json:"name"`
	Blocked, Exceeded                         bool
	Conns                                     int
	Up, Down, UpTotal, DownTotal, Used, Limit uint64
}
type MonitorUsers struct {
	Count, Active int
	Users         []MonitorUser
}
type MonitorLog struct{ Type, Payload string }
type CoreMonitor struct {
	ID          int             `json:"id"`
	Version     string          `json:"version,omitempty"`
	Traffic     *MonitorTraffic `json:"traffic,omitempty"`
	Memory      *MonitorMemory  `json:"memory,omitempty"`
	Users       *MonitorUsers   `json:"users,omitempty"`
	Logs        []MonitorLog    `json:"logs,omitempty"`
	Unavailable []string        `json:"unavailable,omitempty"`
}

// Only the running child controller may be contacted; arbitrary configured remote
// addresses cannot be turned into server-side requests. Wildcard binds use loopback.
func controllerURL(address string) (string, bool) {
	host, port, err := net.SplitHostPort(address)
	if err != nil || port == "" {
		return "", false
	}
	switch host {
	case "", "0.0.0.0", "localhost":
		host = "127.0.0.1"
	case "::":
		host = "::1"
	}
	if ip := net.ParseIP(host); ip == nil || !ip.IsLoopback() {
		return "", false
	}
	return "http://" + net.JoinHostPort(host, port), true
}

func (m *Manager) Monitor(ctx context.Context, logs bool) []CoreMonitor {
	m.mu.Lock()
	children := make([]*child, 0, len(m.children))
	for _, c := range m.children {
		select {
		case <-c.done:
		default:
			children = append(children, c)
		}
	}
	m.mu.Unlock()
	out := make([]CoreMonitor, len(children))
	// Bounded per-request concurrency and no background polling.
	gate := make(chan struct{}, 4)
	var wg sync.WaitGroup
	ctx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()
	for i, c := range children {
		wg.Add(1)
		go func(i int, c *child) {
			defer wg.Done()
			select {
			case gate <- struct{}{}:
				defer func() { <-gate }()
			case <-ctx.Done():
				out[i] = CoreMonitor{ID: c.instance.ID, Unavailable: []string{"controller"}}
				return
			}
			out[i] = readController(ctx, c, logs)
		}(i, c)
	}
	wg.Wait()
	return out
}

func readController(ctx context.Context, c *child, logs bool) CoreMonitor {
	out := CoreMonitor{ID: c.instance.ID}
	base, ok := controllerURL(c.controllerAddress)
	if !ok {
		out.Unavailable = []string{"controller"}
		return out
	}
	transport := &http.Transport{Proxy: nil}
	defer transport.CloseIdleConnections()
	client := &http.Client{Transport: transport, Timeout: 1500 * time.Millisecond, CheckRedirect: func(*http.Request, []*http.Request) error { return fmt.Errorf("redirect refused") }}
	get := func(path string, dest any) bool {
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, base+path, nil)
		if err != nil {
			return false
		}
		if c.controllerSecret != "" {
			req.Header.Set("Authorization", "Bearer "+c.controllerSecret)
		}
		resp, err := client.Do(req)
		if err != nil {
			return false
		}
		defer resp.Body.Close()
		return resp.StatusCode == http.StatusOK && json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(dest) == nil
	}
	var version struct{ Version string }
	if get("/version", &version) {
		out.Version = version.Version
	} else {
		out.Unavailable = append(out.Unavailable, "version")
	}
	var traffic MonitorTraffic
	if get("/traffic", &traffic) {
		out.Traffic = &traffic
	} else {
		out.Unavailable = append(out.Unavailable, "traffic")
	}
	var memory MonitorMemory
	if get("/memory", &memory) {
		out.Memory = &memory
	} else {
		out.Unavailable = append(out.Unavailable, "memory")
	}
	var users MonitorUsers
	if get("/users", &users) {
		out.Users = &users
	} else {
		out.Unavailable = append(out.Unavailable, "users")
	}
	if logs {
		// The documented endpoint is a live stream, not historical log storage.
		var line MonitorLog
		if get("/logs?level=info", &line) {
			secrets := []string{c.controllerSecret, c.instance.Settings.MasterKey}
			for _, user := range c.instance.Settings.Clients {
				secrets = append(secrets, user.SudokuKey)
			}
			for _, secret := range secrets {
				if secret != "" {
					line.Payload = strings.ReplaceAll(line.Payload, secret, "[redacted]")
				}
			}
			out.Logs = []MonitorLog{line}
		}
	}
	return out
}
