package controller

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/mhsanaei/3x-ui/v3/internal/web/service/sshmonitor"
)

var sshGuardLock sync.Mutex

// Called only inside the panel session and CSRF middleware. No request data
// is interpolated into the systemd unit, executable path or command line.
func manageSSH(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	if os.Getenv("CONNECT_HUB_NATIVE_INSTALL") != "1" {
		c.AbortWithStatus(http.StatusNotImplemented)
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 4096)
	var request map[string]any
	if c.ContentType() != "application/json" || c.ShouldBindJSON(&request) != nil {
		c.AbortWithStatus(http.StatusBadRequest)
		return
	}
	if !sshGuardLock.TryLock() {
		c.AbortWithStatus(http.StatusConflict)
		return
	}
	defer sshGuardLock.Unlock()
	executable, err := os.Executable()
	if err != nil {
		c.AbortWithStatus(http.StatusInternalServerError)
		return
	}
	helper := filepath.Join(filepath.Dir(executable), "hub", "ssh_guard.py")
	ctx, cancel := context.WithTimeout(context.Background(), 7*time.Minute)
	defer cancel()
	args := []string{"/usr/bin/python3", "-I", helper}
	if request["action"] != "status" {
		// Keep the panel's ProtectSystem=full. Only the fixed helper needs writes.
		args = append([]string{"/usr/bin/systemd-run", "--quiet", "--wait", "--pipe", "--collect"}, args...)
	}
	cmd := exec.CommandContext(ctx, args[0], args[1:]...)
	payload, err := json.Marshal(request)
	if err != nil {
		c.AbortWithStatus(http.StatusBadRequest)
		return
	}
	cmd.Stdin = bytes.NewReader(payload)
	out, err := cmd.Output()
	var result map[string]any
	if err != nil || json.Unmarshal(out, &result) != nil {
		c.AbortWithStatus(http.StatusBadGateway)
		return
	}
	if request["action"] != "status" {
		sshmonitor.RefreshProtection(ctx)
	}
	jsonObj(c, result, nil)
}
