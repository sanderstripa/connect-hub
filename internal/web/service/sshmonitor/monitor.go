// Package sshmonitor collects local SSH authentication failures and reads
// Fail2ban's SSH status. It never changes host configuration.
package sshmonitor

import (
	"context"
	"fmt"
	"net/netip"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/mhsanaei/3x-ui/v3/internal/web/service/logview"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type Point struct {
	At    int64 `json:"at"`
	Count int64 `json:"count"`
}

type IPRow struct {
	IP      string `json:"ip"`
	Country string `json:"country"`
	Info    IPInfo `json:"info,omitzero" gorm:"-"`
	Count   int64  `json:"count"`
	First   int64  `json:"first"`
	Last    int64  `json:"last"`
	Blocked *bool  `json:"blocked"`
}

type Country struct {
	Code     string `json:"code"`
	IPs      int    `json:"ips"`
	Attempts int64  `json:"attempts"`
}

type Period struct {
	Chart []Point `json:"chart"`
	IPs   []IPRow `json:"-"`
}

type Snapshot struct {
	Available   bool              `json:"available"`
	TimeZone    string            `json:"timeZone"`
	Start       int64             `json:"start"`
	Last        int64             `json:"last"`
	Day         *int64            `json:"day"`
	Week        *int64            `json:"week"`
	Month       *int64            `json:"month"`
	Total       *int64            `json:"total"`
	Unique      *int              `json:"unique"`
	PreviousDay *int64            `json:"previousDay"`
	Change      *float64          `json:"change"`
	BannedDay   *int64            `json:"bannedDay"`
	Banned      *int64            `json:"banned"`
	Fail2ban    Fail2ban          `json:"fail2ban"`
	Countries   []Country         `json:"countries"`
	Periods     map[string]Period `json:"-"`
}

var snapshots struct {
	sync.RWMutex
	value Snapshot
}

func Current() Snapshot {
	snapshots.RLock()
	defer snapshots.RUnlock()
	result := snapshots.value
	if result.Fail2ban.State == "" {
		result.Fail2ban = Fail2ban{State: "unavailable", Service: "unavailable"}
	}
	return result
}

func Run(ctx context.Context, db *gorm.DB, loc *time.Location) {
	timer := time.NewTimer(0)
	defer timer.Stop()
	migrated := false
	for {
		select {
		case <-ctx.Done():
			return
		case <-timer.C:
			if !migrated {
				migrated = db.WithContext(ctx).AutoMigrate(&observation{}, &checkpoint{}) == nil
			}
			if migrated {
				refresh(ctx, db.WithContext(ctx), loc)
			}
			timer.Reset(time.Minute)
		}
	}
}

func refresh(ctx context.Context, db *gorm.DB, loc *time.Location) {
	start := collect(ctx, db, "failure", "/var/log/auth.log*", "/var/log/secure*")
	banStart := collect(ctx, db, "ban", "/var/log/fail2ban.log*")
	probe, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	fail2ban := loadFail2ban(probe)
	now := time.Now().Unix() + 1
	result, err := summarize(db, loc, now, start, banStart, fail2ban)
	if err != nil {
		result = Snapshot{TimeZone: panelTimeZone(loc), Fail2ban: fail2ban}
	}
	if ctx.Err() == nil {
		snapshots.Lock()
		snapshots.value = result
		snapshots.Unlock()
	}
}

func summarize(db *gorm.DB, loc *time.Location, now, start, banStart int64, fail2ban Fail2ban) (Snapshot, error) {
	result := Snapshot{
		Available: start > 0, TimeZone: panelTimeZone(loc), Start: start, Fail2ban: fail2ban,
		Periods: make(map[string]Period), Countries: []Country{},
	}
	for i, from := range []int64{0, now - 86400} {
		var count int64
		if err := db.Model(&observation{}).Where("kind = ? AND at >= ? AND at < ?", "ban", from, now).Distinct("ip").Count(&count).Error; err != nil {
			return result, err
		}
		if count > 0 || banStart > 0 {
			if i == 0 {
				result.Banned = &count
			} else {
				result.BannedDay = &count
			}
		}
	}
	var oldest int64
	if err := db.Model(&observation{}).Select("COALESCE(MIN(at), 0)").Where("kind = ?", "failure").Scan(&oldest).Error; err != nil {
		return result, err
	}
	if oldest > 0 && (start == 0 || oldest < start) {
		result.Start = oldest
	}
	coverage, err := loadCheckpoint(db, "coverage-failure")
	if err != nil {
		return result, err
	}
	if coverage.First > 0 && (result.Start == 0 || coverage.First < result.Start) {
		result.Start = coverage.First
	}
	if result.Start > 0 && result.Start != coverage.First {
		coverage.First = result.Start
		if err := saveBatch(db, coverage, nil); err != nil {
			return result, err
		}
	}
	if result.Start == 0 {
		return result, nil
	}

	geo := logview.LocalCountryIndex()
	city, asn := openIPDatabase(cityDBName), openIPDatabase(asnDBName)
	if city != nil {
		defer city.Close()
	}
	if asn != nil {
		defer asn.Close()
	}
	type enrichment struct {
		country string
		info    IPInfo
	}
	addresses := make(map[string]enrichment)
	countries := make(map[string]Country)
	for _, window := range []struct {
		key        string
		bins       int64
		width      int64
		timeWindow int64
	}{
		{"24h", 24, 3600, 86400},
		{"7d", 28, 21600, 7 * 86400},
		{"30d", 30, 86400, 30 * 86400},
		{"all", 60, max(3600, (now-result.Start+59)/60), max(1, now-result.Start)},
	} {
		from := now - window.timeWindow
		period := Period{IPs: []IPRow{}}
		if err := db.Model(&observation{}).Where("kind = ? AND at >= ? AND at < ?", "failure", from, now).
			Select("ip, COUNT(*) AS count, MIN(at) AS first, MAX(at) AS last").Group("ip").Scan(&period.IPs).Error; err != nil {
			return result, err
		}
		var total int64
		for i := range period.IPs {
			row := &period.IPs[i]
			entry, ok := addresses[row.IP]
			if !ok {
				addr, _ := netip.ParseAddr(row.IP)
				entry.country, entry.info = lookupIP(addr, city, asn, geo)
				addresses[row.IP] = entry
			}
			row.Country, row.Info = entry.country, entry.info
			if fail2ban.blocked != nil {
				blocked := fail2ban.blocked[row.IP]
				row.Blocked = &blocked
			}
			total += row.Count
			if window.key == "all" {
				result.Last = max(result.Last, row.Last)
				country := countries[row.Country]
				country.Code = row.Country
				country.IPs++
				country.Attempts += row.Count
				countries[row.Country] = country
			}
		}
		var count *int64
		if result.Available || total > 0 || window.key == "all" {
			count = &total
		}
		switch window.key {
		case "24h":
			result.Day = count
		case "7d":
			result.Week = count
		case "30d":
			result.Month = count
		case "all":
			result.Total = count
			unique := len(period.IPs)
			result.Unique = &unique
		}
		period.Chart = make([]Point, min(window.bins, (window.timeWindow+window.width-1)/window.width))
		for i := range period.Chart {
			period.Chart[i].At = from + int64(i)*window.width
		}
		var buckets []struct {
			Bucket int64
			Count  int64
		}
		if err := db.Model(&observation{}).
			Select("(at - ?) / ? AS bucket, COUNT(*) AS count", from, window.width).
			Where("kind = ? AND at >= ? AND at < ?", "failure", from, now).
			Clauses(clause.GroupBy{Columns: []clause.Column{{Name: "1", Raw: true}}}).Scan(&buckets).Error; err != nil {
			return result, err
		}
		for _, bin := range buckets {
			if bin.Bucket >= 0 && bin.Bucket < int64(len(period.Chart)) {
				period.Chart[bin.Bucket].Count = bin.Count
			}
		}
		result.Periods[window.key] = period
	}
	for _, country := range countries {
		result.Countries = append(result.Countries, country)
	}
	if result.Available && result.Start <= now-2*86400 {
		var previous int64
		if err := db.Model(&observation{}).Where("kind = ? AND at >= ? AND at < ?", "failure", now-2*86400, now-86400).Count(&previous).Error; err != nil {
			return result, err
		}
		result.PreviousDay = &previous
		if previous > 0 {
			change := 100 * float64(*result.Day-previous) / float64(previous)
			result.Change = &change
		} else if *result.Day == 0 {
			change := 0.0
			result.Change = &change
		}
	}
	return result, nil
}

func panelTimeZone(loc *time.Location) string {
	if loc != time.Local {
		return loc.String()
	}
	names := []string{os.Getenv("TZ")}
	if link, err := os.Readlink("/etc/localtime"); err == nil {
		if _, zone, ok := strings.Cut(link, "zoneinfo/"); ok {
			names = append(names, zone)
		}
	}
	if zone, err := os.ReadFile("/etc/timezone"); err == nil {
		names = append(names, strings.TrimSpace(string(zone)))
	}
	for _, name := range names {
		name = strings.TrimPrefix(name, ":")
		if parsed, err := time.LoadLocation(name); name != "" && name != "Local" && err == nil {
			return parsed.String()
		}
	}
	_, seconds := time.Now().In(loc).Zone()
	sign := "+"
	if seconds < 0 {
		sign, seconds = "-", -seconds
	}
	return fmt.Sprintf("%s%02d:%02d", sign, seconds/3600, seconds/60%60)
}

// RefreshProtection replaces immutable row slices so concurrent readers keep
// a consistent snapshot while the scheduled journal collection continues.
func RefreshProtection(ctx context.Context) {
	protection := loadFail2ban(ctx)
	snapshots.Lock()
	defer snapshots.Unlock()
	snapshots.value.Fail2ban = protection
	periods := make(map[string]Period)
	for key, period := range snapshots.value.Periods {
		period.IPs = append([]IPRow(nil), period.IPs...)
		for i := range period.IPs {
			row := &period.IPs[i]
			row.Blocked = nil
			if protection.Current != nil {
				blocked := protection.blocked[row.IP]
				row.Blocked = &blocked
			}
		}
		periods[key] = period
	}
	snapshots.value.Periods = periods
}
