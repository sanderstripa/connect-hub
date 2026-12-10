package sshmonitor

import (
	"bytes"
	"context"
	"os/exec"
	"runtime"
	"strings"
	"time"
)

type Jail struct {
	Name    string `json:"name"`
	BanTime string `json:"banTime"`
}

type Fail2ban struct {
	State     string `json:"state"`
	Installed *bool  `json:"installed"`
	Service   string `json:"service"`
	Current   *int   `json:"current"`
	Jails     []Jail `json:"jails"`
	blocked   map[string]bool
}

func command(ctx context.Context, program string, args ...string) (string, error) {
	ctx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	var output bytes.Buffer
	cmd := exec.CommandContext(ctx, program, args...)
	cmd.Stdout = &output
	err := cmd.Run()
	return output.String(), err
}

func loadFail2ban(ctx context.Context) Fail2ban {
	result := Fail2ban{State: "unavailable", Service: "unavailable"}
	if runtime.GOOS != "linux" {
		return result
	}
	client, err := exec.LookPath("fail2ban-client")
	installed := err == nil
	result.Installed = &installed
	if !installed {
		result.State, result.Service = "missing", "missing"
		return result
	}
	status, _ := command(ctx, "systemctl", "is-active", "fail2ban.service")
	switch strings.TrimSpace(status) {
	case "active":
		result.Service = "active"
	case "inactive", "failed":
		result.Service, result.State = "stopped", "stopped"
	}
	status, err = command(ctx, client, "status")
	if err != nil {
		return result
	}
	result.Service = "active"
	jails := statusField(status, "Jail list:")
	if jails == nil {
		return result
	}
	blocked := make(map[string]bool)
	for _, name := range strings.Split(*jails, ",") {
		name = strings.TrimSpace(name)
		if !sshJail(name) {
			continue
		}
		status, err := command(ctx, client, "status", name)
		addresses := statusField(status, "Banned IP list:")
		if err != nil || addresses == nil {
			return result
		}
		for _, address := range strings.Fields(*addresses) {
			if ip := ipAddress(address); ip != "" {
				blocked[ip] = true
			}
		}
		duration, _ := command(ctx, client, "get", name, "bantime")
		result.Jails = append(result.Jails, Jail{Name: name, BanTime: strings.TrimSpace(duration)})
	}
	result.State = "active"
	if len(result.Jails) == 0 {
		result.State = "unconfigured"
	}
	count := len(blocked)
	result.Current, result.blocked = &count, blocked
	return result
}

func statusField(output, field string) *string {
	for _, line := range strings.Split(output, "\n") {
		if _, value, ok := strings.Cut(line, field); ok {
			value = strings.TrimSpace(value)
			return &value
		}
	}
	return nil
}
