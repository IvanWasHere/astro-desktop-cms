//go:build windows

package proc

import (
	"os/exec"
	"strconv"
	"syscall"
)

func setProcessGroup(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: 0x00000200}
}

func killTree(cmd *exec.Cmd, force bool) {
	args := []string{"/T", "/PID", strconv.Itoa(cmd.Process.Pid)}
	if force {
		args = append([]string{"/F"}, args...)
	}
	k := exec.Command("taskkill", args...)
	k.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	k.Run()
}
