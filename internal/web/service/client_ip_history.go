package service

import (
	"net/netip"
	"sort"
	"time"

	"github.com/mhsanaei/3x-ui/v3/internal/database"
	"github.com/mhsanaei/3x-ui/v3/internal/database/model"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

const clientIPHistoryRetention = 90 * 24 * time.Hour
const clientIPHistoryMaxRows = 100000

// RecordClientIPHistory records only observed addresses and timestamps, using
// stable client IDs so a rename does not lose history.
func RecordClientIPHistory(observed map[string][]model.ClientIpEntry) error {
	if len(observed) == 0 {
		return nil
	}
	db := database.GetDB()
	emails := make([]string, 0, len(observed))
	for email := range observed {
		emails = append(emails, email)
	}
	sort.Strings(emails)
	now := time.Now().Unix()
	for start := 0; start < len(emails); start += 200 {
		end := min(start+200, len(emails))
		var clients []struct {
			Id    int
			Email string
		}
		if err := db.Model(&model.ClientRecord{}).Select("id, email").Where("email IN ?", emails[start:end]).Scan(&clients).Error; err != nil {
			return err
		}
		// Deduplicate normalized IPv4-mapped addresses before the SQL upsert.
		type key struct {
			id int
			ip string
		}
		entries := make(map[key]model.ClientIPHistory)
		for _, client := range clients {
			for _, entry := range observed[client.Email] {
				addr, err := netip.ParseAddr(entry.IP)
				if err != nil || addr.Zone() != "" || entry.Timestamp <= 0 || entry.Timestamp > now || entry.Timestamp < now-int64(clientIPHistoryRetention/time.Second) {
					continue
				}
				k := key{client.Id, addr.Unmap().String()}
				row, ok := entries[k]
				if !ok {
					row = model.ClientIPHistory{ClientID: k.id, IP: k.ip, FirstSeen: entry.Timestamp, LastSeen: entry.Timestamp}
				} else {
					row.FirstSeen = min(row.FirstSeen, entry.Timestamp)
					row.LastSeen = max(row.LastSeen, entry.Timestamp)
				}
				entries[k] = row
			}
		}
		batch := make([]model.ClientIPHistory, 0, len(entries))
		for _, row := range entries {
			batch = append(batch, row)
		}
		sort.Slice(batch, func(i, j int) bool {
			if batch[i].ClientID != batch[j].ClientID {
				return batch[i].ClientID < batch[j].ClientID
			}
			return batch[i].IP < batch[j].IP
		})
		if len(batch) == 0 {
			continue
		}
		if err := db.Clauses(clause.OnConflict{
			Columns: []clause.Column{{Name: "client_id"}, {Name: "ip"}},
			DoUpdates: clause.Assignments(map[string]any{
				"first_seen": gorm.Expr("CASE WHEN excluded.first_seen < client_ip_histories.first_seen THEN excluded.first_seen ELSE client_ip_histories.first_seen END"),
				"last_seen":  gorm.Expr("CASE WHEN excluded.last_seen > client_ip_histories.last_seen THEN excluded.last_seen ELSE client_ip_histories.last_seen END"),
			}),
		}).CreateInBatches(batch, 200).Error; err != nil {
			return err
		}
	}
	return nil
}

func PruneClientIPHistory(now time.Time) error {
	db := database.GetDB()
	if err := db.Where("last_seen < ?", now.Add(-clientIPHistoryRetention).Unix()).Delete(&model.ClientIPHistory{}).Error; err != nil {
		return err
	}
	var count int64
	if err := db.Model(&model.ClientIPHistory{}).Count(&count).Error; err != nil {
		return err
	}
	for count > clientIPHistoryMaxRows {
		var rows []model.ClientIPHistory
		if err := db.Order("last_seen, client_id, ip").Limit(int(min(count-clientIPHistoryMaxRows, 200))).Find(&rows).Error; err != nil {
			return err
		}
		if len(rows) == 0 {
			break
		}
		for _, row := range rows {
			if err := db.Where("client_id = ? AND ip = ? AND last_seen = ?", row.ClientID, row.IP, row.LastSeen).Delete(&model.ClientIPHistory{}).Error; err != nil {
				return err
			}
		}
		count -= int64(len(rows))
	}
	return nil
}

func GetClientIPHistory(email string, latestOnly ...bool) ([]model.ClientIPHistory, error) {
	db := database.GetDB()
	rows := []model.ClientIPHistory{}
	query := db.Where("client_id IN (?)", db.Model(&model.ClientRecord{}).Select("id").Where("email = ?", email)).
		Order("last_seen DESC, ip ASC")
	if len(latestOnly) > 0 && latestOnly[0] {
		query = query.Limit(1)
	}
	err := query.Find(&rows).Error
	return rows, err
}
