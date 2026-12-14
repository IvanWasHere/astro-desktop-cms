// Package proc supervises `astro dev` (and one-off commands like `astro sync`) as child processes.
package proc

import (
	"bufio"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"sync"
	"time"
)

type Info struct {
	SiteID string `json:"siteId"`
	Status string `json:"status"` // stopped | starting | running | error
	Port   int    `json:"port"`
	URL    string `json:"url"`
	Error  string `json:"error"`
	Task   string `json:"task"` // dev | install | sync
}

type server struct {
	info Info
	cmd  *exec.Cmd
	logs []string
}

type Manager struct {
	mu      sync.Mutex
	servers map[string]*server
	Emit    func(event string, data any)
}

func NewManager(emit func(string, any)) *Manager {
	return &Manager{servers: map[string]*server{}, Emit: emit}
}

var (
	ansiRe = regexp.MustCompile(`\x1b\[[0-9;?]*[A-Za-z]`)
	urlRe  = regexp.MustCompile(`https?://(?:localhost|127\.0\.0\.1|\[::1\]):(\d+)[^\s]*`)
)

func (m *Manager) get(id string) *server {
	s := m.servers[id]
	if s == nil {
		s = &server{info: Info{SiteID: id, Status: "stopped"}}
		m.servers[id] = s
	}
	return s
}

func (m *Manager) Info(id string) Info {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.get(id).info
}

func (m *Manager) Logs(id string) []string {
	m.mu.Lock()
	defer m.mu.Unlock()
	return append([]string{}, m.get(id).logs...)
}

func (m *Manager) setInfo(id string, f func(*Info)) {
	m.mu.Lock()
	s := m.get(id)
	f(&s.info)
	info := s.info
	m.mu.Unlock()
	m.Emit("dev:status", info)
}

func (m *Manager) log(id, line string) {
	line = ansiRe.ReplaceAllString(line, "")
	m.mu.Lock()
	s := m.get(id)
	s.logs = append(s.logs, line)
	if len(s.logs) > 800 {
		s.logs = s.logs[len(s.logs)-800:]
	}
	m.mu.Unlock()
	m.Emit("dev:log", map[string]string{"siteId": id, "line": line})
}

// astroCommand resolves the local astro binary for a site.
func astroCommand(dir string, args ...string) (*exec.Cmd, error) {
	bin := filepath.Join(dir, "node_modules", ".bin", "astro")
	if runtime.GOOS == "windows" {
		bin += ".cmd"
	}
	if _, err := os.Stat(bin); err != nil {
		return nil, errors.New("Astro isn't installed in this site yet. Install dependencies first.")
	}
	cmd := exec.Command(bin, args...)
	cmd.Dir = dir
	return cmd, nil
}

func (m *Manager) StartDev(id, dir string, port int) error {
	m.mu.Lock()
	s := m.get(id)
	if s.cmd != nil {
		m.mu.Unlock()
		return nil
	}
	m.mu.Unlock()
	if port == 0 {
		port = 4321
	}
	cmd, err := astroCommand(dir, "dev", "--port", strconv.Itoa(port))
	if err != nil {
		m.setInfo(id, func(i *Info) { i.Status, i.Error = "error", err.Error() })
		return err
	}
	return m.start(id, cmd, "dev", port)
}

// Install runs the site's package manager install.
func (m *Manager) Install(id, dir, pm string) error {
	m.mu.Lock()
	busy := m.get(id).cmd != nil
	m.mu.Unlock()
	if busy {
		return errors.New("another task is running for this site")
	}
	if _, err := exec.LookPath(pm); err != nil {
		return fmt.Errorf("%s was not found on your PATH. Install Node.js from nodejs.org first", pm)
	}
	cmd := exec.Command(pm, "install")
	cmd.Dir = dir
	return m.start(id, cmd, "install", 0)
}

func (m *Manager) start(id string, cmd *exec.Cmd, task string, port int) error {
	cmd.Env = append(os.Environ(), "FORCE_COLOR=0", "NO_COLOR=1", "BROWSER=none", "ASTRO_TELEMETRY_DISABLED=1")
	setProcessGroup(cmd)
	pr, pw := io.Pipe()
	cmd.Stdout, cmd.Stderr = pw, pw
	if err := cmd.Start(); err != nil {
		m.setInfo(id, func(i *Info) { i.Status, i.Error = "error", err.Error() })
		return err
	}
	m.mu.Lock()
	s := m.get(id)
	s.cmd = cmd
	s.logs = append(s.logs, fmt.Sprintf("$ %s", cmd.String()))
	m.mu.Unlock()
	m.setInfo(id, func(i *Info) { *i = Info{SiteID: id, Status: "starting", Port: port, Task: task} })

	go func() {
		sc := bufio.NewScanner(pr)
		sc.Buffer(make([]byte, 64*1024), 1024*1024)
		for sc.Scan() {
			line := sc.Text()
			m.log(id, line)
			if task == "dev" {
				if mm := urlRe.FindStringSubmatch(ansiRe.ReplaceAllString(line, "")); mm != nil {
					p, _ := strconv.Atoi(mm[1])
					m.setInfo(id, func(i *Info) {
						if i.Status != "running" {
							i.Status, i.Port, i.URL = "running", p, fmt.Sprintf("http://localhost:%d", p)
						}
					})
				}
			}
		}
	}()
	go func() {
		err := cmd.Wait()
		pw.Close()
		m.mu.Lock()
		s.cmd = nil
		m.mu.Unlock()
		m.setInfo(id, func(i *Info) {
			if task == "install" && err == nil {
				*i = Info{SiteID: id, Status: "stopped", Task: "install-done"}
				return
			}
			if err != nil && i.Status != "stopping" {
				i.Status, i.Error = "error", fmt.Sprintf("%s exited: %v", task, err)
			} else {
				i.Status, i.Error = "stopped", ""
			}
			i.URL = ""
		})
	}()
	return nil
}

func (m *Manager) Stop(id string) {
	m.mu.Lock()
	s := m.get(id)
	cmd := s.cmd
	if cmd != nil {
		s.info.Status = "stopping"
	}
	m.mu.Unlock()
	if cmd == nil || cmd.Process == nil {
		return
	}
	killTree(cmd, false)
	go func() {
		time.Sleep(3 * time.Second)
		m.mu.Lock()
		still := s.cmd == cmd
		m.mu.Unlock()
		if still {
			killTree(cmd, true)
		}
	}()
}

func (m *Manager) StopAll() {
	m.mu.Lock()
	var cmds []*exec.Cmd
	for _, s := range m.servers {
		if s.cmd != nil {
			cmds = append(cmds, s.cmd)
		}
	}
	m.mu.Unlock()
	for _, c := range cmds {
		killTree(c, true)
	}
}

// RunAstro runs a one-off astro subcommand (e.g. sync) and returns its output.
func RunAstro(dir string, args ...string) (string, error) {
	cmd, err := astroCommand(dir, args...)
	if err != nil {
		return "", err
	}
	cmd.Env = append(os.Environ(), "FORCE_COLOR=0", "NO_COLOR=1", "ASTRO_TELEMETRY_DISABLED=1")
	out, err := cmd.CombinedOutput()
	return ansiRe.ReplaceAllString(string(out), ""), err
}

// RunGit runs a git command in dir (used for one-off setup such as `git init`).
func RunGit(dir string, args ...string) (string, error) {
	cmd := exec.Command("git", args...)
	cmd.Dir = dir
	out, err := cmd.CombinedOutput()
	if err != nil {
		return string(out), fmt.Errorf("git %s: %s", args[0], string(out))
	}
	return string(out), nil
}
