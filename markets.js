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
  return { ...row(x.title, x.volume_24h_fp ?? x.volume_24h ?? 0, 'contracts', `https://kalshi.com/markets/${safeSlug(series)}/market/${safeSlug(event)}`, probability(x.yes_bid_dollars || x.last_price_dollars)), id: x.ticker, eventId: event };
});
export function groupKalshi(raw) {
  const groups = new Map();
  for (const outcome of normalizeKalshi(raw)) {
    if (!(outcome.volume24h > 0)) continue;
    const key = outcome.eventId;
    if (!groups.has(key)) groups.set(key, { ...row(key, 0, 'contracts', outcome.url), id: key, outcomes: [], outcomeCount: 0, grouping: 'event' });
    const group = groups.get(key);
    group.volume24h += outcome.volume24h;
    group.outcomes.push(outcome);
    group.outcomeCount++;
  }
  return [...groups.values()].map(g => ({ ...g, outcomes: g.outcomes.sort((a,b) => b.volume24h-a.volume24h) })).sort((a,b) => b.volume24h-a.volume24h);
}
export const normalizePolymarket = rows => rows.filter(x => x.active !== false && x.closed !== true).map(x => {
  let prices; try { prices = typeof x.outcomePrices === 'string' ? JSON.parse(x.outcomePrices) : x.outcomePrices; } catch { prices = []; }
  return row(x.question, x.volume24hr, 'USD', `https://polymarket.com/event/${safeSlug(x.events?.[0]?.slug || x.slug)}`, probability(prices?.[0]));
});
export function normalizePolymarketEvents(events) {
  return topFive(events.map(event => {
    const url = `https://polymarket.com/event/${safeSlug(event.slug)}`;
    const outcomes = (event.markets || []).map(m => {
      let prices; try { prices = typeof m.outcomePrices === 'string' ? JSON.parse(m.outcomePrices) : m.outcomePrices; } catch { prices = []; }
      return row(m.groupItemTitle || m.question, m.volume24hr ?? 0, 'USD', url, probability(prices?.[0]));
    }).filter(x => Number.isFinite(x.volume24h) && x.volume24h > 0).sort((a,b) => b.volume24h-a.volume24h);
    const total = outcomes.reduce((sum,x) => sum + x.volume24h, 0);
    return { ...row(event.title, total || event.volume24hr, 'USD', url), id: event.id, grouping: 'event', outcomes, outcomeCount: outcomes.length, reportedVolume24h: n(event.volume24hr), aggregationMethod: outcomes.length ? 'sum_of_markets' : 'reported_event_total' };
  }));
}

export const normalizeOpinion = rows => rows.filter(x => x.statusEnum === 'Activated' || x.status === 2).map(x => {
  const url = `https://app.opinion.trade/detail?topicId=${safeSlug(x.marketId)}`;
  const outcomes = (x.childMarkets || []).filter(c => c.volume24h != null).map(c => row(c.marketTitle, c.volume24h, 'USD', url)).sort((a,b) => b.volume24h-a.volume24h);
  return { ...row(x.marketTitle, x.volume24h, 'USD', url), id: x.marketId, grouping: x.childMarkets?.length ? 'event' : 'market', outcomes, outcomeCount: x.childMarkets?.length || 0 };
});

export function reconcileOpinionGroup(group) {
  group.outcomes.sort((a,b) => b.volume24h-a.volume24h);
  if (group.outcomeCount && group.outcomes.length === group.outcomeCount) {
    group.reportedVolume24h = group.volume24h;
    group.volume24h = group.outcomes.reduce((sum,x) => sum + x.volume24h, 0);
    group.aggregationMethod = 'sum_of_child_markets';
  } else if (group.outcomeCount) group.breakdownStatus = 'partial';
  return group;
}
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
    const legs = (q.namedOutcomes || []).map(id => row(outcomeTitle(outcomes.get(id) || { name: String(id) }), volume(id), 'USDC', 'https://app.hyperliquid.xyz/outcomes')).sort((a,b) => b.volume24h-a.volume24h);
    return { ...row(outcomeTitle(q, true), legs.reduce((sum, leg) => sum + leg.volume24h, 0), 'USDC', 'https://app.hyperliquid.xyz/outcomes'), id: q.question, grouping: 'question', outcomes: legs, outcomeCount: legs.length };
  });
  const singles = [...outcomes.values()].filter(o => !grouped.has(o.outcome) && !/fallback/i.test(o.name || '')).map(o => ({
    ...row(outcomeTitle(o), volume(o.outcome), 'USDC', 'https://app.hyperliquid.xyz/outcomes'), id: o.outcome, grouping: 'binary',
    outcomes: [0,1].map(side => row(o.sideSpecs?.[side]?.name?.replace('template:', '') || (side ? 'No' : 'Yes'), Number(ctx.get(`#${o.outcome}${side}`)?.dayNtlVlm) || 0, 'USDC', 'https://app.hyperliquid.xyz/outcomes')),
    outcomeCount: 2,
  }));
  return topFive([...questions, ...singles]);
}
export const normalizePredict = rows => rows.filter(x => !x.status || String(x.status).toLowerCase() === 'open' || String(x.status).toLowerCase() === 'active').map(x => row(x.title || x.question, x.volume24hUsd, 'USD', `https://predict.fun/market/${safeSlug(x.slug || x.id)}`, probability(x.yesPrice)));

async function json(url, options = {}) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(TIMEOUT), headers: { accept: 'application/json', ...(options.headers || {}) } });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}
async function kalshi() {
  const groups = new Map(); let cursor = ''; let pages = 0;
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
    for (const outcome of normalizeKalshi(data.markets || [])) {
      if (!(outcome.volume24h > 0)) continue;
      if (!groups.has(outcome.eventId)) groups.set(outcome.eventId, { ...row(outcome.eventId, 0, 'contracts', outcome.url), id: outcome.eventId, grouping: 'event', outcomes: [], outcomeCount: 0 });
      const group = groups.get(outcome.eventId);
      group.volume24h += outcome.volume24h;
      group.outcomes.push(outcome);
      group.outcomeCount++;
    }
    cursor = data.cursor || '';
    if (++pages > 300) throw new Error('Kalshi pagination exceeded safety limit');
    if (cursor) await new Promise(resolve => setTimeout(resolve, 550));
  } while (cursor);
  const best = topFive([...groups.values()]).map(g => ({ ...g, outcomes: g.outcomes.sort((a,b) => b.volume24h-a.volume24h) }));
  await Promise.all(best.map(async g => {
    try { const detail = await json(`https://external-api.kalshi.com/trade-api/v2/events/${safeSlug(g.id)}`); g.title = detail.event?.title || g.outcomes[0]?.title || g.id; }
    catch { g.title = g.outcomes[0]?.title || g.id; }
  }));
  return best;
}
async function polymarket() {
  const data = await json('https://gamma-api.polymarket.com/events?active=true&closed=false&order=volume24hr&ascending=false&limit=30');
  return normalizePolymarketEvents(data);
}
async function opinion() {
  const endpoint = type => json(`https://openapi.opinion.trade/openapi/market?status=activated&marketType=${type}&sortBy=5&limit=10`, { headers: process.env.OPINION_API_KEY ? { apikey: process.env.OPINION_API_KEY } : {} });
  const [binary, categorical] = await Promise.all([endpoint(0), endpoint(2)]);
  if (binary.errno !== 0 || categorical.errno !== 0) throw new Error('Opinion API error');
  const originals = [...(binary.result?.list || []), ...(categorical.result?.list || [])];
  const candidates = normalizeOpinion(originals).filter(x => x.volume24h > 0).sort((a,b) => b.volume24h-a.volume24h).slice(0,12);
  const targets = candidates.flatMap(group => (originals.find(x => x.marketId === group.id)?.childMarkets || []).map(child => ({ group, child })));
  for (let i = 0; i < targets.length; i += 5) {
    await Promise.all(targets.slice(i,i+5).map(async ({group,child}) => {
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const detail = await json(`https://openapi.opinion.trade/openapi/market/${safeSlug(child.marketId)}`, { headers: process.env.OPINION_API_KEY ? { apikey: process.env.OPINION_API_KEY } : {} });
          if (detail.errno === 0 && detail.result?.data?.volume24h != null) {
            group.outcomes.push(row(child.marketTitle, detail.result.data.volume24h, 'USD', group.url));
            return;
          }
        } catch { /* Retry boundedly. */ }
        if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 1200 * (attempt + 1)));
      }
    }));
    if (i + 5 < targets.length) await new Promise(resolve => setTimeout(resolve, 1000));
  }
  candidates.forEach(reconcileOpinionGroup);
  return topFive(candidates.filter(x => x.breakdownStatus !== 'partial'));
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
  { id: 'kalshi', name: 'Kalshi', unit: 'contracts', color: '#22c997', fetch: kalshi, description: '24h contracts · grouped by event · excludes parlays', source: 'https://docs.kalshi.com/api-reference/market/get-markets' },
  { id: 'polymarket', name: 'Polymarket', unit: 'USD', color: '#5c95ff', fetch: polymarket, description: '24h platform-reported volume · international', source: 'https://docs.polymarket.com/api-reference/markets/list-markets' },
  { id: 'predict', name: 'Predict.fun', unit: 'USD', color: '#dba5ff', fetch: predict, requiresKey: true, description: '24h platform-reported USD volume', source: 'https://dev.predict.fun/api/markets/get-markets' },
  { id: 'opinion', name: 'OPINION', unit: 'USD', color: '#ffb17a', fetch: opinion, description: '24h child-market sum · parent metric may double count', source: 'https://docs.opinion.trade/developer-guide/opinion-open-api/overview' },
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
