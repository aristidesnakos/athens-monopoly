import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

/**
 * The real city.json is produced on the geodata branch and lands in public/data when the
 * branches merge. Until then `npm run data:pull` copies it into .cache/geodata and this
 * plugin serves it at /data/city.json in dev.
 */
function geodataCache(): Plugin {
  const cached = path.resolve(process.cwd(), '.cache/geodata/city.json');
  const real = path.resolve(process.cwd(), 'public/data/city.json');
  return {
    name: 'geodata-cache',
    configureServer(server) {
      server.middlewares.use('/data/city.json', (_req, res, next) => {
        if (fs.existsSync(real) || !fs.existsSync(cached)) return next();
        res.setHeader('content-type', 'application/json');
        fs.createReadStream(cached).pipe(res);
      });
      const boardCache = path.resolve(process.cwd(), '.cache/content/board.json');
      server.middlewares.use('/content/board.json', (_req, res, next) => {
        if (fs.existsSync(path.resolve(process.cwd(), 'content/board.json')) || !fs.existsSync(boardCache)) return next();
        res.setHeader('content-type', 'application/json');
        fs.createReadStream(boardCache).pipe(res);
      });
    },
  };
}

export default defineConfig({
  plugins: [geodataCache()],
  server: { port: 5173, host: '127.0.0.1' },
  preview: { port: 4173, host: '127.0.0.1' },
  build: { target: 'es2022' },
  test: { include: ['tests/unit/**/*.test.ts', 'tests/game/**/*.test.ts'], testTimeout: 600_000, environment: 'node' },
});
