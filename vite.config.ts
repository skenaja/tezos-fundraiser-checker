/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { nodePolyfills } from 'vite-plugin-node-polyfills'

// Taquito (and its crypto deps) reach for Node globals/builtins that Vite does
// not provide in the browser. The polyfill plugin lives in the shared config so
// it applies to both the app build and the Vitest run (avoiding "works in app,
// fails in tests" Buffer/global drift).
export default defineConfig({
  // Relative base so the static build works whether hosted at a domain root or
  // under a subpath (e.g. GitHub Pages project sites). All asset URLs become
  // relative to index.html.
  base: './',
  plugins: [
    react(),
    nodePolyfills({
      globals: { Buffer: true, global: true, process: true },
      protocolImports: true,
    }),
  ],
  // Tezos amounts / crypto use BigInt literals — keep a modern target.
  build: { target: 'es2020' },
  optimizeDeps: {
    include: ['@taquito/taquito', '@taquito/signer', '@taquito/utils'],
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/setupTests.ts'],
  },
})
