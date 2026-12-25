// Offline. The optional CPU encoder's scores are cached for reproducibility.
import {readFileSync} from 'node:fs';
import {retrieve as overlap} from './overlap.mjs';
import {createRetriever} from '../../knowledge.mjs';
const load=file=>JSON.parse(readFileSync(new URL(file,import.meta.url)));
const projects=load('projects.json'),transfer=load('transfer.json'),scores=load('semantic.json');
const source=({name,notes})=>[{name,body:notes.join('\n')}];
const lines=hits=>hits.map(h=>h.line);

const methods={
  overlap:p=>q=>lines(overlap(source(p),q)),
  lexical:p=>{
    const search=createRetriever(source(p),{semantic:false});
    return q=>lines(search(q));
  },
  pinned:p=>()=>p.pins,
  miniLM:p=>{
    const search=methods.lexical(p);
    return (q,id)=>{
      const literal=search(q);
      // Keep lexical constraints for explicit codes and dates.
      if(/_|\b\p{L}+[.-]?\d|\d+[-/.]\d+[-/.]\d+/u.test(q))return literal;
      return scores[id].map((cos,i)=>{
        const rank=literal.indexOf(i+1);
        return {line:i+1,cos,rank,score:cos+(rank===-1?0:0.5/(rank+1))};
      }).filter(h=>h.rank!==-1||h.cos>=0.45)
        .sort((a,b)=>b.score-a.score).slice(0,3).map(h=>h.line);
    };
  },
  bilingual:p=>{
    const search=createRetriever(source(p));
    return q=>lines(search(q));
  }
};

const percentile=(values,p)=>values.sort((a,b)=>a-b)[Math.ceil(p*values.length)-1];
const tokenize=process.argv.includes('--tokens');
const verbose=process.argv.includes('--rows');
const timing=process.argv.includes('--time');
for(const [method,prepare] of Object.entries(methods)){
  if(timing){
    if(!global.gc)throw Error('Run with --expose-gc');
    // Thousands of sources would be unrealistic. Retain repeated sets of
    // the four tiny indexes to estimate incremental V8 heap per project.
    const keep=[];
    global.gc();
    const before=process.memoryUsage().heapUsed;
    const start=performance.now();
    for(let i=0;i<200;i++)for(const p of projects)keep.push(prepare(p));
    const setup=(performance.now()-start)/keep.length;
    global.gc();
    const heapBytes=(process.memoryUsage().heapUsed-before)/keep.length;
    const samples=[];
    for(let i=0;i<100;i++)for(const [j,p] of projects.entries()){
      for(const [id,q] of [...p.cases,...transfer[p.name]]){
        const t=performance.now();
        keep[j](q,id);
        if(i>0)samples.push((performance.now()-t)*1000);
      }
    }
    console.log({method,setupMs:setup,heapBytes,n:samples.length,
      medianUs:percentile(samples,0.5),p95Us:percentile(samples,0.95)});
    continue;
  }
  for(const split of ['development','transfer']){
    for(const limit of [2,3]){
      const stats={method,split,limit,gold:0,found:0,extra:0,empty:0,falseHits:0};
      for(const p of projects){
        const search=prepare(p);
        for(const [id,q,gold] of split==='development'?p.cases:transfer[p.name]){
          const hits=search(q,id).slice(0,limit);
          stats.gold+=gold.length;
          stats.found+=hits.filter(line=>gold.includes(line)).length;
          stats.extra+=hits.filter(line=>!gold.includes(line)).length;
          if(!gold.length){
            stats.empty++;
            if(hits.length)stats.falseHits++;
          }
          if(verbose)console.log({method,id,gold,hits});
          if(tokenize)console.log(JSON.stringify({method,split,limit,
            input:hits.length?',"excerpts":'+JSON.stringify(hits.map(line=>p.notes[line-1])):''}));
        }
      }
      if(!tokenize)console.log(JSON.stringify(stats));
    }
  }
}
