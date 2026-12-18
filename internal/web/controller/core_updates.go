package controller

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
)

var coreUpdateTag = regexp.MustCompile(`^(?:core-)?v[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?$`)

func coreUpdateHelper() (string, error) {
	if os.Getenv("CONNECT_HUB_NATIVE_INSTALL") != "1" {
		return "", fmt.Errorf("native installation required")
	}
	executable, err := os.Executable()
	if err != nil {
		return "", err
	}
	return filepath.Join(filepath.Dir(executable), "hub", "core_updates.py"), nil
}
func coreUpdateCatalog(c *gin.Context) {
	helper, err := coreUpdateHelper()
	if err != nil {
		jsonObj(c, nil, err)
		return
	}
	kind := c.Param("kind")
	if kind != "mtg" && kind != "sudoku" && kind != "sudoku-original" {
		c.AbortWithStatus(http.StatusBadRequest)
		return
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), 40*time.Second)
	defer cancel()
	out, err := exec.CommandContext(ctx, "/usr/bin/python3", "-I", helper, "catalog", kind).Output()
	if err != nil {
		jsonObj(c, nil, err)
		return
	}
	var releases []map[string]any
	err = json.Unmarshal(out, &releases)
	jsonObj(c, releases, err)
}
func coreUpdateStatus(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	if _, err := coreUpdateHelper(); err != nil {
		jsonObj(c, nil, err)
		return
	}
	raw, err := os.ReadFile("/opt/connect-hub/core-update-state.json")
	if os.IsNotExist(err) {
		jsonObj(c, gin.H{"state": "idle"}, nil)
		return
	}
	var result map[string]any
	if err == nil {
		err = json.Unmarshal(raw, &result)
	}
	if err == nil && result["state"] == "running" {
		ctx, cancel := context.WithTimeout(c.Request.Context(), 2*time.Second)
		defer cancel()
		output, checkErr := exec.CommandContext(ctx, "/usr/bin/systemctl", "is-active", "connect-hub-core-update").Output()
		if checkErr != nil && strings.TrimSpace(string(output)) == "inactive" {
			result["state"] = "failed"
			result["error"] = "Update worker interrupted; inspect server logs"
		}
	}
	jsonObj(c, result, err)
}
func startCoreUpdate(c *gin.Context) {
	helper, err := coreUpdateHelper()
	if err != nil {
		jsonObj(c, nil, err)
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 1024)
	var req struct {
		Kind    string `json:"kind"`
		Version string `json:"version"`
		Confirm bool   `json:"confirm"`
	}
	if c.ShouldBindJSON(&req) != nil || !req.Confirm || (req.Kind != "mtg" && req.Kind != "sudoku" && req.Kind != "sudoku-original") || !coreUpdateTag.MatchString(req.Version) {
		c.AbortWithStatus(http.StatusBadRequest)
		return
	}
	out, err := exec.Command("/usr/bin/systemd-run", "--quiet", "--collect", "--unit=connect-hub-core-update",
		"/usr/bin/python3", "-I", helper, "install", req.Kind, req.Version).CombinedOutput()
	if err != nil {
		jsonObj(c, nil, fmt.Errorf("cannot start core updater: %s", out))
		return
	}
	jsonObj(c, gin.H{"state": "started"}, nil)
}
