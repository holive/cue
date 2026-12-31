// The IPC channel is our ownership lease. It closes even when Node is killed
// without a chance to run its shutdown hooks. Only signal our own child.
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { localOptions } from './ask-local.mjs';

const [program,...args]=process.argv.slice(2);
if(!process.send || !['codex','whisper-cli','./.local/cue-whisper'].includes(program)) throw Error('Expected Cue parent');
const cwd=program==='codex' ? mkdtempSync(join(tmpdir(),'cue-codex-')) : undefined;
if(cwd){
  // Keep the worker's logs and the parent directory outside the write grant.
  if(args.at(-3)==='--cue-ask-scratch'){
    const [,project,mode]=args.splice(-3);
    try{
      const scratch=join(realpathSync(cwd),'scratch');
      mkdirSync(scratch,{mode:0o700});
      args.push(...localOptions(project,process.platform,{scratch,network:mode==='online'}));
    }catch(error){
      rmSync(cwd,{recursive:true,force:true});
      throw error;
    }
  }
  args.splice(1,0,'--log-dir',cwd);
}
const child=spawn(program,args,{cwd,stdio:['pipe','pipe','ignore']});
let stopping=false;
function stop(){
  if(stopping)return;
  stopping=true;
  child.kill('SIGTERM');
  setTimeout(()=>child.kill('SIGKILL'),1500).unref();
}
process.on('disconnect',stop); if(!process.connected)stop();
process.on('SIGTERM',stop);
process.on('SIGINT',stop);
process.stdin.on('error',stop).pipe(child.stdin);
child.stdin.on('error',stop);
process.stdout.on('error',stop);
child.stdout.pipe(process.stdout,{end:false});
child.on('error',()=>{process.exitCode=1});
child.once('close',code=>{
  if(cwd){
    try{rmSync(cwd,{recursive:true,force:true})}catch{}
  }
  process.stdin.destroy();
  if(process.connected)process.disconnect();
  process.exitCode=code===0&&!stopping ? 0 : 1;
});
