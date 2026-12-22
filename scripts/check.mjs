import { Codex } from '../codex.mjs';
import { correction } from '../session.mjs';
import { validate } from '../advice.mjs';
const engine=new Codex();
try{
  console.log('ChatGPT model:',await engine.ready());
  const context={recent:correction,control:{mode:'Check assumptions',direction:'Challenge my assumptions about the deadline'},memory:{facts:[],open:[],prior:[]},excerpts:[]};
  const answer=await engine.ask(context,new AbortController().signal,n=>console.log('Tokens:',n));
  console.log(validate(answer,context));
} finally {
  console.log('Listed:',engine.models);
  engine.close();
}
