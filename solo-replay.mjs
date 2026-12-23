// Only the programmer's speech is scripted. Luna and Astra receive ordinary
// transcript segments and no information about the rest of the scenario.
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
