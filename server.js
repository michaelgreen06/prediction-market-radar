import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { providers, topFive } from './markets.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const state = new Map(providers.map(p => [p.id, { id: p.id, name: p.name, unit: p.unit, color: p.color, description: p.description, source: p.source, status: p.requiresKey && !process.env.PREDICT_API_KEY ? 'needs_key' : 'loading', markets: [] }]));
const inFlight = new Set();
async function refresh(p) {
  if (inFlight.has(p.id) || (p.requiresKey && !process.env.PREDICT_API_KEY)) return;
  inFlight.add(p.id);
  try {
    const markets = topFive(await p.fetch());
    state.set(p.id, { ...state.get(p.id), markets, status: markets.length ? 'live' : 'empty', updatedAt: new Date().toISOString(), stale: false });
  } catch (error) {
    console.error(`[${p.id}] refresh failed:`, error?.message || String(error));
    const previous = state.get(p.id);
    state.set(p.id, { ...previous, status: previous.markets.length ? 'live' : 'unavailable', stale: previous.markets.length > 0 });
  } finally { inFlight.delete(p.id); }
}
const refreshAll = () => providers.forEach(p => { void refresh(p); });
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };
export function createServer() {
  return http.createServer(async (req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'GET') { res.writeHead(405).end(); return; }
    if (pathname === '/api/markets') {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ venues: providers.map(p => state.get(p.id)), fetchedAt: new Date().toISOString() }));
      return;
    }
    const filename = pathname === '/' ? 'index.html' : pathname.slice(1);
    if (!['index.html', 'app.js', 'style.css', 'events.css', 'sources.html', 'sources.css', 'favicon.svg'].includes(filename)) { res.writeHead(404).end('Not found'); return; }
    try {
      const body = await readFile(path.join(root, filename));
      res.setHeader('Content-Type', types[path.extname(filename)]);
      res.end(body);
    } catch { res.writeHead(404).end('Not found'); }
  });
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000);
  createServer().listen(port, '0.0.0.0', () => { console.log(`Market Radar at http://localhost:${port}`); refreshAll(); });
  setInterval(refreshAll, 10 * 60 * 1000).unref();
}
