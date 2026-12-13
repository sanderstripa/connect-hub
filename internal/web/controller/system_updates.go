package controller

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
)

const systemUpdateState = "/opt/connect-hub/system-update-state.json"

func systemUpdateStatus(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	if os.Getenv("CONNECT_HUB_NATIVE_INSTALL") != "1" {
		jsonObj(c, nil, fmt.Errorf("native installation required"))
		return
	}
	raw, err := os.ReadFile(systemUpdateState)
	if os.IsNotExist(err) {
		jsonObj(c, gin.H{"state": "idle"}, nil)
		return
	}
	var state map[string]any
	if err == nil {
		err = json.Unmarshal(raw, &state)
	}
	if err == nil && state["state"] == "running" {
		ctx, cancel := context.WithTimeout(c.Request.Context(), 2*time.Second)
		defer cancel()
		output, checkErr := exec.CommandContext(ctx, "/usr/bin/systemctl", "is-active", "connect-hub-system-update").Output()
		if checkErr != nil && strings.TrimSpace(string(output)) == "inactive" {
			state["state"] = "failed"
			state["error"] = "Update worker interrupted; inspect server logs"
		}
	}
	jsonObj(c, state, err)
}

func startSystemUpdate(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	if os.Getenv("CONNECT_HUB_NATIVE_INSTALL") != "1" {
		jsonObj(c, nil, fmt.Errorf("native installation required"))
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 1024)
	var req struct {
		Action  string `json:"action"`
		Confirm bool   `json:"confirm"`
	}
	if c.ShouldBindJSON(&req) != nil {
		c.AbortWithStatus(http.StatusBadRequest)
		return
	}
	switch req.Action {
	case "check":
	case "security", "all", "fail2ban", "reboot":
		if !req.Confirm {
			c.AbortWithStatus(http.StatusBadRequest)
			return
		}
	default:
		c.AbortWithStatus(http.StatusBadRequest)
		return
	}
	executable, err := os.Executable()
	if err != nil {
		jsonObj(c, nil, err)
		return
	}
	helper := filepath.Join(filepath.Dir(executable), "hub", "system_updates.py")
	// One fixed systemd unit prevents competing operations. The worker owns
	// the persistent maintenance lock and never receives shell fragments.
	out, err := exec.Command("/usr/bin/systemd-run", "--quiet", "--collect",
		"--unit=connect-hub-system-update", "/usr/bin/python3", "-I", helper, req.Action).CombinedOutput()
	if err != nil {
		jsonObj(c, nil, fmt.Errorf("cannot start system update: %s", out))
		return
	}
	jsonObj(c, gin.H{"state": "started"}, nil)
}
