// Opt-in model check. Only synthetic speech reaches Codex. No model grades the replies.
import { Codex } from '../codex.mjs';
import { Session, script } from '../session.mjs';

// Only the final turn is graded for timing. Setup turns share the same session.
const handoff=[1,3];
const cases=[
  {name:'Approval covered',lines:script.slice(9,11)},
  {name:'Action accepted',lines:['Pode mandar o orçamento para a Ana hoje?', 'Sim, vou enviar a proposta para ela ainda hoje.']},
  {name:'Simple question',lines:['What does an HTTP 404 response mean?'],
    check:'Answer the question directly.'},
  {name:'Uncertain deadline',lines:['We need the final artwork before printing. Nobody knows when it will arrive.', 'What delivery date can we promise?'],
    check:'Explain what sets the earliest delivery date without inventing a date or duration.'},
  {name:'Success measure after an approval requirement',setup:[
    {lines:script.slice(0,3),sources:handoff},
    {lines:script.slice(3,7),sources:handoff},
    {lines:script.slice(7,9),sources:handoff},
    {lines:script.slice(9,12),sources:handoff}
  ],lines:script.slice(12,14),sources:handoff,
    check:'Distinguish finishing without help from reducing delays. Suggest a direct comparison in the spoken line.'},
  {name:'Both measures covered',lines:[script[0],script[2],script[13],
    'We will also compare the time from handoff to first action before and after the trial. I will record both.']},
  {name:'New topic',setup:[{lines:script.slice(0,3),sources:handoff}],
    lines:['That trial is over. Moving on to billing.', 'We send duplicate invoices.', 'Each order should have one invoice.',
      'How do we prevent duplicates on retries?'],sources:[5,6],
    check:'Address duplicate invoices without bringing the trial back.'},
  {name:'Changed constraint',lines:['A Ana vai aprovar o pedido hoje.', 'A Ana entrou de férias e só volta depois do prazo.'],
    check:'Explain the approval risk in Portuguese without assuming someone else can approve.'}
];

const engine=new Codex();
async function run(scenario){
  const events=[];
  let finish,fail;
  const session=new Session(event=>{
    events.push(event);
    if(event.failed || event.type==='error')fail(Error(event.text));
    if(event.type==='idle')finish();
  },{engine,delay:0,interval:0});
  try{
    for(const {lines,sources} of [...(scenario.setup??[]),scenario]){
      events.length=0;
      await new Promise((resolve,reject)=>{
        finish=resolve;
        fail=reject;
        if(!session.input)session.receive({type:'start',input:'script',profile:'conversation',advice:true});
        for(const line of lines)session.final(line);
      });
      const outcome=events.find(e=>['wait','quiet','advice'].includes(e.type));
      if(!outcome)throw Error('No valid decision or reply');
      console.log(lines.join('\n'), '—', outcome.type);
      if(sources){
        const memory=events.find(e=>e.type==='memory');
        const actual=[memory?.problem.segment,memory?.objective.segment];
        console.log('Problem and outcome segments — expected %s, got %s',sources.join(', '),actual.join(', '));
        if(actual.some((segment,i)=>segment!==sources[i]))process.exitCode=1;
      }
      if(outcome.card)console.log(outcome.card);
    }
    return events.some(e=>e.type==='advice');
  } finally {
    session.end();
  }
}

try{
  await engine.ready();
  for(const scenario of cases){
    const {name,check}=scenario;
    console.log('\n%s — %s on the final turn',name,check?'expect a reply':'expect silence');
    const replied=await run(scenario);
    if(replied!==Boolean(check))process.exitCode=1;
    if(check)console.log(check);
  }
  const candidate={title:'Check the approver’s availability',body:'Find a time when the approver can review the change.',
    say:'I can check their calendar.',evidence:'sign off on the change'};
  for(const [line,expected] of [[script[10],'drop_answered'],['Our lead handles it.','show']]){
    const decision=await engine.decide('review',{
      control:{profile:'conversation',mode:'Direct reply'},earlier:script.slice(8,10),candidate,newer:[line]
    },new AbortController().signal);
    console.log('\nReview — %s (expected %s, got %s)',line,expected,decision);
    if(decision!==expected)process.exitCode=1;
  }
} finally {
  engine.close();
}
