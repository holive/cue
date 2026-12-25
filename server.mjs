import { Codex } from './codex.mjs';
import { WebSocketServer } from 'ws';
import { Session } from './session.mjs';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const files = new Map([
  ['index.html', 'text/html; charset=utf-8'],
  ['style.css', 'text/css; charset=utf-8'],
  ['mic.js', 'text/javascript'], ['pcm.js', 'text/javascript'],
  ['app.js', 'text/javascript; charset=utf-8'],
  ['clock.js', 'text/javascript; charset=utf-8'],
  ['replays.js', 'text/javascript; charset=utf-8'],
  ['latency.js', 'text/javascript; charset=utf-8'],
  ['data.js', 'text/javascript; charset=utf-8'],
  ['OFL.txt', 'text/plain; charset=utf-8'],
  ['DMSans_400Regular.ttf', 'font/ttf'],
  ['DMSans_700Bold.ttf', 'font/ttf']
]);

export function createDemoServer(services = {}) {
  const server = createServer((req, res) => {
    if (req.headers.host !== '127.0.0.1:' + server.address().port) return res.writeHead(403).end();
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    if (!['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    const path = req.url.split('?')[0];
    const name = path === '/' ? 'index.html' : path.slice(1);
    if (!path.startsWith('/') || !files.has(name)) {
      res.writeHead(404).end();
      return;
    }
    try {
      const data = readFileSync(new URL('./public/' + name, import.meta.url));
      res.writeHead(200, {
        'Content-Type': files.get(name),
        'Content-Length': data.length,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
      }).end(req.method === 'HEAD' ? undefined : data);
    } catch {
      res.writeHead(500).end('Missing demo asset');
    }
  });
  const sockets = new WebSocketServer({noServer:true, maxPayload:420000});
  const sessions=new Map();
  let idleTimer;
  const resetIdle=()=>{
    clearTimeout(idleTimer);
    if(!sessions.size && services.serverIdle){
      idleTimer=setTimeout(()=>server.shutdown(),services.serverIdle).unref();
    }
  };
  server.on('listening',resetIdle);
  server.on('request',resetIdle);
  server.on('close',()=>clearTimeout(idleTimer));
  const report=()=>{
    const active=[...sessions.values()].filter(s=>s.input&&!s.closed&&!s.paused);
    for(const s of sessions.values())if(!s.closed)s.send({type:'sessions',count:active.length});
    if(!active.some(s=>s.engine))services.engine?.close?.();
  };
  server.shutdown=()=>{
    for(const [ws,session] of sessions){
      session.end();
      ws.terminate();
    }
    services.engine?.close?.();
    server.close();
  };
  server.on('upgrade', (req, socket, head) => {
    const host = '127.0.0.1:' + server.address().port;
    if (req.url !== '/session' || req.headers.host !== host || req.headers.origin !== 'http://' + host)
      return socket.destroy();
    sockets.handleUpgrade(req, socket, head, ws => {
      const session = new Session(event => {
        if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(event));
        if(event.failed || ['ended','pause','resume'].includes(event.type))report();
      }, services);
      sessions.set(ws,session);
      resetIdle();
      let alive=true;
      const pulse=setInterval(()=>{
        if(!alive || !session.input || session.closed || ws.readyState!==ws.OPEN){
          session.end();
          ws.terminate();
          return;
        }
        alive=false;
        ws.ping();
      },services.heartbeat ?? 30000);
      ws.on('pong',()=>{alive=true});
      ws.on('message', (data, binary) => {
        try {
          if (binary) session.samples(data);
          else {
            const event=JSON.parse(data);
            if(['start','resume'].includes(event?.type) && (event.input==='live'||session.input==='live') &&
              [...sessions.values()].some(other=>other!==session && other.input==='live' && !other.paused && !other.closed)){
              session.fail('Another tab is listening. Pause or end it before starting Live.');
            }else session.receive(event);
            if(event?.type==='start')report();
          }
          if (session.closed) ws.close();
        } catch {
          session.send({type:'error', text:'Invalid session input.'});
          session.end();
          ws.close(1008);
        }
      });
      ws.on('close', () => {
        clearInterval(pulse);
        sessions.delete(ws);
        resetIdle();
        session.end();
      });
      ws.on('error', () => session.end());
    });
  });
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000);
  const engine = new Codex({decisionChecks:process.env.CUE_DECISION_CHECKS==='1'});
  const server = createDemoServer({engine,anticipate:process.env.CUE_ANTICIPATE,serverIdle:30*60*1000});
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{
    server.shutdown();
    setTimeout(()=>process.exit(),1500).unref();
  });
  server.listen(port, '127.0.0.1', () => {
    console.log('Cue at http://127.0.0.1:' + server.address().port);
  });
}
