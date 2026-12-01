package service

import (
	"context"
	"path/filepath"
	"slices"
	"testing"

	"github.com/xtls/xray-core/core"
	"github.com/xtls/xray-core/features/inbound"

	"github.com/mhsanaei/3x-ui/v3/internal/database/model"
	"github.com/mhsanaei/3x-ui/v3/internal/web/runtime"
	"github.com/mhsanaei/3x-ui/v3/internal/xray"
)

// localRuntimeOnCore wires the panel's own runtime deps to an in-process core, whose
// handlers the test can then tell apart by identity.
func localRuntimeOnCore(t *testing.T, cfg *xray.Config) (*core.Instance, *xray.Process, *runtime.Local) {
	t.Helper()
	instance, _ := startIsolationInstance(t, cfg)
	process := xray.NewTestProcess(cfg, filepath.Join(t.TempDir(), "config.json"))
	previousProcess, previousResult := xrayState.snapshot()
	xrayState.replace(process)
	t.Cleanup(func() {
		xrayState.mu.Lock()
		xrayState.process = previousProcess
		xrayState.result = previousResult
		xrayState.mu.Unlock()
	})
	svc := &XrayService{}
	deps := runtime.LocalDeps{
		APIPort: func() int { return cfg.InboundConfigs[0].Port },
		SetNeedRestart: svc.SetToNeedRestart,
		RequestReconcile: svc.SetToNeedReconcile,
	}
	return instance, process, runtime.NewLocal(deps)
}

func coreInboundHandler(t *testing.T, instance *core.Instance, tag string) inbound.Handler {
	t.Helper()
	handler, err := instance.GetFeature(inbound.ManagerType()).(inbound.Manager).GetHandler(context.Background(), tag)
	if err != nil {
		return nil
	}
	return handler
}

func withInbound(cfg *xray.Config, ib *model.Inbound) *xray.Config {
	next := *cfg
	next.InboundConfigs = append(slices.Clone(cfg.InboundConfigs), *ib.GenXrayInboundConfig())
	return &next
}

