// Package gitsvc wraps the system git binary. Shelling out (rather than an embedded
// implementation) means SSH agents, credential helpers and Git Credential Manager all just
// work, and the app never needs to store credentials itself.
package gitsvc

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"regexp"
	"strconv"
	"strings"
	"time"
)

type FileStatus struct {
	Path string `json:"path"`
	Code string `json:"code"` // M, A, D, R, ?? ...
}

type Status struct {
	Available  bool         `json:"available"`
	IsRepo     bool         `json:"isRepo"`
	Branch     string       `json:"branch"`
	Upstream   string       `json:"upstream"`
	Remote     string       `json:"remote"`
	Ahead      int          `json:"ahead"`
	Behind     int          `json:"behind"`
	Files      []FileStatus `json:"files"`
	LastCommit string       `json:"lastCommit"`
	LastTime   string       `json:"lastTime"`
}

func run(dir string, timeout time.Duration, args ...string) (string, string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, "git", args...)
	cmd.Dir = dir
	cmd.Env = append(os.Environ(), "GIT_TERMINAL_PROMPT=0", "LC_ALL=C", "GCM_INTERACTIVE=never")
	if os.Getenv("GIT_SSH_COMMAND") == "" {
		cmd.Env = append(cmd.Env, "GIT_SSH_COMMAND=ssh -o BatchMode=yes -o ConnectTimeout=15")
	}
	var out, errb bytes.Buffer
	cmd.Stdout, cmd.Stderr = &out, &errb
	err := cmd.Run()
	if ctx.Err() == context.DeadlineExceeded {
		err = errors.New("git timed out after " + timeout.String())
	}
	return out.String(), errb.String(), err
}

func Available() bool { _, err := exec.LookPath("git"); return err == nil }

var abRe = regexp.MustCompile(`\[(?:ahead (\d+))?(?:, )?(?:behind (\d+))?\]`)

func GetStatus(dir string) Status {
	st := Status{Available: Available(), Files: []FileStatus{}}
	if !st.Available {
		return st
	}
	out, _, err := run(dir, 15*time.Second, "status", "--porcelain=v1", "-b", "-z", "-uall")
	if err != nil {
		return st
	}
	st.IsRepo = true
	parts := strings.Split(out, "\x00")
	for i := 0; i < len(parts); i++ {
		p := parts[i]
		if p == "" {
			continue
		}
		if strings.HasPrefix(p, "## ") {
			head := p[3:]
			if strings.HasPrefix(head, "No commits yet on ") {
				st.Branch = strings.TrimPrefix(head, "No commits yet on ")
				continue
			}
			if m := abRe.FindStringSubmatch(head); m != nil {
				st.Ahead, _ = strconv.Atoi(m[1])
				st.Behind, _ = strconv.Atoi(m[2])
				head = strings.TrimSpace(head[:strings.Index(head, "[")])
			}
			if i := strings.Index(head, "..."); i >= 0 {
				st.Branch, st.Upstream = head[:i], head[i+3:]
			} else {
				st.Branch = head
			}
			continue
		}
		if len(p) < 4 {
			continue
		}
		code := strings.TrimSpace(p[:2])
		st.Files = append(st.Files, FileStatus{Path: p[3:], Code: code})
		if p[0] == 'R' || p[0] == 'C' {
			i++ // skip the rename source
		}
	}
	if r, _, err := run(dir, 5*time.Second, "remote", "get-url", "origin"); err == nil {
		st.Remote = strings.TrimSpace(r)
	}
	if l, _, err := run(dir, 5*time.Second, "log", "-1", "--format=%s%x00%cI"); err == nil {
		if f := strings.SplitN(strings.TrimSpace(l), "\x00", 2); len(f) == 2 {
			st.LastCommit, st.LastTime = f[0], f[1]
		}
	}
	return st
}

// Diff returns a unified diff for paths (all pending changes when empty), including untracked files.
func Diff(dir string, paths []string) (string, error) {
	st := GetStatus(dir)
	if !st.IsRepo {
		return "", errors.New("not a git repository")
	}
	want := map[string]bool{}
	for _, p := range paths {
		want[p] = true
	}
	var b strings.Builder
	args := []string{"diff", "--no-color", "--no-ext-diff", "HEAD", "--"}
	if _, _, err := run(dir, 5*time.Second, "rev-parse", "--verify", "HEAD"); err != nil {
		args = []string{"diff", "--no-color", "--no-ext-diff", "--cached", "--"}
	}
	args = append(args, paths...)
	out, _, _ := run(dir, 30*time.Second, args...)
	b.WriteString(out)
	for _, f := range st.Files {
		if f.Code != "??" || (len(want) > 0 && !want[f.Path]) {
			continue
		}
		o, _, _ := run(dir, 10*time.Second, "diff", "--no-color", "--no-index", "--", os.DevNull, f.Path)
		b.WriteString(o)
	}
	return b.String(), nil
}

// Commit stages paths (or everything) and commits. Returns the short hash.
func Commit(dir string, paths []string, msg string) (string, error) {
	if strings.TrimSpace(msg) == "" {
		return "", errors.New("commit message is empty")
	}
	addArgs := []string{"add", "-A", "--"}
	if len(paths) == 0 {
		addArgs = append(addArgs, ".")
	} else {
		addArgs = append(addArgs, paths...)
	}
	if _, e, err := run(dir, 30*time.Second, addArgs...); err != nil {
		return "", fmt.Errorf("git add failed: %s", strings.TrimSpace(e))
	}
	commitArgs := []string{"commit", "-m", msg}
	if len(paths) > 0 {
		commitArgs = append(commitArgs, "--")
		commitArgs = append(commitArgs, paths...)
	}
	o, e, err := run(dir, 60*time.Second, commitArgs...)
	if err != nil {
		all := o + e
		switch {
		case strings.Contains(all, "nothing to commit"), strings.Contains(all, "no changes added"):
			return "", errors.New("nothing to commit: there are no pending changes")
		case strings.Contains(all, "Please tell me who you are"), strings.Contains(all, "user.email"):
			return "", errors.New("git doesn't know who you are yet. Run:\n  git config --global user.name \"Your Name\"\n  git config --global user.email \"you@example.com\"")
		}
		return "", fmt.Errorf("git commit failed: %s", strings.TrimSpace(all))
	}
	h, _, _ := run(dir, 5*time.Second, "rev-parse", "--short", "HEAD")
	return strings.TrimSpace(h), nil
}

type PushResult struct {
	OK     bool   `json:"ok"`
	Output string `json:"output"`
	Reason string `json:"reason"` // ssh | https | rejected | no-remote | other
	Help   string `json:"help"`
}

// Push pushes the current branch to origin and explains auth failures in plain language.
func Push(dir string) PushResult {
	st := GetStatus(dir)
	if st.Remote == "" {
		return PushResult{Reason: "no-remote", Help: "This site has no Git remote named \"origin\". Create a repository on GitHub/GitLab and run:\n  git remote add origin <repository-url>"}
	}
	args := []string{"push", "origin", "HEAD"}
	if st.Upstream == "" {
		args = []string{"push", "-u", "origin", "HEAD"}
	}
	o, e, err := run(dir, 2*time.Minute, args...)
	out := strings.TrimSpace(o + "\n" + e)
	if err == nil {
		return PushResult{OK: true, Output: out}
	}
	r := PushResult{Output: out, Reason: "other"}
	switch {
	case strings.Contains(out, "Permission denied (publickey") || strings.Contains(out, "Host key verification failed") || strings.Contains(out, "Could not read from remote repository") && strings.HasPrefix(st.Remote, "git@"):
		r.Reason = "ssh"
		r.Help = "Your SSH key was not accepted by the Git host.\n• Check that a key is loaded: ssh-add -l\n• Test the connection: ssh -T git@github.com\n• Add your public key (~/.ssh/id_ed25519.pub) in your Git host's SSH settings.\nAstroForge uses your system SSH agent and never stores keys."
	case strings.Contains(out, "could not read Username") || strings.Contains(out, "Authentication failed") || strings.Contains(out, "terminal prompts disabled") || strings.Contains(out, "403") || strings.Contains(out, "Invalid username or password"):
		r.Reason = "https"
		r.Help = "Git could not authenticate over HTTPS.\n• Sign in once from a terminal (git push) so your credential helper remembers you, or\n• Install Git Credential Manager, or\n• Use a Personal Access Token as the password.\nAstroForge relies on your OS credential store and never saves passwords."
	case strings.Contains(out, "[rejected]") || strings.Contains(out, "non-fast-forward") || strings.Contains(out, "fetch first"):
		r.Reason = "rejected"
		r.Help = "The remote has commits you don't have yet (someone else published). Pull first:\n  git pull --rebase\nthen publish again."
	case strings.Contains(out, "does not appear to be a git repository") || strings.Contains(out, "Repository not found"):
		r.Reason = "no-remote"
		r.Help = "The remote repository could not be found. Check the URL with: git remote -v"
	}
	return r
}
