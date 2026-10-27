import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';

// Dev-only: POST /__snap?name=x saves a rendered poster PNG to .snaps/ for design QA.
const snaps = (): Plugin => ({
  name: 'snaps',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use('/__snap', (req, res) => {
      const name = new URL(req.url ?? '', 'http://x').searchParams.get('name')?.replace(/[^\w-]/g, '') || 'snap';
      const chunks: Buffer[] = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        fs.mkdirSync('.snaps', { recursive: true });
        fs.writeFileSync(path.join('.snaps', `${name}.png`), Buffer.concat(chunks));
        res.end('ok');
      });
    });
  },
});

// Mode "eval" (port 5174): no hot reload, so long detection benchmarks survive code edits
// (reload the tab to pick up changes).
export default defineConfig(({ mode }) => ({
  plugins: [react(), snaps()],
  base: './',
  server: mode === 'eval' ? { hmr: false } : undefined,
}));
