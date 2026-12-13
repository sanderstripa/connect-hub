package service

import (
	"github.com/mhsanaei/3x-ui/v3/internal/database/dbtest"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
)

func TestXrayReleaseDetailsPreservePrerelease(t *testing.T) {
	dbtest.InitDB(t, filepath.Join(t.TempDir(), "x-ui.db"))
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`[{"tag_name":"v26.12.1","prerelease":true},{"tag_name":"v26.11.9","prerelease":false},{"tag_name":"v25.1.1"}]`))
	}))
	defer srv.Close()
	old := xrayReleasesURL
	xrayReleasesURL = srv.URL
	defer func() { xrayReleasesURL = old }()
	releases, err := (&ServerService{}).GetXrayReleaseDetails()
	if err != nil {
		t.Fatal(err)
	}
	if len(releases) != 2 || !releases[0].Prerelease || releases[1].Prerelease {
		t.Fatalf("unexpected releases: %#v", releases)
	}
}
