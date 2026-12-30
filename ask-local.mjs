import { dirname } from 'node:path';
import { homedir } from 'node:os';

const profile='cue_ask_read';
export const localTool={
  type:'function',name:'run_local',
  description:'Run a read-only shell command in the selected project. No network or file writes. Returns the exit code and bounded stdout and stderr.',
  inputSchema:{type:'object',properties:{command:{type:'string'}},required:['command'],additionalProperties:false}
};

// Both supported Codex versions reject the old sandboxPolicy.readOnly.access.
// A named profile applies to command/exec without enabling built-in tools.
export function localOptions(project,platform=process.platform){
  const bin=dirname(process.execPath);
  const prefix=dirname(bin);
  const runtime=prefix==='/' || prefix===homedir() ? bin : prefix;
  const roots=[...new Set([':minimal',project,runtime])];
  // Node probes this path at startup. Even an absent config must be allowed
  // so the sandbox doesn't turn a missing file into a fatal permission error.
  if(platform==='darwin')roots.push('/System/Library/OpenSSL/openssl.cnf');
  const filesystem=roots.map(root=>JSON.stringify(root)+'="read"').join(',');
  return [
    '-c','default_permissions="'+profile+'"',
    '-c','permissions.'+profile+'.filesystem={'+filesystem+'}',
    '-c','permissions.'+profile+'.network.enabled=false',
    '-c','shell_environment_policy.inherit="none"',
    '-c','shell_environment_policy.set={PATH='+JSON.stringify(process.env.PATH)+',LANG="en_US.UTF-8"}'
  ];
}

export async function runLocal(client,job,params){
  const command=params.arguments?.command;
  if(params.namespace || params.tool!==localTool.name || typeof command!=='string' ||
    !command.trim() || command.length>16000 || command.includes('\0') || job.signal.aborted)
    throw Error('Invalid local command');
  const processId='cue-'+(++client.sequence);
  const stop=()=>client.call('command/exec/terminate',{processId}).catch(()=>{});
  job.signal.addEventListener('abort',stop,{once:true});
  job.onCommand?.({status:'inProgress'});
  try {
    const result=await client.call('command/exec',{
      processId,command:['/bin/sh','-c',command],cwd:client.project,
      permissionProfile:profile,timeoutMs:90000,outputBytesCap:24000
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
