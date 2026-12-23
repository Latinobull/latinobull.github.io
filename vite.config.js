import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // Relative asset paths, so the build works at the site root or under any sub-path.
  base: './',
  plugins: [react()],
  build: {
    // Keep the folder name the existing `npm run deploy` (gh-pages -d build) expects.
    outDir: 'build',
    emptyOutDir: true,
    chunkSizeWarningLimit: 1600,
  },
  server: { port: 5173, strictPort: false },
});
