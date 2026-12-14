import { defineConfig, Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// In `wails dev` the Vite server answers first; a 404 lets Wails hand /sitefile/* to the Go handler
// instead of Vite's SPA fallback returning index.html.
const passSiteFiles: Plugin = {
  name: 'astroforge-sitefile-passthrough',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      if (req.url?.startsWith('/sitefile/')) { res.statusCode = 404; res.end(); return; }
      next();
    });
  },
};

export default defineConfig({
  plugins: [react(), passSiteFiles],
})
