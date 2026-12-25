import {readFileSync} from 'node:fs';
import {createRetriever} from '../../knowledge.mjs';
import {retrieve} from './overlap.mjs';

if(!global.gc)throw Error('Run with --expose-gc');
const [{notes,cases}]=JSON.parse(readFileSync(new URL('projects.json',import.meta.url)));
const line='Status update for logistics and staffing. No change in staffing levels.\n';
const source=[{name:'synthetic',body:line.repeat(13800)+notes.join('\n')}];
const bytes=Buffer.byteLength(source[0].body);
for(const method of ['overlap','bilingual']){
  global.gc();
  const heap=process.memoryUsage().heapUsed;
  const t=performance.now();
  const search=method==='overlap'?q=>retrieve(source,q):createRetriever(source);
  const setupMs=performance.now()-t;
  global.gc();
  const heapMB=(process.memoryUsage().heapUsed-heap)/1e6;
  const samples=[];
  for(let i=0;i<64;i++){
    const start=performance.now();
    search(cases[i%cases.length][1]);
    samples.push(performance.now()-start);
  }
  samples.sort((a,b)=>a-b);
  console.log({method,bytes,setupMs,heapMB,medianMs:samples[31],p95Ms:samples[60]});
}
