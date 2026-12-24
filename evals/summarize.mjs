// Offline. Print the table for the evaluation log and check the transcribed totals.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const runs=JSON.parse(readFileSync(new URL('./handoff-replays.json',import.meta.url),'utf8'));
const table=[
  '| Phase | Cards | Words | Words/card | Avg time | Calls | Tokens | Est. USD |',
  '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |'
];
for(const {phase,cards,diagnostics:d} of runs){
  const words=cards.reduce((total,{title,body,say})=>
    total+[title,body,say].join(' ').trim().split(/\s+/u).length,0);
  const row=[phase,cards.length,words,(words/cards.length).toFixed(1)];
  if(d){
    const calls=d.lunaChecks+d.attempts+d.reviews;
    assert.equal(d.shown,cards.length,phase+' cards');
    assert.equal(Object.values(d.replyAttemptsByTier).reduce((a,b)=>a+b,0),d.attempts,phase+' attempts');
    assert.equal(d.replyTokens+d.monitorAndReviewTokens,d.totalTokens,phase+' tokens');
    assert.ok(d.usageReports<=calls,phase+' usage reports');
    row.push(d.meanReplySeconds.toFixed(1)+' s',calls,d.totalTokens.toLocaleString('en-US'),d.estimatedUsd.toFixed(4));
  }else row.push('—','—','—','—');
  table.push('| '+row.join(' | ')+' |');
}
console.log(table.join('\n'));
