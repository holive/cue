// Browser-only checkpoints. Never send expected behavior to the models.
// "open" marks a statement worth challenging, even without a question.
export const soloReplays = {
  'solo-peak': {
    name: 'Peak audience',
    hint: 'A programmer debugs a JavaScript audience report in 15 scripted lines.',
    turns: [
      'hold', 'hold', 'ask', 'open', 'ask',
      'hold', 'hold', 'ask', 'ask', 'open',
      'hold', 'hold', 'ask', 'ask', 'ask'
    ]
  },
  'solo-demo': {
    name: 'Duplicate orders',
    hint: 'A programmer investigates duplicate orders in PostgreSQL in five scripted lines.',
    turns: ['hold', 'ask', 'ask', 'ask', 'ask']
  }
};

// Each automatic Solo turn settles before the next line. Null is an explicit
// wait or silent answer. Never count incomplete or failed turns as silence.
export function replayChecks(plan, outcomes) {
  if (outcomes.length !== plan.length ||
      plan.some((_,i) => outcomes[i]?.line !== i+1)) return null;
  const lines = kind => outcomes.filter((_,i) => plan[i] === kind);
  const replied = line => line.seconds != null;
  const questions = lines('ask'), answers = questions.filter(replied);
  const holds = lines('hold'), interruptions = holds.filter(replied), open = lines('open');
  const numbers = turns => turns.map(t => t.line).join(', ') || 'None';
  const latency = answers.reduce((total,t) => total + t.seconds, 0);
  return {
    answered: answers.length+' / '+questions.length,
    missed: numbers(questions.filter(t => !replied(t))),
    interrupted: interruptions.length+' / '+holds.length,
    interruptLines: numbers(interruptions),
    offered: open.length ? numbers(open.filter(replied)) : '—',
    questionTime: answers.length ? (latency/answers.length).toFixed(1)+' s' : '—'
  };
}
