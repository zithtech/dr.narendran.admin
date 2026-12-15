/// <reference types="vitest/config" />
import { readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, URL } from 'node:url';

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { createLogger, defineConfig, type Plugin } from 'vite';

/** Backend dev server pointing to dr.narendran.adminbackend on port 5000 */
const API_DEV_TARGET = 'http://localhost:5000';

// Custom logger to filter benign WebSocket proxy socket teardowns (EPIPE/ECONNRESET)
const customLogger = createLogger();
const originalLoggerError = customLogger.error.bind(customLogger);
customLogger.error = (msg, options) => {
  if (
    typeof msg === 'string' &&
    (msg.includes('ws proxy error') ||
      msg.includes('ws proxy socket error') ||
      msg.includes('write EPIPE') ||
      msg.includes('ECONNRESET'))
  ) {
    return;
  }
  originalLoggerError(msg, options);
};

/**
 * Keeps source maps out of the deployed bundle. `build.sourcemap: 'hidden'`
 * writes the .map files without the sourceMappingURL comment, but the files
 * would still be uploaded with dist/ and downloadable by URL. This deletes them
 * after the build. Set KEEP_SOURCEMAPS=true for a build that uploads them to an
 * error tracker, and delete them from dist/ after the upload, before deploying.
 */
function stripSourceMaps(): Plugin {
  let outDir = 'dist';
  return {
    name: 'strip-source-maps',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      if (process.env.KEEP_SOURCEMAPS === 'true') return;
      const walk = (dir: string): void => {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
          const full = join(dir, entry.name);
          if (entry.isDirectory()) walk(full);
          else if (entry.name.endsWith('.map')) rmSync(full);
        }
      };
      walk(outDir);
    },
  };
}

/**
 * Fails `vite build` when VITE_API_BASE_URL is missing, instead of shipping a
 * bundle that silently calls localhost. Production builds also refuse a
 * localhost API. Same rule as src/shared/config/env.ts, enforced at build time.
 */
function requireApiBaseUrl(): Plugin {
  return {
    name: 'require-api-base-url',
    apply: 'build',
    configResolved(config) {
      const url = (config.env['VITE_API_BASE_URL'] as string | undefined)?.trim();
      if (!url) {
        throw new Error(
          'VITE_API_BASE_URL is not set. Set it in the build environment or .env.' + config.mode + '.',
        );
      }
      if (config.mode === 'production' && /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(url)) {
        throw new Error(`VITE_API_BASE_URL points at ${url} in a production build.`);
      }
    },
  };
}

export default defineConfig({
  customLogger,
  plugins: [
    requireApiBaseUrl(),
    stripSourceMaps(),
    react(),
    // Tailwind v4 runs as a Vite plugin. There is no tailwind.config.js and no
    // PostCSS chain any more - theme tokens live in src/styles/index.css
    // under `@theme`.
    tailwindcss(),
  ],

  resolve: {
    alias: {
      // Mirrors `paths` in tsconfig.app.json. Both are needed: tsc uses its
      // copy to resolve types, Vite uses this one to resolve the bundle.
      // `fileURLToPath` rather than a bare string so this works on Windows,
      // where a raw path would produce backslashes Rollup cannot match.
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },

  server: {
    port: 5173,
    // Proxy instead of CORS. The backend's CORS_ORIGINS allowlist is empty, so
    // `origin: false` rejects every browser origin. Routing /api through the
    // dev server makes requests same-origin - no preflight, and no change
    // required in backend/.env to develop locally.
    //
    // Production does NOT use this path: there the app calls
    // VITE_API_BASE_URL directly and the real origin must be added to
    // CORS_ORIGINS on the backend. See README.
    proxy: {
      '/api': {
        target: API_DEV_TARGET,
        changeOrigin: true,
      },
      '/uploads': {
        target: API_DEV_TARGET,
        changeOrigin: true,
      },
      '/socket.io': {
        target: API_DEV_TARGET,
        ws: true,
        changeOrigin: true,
        rewriteWsOrigin: true,
        configure: (proxy) => {
          proxy.on('error', (err: any) => {
            // Ignore normal WebSocket teardowns / broken pipe when client or server closes connection
            if (err?.code === 'EPIPE' || err?.code === 'ECONNRESET') {
              return;
            }
            console.warn('[vite] ws proxy error:', err?.message || err);
          });
          proxy.on('proxyReqWs', (_proxyReq, _req, socket) => {
            socket.on('error', (err: any) => {
              if (err?.code === 'EPIPE' || err?.code === 'ECONNRESET') {
                return;
              }
              console.warn('[vite] ws proxy socket error:', err?.message || err);
            });
          });
        },
      },
    },
  },

  build: {
    // 'hidden': maps are generated (for an error tracker) but the bundle does
    // not reference them, and stripSourceMaps() deletes them from dist/ so the
    // original source is never deployed. See KEEP_SOURCEMAPS above.
    sourcemap: 'hidden',
  },

  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      // Config and entrypoints have no branches worth covering; excluding them
      // keeps the percentage honest instead of flattering.
      exclude: [
        '**/*.config.*',
        '**/src/main.tsx',
        '**/src/test/**',
        '**/*.d.ts',
        '**/dist/**',
        '**/node_modules/**',
      ],
    },
  },
});
