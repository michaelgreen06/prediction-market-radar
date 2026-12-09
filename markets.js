const TIMEOUT = 14000;
const n = value => Number(value);
const probability = value => Number.isFinite(n(value)) && n(value) >= 0 && n(value) <= 1 ? Math.round(n(value) * 100) : null;
const row = (title, volume24h, unit, url, p = null) => ({ title: String(title || 'Untitled market'), volume24h: n(volume24h), unit, url, probability: p, status: 'open' });
const safeSlug = s => encodeURIComponent(String(s ?? ''));
export const topFive = rows => rows.filter(m => m.status === 'open' && Number.isFinite(n(m.volume24h)) && n(m.volume24h) > 0)
  .sort((a, b) => n(b.volume24h) - n(a.volume24h)).slice(0, 5);
export const normalizeKalshi = rows => rows.filter(x => x.status === 'active' || x.status === 'open').map(x => {
  const event = x.event_ticker || String(x.ticker || '').replace(/-[^-]+$/, '');
  const series = String(event).split('-')[0];
  return row(x.title, x.volume_24h_fp ?? x.volume_24h ?? 0, 'contracts', `https://kalshi.com/markets/${safeSlug(series)}/market/${safeSlug(event)}`, probability(x.yes_bid_dollars || x.last_price_dollars));
});
export const normalizePolymarket = rows => rows.filter(x => x.active !== false && x.closed !== true).map(x => {
  let prices; try { prices = typeof x.outcomePrices === 'string' ? JSON.parse(x.outcomePrices) : x.outcomePrices; } catch { prices = []; }
  return row(x.question, x.volume24hr, 'USD', `https://polymarket.com/event/${safeSlug(x.events?.[0]?.slug || x.slug)}`, probability(prices?.[0]));
});
export const normalizeOpinion = rows => rows.filter(x => x.statusEnum === 'Activated' || x.status === 2).map(x => row(x.marketTitle, x.volume24h, 'USD', `https://app.opinion.trade/detail?topicId=${safeSlug(x.marketId)}`));
const descriptors = text => Object.fromEntries(String(text || '').split('|').map(piece => { const i = piece.indexOf(':'); return i < 0 ? [piece, ''] : [piece.slice(0, i).trim(), piece.slice(i + 1).trim()]; }));
function outcomeTitle(record, group = false) {
  const d = descriptors(record.description);
  if (d.participantA && d.participantB) return `${d.participantA} vs ${d.participantB}${d.competition ? ` · ${d.competition}` : ''}`;
  if (d.competition) return `${d.competition}${group ? ' winner' : ''}${d.season ? ` · ${d.season}` : ''}`;
  if (d.participant) return `${d.participant} wins`;
  if (d.target && d.perp) return `${d.perp} touches ${d.target}${d.time ? ` by ${d.time}` : ''}`;
  if (d.threshold && d.perp) return `${d.perp} crosses ${d.threshold}${d.time ? ` by ${d.time}` : ''}`;
  if (d.underlying && d.targetPrice) return `${d.underlying} reaches ${d.targetPrice}${d.expiry ? ` by ${d.expiry}` : ''}`;
  return record.name && !record.name.startsWith('template:') ? record.name : (record.description || 'Outcome market');
}
export function normalizeHyperliquid(meta, contexts) {
  const ctx = new Map(contexts.map(x => [x.coin, x]));
  const volume = id => [0, 1].reduce((sum, side) => sum + (Number(ctx.get(`#${id}${side}`)?.dayNtlVlm) || 0), 0);
  const outcomes = new Map((meta.outcomes || []).map(o => [o.outcome, o]));
  const grouped = new Set();
  const questions = (meta.questions || []).map(q => {
    for (const id of [q.fallbackOutcome, ...(q.namedOutcomes || [])]) grouped.add(id);
    return row(outcomeTitle(q, true), (q.namedOutcomes || []).reduce((sum, id) => sum + volume(id), 0), 'USDC', 'https://app.hyperliquid.xyz/outcomes');
  });
  const singles = [...outcomes.values()].filter(o => !grouped.has(o.outcome) && !/fallback/i.test(o.name || '')).map(o => row(outcomeTitle(o), volume(o.outcome), 'USDC', 'https://app.hyperliquid.xyz/outcomes'));
  return topFive([...questions, ...singles]);
}
export const normalizePredict = rows => rows.filter(x => !x.status || String(x.status).toLowerCase() === 'open' || String(x.status).toLowerCase() === 'active').map(x => row(x.title || x.question, x.volume24hUsd, 'USD', `https://predict.fun/market/${safeSlug(x.slug || x.id)}`, probability(x.yesPrice)));

async function json(url, options = {}) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(TIMEOUT), headers: { accept: 'application/json', ...(options.headers || {}) } });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}
async function kalshi() {
  let best = []; let cursor = ''; let pages = 0;
  do {
    const params = new URLSearchParams({ status: 'open', mve_filter: 'exclude', limit: '1000' });
    if (cursor) params.set('cursor', cursor);
    let data;
    for (let attempt = 0; attempt < 6; attempt++) {
      try { data = await json(`https://external-api.kalshi.com/trade-api/v2/markets?${params}`); break; }
      catch (error) {
        if (!String(error.message).includes('429') || attempt === 5) throw error;
        await new Promise(resolve => setTimeout(resolve, 5000 * (attempt + 1)));
      }
    }
    best = topFive([...best, ...normalizeKalshi(data.markets || [])]);
    cursor = data.cursor || '';
    if (++pages > 300) throw new Error('Kalshi pagination exceeded safety limit');
    if (cursor) await new Promise(resolve => setTimeout(resolve, 550));
  } while (cursor);
  return best;
}
async function polymarket() {
  const data = await json('https://gamma-api.polymarket.com/markets?active=true&closed=false&order=volume24hr&ascending=false&limit=50');
  return topFive(normalizePolymarket(data));
}
async function opinion() {
  const data = await json('https://openapi.opinion.trade/openapi/market?status=activated&marketType=2&sortBy=5&limit=50', { headers: process.env.OPINION_API_KEY ? { apikey: process.env.OPINION_API_KEY } : {} });
  if (data.errno !== 0) throw new Error('Opinion API error');
  return topFive(normalizeOpinion(data.result?.list || []));
}
async function hyperliquid() {
  const info = type => json('https://api.hyperliquid.xyz/info', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type }) });
  const [meta, spot] = await Promise.all([info('outcomeMeta'), info('spotMetaAndAssetCtxs')]);
  if (!Array.isArray(meta.outcomes) || !Array.isArray(spot[1])) throw new Error('Invalid outcome metadata');
  return normalizeHyperliquid(meta, spot[1]);
}
async function predict() {
  const data = await json('https://api.predict.fun/v1/markets?status=open&sort=VOLUME_24H_DESC&limit=50', { headers: { 'x-api-key': process.env.PREDICT_API_KEY } });
  return topFive(normalizePredict(data.data?.markets || data.markets || data.data || []));
}
export const providers = [
  { id: 'kalshi', name: 'Kalshi', unit: 'contracts', color: '#22c997', fetch: kalshi, description: '24h contracts traded · excludes parlays', source: 'https://docs.kalshi.com/api-reference/market/get-markets' },
  { id: 'polymarket', name: 'Polymarket', unit: 'USD', color: '#5c95ff', fetch: polymarket, description: '24h platform-reported volume · international', source: 'https://docs.polymarket.com/api-reference/markets/list-markets' },
  { id: 'predict', name: 'Predict.fun', unit: 'USD', color: '#dba5ff', fetch: predict, requiresKey: true, description: '24h platform-reported USD volume', source: 'https://dev.predict.fun/api/markets/get-markets' },
  { id: 'opinion', name: 'OPINION', unit: 'USD', color: '#ffb17a', fetch: opinion, description: '24h platform-reported volume', source: 'https://docs.opinion.trade/developer-guide/opinion-open-api/overview' },
  { id: 'hyperliquid', name: 'Hyperliquid Outcomes', unit: 'USDC', color: '#f0cf78', fetch: hyperliquid, description: '24h both-side USDC notional · questions grouped', source: 'https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint' },
];
export async function aggregate(list = providers, env = process.env) {
  const venues = await Promise.all(list.map(async p => {
    const base = { id: p.id, name: p.name, unit: p.unit, color: p.color, description: p.description, source: p.source };
    if (p.requiresKey && !env.PREDICT_API_KEY) return { ...base, status: 'needs_key', markets: [] };
    try { const markets = topFive(await p.fetch()); return { ...base, status: markets.length ? 'live' : 'empty', markets, updatedAt: new Date().toISOString() }; }
    catch { return { ...base, status: 'unavailable', markets: [] }; }
  }));
  return { venues, fetchedAt: new Date().toISOString() };
}
export function createCache(load, ttl = 600000) {
  let data, expires = 0, pending;
  return { async get() {
    if (data && Date.now() < expires) return data;
    if (!pending) pending = load().then(value => { data = value; expires = Date.now() + ttl; return data; }).finally(() => { pending = null; });
    try { return await pending; } catch (error) { if (data) return { ...data, stale: true }; throw error; }
  } };
}
