// Independent of screen capture. Only this fixed synthetic PNG and two
// questions are sent. Neither question includes the expected digits.
import { AskCodex } from '../ask-codex.mjs';
import assert from 'node:assert/strict';

const sol = {model:'gpt-6.2-sol', effort:'high'};
const client = new AskCodex({local:false});

async function readRow(row, expected) {
  const request = {...sol, text:'Read the '+row+' row of the image. Return only the six digits.'};
  if (row === 'top') request.pngBase64 = png();
  const start = performance.now();
  let firstMs;
  const timer = setTimeout(() => client.close(), 90000);
  try {
    const answer = await client.answer(request, AbortSignal.timeout(90000), chunk => {
      if (chunk) firstMs ??= Math.round(performance.now() - start);
    });
    assert.equal(answer?.trim(), expected, row+' row mismatch');
    console.log('PASS', row === 'top' ? 'image reading' : 'text-only follow-up on same thread',
      firstMs == null ? '(no streaming delta observed)' : '(first delta '+firstMs+' ms including setup)');
  } finally {
    clearTimeout(timer);
  }
}

try {
  const choices = await client.ready();
  assert(choices.some(c => c.model === sol.model && c.effort === sol.effort),
    'Sol High with image input unavailable');
  console.log('PASS ChatGPT login and Sol High image support');
  await readRow('top', '729451');
  const threadId = client.threadId;
  await readRow('bottom', '386207');
  assert.equal(client.threadId, threadId);
} catch (error) {
  console.error('FAIL Ask:',error.message);
  process.exitCode=1;
} finally {
  client.close();
}

// Two rows of high-contrast digits, generated offline.
function png() {
  return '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';
}
