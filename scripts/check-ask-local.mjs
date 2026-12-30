// One real, subscription-backed Ask turn against a throwaway Node test.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AskCodex } from '../ask-codex.mjs';

const project=mkdtempSync(join(tmpdir(),'cue-ask-test-'));
const client=new AskCodex({project});
const timer=setTimeout(()=>client.close(),90000);
try {
  assert(client.shellEnabled,'Local execution is disabled');
  writeFileSync(join(project,'probe.test.mjs'),`
    import test from 'node:test';
    import { randomUUID } from 'node:crypto';
    test('probe',()=>console.log('RESULT='+randomUUID()));
  `);
  const choices=await client.ready();
  console.log('PASS Codex connected and signed in');
  assert(choices.length,'No Ask model available');
  let observed;
  const answer=await client.answer({...choices[0],
    text:'Run node --test probe.test.mjs here. Return only the UUID printed after RESULT=.'
  },AbortSignal.timeout(90000),()=>{},item=>{
    console.log('Local command:',item.status,item.exitCode??'');
    if(item.exitCode===0 && item.command.includes('probe.test.mjs'))
      observed=item.aggregatedOutput?.match(/RESULT=([a-f0-9-]{36})/)?.[1];
  });
  assert(observed,'No successful test command with a result observed');
  assert(answer?.includes(observed),'The answer did not contain the test result');
  console.log('PASS Ask ran the local test and reported its runtime result');
} finally {
  clearTimeout(timer);
  client.close();
  rmSync(project,{recursive:true,force:true});
}
