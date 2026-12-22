import { readdirSync, readFileSync, lstatSync } from 'node:fs';
import { join } from 'node:path';

function entries(path) {
  try {
    return lstatSync(path).isDirectory() ? readdirSync(path,{withFileTypes:true}) : [];
  } catch { return []; }
}

export function folders(root='knowledge') {
  return entries(root).filter(e=>e.isDirectory() && !e.name.startsWith('.')).map(e=>e.name);
}

export function select({folder,name,body},root='knowledge') {
  if(folder!==undefined) {
    if(!folders(root).includes(folder)) throw Error();
    const path=join(root,folder);
    let remaining=1000000;
    return entries(path).filter(e=>e.isFile() && !e.name.startsWith('.') && /\.(txt|md)$/i.test(e.name))
      .map(e=>{
        const file=join(path,e.name);
        if((remaining-=lstatSync(file).size)<0) throw Error();
        return {name:folder+'/'+e.name,body:readFileSync(file,'utf8')};
      });
  }
  if(typeof name!=='string'||name.length>60||typeof body!=='string'||body.length>100000) throw Error();
  return name==='General'?[]:[{name,body}];
}

const common=new Set('from with this that about what which where have would should could need only everything para uma dos das com que por como mais'.split(' '));
const terms=text=>new Set((text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu)||[]).filter(t=>!common.has(t)));

export function retrieve(source,query) {
  const keys=terms(query);
  const hits=[];
  for(const {name,body} of source) {
    body.split(/\r?\n/).forEach((line,i)=>{
      for(let offset=0;offset<line.length;offset+=500) {
        const text=line.slice(offset,offset+500).trim();
        const score=[...terms(text)].filter(t=>keys.has(t)).length;
        if(score) hits.push({score,name,line:i+1,text});
      }
    });
  }
  return hits.sort((a,b)=>b.score-a.score).slice(0,3);
}
