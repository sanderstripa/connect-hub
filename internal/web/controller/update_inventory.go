// Connect Hub update inventory. GPL-3.0.
package controller

import (
	"context"
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/mhsanaei/3x-ui/v3/internal/config"
)

// No privileged or mutating commands are executed by this inventory endpoint.
func updateInventory(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	ctx, cancel := context.WithTimeout(c.Request.Context(), 5*time.Second)
	defer cancel()
	bin := config.GetBinFolderPath()
	osInfo := map[string]string{}
	if data, err := os.ReadFile("/etc/os-release"); err == nil {
		for _, line := range strings.Split(string(data), "\n") {
			key, value, ok := strings.Cut(line, "=")
			if ok && (key == "ID" || key == "VERSION_ID" || key == "PRETTY_NAME") {
				osInfo[key] = strings.Trim(value, "\"'")
			}
		}
	}
	kernel, _ := os.ReadFile("/proc/sys/kernel/osrelease")
	_, rebootErr := os.Stat("/run/reboot-required")
	rebootRequired := rebootErr == nil
	if !rebootRequired && (osInfo["ID"] == "debian" || osInfo["ID"] == "ubuntu") {
		images, _ := filepath.Glob("/boot/vmlinuz-*")
		for _, image := range images {
			version := strings.TrimPrefix(filepath.Base(image), "vmlinuz-")
			if exec.CommandContext(ctx, "/usr/bin/dpkg", "--compare-versions", version, "gt", strings.TrimSpace(string(kernel))).Run() == nil {
				rebootRequired = true
				break
			}
		}
	}
	native := os.Getenv("CONNECT_HUB_NATIVE_INSTALL") == "1"
	components := make([]gin.H, 0)
	for _, name := range []string{"mtg", "nginx", "sudoku"} {
		path := filepath.Join(bin, name+"-linux-"+runtime.GOARCH)
		info, err := os.Stat(path)
		installed := err == nil && info.Mode().IsRegular()
		version := ""
		sourceVersion := ""
		if installed && name == "nginx" {
			if out, e := exec.CommandContext(ctx, path, "-v").CombinedOutput(); e == nil {
				version = strings.TrimSpace(strings.TrimPrefix(string(out), "nginx version: nginx/"))
			}
		}
		if installed && name == "mtg" {
			if out, e := exec.CommandContext(ctx, path, "--version").Output(); e == nil {
				fields := strings.Fields(string(out))
				if len(fields) > 0 {
					version = fields[0]
				}
			}
		}
		if installed && name == "sudoku" {
			var build struct {
				Dependencies struct {
					SudokuSource struct {
						Version string `json:"version"`
					} `json:"sudokuSource"`
					Sudoku map[string]struct {
						URL string `json:"url"`
					} `json:"sudoku"`
				} `json:"dependencies"`
			}
			if raw, e := os.ReadFile(filepath.Join(filepath.Dir(bin), "BUILD.json")); e == nil && json.Unmarshal(raw, &build) == nil {
				sourceVersion = build.Dependencies.SudokuSource.Version
				if dep, ok := build.Dependencies.Sudoku[runtime.GOARCH]; ok {
					if _, tail, ok := strings.Cut(dep.URL, "/download/"); ok && (strings.HasPrefix(dep.URL, "https://github.com/sanderstripa/sudoku-ui/") || strings.HasPrefix(dep.URL, "https://github.com/SUDOKU-ASCII/sudoku/")) {
						version, _, _ = strings.Cut(tail, "/")
					}
				}
			}
			var marker struct {
				Version string `json:"version"`
			}
			if raw, e := os.ReadFile(filepath.Join(bin, "sudoku.independent.json")); e == nil && json.Unmarshal(raw, &marker) == nil && marker.Version != "" {
				version = marker.Version
				sourceVersion = ""
			}
		}
		if name == "sudoku" {
			original := installed && strings.HasPrefix(version, "v")
			originalVersion := ""
			if original {
				originalVersion = version
				version = ""
			}
			components = append(components, gin.H{"id": "sudoku-original", "installed": original, "version": originalVersion})
			if original {
				installed = false
			}
		}
		components = append(components, gin.H{"id": name, "installed": installed, "version": version, "sourceVersion": sourceVersion})
	}
	if native {
		info, err := os.Stat("/opt/connect-hub/acme/acme.sh")
		version := ""
		if raw, e := os.ReadFile("/opt/connect-hub/acme/acme.sh"); e == nil {
			for _, line := range strings.Split(string(raw), "\n") {
				if strings.HasPrefix(line, "VER=") {
					version = strings.TrimPrefix(line, "VER=")
					break
				}
			}
		}
		components = append(components, gin.H{"id": "acme", "installed": err == nil && info.Mode().IsRegular(), "version": version})
	}
	if osInfo["ID"] == "debian" || osInfo["ID"] == "ubuntu" {
		cmd := exec.CommandContext(ctx, "/usr/bin/dpkg-query", "-W", "-f=${db:Status-Status}\t${Version}", "fail2ban")
		cmd.Env = append(os.Environ(), "LC_ALL=C")
		output, err := cmd.Output()
		state, version, ok := strings.Cut(strings.TrimSpace(string(output)), "\t")
		components = append(components, gin.H{"id": "fail2ban", "installed": err == nil && ok && state == "installed", "version": version})
	}
	jsonObj(c, gin.H{"native": native, "os": osInfo, "architecture": runtime.GOARCH, "kernel": strings.TrimSpace(string(kernel)), "rebootRequired": rebootRequired, "components": components}, nil)
}
