package controller

import (
	"context"
	"encoding/json"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"time"

	"github.com/gin-gonic/gin"
)

func manageMigration(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	if os.Getenv("CONNECT_HUB_NATIVE_INSTALL") != "1" || os.Getenv("XUI_DB_FOLDER") != "/etc/connect-hub" || os.Getenv("XUI_DB_TYPE") != "sqlite" {
		c.AbortWithStatus(http.StatusNotImplemented)
		return
	}
	file, err := os.Executable()
	if err != nil {
		c.AbortWithStatus(500)
		return
	}
	action := c.Query("action")
	if action != "preview" && c.Request.ContentLength != 0 {
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 4096)
	}
	args := []string{"/usr/bin/python3", "-I", filepath.Join(filepath.Dir(file), "hub", "migration.py"), action}
	async := false
	switch action {
	case "status", "check":
	case "preview":
		if c.ContentType() != "multipart/form-data" {
			c.AbortWithStatus(400)
			return
		}
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, (64<<20)+4096)
	case "local", "import", "rollback", "remove":
		if c.GetHeader("X-Confirm-Migration") != action {
			c.AbortWithStatus(400)
			return
		}
		if action == "import" {
			token := c.Query("token")
			if !regexp.MustCompile("^[0-9a-f]{32}$").MatchString(token) {
				c.AbortWithStatus(400)
				return
			}
			args = append(args, token)
		}
		async = true
		args = append([]string{"/usr/bin/systemd-run", "--quiet", "--collect", "--unit=connect-hub-migration", "--on-active=3s"}, args...)
	default:
		c.AbortWithStatus(400)
		return
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), time.Minute)
	defer cancel()
	cmd := exec.CommandContext(ctx, args[0], args[1:]...)
	if action == "preview" {
		reader, err := c.Request.MultipartReader()
		if err != nil {
			c.AbortWithStatus(400)
			return
		}
		part, err := reader.NextPart()
		if err != nil || part.FormName() != "database" {
			c.AbortWithStatus(400)
			return
		}
		defer part.Close()
		cmd.Stdin = part
	}
	out, err := cmd.Output()
	if async && err == nil {
		jsonObj(c, gin.H{"queued": true}, nil)
		return
	}
	var result map[string]any
	if json.Unmarshal(out, &result) != nil {
		c.AbortWithStatus(502)
		return
	}
	jsonObj(c, result, nil)
}
