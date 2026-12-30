import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const nativeApp = fileURLToPath(new URL('../.local/Cue.app/Contents/MacOS/Cue', import.meta.url));

export async function launch(server, port, executable = nativeApp) {
  try {
    server.listen(port, '127.0.0.1');
    await once(server, 'listening');
  } catch (error) {
    if (error.code === 'EADDRINUSE') {
      throw new Error(`Port ${port} is in use. Stop the other server or set PORT before starting Cue.`);
    }
    throw error;
  }

  const origin = 'http://127.0.0.1:' + server.address().port;
  let stopping = false;
  let child;
  function stop() {
    if (stopping) return;
    stopping = true;
    child?.stdin?.end();
    server.shutdown();
    if (child) setTimeout(() => child.kill('SIGKILL'), 1500).unref();
  }

  try {
    // stdin is a lifetime signal only. The web view talks to this server directly.
    child = spawn(executable, [origin], { stdio: ['pipe', 'inherit', 'inherit'] });
    child.stdin.on('error', stop);
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
    const [code, signal] = await once(child, 'exit');
    if (!stopping && code !== 0) throw new Error(`Cue desktop exited with ${signal || code}.`);
  } finally {
    process.off('SIGINT', stop);
    process.off('SIGTERM', stop);
    stop();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { createDemoServer } = await import('../server.mjs');
  const { Codex } = await import('../codex.mjs');
  const engine = new Codex({ decisionChecks: process.env.CUE_DECISION_CHECKS === '1' });
  const server = createDemoServer({ desktop: true, engine, anticipate: process.env.CUE_ANTICIPATE });
  try {
    await launch(server, Number(process.env.PORT || 3000));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
  setTimeout(() => process.exit(), 1500).unref();
}
