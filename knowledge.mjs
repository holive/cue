import { readdirSync, readFileSync, lstatSync } from 'node:fs';
import { join } from 'node:path';

function entries(path) {
  try {
    return lstatSync(path).isDirectory() ? readdirSync(path,{withFileTypes:true}) : [];
  } catch { return []; }
}

export function folders(root='knowledge') {
  return entries(root).filter(e=>e.isDirectory() && !e.name.startsWith('.')).map(e=>e.name);
}

export function select({folder,name,body},root='knowledge') {
  if(folder!==undefined) {
    if(!folders(root).includes(folder)) throw Error();
    const path=join(root,folder);
    let remaining=1000000;
    return entries(path).filter(e=>e.isFile() && !e.name.startsWith('.') && /\.(txt|md)$/i.test(e.name))
      .map(e=>{
        const file=join(path,e.name);
        if((remaining-=lstatSync(file).size)<0) throw Error();
        return {name:folder+'/'+e.name,body:readFileSync(file,'utf8')};
      });
  }
  if(typeof name!=='string'||name.length>60||typeof body!=='string'||body.length>100000) throw Error();
  return name==='General'?[]:[{name,body}];
}

// Search features only. Never expand, translate or rewrite a cited line.
const ignored=new Set(`a an the from to into of for with by about at in on out it its
we us i you he she they them our your their this that those these and or but
what which when where how who why any some already only everything there not nao
is are am do does did was were can will has have had could should would may need
o os as um uma uns umas eu voce voces ele eles nosso seu com para das dos
da do no na nas nos em de aos que por qual quais como quem quando onde quanto
quantos quantas mais ja se ainda e ao ou hoje vai podemos temos tem ha
today please`.split(/\s+/));

// Small bilingual thesaurus for common project concepts. A single indirect
// association is too weak. Require corroboration by a second feature.
const concepts=new Map();
for(const group of [
  'start starts started begin begins beginning inicia inicio iniciar comeca comecam comecar comecou iniciam iniciarmos disparar triggered trigger',
  'deadline term timeframe duration clock days prazo duracao dias contagem relogio corridos correndo countdown timeline janela tempo hours horas',
  'deliver delivery delivered shipping entrega entregar envio enviar entregues entregamos entregam',
  'approval approve approved acceptance signoff aceite aprovar aprovado aprovada aprovacao autorizacao liberar liberacao aval',
  'payment pay paid paying pagamento pagar pago paguei',
  'deposit downpayment entrada sinal adiantamento',
  'charge charges charged charging billing cobranca cobrancas cobrar cobrado debito debitar',
  'refund reimbursement reembolso estorno devolver devolucao',
  'retry retries retried replay resend resubmit repeat idempotency idempotent idempotencia reenvio reenviar repetir retentativa reprocessar reenviado novamente tentativa reprocessamento',
  'duplicate duplicates second segunda segundo twice double duplicated duplication deduplication unique uniqueness idempotency idempotent idempotencia duplicar duplicado duplicada duplicadas duplicados duplicidade dobro duas unico unica unicidade',
  'order orders pedido pedidos',
  'key keys chave chaves',
  'access permission permissions authorization acesso permissao permissoes autorizacao',
  'revoke revoked remove revogar retirar revogado',
  'read reads reading ler le leitura',
  'write writes writing gravar escrever escrita',
  'old older previous legacy antiga antigo anterior legado',
  'new newer latest nova novo recente',
  'version release build versao',
  'data records rows dados registros linhas',
  'deploy deployment launch rollout lancamento publicacao implantacao',
  'rollback revert undo reverter voltar desfazer',
  'restore recover recovery restaurar recuperar recuperacao',
  'backup snapshot copia',
  'expire expires expiration retention validity expira vence vencimento retencao validade',
  'include includes included cover covers covered inclui incluso cobre coberto cobertura',
  'installation install assembly montagem instalar instalacao',
  'price cost fee fare valor custo preco tarifa taxa',
  'freight shipping shipment frete transporte',
  'insurance seguro',
  'capacity limit capacidade limite',
  'shift turno',
  'client customer cliente comprador',
  'trial test pilot piloto teste',
  'queue backlog fila pendencias',
  'latency delay wait atraso demora espera',
  'failure error failed falha erro falhou',
  'database banco base',
  'contract agreement contrato acordo',
  'support maintenance suporte manutencao',
  'cancellation cancel cancelamento cancelar',
  'permission permit permits permite autorizado permitida permitido',
  'password credentials senha credenciais',
  'encrypted encryption criptografia criptografado',
  'storage armazenamento armazenar',
  'logs log registros',
  'delete deleted deletion remove removed remover apagado apagar exclusao',
  'stock inventory estoque inventario'
]){
  const words=group.split(' ');
  for(const word of words){
    if(!concepts.has(word))concepts.set(word,new Set());
    concepts.get(word).add(words[0]);
  }
}

// Break ties between mechanisms and incidental mentions in another domain.
// Domain alone can never qualify a line.
const domains=[
  ['payment','order','charge','refund','invoice','fatura','checkout'],
  ['start','deliver','schedule','cronograma','date'],
  ['access','password','permission','revoke','login','token'],
  ['backup','restore','rollback','version','deploy']
];
function features(text,semantic){
  const words=new Set(),topics=new Set(),ids=new Set();
  // Scheduled frequency is different from a repeated effect.
  const normalized=text.normalize('NFD').replace(/\p{M}/gu,'')
    .replace(/\b(twice (?:a|per)|duas vezes (?:por|ao)) (?=\w+)/gi,'');
  for(const raw of normalized.match(/[\p{L}\p{N}]+(?:[_.\/-][\p{L}\p{N}]+)*/gu)??[]){
    const token=raw.toLowerCase();
    // Preserve explicit codes and full dates. Quantities like 2x, 1.5 and
    // 20ms should not veto every other match in the sentence.
    if(token.includes('_')||/^\p{L}.*\d/u.test(token)||/^\d+[-/.]\d+[-/.]\d+$/.test(token))ids.add(token);
    for(const word of token.split(/[_.\/-]/)){
      if(!/^[A-Z]{2}$/.test(raw)&&(ignored.has(word)||word.length<3))continue;
      words.add(word);
      // A literal outside the thesaurus can corroborate a concept.
      if(semantic)for(const concept of concepts.get(word)??[word])topics.add(concept);
    }
  }
  const context=domains.map(group=>group.some(t=>topics.has(t)));
  return {ids,words,topics,context};
}

const count=(a,b)=>{
  let n=0;
  for(const x of a)if(b.has(x))n++;
  return n;
};

export function createRetriever(source,{semantic=true}={}){
  const chunks=[];
  for(const {name,body} of source){
    body.split(/\r?\n/).forEach((line,i)=>{
      for(let offset=0;offset<line.length;offset+=500){
        const text=line.slice(offset,offset+500).trim();
        if(!text)continue;
        const {ids,words,topics,context}=features(text,semantic);
        if(ids.size||words.size)chunks.push({name,line:i+1,text,context,ids:[...ids],words:[...words],topics:[...topics]});
      }
    });
  }
  return query=>{
    if(!chunks.length)return [];
    // A ticket or date in an earlier segment must not suppress a new topic.
    const segments=Array.isArray(query)?query:[query];
    const latest=features(segments.filter(Boolean).at(-1)??'',semantic);
    const keys=segments.length===1?latest:features(segments.join(' '),semantic);
    const hits=[];
    for(const chunk of chunks){
      const ids=count(chunk.ids,latest.ids);
      if(latest.ids.size && !ids)continue;
      const direct=count(chunk.words,keys.words);
      const related=semantic?Math.min(keys.words.size,count(chunk.topics,keys.topics)):0;
      const support=Math.max(direct,related);
      if(!ids && support<2 && !(direct && (keys.words.size<=2||chunk.words.length===1)))continue;
      const {name,line,text}=chunk;
      // Prefer exact wording at equal support. Discard weak tails.
      const sameDomain=chunk.context.some((on,i)=>on && keys.context[i]);
      const score=ids*10+support+direct*0.2+(sameDomain?2:0);
      hits.push({sameDomain,hit:{score,name,line,text}});
    }
    hits.sort((a,b)=>b.hit.score-a.hit.score);
    // Avoid filling open slots with weaker matches outside the leading
    // domain. Keep ties and explicit identifier matches across domains.
    const first=hits[0];
    return hits.filter(({sameDomain,hit})=>hit.score>=first.hit.score*0.5 &&
      (!first.sameDomain||sameDomain||latest.ids.size||hit.score===first.hit.score))
      .slice(0,3).map(({hit})=>hit);
  };
}

export function retrieve(source,query){
  return createRetriever(source)(query);
}
