import { cp, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { aggregate, providers } from './markets.js';

export async function buildSnapshot({ output = 'dist', list = providers, env = process.env, staticRoot = new URL('./public/', import.meta.url) } = {}) {
  await mkdir(output, { recursive: true });
  await cp(fileURLToPath(staticRoot), output, { recursive: true });
  const snapshot = await aggregate(list, env);
  await writeFile(path.join(output, 'markets.json'), JSON.stringify(snapshot, null, 2) + '\n');
  return snapshot;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await buildSnapshot();
  console.log('Built static snapshot:', result.venues.map(v => `${v.name}: ${v.status} (${v.markets.length})`).join(', '));
  if (result.venues.filter(v => v.status === 'live').length < 4) process.exitCode = 1;
}
