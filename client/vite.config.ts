import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const apiPort = process.env.PORT || 3000;

export default defineConfig({
  root: here,
  plugins: [react(), tailwindcss()],
  build: { outDir: path.join(here, 'dist'), emptyOutDir: true },
  server: {
    port: 5173,
    fs: { allow: [path.join(here, '..')] },
    proxy: { '/socket.io': { target: `http://localhost:${apiPort}`, ws: true } },
  },
});
