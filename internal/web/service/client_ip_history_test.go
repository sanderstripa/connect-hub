package service

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/mhsanaei/3x-ui/v3/internal/database"
	"github.com/mhsanaei/3x-ui/v3/internal/database/model"
)

func TestClientIPHistory(t *testing.T) {
	setupClientIpTestDB(t)
	db := database.GetDB()
	client := model.ClientRecord{Email: "history-test"}
	if err := db.Create(&client).Error; err != nil {
		t.Fatal(err)
	}
	now := time.Now().Unix()
	record := func(entries ...model.ClientIpEntry) {
		t.Helper()
		if err := RecordClientIPHistory(map[string][]model.ClientIpEntry{client.Email: entries}); err != nil {
			t.Fatal(err)
		}
	}
	record(model.ClientIpEntry{IP: "192.0.2.1", Timestamp: now - 100}, model.ClientIpEntry{IP: "invalid", Timestamp: now})
	record(model.ClientIpEntry{IP: "::ffff:192.0.2.1", Timestamp: now - 5}, model.ClientIpEntry{IP: "2001:db8::1", Timestamp: now})
	record(model.ClientIpEntry{IP: "192.0.2.1", Timestamp: now - 50})
	rows, err := GetClientIPHistory(client.Email)
	if err != nil || len(rows) != 2 || rows[0].IP != "2001:db8::1" || rows[1].FirstSeen != now-100 || rows[1].LastSeen != now-5 {
		t.Fatalf("history: %+v, %v", rows, err)
	}
	if err := (&InboundService{}).ClearClientIps(client.Email); err != nil {
		t.Fatal(err)
	}
	if err := db.Model(&client).Updates(map[string]any{"enable": false, "email": "renamed-history"}).Error; err != nil {
		t.Fatal(err)
	}
	rows, err = GetClientIPHistory("renamed-history")
	if err != nil || len(rows) != 2 {
		t.Fatalf("after disable/rename: %+v,%v", rows, err)
	}
	if err := database.InitDB(filepath.Join(os.Getenv("XUI_DB_FOLDER"), "x-ui.db")); err != nil {
		t.Fatal(err)
	}
	rows, err = GetClientIPHistory("renamed-history")
	if err != nil || len(rows) != 2 {
		t.Fatalf("after reopening database: %+v, %v", rows, err)
	}
	if err := PruneClientIPHistory(time.Now().Add(clientIPHistoryRetention + time.Hour)); err != nil {
		t.Fatal(err)
	}
	rows, err = GetClientIPHistory("renamed-history")
	if err != nil || len(rows) != 0 {
		t.Fatalf("after retention: %+v,%v", rows, err)
	}
}
