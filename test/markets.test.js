import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeKalshi, normalizePolymarket, normalizeOpinion, normalizeManifold, normalizePredict, aggregate, topFive, createCache } from '../markets.js';

test('topFive sorts numeric 24-hour volume, excludes invalid and closed markets', () => {
  const rows = [8, 2, 7, 1, 9, 4, 6].map(n => ({ title: `M${n}`, volume24h: String(n), status: 'open' }));
  rows.push({ title: 'closed', volume24h: 999, status: 'closed' });
  rows.push({ title: 'nan', volume24h: 'oops', status: 'open' });
  assert.deepEqual(topFive(rows).map(x => x.title), ['M9','M8','M7','M6','M4']);
});
test('Kalshi uses contract count and dollar price, never labels count as USD', () => {
  const [m] = normalizeKalshi([{ ticker: 'KXNBAGAME-26DEC08SASMEM-MEM', event_ticker: 'KXNBAGAME-26DEC08SASMEM', title: 'Question?', volume_24h_fp: '120.50', yes_bid_dollars: '0.4200', status: 'active' }]);
  assert.equal(m.volume24h, 120.5);
  assert.equal(m.unit, 'contracts');
  assert.equal(m.probability, 42);
  assert.equal(m.url, 'https://kalshi.com/markets/KXNBAGAME/market/KXNBAGAME-26DEC08SASMEM');
});
test('Polymarket parses outcome probability and USD volume', () => {
  const [m] = normalizePolymarket([{ question: 'Will it?', slug: 'will-it', volume24hr: 300, outcomePrices: '["0.23","0.77"]', active: true, closed: false }]);
  assert.equal(m.probability, 23);
  assert.equal(m.unit, 'USD');
});
test('Opinion handles active parent markets and numeric string volumes', () => {
  const [m] = normalizeOpinion([{ marketId: 12, marketTitle: 'Fed rate?', slug: 'fed-rate', volume24h: '100.5', statusEnum: 'Activated' }]);
  assert.equal(m.volume24h, 100.5);
  assert.equal(m.probability, null);
});
test('Manifold keeps MANA distinct from USD and excludes resolved markets', () => {
  const rows = normalizeManifold([{ question: 'A', volume24Hours: 10, token: 'MANA', isResolved: false, url: 'https://manifold.markets/a/b' }, { question: 'B', volume24Hours: 20, isResolved: true }]);
  assert.equal(rows.length, 1); assert.equal(rows[0].unit, 'MANA');
});
test('Predict normalizes the documented volume field', () => {
  const [m] = normalizePredict([{ id: 'abc', title: 'Question?', volume24hUsd: '22', status: 'OPEN' }]);
  assert.equal(m.volume24h, 22); assert.equal(m.unit, 'USD');
});
test('aggregate isolates provider failures and clearly marks missing credentials', async () => {
  const providers = [
    { id: 'ok', name: 'OK', unit: 'USD', fetch: async () => [{ title: 'A', volume24h: 3, status: 'open' }] },
    { id: 'fail', name: 'Fail', unit: 'USD', fetch: async () => { throw new Error('secret credential'); } },
    { id: 'key', name: 'Key', unit: 'USD', requiresKey: true, fetch: async () => [] },
  ];
  const data = await aggregate(providers, {});
  assert.equal(data.venues.length, 3);
  assert.equal(data.venues[0].markets.length, 1);
  assert.equal(data.venues[1].status, 'unavailable');
  assert.equal(JSON.stringify(data).includes('secret credential'), false);
  assert.equal(data.venues[2].status, 'needs_key');
});
test('cache coalesces refreshes and retains last good snapshot on failure', async () => {
  let calls = 0;
  const cache = createCache(async () => { calls++; if (calls > 1) throw Error('offline'); return { venues: [1] }; }, 10);
  const [a,b] = await Promise.all([cache.get(), cache.get()]);
  assert.equal(calls, 1); assert.deepEqual(a,b);
  await new Promise(resolve => setTimeout(resolve, 15));
  const stale = await cache.get();
  assert.equal(stale.stale, true); assert.equal(stale.venues.length, 1);
});
