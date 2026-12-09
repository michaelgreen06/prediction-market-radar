import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeKalshi, groupKalshi, normalizePolymarket, normalizePolymarketEvents, normalizeOpinion, reconcileOpinionGroup, normalizeHyperliquid, normalizePredict, aggregate, topFive, createCache } from '../markets.js';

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
test('Kalshi groups separate outcomes once by native event ticker, retaining outcome breakdown', () => {
  const raw = [
    { ticker: 'KXFED-DEC-NO', event_ticker: 'KXFED-DEC', title: 'No change', volume_24h_fp: '10', status: 'active' },
    { ticker: 'KXFED-DEC-25', event_ticker: 'KXFED-DEC', title: 'Cut 25 bps', volume_24h_fp: '20', status: 'active' },
    { ticker: 'KXFED-JAN-25', event_ticker: 'KXFED-JAN', title: 'Cut 25 bps', volume_24h_fp: '8', status: 'active' },
    { ticker: 'KXFED-DEC-ZERO', event_ticker: 'KXFED-DEC', title: 'Inactive', volume_24h_fp: '100', status: 'closed' },
  ];
  const groups = groupKalshi(raw);
  assert.equal(groups.length,2);
  assert.equal(groups[0].volume24h,30);
  assert.deepEqual(groups[0].outcomes.map(x=>x.title),['Cut 25 bps','No change']);
  assert.equal(groups[0].outcomeCount,2);
});
test('Polymarket uses event volume and includes all children without partial top-market sampling', () => {
  const groups = normalizePolymarketEvents([{ id:'evt', title:'Fed Decision in December?',slug:'fed-decision',volume24hr:30,markets:[
    {question:'No change',volume24hr:10,outcomePrices:'["0.4","0.6"]'},
    {question:'Cut 25 bps',volume24hr:20,outcomePrices:'["0.6","0.4"]'},
  ]}]);
  assert.equal(groups[0].volume24h,30);
  assert.equal(groups[0].outcomes.length,2);
  assert.equal(groups[0].outcomes[0].volume24h,20);
  assert.equal(groups[0].url,'https://polymarket.com/event/fed-decision');
  const mismatch=normalizePolymarketEvents([{id:'x',title:'Event',slug:'event',volume24hr:5,markets:[{question:'A',volume24hr:7}]}]);
  assert.equal(mismatch[0].volume24h,7);
  assert.equal(mismatch[0].reportedVolume24h,5);
});

test('Opinion handles active parent markets and numeric string volumes', () => {
  const [m] = normalizeOpinion([{ marketId: 12, marketTitle: 'Fed rate?', slug: 'fed-rate', volume24h: '100.5', statusEnum: 'Activated' }]);
  assert.equal(m.volume24h, 100.5);
  assert.equal(m.probability, null);
});
test('Opinion recomputes a categorical total from complete child volumes instead of double counting parent', () => {
  const group = { volume24h: 200, outcomeCount: 2, outcomes: [{ title:'A',volume24h:40 },{ title:'B',volume24h:60 }] };
  reconcileOpinionGroup(group);
  assert.equal(group.volume24h,100);
  assert.equal(group.reportedVolume24h,200);
  assert.equal(group.aggregationMethod,'sum_of_child_markets');
  const incomplete = { volume24h:200,outcomeCount:2,outcomes:[{volume24h:40}] };
  reconcileOpinionGroup(incomplete);
  assert.equal(incomplete.breakdownStatus,'partial');
  assert.equal(incomplete.volume24h,200);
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
  assert.deepEqual(rows[0].outcomes.map(x=>x.volume24h),[100,100]);
  assert.equal(rows[0].outcomeCount,2);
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
