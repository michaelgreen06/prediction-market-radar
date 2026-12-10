const grid = document.querySelector('#market-grid');
const fmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0, notation: 'compact' });
const time = d => d ? new Date(d).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '—';
const amount = (v, unit) => unit === 'USDC' ? `${fmt.format(v)} USDC` : unit === 'contracts' ? `${fmt.format(v)} ct` : `$${fmt.format(v)}`;
function node(tag, className, text) { const el = document.createElement(tag); if (className) el.className = className; if (text != null) el.textContent = String(text); return el; }
function outcomeLine(m) {
  const line = node('div','outcome-line');
  const name = node('a','outcome-name',m.title); name.href=m.url; name.target='_blank'; name.rel='noopener noreferrer'; name.title=m.title;
  line.append(name);
  if (m.probability != null) line.append(node('span','chance',`${m.probability}% yes`));
  line.append(node('span','market-volume',amount(m.volume24h,m.unit)));
  return line;
}
function eventLine(m,i) {
  const hasBreakdown = (m.outcomes?.length || 0) > 0;
  const wrapper = node(hasBreakdown ? 'details' : 'div',hasBreakdown ? 'event-group' : 'single-group');
  wrapper.dataset.eventId=String(m.id || m.title);
  const summary=node(hasBreakdown ? 'summary' : 'div','market-row');
  summary.append(node('span','rank',String(i+1).padStart(2,'0')));
  if (hasBreakdown) summary.append(node('span','market-title',m.title));
  else { const link=node('a','market-title',m.title); link.href=m.url; link.target='_blank'; link.rel='noopener noreferrer'; summary.append(link); }
  if (m.outcomeCount > 1) summary.append(node('span','outcome-chip',`${m.outcomeCount} OUTCOMES`));
  summary.append(node('span','market-volume',amount(m.volume24h,m.unit)));
  if (hasBreakdown) summary.append(node('span','expand-mark','＋'));
  wrapper.append(summary);
  if (hasBreakdown) {
    const box=node('div','outcome-box');
    box.append(node('div','outcome-heading','OUTCOME BREAKDOWN · 24H VOLUME'));
    const lines=node('div','outcome-lines');
    m.outcomes.forEach(x => lines.append(outcomeLine(x)));
    box.append(lines);
    const sum=m.outcomes.reduce((a,x)=>a+x.volume24h,0);
    const missing=m.breakdownStatus==='partial' || m.outcomes.length < m.outcomeCount;
    const difference=Math.abs(sum-m.volume24h)/Math.max(m.volume24h,1);
    box.append(node('div','outcome-note',missing ? `Partial breakdown (${m.outcomes.length} of ${m.outcomeCount} outcomes). Platform total shown above.` : difference > .005 ? 'Platform total and outcome sum differ; source snapshots may update at different times.' : 'OUTCOME VOLUMES SUM TO EVENT TOTAL'));
    const link=node('a','event-link','VIEW ON PLATFORM ↗'); link.href=m.url; link.target='_blank'; link.rel='noopener noreferrer'; box.append(link);
    wrapper.append(box);
  }
  return wrapper;
}
function card(v, index) {
  const el=node('article','venue'+(index===4?' wide':''));
  el.dataset.venueId=v.id;
  el.style.setProperty('--accent',v.color || '#b3e470');
  const head=node('div','card-head'); head.append(node('div','venue-icon',v.name.charAt(0)),node('div','venue-name',v.name),node('div','venue-sub',v.description)); el.append(head);
  if (v.markets?.length) {
    const list=node('div','rankings'); v.markets.forEach((m,i)=>list.append(eventLine(m,i))); el.append(list);
  } else {
    const messages={ loading:['◌','Fetching live markets','Kalshi scans all open standard markets, which can take a few minutes.'], needs_key:['⌁','API key required','Predict.fun requires a private mainnet API key before its live top five can appear.'], unavailable:['×','Feed unavailable','The source could not be reached. This list will retry automatically.'], empty:['—','No active markets','The source returned no markets with reported 24-hour volume.'] };
    const [icon,title,detail]=messages[v.status] || messages.unavailable;
    const box=node('div','card-state'); box.append(node('div','state-icon',icon),node('strong','',title),node('span','',detail)); el.append(box);
  }
  const isStale=v.stale || (v.updatedAt && Date.now()-Date.parse(v.updatedAt)>90*60*1000);
  const foot=node('div','card-foot'); foot.append(node('span','',isStale ? `STALE · LAST GOOD ${time(v.updatedAt)}` : v.updatedAt ? `UPDATED ${time(v.updatedAt)}` : 'AWAITING DATA'));
  const source=node('a','source-link','SOURCE ↗'); source.href=v.source; source.target='_blank'; source.rel='noopener noreferrer'; foot.append(source); el.append(foot);
  return el;
}
async function update() {
  try {
    let response=await fetch('./markets.json',{cache:'no-store'});
    if (!response.ok && ['localhost','127.0.0.1'].includes(location.hostname)) response=await fetch('/api/markets',{cache:'no-store'});
    if (!response.ok) throw new Error('Data unavailable');
    const data=await response.json();
    const expanded=new Set([...grid.querySelectorAll('.event-group[open]')].map(x=>`${x.closest('.venue')?.dataset.venueId}|${x.dataset.eventId}`));
    grid.replaceChildren(...data.venues.map(card));
    for (const x of grid.querySelectorAll('.event-group')) if (expanded.has(`${x.closest('.venue')?.dataset.venueId}|${x.dataset.eventId}`)) x.open=true;
    const live=data.venues.filter(v=>v.status==='live').length;
    const events=data.venues.reduce((sum,v)=>sum+(v.markets?.length||0),0);
    document.querySelector('#platform-count').textContent=String(live).padStart(2,'0');
    document.querySelector('#market-count').textContent=String(events).padStart(2,'0');
    document.querySelector('#live-label').textContent=`${live} / 5 FEEDS LIVE`;
    const latest=data.venues.map(v=>v.updatedAt).filter(Boolean).sort().at(-1);
    document.querySelector('#updated').textContent=latest ? `LAST FEED UPDATE ${time(latest)}` : 'CONNECTING TO SOURCES';
  } catch { document.querySelector('#live-label').textContent='CONNECTION INTERRUPTED'; }
}
update(); setInterval(update,60000);
