// One subscription turn at most. Only fixed commands in the disposable project
// may print diagnostic output. Never dump arbitrary model commands or replies.
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AskCodex } from '../ask-codex.mjs';
import { runLocal } from '../ask-local.mjs';

const runner='node --test probe.test.mjs';
const direct='node probe.test.mjs';
const result=output=>output?.match(/RESULT=([a-f0-9-]{36})/)?.[1];

function diagnostic(output){
  return output?.trim().slice(0,2000).replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g,' ') || '(no output)';
}

async function verify(client,log){
  if(!client.shellEnabled)throw Error('Local execution is disabled');
  writeFileSync(join(client.project,'package.json'),'{"private":true,"type":"module"}');
  writeFileSync(join(client.project,'probe.test.mjs'),`
    import test from 'node:test';
    import { randomUUID } from 'node:crypto';
    test('probe',()=>console.log('RESULT='+randomUUID()));
  `);
  const choices=await client.ready();
  log('PASS Codex connected and signed in');
  if(!choices.length)throw Error('No Ask model available');

  async function probe(command,validate){
    const response=await runLocal(client,{signal:AbortSignal.timeout(15000)},
      {tool:'run_local',arguments:{command}});
    const {exitCode,stderr,stdout}=JSON.parse(response.contentItems[0].text);
    if(exitCode!==0 || !validate(stdout)){
      const reason=exitCode===0?'unexpected output':'exit '+exitCode;
      log('FAIL '+command+' ('+reason+')\n'+diagnostic(stderr+'\n'+stdout));
      return false;
    }
    log('PASS '+command+(command==='node --version'?' ('+stdout.trim()+')':''));
    return true;
  }

  if(!await probe('node --version',out=>Number(out.match(/^v(\d+)\./)?.[1])>=20))
    throw Error('Node 20+ unavailable inside the local command environment. No model turn used.');
  const standard=await probe(runner,result);
  if(!standard && !await probe(direct,result))
    throw Error('Both test invocations failed before contacting the model. No model turn used.');

  const command=standard?runner:direct;
  let observed;
  const answer=await client.answer({...choices[0],
    text:'Use run_local with exactly this command: '+command+'\nReturn only the UUID printed after RESULT=.'
  },AbortSignal.timeout(90000),()=>{},item=>{
    log('Local command: '+item.status+(item.exitCode==null?'':' '+item.exitCode));
    if(item.command?.trim()!==command)return;
    if(item.exitCode===0)observed=result(item.aggregatedOutput);
    else log(diagnostic(item.aggregatedOutput));
  });
  if(!observed)throw Error('Ask did not complete the requested command with a result.');
  if(!answer?.includes(observed))throw Error('Ask did not return the UUID from its own run.');
  log('PASS Ask ran '+command+' and reported its runtime result');
  if(!standard)throw Error('Direct execution worked, but node --test failed. See the runner output above.');
}

export async function checkLocal(create=project=>new AskCodex({project,scratch:false,network:false}),log=console.log){
  const project=mkdtempSync(join(tmpdir(),'cue-ask-test-'));
  let client,timer;
  try {
    client=create(project);
    timer=setTimeout(()=>client.close(),150000);
    await verify(client,log);
  } finally {
    clearTimeout(timer);
    client?.close();
    rmSync(project,{recursive:true,force:true});
  }
}

// Use fixed commands and disposable targets, never the user's real project.
// This checks the actual command sandbox without starting a model turn.
export async function checkScratch(create=project=>new AskCodex({project,scratch:true,network:false}),log=console.log){
  const root=mkdtempSync(join(tmpdir(),'cue-sandbox-test-'));
  const project=join(root,'project');
  let client;
  async function command(script){
    const reply=await runLocal(client,{signal:AbortSignal.timeout(15000)},
      {tool:'run_local',arguments:{command:script}});
    const {exitCode,stdout,stderr}=JSON.parse(reply.contentItems[0].text);
    if(exitCode!==0)throw Error('Sandbox probe failed: '+diagnostic(stderr));
    return stdout.trim();
  }
  try{
    mkdirSync(project);
    writeFileSync(join(project,'input.txt'),'cue');
    client=create(project);
    if(!client.scratch)throw Error('Local execution is disabled');
    await client.ready();
    const dir=await command(`node -e '
      const fs=require("node:fs"), os=require("node:os"), path=require("node:path");
      const dir=process.env.CUE_SCRATCH;
      if(!dir || !path.isAbsolute(dir) || os.tmpdir()!==dir)throw Error("Missing temporary folder");
      fs.writeFileSync(path.join(dir,"probe.cjs"),"console.log(6*7)",{flag:"wx"});
      console.log(dir);
    '`);
    if(!existsSync(join(dir,'probe.cjs')) || await command('node "$CUE_SCRATCH/probe.cjs"')!=='42')
      throw Error('Script did not survive across commands');
    log('PASS created and ran a temporary script across commands');
    const result=await command(`node -e '
      const fs=require("node:fs");
      if(fs.readFileSync("input.txt","utf8")!=="cue")throw Error("Cannot read project");
      for(const target of ["blocked","../blocked"]){
        try{fs.writeFileSync(target,"unexpected",{flag:"wx"})}
        catch(e){if(["EPERM","EACCES","EROFS"].includes(e.code))continue; throw e}
        throw Error("Unexpected write outside temporary sandbox");
      }
      console.log("blocked");
    '`);
    if(result!=='blocked' || [project,root].some(p=>existsSync(join(p,'blocked'))))
      throw Error('Unexpected sandbox result');
    log('PASS project readable, writes blocked in project and its parent');
    if(client.network){
      const status=await command(`node -e '
        fetch("https://example.com/",{method:"HEAD",redirect:"error",signal:AbortSignal.timeout(10000)})
          .then(r=>console.log(r.status))
          .catch(e=>{console.error(e.cause?.code || e.name);process.exitCode=1});
      '`);
      if(status!=='200')throw Error('HTTPS probe returned '+diagnostic(status));
      log('PASS HTTPS HEAD https://example.com/ returned 200');
    }
    const closed=once(client.child,'exit',{signal:AbortSignal.timeout(10000)});
    client.close();
    await closed;
    if(existsSync(dir))throw Error('Temporary sandbox was not cleaned up');
    log('PASS sandbox removed on close. No model turn used.');
  }finally{
    client?.close();
    rmSync(root,{recursive:true,force:true});
  }
}

if(process.argv[1] && realpathSync(process.argv[1])===fileURLToPath(import.meta.url)){
  try {
    if(process.argv[2]==='--network'){
      if(process.env.CUE_ASK_NETWORK==='0')throw Error('CUE_ASK_NETWORK=0 disables command networking');
      await checkScratch(project=>new AskCodex({project,scratch:true}));
    }else if(process.argv[2]==='--scratch')await checkScratch();
    else await checkLocal();
  }
  catch(error){
    console.error('FAIL '+diagnostic(error.message));
    process.exitCode=1;
  }
}
