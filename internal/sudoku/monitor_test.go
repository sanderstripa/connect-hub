package sudoku

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestSudokuControllerReadOnlyAuthentication(t *testing.T) {
	const secret = "test-controller-secret"
	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "GET" || r.Header.Get("Authorization") != "Bearer "+secret {
			t.Error("unauthorized or mutating monitor request")
			w.WriteHeader(401)
			return
		}
		switch r.URL.Path {
		case "/version":
			fmt.Fprintln(w, `{"version":"sudoku v0.5.2-2"}`)
		case "/traffic":
			fmt.Fprintln(w, `{"up":1,"down":2,"upTotal":3,"downTotal":4}`)
		case "/memory":
			fmt.Fprintln(w, `{"inuse":2048}`)
		case "/users":
			fmt.Fprintln(w, `{"count":1,"active":1,"users":[{"name":"phone","used":100,"limit":200,"conns":1}]}`)
		case "/logs":
			fmt.Fprintln(w, `{"type":"info","payload":"test-controller-secret"}`)
		default:
			t.Errorf("unexpected endpoint %s", r.URL.Path)
			w.WriteHeader(404)
		}
	})
	server := httptest.NewServer(handler)
	defer server.Close()
	c := &child{controllerAddress: strings.TrimPrefix(server.URL, "http://"), controllerSecret: secret, instance: Instance{ID: 5}}
	state := readController(context.Background(), c, true)
	if state.Version != "sudoku v0.5.2-2" || state.Memory == nil || state.Memory.Inuse != 2048 || state.Users == nil || state.Users.Active != 1 || state.Traffic == nil || state.Traffic.Down != 2 || len(state.Logs) != 1 || state.Logs[0].Payload != "[redacted]" || len(state.Unavailable) != 0 {
		t.Fatalf("invalid monitoring snapshot %+v", state)
	}
	if _, ok := controllerURL("example.org:80"); ok {
		t.Fatal("remote controller should not be fetched")
	}
}
