import { dirname, isAbsolute, relative, sep } from 'node:path';
import { homedir } from 'node:os';

const profileName=scratch=>scratch?'cue_ask_scratch':'cue_ask_read';
function contains(parent,child){
  const path=relative(parent,child);
  return path!=='..' && !path.startsWith('..'+sep) && !isAbsolute(path);
}
const toolName='run_local';
export function localTool({scratch,network}){
  const files=scratch
    ? 'Write and run temporary scripts only in "$CUE_SCRATCH" (also TMPDIR), shared across commands in this chat.'
    : 'No file writes.';
  const access=network?'Network access is enabled.':'No network.';
  return {
    type:'function',name:toolName,
    description:'Run a shell command in the read-only project. '+files+' '+access+' Returns the exit code and bounded stdout and stderr.',
    inputSchema:{type:'object',properties:{command:{type:'string'}},required:['command'],additionalProperties:false}
  };
}

// Both supported Codex versions reject the old sandboxPolicy.readOnly.access.
// A named profile applies to command/exec without enabling built-in tools.
export function localOptions(project,platform=process.platform,{scratch,network=false}={}){
  const profile=profileName(scratch);
  const bin=dirname(process.execPath);
  const prefix=dirname(bin);
  const runtime=prefix==='/' || prefix===homedir() ? bin : prefix;
  const roots=[...new Set([':minimal',project,runtime])];
  // Node probes this path at startup. Even an absent config must be allowed
  // so the sandbox doesn't turn a missing file into a fatal permission error.
  if(platform==='darwin')roots.push('/System/Library/OpenSSL/openssl.cnf');
  const filesystem=roots.map(root=>JSON.stringify(root)+'="read"');
  const env={PATH:process.env.PATH,LANG:'en_US.UTF-8'};
  if(scratch){
    // Never make a project subtree writable, even if TMPDIR is inside it.
    if(!isAbsolute(scratch) || contains(project,scratch) || contains(scratch,project) ||
       /[*?\[\]{}]/.test(scratch))
      throw Error('Choose a temporary directory outside the project without glob characters');
    filesystem.push(JSON.stringify(scratch)+'="write"');
    Object.assign(env,{CUE_SCRATCH:scratch,TMPDIR:scratch,TMP:scratch,TEMP:scratch});
  }
  return [
    '-c','default_permissions="'+profile+'"',
    '-c','permissions.'+profile+'.filesystem={'+filesystem.join(',')+'}',
    '-c','permissions.'+profile+'.network.enabled='+String(network===true),
    '-c','shell_environment_policy.inherit="none"',
    '-c','shell_environment_policy.set={'+Object.entries(env).map(([k,v])=>k+'='+JSON.stringify(v)).join(',')+'}'
  ];
}

export async function runLocal(client,job,params){
  const command=params.arguments?.command;
  if(params.namespace || params.tool!==toolName || typeof command!=='string' ||
    !command.trim() || command.length>16000 || command.includes('\0') || job.signal.aborted)
    throw Error('Invalid local command');
  const processId='cue-'+(++client.sequence);
  const stop=()=>client.call('command/exec/terminate',{processId}).catch(()=>{});
  job.signal.addEventListener('abort',stop,{once:true});
  job.onCommand?.({status:'inProgress'});
  try {
    const result=await client.call('command/exec',{
      processId,command:['/bin/sh','-c',command],cwd:client.project,
      permissionProfile:profileName(client.scratch),timeoutMs:90000,outputBytesCap:24000
    },100000);
    const {exitCode,stdout,stderr}=result;
    job.onCommand?.({status:exitCode===0?'completed':'failed',exitCode,command,aggregatedOutput:stdout+stderr});
    return {success:exitCode===0,contentItems:[{type:'inputText',text:JSON.stringify({exitCode,stdout,stderr})}]};
  } catch(error){
    job.onCommand?.({status:'failed'});
    throw error;
  } finally {
    job.signal.removeEventListener('abort',stop);
  }
}
