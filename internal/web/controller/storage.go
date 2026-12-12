package controller

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"time"

	"github.com/gin-gonic/gin"
)

func manageStorage(c *gin.Context) {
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
	switch request["action"] {
	case "status", "clean", "settings":
	default:
		c.AbortWithStatus(http.StatusBadRequest)
		return
	}
	exe, err := os.Executable()
	if err != nil {
		c.AbortWithStatus(http.StatusInternalServerError)
		return
	}
	prefix := filepath.Dir(filepath.Dir(filepath.Dir(exe)))
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
	defer cancel()
	cmd := exec.CommandContext(ctx, "/usr/bin/systemd-run", "--quiet", "--wait", "--pipe", "--collect", "/usr/bin/python3", "-I", filepath.Join(filepath.Dir(exe), "hub", "storage.py"), "--prefix", prefix, "--data", os.Getenv("XUI_DB_FOLDER"), "--logs", os.Getenv("XUI_LOG_FOLDER"))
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
	jsonObj(c, result, nil)
}
