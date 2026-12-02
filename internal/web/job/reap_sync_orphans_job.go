package job

import (
	"sync"

	"github.com/mhsanaei/3x-ui/v3/internal/logger"
	"github.com/mhsanaei/3x-ui/v3/internal/web/service"
)

// ReapSyncOrphansJob repairs legacy activation expiries before reaping detached clients.
type ReapSyncOrphansJob struct {
	mu               sync.Mutex
	clientService    service.ClientService
	activationCursor int
}

func NewReapSyncOrphansJob() *ReapSyncOrphansJob {
	return new(ReapSyncOrphansJob)
}

func (j *ReapSyncOrphansJob) Run() {
	if !j.mu.TryLock() {
		return
	}
	defer j.mu.Unlock()

	if next, err := j.clientService.RepairClientActivationExpiries(j.activationCursor); err != nil {
		logger.Warning("repair client activation expiries failed:", err)
	} else {
		j.activationCursor = next
	}
	reaped, err := j.clientService.ReapSyncOrphans()
	if err != nil {
		logger.Warning("reap sync orphans failed:", err)
		return
	}
	if reaped > 0 {
		logger.Infof("reap sync orphans: removed %d client(s)", reaped)
	}
}
