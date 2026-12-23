import { fork } from 'node:child_process';

export function owned(program,args,options={}){
  return fork(new URL('./worker.mjs',import.meta.url),[program,...args],{
    ...options,execArgv:[],stdio:['pipe','pipe','ignore','ipc']
  });
}
