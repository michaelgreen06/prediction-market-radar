import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeKalshi, normalizePolymarket, normalizeOpinion, normalizeHyperliquid, normalizePredict, aggregate, topFive, createCache } from '../markets.js';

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
test('Hyperliquid groups question legs, excludes fallback and uses both sides of USD notional', () => {
  const meta = { outcomes: [
    { outcome: 100, name: 'template:fallback', description: 'other' },
    { outcome: 101, name: 'template:sportsTournamentParticipant', description: 'participant:Arsenal' },
    { outcome: 102, name: 'template:sportsTournamentParticipant', description: 'participant:Chelsea' },
    { outcome: 103, name: 'template:sportsContestWinner', description: 'competition:NBA|participantA:Boston|participantB:Denver|scheduledStart:20261212-2200' },
  ], questions: [{ question: 7, name: 'template:sportsTournamentWinner', description: 'competition:Premier League|season:2026/2027', fallbackOutcome: 100, namedOutcomes: [101,102] }] };
  const ctx = [
    { coin:'#1000',dayNtlVlm:'5000' },{ coin:'#1001',dayNtlVlm:'5000' },
    { coin:'#1010',dayNtlVlm:'20' },{ coin:'#1011',dayNtlVlm:'80' },
    { coin:'#1020',dayNtlVlm:'30' },{ coin:'#1021',dayNtlVlm:'70' },
    { coin:'#1030',dayNtlVlm:'45' },{ coin:'#1031',dayNtlVlm:'55' },
  ];
  const rows = normalizeHyperliquid(meta,ctx);
  assert.equal(rows.length,2);
  assert.equal(rows[0].volume24h,200);
  assert.match(rows[0].title,/Premier League/);
  assert.equal(rows[0].unit,'USDC');
  assert.equal(rows[0].probability,null);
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
