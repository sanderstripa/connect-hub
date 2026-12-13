package controller

import (
	"github.com/gin-gonic/gin"
	"net/http"
	"net/http/httptest"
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
