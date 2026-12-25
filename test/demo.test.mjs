import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createDemoServer } from '../server.mjs';

test('the local demo serves every bundled asset and keeps private files out', async t => {
  const server = createDemoServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port;
  const page = await fetch(base);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<header hidden>/);
  assert.match(html, /id="work" hidden/);
  assert.match(html, /id="homeMode"><option value="solo">Solo/);
  assert.match(html, /id="tryDemo"[^>]*>Try demo/);
  const favicon = html.match(/<link rel="icon" type="image\/svg\+xml" href="([^"]+)"/)?.[1];
  assert.match(favicon, /^data:image\/svg\+xml,/);
  const svg = await (await fetch(favicon)).text();
  const logo = html.match(/class="brand".*?<path d="([^"]+)"/)?.[1];
  assert.ok(logo && svg.includes(`d='${logo}'`), 'favicon uses the Cue waveform');
  const css = await (await fetch(base + '/style.css')).text();
  const assets = [...Array.from(html.matchAll(/(?:src|href)="([^"]+)"/g), m => m[1]),
    ...Array.from(css.matchAll(/url\(([^)]+)\)/g), m => m[1]), 'OFL.txt'];
  assert.ok(assets.includes('app.js') && assets.includes('data.js'));
  assets.push('clock.js','replays.js','latency.js');
  for (const file of new Set(assets)) {
    if (file === favicon) continue;
    const response = await fetch(base + '/' + file);
    assert.equal(response.status, 200, file);
    const original = await readFile(new URL('../public/' + file, import.meta.url));
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), original, file);
  }
  for (const file of ['.git/config', '.env', 'server.mjs', 'solo-replay.mjs', 'knowledge/private.md', 'CONTINUE.md']) {
    assert.equal((await fetch(base + '/' + file)).status, 404, file);
  }
  assert.equal((await fetch(base, { method: 'POST' })).status, 405);
});
