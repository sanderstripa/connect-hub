package controller

import (
	"github.com/gin-gonic/gin"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestUpdateOperationsRejectArbitraryActions(t *testing.T) {
	t.Setenv("CONNECT_HUB_NATIVE_INSTALL", "1")
	router := gin.New()
	router.POST("/system", startSystemUpdate)
	router.POST("/core", startCoreUpdate)
	router.POST("/component", startComponentUpdate)
	for _, tc := range []struct{ path, body string }{
		{"/system", `{"action":"shell","confirm":true}`},
		{"/system", `{"action":"reboot","confirm":false}`},
		{"/core", `{"kind":"mtg","version":"v1.2.3;whoami","confirm":true}`},
		{"/core", `{"kind":"acme","version":"v1.2.3","confirm":true}`},
		{"/component", `{"component":"geofiles","version":"../../etc/passwd"}`},
	} {
		req := httptest.NewRequest(http.MethodPost, tc.path, strings.NewReader(tc.body))
		req.Header.Set("Content-Type", "application/json")
		response := httptest.NewRecorder()
		router.ServeHTTP(response, req)
		if response.Code != http.StatusBadRequest {
			t.Fatalf("%s returned %d", tc.path, response.Code)
		}
	}
}

func TestUpdateHistoryReturnsOnlyOperationMetadata(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("XUI_DB_FOLDER", dir)
	t.Setenv("CONNECT_HUB_NATIVE_INSTALL", "0")
	raw := []byte("{\"state\":\"success\",\"component\":\"xray\",\"version\":\"v1.2.3\",\"finishedAt\":100,\"error\":\"SECRET\",\"packages\":[{\"name\":\"private\"}]}\n")
	if err := os.WriteFile(filepath.Join(dir, "component-update-history.jsonl"), raw, 0600); err != nil {
		t.Fatal(err)
	}
	router := gin.New()
	router.GET("/history", updateHistory)
	response := httptest.NewRecorder()
	router.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/history", nil))
	if response.Code != http.StatusOK || strings.Contains(response.Body.String(), "SECRET") || strings.Contains(response.Body.String(), "private") || !strings.Contains(response.Body.String(), "v1.2.3") {
		t.Fatalf("unexpected operation history response: %s", response.Body.String())
	}
}
