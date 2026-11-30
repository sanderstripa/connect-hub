package sudoku

import (
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/user"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"time"

	"github.com/mhsanaei/3x-ui/v3/internal/config"
	"github.com/mhsanaei/3x-ui/v3/internal/database"
	"github.com/mhsanaei/3x-ui/v3/internal/database/model"
	"github.com/mhsanaei/3x-ui/v3/internal/web/network"
)

type managedCertificate struct { chain, key []byte; host string; roots *x509.CertPool }

// Only a currently valid, trusted certificate covering the advertised host is
// accepted. The panel's existing ACME lifecycle remains the sole cert owner.
func loadManagedCertificate(host string) (*managedCertificate, error) {
	db := database.GetDB()
	if db == nil { return nil, fmt.Errorf("Sudoku HTTPS requires configured panel certificate") }
	var rows []model.Setting
	if err := db.Where("key IN ?", []string{"webCertFile", "webKeyFile"}).Find(&rows).Error; err != nil { return nil, err }
	files := map[string]string{}
	for _, row := range rows { files[row.Key] = row.Value }
	chain, err := os.ReadFile(files["webCertFile"])
	if err != nil { return nil, fmt.Errorf("Sudoku HTTPS requires a trusted panel TLS certificate; configure SSL certificate first") }
	key, err := os.ReadFile(files["webKeyFile"])
	if err != nil { return nil, fmt.Errorf("Sudoku HTTPS cannot read the configured TLS key") }
	return validateManagedCertificate(chain, key, host, nil)
}

func validateManagedCertificate(chain, key []byte, host string, roots *x509.CertPool) (*managedCertificate, error) {
	pair, err := tls.X509KeyPair(chain,key)
	if err != nil { return nil, fmt.Errorf("Sudoku HTTPS certificate/key invalid") }
	leaf, err := x509.ParseCertificate(pair.Certificate[0])
	if err != nil { return nil, err }
	if host == "" {
		for _, name := range leaf.DNSNames { if !strings.Contains(name,"*") { host = name; break } }
		if host == "" && len(leaf.IPAddresses) > 0 { host = leaf.IPAddresses[0].String() }
	}
	host = strings.Trim(host,"[]")
	if host == "" || strings.ContainsAny(host," /?#@\\\r\n\t") { return nil, fmt.Errorf("Sudoku HTTPS requires an explicit certificate hostname") }
	intermediates := x509.NewCertPool()
	for _, raw := range pair.Certificate[1:] {
		c, err := x509.ParseCertificate(raw)
		if err != nil { return nil, err }
		intermediates.AddCert(c)
	}
	if _, err := leaf.Verify(x509.VerifyOptions{DNSName:host,Roots:roots,Intermediates:intermediates}); err != nil {
		return nil, fmt.Errorf("Sudoku HTTPS requires a trusted, unexpired certificate for %s: %w",host,err)
	}
	return &managedCertificate{chain:chain,key:key,host:host,roots:roots},nil
}

// The native unit deliberately retains only the already-bounded identity
// switching capabilities. Never fall back to root Nginx workers.
func checkManagedWorkerCapabilities() error {
	if runtime.GOOS != "linux" || os.Geteuid() != 0 {
		return nil
	}
	status, err := os.ReadFile("/proc/self/status")
	if err != nil {
		return fmt.Errorf("cannot verify managed Nginx worker privileges: %w", err)
	}
	for _, line := range strings.Split(string(status), "\n") {
		if !strings.HasPrefix(line, "CapEff:") {
			continue
		}
		mask, err := strconv.ParseUint(strings.TrimSpace(strings.TrimPrefix(line, "CapEff:")), 16, 64)
		if err != nil {
			return fmt.Errorf("cannot parse managed Nginx worker privileges: %w", err)
		}
		if mask & 0xc0 != 0xc0 {
			return fmt.Errorf("managed Sudoku Nginx needs effective CAP_SETUID and CAP_SETGID to start unprivileged workers; reinstall/update the managed Connect Hub service")
		}
		return nil
	}
	return fmt.Errorf("cannot verify managed Nginx worker privileges: CapEff is missing")
}

func nginxBinary() (string,error) {
	path := filepath.Join(config.GetBinFolderPath(),"nginx-linux-"+runtime.GOARCH)
	expected,err := os.ReadFile(filepath.Join(config.GetBinFolderPath(),"nginx.sha256"))
	if err != nil { return "",fmt.Errorf("managed Sudoku HTTPS requires the bundled Nginx binary") }
	file,err := os.Open(path); if err != nil { return "",err }; defer file.Close()
	info,err := file.Stat(); if err != nil || !info.Mode().IsRegular() { return "",fmt.Errorf("invalid bundled Nginx binary") }
	hash := sha256.New()
	if _,err = io.Copy(hash,file);err != nil { return "",err }
	if hex.EncodeToString(hash.Sum(nil)) != strings.TrimSpace(string(expected)) { return "",fmt.Errorf("bundled Nginx checksum mismatch") }
	return path,nil
}

func publicBind(host string,port int) string {
	if ip := net.ParseIP(host); ip != nil && ip.To4() == nil { return net.JoinHostPort("::",strconv.Itoa(port)) }
	return net.JoinHostPort("0.0.0.0",strconv.Itoa(port))
}

// Validate before saving, so a failed certificate or occupied port is visible
// to the operator rather than producing a silently broken exported link.
func IsManagedHTTPS(ib *model.Inbound) bool {
	if ib == nil || ib.Protocol != model.Sudoku { return false }
	s,err := DecodeSettings(ib.Settings)
	return err == nil && s.Options().ManagedHTTPS
}

func PrepareManagedInbound(ib,old *model.Inbound) error {
	if ib.Protocol != model.Sudoku { return nil }
	s,err := DecodeSettings(ib.Settings); if err != nil { return err }
	o := s.Options()
	if !o.ManagedHTTPS { return nil }
	if ib.NodeID != nil { return fmt.Errorf("managed Sudoku HTTPS is local-server only") }
	if err := o.Validate(ib.Port); err != nil { return err }
	if err := checkManagedWorkerCapabilities(); err != nil { return err }
	if _,err := nginxBinary(); err != nil { return err }
	cert,err := loadManagedCertificate(o.PublicHost); if err != nil { return err }
	o.PublicHost = cert.host
	if o.HTTPMaskHost != "" && o.HTTPMaskHost != cert.host {
		if _,err := validateManagedCertificate(cert.chain,cert.key,o.HTTPMaskHost,nil);err != nil { return err }
	}
	ib.Listen = "127.0.0.1"
	ib.ShareAddrStrategy = "custom"
	ib.ShareAddr = o.PublicHost
	oldPorts := map[int]bool{}
	if old != nil && old.Enable && GetManager().Running(old.Id) {
		oldPorts[old.Port] = true
		oldSettings,_ := DecodeSettings(old.Settings)
		for _,port := range oldSettings.Options().ManagedPorts() { oldPorts[port] = true }
	}
	_,fallback,_ := endpointPort(o.FallbackAddress,false)
	for _,item := range []struct{ port int; address string }{
		{ib.Port,net.JoinHostPort("127.0.0.1",strconv.Itoa(ib.Port))},
		{o.PublicPort,publicBind(o.PublicHost,o.PublicPort)},
		{fallback,o.FallbackAddress},
	} {
		if oldPorts[item.port] { continue }
		l,err := net.Listen("tcp",item.address)
		if err != nil { return fmt.Errorf("Sudoku HTTPS port %d is unavailable: %w",item.port,err) }
		l.Close()
	}
	s.Advanced = &o
	raw,err := json.Marshal(s); if err != nil { return err }
	ib.Settings = string(raw)
	return nil
}

type managedEntry struct {
	cmd *exec.Cmd
	done chan struct{}
	fallback *http.Server
	dir string
}

func (e *managedEntry) running() bool {
	select { case <-e.done: return false; default: return true }
}

func (e *managedEntry) close() {
	if e.fallback != nil { _ = e.fallback.Close() }
	if e.cmd != nil && e.cmd.Process != nil {
		_ = e.cmd.Process.Signal(os.Interrupt)
		select { case <-e.done: case <-time.After(3*time.Second): _ = e.cmd.Process.Kill(); <-e.done }
	}
	if e.dir != "" { _ = os.RemoveAll(e.dir) }
}

var safeNginxUser = regexp.MustCompile(`^[a-zA-Z0-9_-]+$`)

func nginxConfiguration(inst Instance, cert managedCertificate) (string,error) {
	o := inst.Settings.Options()
	if !managedHTTPPath.MatchString(o.HTTPMaskPath) { return "",fmt.Errorf("invalid managed HTTPMask path") }
	_,fallback,err := endpointPort(o.FallbackAddress,false); if err != nil { return "",err }
	worker := ""
	if os.Geteuid() == 0 {
		u,err := user.Lookup("nobody"); if err != nil { return "",err }
		g,err := user.LookupGroupId(u.Gid); if err != nil { return "",err }
		if !safeNginxUser.MatchString(u.Username) || !safeNginxUser.MatchString(g.Name) { return "",fmt.Errorf("invalid Nginx worker identity") }
		worker = "user "+u.Username+" "+g.Name+";\n"
	}
	return worker+fmt.Sprintf(`daemon off;
worker_processes 1;
pid nginx.pid;
error_log stderr warn;
events { worker_connections 1024; }
http {
 access_log off;
 client_body_temp_path client_body_temp;
 proxy_temp_path proxy_temp;
 map $http_upgrade $connection_upgrade { default upgrade; '' close; }
 server {
  listen %s ssl;
  ssl_certificate cert.pem;
  ssl_certificate_key key.pem;
  ssl_protocols TLSv1.2 TLSv1.3;
  ssl_session_cache shared:Sudoku:10m;
  ssl_session_timeout 10m;
  ssl_session_tickets off;
  client_max_body_size 0;
  proxy_http_version 1.1;
  proxy_set_header Host $http_host;
  proxy_set_header Upgrade $http_upgrade;
  proxy_set_header Connection $connection_upgrade;
  proxy_request_buffering off;
  proxy_buffering off;
  proxy_read_timeout 3600s;
  proxy_send_timeout 3600s;
  location /%s/ { proxy_pass http://127.0.0.1:%d; }
  location = /%s { proxy_pass http://127.0.0.1:%d; }
  location / { proxy_pass http://127.0.0.1:%d; }
 }
}
`,publicBind(cert.host,o.PublicPort),o.HTTPMaskPath,inst.Port,o.HTTPMaskPath,inst.Port,fallback),nil
}

func startManagedEntry(inst Instance, cert managedCertificate) (*managedEntry,error) {
	if err := checkManagedWorkerCapabilities(); err != nil { return nil,err }
	binary,err := nginxBinary(); if err != nil { return nil,err }
	o := inst.Settings.Options()
	dir,err := os.MkdirTemp("","connect-hub-sudoku-nginx-"); if err != nil { return nil,err }
	e := &managedEntry{dir:dir,done:make(chan struct{})}
	ok := false
	defer func(){ if !ok { e.close() } }()
	if err = os.Chmod(dir,0711); err != nil { return nil,err }
	if err = os.Mkdir(filepath.Join(dir,"logs"),0700); err != nil { return nil,err }
	cfg,err := nginxConfiguration(inst,cert); if err != nil { return nil,err }
	for name,data := range map[string][]byte{"nginx.conf":[]byte(cfg),"cert.pem":cert.chain,"key.pem":cert.key} {
		if err = os.WriteFile(filepath.Join(dir,name),data,0600); err != nil { return nil,err }
	}
	args := []string{"-p",dir+"/","-c","nginx.conf"}
	if output,err := exec.Command(binary,append(append([]string{},args...),"-t")...).CombinedOutput(); err != nil {
		return nil,fmt.Errorf("managed Sudoku Nginx configuration failed: %s",strings.TrimSpace(string(output)))
	}
	l,err := net.Listen("tcp",o.FallbackAddress); if err != nil { return nil,err }
	e.fallback = &http.Server{ReadHeaderTimeout:5*time.Second,ReadTimeout:15*time.Second,WriteTimeout:15*time.Second,IdleTimeout:30*time.Second,MaxHeaderBytes:16384,Handler:http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){
		w.Header().Set("Content-Type","text/html; charset=utf-8")
		w.Header().Set("X-Content-Type-Options","nosniff")
		_,_ = io.WriteString(w,"<!doctype html><html><head><title>Welcome</title></head><body><h1>Welcome</h1></body></html>")
	})}
	go network.ServeHTTP(e.fallback, l, "Sudoku fallback")
	e.cmd = exec.Command(binary,args...)
	e.cmd.Stdout = io.Discard; e.cmd.Stderr = os.Stderr
	if err = e.cmd.Start(); err != nil { return nil,err }
	go func(){ _ = e.cmd.Wait(); close(e.done) }()
	// Check the actual HTTPS listener (with normal certificate verification).
	addr := "127.0.0.1"
	if ip := net.ParseIP(cert.host); ip != nil && ip.To4() == nil { addr = "::1" }
	endpoint := net.JoinHostPort(addr,strconv.Itoa(o.PublicPort))
	var lastErr error
	for deadline := time.Now().Add(5*time.Second); time.Now().Before(deadline); {
		if !e.running() { return nil,fmt.Errorf("managed Sudoku Nginx exited") }
		conn,err := tls.DialWithDialer(&net.Dialer{Timeout:500*time.Millisecond},"tcp",endpoint,&tls.Config{ServerName:cert.host,RootCAs:cert.roots,MinVersion:tls.VersionTLS12})
		if err == nil { conn.Close(); ok = true; return e,nil }
		lastErr = err
		time.Sleep(75*time.Millisecond)
	}
	return nil,fmt.Errorf("managed Sudoku HTTPS listener failed readiness or certificate verification: %w", lastErr)
}

func waitManagedCore(port int,done <-chan struct{}) error {
	addr := net.JoinHostPort("127.0.0.1",strconv.Itoa(port))
	for deadline := time.Now().Add(5*time.Second); time.Now().Before(deadline); {
		select { case <-done: return fmt.Errorf("managed Sudoku core exited"); default: }
		conn,err := net.DialTimeout("tcp",addr,200*time.Millisecond)
		if err == nil { conn.Close(); return nil }
		time.Sleep(75*time.Millisecond)
	}
	return fmt.Errorf("managed Sudoku core did not listen")
}
