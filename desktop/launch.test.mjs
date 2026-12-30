import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { createDemoServer } from '../server.mjs';
import { launch } from './launch.mjs';

function fixture(t, handler) {
  const dir = mkdtempSync(join(tmpdir(), 'cue-'));
  const server = createServer(handler);
  server.shutdown = t.mock.fn(() => server.close());
  t.after(() => {
    server.close();
    rmSync(dir, {recursive: true, force: true});
  });
  return {server, executable: join(dir, 'fixture')};
}

test('port conflict never starts a window against another server', async t => {
  const {server, executable} = fixture(t);
  const other = createServer();
  t.after(() => other.close());
  other.listen(0, '127.0.0.1');
  await once(other, 'listening');
  await assert.rejects(launch(server, other.address().port, executable), /Port .* in use/);
  assert.ok(other.listening);
});

test('child launch failure and Quit both release the owned server', async t => {
  const {server, executable} = fixture(t);
  await assert.rejects(launch(server, 0, executable), {code:'ENOENT'});
  assert.equal(server.listening, false);
  writeFileSync(executable, '#!/bin/sh\nexit 0\n', {mode:0o700});
  await launch(server, 0, executable);
  assert.equal(server.shutdown.mock.callCount(), 2);
  assert.equal(server.listening, false);
});

test('child receives only the bound origin and the lifetime pipe closes on shutdown', async t => {
  const {server, executable} = fixture(t, (req, res) => {
    assert.equal(req.headers.host, '127.0.0.1:' + server.address().port);
    res.end();
    process.emit('SIGTERM');
  });
  writeFileSync(executable, `#!/usr/bin/env node
    if (process.argv.length !== 3) process.exit(1);
    let bytes = 0;
    process.stdin.on('data', chunk => bytes += chunk.length);
    process.stdin.on('end', () => require('node:fs').writeFileSync(__filename + '.end', String(bytes)));
    require('node:http').get(process.argv[2]);
  `, {mode:0o700});
  await launch(server, 0, executable);
  assert.equal(readFileSync(executable + '.end', 'utf8'), '0');
  assert.equal(server.shutdown.mock.callCount(), 1);
});

test('hidden Ask window restores pin and size, handles denial, compact preview, abort and reopen', {
  skip: (process.platform !== 'darwin' || process.env.CUE_TEST_WEBKIT !== '1') &&
    'set CUE_TEST_WEBKIT=1 on macOS 14+ with Command Line Tools'
}, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'cue-webkit-'));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  const executable = join(dir,'fixture');
  const server = createDemoServer({desktop:true,createAsk:()=>({
    ready:async()=>[{model:'gpt-6.2-sol',effort:'high'}],close(){}
  })});
  execFileSync('sh', ['scripts/build-desktop.sh']);
  execFileSync('xcrun', ['swiftc', '-parse-as-library', '-swift-version', '5',
    '-target', execFileSync('uname', ['-m'], {encoding:'utf8'}).trim() + '-apple-macos14.0',
    'desktop/AskWindow.swift', 'desktop/fixture/Check.swift', '-o', executable]);
  await launch(server, 0, executable);
});
