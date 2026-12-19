package sudoku

import (
	"encoding/base64"
	"encoding/json"
	"net"
	"strconv"
	"strings"
)

// ExportClient emits matching client JSON and the original core's compact URI.
// Server-only controller secrets and master identities never enter exports.
func ExportClient(host string, port int, settings Settings, secret string) map[string]any {
	host = strings.Trim(host, "[]")
	o := settings.Options()
	port = o.ExportPort(port)
	host = o.ExportHost(host)
	compact := map[string]any{"h": host, "p": port, "k": secret, "a": strings.TrimPrefix(settings.Table, "prefer_"), "e": settings.AEAD, "m": o.ClientPort, "x": !o.PureDownlink, "hd": !o.HTTPMaskEnabled, "hm": o.ExportHTTPMaskMode(), "hx": o.ExportMultiplex(), "hy": o.HTTPMaskPath}
	if o.Name != "" { compact["n"] = o.Name }
	if o.CustomTable != "" { compact["t"] = o.CustomTable }
	if len(o.CustomTables) > 0 { compact["ts"] = o.CustomTables }
	if o.HTTPMaskTLS { compact["ht"] = true }
	if o.HTTPMaskHost != "" { compact["hh"] = o.HTTPMaskHost }
	raw, _ := json.Marshal(compact)
	config := map[string]any{"mode": "client", "transport": "tcp", "local_port": o.ClientPort, "server_address": net.JoinHostPort(host, strconv.Itoa(port)), "key": secret, "aead": settings.AEAD, "ascii": settings.Table, "multiplex": o.ExportMultiplex(), "enable_pure_downlink": o.PureDownlink, "padding_min": o.PaddingMin, "padding_max": o.PaddingMax, "httpmask": o.HTTPMask(true), "rule_urls": o.ExportRuleURLs()}
	if len(o.ReverseRoutes)>0 { config["reverse"] = map[string]any{"routes":o.ReverseRoutes} }
	if o.Name != "" { config["name"] = o.Name }
	if o.CustomTable != "" { config["custom_table"] = o.CustomTable }
	if len(o.CustomTables) > 0 { config["custom_tables"] = o.CustomTables }
	return map[string]any{"privateKey": secret, "uri": "sudoku://" + base64.RawURLEncoding.EncodeToString(raw), "config": config}
}
