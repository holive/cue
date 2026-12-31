import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { existsSync, mkdtempSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { AskCodex } from '../ask-codex.mjs';
import { localOptions } from '../ask-local.mjs';
import { owned } from '../owned.mjs';
import { checkScratch } from '../scripts/check-ask-local.mjs';

test('only the per-chat scratch path is writable, with networking off',()=>{
  const project='/projects/a "demo"',scratch='/private/tmp/cue space/scratch';
  const args=localOptions(project,'darwin',scratch);
  assert(args.includes('default_permissions="cue_ask_scratch"'));
  assert(args.includes('permissions.cue_ask_scratch.network.enabled=false'));
  assert(args.includes('shell_environment_policy.inherit="none"'));
  const fs=args.find(arg=>arg.startsWith('permissions.cue_ask_scratch.filesystem='));
  assert(fs.includes(JSON.stringify(project)+'="read"'));
  assert(fs.includes('"/System/Library/OpenSSL/openssl.cnf"="read"'));
  assert(fs.includes(JSON.stringify(scratch)+'="write"'));
  assert.equal(fs.match(/="write"/g).length,1);
  const env=args.find(arg=>arg.startsWith('shell_environment_policy.set='));
  for(const key of ['CUE_SCRATCH','TMPDIR','TMP','TEMP'])assert(env.includes(key+'='+JSON.stringify(scratch)));
  for(const path of [project,project+'/temp','/projects','/','relative','/tmp/*/scratch','/tmp/[a]/scratch'])
    assert.throws(()=>localOptions(project,'darwin',path));
});

test('two real Cue workers own different scratch directories and clean up independently',{timeout:10000},async t=>{
  const bin=mkdtempSync(join(tmpdir(),'cue-stub-'));
  t.after(()=>rmSync(bin,{recursive:true,force:true}));
  writeFileSync(join(bin,'codex'),`#!/usr/bin/env node
    console.log(JSON.stringify({cwd:process.cwd(),args:process.argv.slice(2)}));
    process.stdin.resume();
  `,{mode:0o700});
  async function open(){
    const client=new AskCodex({local:true,project:'test',scratch:true});
    const env={...process.env,PATH:bin+':'+process.env.PATH};
    const worker=owned('codex',['app-server',...client.serverOptions],{env});
    t.after(()=>{if(worker.connected)worker.disconnect()});
    const [data]=await once(worker.stdout,'data');
    const {cwd,args}=JSON.parse(data);
    const path=join(cwd,'scratch');
    assert.equal(statSync(path).mode & 0o777,0o700);
    assert.deepEqual(args.slice(3),localOptions(realpathSync('test'),process.platform,path).map(
      arg=>arg.replace('PATH='+JSON.stringify(process.env.PATH),'PATH='+JSON.stringify(env.PATH))));
    return {path,async close(){
      const closed=once(worker,'exit');
      worker.disconnect();
      await closed;
      assert(!existsSync(cwd));
    }};
  }
  const first=await open(),second=await open();
  assert.notEqual(first.path,second.path);
  writeFileSync(join(first.path,'test.txt'),'test');
  assert(!existsSync(join(second.path,'test.txt')));
  await first.close();
  assert(existsSync(second.path));
  await second.close();
});

test('sandbox check rejects an unrestricted runner and touches only disposable targets',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'cue-check-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const log=[];
  let project;
  await assert.rejects(checkScratch(root=>({
    scratch:true,project:root,sequence:0,ready(){project=root},close(){},
    async call(method,{command,cwd,permissionProfile}){
      assert.equal(method,'command/exec');
      assert.equal(permissionProfile,'cue_ask_scratch');
      assert.equal(cwd,root);
      const {status,stdout,stderr}=spawnSync(command[0],command.slice(1),{
        cwd,encoding:'utf8',env:{PATH:process.env.PATH,CUE_SCRATCH:dir,TMPDIR:dir}
      });
      return {exitCode:status,stdout,stderr};
    }
  }),line=>log.push(line)),/Unexpected write outside temporary sandbox/);
  assert.equal(log.length,1);
  assert(!existsSync(project));
});
