// Connect Hub update inventory. GPL-3.0.
package controller

import (
	"context"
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
	native := os.Getenv("CONNECT_HUB_NATIVE_INSTALL") == "1"
	components := make([]gin.H, 0)
	for _, name := range []string{"mtg", "nginx"} {
		path := filepath.Join(bin, name+"-linux-"+runtime.GOARCH)
		info, err := os.Stat(path)
		components = append(components, gin.H{"id": name, "installed": err == nil && info.Mode().IsRegular()})
	}
	if native {
		info, err := os.Stat("/opt/connect-hub/acme/acme.sh")
		components = append(components, gin.H{"id": "acme", "installed": err == nil && info.Mode().IsRegular()})
	}
	if osInfo["ID"] == "debian" || osInfo["ID"] == "ubuntu" {
		cmd := exec.CommandContext(ctx, "/usr/bin/dpkg-query", "-W", "-f=${db:Status-Status}\t${Version}", "fail2ban")
		cmd.Env = append(os.Environ(), "LC_ALL=C")
		output, err := cmd.Output()
		state, version, ok := strings.Cut(strings.TrimSpace(string(output)), "\t")
		components = append(components, gin.H{"id": "fail2ban", "installed": err == nil && ok && state == "installed", "version": version})
	}
	jsonObj(c, gin.H{"os": osInfo, "architecture": runtime.GOARCH, "kernel": strings.TrimSpace(string(kernel)), "rebootRequired": rebootErr == nil, "components": components}, nil)
}
