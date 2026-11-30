// Connect Hub native Sudoku integration. GPL-3.0.
package service

import (
	"context"
	"fmt"
	"github.com/mhsanaei/3x-ui/v3/internal/database"
	"github.com/mhsanaei/3x-ui/v3/internal/database/model"
	"github.com/mhsanaei/3x-ui/v3/internal/logger"
	"github.com/mhsanaei/3x-ui/v3/internal/sudoku"
)

func (s *InboundService) DesiredSudokuInstances() ([]sudoku.Instance, error) {
	db := database.GetDB()
	var inbounds []*model.Inbound
	if err := db.Where("protocol = ? AND enable = ? AND node_id IS NULL", model.Sudoku, true).Find(&inbounds).Error; err != nil {
		return nil, err
	}
	desired := make([]sudoku.Instance, 0, len(inbounds))
	for _, ib := range inbounds {
		built, err := s.buildInboundForLocalRuntime(db, ib)
		if err != nil {
			return nil, err
		}
		if inst, ok := sudoku.InstanceFromInbound(built); ok {
			desired = append(desired, inst)
		}
	}
	return desired, nil
}

func (s *InboundService) applyLocalSudoku(id int) {
	ib, err := s.GetInbound(id)
	if err != nil || ib == nil || ib.Protocol != model.Sudoku || ib.NodeID != nil {
		return
	}
	payload := ib
	if ib.Enable {
		payload, err = s.buildInboundForLocalRuntime(database.GetDB(), ib)
		if err != nil {
			logger.Warning("Sudoku: apply clients:", err)
			return
		}
	}
	rt, err := s.runtimeFor(ib)
	if err == nil {
		err = rt.UpdateInbound(context.Background(), ib, payload)
	}
	if err != nil {
		logger.Warning("Sudoku: apply inbound:", err)
	}
}


// Managed HTTPS is not considered successfully activated until its real listener
// and core have both started. A failed runtime is saved disabled, preserving
// the operator's draft and keys instead of exporting a broken active endpoint.
func (s *InboundService) ensureManagedSudokuAfterSave(ib *model.Inbound) error {
	if ib == nil || !ib.Enable || ib.NodeID != nil || !sudoku.IsManagedHTTPS(ib) { return nil }
	stored, err := s.GetInbound(ib.Id)
	if err == nil {
		var payload *model.Inbound
		payload, err = s.buildInboundForLocalRuntime(database.GetDB(), stored)
		if err == nil {
			inst, ok := sudoku.InstanceFromInbound(payload)
			if !ok { err = fmt.Errorf("invalid managed Sudoku instance") } else { err = sudoku.GetManager().Ensure(inst) }
		}
	}
	if err == nil { return nil }
	sudoku.GetManager().Remove(ib.Id)
	if disableErr := database.GetDB().Model(&model.Inbound{}).Where("id = ?",ib.Id).Update("enable",false).Error; disableErr != nil {
		return fmt.Errorf("Sudoku HTTPS startup failed: %v; cannot disable inbound %d: %w",err,ib.Id,disableErr)
	}
	ib.Enable = false
	return fmt.Errorf("Sudoku HTTPS startup failed; inbound %d was saved disabled: %w",ib.Id,err)
}
