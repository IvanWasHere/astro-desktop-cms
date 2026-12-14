package main

import (
	"astroforge/internal/proc"
)

func (a *App) StartDevServer(id string) error {
	c, err := a.load(id)
	if err != nil {
		return err
	}
	return a.procs.StartDev(id, c.root, c.site.DevPort)
}

func (a *App) StopDevServer(id string) { a.procs.Stop(id) }

func (a *App) DevServerInfo(id string) proc.Info { return a.procs.Info(id) }

func (a *App) DevServerLogs(id string) []string { return a.procs.Logs(id) }

func (a *App) InstallDependencies(id string) error {
	c, err := a.load(id)
	if err != nil {
		return err
	}
	return a.procs.Install(id, c.root, c.info.PackageManager)
}

// RunAstroSync regenerates Astro's types and collection JSON schemas.
func (a *App) RunAstroSync(id string) (string, error) {
	c, err := a.load(id)
	if err != nil {
		return "", err
	}
	return proc.RunAstro(c.root, "sync")
}
