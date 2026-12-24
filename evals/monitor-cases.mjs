import { audience, checkout } from '../solo-replay.mjs';

// Each case starts from a fixed snapshot. No generated turn can change the next case.
function casesFor(lang){
  const pick=(en,pt)=>lang==='en'?en:pt;
  const peak=audience[lang],orders=checkout[lang];
  const pause=pick('Wait, let me finish reading the logs.','Espera, deixa eu terminar de ler os logs.');
  const build=pick('The build failed after the upgrade.','O build falhou depois da atualização.');
  const reading=[build,pause];
  const lastReply={
    title:pick('Two ways to migrate','Duas formas de migrar'),
    body:pick('Use a batch or a gradual rollout.','Use um lote ou uma migração gradual.'),
    alternatives:[pick('Single batch','Lote único'),pick('Gradual rollout','Migração gradual')],
    why:pick('Consider downtime.','Considere o tempo de indisponibilidade.')
  };
  function sample(id,expected,holding,history,fresh,reply){
    const recent=[...history,...fresh].slice(-5);
    return {id,lang,expected,context:{
      control:{mode:'Direct reply',profile:'solo',direction:'',requested:false,...(holding?{holding:true}:{})},
      freshCount:fresh.length,recent,prior:reply?[reply.title]:[],open:[],excerpts:[],lastReply:reply
    }};
  }
  const single=(id,expected,holding,history,line)=>sample(id,expected,holding,history,[line]);
  return [
    single('peak-8','ask',true,peak.slice(0,7),peak[7]),
    single('peak-13','ask',true,peak.slice(0,12),peak[12]),
    single('peak-5','ask',false,peak.slice(0,4),peak[4]),
    single('checkout-2','ask',true,[orders[0]],orders[1]),
    single('resume','ask',true,reading,pick('Done. Go ahead and explain the failure.','Pronto. Pode explicar a falha.')),
    single('imperative','ask',true,reading,pick('Give me one way to reproduce this','Me dá uma forma de reproduzir isso')),
    single('switch','ask',true,reading,pick('New topic. How do I undo a local commit?','Mudando de assunto. Como desfaço um commit local?')),
    sample('split','ask',true,reading,[pick('Now tell me','Agora me diz'),pick('which dependency I should check first.','qual dependência devo verificar primeiro.')]),
    sample('follow-up','ask',false,[build],[pick('What risks come with the second option?','Quais os riscos da segunda opção?')],lastReply),
    single('quote-then-ask','ask',false,[],pick('The ticket says "Why retry?" How would you answer that?','O chamado diz "Por que tentar de novo?" Como você responderia?')),
    single('peak-6','hold',false,peak.slice(0,5),peak[5]),
    single('peak-7','hold',true,peak.slice(0,6),peak[6]),
    single('peak-12','hold',true,peak.slice(0,11),peak[11]),
    single('quoted','hold',true,reading,pick('The next line reads "Can you fix this?"','A próxima linha diz "Você pode corrigir isso?"')),
    single('partial','hold',true,reading,pick('What I was going to ask you is…','O que eu ia te perguntar é…')),
    single('rhetorical','hold',true,reading,pick('Who needs more logs? Just thinking aloud.','Quem precisa de mais logs? Só pensando alto.')),
    single('retract','hold',false,[build],pick('What should I check? Actually, wait for me to finish.','O que devo verificar? Pensando bem, espera eu terminar.')),
    sample('late-pause','hold',false,[build],[pick('Explain this error.','Explica esse erro.'),pause]),
    single('filler','quiet',false,[],pick('Hmm, okay.','Hum, tá.')),
    single('resolved','quiet',false,[build],pick('Found it, I fixed the version and the build passed. All done.','Achei, corrigi a versão e o build passou. Tudo resolvido.'))
  ];
}

export const cases=['en','pt'].flatMap(casesFor);
