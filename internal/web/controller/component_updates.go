package controller

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/mhsanaei/3x-ui/v3/internal/config"
	"github.com/mhsanaei/3x-ui/v3/internal/web/service"
)

var componentJobMu sync.Mutex
var componentJobRunning bool

type componentJob struct {
	State      string `json:"state"`
	Component  string `json:"component"`
	Version    string `json:"version,omitempty"`
	StartedAt  int64  `json:"startedAt"`
	FinishedAt int64  `json:"finishedAt,omitempty"`
	Error      string `json:"error,omitempty"`
}

func componentJobPath() string {
	return filepath.Join(config.GetDBFolderPath(), "component-update-status.json")
}
func persistComponentJob(job componentJob) error {
	data, err := json.Marshal(job)
	if err != nil {
		return err
	}
	path := componentJobPath()
	tmp, err := os.CreateTemp(filepath.Dir(path), ".component-update-")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	if _, err = tmp.Write(data); err != nil {
		_ = tmp.Close()
		return err
	}
	if err = tmp.Close(); err != nil {
		return err
	}
	if err := os.Rename(tmp.Name(), path); err != nil {
		return err
	}
	if job.State == "success" || job.State == "failed" {
		history := filepath.Join(filepath.Dir(path), "component-update-history.jsonl")
		if stat, e := os.Stat(history); e == nil && stat.Size() > 1<<20 {
			_ = os.Rename(history, history+".previous")
		}
		file, e := os.OpenFile(history, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0600)
		if e == nil {
			_, _ = file.Write(append(data, '\n'))
			_ = file.Close()
		}
	}
	return nil
}
func componentUpdateStatus(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	componentJobMu.Lock()
	defer componentJobMu.Unlock()
	raw, err := os.ReadFile(componentJobPath())
	if os.IsNotExist(err) {
		jsonObj(c, gin.H{"state": "idle"}, nil)
		return
	}
	var job componentJob
	if err == nil {
		err = json.Unmarshal(raw, &job)
	}
	if err == nil && job.State == "running" && !componentJobRunning {
		job.State = "failed"
		job.Error = "Update interrupted by panel restart; inspect component status"
		job.FinishedAt = time.Now().Unix()
		_ = persistComponentJob(job)
	}
	jsonObj(c, job, err)
}
func startComponentUpdate(c *gin.Context) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 1024)
	var req struct {
		Component string `json:"component"`
		Version   string `json:"version"`
	}
	if c.ShouldBindJSON(&req) != nil {
		c.AbortWithStatus(http.StatusBadRequest)
		return
	}
	server := &service.ServerService{}
	switch req.Component {
	case "xray":
		if !coreUpdateTag.MatchString(req.Version) {
			c.AbortWithStatus(http.StatusBadRequest)
			return
		}
	case "geofiles":
		if req.Version != "" && !server.IsValidGeofileName(req.Version) {
			c.AbortWithStatus(http.StatusBadRequest)
			return
		}
	default:
		c.AbortWithStatus(http.StatusBadRequest)
		return
	}
	componentJobMu.Lock()
	if componentJobRunning {
		componentJobMu.Unlock()
		jsonObj(c, nil, fmt.Errorf("another update is running"))
		return
	}
	job := componentJob{State: "running", Component: req.Component, Version: req.Version, StartedAt: time.Now().Unix()}
	if err := persistComponentJob(job); err != nil {
		componentJobMu.Unlock()
		jsonObj(c, nil, err)
		return
	}
	componentJobRunning = true
	componentJobMu.Unlock()
	jsonObj(c, job, nil)
	go func() {
		var err error
		if req.Component == "xray" {
			err = server.UpdateXray(req.Version)
		} else {
			err = server.UpdateGeofile(req.Version)
		}
		componentJobMu.Lock()
		defer componentJobMu.Unlock()
		job.State = "success"
		if err != nil {
			job.State = "failed"
			job.Error = err.Error()
		}
		job.FinishedAt = time.Now().Unix()
		_ = persistComponentJob(job)
		componentJobRunning = false
	}()
}
