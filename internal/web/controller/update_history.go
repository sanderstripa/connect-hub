package controller

import (
	"bufio"
	"encoding/json"
	"io"
	"os"
	"path/filepath"
	"sort"

	"github.com/gin-gonic/gin"
	"github.com/mhsanaei/3x-ui/v3/internal/config"
)

// Only known update journals are opened. Never accept a filesystem path from
// the client and never return command output or configuration files.
func updateHistory(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	paths := []string{filepath.Join(config.GetDBFolderPath(), "component-update-history.jsonl")}
	if os.Getenv("CONNECT_HUB_NATIVE_INSTALL") == "1" {
		paths = append(paths, "/opt/connect-hub/system-update-history.jsonl", "/opt/connect-hub/core-update-history.jsonl")
	}
	rows := make([]map[string]any, 0)
	for _, path := range paths {
		file, err := os.Open(path)
		if err != nil {
			continue
		}
		scanner := bufio.NewScanner(io.LimitReader(file, 2<<20))
		scanner.Buffer(make([]byte, 4096), 1<<20)
		for scanner.Scan() {
			var raw map[string]any
			if json.Unmarshal(scanner.Bytes(), &raw) != nil {
				continue
			}
			// Return only non-sensitive operation metadata.
			row := map[string]any{}
			for _, field := range []string{"state", "action", "component", "version", "startedAt", "finishedAt"} {
				if value, ok := raw[field]; ok {
					row[field] = value
				}
			}
			rows = append(rows, row)
		}
		_ = file.Close()
	}
	sort.SliceStable(rows, func(i, j int) bool {
		a, _ := rows[i]["finishedAt"].(float64)
		b, _ := rows[j]["finishedAt"].(float64)
		return a > b
	})
	if len(rows) > 100 {
		rows = rows[:100]
	}
	jsonObj(c, rows, nil)
}
