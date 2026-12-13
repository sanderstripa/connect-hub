//go:build linux

package service

import (
	"fmt"
	"golang.org/x/sys/unix"
	"os"
)

func nativeUpdateLock() (func(), error) {
	if os.Getenv("CONNECT_HUB_NATIVE_INSTALL") != "1" {
		return func() {}, nil
	}
	file, err := os.OpenFile("/opt/connect-hub/storage.lock", os.O_CREATE|os.O_RDWR, 0600)
	if err != nil {
		return nil, err
	}
	if err := unix.Flock(int(file.Fd()), unix.LOCK_EX|unix.LOCK_NB); err != nil {
		_ = file.Close()
		return nil, fmt.Errorf("server maintenance or update already in progress: %w", err)
	}
	return func() { _ = unix.Flock(int(file.Fd()), unix.LOCK_UN); _ = file.Close() }, nil
}
