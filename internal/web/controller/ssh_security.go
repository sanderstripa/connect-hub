package controller

import (
	"cmp"
	"slices"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/mhsanaei/3x-ui/v3/internal/web/service/sshmonitor"
)

func sshSecurity(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	stats := sshmonitor.Current()
	period := stats.Periods["24h"]
	if c.Query("mode") == "overview" {
		jsonObj(c, gin.H{"available": stats.Available, "timeZone": stats.TimeZone,
			"day": stats.Day, "change": stats.Change, "previousDay": stats.PreviousDay, "bannedDay": stats.BannedDay, "last": stats.Last,
			"fail2ban": stats.Fail2ban, "chart": period.Chart}, nil)
		return
	}
	if selected, ok := stats.Periods[c.Query("period")]; ok {
		period = selected
	}
	chart := period.Chart
	if selected, ok := stats.Periods[c.Query("tablePeriod")]; ok {
		period = selected
	}
	query := strings.ToLower(c.Query("ip"))
	block := c.Query("blocked")
	rows := make([]sshmonitor.IPRow, 0)
	for _, row := range period.IPs {
		if !strings.Contains(row.IP, query) ||
			(block == "yes" && (row.Blocked == nil || !*row.Blocked)) ||
			(block == "no" && (row.Blocked == nil || *row.Blocked)) {
			continue
		}
		rows = append(rows, row)
	}
	sortByLast := c.Query("sort") == "last"
	slices.SortFunc(rows, func(a, b sshmonitor.IPRow) int {
		order := cmp.Compare(b.Count, a.Count)
		if sortByLast {
			order = cmp.Compare(b.Last, a.Last)
		}
		if order == 0 {
			order = cmp.Compare(a.IP, b.IP)
		}
		return order
	})
	const pageSize = 20
	page, _ := strconv.Atoi(c.Query("page"))
	page = min(max(1, page), max(1, (len(rows)+pageSize-1)/pageSize))
	offset := (page - 1) * pageSize
	jsonObj(c, gin.H{"stats": stats, "chart": chart, "rows": rows[offset:min(len(rows), offset+pageSize)],
		"totalRows": len(rows), "page": page, "pageSize": pageSize}, nil)
}
