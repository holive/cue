import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

test('a lost Cue parent releases its own worker and temporary logs', {timeout:8000},async t=>{
  const dir=mkdtempSync(join(tmpdir(),'cue-fixture-'));
  const marker=join(dir,'closed');
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  writeFileSync(join(dir,'codex'),`#!/usr/bin/env node
    const fs=require('node:fs');
    process.on('SIGTERM',()=>{fs.writeFileSync(process.env.MARKER,'done');process.exit()});
    console.log(process.cwd());
    setTimeout(()=>process.exit(2),6000);
  `,{mode:0o700});
  const parent=spawn(process.execPath,['--input-type=module','-e',`
    import {owned} from './owned.mjs';
    const child=owned('codex',['app-server']);
    child.stdout.pipe(process.stdout);
  `],{env:{...process.env,PATH:dir+':'+process.env.PATH,MARKER:marker}});
  t.after(()=>parent.kill());
  const [ready]=await once(parent.stdout,'data');
  const logs=ready.toString().trim();
  assert.ok(existsSync(logs));
  parent.kill('SIGKILL');
  for(let i=0;i<100 && (!existsSync(marker)||existsSync(logs));i++)await delay(20);
  assert.ok(existsSync(marker),'worker received termination');
  assert.equal(existsSync(logs),false);
});
