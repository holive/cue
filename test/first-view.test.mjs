import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {benchmarkInstructions,instructions,replySchema,validate} from '../advice.mjs';
import {MeasuredCodex,compactPrompt} from '../evals/conversation/paths.mjs';

const samples=JSON.parse(readFileSync(new URL('../evals/first-view/samples.json',import.meta.url)));

test('Step 2 full and compact replays keep their original title-first policy',()=>{
  const client=new MeasuredCodex();
  client.infer=(task,context,signal,usage,tier,prompt)=>prompt;
  const context={excerpts:['One source']};
  const replay=client.ask(context);
  assert.deepEqual(replay,{instructions:benchmarkInstructions,schema:replySchema(false,context.excerpts)});
  assert.match(replay.instructions,/Lead with questions only on request/);
  for(const combined of [false,true])
    assert.doesNotMatch(compactPrompt(context,combined).instructions,/Only body appears/);
  assert.match(instructions,/Only body appears at first/);
  assert.match(instructions,/8–25 words/);
  assert.match(instructions,/qualifications, requested depth or a complete direct answer/);
});

test('the matched examples have validated, uncut bodies and retain both alternatives',()=>{
  for(const {context,before,after} of samples){
    for(const card of [before,after]){
      const result=validate({facts:[],open:[],card},{...context,profile:'conversation'});
      assert.equal(result.card.body,card.body);
      assert.deepEqual(result.card.alternatives,card.alternatives);
      assert.equal(result.card.note,context.excerpts[card.reference-1]);
    }
    const words=after.body.trim().split(/\s+/).length;
    assert.ok(words>=8&&words<=25);
    assert.ok(![after.say,after.title,after.why].includes(after.body));
  }
});
