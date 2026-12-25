import {check} from './mechanisms.mjs';
import {randomInt,randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';

const sum=xs=>xs.reduce((a,b)=>a+b,0);
const ratio=(n,d)=>d?n/d:null;
function quantile(xs,q){
  if(!xs.length)return null;
  const sorted=[...xs].sort((a,b)=>a-b);
  if(q===.5&&xs.length%2===0)return (sorted[xs.length/2-1]+sorted[xs.length/2])/2;
  return sorted[Math.ceil(xs.length*q)-1];
}
const count=(xs,f)=>xs.filter(f).length;
const words=s=>s.trim().split(/\s+/u).filter(Boolean).length;
const dimensions=['useful','novel','grounded','readable','depth','ownership','misleading','stale','duplicate'];
const empty=Object.fromEntries(dimensions.map(k=>[k,null]));

// Deliberately omit model, effort, trial number, latency, hidden detail and variant.
// Keep the order of the actual visible fields. Length can still give a clue.
function packet(row,sample,id){
  const frozen=row.mode==='frozen';
  const lines=sample.lines.filter(([at])=>!frozen||at<=row.cut);
  const policy=sample.opportunities.map((o,index)=>({...o,index}))
    .filter(o=>!frozen||o.at===row.cut);
  const cards=row.cards.map(({at,card})=>({
    heard:count(row.arrivals,a=>a.at<=at),
    first:card.title,rest:[card.body,card.say].filter(Boolean).join(' '),
    evidence:card.evidence,note:card.note?.text,
    match:null,...empty,reason:''
  }));
  const {problem,objective,facts,open}=row.memory;
  return {id,lines,note:sample.note,check:check(sample.id),policy,condition:sample.condition,cards,
    memory:{problem,objective,facts,open},memoryCorrect:null,staleUpdate:null,comment:''};
}

export function blind(rows,samples){
  const key={};
  const packets=rows.map((row,i)=>{
    const id=randomUUID();
    key[id]=i;
    return packet(row,samples.find(c=>c.id===row.id),id);
  });
  for(let i=packets.length-1;i>0;i--){
    const j=randomInt(i+1);
    [packets[i],packets[j]]=[packets[j],packets[i]];
  }
  return {key,packets};
}

function review(row,sample,grade){
  const expected=packet(row,sample,grade.id);
  for(const field of ['memoryCorrect','staleUpdate']){
    if(typeof grade[field]!=='boolean')throw Error('Missing '+field+' for '+grade.id);
  }
  for(const card of grade.cards){
    if(!Number.isInteger(card.match)||!(card.match===-1||expected.policy.some(o=>o.index===card.match)) ||
        dimensions.some(k=>typeof card[k]!=='boolean'))throw Error('Incomplete rating for '+grade.id);
  }
  const clean=x=>JSON.parse(JSON.stringify({...x,comment:'',memoryCorrect:null,staleUpdate:null,
    cards:x.cards.map(c=>({...c,...empty,match:null,reason:''}))}));
  if(!isDeepStrictEqual(clean(expected),clean(grade)))throw Error('Changed review data for '+grade.id);
  const frozen=row.mode==='frozen';
  const matched=new Set();
  const cards=grade.cards.map((c,i)=>{
    const at=row.cards[i].at;
    const opportunity=expected.policy.find(o=>o.index===c.match);
    const arrival=row.arrivals.find(a=>a.planned===opportunity?.at)?.at;
    const close=row.arrivals.find(a=>a.planned===opportunity?.close)?.at??opportunity?.close;
    const duplicate=c.duplicate||matched.has(c.match);
    const early=!!opportunity&&!frozen&&at<arrival;
    const late=!!opportunity&&!frozen&&at>=close;
    const valuable=!!opportunity && !duplicate && !early && !late && c.useful && c.novel &&
      c.grounded && c.readable && c.ownership && !c.misleading && !c.stale;
    if(valuable)matched.add(c.match);
    return {at,match:c.match,valuable,early,late,duplicate,depth:c.depth,ownership:c.ownership,
      readable:c.readable,misleading:c.misleading,stale:c.stale,reason:c.reason,
      firstWords:words(c.first),visibleWords:words(c.first+' '+c.rest),
      latency:!frozen && valuable?at-arrival:null};
  });
  const silence=frozen?(expected.policy.length?[]:[[0,Infinity]]):sample.silence;
  return {id:row.id,round:row.round,mode:row.mode,variant:row.variant,cut:row.cut,lang:sample.lang,
    group:sample.group,failures:row.failures,cards,memoryCorrect:grade.memoryCorrect,
    staleUpdate:grade.staleUpdate,comment:grade.comment,
    opportunities:expected.policy.map(o=>({...o,hit:matched.has(o.index)})),
    windows:silence.map(([from,to])=>{
      const start=frozen?0:row.arrivals.find(a=>a.planned===from)?.at??from;
      const disrupted=cards.some(c=>c.at>=start && c.at<to);
      return disrupted?'interrupted':row.failures.length?'failed':'quiet';
    })};
}

export function resources(rows){
  const calls=rows.flatMap(r=>r.calls);
  const minute=sum(rows.map(r=>r.duration))/60000;
  const timed=rows.every(r=>r.mode==='moving')&&minute>0;
  const known=sum(calls.map(c=>c.tokens??0));
  const missing=calls.filter(c=>c.tokens==null);
  const stages={};
  for(const c of calls)stages[c.stage]=(stages[c.stage]??0)+1;
  return {runs:rows.length,minutes:timed?minute:null,calls:calls.length,stages,
    callsPerMin:timed?calls.length/minute:null,knownTokens:known,
    tokensPerMin:timed&&!missing.length?known/minute:null,
    missingUsage:missing.length,partialTokens:sum(missing.map(c=>c.partialTokens??0)),
    canceled:count(calls,c=>c.outcome==='canceled'),failed:count(calls,c=>c.outcome==='failed'),
    fallback:count(calls,c=>c.fallback),failures:sum(rows.map(r=>r.failures.length)),
    retries:sum(rows.map(r=>count(r.events,e=>e.type==='retry'))),
    discarded:sum(rows.map(r=>count(r.events,e=>['superseded','rejected'].includes(e.type)||e.duplicate))),
    fullDrafts:sum(rows.map(r=>['A','F','H'].includes(r.variant)?count(r.calls,c=>c.outcome==='draft'):0))};
}

export function summary(results){
  const cards=results.flatMap(r=>r.cards);
  const opportunities=results.flatMap(r=>r.opportunities);
  const critical=opportunities.filter(o=>o.critical);
  const windows=results.flatMap(r=>r.windows);
  const times=cards.map(c=>c.latency).filter(v=>v!=null);
  const late=count(cards,c=>c.late);
  const hits=count(cards,c=>c.valuable);
  const frozen=results[0]?.mode==='frozen';
  const fraction=(xs,f)=>ratio(count(xs,f),xs.length);
  return {runs:results.length,cards:cards.length,hits,opportunities:opportunities.length,
    missed:opportunities.length-hits,critical:critical.length,missedCritical:count(critical,o=>!o.hit),
    precision:ratio(hits,cards.length),criticalRecall:fraction(critical,o=>o.hit),
    late:frozen?null:late,lateRate:frozen?null:ratio(late,cards.length),early:count(cards,c=>c.early),
    duplicates:count(cards,c=>c.duplicate),misleading:count(cards,c=>c.misleading),
    stale:count(cards,c=>c.stale),staleUpdates:count(results,r=>r.staleUpdate),
    unwanted:cards.length-hits,windows:windows.length,justifiedSilence:count(windows,w=>w==='quiet'),
    disturbed:fraction(windows,w=>w==='interrupted'),appropriateSilence:fraction(windows,w=>w==='quiet'),
    depth:fraction(cards,c=>c.depth),readable:fraction(cards,c=>c.readable),
    ownership:fraction(cards,c=>c.ownership),memoryAccuracy:fraction(results,r=>r.memoryCorrect),
    medianWords:quantile(cards.map(c=>c.visibleWords),.5),expansions:null,
    latency:{n:times.length,medianMs:quantile(times,.5),p95Ms:quantile(times,.95)}};
}

export function score(rows,samples,key,grades){
  if(grades.length!==rows.length||new Set(grades.map(g=>key[g.id])).size!==rows.length)
    throw Error('Need one independent review per run');
  const results=grades.map(g=>{
    const row=rows[key[g.id]];
    if(!row)throw Error('Unknown review');
    return review(row,samples.find(c=>c.id===row.id),g);
  });
  const groups=[];
  for(const name of new Set(rows.map(r=>r.mode+'/'+r.variant))){
    const match=r=>r.mode+'/'+r.variant===name;
    const subset=rows.filter(match);
    const quiet=r=>!samples.find(c=>c.id===r.id).opportunities.length;
    const metrics=summary(results.filter(match));
    const overall=resources(subset);
    groups.push({name,...metrics,unwantedPerHour:ratio(metrics.unwanted*60,overall.minutes),
      overall,quiet:resources(subset.filter(quiet)),active:resources(subset.filter(r=>!quiet(r)))});
  }
  const comparisons=[['C','B'],['C','A'],['B','A'],['B','F']].map(([x,y])=>compare(rows,results,samples,x,y)).filter(Boolean);
  return {groups,results,comparisons};
}

// Pair by scenario and round. Resample scenarios, keeping all repetitions and
// windows together. A latency delta uses only the SAME opportunity hit by both.
export function compare(rows,results,samples,variant,base){
  const moving=results.filter(r=>r.mode==='moving');
  const candidates=moving.filter(r=>r.variant===variant);
  const pairs=candidates.map(x=>[x,moving.find(y=>y.variant===base&&y.id===x.id&&y.round===x.round)]);
  if(!pairs.length||pairs.some(p=>!p[1])||pairs.length!==moving.filter(r=>r.variant===base).length)return null;
  const ids=[...new Set(candidates.map(r=>r.id))];
  const units=ids.map(id=>pairs.filter(p=>p[0].id===id));
  const recordings=new Map(rows.filter(r=>r.mode==='moving').map(r=>[[r.id,r.variant,r.round].join('/'),r]));
  const quiet=new Set(samples.filter(c=>!c.opportunities.length).map(c=>c.id));
  function measure(group){
    const side=i=>group.map(p=>p[i]);
    const [a,b]=[summary(side(0)),summary(side(1))];
    const latency=[];
    for(const [x,y] of group)for(const c of x.cards.filter(c=>c.valuable)){
      const other=y.cards.find(d=>d.valuable&&d.match===c.match);
      if(other)latency.push(c.latency-other.latency);
    }
    const metrics={latencyDeltaMs:quantile(latency,.5)};
    for(const key of ['criticalRecall','precision','depth','readable','appropriateSilence','ownership','memoryAccuracy'])
      metrics[key]=a[key]==null||b[key]==null?null:a[key]-b[key];
    for(const kind of ['quiet','active']){
      const [x,y]=[0,1].map(i=>resources(side(i).filter(r=>quiet.has(r.id)===(kind==='quiet'))
        .map(r=>recordings.get([r.id,r.variant,r.round].join('/')))));
      for(const key of ['callsPerMin','tokensPerMin'])
        metrics[kind+'_'+key]=x[key]==null?null:ratio(x[key],y[key]);
    }
    return {metrics,pairedHits:latency.length};
  }
  const point=measure(pairs);
  const intervals={};
  if(ids.length>=2){
    let seed=2441;
    const pick=()=>Math.floor(((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/2**32)*ids.length);
    const boot=Array.from({length:1000},()=>measure(ids.flatMap(()=>units[pick()])).metrics);
    for(const key in point.metrics){
      const values=boot.map(m=>m[key]).filter(Number.isFinite);
      intervals[key]=values.length>=950?[quantile(values,.025),quantile(values,.975)]:null;
    }
  }
  return {variant,base,scenarios:ids.length,pairs:pairs.length,...point,intervals};
}
