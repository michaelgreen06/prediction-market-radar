import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../server.js';

test('serves the dashboard and JSON without exposing server environment', async () => {
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const page = await fetch(base);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /Five platforms/);
    const api = await fetch(`${base}/api/markets`);
    const data = await api.json();
    assert.equal(data.venues.length, 5);
    assert.equal(data.venues.find(v => v.id === 'predict').status, 'needs_key');
    assert.equal(JSON.stringify(data).includes('PREDICT_API_KEY='), false);
    const sources = await fetch(`${base}/sources.html`);
    assert.equal(sources.status, 200);
    assert.match(await sources.text(), /Robinhood Prediction Markets/);
    assert.equal((await fetch(`${base}/events.css`)).status, 200);
    assert.equal((await fetch(`${base}/markets.js`)).status, 404);
    assert.equal((await fetch(`${base}/.env`)).status, 404);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
