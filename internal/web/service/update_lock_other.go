//go:build !linux

package service

func nativeUpdateLock() (func(), error) { return func() {}, nil }
