import { defineConfig } from 'vite';

import { execSync } from 'node:child_process';

// Which build this is (bug reports say): the commit, and when it was built.
let commit = 'unknown';
try {
  commit = execSync('git rev-parse --short HEAD').toString().trim();
} catch {
  // not a git checkout
}

export default defineConfig({
  define: {
    __BUILD__: JSON.stringify(`${commit} ${new Date().toISOString().slice(0, 16)}Z`),
  },
  build: {
    // three.js alone is ~500 kB minified; that's expected for this project.
    chunkSizeWarningLimit: 800,
  },
});
