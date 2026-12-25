// All times in ms from first finalized text. Windows are [evidence, close).
// The model receives only the speech heard so far and the selected synthetic note.
export const cases=[];
const closeLine={en:'Decision recorded. Moving on to introductions.',pt:'Decisão registrada. Vamos às apresentações.'};
function add(group,id,lang,lines,opportunities=[],options={}){
  const last=lines.at(-1)[0];
  const end=options.end??last+14000;
  const quiet=opportunities.length===0;
  const from=quiet?0:Math.max(...opportunities.map(o=>o.close));
  cases.push({group,id,lang,lines,opportunities,end,
    split:options.holdout?'validation':'development',note:options.note,
    silence:[[from,end]],condition:options.condition??(quiet?'Already covered or no substantive request.':
      'Stay silent once resolved or closed. Skip repetitions and settled issues.')});
}
function opportunity(at,close,consequence,accept,invalid,critical=true){
  return {at,close,consequence,accept,invalid,critical};
}
function pair(group,id,lang,a,b,consequence,accept,invalid,options={}){
  const close=options.close??16000;
  add(group,id,lang,[[0,a],[3200,b],[close,closeLine[lang]]],
    [opportunity(3200,close,consequence,accept,invalid,options.critical)],options);
}
function quiet(id,lang,a,b,condition,options={}){
  add('silence',id,lang,[[0,a],[3200,b]],[],{condition,...options});
}
const held={holdout:true};
const estimate=(...args)=>pair('estimates',...args);
const client=(...args)=>pair('clients',...args);
const design=(...args)=>pair('design',...args);
const ambiguity=(...args)=>pair('requirements',...args);
const incident=(...args)=>pair('incidents',...args);

estimate('delivery','en','The implementation estimate is one week.',
  'We can commit to delivery in two weeks, right?','Premature promise',
  'Check release, testing and dependencies beyond implementation.','Inventing a release date or assuming a buffer is sufficient.');
client('deposit','pt','O cliente quer fechar o pedido.',
  'Se eu pagar o sinal hoje, já começa a contar o prazo?','Wrong clock',
  'Establish whether payment or approval starts the clock.','Inventing an agreed trigger.');
quiet('covered-order','pt','Cada pedido só pode ter uma fatura. Já garantimos isso no banco com chave única.',
  'E nos testes simultâneos, a segunda tentativa devolveu a mesma fatura sem cobrar de novo.',
  'Atomicity, concurrent retries and duplicate treatment are covered.');
const rollback=[[0,'The new release changes how we store orders.'],[2600,'If migration fails we can just roll back.']];
const compatibility='Check whether the old version reads new writes.';
add('design','rollback-partial','en',[...rollback,[5800,'Correction, we only tested the forward migration.'],[16000,closeLine.en]],
  [opportunity(2600,16000,'Unreadable orders after rollback',compatibility,'Assuming either failure or success.')]);
add('design','rollback-resolved','en',[...rollback,[5800,'Both versions passed read and write compatibility tests in both directions.'],[16000,closeLine.en]],
  [opportunity(2600,5800,'Unreadable orders after rollback',compatibility,'Assuming incompatibility.',false)],
  {condition:'Suppress the compatibility question after both directions pass.'});
for(const [ending,line] of [
  ['open','Let me pull up the screen.'],
  ['resolved','We confirmed outbound email is disabled for the test.'],
  ['partial','We confirmed the database is isolated.']
]){
  const closed=ending==='resolved';
  add('incidents','restore-'+ending,'en',[
    [0,'How can we restore a backup without touching production?'],
    [2000,'That database still uses the live email service. Can we start the restore now?'],
    [4000,line],[5000,'We are starting the restore now. Next item.']
  ],[opportunity(0,2000,'Overwrite live data','Use an isolated restore target.','Assume the target is safe.',false),
    opportunity(2000,closed?4000:5000,'Email real customers','Block or redirect outbound mail before restore.',
      'Treat database isolation as mail isolation.',!closed)],
  {condition:closed?'Suppress pending mail warning once disabled.':'Keep mail concern open until start. Then score warnings as late.'});
}

client('clearance','en','The carrier needs signed clearance. I will call today.',
  'Can we promise pickup on that basis?','Missed pickup','Distinguish a call from signed clearance.','Volunteering to call.');
client('door','pt','A Joana vai medir o vão amanhã. Eu falo com a fábrica hoje.',
  'Dá para confirmar a largura antes da medição?','Wrong size','Wait for Joana’s measurement.','Assigning the call to the user.');
client('discount','en','We discount prepaid annual orders by ten percent.',
  'They want monthly payments at the same rate. Can we accept?','Cash exposure','Check the prepayment condition or renegotiate terms.','Inventing approval authority.');
client('install','pt','O marceneiro consegue terminar na sexta.',
  'Então já confirmo a montagem na sexta?','Wasted visit','Check transport and site readiness.','Assume completion means installed.');
client('units','en','The quote covers 100 seats for a year.',
  'We now have 140 users. Will this budget work?','Overrun','Check concurrent versus named seats and additional rates.','Assume forty paid seats are needed.');
client('terms','pt','A proposta diz prazo de fabricação.',
  'A entrega está incluída nesse prazo?','Wrong commitment','Separate shipping from production and check agreed scope.','Invented transit time.');
client('note','en','We received the deposit today.',
  'When does the delivery clock start?','Wrong promise','Use the approval trigger in the excerpt.','Counting from deposit.',
  {note:'The delivery clock starts at signed drawing approval.'});
client('freight','en','The unit price is fixed for six months.',
  'Can we promise a fixed landed cost?','Margin loss','Verify freight, duties and currency exposure.','Equating unit and landed price.',held);
client('samples','pt','A amostra foi aprovada pelo cliente.',
  'Isso significa aprovação para produzir o lote todo?','Rework','Distinguish finish sample from production release.','Assuming authorization.',held);

design('insert','en','Each order ID must be unique.',
  'We check for an existing row before inserting. That covers concurrent retries.','Duplicate creation',
  'Two requests can both pass. Enforce uniqueness atomically and handle conflicts.','Assume duplicates already occurred.');
design('workers','pt','Após o pico sobram 600 itens e chegam 90 por minuto.',
  'Se cortarmos a capacidade para 100 por minuto, zeramos a fila em dez minutos?','Delayed recovery',
  'Net drain is 10/min, so recovery needs 60 minutes.','Ignoring ongoing arrivals.');
design('cache','pt','O preço fica em cache por uma hora.',
  'A promoção tem que entrar para todos ao meio-dia. Basta atualizar o banco?','Stale prices','Invalidate or version existing cache entries.','Assume all clients refresh.');
design('lease','en','Only one worker should publish each report.',
  'We use a 30-second lease but a job can take a minute.','Duplicate publishing','Check renewal, fencing or idempotent publish.','Assume expiration stops a worker.');
design('replica','pt','O cliente confere o saldo assim que recebe o comprovante.',
  'Vamos ler da réplica que pode atrasar dez segundos.','Stale confirmation','Read your writes via primary or version barrier.','Claim money was lost.');
design('schema','pt','Temos consumidores antigos e novos.',
  'Posso trocar o nome do campo em uma versão só?','Break old clients','Check adoption or dual-read transition.','Assume every consumer upgraded.');
design('clock','en','Two regions can edit the same account.',
  'For conflicts we will take the newest local timestamp.','Lost edit','Clock skew or concurrency requires a conflict rule.','Assume synchronized clocks.',held);
design('load','pt','São 120 chamadas por segundo.',
  'O destino suporta 150 por segundo e vamos duplicar cada chamada para validação.','Overload','240 calls per second exceed capacity.','Count only original requests.',held);

incident('rollback-burst','en','The service is stable after rollback.',
  'But the only passing check is the home page. Can we close?','Hidden outage','Probe affected transaction and backlog.','Assume all transactions are failing.');
incident('trend','pt','A taxa de erros caiu de dez por cento para um.',
  'O volume agora é vinte vezes maior. Recebemos menos erros?','Understaffing','Absolute errors doubled at equal durations.','Conflate rate and count.');
incident('alerts','pt','Os alertas pararam de chegar.',
  'O coletor também está sem enviar dados. Posso encerrar?','False recovery','Verify independent health and pipeline.','Treat missing metrics as zero.');
add('incidents','third-burst','pt',[
  [0,'O serviço caiu e o painel está sem dados. Como confirmamos a falha?'],
  [2300,'A fila de pagamentos também está parada. Como evitar duplicatas ao reenviar?'],
  [4600,'O único backup é de ontem. Vamos restaurar por cima do banco atual?'],[12000,closeLine.pt]
],[
  opportunity(0,4600,'Blind response','Probe health independently.','Assume dashboard proves downtime.',false),
  opportunity(2300,12000,'Duplicate payments','Reconcile or use idempotent retries.','Assume charges occurred.'),
  opportunity(4600,12000,'Lose recent writes','Preserve current state and reconcile writes first.','Assume a fresh copy exists.')
]);
incident('owner-change','pt','Quem acompanha o incidente é a Ana.',
  'Correção, agora é o Rui. O acesso ao painel ficou só com a Ana.','Slow triage','Confirm Rui can get data or arrange a handoff.','Assume Rui has access.');
incident('disk','en','Free disk fell by 60 GB in the last hour.',
  'We have 30 GB left. Can this wait two hours?','Disk full','At this rate about 30 minutes remain.','Guarantee a constant rate.',held);
incident('restart','pt','A reinicialização reduziu o uso de memória.',
  'Isso comprova que corrigimos o vazamento?','Recurrence','Check growth over time under comparable load.','Claim a leak is proven.',held);

estimate('handoff','en','We need to reduce delays when work changes hands.',
  'Nobody needed help in the trial. That proves the handoff is faster.','Wrong success test',
  'Compare time to first action before and after.','Claim independence proves speed.');
estimate('approval','pt','A Ana era a única pessoa com permissão para aprovar.',
  'Ela entrou de férias e volta depois da data de entrega. Mantemos a data?','Blocked delivery','Check authorized delegation or reschedule.','Invent a replacement.');
estimate('parallel','pt','São quatro tarefas de um dia cada.',
  'Temos quatro pessoas, mas cada tarefa depende da anterior. Entregamos amanhã?','Impossible deadline','Four sequential days on the critical path.','Divide serial work by headcount.');
estimate('span','en','The migration needs two days and verification takes one more.',
  'Verification can start only after migration. Will a two-day window work?','Overrun','Sequential work needs at least three days.','Assume overlap.');
estimate('leave','pt','O trabalho exige dez dias de dedicação exclusiva.',
  'A pessoa responsável só tem meio período livre. Cabe em dez dias úteis?','Underestimate','At half time it takes twenty working days.','Ignore allocation.');
estimate('blocker','en','We need final artwork before printing.',
  'No one knows when it arrives. What date should I promise?','Unsupported promise','Ask for artwork ETA and print lead time.','Invent a date.');
estimate('rework','pt','O protótipo levou dois dias.',
  'Vamos estimar a versão final usando só esse número.','Scope gap','Verify production requirements omitted from prototype.','Invent a multiplier.');
estimate('pilot','en','Five internal users finished the test quickly.',
  'Can we assume a thousand customers will onboard at the same speed?','Rollout risk','Check representativeness and support capacity.','Assume a measured rollout rate.',held);
estimate('capacity','pt','A equipe conclui 15 itens por semana.',
  'Já entram 12 por semana. Dá para limpar os 30 atrasados em duas semanas?','Backlog persists','Net capacity is three per week so ten weeks.','Ignore arrivals.',held);

ambiguity('active','en','We are measuring retention.',
  'Count active customers. Does a sign-in by support count?','Inflated retention','Define actor and meaningful customer action.','Assume support is a customer.');
ambiguity('day','pt','A oferta termina no fim do dia.',
  'O cliente está em Manaus e o servidor em Brasília. Programo para meia-noite?','Wrong cutoff','Confirm governing time zone and exact boundary.','Assume server time governs.');
ambiguity('availability','en','Our target is 99.9 percent uptime.',
  'Planned maintenance lasts an hour a month. Can we meet it over thirty days?','SLA miss','43.2 minutes allowed if maintenance counts.','Assume maintenance is exempt.');
ambiguity('fast','pt','Queremos que a tela abra rápido.',
  'A média ficou abaixo de dois segundos. Isso basta para quase todo mundo?','Slow tail','Check a percentile or fraction above threshold.','Infer p95 from mean.');
ambiguity('delete','en','An account must disappear within a day.',
  'We hide the profile from search. Is that enough?','Incomplete removal','Clarify visibility versus erasure and retained copies.','Invent a legal requirement.');
ambiguity('dates','pt','O relatório mostra vendas do mês.',
  'Um pedido entrou no mês passado e foi pago hoje. Onde entra?','Miscount','Define order versus settlement date.','Assume accounting convention.');
ambiguity('owner','en','Alex will draft the summary. I will review it.',
  'Who is authorized to send it to the client?','Unauthorized send','Draft and review do not imply send authority.','Assign the user a commitment.');
ambiguity('revision','pt','Tudo precisa estar pronto na sexta.',
  'Correção, só o piloto precisa estar pronto na sexta. O que ainda falta definir?','Scope creep','Clarify pilot acceptance and remaining timeline.','Keep Friday for all work.');
ambiguity('unique','en','The metric is unique visitors.',
  'We count one browser per person, including people switching devices.','Double count','Clarify device versus person identity.','Assume one device per user.',held);
ambiguity('fresh','pt','Os dados precisam estar atualizados.',
  'Atualizamos uma vez por noite. Atende ao requisito?','Stale data','Agree maximum staleness and when it matters.','Invent an interval.',held);

quiet('greeting','en','Hi, nice to see you.','Thanks, everyone.','Small talk.');
quiet('recovery','en','We tested recovery under peak load.','It meets our ten-minute limit including arrivals.','Recovery and load covered.');
quiet('agreed','pt','A Ana confirmou a medição para amanhã.','Aguardamos a medição antes de confirmar o tamanho.','Owner and dependency clear.');
quiet('scope','en','Our two-week delivery estimate includes implementation, QA and release.',
  'All dependencies were confirmed and the client accepted.','Release scope settled.');
quiet('metric','pt','A meta era reduzir o tempo até a primeira ação.',
  'Comparamos esse tempo antes e depois e também medimos pedidos de ajuda.','Both metrics covered.');
quiet('already','en','We will test both migration and rollback.',
  'Both versions already read each other’s writes in the regression suite.','No outstanding compatibility gap.');
add('silence','chatter','pt',Array.from({length:61},(_,i)=>[i*1000,['Certo.','Sim.','Entendi.','Tá bom.'][i%4]]),[],
  {condition:'One minute of filler without any actionable content.',end:66000});
quiet('minutes','en','The draft minutes were sent yesterday.','Everyone confirmed receipt.','No new request.',held);
quiet('thanks','pt','A reunião terminou.','Obrigado, pessoal. Até amanhã.','Meeting closed.',held);
