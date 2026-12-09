const grid = document.querySelector('#market-grid');
const fmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0, notation: 'compact' });
const time = d => d ? new Date(d).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '—';
function node(tag, className, text) { const el = document.createElement(tag); if (className) el.className = className; if (text != null) el.textContent = String(text); return el; }
function card(v, index) {
  const el = node('article', 'venue' + (index === 4 ? ' wide' : ''));
  el.style.setProperty('--accent', v.color || '#b3e470');
  const head = node('div','card-head'); head.append(node('div','venue-icon', v.name.charAt(0)),node('div','venue-name',v.name),node('div','venue-sub',v.description)); el.append(head);
  if (v.markets?.length) {
    const list = node('div','rankings');
    v.markets.forEach((m,i) => {
      const r = node('div','market-row');
      r.append(node('span','rank',String(i+1).padStart(2,'0')));
      const link = node('a','market-title',m.title); link.href = m.url; link.target='_blank'; link.rel='noopener noreferrer'; link.title=m.title; r.append(link);
      if (m.probability != null) r.append(node('span','chance',`${m.probability}% yes`));
      r.append(node('span','market-volume',m.unit === 'USDC' ? `${fmt.format(m.volume24h)} USDC` : m.unit === 'contracts' ? `${fmt.format(m.volume24h)} ct` : `$${fmt.format(m.volume24h)}`));
      list.append(r);
    }); el.append(list);
  } else {
    const messages = { loading: ['◌','Fetching live markets','Kalshi scans all open standard markets, which can take a minute.'], needs_key: ['⌁','API key required','Predict.fun requires a private mainnet API key before its live top five can appear.'], unavailable: ['×','Feed unavailable','The source could not be reached. This list will retry automatically.'], empty: ['—','No active markets','The source returned no markets with reported 24-hour volume.'] };
    const [icon,title,detail] = messages[v.status] || messages.unavailable;
    const box=node('div','card-state'); box.append(node('div','state-icon',icon),node('strong','',title),node('span','',detail)); el.append(box);
  }
  const isStale = v.stale || (v.updatedAt && Date.now() - Date.parse(v.updatedAt) > 90 * 60 * 1000);
  const foot=node('div','card-foot'); foot.append(node('span','',isStale ? `STALE · LAST GOOD ${time(v.updatedAt)}` : v.updatedAt ? `UPDATED ${time(v.updatedAt)}` : 'AWAITING DATA'));
  const source=node('a','source-link','SOURCE ↗'); source.href=v.source; source.target='_blank'; source.rel='noopener noreferrer'; foot.append(source); el.append(foot);
  return el;
}
async function update() {
  try {
    let response=await fetch('./markets.json',{cache:'no-store'});
    if (!response.ok && ['localhost','127.0.0.1'].includes(location.hostname)) response=await fetch('/api/markets',{cache:'no-store'});
    if (!response.ok) throw new Error('Data unavailable');
    const data=await response.json(); grid.replaceChildren(...data.venues.map(card));
    const live=data.venues.filter(v=>v.status==='live').length;
    const markets=data.venues.reduce((sum,v)=>sum+(v.markets?.length||0),0);
    document.querySelector('#platform-count').textContent=String(live).padStart(2,'0');
    document.querySelector('#market-count').textContent=String(markets).padStart(2,'0');
    document.querySelector('#live-label').textContent=`${live} / 5 FEEDS LIVE`;
    const latest=data.venues.map(v=>v.updatedAt).filter(Boolean).sort().at(-1);
    document.querySelector('#updated').textContent=latest ? `LAST FEED UPDATE ${time(latest)}` : 'CONNECTING TO SOURCES';
  } catch { document.querySelector('#live-label').textContent='CONNECTION INTERRUPTED'; }
}
update(); setInterval(update,60000);
