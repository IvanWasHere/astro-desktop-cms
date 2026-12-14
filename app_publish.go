package main

import (
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"path"
	"strings"
	"time"

	"astroforge/internal/gitsvc"
	"astroforge/internal/proc"
)

func (a *App) GitStatus(id string) (gitsvc.Status, error) {
	c, err := a.load(id)
	if err != nil {
		return gitsvc.Status{}, err
	}
	return gitsvc.GetStatus(c.root), nil
}

func (a *App) GitDiff(id string, paths []string) (string, error) {
	c, err := a.load(id)
	if err != nil {
		return "", err
	}
	return gitsvc.Diff(c.root, paths)
}

func (a *App) InitGit(id string) error {
	c, err := a.load(id)
	if err != nil {
		return err
	}
	_, err = proc.RunGit(c.root, "init")
	return err
}

// SuggestCommitMessage builds a conventional message from the files being published.
func (a *App) SuggestCommitMessage(id string, paths []string, action string) string {
	if len(paths) == 0 {
		if st, err := a.GitStatus(id); err == nil {
			for _, f := range st.Files {
				paths = append(paths, f.Path)
			}
		}
	}
	var content, mediaFiles, other []string
	for _, p := range paths {
		switch {
		case strings.HasPrefix(p, "src/content/") || strings.HasSuffix(p, ".md") || strings.HasSuffix(p, ".mdx"):
			content = append(content, strings.TrimSuffix(path.Base(p), path.Ext(p)))
		case strings.HasPrefix(p, "public/") || strings.HasPrefix(p, "src/assets/"):
			mediaFiles = append(mediaFiles, path.Base(p))
		default:
			other = append(other, path.Base(p))
		}
	}
	verb := "update"
	if action == "publish" {
		verb = "publish"
	}
	switch {
	case len(content) == 1 && len(mediaFiles) == 0 && len(other) == 0:
		return fmt.Sprintf("content: %s %s", verb, content[0])
	case len(content) == 0 && len(mediaFiles) == 1 && len(other) == 0:
		return "media: add " + mediaFiles[0]
	case len(content) == 0 && len(mediaFiles) > 1 && len(other) == 0:
		return fmt.Sprintf("media: add %d files", len(mediaFiles))
	case len(content) > 0 && len(other) == 0:
		msg := fmt.Sprintf("content: %s %d entries", verb, len(content))
		if len(content) == 1 {
			msg = fmt.Sprintf("content: %s %s", verb, content[0])
		}
		if len(mediaFiles) > 0 {
			msg += fmt.Sprintf(" (+%d media)", len(mediaFiles))
		}
		return msg
	case len(paths) == 0:
		return "chore: publish site"
	}
	if len(paths) == 1 {
		return "site: update " + path.Base(paths[0])
	}
	return fmt.Sprintf("site: update %d files", len(paths))
}

func (a *App) PublishCommit(id string, paths []string, message string) (string, error) {
	c, err := a.load(id)
	if err != nil {
		return "", err
	}
	return gitsvc.Commit(c.root, paths, message)
}

func (a *App) PublishPush(id string) (gitsvc.PushResult, error) {
	c, err := a.load(id)
	if err != nil {
		return gitsvc.PushResult{}, err
	}
	r := gitsvc.Push(c.root)
	if r.OK {
		s := c.site
		s.LastPublished = time.Now().Format(time.RFC3339)
		a.reg.Update(s)
	}
	return r, nil
}

// PublishDeploy fires the configured deploy hook (fire-and-forget; build status isn't polled).
func (a *App) PublishDeploy(id string) (string, error) {
	c, err := a.load(id)
	if err != nil {
		return "", err
	}
	hook := strings.TrimSpace(c.site.DeployHook)
	if hook == "" {
		return "", errors.New("no deploy hook configured")
	}
	u, err := url.Parse(hook)
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") {
		return "", errors.New("deploy hook must be an http(s) URL")
	}
	client := &http.Client{Timeout: 20 * time.Second}
	resp, err := client.Post(hook, "application/json", strings.NewReader("{}"))
	if err != nil {
		return "", fmt.Errorf("could not reach the deploy hook: %w", err)
	}
	resp.Body.Close()
	if resp.StatusCode >= 300 {
		return "", fmt.Errorf("deploy hook answered %s", resp.Status)
	}
	return resp.Status, nil
}
