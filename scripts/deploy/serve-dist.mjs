// Serves dist/ applying the headers from vercel.json (and gzip), to test CSP/caching locally.
// Usage: node scripts/deploy/serve-dist.mjs [port]
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';
const port = Number(process.argv[2] || 5173), root = path.resolve('dist');
const rules = JSON.parse(fs.readFileSync('vercel.json', 'utf8')).headers.map(r => ({ re: new RegExp('^' + r.source + '$'), h: r.headers }));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.svg': 'image/svg+xml' };
http.createServer((req, res) => {
  let u = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (u.endsWith('/')) u += 'index.html';
  const f = path.join(root, u);
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('not found'); }
  const ext = path.extname(f), h = { 'content-type': types[ext] || 'application/octet-stream' };
  for (const r of rules) if (r.re.test(u)) for (const x of r.h) h[x.key.toLowerCase()] = x.value;
  let body = fs.readFileSync(f);
  if (/gzip/.test(req.headers['accept-encoding'] || '') && ['.html', '.js', '.css', '.json', '.svg'].includes(ext)) { body = zlib.gzipSync(body); h['content-encoding'] = 'gzip'; }
  res.writeHead(200, h); res.end(body);
}).listen(port, '127.0.0.1', () => console.log('serving dist on', port));
