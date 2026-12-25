// Only the programmer’s speech is scripted. Models see ordinary segments
// as they arrive, without the rest of the scenario or scoring criteria.
export const checkout = {
  en: [
    'I’m reading a checkout ticket. A customer clicked Place order once and got two orders. My first guess is a double click. Hold on, let me finish checking the logs.',
    'The browser sent one POST. The gateway timed out after three seconds and retried. Both requests reached the API, and both inserts committed. That rules out my double-click theory. What would you change first?',
    'I checked the code. We already pass the same idempotency key on both attempts. The handler first looks up the key, then inserts an order if it finds nothing. How can that still create duplicates?',
    'We use PostgreSQL. Walk me through what the second request should do if the first transaction is still running, and what happens if the first one rolls back.',
    'What regression test would prove the fix under concurrency? I want a deterministic test without relying on sleep calls.'
  ],
  pt: [
    'Estou lendo um chamado sobre o checkout. O cliente clicou uma vez em finalizar e apareceram dois pedidos. Minha primeira hipótese é um clique duplo. Espera, deixa eu terminar de conferir os logs.',
    'O navegador enviou um POST só. O gateway atingiu o timeout de três segundos e tentou de novo. As duas requisições chegaram à API e os dois pedidos foram gravados. Então não foi clique duplo. O que você mudaria primeiro?',
    'Conferi o código. Já enviamos a mesma chave de idempotência nas duas tentativas. O código primeiro consulta a chave e, se não encontra nada, insere o pedido. Como isso ainda pode gerar duplicidade?',
    'Usamos PostgreSQL. Me explica o que a segunda requisição deve fazer se a primeira transação ainda estiver em andamento e o que acontece se a primeira fizer rollback.',
    'Que teste de regressão provaria que a correção funciona com requisições concorrentes? Quero um teste determinístico sem depender de chamadas a sleep.'
  ]
};

// Peak audience. Keep the two languages aligned by turn. The first requirement
// has fallen out of the writer's 12-segment window by the time the tie matters.
export const audience = {
  en: [
    'I’m fixing an audience report in JavaScript. I need to explain the fix in my own words. It returns the peak count and the earliest second we hit it. Hold on, let me read the bug first.',
    'Each visit has a user ID, a start and an end in whole seconds. The start counts, the end doesn’t. My first guess was a duplicate row, but these two IDs are…',
    'No, different people. Ana was there from 2 to 10. Ben joined at 10 and left at 12. The report says two at 10. Okay, just sanity-check the two values I should get. No code yet.',
    'I sort the arrivals and departures by time and check the peak after each event. I just logged the two events at 10. Ben’s arrival runs first.',
    'I’ll group the changes by second. I’m blanking on the syntax. I have a Map called changes with number keys. How do I get those keys in numeric order? Just the one line.',
    'That boundary test passes now. I’m still getting three for a room with two people. Wait, let me look at the rows.',
    'Oh, the ticket says distinct users. Two rows are different tabs for the same person. I’m still reading the suggested fix here…',
    'Okay, the AI suggested a Set of user IDs. Add the ID when a tab opens, delete it when one closes. Can that give me the wrong peak? Show me a tiny example where the final count is wrong.',
    'I’ll count open tabs per user instead. Can you check this increment for me? counts.set(id, counts.get(id) ?? 0 + 1)',
    'Right, parentheses around the fallback. When a tab closes I subtract one. I can leave the zeroes in there and just read counts.size for the audience.',
    'I’m deleting the key at zero now. I only check the size after processing the whole second. Let me trace one test before you jump in.',
    'Ana has a tab from 1 to 9 and another from 3 to 5. Ben’s there from 6 to 7. Cy’s there from 7 to 10. Wait, I read that last one wrong…',
    'Cy actually starts at 8 and leaves at 10. I get two at 8. I update the record when the count is at least the best so far. What am I missing?',
    'Here’s how I’d explain it. The Map holds exactly the people online. I sort two events per visit, then walk them once, so the whole thing is linear. Which part would you challenge?',
    'One last thing. How could I check both return values on hundreds of small random inputs without writing the same algorithm twice?'
  ],
  pt: [
    'Estou corrigindo um relatório de audiência em JavaScript. Preciso explicar a solução com as minhas palavras. A função devolve o pico de audiência e o primeiro segundo em que a gente atingiu esse pico. Espera, deixa eu ler o chamado primeiro.',
    'Cada visita tem um ID de usuário, início e fim em segundos inteiros. O início conta, o fim não. Achei que fosse uma linha duplicada, mas esses dois IDs são…',
    'Não, são pessoas diferentes. A Ana ficou de 2 a 10. O Ben entrou aos 10 e saiu aos 12. O relatório diz que tinha duas pessoas aos 10. Pronto, só confere pra mim quais são os dois valores esperados. Sem código por enquanto.',
    'Eu ordeno as entradas e saídas por horário e confiro o pico a cada evento. Acabei de pôr um log nos dois eventos do segundo 10. A entrada do Ben vem primeiro.',
    'Vou agrupar as mudanças por segundo. Me deu um branco na sintaxe. Tenho um Map chamado changes com chaves numéricas. Como eu pego essas chaves em ordem numérica? Só a linha de código.',
    'Agora o teste do limite passou. Mas ainda estou vendo três pessoas numa sala com duas. Espera, deixa eu olhar as linhas.',
    'Ah, o chamado fala em usuários distintos. Duas linhas são abas diferentes da mesma pessoa. Ainda estou lendo a solução que sugeriram aqui…',
    'Pronto, a IA sugeriu um Set de IDs. Adiciono o ID quando abre uma aba e removo quando fecha uma. Isso pode dar um pico errado? Me mostra um exemplo pequeno em que a contagem final fica errada.',
    'Vou contar as abas abertas por usuário. Confere esse incremento pra mim? counts.set(id, counts.get(id) ?? 0 + 1)',
    'Isso, parênteses em volta da parte com o valor padrão. Quando fecha uma aba, eu subtraio um. Posso deixar os zeros lá e usar counts.size pra saber a audiência.',
    'Agora eu apago a chave quando chega a zero. Só confiro o tamanho depois de processar o segundo inteiro. Deixa eu simular um teste antes de você falar.',
    'A Ana tem uma aba de 1 a 9 e outra de 3 a 5. O Ben fica de 6 a 7. O Cy fica de 7 a 10. Pera, li esse último errado…',
    'Na verdade o Cy entra aos 8 e sai aos 10. Estou recebendo duas pessoas aos 8. Atualizo o recorde quando a contagem é maior ou igual ao máximo até agora. O que está me escapando?',
    'Eu explicaria assim. O Map guarda exatamente as pessoas online. Ordeno dois eventos por visita e depois percorro tudo uma vez, então o algoritmo todo é linear. O que você questionaria nessa explicação?',
    'Só mais uma coisa. Como eu confiro os dois valores de retorno em centenas de entradas aleatórias pequenas sem implementar o mesmo algoritmo de novo?'
  ]
};

// A launch decision. Reveal the corrected architecture only when it is spoken.
export const cutover = {
  en: [
    'I’m about to tell my manager whether we can switch a client’s catalog search from blue to green. Every edit, including a deletion, has to show up in search within 60 seconds of saving, even during rollback. Let me finish reading the runbook first.',
    'Green shows zero consumer lag. I think that clears us to switch. Hang on, I’m checking what that graph actually measures.',
    'We commit the offset as soon as an edit enters the indexing queue. Can I use that zero to sign off? Give me one check I can run before the call.',
    'There are 12,000 edits waiting. For now I’m modeling one FIFO queue. We make 600 edits searchable per second and another 400 arrive per second. At those steady rates I get 20 seconds to empty it.',
    'The oldest pending edit is 35 seconds old. Assume those rates hold and there’s no other delay. Could every edit still meet the 60-second promise? Walk me through the bounds briefly.',
    'Wait, that diagram is out of date. We actually have a separate FIFO queue per warehouse. Let me pull up the client’s busiest one.',
    'This queue has 1,800 edits waiting. It gets 50 per second and finishes 40 per second. At steady rates, roughly when will a newly arriving edit first face more than 60 seconds of waiting?',
    'We can raise that queue to 60 per second immediately. Its oldest pending edit is 20 seconds old. From the same starting backlog, how long to catch up, and would we have to wait that long for an edit to be searchable?',
    'We’ve applied the change and verified every green queue under load. Blue stopped receiving edits when we started the migration, but flipping the read alias back takes a second. I’m marking rollback as safe.',
    'Hold on. I was looking at the wrong switch. Blue is still receiving updates. Let me check the event types before you answer.',
    'Blue gets every create and update, but the delete handler has been off for two hours. We haven’t checked whether anyone deleted anything. Give me one sentence for my manager. Do we switch now, and what would change your answer?'
  ],
  pt: [
    'Vou dizer ao meu gerente se já dá pra trocar a busca do catálogo de um cliente do índice azul pro verde. Toda alteração, inclusive exclusão, tem que aparecer na busca em até 60 segundos depois de salvar, mesmo se a gente voltar pro azul. Espera eu terminar de ler o plano.',
    'O painel do verde mostra atraso zero no consumidor. Acho que já dá pra virar a chave. Peraí, deixa eu conferir o que esse gráfico mede.',
    'A gente confirma o offset assim que a alteração entra na fila de indexação. Posso liberar a troca com base nesse zero? Me dá um teste pra fazer antes da reunião.',
    'Tem 12 mil alterações na fila. Por enquanto estou considerando uma fila FIFO só. A busca passa a refletir 600 alterações por segundo e entram mais 400 por segundo. Mantendo esse ritmo, fiz a conta e em 20 segundos a fila zera.',
    'A alteração mais antiga na fila está esperando há 35 segundos. Com essas taxas constantes e sem outro atraso, ainda dá pra cumprir os 60 segundos pra todas? Me explica rapidinho o pior caso.',
    'Espera, esse desenho está desatualizado. Na verdade cada depósito tem sua própria fila FIFO. Deixa eu abrir a mais movimentada desse cliente.',
    'Essa fila tem 1.800 alterações esperando. Entram 50 por segundo e saem 40 por segundo. Nesse ritmo, daqui a quanto tempo uma alteração nova vai pegar uma espera de mais de 60 segundos?',
    'Dá pra aumentar a saída dessa fila pra 60 por segundo agora. A alteração mais antiga está esperando há 20 segundos. Partindo da mesma fila inicial, quanto tempo leva pra zerar? Uma alteração teria que esperar tudo isso pra aparecer na busca?',
    'Já aplicamos a mudança e verificamos todas as filas do verde sob carga. O azul parou de receber alterações quando começamos a migração, mas voltar a leitura pro azul leva um segundo. Vou marcar o plano de volta como seguro.',
    'Peraí, olhei a configuração errada. O azul ainda recebe atualizações. Deixa eu conferir os tipos de evento antes de você responder.',
    'O azul recebe todas as inclusões e atualizações, mas o processamento das exclusões está desligado há duas horas. Ninguém conferiu se houve alguma exclusão. Me dá uma frase pro meu gerente. A gente faz a troca agora? O que mudaria sua recomendação?'
  ]
};
