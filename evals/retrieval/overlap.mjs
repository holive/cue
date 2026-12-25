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
