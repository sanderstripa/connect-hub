package sudoku

import (
	"fmt"
	"net"
	"regexp"
	"strconv"
	"strings"
)

// AdvancedOptions is per inbound. Defaults deliberately match Connect Hub 1.0.7,
// not the upstream sample, so upgrading never alters a working tunnel.
type UserLimits struct {
	DownloadMbps float64 `json:"downloadMbps"`
	UploadMbps   float64 `json:"uploadMbps"`
	MonthlyGB    float64 `json:"monthlyGB"`
}

// AdvancedOptions is stored with the inbound, independently of shared clients.
type AdvancedOptions struct {
	Name               string   `json:"name"`
	PaddingMin         int      `json:"paddingMin"`
	PaddingMax         int      `json:"paddingMax"`
	CustomTable        string   `json:"customTable"`
	CustomTables       []string `json:"customTables"`
	PureDownlink       bool     `json:"pureDownlink"`
	Multiplex          string   `json:"multiplex"`
	ClientMultiplex    string   `json:"clientMultiplex,omitempty"`
	SuspiciousAction   string   `json:"suspiciousAction"`
	FallbackAddress    string   `json:"fallbackAddress"`
	HTTPMaskEnabled    bool     `json:"httpMaskEnabled"`
	HTTPMaskMode       string   `json:"httpMaskMode"`
	ClientHTTPMaskMode string   `json:"clientHTTPMaskMode,omitempty"`
	HTTPMaskTLS        bool     `json:"httpMaskTLS"`
	HTTPMaskHost       string   `json:"httpMaskHost"`
	HTTPMaskPath       string   `json:"httpMaskPath"`
	ReverseListen      string   `json:"reverseListen"`
	ExternalController string   `json:"externalController"`
	ControllerSecret   string   `json:"controllerSecret"`
	PublicPort         int      `json:"publicPort,omitempty"`
	ManagedHTTPS       bool     `json:"managedHTTPS,omitempty"`
	PublicHost         string   `json:"publicHost,omitempty"`
	ClientPort         int      `json:"clientPort"`
	YAMLPort           int      `json:"yamlPort"`
	DownloadMbps       float64  `json:"downloadMbps"`
	UploadMbps         float64  `json:"uploadMbps"`
	MonthlyGB          float64  `json:"monthlyGB"`
	UserLimits         map[string]UserLimits `json:"userLimits,omitempty"`
}

func (s Settings) Options() AdvancedOptions {
	var o AdvancedOptions
	if s.Advanced != nil {
		o = *s.Advanced
	}
	if o.Multiplex == "" {
		o.Multiplex = "off"
	}
	if o.SuspiciousAction == "" {
		o.SuspiciousAction = "fallback"
	}
	if o.FallbackAddress == "" && o.SuspiciousAction == "fallback" {
		o.FallbackAddress = "127.0.0.1:1"
	}
	if o.HTTPMaskMode == "" {
		o.HTTPMaskMode = "auto"
	}
	if o.ClientPort == 0 {
		o.ClientPort = 1080
	}
	if o.YAMLPort == 0 {
		o.YAMLPort = 7890
	}
	if o.CustomTables == nil {
		o.CustomTables = []string{}
	}
	return o
}

func allowedChoice(v string, choices ...string) bool {
	for _, choice := range choices {
		if v == choice {
			return true
		}
	}
	return false
}

func validTable(v string) bool {
	v = strings.ToLower(v)
	return len(v) == 8 && strings.Count(v, "x") == 2 && strings.Count(v, "p") == 2 && strings.Count(v, "v") == 4
}

func endpointPort(value string, allowEmptyHost bool) (string, int, error) {
	host, portText, err := net.SplitHostPort(value)
	port, numErr := strconv.Atoi(portText)
	if err != nil || numErr != nil || port < 1 || port > 65535 || (!allowEmptyHost && host == "") || strings.ContainsAny(host, " /?#@\t\r\n") {
		return "", 0, fmt.Errorf("invalid host:port")
	}
	return host, port, nil
}

var httpPath = regexp.MustCompile(`^[a-zA-Z0-9._~-]*package sudoku

import (
	"fmt"
	"net"
	"regexp"
	"strconv"
	"strings"
)

// AdvancedOptions is per inbound. Defaults deliberately match Connect Hub 1.0.7,
// not the upstream sample, so upgrading never alters a working tunnel.
type UserLimits struct {
	DownloadMbps float64 `json:"downloadMbps"`
	UploadMbps   float64 `json:"uploadMbps"`
	MonthlyGB    float64 `json:"monthlyGB"`
}

// AdvancedOptions is stored with the inbound, independently of shared clients.
type AdvancedOptions struct {
	Name               string   `json:"name"`
	PaddingMin         int      `json:"paddingMin"`
	PaddingMax         int      `json:"paddingMax"`
	CustomTable        string   `json:"customTable"`
	CustomTables       []string `json:"customTables"`
	PureDownlink       bool     `json:"pureDownlink"`
	Multiplex          string   `json:"multiplex"`
	ClientMultiplex    string   `json:"clientMultiplex,omitempty"`
	SuspiciousAction   string   `json:"suspiciousAction"`
	FallbackAddress    string   `json:"fallbackAddress"`
	HTTPMaskEnabled    bool     `json:"httpMaskEnabled"`
	HTTPMaskMode       string   `json:"httpMaskMode"`
	ClientHTTPMaskMode string   `json:"clientHTTPMaskMode,omitempty"`
	HTTPMaskTLS        bool     `json:"httpMaskTLS"`
	HTTPMaskHost       string   `json:"httpMaskHost"`
	HTTPMaskPath       string   `json:"httpMaskPath"`
	ReverseListen      string   `json:"reverseListen"`
	ExternalController string   `json:"externalController"`
	ControllerSecret   string   `json:"controllerSecret"`
	PublicPort         int      `json:"publicPort,omitempty"`
	ManagedHTTPS       bool     `json:"managedHTTPS,omitempty"`
	PublicHost         string   `json:"publicHost,omitempty"`
	ClientPort         int      `json:"clientPort"`
	YAMLPort           int      `json:"yamlPort"`
	DownloadMbps       float64  `json:"downloadMbps"`
	UploadMbps         float64  `json:"uploadMbps"`
	MonthlyGB          float64  `json:"monthlyGB"`
	UserLimits         map[string]UserLimits `json:"userLimits,omitempty"`
}

func (s Settings) Options() AdvancedOptions {
	var o AdvancedOptions
	if s.Advanced != nil {
		o = *s.Advanced
	}
	if o.Multiplex == "" {
		o.Multiplex = "off"
	}
	if o.SuspiciousAction == "" {
		o.SuspiciousAction = "fallback"
	}
	if o.FallbackAddress == "" && o.SuspiciousAction == "fallback" {
		o.FallbackAddress = "127.0.0.1:1"
	}
	if o.HTTPMaskMode == "" {
		o.HTTPMaskMode = "auto"
	}
	if o.ClientPort == 0 {
		o.ClientPort = 1080
	}
	if o.YAMLPort == 0 {
		o.YAMLPort = 7890
	}
	if o.CustomTables == nil {
		o.CustomTables = []string{}
	}
	return o
}

func allowedChoice(v string, choices ...string) bool {
	for _, choice := range choices {
		if v == choice {
			return true
		}
	}
	return false
}

func validTable(v string) bool {
	v = strings.ToLower(v)
	return len(v) == 8 && strings.Count(v, "x") == 2 && strings.Count(v, "p") == 2 && strings.Count(v, "v") == 4
}

func endpointPort(value string, allowEmptyHost bool) (string, int, error) {
	host, portText, err := net.SplitHostPort(value)
	port, numErr := strconv.Atoi(portText)
	if err != nil || numErr != nil || port < 1 || port > 65535 || (!allowEmptyHost && host == "") || strings.ContainsAny(host, " /?#@\t\r\n") {
		return "", 0, fmt.Errorf("invalid host:port")
	}
	return host, port, nil
}

)
var managedHTTPPath = regexp.MustCompile(`^[a-zA-Z0-9_-]+package sudoku

import (
	"fmt"
	"net"
	"regexp"
	"strconv"
	"strings"
)

// AdvancedOptions is per inbound. Defaults deliberately match Connect Hub 1.0.7,
// not the upstream sample, so upgrading never alters a working tunnel.
type UserLimits struct {
	DownloadMbps float64 `json:"downloadMbps"`
	UploadMbps   float64 `json:"uploadMbps"`
	MonthlyGB    float64 `json:"monthlyGB"`
}

// AdvancedOptions is stored with the inbound, independently of shared clients.
type AdvancedOptions struct {
	Name               string   `json:"name"`
	PaddingMin         int      `json:"paddingMin"`
	PaddingMax         int      `json:"paddingMax"`
	CustomTable        string   `json:"customTable"`
	CustomTables       []string `json:"customTables"`
	PureDownlink       bool     `json:"pureDownlink"`
	Multiplex          string   `json:"multiplex"`
	ClientMultiplex    string   `json:"clientMultiplex,omitempty"`
	SuspiciousAction   string   `json:"suspiciousAction"`
	FallbackAddress    string   `json:"fallbackAddress"`
	HTTPMaskEnabled    bool     `json:"httpMaskEnabled"`
	HTTPMaskMode       string   `json:"httpMaskMode"`
	ClientHTTPMaskMode string   `json:"clientHTTPMaskMode,omitempty"`
	HTTPMaskTLS        bool     `json:"httpMaskTLS"`
	HTTPMaskHost       string   `json:"httpMaskHost"`
	HTTPMaskPath       string   `json:"httpMaskPath"`
	ReverseListen      string   `json:"reverseListen"`
	ExternalController string   `json:"externalController"`
	ControllerSecret   string   `json:"controllerSecret"`
	PublicPort         int      `json:"publicPort,omitempty"`
	ManagedHTTPS       bool     `json:"managedHTTPS,omitempty"`
	PublicHost         string   `json:"publicHost,omitempty"`
	ClientPort         int      `json:"clientPort"`
	YAMLPort           int      `json:"yamlPort"`
	DownloadMbps       float64  `json:"downloadMbps"`
	UploadMbps         float64  `json:"uploadMbps"`
	MonthlyGB          float64  `json:"monthlyGB"`
	UserLimits         map[string]UserLimits `json:"userLimits,omitempty"`
}

func (s Settings) Options() AdvancedOptions {
	var o AdvancedOptions
	if s.Advanced != nil {
		o = *s.Advanced
	}
	if o.Multiplex == "" {
		o.Multiplex = "off"
	}
	if o.SuspiciousAction == "" {
		o.SuspiciousAction = "fallback"
	}
	if o.FallbackAddress == "" && o.SuspiciousAction == "fallback" {
		o.FallbackAddress = "127.0.0.1:1"
	}
	if o.HTTPMaskMode == "" {
		o.HTTPMaskMode = "auto"
	}
	if o.ClientPort == 0 {
		o.ClientPort = 1080
	}
	if o.YAMLPort == 0 {
		o.YAMLPort = 7890
	}
	if o.CustomTables == nil {
		o.CustomTables = []string{}
	}
	return o
}

func allowedChoice(v string, choices ...string) bool {
	for _, choice := range choices {
		if v == choice {
			return true
		}
	}
	return false
}

func validTable(v string) bool {
	v = strings.ToLower(v)
	return len(v) == 8 && strings.Count(v, "x") == 2 && strings.Count(v, "p") == 2 && strings.Count(v, "v") == 4
}

func endpointPort(value string, allowEmptyHost bool) (string, int, error) {
	host, portText, err := net.SplitHostPort(value)
	port, numErr := strconv.Atoi(portText)
	if err != nil || numErr != nil || port < 1 || port > 65535 || (!allowEmptyHost && host == "") || strings.ContainsAny(host, " /?#@\t\r\n") {
		return "", 0, fmt.Errorf("invalid host:port")
	}
	return host, port, nil
}

)

func (o AdvancedOptions) LimitsFor(id string) UserLimits {
	if limits, exists := o.UserLimits[id]; exists {
		return limits
	}
	return UserLimits{o.DownloadMbps, o.UploadMbps, o.MonthlyGB}
}

func (o AdvancedOptions) ExportMultiplex() string {
	if o.ClientMultiplex != "" { return o.ClientMultiplex }
	return o.Multiplex
}

func (o AdvancedOptions) ExportHTTPMaskMode() string {
	if o.ClientHTTPMaskMode != "" { return o.ClientHTTPMaskMode }
	return o.HTTPMaskMode
}

func (o AdvancedOptions) ExportPort(port int) int {
	if o.PublicPort > 0 { return o.PublicPort }
	return port
}

func (o AdvancedOptions) ExportHost(host string) string {
	if o.ManagedHTTPS && o.PublicHost != "" { return o.PublicHost }
	return host
}

func (o AdvancedOptions) ManagedPorts() []int {
	if !o.ManagedHTTPS { return nil }
	_, fallback, _ := endpointPort(o.FallbackAddress, false)
	return []int{o.PublicPort, fallback}
}

func (o *AdvancedOptions) Validate(mainPort int) error {
	if !allowedChoice(o.ClientMultiplex, "", "off", "auto", "on") || !allowedChoice(o.ClientHTTPMaskMode, "", "legacy", "stream", "poll", "auto", "ws") || o.PublicPort < 0 || o.PublicPort > 65535 {
		return fmt.Errorf("invalid Sudoku client mode or public port")
	}
	if o.PaddingMin < 0 || o.PaddingMax > 100 || o.PaddingMin > o.PaddingMax {
		return fmt.Errorf("Sudoku padding must satisfy 0 <= min <= max <= 100")
	}
	if !allowedChoice(o.Multiplex, "off", "auto", "on") || !allowedChoice(o.HTTPMaskMode, "legacy", "stream", "poll", "auto", "ws") || !allowedChoice(o.SuspiciousAction, "fallback", "silent") {
		return fmt.Errorf("invalid Sudoku mode")
	}
	o.CustomTable = strings.TrimSpace(o.CustomTable)
	if o.CustomTable != "" && !validTable(o.CustomTable) {
		return fmt.Errorf("Sudoku custom table must contain exactly 2 x, 2 p, 4 v")
	}
	if len(o.CustomTables) > 32 {
		return fmt.Errorf("too many Sudoku custom tables (maximum 32)")
	}
	seen := map[string]bool{}
	for _, raw := range o.CustomTables {
		table := strings.ToLower(strings.TrimSpace(raw))
		if !validTable(table) || seen[table] {
			return fmt.Errorf("invalid or duplicate Sudoku custom table")
		}
		seen[table] = true
	}
	if o.FallbackAddress != "" {
		if _, _, err := endpointPort(o.FallbackAddress, false); err != nil {
			return fmt.Errorf("invalid Sudoku fallback address")
		}
	}
	if !httpPath.MatchString(o.HTTPMaskPath) || strings.ContainsAny(o.HTTPMaskHost, " /?#@\t\r\n") {
		return fmt.Errorf("invalid Sudoku HTTPMask host or path prefix")
	}
	ports := map[int]bool{mainPort: true}
	if o.ManagedHTTPS {
		host, fallback, err := endpointPort(o.FallbackAddress, false)
		if err != nil || mainPort < 1 || mainPort > 65535 || host != "127.0.0.1" || fallback == mainPort || o.PublicPort <= 0 || o.PublicPort == mainPort || o.PublicPort == fallback || !o.HTTPMaskEnabled || !o.HTTPMaskTLS || !managedHTTPPath.MatchString(o.HTTPMaskPath) || o.SuspiciousAction != "fallback" || o.HTTPMaskMode == "legacy" || o.ExportHTTPMaskMode() == "legacy" {
			return fmt.Errorf("managed Sudoku HTTPS requires distinct ports, loopback fallback, HTTPMask tunnel and TLS")
		}
		ports[o.PublicPort] = true
		ports[fallback] = true
	}
	for _, endpoint := range []string{o.ReverseListen, o.ExternalController} {
		if endpoint == "" {
			continue
		}
		_, port, err := endpointPort(endpoint, true)
		if err != nil || ports[port] {
			return fmt.Errorf("invalid or duplicate Sudoku listener port")
		}
		ports[port] = true
	}
	if o.ExternalController != "" {
		host, _, _ := endpointPort(o.ExternalController, true)
		ip := net.ParseIP(host)
		if (ip == nil || !ip.IsLoopback()) && len(strings.TrimSpace(o.ControllerSecret)) < 16 {
			return fmt.Errorf("non-loopback Sudoku controller requires a secret of at least 16 characters")
		}
	}
	if o.ClientPort < 1 || o.ClientPort > 65535 || o.YAMLPort < 1 || o.YAMLPort > 65535 {
		return fmt.Errorf("invalid Sudoku client port")
	}
	if o.DownloadMbps < 0 || o.UploadMbps < 0 || o.MonthlyGB < 0 {
		return fmt.Errorf("Sudoku bandwidth and monthly quota must be non-negative")
	}
	for id, limits := range o.UserLimits {
		if id == "" || len(id) > 128 || limits.DownloadMbps < 0 || limits.UploadMbps < 0 || limits.MonthlyGB < 0 {
			return fmt.Errorf("invalid Sudoku per-device limits")
		}
	}
	return nil
}

func (o AdvancedOptions) HTTPMask(client bool) map[string]any {
	mode := o.HTTPMaskMode
	if client { mode = o.ExportHTTPMaskMode() }
	return map[string]any{"disable": !o.HTTPMaskEnabled, "mode": mode,
		"tls": client && o.HTTPMaskTLS, "host": func() string { if client { return o.HTTPMaskHost }; return "" }(),
		"path_root": o.HTTPMaskPath}
}
