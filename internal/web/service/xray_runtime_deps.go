package service

import "github.com/mhsanaei/3x-ui/v3/internal/web/runtime"

// LocalRuntimeDeps bridges the local runtime to the core this service owns.
func (s *XrayService) LocalRuntimeDeps() runtime.LocalDeps {
	return runtime.LocalDeps{
		APIPort:          s.GetXrayAPIPort,
		SetNeedRestart:   s.SetToNeedRestart,
		RequestReconcile: s.SetToNeedReconcile,
		EchoGate:         (&InboundService{}).RecordAWGPing,
		SnapshotProcess:  currentXrayProcess,
	}
}
