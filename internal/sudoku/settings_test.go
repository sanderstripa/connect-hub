package sudoku

import (
	"encoding/json"
	"encoding/base64"
	"strings"
	"testing"

	"github.com/mhsanaei/3x-ui/v3/internal/database/model"
)

func TestNormalClientCreationPreservesKeysOnLaterEdit(t *testing.T) {
	settings := Settings{Clients: []model.Client{{Email: "phone", Enable: true}, {Email: "laptop", Enable: true}}}
	raw, _ := json.Marshal(settings)
	inbound := &model.Inbound{Protocol: model.Protocol("sudoku"), Settings: string(raw), Port: 18443}
	if err := NormalizeSettings(inbound); err != nil {
		t.Fatal(err)
	}
	first, err := DecodeSettings(inbound.Settings)
	if err != nil {
		t.Fatal(err)
	}
	if first.Clients[0].SudokuKey == first.Clients[1].SudokuKey {
		t.Fatal("devices share one key")
	}
	first.Clients[0].TotalGB = 1024
	raw, _ = json.Marshal(first)
	inbound.Settings = string(raw)
	if err = NormalizeSettings(inbound); err != nil {
		t.Fatal(err)
	}
	next, _ := DecodeSettings(inbound.Settings)
	if next.MasterKey != first.MasterKey || next.Clients[0].SudokuKey != first.Clients[0].SudokuKey || next.Clients[1].SudokuKey != first.Clients[1].SudokuKey {
		t.Fatal("ordinary edit rotated an existing identity")
	}
}

func TestStandardProtocolsAreNotModified(t *testing.T) {
	inbound := &model.Inbound{Protocol: model.VLESS, Settings: `{"clients":[]}`}
	before := inbound.Settings
	if err := NormalizeSettings(inbound); err != nil {
		t.Fatal(err)
	}
	if inbound.Settings != before {
		t.Fatal("standard inbound changed")
	}
}

func TestSharedClientEditPreservesEachInboundsOwnKey(t *testing.T) {
	makeInbound := func() *model.Inbound {
		ib := &model.Inbound{Protocol: model.Sudoku, Settings: `{"clients":[{"email":"shared","enable":true}]}`}
		if err := NormalizeSettings(ib); err != nil {
			t.Fatal(err)
		}
		return ib
	}
	first, second := makeInbound(), makeInbound()
	a, _ := DecodeSettings(first.Settings)
	b, _ := DecodeSettings(second.Settings)
	edited := a.Clients[0]
	edited.Comment = "ordinary shared client edit"
	if err := NormalizeClient(&edited, second); err != nil {
		t.Fatal(err)
	}
	if edited.SudokuKey != b.Clients[0].SudokuKey {
		t.Fatal("shared edit replaced the destination inbound key")
	}
}

func TestAdvancedOptionsReachRuntimeAndExportsWithoutLeakingServerSecrets(t *testing.T) {
	ib := &model.Inbound{Protocol: model.Sudoku, Port: 18443, Settings: `{"clients":[{"email":"phone","enable":true}],"advanced":{"name":"Office","paddingMin":5,"paddingMax":15,"customTable":"xpxvvpvv","pureDownlink":true,"multiplex":"on","suspiciousAction":"silent","httpMaskEnabled":true,"httpMaskMode":"ws","httpMaskTLS":true,"httpMaskHost":"example.org","httpMaskPath":"office","reverseListen":"127.0.0.1:18444","externalController":"127.0.0.1:18445","controllerSecret":"server-only-secret","clientPort":1081,"yamlPort":7891,"downloadMbps":20,"uploadMbps":5,"monthlyGB":10}}`}
	if err := NormalizeSettings(ib); err != nil { t.Fatal(err) }
	s, _ := DecodeSettings(ib.Settings)
	cfg, err := ServerConfig(Instance{Port: ib.Port, Settings:s})
	if err != nil { t.Fatal(err) }
	if cfg["padding_min"] != 5 || cfg["multiplex"] != "on" || cfg["enable_pure_downlink"] != true || cfg["external_controller"] != "127.0.0.1:18445" { t.Fatal("advanced runtime settings lost") }
	mask := cfg["httpmask"].(map[string]any)
	if mask["disable"] != false || mask["mode"] != "ws" || mask["tls"] != false { t.Fatal("invalid server HTTPMask") }
	user := cfg["users"].([]map[string]any)[0]
	if user["data"] != float64(10) || user["bandwidth"].([]float64)[0] != 20 { t.Fatal("missing user limits") }
	export := ExportClient("example.org", ib.Port, s, s.Clients[0].SudokuKey)
	raw, _ := base64.RawURLEncoding.DecodeString(strings.TrimPrefix(export["uri"].(string), "sudoku://"))
	var link map[string]any
	if err := json.Unmarshal(raw, &link); err != nil { t.Fatal(err) }
	if link["hm"] != "ws" || link["ht"] != true || link["x"] != false || link["m"] != float64(1081) || link["t"] != "xpxvvpvv" { t.Fatal("link does not match server") }
	encoded, _ := json.Marshal(export)
	if strings.Contains(string(encoded), s.MasterKey) || strings.Contains(string(encoded), "server-only-secret") { t.Fatal("server secret leaked") }
}

func TestAdvancedOptionsValidateAndPreserveLegacyDefaults(t *testing.T) {
	o := (Settings{}).Options()
	if o.HTTPMaskEnabled || o.PureDownlink || o.Multiplex != "off" || o.ClientPort != 1080 || o.YAMLPort != 7890 || o.FallbackAddress != "127.0.0.1:1" { t.Fatal("legacy behavior changed") }
	for _, patch := range []func(*AdvancedOptions){
		func(o *AdvancedOptions){ o.PaddingMin = 20; o.PaddingMax = 10 },
		func(o *AdvancedOptions){ o.CustomTable = "xxxxxxxx" },
		func(o *AdvancedOptions){ o.ReverseListen = ":18443" },
		func(o *AdvancedOptions){ o.ExternalController = "0.0.0.0:9090" },
	} {
		bad := o; patch(&bad)
		if bad.Validate(18443) == nil { t.Fatal("invalid configuration accepted") }
	}
}

func TestPerDeviceSudokuLimitsOverrideInboundDefaults(t *testing.T) {
	ib := &model.Inbound{Protocol: model.Sudoku, Port: 18443, Settings: `{"clients":[{"email":"phone","enable":true},{"email":"laptop","enable":true}],"advanced":{"downloadMbps":30,"uploadMbps":10,"monthlyGB":25}}`}
	if err := NormalizeSettings(ib); err != nil { t.Fatal(err) }
	s, _ := DecodeSettings(ib.Settings)
	s.Advanced.UserLimits = map[string]UserLimits{s.Clients[0].ID: {DownloadMbps: 2, UploadMbps: 1, MonthlyGB: 0}}
	cfg, err := ServerConfig(Instance{Port: ib.Port, Settings:s})
	if err != nil { t.Fatal(err) }
	users := cfg["users"].([]map[string]any)
	if users[0]["bandwidth"].([]float64)[0] != 2 || users[0]["data"] != nil || users[1]["bandwidth"].([]float64)[0] != 30 || users[1]["data"] != float64(25) { t.Fatal("per-device settings were not independent") }
}

func TestSeparateClientModesAndPublicPort(t *testing.T) {
	s := Settings{AEAD:"chacha20-poly1305",Table:"up_ascii_down_entropy",Advanced:&AdvancedOptions{Multiplex:"auto",ClientMultiplex:"on",HTTPMaskEnabled:true,HTTPMaskMode:"auto",ClientHTTPMaskMode:"stream",PublicPort:9443,PaddingMin:2,PaddingMax:7}}
	cfg,err := ServerConfig(Instance{Port:19443,Settings:s})
	if err != nil { t.Fatal(err) }
	if cfg["local_port"] != 19443 || cfg["multiplex"] != "auto" || cfg["httpmask"].(map[string]any)["mode"] != "auto" { t.Fatal("server settings changed") }
	client := ExportClient("example.org",19443,s,"device")["config"].(map[string]any)
	if client["server_address"] != "example.org:9443" || client["multiplex"] != "on" || client["httpmask"].(map[string]any)["mode"] != "stream" { t.Fatal("client settings mismatch") }
}

func TestSudokuNativeClientRoutes(t *testing.T) {
 options:=AdvancedOptions{Multiplex:"off",HTTPMaskMode:"auto",SuspiciousAction:"silent",ClientPort:1080,YAMLPort:7890,ReverseListen:"127.0.0.1:1234",ReverseRoutes:[]ReverseRoute{{Path:"/example",Target:"127.0.0.1:8080"}},ClientRuleURLs:[]string{"!https://example.org/rules.yml"}}
 if err:=options.Validate(443);err!=nil{t.Fatal(err)}
 s:=Settings{Advanced:&options}
 cfg:=ExportClient("example.org",443,s,"test-key")["config"].(map[string]any)
 if cfg["rule_urls"].([]string)[0]!="!https://example.org/rules.yml"||cfg["reverse"].(map[string]any)["routes"].([]ReverseRoute)[0].Path!="/example"{t.Fatalf("invalid client export: %v",cfg)}
 options.ClientRuleURLs=[]string{"global","direct"}
 if options.Validate(443)==nil {t.Fatal("contradictory routing accepted")}
}
