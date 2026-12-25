import {pathToFileURL} from 'node:url';
import {readFileSync,writeFileSync} from 'node:fs';
import {randomInt} from 'node:crypto';
import assert from 'node:assert/strict';
import {cases,freeze} from './probe.mjs';

export function load(path){
  const [meta,...rows]=readFileSync(path,'utf8').trim().split('\n').map(line=>JSON.parse(line));
  assert.equal(meta.freeze,freeze,'Inputs or prompts changed');
  assert.equal(rows.length,2*cases.length);
  for(const {id} of cases)for(const checks of [false,true]){
    assert.equal(rows.filter(r=>r.id===id&&r.checks===checks).length,1,'Incomplete pair '+id);
  }
  return rows;
}

export function mask(rows,key){
  return cases.map(({id,speech,target})=>{
    const result=checks=>{
      const row=rows.find(r=>r.id===id&&r.checks===checks);
      return row.card?.body??null;
    };
    return {id,speech,target,left:result(key[id]),right:result(!key[id])};
  });
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [raw,keyPath]=process.argv.slice(2);
  const rows=load(raw);
  const key=Object.fromEntries(cases.map(({id})=>[id,Boolean(randomInt(2))]));
  writeFileSync(keyPath,JSON.stringify(key,null,2)+'\n',{flag:'wx',mode:0o600});
  console.log(JSON.stringify(mask(rows,key),null,2));
}
