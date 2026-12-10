import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { buildSnapshot } from '../build-site.js';

test('static build creates five venue statuses without exposing a secret', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'market-radar-'));
  try {
    const list = [
      { id: 'ok', name: 'OK', unit: 'USD', fetch: async () => [{ title: 'A', volume24h: 9, status: 'open' }] },
      { id: 'key', name: 'Key', requiresKey: true, fetch: async () => { throw Error('should not be called'); } },
      { id: 'fail', name: 'Fail', fetch: async () => { throw Error('private error'); } },
    ];
    const result = await buildSnapshot({ output: dir, list, env: {}, staticRoot: new URL('../public/', import.meta.url) });
    assert.equal(result.venues[0].markets.length, 1);
    assert.equal(result.venues[1].status, 'needs_key');
    assert.equal(result.venues[2].status, 'unavailable');
    const snapshot = await readFile(path.join(dir,'markets.json'),'utf8');
    assert.equal(snapshot.includes('private error'), false);
    assert.match(await readFile(path.join(dir,'index.html'),'utf8'), /Market Radar/);
    assert.match(await readFile(path.join(dir,'sources.html'),'utf8'), /Coinbase Derivatives: Predictions/);
  } finally { await rm(dir,{recursive:true,force:true}); }
});
