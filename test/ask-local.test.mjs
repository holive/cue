import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { checkLocal } from '../scripts/check-ask-local.mjs';
import { localOptions, runLocal } from '../ask-local.mjs';

test('macOS adds only read access to the Node OpenSSL config in the Ask profile',()=>{
  const project='/projects/cue-test';
  const standard=localOptions(project,'linux');
  const mac=localOptions(project,'darwin');
  const config='/System/Library/OpenSSL/openssl.cnf';
  const key='permissions.cue_ask_read.filesystem=';
  assert(!standard.some(option=>option.includes(config)));
  assert(standard.includes('permissions.cue_ask_read.network.enabled=false'));
  assert.deepEqual(mac,standard.map(option=>option.startsWith(key)
    ? option.slice(0,-1)+',"'+config+'"="read"}'
    : option));
  assert.deepEqual(localOptions(project),process.platform==='darwin'?mac:standard);
});

function fixture({fail,reply,otherCommand}={}){
  const state={lines:[],commands:[],turns:0};
  state.run=()=>checkLocal(project=>({
    project,sequence:0,shellEnabled:true,
    async ready(){return [{model:'test',effort:'high'}]},
    async call(method,{command,cwd,permissionProfile}){
      assert.equal(method,'command/exec');
      assert.equal(cwd,project);
      assert.equal(permissionProfile,'cue_ask_read');
      state.commands.push(command[2]);
      const failure=fail?.(command[2]);
      if(failure)return {exitCode:1,stderr:failure,stdout:''};
      const {status,stdout,stderr}=spawnSync(command[0],command.slice(1),{cwd,encoding:'utf8',env:{PATH:process.env.PATH,LANG:'en_US.UTF-8'}});
      return {exitCode:status,stdout,stderr};
    },
    async answer({text},signal,delta,onCommand){
      state.turns++;
      const command=otherCommand || text.split('\n')[0].split(': ')[1];
      const response=await runLocal(this,{signal,onCommand},{tool:'run_local',arguments:{command}});
      return reply ?? JSON.parse(response.contentItems[0].text).stdout.match(/RESULT=(\S+)/)?.[1];
    },
    close(){state.project=project}
  }),line=>state.lines.push(line));
  return state;
}

test('local check runs the disposable test again through Ask and cleans up',async()=>{
  const state=fixture();
  await state.run();
  assert.deepEqual(state.commands,['node --version','node --test probe.test.mjs','node --test probe.test.mjs']);
  assert.equal(state.turns,1);
  assert.equal(existsSync(state.project),false);
});

test('runner failure preserves diagnostics and tests direct execution without masking the failure',async()=>{
  const state=fixture({fail:cmd=>cmd.includes('--test') && 'spawn denied'});
  await assert.rejects(state.run(),/Direct execution worked/);
  assert.match(state.lines.join('\n'),/spawn denied/);
  assert.deepEqual(state.commands.slice(-2),['node probe.test.mjs','node probe.test.mjs']);
  assert.equal(state.turns,1);
});

test('failed probes show bounded stderr, skip the subscription turn and clean up',async()=>{
  const state=fixture({fail:cmd=>cmd.includes('probe') && 'permission denied\x1b'+'.'.repeat(3000)+'tail'});
  await assert.rejects(state.run(),/No model turn used/);
  assert.equal(state.turns,0);
  assert.match(state.lines.join('\n'),/permission denied/);
  assert.doesNotMatch(state.lines.join('\n'),/\x1b|tail/);
  assert.equal(existsSync(state.project),false);
});

test('the probe result alone cannot pass the check or expose unrelated command output',async()=>{
  const state=fixture({otherCommand:'another command',fail:cmd=>cmd==='another command' && 'private text'});
  await assert.rejects(state.run(),/did not complete/);
  assert.doesNotMatch(state.lines.join('\n'),/private text|another command/);
  await assert.rejects(fixture({reply:'wrong'}).run(),/did not return the UUID/);
});

test('Node unavailable to the restricted command stops before testing or spending a turn',async()=>{
  const state=fixture({fail:cmd=>cmd==='node --version' && 'node: command not found'});
  await assert.rejects(state.run(),/Node 20\+ unavailable/);
  assert.deepEqual(state.commands,['node --version']);
  assert.equal(state.turns,0);
  assert.match(state.lines.join('\n'),/command not found/);
});
