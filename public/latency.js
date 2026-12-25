// Solo replays settle one line at a time. Compare the same set of questions
// as Replay checks, keeping silent decisions and unsolicited advice separate.
const mean=values=>values.reduce((sum,n)=>sum+n,0)/values.length;
const ms=value=>Number.isFinite(value)?Math.round(value):'-';
const seconds=value=>(value/1000).toFixed(2)+' s';
const sum=(items,read)=>items.reduce((total,item)=>total+(read(item)??0),0);

export function latencyReport(name,turns,traces){
  const questions=traces.filter(t=>turns[t.line-1]==='ask' && t.outcome==='advice');
  const rows=[];
  const lines=['Cue | '+name+' | '+traces.length+'/'+turns.length+' decisions | ms'];
  if(questions.length){
    const avg=read=>mean(questions.map(read));
    const total=avg(t=>t.totalMs);
    const slowest=questions.reduce((a,b)=>a.totalMs>b.totalMs?a:b);
    rows.push(['Answered questions',questions.length+' · mean '+seconds(total)],
      ['Slowest answer','Line '+slowest.line+' · '+seconds(slowest.totalMs)],
      ['Scheduling',seconds(avg(t=>t.queueMs))]);
    for(const [stage,label] of [['monitor','Monitor'],['answer','Writer'],['review','Review']]){
      const calls=t=>t.calls.filter(c=>c.stage===stage);
      const attempts=questions.flatMap(calls);
      if(!attempts.length)continue;
      rows.push([label,seconds(avg(t=>sum(calls(t),c=>c.ms)))]);
      // Only split complete observations. An item without a delta tells us
      // nothing about when the model began emitting text.
      const part=(title,read)=>rows.push(['↳ '+title,seconds(avg(t=>sum(calls(t),read)))]);
      if(attempts.every(c=>[c.readyMs,c.loginMs,c.threadMs].every(Number.isFinite)))
        part('Setup',c=>c.readyMs+c.loginMs+c.threadMs);
      if(attempts.every(c=>c.messageMs!=null)){
        if(attempts.every(c=>c.firstMs!=null)){
          part('Until first text',c=>c.firstMs);
          part('First to full text',c=>c.messageMs-c.firstMs);
        }else part('Until full text',c=>c.messageMs);
        if(attempts.every(c=>c.turnMs!=null))part('Turn completion',c=>c.turnMs-c.messageMs);
      }
    }
    const retry=avg(t=>sum(t.calls,c=>c.retryWaitMs));
    if(retry)rows.push(['Retry wait',seconds(retry)]);
    rows.push(['Validation',seconds(avg(t=>t.validationMs??0))],
      ['Browser update',seconds(avg(t=>t.uiMs))]);
    lines.push(...rows.map(([key,value])=>key+' '+value));
  }
  // A fixed field list keeps the clipboard limited to numeric measurements
  // and known replay/model labels. Never serialize the decision event.
  lines.push('Line kind outcome total queue readyWait gate planned work validation UI',
    ...traces.map(t=>[t.line,turns[t.line-1],t.outcome,ms(t.totalMs),ms(t.queueMs),
      ms(t.readyWaitMs),t.gate,ms(t.plannedMs),ms(t.workMs),ms(t.validationMs),ms(t.uiMs)].join(' ')),
    'Line stage model effort call ready login thread ack firstText fullText turn retryWait in cached out reasoning');
  for(const t of traces)for(const c of t.calls){
    lines.push([t.line,c.stage,c.model,c.effort,...[c.ms,c.readyMs,c.loginMs,c.threadMs,c.ackMs,
      c.firstMs,c.messageMs,c.turnMs,c.retryWaitMs,c.inputTokens,c.cachedInputTokens,
      c.outputTokens,c.reasoningOutputTokens].map(ms)].join(' '));
  }
  lines.push('Mean rows cover answered questions. Indented times are subsets.',
    'readyWait and planned are within queue. ack, firstText, fullText and turn are offsets from turn/start. - means unavailable.');
  return {rows,text:lines.join('\n')};
}
