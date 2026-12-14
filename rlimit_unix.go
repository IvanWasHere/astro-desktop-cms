//go:build !windows

package main

import "syscall"

// raiseFileLimit lifts the soft open-file limit: kqueue-based watching needs one fd per file.
func raiseFileLimit() {
	var r syscall.Rlimit
	if syscall.Getrlimit(syscall.RLIMIT_NOFILE, &r) == nil && r.Cur < 10240 {
		r.Cur = 10240
		if r.Max < r.Cur {
			r.Cur = r.Max
		}
		syscall.Setrlimit(syscall.RLIMIT_NOFILE, &r)
	}
}
