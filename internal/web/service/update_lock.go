package service

import (
	"fmt"
	"io"
	"os"
	"path/filepath"
	"sync"
)

var componentUpdateMutex sync.Mutex

func acquireComponentUpdate() (func(), error) {
	if !componentUpdateMutex.TryLock() {
		return nil, fmt.Errorf("another component update is running")
	}
	release, err := nativeUpdateLock()
	if err != nil {
		componentUpdateMutex.Unlock()
		return nil, err
	}
	return func() { release(); componentUpdateMutex.Unlock() }, nil
}

// backupUpdateFile copies an existing asset alongside the original so rollback
// stays on the same filesystem. Missing files are represented by an empty path.
func backupUpdateFile(path string) (string, error) {
	source, err := os.Open(path)
	if err != nil {
		return "", err
	}
	defer source.Close()
	stat, err := source.Stat()
	if err != nil {
		return "", err
	}
	target, err := os.CreateTemp(filepath.Dir(path), ".update-backup-*")
	if err != nil {
		return "", err
	}
	name := target.Name()
	done := false
	defer func() {
		_ = target.Close()
		if !done {
			_ = os.Remove(name)
		}
	}()
	if _, err := io.Copy(target, source); err != nil {
		return "", err
	}
	if err := target.Chmod(stat.Mode().Perm()); err != nil {
		return "", err
	}
	if err := target.Close(); err != nil {
		return "", err
	}
	if err := os.Chtimes(name, stat.ModTime(), stat.ModTime()); err != nil {
		return "", err
	}
	done = true
	return name, nil
}
