import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

// Relative base: the build works from any sub-path (GitHub Pages, a local folder server…).
export default defineConfig({
  base: './',
  plugins: [preact()],
  build: { target: 'es2020', assetsInlineLimit: 0 },
});
