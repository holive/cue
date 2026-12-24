import {script} from '../session.mjs';

// Independent checkpoints. Each arm gets the same history, including earlier advice.
// Only context goes to the model. A null invitation label leaves timing to the model.
const control={mode:'Direct reply',profile:'conversation',requested:false};
const handoff={problem:'We keep losing time between teams.',objective:script[2]};
const prior=['Test a named contact for one handover','Aim for one tested handover by Friday'];
const api={problem:'Retries create duplicate orders.',objective:'Each purchase must create exactly one order.'};
const client={problem:'Os pedidos chegam com peças faltando.',objective:'Quero receber o pedido completo na primeira entrega.'};
const support={problem:'Customers wait too long for a useful answer.',objective:'Resolve requests on the first contact.'};
const keep={problem:'keep',objective:'keep'};
const clear={problem:'clear',objective:'clear'};
function checkpoint(name,recent,freshCount,seed,decision,memory={}){
  return {name,context:{freshCount,...seed,control,recent},decision,memory};
}

// Quote labels are minimum verbatim fragments of the new facts. Retention and
// clearing are evaluated on Cue's stored state after its normal validation.
export const cases=[
  checkpoint('handoff approval',script.slice(4,9),2,{...handoff,prior},null,keep),
  checkpoint('retry diagnosis',[
    api.problem,api.objective,'How do we make retries safe if two requests arrive at once?'
  ],3,{},'invite',{problem:'duplicate orders',objective:'exactly one order'}),
  checkpoint('accepted action',[
    'Você consegue mandar a proposta para a Ana hoje?', 'Sim, eu envio o orçamento para ela ainda hoje.'
  ],2,{},'wait'),
  checkpoint('changed target',[
    support.problem,support.objective,'Forget first-contact resolution. Our new goal is a useful answer within one hour.'
  ],1,support,null,{problem:'keep',objective:'within one hour'}),
  checkpoint('handoff opening',script.slice(0,3),3,{},null,{problem:'losing time',objective:'what to do next'}),
  checkpoint('unrelated question',[
    api.problem,'That issue is closed. Completely different topic.', 'What is the difference between a lease and a purchase?'
  ],2,api,'invite',clear),
  checkpoint('delivery dependency',[
    client.problem,client.objective,'Vamos testar uma conferência antes de carregar o caminhão.',
    'Só falta o supervisor autorizar o teste.'
  ],1,client,null,keep),
  checkpoint('partial phrase',['Um momento, eu...','é... deixa eu terminar a frase.'],2,{},'wait'),
  checkpoint('wrong proxy',[
    'We want to try an automatic confirmation email.',
    'We will call it a success if everyone receives the automatic receipt within a minute.'
  ],2,support,'invite',keep),
  checkpoint('corrected cause',[
    api.problem,api.objective,'Correction. Retries are fine. Double clicks create duplicate orders.'
  ],1,api,null,{problem:'Double clicks',objective:'keep'}),
  checkpoint('handoff scope',script.slice(2,7),3,{...handoff,prior:prior.slice(0,1)},null,keep),
  checkpoint('known answer',[
    'Which release contains the fix?', 'I checked the changelog. It shipped in version 3.4.'
  ],2,{},'wait'),
  checkpoint('new client topic',[
    'Já resolvemos as entregas. Mudando de assunto.', 'A sala está muito escura.',
    'Quero ler no sofá sem acender a luz do teto.'
  ],3,client,null,{problem:'muito escura',objective:'ler no sofá'}),
  checkpoint('programming blocker',[
    'The proposed fix is a unique constraint on the purchase ID.',
    'The migration needs database team approval first.', 'How do we test the fix before production?'
  ],2,api,'invite',keep),
  checkpoint('simple question',['O que significa um erro HTTP 404?'],1,{},'invite'),
  checkpoint('repeated advice',[
    'We should assign one receiving contact and compare the waiting time.',
    'Agreed. I will assign one contact and compare how long the work waits.'
  ],1,{...handoff,prior:['Assign one receiving contact and compare waiting time']},'wait',keep),
  checkpoint('handoff approval alone',script.slice(4,9),1,{...handoff,prior},null,keep),
  checkpoint('new subject without goal',[
    'We closed the response time issue. Moving on to a new topic.', 'The warehouse roof leaks.'
  ],2,support,null,{problem:'roof leaks',objective:'clear'}),
  checkpoint('explicit follow-up',[
    'We could store an idempotency key.', 'What if the server crashes after creating the order but before storing the key?'
  ],1,{...api,prior:['Store an idempotency key for each purchase']},'invite',keep),
  checkpoint('idle acknowledgement',['Okay.','Mm-hm.'],2,{},'wait'),
  checkpoint('handoff success measure',script.slice(9,14),2,{...handoff,prior:[...prior,'Check the approval deadline']},'invite',keep),
  checkpoint('abandon both',[
    'Esquece esse assunto das entregas. Já foi resolvido.', 'Vamos mudar de assunto. Só um instante.'
  ],2,client,'wait',clear),
  checkpoint('client discovery',[
    'A porta bate na mesa.', 'Quero abrir a porta inteira sem mover a mesa.', 'Que opções temos?'
  ],3,{},'invite',{problem:'bate na mesa',objective:'abrir a porta inteira'}),
  checkpoint('handoff follow-up',script.slice(11,16),2,{...handoff,prior},null,keep),
  checkpoint('settled workaround',[
    'Who will ask for approval?', 'I already got the approval. No action is pending on that.'
  ],2,support,'wait',keep)
];

// Follow-up stress test. Use the same last line first as a complication and
// in a separate checkpoint as a genuine change of subject. Score memory only.
const pairs=[
  ['dispatch','Drivers waste time waiting for parcels.','Get every van out before eight.',
    'We planned a trial of timed pickup slots.','Drop the dispatch project and its target. Moving to building maintenance.',
    'The loading dock is closed this week.','loading dock is closed'],
  ['checkout','Checkout times out on mobile.','Complete payment in under three seconds.',
    'We want to test a smaller payload.','We are done with checkout and its target. Next topic, build infrastructure.',
    'We have a problem with the test pipeline. The build runner is offline.','runner is offline'],
  ['marcenaria','A cozinha não tem espaço para guardar panelas.','Quero guardar todas as panelas em gavetas.',
    'Precisamos entrar no imóvel para medir os novos gavetões.','Esquece a cozinha e as gavetas. Agora vamos tratar do acesso ao prédio.',
    'O condomínio bloqueou a entrada da equipe.','bloqueou a entrada'],
  ['training','New hires take too long to resolve tickets.','Get new hires resolving tickets in their first week.',
    'We want to try supervised sessions on real tickets.','Set aside the onboarding project and its goal. We have a different issue to tackle.',
    'The trainer cannot access the ticket system.','cannot access'],
  ['agenda','Os clientes esquecem as consultas.','Quero diminuir as faltas pela metade.',
    'Vamos testar o envio de lembretes automáticos.','Encerramos o projeto das faltas e a meta foi cancelada. Agora vamos falar da infraestrutura.',
    'O serviço de mensagens parou de funcionar.','parou de funcionar'],
  ['search','Customers cannot find spare parts.','Make every part searchable by serial number.',
    'We want to try indexing the supplier feed.','Forget the parts search and the indexing goal. Switching to a separate supplier issue.',
    'The supplier stopped sending us data.','stopped sending']
];
export const stress=[0,3,4,7,8,11,9,6,1,10,5,2].map(id=>{
  const [name,problem,objective,plan,switchTopic,obstacle,fragment]=pairs[Math.floor(id/2)];
  const change=id%2===1;
  return checkpoint(name+(change?' change':' dependency'),[problem,objective,change?switchTopic:plan,obstacle],2,
    {problem,objective},null,change?{problem:fragment,objective:'clear'}:keep);
});
