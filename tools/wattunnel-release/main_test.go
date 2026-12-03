package main

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
)

func TestReleaseAssetRefreshesExpiredRedirect(t *testing.T) {
	var calls atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if calls.Add(1) == 1 {
			w.WriteHeader(618)
			return
		}
		if r.URL.Query().Get("connect_hub_retry") == "" {
			t.Error("retry did not refresh release URL")
		}
		fmt.Fprint(w, "asset")
	}))
	defer srv.Close()
	resp, err := openReleaseAsset(context.Background(), srv.Client(), srv.URL)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	raw, err := io.ReadAll(resp.Body)
	if err != nil || string(raw) != "asset" || calls.Load() != 2 {
		t.Fatalf("body=%q calls=%d err=%v", raw, calls.Load(), err)
	}
}

func TestReleaseAssetDoesNotRetryPermanentErrors(t *testing.T) {
	var calls atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		w.WriteHeader(http.StatusNotFound)
	}))
	defer srv.Close()
	resp, err := openReleaseAsset(context.Background(), srv.Client(), srv.URL)
	if resp != nil || err == nil || !strings.Contains(err.Error(), "404") || calls.Load() != 1 {
		t.Fatalf("resp=%v calls=%d err=%v", resp, calls.Load(), err)
	}
}
