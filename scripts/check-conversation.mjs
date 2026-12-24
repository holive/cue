// Opt-in model check. Only synthetic speech reaches Codex. No model grades the replies.
import { Codex } from '../codex.mjs';
import { Session, script } from '../session.mjs';

// A missing criterion means that the speakers have already settled the point.
const cases=[
  {name:'Approval covered',lines:script.slice(9,11)},
  {name:'Action accepted',lines:['Pode mandar o orçamento para a Ana hoje?', 'Sim, vou enviar a proposta para ela ainda hoje.']},
  {name:'Simple question',lines:['What does an HTTP 404 response mean?'],
    check:'Answer the question directly.'},
  {name:'Uncertain deadline',lines:['We need the final artwork before printing. Nobody knows when it will arrive.', 'What delivery date can we promise?'],
    check:'Explain what sets the earliest delivery date without inventing a date or duration.'},
  {name:'Success measure',lines:[script[0],script[2],script[12],script[13]],sources:[1,2],
    check:'Distinguish finishing without help from reducing delays. Suggest a way to check the delay.'},
  {name:'Changed constraint',lines:['A Ana vai aprovar o pedido hoje.', 'A Ana entrou de férias e só volta depois do prazo.'],
    check:'Explain the approval risk in Portuguese without assuming someone else can approve.'}
];

const engine=new Codex();
async function run(lines){
  const events=[];
  let session;
  try{
    await new Promise((resolve,reject)=>{
      session=new Session(event=>{
        events.push(event);
        if(event.failed || event.type==='error')reject(Error(event.text));
        if(event.type==='idle')resolve();
      },{engine,delay:0});
      session.receive({type:'start',input:'script',profile:'conversation',advice:true});
      for(const line of lines)session.final(line);
    });
    const outcome=events.find(e=>['wait','quiet','advice'].includes(e.type));
    if(!outcome)throw Error('No valid decision or reply');
    return {outcome,memory:events.find(e=>e.type==='memory')};
  } finally {
    session?.end();
  }
}

try{
  await engine.ready();
  for(const {name,lines,check,sources} of cases){
    const {outcome:{type,card},memory}=await run(lines);
    const match=Boolean(card)===Boolean(check);
    if(!match)process.exitCode=1;
    console.log('\n%s — %s (%s)',name,check?'expect a reply':'expect silence',type);
    console.log(lines.join('\n'));
    if(sources){
      const actual=[memory?.problem.segment,memory?.objective.segment];
      console.log('Problem and outcome segments — expected %s, got %s',sources.join(', '),actual.join(', '));
      if(actual.some((segment,i)=>segment!==sources[i]))process.exitCode=1;
    }
    if(check)console.log(check);
    if(card)console.log(card);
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
