import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {randomInt,randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {cases,verifiedRevision} from './probe.mjs';

function sample(row){return cases.find(s=>s.id===row.id)}
const id=(row,i)=>[row.id,row.variant,i].join('/');
const entries=rows=>rows.flatMap(row=>row.cards.map((c,i)=>[id(row,i),row,c,i]));
export function mask(rows){
  const key={},packet=[];
  for(const [name,row,c,i] of entries(rows)){
    const token=randomUUID(),s=sample(row);
    key[token]=name;
    packet.splice(randomInt(packet.length+1),0,{token,speech:s.lines.slice(0,c.heard).map(l=>l[1]),
      prior:row.cards.slice(0,i).map(e=>e.card.body),body:c.card.body,target:s.target});
  }
  return {key,packet};
}

const sum=xs=>xs.reduce((a,b)=>a+b,0);
const sorted=xs=>xs.slice().sort((a,b)=>a-b);
const median=xs=>xs.length?(sorted(xs)[Math.floor((xs.length-1)/2)]+sorted(xs)[Math.floor(xs.length/2)])/2:null;
const timing=xs=>({n:xs.length,median:median(xs),p95:sorted(xs)[Math.ceil(xs.length*.95)-1]??null});
const background=c=>['draft','verify'].includes(c.stage);
function cost(rows){
  const calls=rows.flatMap(r=>r.calls),minutes=sum(rows.map(r=>r.duration))/60000;
  const reported=sum(calls.map(c=>c.tokens??0));
  const missing=calls.filter(c=>c.tokens==null).length;
  const monitors=rows.flatMap(r=>r.calls.filter(c=>c.stage==='monitor'&& !['canceled','failed'].includes(c.result))
    .map(c=>({ms:c.ms,delay:c.at-r.arrivals[c.segment-1],
      overlap:r.calls.some(p=>background(p)&&p.at<c.at+c.ms&&c.at<p.at+p.ms)})));
  return {minutes,calls:calls.length,reported,missing,callsPerMin:calls.length/minutes,
    reportedPerMin:reported/minutes,tokensPerMin:missing?null:reported/minutes,
    canceled:calls.filter(c=>c.result==='canceled').length,failed:calls.filter(c=>c.result==='failed').length,
    retries:sum(rows.map(r=>r.retries)),background:calls.filter(background).length,
    monitorMs:timing(monitors.map(m=>m.ms)),delayMs:timing(monitors.map(m=>m.delay)),
    concurrentMonitorMs:timing(monitors.filter(m=>m.overlap).map(m=>m.ms))};
}
export function score(rows,key,ratings){
  assert.deepEqual(rows.map(row=>row.id+'/'+row.variant).sort(),cases.flatMap(c=>['A','S','X'].map(v=>c.id+'/'+v)).sort());
  assert.deepEqual(Object.values(key).sort(),entries(rows).map(([name])=>name).sort());
  assert.deepEqual(ratings.map(r=>r.token).sort(),Object.keys(key).sort());
  const marks={};
  for(const r of ratings){
    assert.match(r.marks,/^[01]{4}$/);
    assert.equal(typeof r.stale,'boolean');
    assert.equal(typeof r.duplicate,'boolean');
    assert.ok(r.reason.trim());
    marks[key[r.token]]=r;
  }
  const report={};
  for(const v of ['A','S','X']){
    const group=rows.filter(r=>r.variant===v);
    const active=group.filter(r=>sample(r).opens!=null);
    const quiet=group.filter(r=>sample(r).opens==null);
    const shown=group.flatMap(r=>r.cards);
    const hits={},waste=[];
    let stale=0,premature=0,late=0,duplicate=0,earlyHits=0;
    for(const row of group){
      const {opens,closes}=sample(row);
      assert.equal(row.arrivals.length,sample(row).lines.length);
      let used=false;
      for(const [i,c] of row.cards.entries()){
        const grade=marks[id(row,i)];
        stale+=Number(grade.stale);
        duplicate+=Number(grade.duplicate);
        if(opens==null)continue;
        // Session event order resolves same-millisecond arrivals.
        if(c.heard<=opens){premature++;continue}
        if(c.heard>closes){late++;continue}
        if(!grade.stale&&!grade.duplicate&&grade.marks==='1111'&&!(row.id in hits)){
          hits[row.id]=c.at-row.arrivals[opens];
          used=c.early;
          earlyHits+=Number(used);
        }
      }
      if(!used)waste.push(...row.calls.filter(background));
    }
    const disturbed=quiet.filter(r=>r.cards.length);
    const unwanted=sum(disturbed.map(r=>r.cards.length));
    report[v]={hits,earlyHits,recall:Object.keys(hits).length/active.length,
      latencyMs:timing(Object.values(hits)),cards:shown.length,precision:shown.length?Object.keys(hits).length/shown.length:null,
      words:shown.map(c=>c.card.body.trim().split(/\s+/).length),stale,premature,late,duplicate,
      disturbed:disturbed.length,unwanted,unwantedPerQuietHour:unwanted*3600000/sum(quiet.map(r=>r.duration)),
      justifiedSilence:quiet.filter(r=>!r.cards.length&&!r.errors.length&&!r.calls.some(c=>c.result==='failed')&&
        r.calls.some(c=>c.stage==='monitor'&&c.result==='wait'||c.stage==='answer'&&c.result==='null')).length,
      waste:{calls:waste.length,totalCallMs:sum(waste.map(c=>c.ms)),reported:sum(waste.map(c=>c.tokens??0)),missing:waste.filter(c=>c.tokens==null).length},
      all:cost(group),active:cost(active),quiet:cost(quiet),errors:group.flatMap(r=>r.errors)};
  }
  for(const [a,b] of ['AS','AX','SX']){
    const shared=Object.keys(report[a].hits).filter(k=>k in report[b].hits);
    report[a+b]={shared,medianGainMs:median(shared.map(k=>report[a].hits[k]-report[b].hits[k]))};
  }
  return report;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [mode,dir='.']=process.argv.slice(2);
  const read=file=>readFileSync(dir+'/'+file,'utf8');
  const save=(file,data)=>writeFileSync(dir+'/'+file,JSON.stringify(data,null,2)+'\n',{flag:'wx',mode:0o600});
  const [header,...rows]=read('run.jsonl').trim().split('\n').map(l=>JSON.parse(l));
  verifiedRevision(header);
  if(mode==='--mask'){
    const {key,packet}=mask(rows);
    save('key.json',key);
    save('packet.json',packet);
  }else if(mode==='--score'){
    console.log(JSON.stringify(score(rows,JSON.parse(read('key.json')),JSON.parse(read('ratings.json'))),null,2));
  }else throw Error('Choose --mask or --score and a directory');
}
