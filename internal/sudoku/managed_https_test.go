package sudoku

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/json"
	"encoding/pem"
	"fmt"
	"io"
	"math/big"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/mhsanaei/3x-ui/v3/internal/config"
	"github.com/mhsanaei/3x-ui/v3/internal/database/model"
)

func managedTestCertificate(t *testing.T) (*managedCertificate, []byte) {
	t.Helper()
	caKey,err := ecdsa.GenerateKey(elliptic.P256(),rand.Reader); if err != nil { t.Fatal(err) }
	now := time.Now()
	ca := &x509.Certificate{SerialNumber:big.NewInt(1),Subject:pkix.Name{CommonName:"Sudoku test CA"},NotBefore:now.Add(-time.Hour),NotAfter:now.Add(time.Hour),IsCA:true,BasicConstraintsValid:true,KeyUsage:x509.KeyUsageCertSign}
	caDER,err := x509.CreateCertificate(rand.Reader,ca,ca,&caKey.PublicKey,caKey); if err != nil { t.Fatal(err) }
	caParsed,err := x509.ParseCertificate(caDER); if err != nil { t.Fatal(err) }
	key,err := ecdsa.GenerateKey(elliptic.P256(),rand.Reader); if err != nil { t.Fatal(err) }
	leaf := &x509.Certificate{SerialNumber:big.NewInt(2),Subject:pkix.Name{CommonName:"127.0.0.1"},NotBefore:now.Add(-time.Hour),NotAfter:now.Add(time.Hour),IPAddresses:[]net.IP{net.ParseIP("127.0.0.1")},KeyUsage:x509.KeyUsageDigitalSignature,ExtKeyUsage:[]x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth}}
	leafDER,err := x509.CreateCertificate(rand.Reader,leaf,caParsed,&key.PublicKey,caKey); if err != nil { t.Fatal(err) }
	keyDER,err := x509.MarshalECPrivateKey(key); if err != nil { t.Fatal(err) }
	caPEM := pem.EncodeToMemory(&pem.Block{Type:"CERTIFICATE",Bytes:caDER})
	chain := pem.EncodeToMemory(&pem.Block{Type:"CERTIFICATE",Bytes:leafDER})
	keyPEM := pem.EncodeToMemory(&pem.Block{Type:"EC PRIVATE KEY",Bytes:keyDER})
	pool := x509.NewCertPool(); pool.AddCert(caParsed)
	cert,err := validateManagedCertificate(chain,keyPEM,"",pool); if err != nil { t.Fatal(err) }
	if cert.host != "127.0.0.1" { t.Fatal("certificate address not selected") }
	if _,err := validateManagedCertificate(chain,keyPEM,"wrong.example",pool); err == nil { t.Fatal("wrong hostname accepted") }
	if _,err := validateManagedCertificate(chain,keyPEM,"127.0.0.1",x509.NewCertPool()); err == nil { t.Fatal("untrusted CA accepted") }
	return cert,caPEM
}

func TestManagedHTTPSCertificateAndConfiguration(t *testing.T) {
	cert,_ := managedTestCertificate(t)
	s := Settings{Advanced:&AdvancedOptions{ManagedHTTPS:true,PublicHost:cert.host,PublicPort:9443,FallbackAddress:"127.0.0.1:19080",SuspiciousAction:"fallback",HTTPMaskEnabled:true,HTTPMaskTLS:true,HTTPMaskMode:"auto",ClientHTTPMaskMode:"stream",HTTPMaskPath:"abcdefghij",Multiplex:"auto",ClientMultiplex:"on"}}
	inst := Instance{Port:19443,Listen:"0.0.0.0",Settings:s}
	cfg,err := ServerConfig(inst); if err != nil { t.Fatal(err) }
	if cfg["listen_address"] != "127.0.0.1" || cfg["fallback_address"] != "127.0.0.1:19080" { t.Fatal("internal listener exposed") }
	client := ExportClient("wrong.example",inst.Port,s,"device")["config"].(map[string]any)
	if client["server_address"] != "127.0.0.1:9443" || client["multiplex"] != "on" || client["httpmask"].(map[string]any)["tls"] != true { t.Fatal("wrong HTTPS export") }
	nginx,err := nginxConfiguration(inst,*cert); if err != nil { t.Fatal(err) }
	for _,want := range []string{"listen 0.0.0.0:9443 ssl;","ssl_protocols TLSv1.2 TLSv1.3;","proxy_request_buffering off;","proxy_buffering off;","proxy_pass http://127.0.0.1:19443;","proxy_pass http://127.0.0.1:19080;"} { if !strings.Contains(nginx,want) { t.Fatalf("missing Nginx option %s",want) } }
	bad := s.Options(); bad.PublicPort=inst.Port
	if bad.Validate(inst.Port)==nil { t.Fatal("duplicate ports accepted") }
	bad=s.Options(); bad.FallbackAddress="0.0.0.0:19080"
	if bad.Validate(inst.Port)==nil { t.Fatal("public fallback accepted") }
}

func managedTestPorts(t *testing.T,n int) []int {
	t.Helper()
	listeners:=[]net.Listener{}; ports:=[]int{}
	for range n { l,err:=net.Listen("tcp4","127.0.0.1:0");if err!=nil{t.Fatal(err)};listeners=append(listeners,l);ports=append(ports,l.Addr().(*net.TCPAddr).Port) }
	for _,l:=range listeners{l.Close()}
	return ports
}

func managedTestCore(t *testing.T,binary string,cfg map[string]any,caPath string) {
	t.Helper()
	dir:=t.TempDir()
	path:=filepath.Join(dir,"config.json")
	raw,err:=json.Marshal(cfg);if err!=nil{t.Fatal(err)}
	if err=os.WriteFile(path,raw,0600);err!=nil{t.Fatal(err)}
	log,err:=os.Create(filepath.Join(dir,"core.log"));if err!=nil{t.Fatal(err)}
	cmd:=exec.Command(binary,"-c",path)
	cmd.Dir=dir;cmd.Stdout=log;cmd.Stderr=log
	cmd.Env=append(os.Environ(),"SSL_CERT_FILE="+caPath,"SUDOKU_STATS_PATH="+filepath.Join(dir,"stats.json"),"SUDOKU_POLICY_PATH="+filepath.Join(dir,"policy.json"),"SUDOKU_CONTROL_SOCKET="+filepath.Join(dir,"control.sock"))
	if err=cmd.Start();err!=nil{log.Close();t.Fatal(err)}
	done:=make(chan struct{})
	go func(){_=cmd.Wait();close(done)}()
	t.Cleanup(func(){_=cmd.Process.Kill();<-done;_=log.Close();if t.Failed(){data,_:=os.ReadFile(filepath.Join(dir,"core.log"));t.Log(string(data))}})
	port:=cfg["local_port"].(int)
	if err=waitManagedCore(port,done);err!=nil{t.Fatal(err)}
}

// CI runs this after building the release package: real pinned core on both
// ends, real bundled Nginx, strict CA verification, and a real SOCKS HTTP request.
func TestManagedHTTPSRealCore(t *testing.T) {
	if os.Getenv("CONNECT_HUB_MANAGED_HTTPS_TEST")!="1" { t.Skip("requires packaged Nginx and Sudoku binaries") }
	cert,caPEM:=managedTestCertificate(t)
	caPath:=filepath.Join(t.TempDir(),"ca.pem");if err:=os.WriteFile(caPath,caPEM,0600);err!=nil{t.Fatal(err)}
	ports:=managedTestPorts(t,4)
	ib:=&model.Inbound{Protocol:model.Sudoku,Port:ports[0],Settings:fmt.Sprintf(`{"aead":"chacha20-poly1305","table":"up_ascii_down_entropy","clients":[{"email":"phone","enable":true}],"advanced":{"managedHTTPS":true,"publicHost":"127.0.0.1","publicPort":%d,"fallbackAddress":"127.0.0.1:%d","suspiciousAction":"fallback","paddingMin":2,"paddingMax":7,"customTables":["xxppvvvv","ppxxvvvv","xpxvvpvv","vvxxppvv"],"multiplex":"auto","clientMultiplex":"on","httpMaskEnabled":true,"httpMaskMode":"auto","clientHTTPMaskMode":"stream","httpMaskTLS":true,"httpMaskPath":"abcdefghij","clientPort":%d}}`,ports[1],ports[2],ports[3])}
	if err:=NormalizeSettings(ib);err!=nil{t.Fatal(err)}
	s,err:=DecodeSettings(ib.Settings);if err!=nil{t.Fatal(err)}
	inst:=Instance{Port:ib.Port,Settings:s}
	server,err:=ServerConfig(inst);if err!=nil{t.Fatal(err)}
	binary:=filepath.Join(config.GetBinFolderPath(),"sudoku-linux-"+runtime.GOARCH)
	entry,err:=startManagedEntry(inst,*cert);if err!=nil{t.Fatal(err)}
	t.Cleanup(entry.close)
	if runtime.GOOS == "linux" && os.Geteuid() == 0 {
		childrenPath := fmt.Sprintf("/proc/%d/task/%d/children", entry.cmd.Process.Pid, entry.cmd.Process.Pid)
		children, err := os.ReadFile(childrenPath)
		if err != nil { t.Fatal(err) }
		workers := strings.Fields(string(children))
		if len(workers) == 0 { t.Fatal("no Nginx worker process") }
		for _, pid := range workers {
			status, err := os.ReadFile(filepath.Join("/proc", pid, "status"))
			if err != nil { t.Fatal(err) }
			var nonRoot, noEffectiveCaps bool
			for _, line := range strings.Split(string(status), "\n") {
				if strings.HasPrefix(line, "Uid:") {
					ids := strings.Fields(line)
					nonRoot = len(ids) == 5 && ids[1] != "0" && ids[2] != "0" && ids[3] != "0" && ids[4] != "0"
				}
				if strings.HasPrefix(line, "CapEff:") {
					mask, err := strconv.ParseUint(strings.TrimSpace(strings.TrimPrefix(line, "CapEff:")), 16, 64)
					noEffectiveCaps = err == nil && mask == 0
				}
			}
			if !nonRoot || !noEffectiveCaps { t.Fatal("Nginx worker is not running unprivileged") }
		}
	}
	managedTestCore(t,binary,server,caPath)
	clientConfig:=ExportClient("127.0.0.1",ib.Port,s,s.Clients[0].SudokuKey)["config"].(map[string]any)
	managedTestCore(t,binary,clientConfig,caPath)
	transport:=&http.Transport{TLSClientConfig:&tls.Config{RootCAs:cert.roots,MinVersion:tls.VersionTLS12}}
	defer transport.CloseIdleConnections()
	client:=&http.Client{Transport:transport,Timeout:5*time.Second}
	resp,err:=client.Get("https://127.0.0.1:"+strconv.Itoa(ports[1])+"/");if err!=nil{t.Fatal(err)}
	body,err:=io.ReadAll(resp.Body);resp.Body.Close();if err!=nil||resp.StatusCode!=200||!strings.Contains(string(body),"Welcome"){t.Fatal("web fallback did not return HTTP 200")}
	fixture:=httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){_,_=io.WriteString(w,"managed-sudoku-real-traffic")}))
	defer fixture.Close()
	_,targetPort,err:=net.SplitHostPort(fixture.Listener.Addr().String());if err!=nil{t.Fatal(err)}
	number,_:=strconv.Atoi(targetPort)
	conn,err:=net.DialTimeout("tcp","127.0.0.1:"+strconv.Itoa(ports[3]),5*time.Second);if err!=nil{t.Fatal(err)}
	defer conn.Close();_=conn.SetDeadline(time.Now().Add(20*time.Second))
	write:=func(b []byte){t.Helper();if _,err:=conn.Write(b);err!=nil{t.Fatal(err)}}
	read:=func(n int)[]byte{t.Helper();b:=make([]byte,n);if _,err:=io.ReadFull(conn,b);err!=nil{t.Fatal(err)};return b}
	write([]byte{5,1,0});if reply:=read(2);reply[0]!=5||reply[1]!=0{t.Fatal("SOCKS negotiation failed",reply)}
	write([]byte{5,1,0,1,127,0,0,1,byte(number>>8),byte(number)})
	reply:=read(4);if reply[1]!=0{t.Fatal("SOCKS connect failed",reply)}
	switch reply[3]{case 1:read(6);case 4:read(18);case 3:read(int(read(1)[0])+2);default:t.Fatal("invalid SOCKS address")}
	write([]byte("GET / HTTP/1.0\r\nHost: localhost\r\nConnection: close\r\n\r\n"))
	response,err:=io.ReadAll(conn);if err!=nil||!strings.Contains(string(response),"managed-sudoku-real-traffic"){t.Fatalf("HTTPS tunnel failed: %v %q",err,response)}
}
