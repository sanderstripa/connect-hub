package sshmonitor

import (
	"net/netip"
	"path/filepath"

	"github.com/mhsanaei/3x-ui/v3/internal/config"
	"github.com/mhsanaei/3x-ui/v3/internal/xray/geodata"
	maxminddb "github.com/oschwald/maxminddb-golang/v2"
)

const (
	cityDBName = "dbip-city-lite.mmdb"
	asnDBName  = "dbip-asn-lite.mmdb"
)

type IPInfo struct {
	City         string `json:"city,omitempty"`
	Region       string `json:"region,omitempty"`
	TimeZone     string `json:"timeZone,omitempty"`
	ASN          uint32 `json:"asn,omitempty"`
	Organization string `json:"organization,omitempty"`
	Network      string `json:"network,omitempty"`
}

type ipLocation struct {
	Country struct {
		Code string `maxminddb:"iso_code"`
	} `maxminddb:"country"`
	City struct {
		Names map[string]string `maxminddb:"names"`
	} `maxminddb:"city"`
	Subdivisions []struct {
		Names map[string]string `maxminddb:"names"`
	} `maxminddb:"subdivisions"`
	Location struct {
		TimeZone string `maxminddb:"time_zone"`
	} `maxminddb:"location"`
}

type ipNetwork struct {
	ASN          uint32 `maxminddb:"autonomous_system_number"`
	Organization string `maxminddb:"autonomous_system_organization"`
}

func openIPDatabase(name string) *maxminddb.Reader {
	db, _ := maxminddb.Open(filepath.Join(config.GetBinFolderPath(), name))
	return db
}

func lookupIP(addr netip.Addr, city, asn *maxminddb.Reader, fallback *geodata.CountryIndex) (string, IPInfo) {
	var info IPInfo
	if !addr.IsValid() || !addr.IsGlobalUnicast() || addr.IsPrivate() {
		return "", info
	}
	var record ipLocation
	if city != nil {
		result := city.Lookup(addr)
		if result.Found() && result.Decode(&record) == nil {
			info.City = record.City.Names["en"]
			if len(record.Subdivisions) > 0 {
				info.Region = record.Subdivisions[0].Names["en"]
			}
			info.TimeZone = record.Location.TimeZone
		}
	}
	var network ipNetwork
	if asn != nil {
		result := asn.Lookup(addr)
		if result.Found() && result.Decode(&network) == nil && network.ASN != 0 {
			info.ASN, info.Organization = network.ASN, network.Organization
			info.Network = result.Prefix().String()
		}
	}
	country := record.Country.Code
	if country == "" && fallback != nil {
		country = fallback.Country(addr)
	}
	return country, info
}

// LookupClientLocations uses the existing local city database and country fallback.
func LookupClientLocations(ips []string, fallback *geodata.CountryIndex) map[string]struct{ Country, City string } {
	city := openIPDatabase(cityDBName)
	if city != nil {
		defer city.Close()
	}
	out := make(map[string]struct{ Country, City string }, len(ips))
	for _, ip := range ips {
		addr, err := netip.ParseAddr(ip)
		if err != nil {
			continue
		}
		country, info := lookupIP(addr, city, nil, fallback)
		out[ip] = struct{ Country, City string }{country, info.City}
	}
	return out
}
