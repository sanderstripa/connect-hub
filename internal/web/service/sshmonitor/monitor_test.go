package sshmonitor

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"

	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

func TestHistoryAcrossSourcesRotationAndRestart(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "auth.log")
	dbPath := filepath.Join(dir, "history.db")
	open := func() *gorm.DB {
		t.Helper()
		db, err := gorm.Open(sqlite.Open(dbPath), &gorm.Config{})
		if err != nil {
			t.Fatal(err)
		}
		if err := db.AutoMigrate(&observation{}, &checkpoint{}); err != nil {
			t.Fatal(err)
		}
		return db
	}
	db := open()
	ctx := context.Background()
	now := time.Date(2026, 12, 10, 12, 0, 0, 0, time.UTC)
	recent := now.Add(-time.Hour)
	previous := now.Add(-25 * time.Hour)
	ipv4, ipv6 := "192.0.2.2", "2001:db8::1"
	oldFailure := "Failed password for demo from " + ipv4 + " port 50100 ssh2"
	newFailure := "Failed password for invalid user demo from " + ipv6 + " port 50101 ssh2"
	line := func(at time.Time, message string) string {
		return fmt.Sprintf("%s example sshd-session[194]: %s\n", at.Format(time.RFC3339), message)
	}
	write := func(name, contents string) {
		t.Helper()
		if err := os.WriteFile(name, []byte(contents), 0600); err != nil {
			t.Fatal(err)
		}
	}

	// Simulate one record already imported from the journal.
	mirrored := entry("failure", recent.Unix(), "194", newFailure)
	if err := saveBatch(db, checkpoint{ID: "journal-failure"}, []observation{mirrored}); err != nil {
		t.Fatal(err)
	}
	input := line(previous, oldFailure) + line(recent, newFailure) +
		line(recent, newFailure) + line(recent, "Accepted password for demo from "+ipv4+" port 50200 ssh2") +
		line(recent, "maximum authentication attempts exceeded for demo from "+ipv6+" port 50101 ssh2 [preauth]") +
		line(recent, "Disconnected from authenticating user demo "+ipv6+" port 50101 [preauth]")
	write(path, input)
	if _, err := collectFile(ctx, db, path, "failure"); err != nil {
		t.Fatal(err)
	}
	if err := os.Rename(path, path+".1"); err != nil {
		t.Fatal(err)
	}
	newIP := "198.51.100.1"
	write(path, line(recent.Add(time.Minute), strings.Replace(oldFailure, ipv4, newIP, 1)))
	sqlDB, err := db.DB()
	if err != nil {
		t.Fatal(err)
	}
	if err := sqlDB.Close(); err != nil {
		t.Fatal(err)
	}
	db = open()
	start, err := collectFile(ctx, db, path+".1", "failure")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := collectFile(ctx, db, path, "failure"); err != nil {
		t.Fatal(err)
	}
	banAt := recent.Add(time.Hour / 2)
	bans := []observation{
		entry("ban", banAt.Unix(), "", "[sshd] Ban "+ipv6),
		entry("ban", banAt.Add(time.Minute).Unix(), "", "[sshd] Ban "+ipv6),
		entry("ban", banAt.Unix(), "", "[sshd] Ban "+ipv4),
	}
	if err := saveBatch(db, checkpoint{ID: "bans"}, bans); err != nil {
		t.Fatal(err)
	}
	result, err := summarize(db, time.UTC, now.Unix(), start, banAt.Unix(), Fail2ban{blocked: map[string]bool{ipv6: true}})
	if err != nil {
		t.Fatal(err)
	}
	if *result.Total != 4 || *result.Day != 3 || *result.Week != 4 || *result.Month != 4 || *result.Unique != 3 {
		t.Fatalf("unexpected attempt totals: total=%v day=%v week=%v month=%v unique=%v", *result.Total, *result.Day, *result.Week, *result.Month, *result.Unique)
	}
	if *result.BannedDay != 2 || *result.Banned != 2 || !result.Available || result.Start != previous.Unix() {
		t.Fatalf("unexpected coverage or ban totals: %+v", result)
	}
	chart := result.Periods["24h"].Chart
	if len(chart) != 24 || chart[23].Count != 3 || result.Last != recent.Add(time.Minute).Unix() {
		t.Fatalf("unexpected day activity: %+v", chart)
	}
	for _, row := range result.Periods["all"].IPs {
		if row.Blocked == nil || *row.Blocked != (row.IP == ipv6) {
			t.Fatalf("unexpected current block status: %+v", row)
		}
	}
}

func TestUnavailableHistoryHasNoZeroCounters(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	if err != nil {
		t.Fatal(err)
	}
	if err := db.AutoMigrate(&observation{}, &checkpoint{}); err != nil {
		t.Fatal(err)
	}
	result, err := summarize(db, time.UTC, time.Now().Unix(), 0, 0, Fail2ban{State: "unavailable"})
	if err != nil || result.Available || result.Total != nil || result.Day != nil || result.Banned != nil {
		t.Fatalf("unexpected unavailable snapshot: %+v, %v", result, err)
	}
}

func TestFail2banCollectsActiveSSHJails(t *testing.T) {
	if runtime.GOOS != "linux" {
		t.Skip("Fail2ban is a Linux service")
	}
	bin := t.TempDir()
	t.Setenv("PATH", bin)
	for name, script := range map[string]string{
		"systemctl": "#!/bin/sh\nprintf 'active\\n'\n",
		"fail2ban-client": `#!/bin/sh
case "$*" in
  'status') printf 'Jail list: sshd, sshd-extra, recidive\n' ;;
  'status sshd') printf 'Banned IP list: 192.0.2.2 2001:db8::1\n' ;;
  'status sshd-extra') printf 'Banned IP list: 2001:db8::1\n' ;;
  'get sshd bantime') printf '600\n' ;;
  'get sshd-extra bantime') printf -- '-1\n' ;;
  *) exit 1 ;;
esac
`,
	} {
		if err := os.WriteFile(filepath.Join(bin, name), []byte(script), 0700); err != nil {
			t.Fatal(err)
		}
	}
	got := loadFail2ban(context.Background())
	if got.State != "active" || got.Service != "active" || got.Installed == nil || !*got.Installed {
		t.Fatalf("unexpected Fail2ban state: %+v", got)
	}
	if got.Current == nil || *got.Current != 2 || !got.blocked["2001:db8::1"] {
		t.Fatalf("unexpected blocked addresses: %+v", got)
	}
	if len(got.Jails) != 2 || got.Jails[0].BanTime != "600" || got.Jails[1].BanTime != "-1" {
		t.Fatalf("unexpected jails: %+v", got.Jails)
	}
}
