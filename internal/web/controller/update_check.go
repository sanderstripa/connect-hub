package controller

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/mhsanaei/3x-ui/v3/internal/config"
	"github.com/mhsanaei/3x-ui/v3/internal/web/service"
	"github.com/mhsanaei/3x-ui/v3/internal/web/service/panel"
)

var updateCheckMu sync.Mutex
var updateCheckRunning bool

type updateCheckState struct {
	State      string            `json:"state"`
	StartedAt  int64             `json:"startedAt,omitempty"`
	FinishedAt int64             `json:"finishedAt,omitempty"`
	Errors     map[string]string `json:"errors,omitempty"`
}

func updateCheckFile() string { return filepath.Join(config.GetDBFolderPath(), "update-check.json") }

func writeUpdateCheck(state updateCheckState) error {
	raw, err := json.Marshal(state)
	if err != nil {
		return err
	}
	target := updateCheckFile()
	tmp, err := os.CreateTemp(filepath.Dir(target), ".update-check-")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	if _, err = tmp.Write(raw); err != nil {
		_ = tmp.Close()
		return err
	}
	if err = tmp.Close(); err != nil {
		return err
	}
	return os.Rename(tmp.Name(), target)
}
func updateCheckStatus(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	updateCheckMu.Lock()
	defer updateCheckMu.Unlock()
	raw, err := os.ReadFile(updateCheckFile())
	if os.IsNotExist(err) {
		jsonObj(c, updateCheckState{State: "idle"}, nil)
		return
	}
	var state updateCheckState
	if err == nil {
		err = json.Unmarshal(raw, &state)
	}
	if err == nil && state.State == "running" && !updateCheckRunning {
		state.State = "failed"
		state.Errors = map[string]string{"check": "Interrupted by panel restart"}
		_ = writeUpdateCheck(state)
	}
	jsonObj(c, state, err)
}
func startUpdateCheck(c *gin.Context) {
	updateCheckMu.Lock()
	if updateCheckRunning {
		updateCheckMu.Unlock()
		jsonObj(c, nil, fmt.Errorf("update check already running"))
		return
	}
	state := updateCheckState{State: "running", StartedAt: time.Now().Unix(), Errors: map[string]string{}}
	if raw, err := os.ReadFile(updateCheckFile()); err == nil {
		var previous updateCheckState
		if json.Unmarshal(raw, &previous) == nil {
			state.FinishedAt = previous.FinishedAt
		}
	}
	if err := writeUpdateCheck(state); err != nil {
		updateCheckMu.Unlock()
		jsonObj(c, nil, err)
		return
	}
	updateCheckRunning = true
	updateCheckMu.Unlock()
	jsonObj(c, state, nil)
	go func() {
		server := &service.ServerService{}
		if _, err := (&panel.PanelService{}).GetUpdateInfo(); err != nil {
			state.Errors["panel"] = err.Error()
		}
		if _, err := server.GetXrayReleaseDetails(); err != nil {
			state.Errors["xray"] = err.Error()
		}
		for _, row := range server.GetGeoUpdateInfo(true) {
			if row.Error != "" {
				state.Errors[row.File] = row.Error
			}
		}
		for id, url := range map[string]string{
			"original": "https://api.github.com/repos/SUDOKU-ASCII/sudoku/releases/latest",
			"acme":     "https://api.github.com/repos/acmesh-official/acme.sh/releases/latest",
		} {
			resp, err := (&http.Client{Timeout: 15 * time.Second}).Get(url)
			if err == nil {
				var release struct {
					Tag string `json:"tag_name"`
				}
				if resp.StatusCode != http.StatusOK {
					err = fmt.Errorf("HTTP %d", resp.StatusCode)
				} else {
					err = json.NewDecoder(io.LimitReader(resp.Body, 2<<20)).Decode(&release)
					if err == nil && release.Tag == "" {
						err = fmt.Errorf("missing release tag")
					}
				}
				resp.Body.Close()
			}
			if err != nil {
				state.Errors[id] = err.Error()
			}
		}
		if os.Getenv("CONNECT_HUB_NATIVE_INSTALL") == "1" {
			if helper, err := coreUpdateHelper(); err == nil {
				for _, kind := range []string{"sudoku", "sudoku-original", "mtg"} {
					ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
					if err := exec.CommandContext(ctx, "/usr/bin/python3", "-I", helper, "catalog", kind).Run(); err != nil {
						state.Errors[kind] = err.Error()
					}
					cancel()
				}
				executable, err := os.Executable()
				if err == nil {
					worker := filepath.Join(filepath.Dir(executable), "hub", "system_updates.py")
					ctx, cancel := context.WithTimeout(context.Background(), 12*time.Minute)
					out, err := exec.CommandContext(ctx, "/usr/bin/systemd-run", "--quiet", "--wait", "--collect", "--unit=connect-hub-system-update", "/usr/bin/python3", "-I", worker, "check").CombinedOutput()
					cancel()
					if err != nil {
						state.Errors["system"] = fmt.Sprintf("%v: %s", err, out)
					}
				} else {
					state.Errors["system"] = err.Error()
				}
			}
		}
		state.State = "success"
		if len(state.Errors) > 0 {
			state.State = "failed"
		}
		state.FinishedAt = time.Now().Unix()
		updateCheckMu.Lock()
		defer updateCheckMu.Unlock()
		_ = writeUpdateCheck(state)
		updateCheckRunning = false
	}()
}
