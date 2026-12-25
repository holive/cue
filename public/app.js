import { Microphone } from './mic.js';
import { latencyReport } from './latency.js';
import { SessionClock } from './clock.js';
import { defaultSoloReplay, soloReplays, replayChecks, replayOutcome } from './replays.js';
let live=null;
import { topics, lines, bases, referenceIndex, modes } from "./data.js";
const $=id=>document.getElementById(id);
const paths={
 broadcast:'<circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M7.8 8a6 6 0 0 0 0 8m8.4-8a6 6 0 0 1 0 8M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14"/>',
 tune:'<path d="M4 8h4m4 0h8M4 16h8m4 0h4"/><circle cx="10" cy="8" r="2"/><circle cx="14" cy="16" r="2"/>',
 book:'<path d="M12 6c-3-2-6-2-10-1v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1zm0 0v14"/>',
 down:'<path d="m6 9 6 6 6-6"/>',
 check:'<path d="M4 12l5 5L20 6"/>',

 mic:'<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2m-7 9v3m-4 0h8"/>',
 settings:'<path d="M9.6 3.6 10 2h4l.5 1.6 2.6 1.5 1.7-.3 2.1 3.6-1.2 1.3v4.6l1.2 1.3-2.1 3.6-1.7-.3-2.6 1.5L14 22h-4l-.4-1.6-2.7-1.5-1.7.3-2.1-3.6 1.2-1.3V9.7L3.1 8.4l2.1-3.6 1.7.3z"/><circle cx="12" cy="12" r="3.4"/>',
 info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.4"/>',
 pause:'<path d="M8 5v14M16 5v14" stroke-width="3.5"/>',play:'<path d="m7 4 12 8-12 8z" fill="currentColor"/>',stop:'<rect x="5.3" y="5.3" width="13.4" height="13.4" rx="2" fill="currentColor"/>',
 spark:'<path d="M10 4Q9 12 2 13q7 1 8 9 1-8 8-9-7-1-8-9ZM19 2v6m-3-3h6M4 3v3M2.5 4.5h3"/>',
 talk:'<path d="M21 11a9 9 0 0 1-9 9 10 10 0 0 1-4-.9L3 21l1.4-5A9 9 0 1 1 21 11Z"/><path d="M8 11h.1m3.9 0h.1m3.9 0h.1" stroke-width="2.6"/>',
 ask:'<path d="M21 11a9 9 0 0 1-9 9 10 10 0 0 1-4-.9L3 21l1.4-5A9 9 0 1 1 21 11Z"/><path d="M9.6 8.5a2.5 2.5 0 1 1 3.7 2.2Q12 11.5 12 12.5M12 15.4v.2"/>',
 save:'<path d="M5.5 21V5q0-2 2-2h9q2 0 2 2v16L12 17z"/>',
 focus:'<path d="M3 9V5q0-2 2-2h4m6 0h4q2 0 2 2v4M3 15v4q0 2 2 2h4m6 0h4q2 0 2-2v-4"/><circle cx="12" cy="12" r="3"/>',
 reduce:'<path d="M3 9h6V3m6 0v6h6M3 15h6v6m6 0v-6h6"/>',
 alert:'<path d="M10.4 4a1.8 1.8 0 0 1 3.2 0l8.1 14a1.8 1.8 0 0 1-1.6 2.7H3.9A1.8 1.8 0 0 1 2.3 18zM12 9v5m0 3v.1"/>',
 bulb:'<path d="M9 17c0-3-4-4-4-8a7 7 0 0 1 14 0c0 4-4 5-4 8zM10 20h4m-3 2h2"/>',
 split:'<path d="M5 19V8m0 8c0-6 13-1 13-8"/><circle cx="18" cy="5" r="2.5"/><circle cx="5" cy="5" r="2.5"/><circle cx="5" cy="20" r="1.8"/>',
 close:'<path d="m6 6 12 12M6 18 18 6"/>',next:'<path d="m5 5 10 7-10 7zM19 5v14" fill="currentColor"/>',prev:'<path d="m19 5-10 7 10 7zM5 5v14" fill="currentColor"/>'
};
const svg=k=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">'+paths[k]+'</svg>';
const icon=k=>'<i>'+svg(k)+'</i>';
document.querySelectorAll('[data-i]').forEach(el=>el.innerHTML=svg(el.dataset.i));
$('wave').innerHTML=[5,10,18,9,24,30,16,8,22,15,26,12,20,31,18,11,20,9,6,13,6].map((h,i)=>'<b style="height:'+h+'px;animation-delay:-'+(i*0.29%1.5)+'s"></b>').join('');
let idx=4,seconds=258,running=false,ended=false,focusMode=true,tab='talk',rate=1,marks=new Set(),showArt=true,showNotes=true,toastTimer;
let base=0,mode=0,direction='';
const escapeText=text=>String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const time=s=>[Math.floor(s/60),Math.floor(s%60)].map(n=>String(n).padStart(2,'0')).join(':');
const topic=()=>lines[idx][3];
const key=(n,t=topic())=>[t,n].join('-');
const unpack=id=>id.split('-').map(Number);
const tip=id=>{const [t,n]=unpack(id);return topics[t][n]};
const title=id=>live?live.cards.get(id).title:tip(id)[0];
function bookmark(id){
 return '<button class="bare square mark" data-save="'+id+'" aria-label="'+(marks.has(id)?'Unsave':'Save')+' · '+escapeText(title(id))+'" aria-pressed="'+marks.has(id)+'">'+icon('save')+'</button>';
}
function suggestionActions(id){
 return '<div class="action"><button data-open="'+id+'" aria-haspopup="dialog">'+icon('info')+'Why?</button>'+
  '<button data-alt="'+id+'" aria-haspopup="dialog">'+icon('split')+'Alternatives</button>'+bookmark(id)+'</div>';
}
function row(id){
 if(live){
  const c=live.cards.get(id);
  const text=live.profile==='conversation'
   ? '<strong>'+escapeText(c.body)+'</strong>'
   : '<strong>'+escapeText(c.title)+'</strong><span class="copy">'+escapeText(c.body)+'</span>';
  return '<article class="row"><button class="open" aria-haspopup="dialog" data-open="'+id+'">'+text+'</button>'+bookmark(id)+'</article>';
 }
 const [t,n]=unpack(id),type=['ask','alert','bulb'][n];
 return '<article class="row"><div class="ico '+type+'">'+icon(type)+'</div><button class="open" data-open="'+id+'"><strong>'+title(id)+'</strong><span class="copy">'+tip(id)[1]+'</span></button>'+bookmark(id)+'</article>';
}
function notify(msg){clearTimeout(toastTimer);$('toast').textContent=msg;$('toast').style.opacity=1;toastTimer=setTimeout(()=>$('toast').style.opacity=0,1800)}
// Decorative glass fins change with the selected demo mode. They never represent microphone input.
function ribbon(variant) {
 const defs = `<defs>
  <linearGradient id="edge" x2="1" y2="0">
   <stop stop-color="#92c3ff"/><stop offset=".16" stop-color="#effaff"/>
   <stop offset=".42" stop-color="#a9d1ff"/><stop offset=".85" stop-color="#4985ea"/>
   <stop offset="1" stop-color="#3259ad"/>
  </linearGradient>
  <linearGradient id="face" x1="0" y1="0" x2=".16" y2="1">
   <stop stop-color="#e7f5ff"/><stop offset=".15" stop-color="#8dbdff"/>
   <stop offset=".53" stop-color="#3168d2"/><stop offset="1" stop-color="#0f2e79"/>
  </linearGradient>
  <linearGradient id="shine" x1="0" y1="0" x2="1" y2=".2">
   <stop stop-color="#fff" stop-opacity=".98"/><stop offset=".26" stop-color="#b7dbff" stop-opacity=".5"/>
   <stop offset=".7" stop-color="#5797fc" stop-opacity=".15"/><stop offset="1" stop-color="#132e72" stop-opacity=".8"/>
  </linearGradient>
 </defs>`;
 const fins=[];
 for(let i=-5;i<106;i++){
  const x=i*12, t=i/100, phase=variant*.42;
  const peak=(at,spread)=>Math.exp(-(((t-at)/spread)**2));
  const height=30+86*peak(.09+phase*.08,.092)+39*peak(.285,.06)+20*peak(.46,.08)+
    58*peak(.68-phase*.1,.08)+108*peak(.924,.09)+8*Math.sin(t*37+phase);
  const tilt=17*Math.cos(t*9+phase)+7;
  const depth=6+9*(1+Math.sin(11*t+phase));
  const h=Math.round(height+25);
  const d=depth.toFixed(1);
  const side=`M0 3 Q0 -1 5 -1 L${d} 6 Q${depth+4} 8 ${depth+4} 15 V${h} H0Z`;
  fins.push(`<g transform="translate(${x} ${174-h}) skewX(${tilt.toFixed(1)})">
    <path d="${side}" fill="url(#face)"/>
    <path d="${side}" fill="url(#shine)"/>
    <rect x="-3" y="-2" width="7" height="${h}" rx="3.5" fill="url(#edge)" stroke="#daedff" stroke-width=".55"/>
  </g>`);
 }
 return `<svg class="art" viewBox="0 0 1200 150" preserveAspectRatio="none" aria-hidden="true">${defs}${fins.join('')}</svg>`;
}
const waves=modes.map((_,index)=>ribbon(index));
const words=s=>(s.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu)||[]).filter(x=>!['the','and','are','for','have','what','about','from','was','who','can','will','you','our','would','should','this','that','could','with','your','how','ask','all'].includes(x));
function matchNote(){
 if(!base)return '';
 let b=bases[base],notes=b.body.split(/\n+/).map(v=>v.trim()).filter(Boolean);
 if(!direction&&b.example)return notes[referenceIndex[topic()]];
 const query=words(direction||[lines[idx][2],...topics[topic()].map(a=>a[0])].join(' '));
 let best=0,result='';
 for(let note of notes){
  const tokens=new Set(words(note)),score=query.filter(w=>tokens.has(w)).length;
  if(score>best){best=score;result=note}
 }
 return result;
}
function renderMain(){
 if(!$('home').hidden){$('homeBase').textContent=bases[base].name;return}

 $('base').hidden=!!live&&!base;
 $('base').innerHTML=icon('book')+'<span>'+escapeText(bases[base].name)+'</span>'+icon('down');
 $('base').setAttribute('aria-label','Knowledge base · '+bases[base].name);
 if(live)renderLive();
 else {
 const q=key(mode),a=tip(q),note=matchNote();
 $('suggestion').innerHTML='<article class="hero '+(!showArt?'plain':'')+'"><div><h3>'+a[0]+'</h3><p>'+a[1]+'</p></div>'+(showArt?waves[mode]:'')+suggestionActions(q)+'</article>'+
 (base?'<button class="reference" id="ref">'+icon('book')+'<span><strong>'+escapeText(bases[base].name)+'</strong> '+(note?escapeText(note.slice(0,220))+(note.length>220?'…':''):'No matching note for this topic.')+'</span></button>':'');
 if(base)$('ref').onclick=showSource;
 }
 $('choices').innerHTML=modes.map((m,i)=>'<button data-mode="'+i+'" aria-pressed="'+(i===mode)+'">'+icon(['ask','alert','split'][i])+m+'</button>').join('');
 $('direction').hidden=!direction;
 $('direction').textContent=live?direction:direction?'Demo direction · '+direction+(base?' · Searching notes by keyword':' · Select a knowledge base to search notes'):'';
 $('clear').hidden=!direction&&mode===(live?-1:0);
 if(live)$('steerToggle').querySelector('span').textContent=mode>=0?modes[mode]:direction?'Direction active':'Steer';
 $('others').innerHTML=!live&&showNotes?'<h3 class="smallhead">Other suggestions</h3>'+modes.map((_,i)=>i===mode?'':row(key(i))).join(''):'';
}
const channelLabel=channel=>channel==='tab'?'Meeting tab':channel==='mic'?'Microphone':channel==='unknown'?'Source uncertain':'';
function renderFeed(){
 let feed=$('feed'),talk=tab==='talk';
 $('talk').setAttribute('aria-pressed',talk);$('saved').setAttribute('aria-pressed',!talk);
 $('count').textContent=marks.size;$('playback').hidden=!talk||live?.input==='live';
 if(live&&talk){
  feed.innerHTML=live.transcript.map(([s,text,source])=>'<div class="line"><div class="words">'+(source?'<b>'+channelLabel(source)+'</b> ':'')+'<time>'+time(s)+'</time><p>'+escapeText(text)+'</p></div></div>').join('');
  feed.scrollTop=feed.scrollHeight;
  return;
 }
 if(talk){
  feed.innerHTML=lines.slice(0,idx+1).map(([s,me,line],i)=>'<div class="line '+(i===idx?'latest':'')+'"><span class="avatar '+(me?'':'client')+'">'+(me?'Y':'A')+'</span><div class="words"><div class="author"><b>'+(me?'You':'Alex')+'</b><time>'+time(s)+'</time></div><p>'+line.replace(/\*([^*]+)\*/g,i===idx?'<mark>$1</mark>':'$1')+'</p></div></div>').join('');
  feed.scrollTop=feed.scrollHeight;
 }else{
  feed.innerHTML=marks.size?[...marks].reverse().map(row).join(''):'<div class="empty"><h3>No saved suggestions yet</h3>Bookmark a suggestion to revisit it here.</div>';
  feed.scrollTop=0
 }
}
function setControls(){
 document.body.classList.toggle('paused',!running||ended||(!live&&$('modal').open));
 document.body.classList.toggle('focus',focusMode&&!ended);
 $('focus').innerHTML=focusMode?icon('reduce')+'Exit focus':icon('focus')+'Focus mode';
 $('focus').setAttribute('aria-pressed',focusMode);
 $('pause').innerHTML=running?icon('pause')+'Pause':icon('play')+(!live&&idx===lines.length-1?'Replay':'Resume');
 $('time').textContent=time(live?live.clock.seconds():seconds);$('speed').textContent=String(rate)+'×';
 $('prev').disabled=idx===0;$('next').disabled=live ? live.complete||!running : idx===lines.length-1;
 if(live) {
   $('pause').disabled=!live.ready||!!live.transition;
   $('shareTab').hidden=!(live.active&&live.profile==='conversation');
   $('shareTab').textContent=live.sharing?'Stop tab audio':live.picking?'Cancel sharing':'Add tab audio';
   $('live').textContent=live.input==='live'?(running?(live.active?'Mic on':'Starting…'):'Mic off'):'Replay';
   $('replyNow').hidden=!live.model;
   $('replyNow').disabled=!running||live.busy||!live.transcript.length;
   if($('modal').open && $('stats'))renderDiagnostics();
   $('connection').textContent=[live.profile==='solo'?'Solo':'Conversation',live.tabStatus,live.replay?(live.complete?'Script finished':'Replay '+live.stats.segments+'/'+(live.total||'…')):'',live.model?'':live.status,live.audio,live.gap,live.micIssue,live.holding?'Waiting for you to finish':'',live.busy?(live.stage==='answer'?'Thinking…':live.stage==='review'?'Checking relevance…':'Listening for context…'):live.outcome].filter(Boolean).join(' · ');
 }
 $('end').hidden=$('pause').hidden=ended;$('wave').hidden=ended;
}
function change(i,reset=true){
 if(i<0||i>=lines.length)return;
 const was=topic();idx=i;if(reset)seconds=lines[idx][0];
 if(idx===lines.length-1){running=false;notify('End of demo')}
 if(was!==topic()||base)renderMain();
 if(tab==='talk')renderFeed();setControls()
}
function renderAll(){setControls();renderMain();renderFeed()}
function togglePause(){if(ended)return;if(live)return pauseLive();if(!running&&idx===lines.length-1)change(0);running=!running;setControls()}
$('pause').onclick=togglePause;
$('focus').onclick=()=>{focusMode=!focusMode;setControls();if(live)renderLive();if(!focusMode)renderFeed()};
$('prev').onclick=()=>change(idx-1);
$('next').onclick=()=>{
 if(!live)return change(idx+1);
 live.manual=true;
 send({type:'next'});
};
$('talk').onclick=()=>{tab='talk';renderFeed()};
$('saved').onclick=()=>{tab='saved';renderFeed()};
$('speed').onclick=()=>{const rates=[1,1.5,2,0.5];rate=rates[(rates.indexOf(rate)+1)%rates.length];setControls()};
function modal(name,content){
 $('modalTitle').textContent=name;$('content').innerHTML=content;
 if(!$('modal').open)$('modal').showModal();setControls()
}
$('modal').setAttribute('aria-labelledby','modalTitle');
const closeModal=()=>$('modal').close();
$('close').onclick=closeModal;
$('modal').onclose=()=>{stopMic();setControls()};
$('modal').onclick=e=>{if(e.target===$('modal')){let r=$('modal').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeModal()}};
// Update just the open dialog's optional text. Never replace the controls,
// change focus, append a reply or reopen a dialog on a late completion.
function detailText(c,alt){
 if(c.why)return sayLine(c)+(alt
  ? '<ul>'+c.alternatives.map(a=>'<li>'+escapeText(a)+'</li>').join('')+'</ul>'
  : '<p>'+escapeText(c.why)+'</p>');
 if(c.status==='expired'||live.offline)return '<p>Extra details are no longer available for this reply.</p>';
 if(!running)return '<p>Resume the session and reopen this reply for details.</p>';
 if(c.status==='failed'||c.status==='busy'||c.status==='canceled')
  return '<p>Couldn’t load details. Reopen this reply to try again.</p>';
 return '<p>Loading details from the original conversation…</p>';
}
function updateDetail(msg){
 const id=live.details.get(msg.detailId);
 if(!id)return;
 const c=live.cards.get(id);
 c.status=msg.status;
 if(msg.status==='ready'){
  const {why,say,alternatives}=msg.detail;
  Object.assign(c,{why,say,alternatives});
 }
 if(msg.status==='expired'||msg.status==='ready')live.details.delete(msg.detailId);
 const panel=$('detailText');
 if($('modal').open&&panel?.dataset.card===id)
  panel.innerHTML=detailText(c,panel.dataset.view==='alt');
}
function detail(id,alt=false){
 if(live){
  const c=live.cards.get(id);
  const heading='<h3>'+escapeText(c.title)+'</h3>';
  const body=c.body===c.title?'':'<p class="answer">'+escapeText(c.body)+'</p>';
  if(c.detailId && running && live.model && !c.why && !['loading','expired'].includes(c.status)){
   c.status='loading';
   send({type:'detail',detailId:c.detailId});
  }
  const evidence=alt&&!c.detailId?'':'<p>Transcript · '+(c.channel?channelLabel(c.channel)+' · ':'')+escapeText(c.evidence)+'</p>'+reference(c);
  const details='<div id="detailText" role="status" data-card="'+id+'" data-view="'+(alt?'alt':'why')+'">'+detailText(c,alt)+'</div>';
  const toggle='<button data-'+(alt?'open':'alt')+'="'+id+'">'+(alt?'Why?':'Alternatives')+'</button>';
  modal(alt?'Alternatives':'Why this reply?',heading+body+details+evidence+toggle+bookmark(id));
  // Switching between dialogs replaces the focused button and can leave the
  // new content scrolled past its beginning on a small screen.
  $('modal').scrollTop=0;
  $('close').focus({preventScroll:true});
  return;
 }
 const [t,n]=unpack(id),a=topics[t];
 modal(alt?'Alternatives':'Why this suggestion?', '<h3>'+title(id)+'</h3>'+(alt?'<ul>'+a.map((item,i)=>i===n?'':'<li><strong>'+item[0]+'</strong> '+item[1]+'</li>').join('')+'</ul>':'<p>'+tip(id)[2]+'</p>')+'<div class="action">'+(alt?'<button data-open="'+id+'">Why?</button>':'<button data-alt="'+id+'">Alternatives</button>')+bookmark(id)+'</div>');
}
document.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;const {save,open,alt}=b.dataset;
 if(save!==undefined){
  if(marks.has(save))marks.delete(save);else marks.add(save);
  document.querySelectorAll('[data-save="'+save+'"]').forEach(m=>{m.setAttribute('aria-pressed',marks.has(save));m.setAttribute('aria-label',(marks.has(save)?'Unsave':'Save')+' · '+title(save))});
  $('count').textContent=marks.size;if(tab==='saved')renderFeed();
  if(ended)renderSummary();if(!$('modal').open)notify(marks.has(save)?'Suggestion saved':'Bookmark removed');
 }
 if(open!==undefined)detail(open);
 if(alt!==undefined)detail(alt,true);
 if(b.dataset.mode!==undefined){mode=Number(b.dataset.mode);steer();renderMain();if(live)$('steerToggle').click()}
});
$('clear').onclick=()=>{mode=live?-1:0;direction='';steer();$('instruction').value='';renderMain()};
$('command').onsubmit=e=>{
 e.preventDefault();direction=$('instruction').value.trim();
 if(live){steer();if(!$('steer').hidden)$('steerToggle').click()}
 else if(direction){
 const query=words(direction);
 const hits=[['ask','question','questions','clarify'],['check','risk','risks','assumption','assumptions','challenge','verify','validate'],['alternatives','explore','ideas','options','other','alternative']].map(terms=>terms.filter(t=>query.includes(t)).length);
 if(Math.max(...hits)>0)mode=hits.indexOf(Math.max(...hits));
 }
 $('instruction').value='';renderMain()
};
function showSource(){
 modal(bases[base].name,'<p class="sourceText">'+escapeText(bases[base].body)+'</p><button id="switch" class="dark">Switch knowledge base</button>');
 $('switch').onclick=chooseBase
}
function chooseBase(){
 modal('Knowledge base','<p>Choose one set of notes. '+(live||!$('home').hidden?'Matching passages can inform advice.':'The demo matches keywords locally. Suggestions are scripted.')+'</p>'+bases.map((b,i)=>'<button class="sourceChoice" data-source="'+i+'">'+icon('book')+'<span>'+escapeText(b.name)+'<small>'+(i?(b.folder?'Local folder':b.example?'Example notes':'Session notes'):'Conversation only')+'</small></span>'+(i===base?icon('check'):'')+'</button>').join('')+'<button id="addBase" class="dark">Add notes</button>');
 document.querySelectorAll('[data-source]').forEach(b=>b.onclick=()=>{
  const next=Number(b.dataset.source);
  if(next!==base){base=next;sourceChanged()}
  else if(bases[next].folder)send({type:'source',folder:bases[next].folder});
  renderMain();closeModal();
 });
 $('addBase').onclick=addNotes
}
$('base').onclick=chooseBase;
function addNotes(){
 modal('Add notes','<p>Paste notes or choose a text file. Notes stay in this tab until you reload. Use one fact per line.</p><form id="noteForm"><label>Name<input required maxlength="45" id="noteTitle" placeholder="My notes"></label><label>Notes<textarea required rows="6" maxlength="100000" id="noteBody"></textarea></label><input type="file" id="file" accept=".txt,.md,text/plain,text/markdown"><div id="error" role="alert"></div><button type="submit" class="dark">Use these notes</button></form>');
 $('file').onchange=async e=>{
  const f=e.target.files[0],body=$('noteBody'),name=$('noteTitle'),err=$('error');if(!f)return;
  if(f.size>100000||!(/\.(txt|md)$/i.test(f.name))){err.textContent='Choose a .txt or .md file under 100 KB.';return}
  try{body.value=await f.text();if(!name.value)name.value=f.name.slice(0,45);err.textContent=''}catch{err.textContent='Could not read the file.'}
 };
 $('noteForm').onsubmit=e=>{
  e.preventDefault();const name=$('noteTitle').value.trim(),body=$('noteBody').value.trim();
  if(!name||!body||bases.some(b=>b.name.toLowerCase()===name.toLowerCase())){$('error').textContent='Add notes and a unique name.';return}
  base=bases.push({name,body})-1;sourceChanged();renderMain();closeModal()
 }
}
$('config').onclick=()=>{
 modal('Settings','<label class="setting">Show waveform artwork<input type="checkbox" id="artCheck" '+(showArt?'checked':'')+'></label><label class="setting">Other suggestions outside focus mode<input type="checkbox" id="notesCheck" '+(showNotes?'checked':'')+'></label><label class="setting">Demo speed<select id="pace">'+[0.5,1,1.5,2].map(v=>'<option value="'+v+'" '+(v===rate?'selected':'')+'>'+v+'×</option>').join('')+'</select></label><button class="dark" id="ok">Done</button>');
 $('artCheck').onchange=e=>{showArt=e.target.checked;renderMain()};
 $('notesCheck').onchange=e=>{showNotes=e.target.checked;renderMain()};
 $('pace').onchange=e=>{rate=Number(e.target.value);setControls()};$('ok').onclick=closeModal
};
$('demo').onclick=()=>{
 modal('Interactive demo','<p>The conversation and suggestions are scripted. Try a different direction to change the next suggestion, or select a knowledge base to see matching notes.</p><p>Typed directions match keywords for questions, risks and alternatives. No AI is connected. The microphone test is separate.</p><button class="dark" id="again">Play from the beginning</button>');
 $('again').onclick=restart
};
$('end').onclick=()=>{
 if(live)return finishLive('Session ended.');
 modal('End this demo?','<p>Review saved suggestions or return to this point in the conversation.</p><button class="dark" id="finish">End and review</button><button class="bare" id="cancel">Cancel</button>');
 $('cancel').onclick=closeModal;$('finish').onclick=()=>{ended=true;running=false;closeModal();$('work').hidden=true;$('summary').hidden=false;setControls();renderSummary()}
};
function renderSummary(){
 $('summary').innerHTML='<h2>Demo ended</h2><p>Bookmarks are available until you reload the page.</p><h3 class="smallhead">Saved suggestions ('+marks.size+')</h3>'+([...marks].map(row).join('')||'<p>No saved suggestions.</p>')+'<button class="dark" id="resume">Back to session</button> <button class="bare" id="restart">Restart</button>';
 $('restart').onclick=restart;$('resume').onclick=()=>{ended=false;$('work').hidden=false;$('summary').hidden=true;renderAll()}
}
function restart(){
 closeModal();ended=false;idx=0;seconds=lines[0][0];running=true;tab='talk';$('work').hidden=false;$('summary').hidden=true;renderAll()
}
document.addEventListener('keydown',e=>{
 if(!$('home').hidden||$('modal').open||ended||e.ctrlKey||e.metaKey||e.altKey||e.target.closest('input,textarea,select'))return;
 if(e.key==='Escape'&&focusMode)$('focus').click();
 if(e.code==='Space'&&!e.target.closest('button')){e.preventDefault();togglePause()}
});
new ResizeObserver(()=>{
 if(focusMode||ended||window.innerWidth<=905)return;
 const h=$('coach').offsetHeight-(showNotes?12:0);
 $('work').style.setProperty('--pane',Math.max(440,h)+'px');
 if(tab==='talk')$('feed').scrollTop=$('feed').scrollHeight;
}).observe($('coach'));
$('homeBrand').append(document.querySelector('.brand').cloneNode(true));
function leaveHome(){
 $('home').hidden=true;
 document.querySelector('header').hidden=false;
 $('work').hidden=false;
}
$('homeBase').onclick=chooseBase;
$('homeMode').onchange=()=>{$('meetingNotice').hidden=$('homeMode').value!=='conversation'};
$('listenNow').onclick=()=>startLive('live',$('homeLanguage').value,true);
$('localStart').onclick=()=>startLive('live',$('homeLanguage').value,false);
$('replays').onclick=()=>{
 $('live').click();
 $('input').value=defaultSoloReplay;
 $('language').value=$('homeLanguage').value;
 $('input').onchange();
};
$('tryDemo').onclick=()=>{
 leaveHome();
 running=true;
 base=0;
 renderAll();
};
if(location.hash==='#demo'){history.replaceState(null,'',location.pathname);$('tryDemo').click()}
let prior=performance.now();
setInterval(()=>{
 if(live){
  const elapsed=Math.floor(live.clock.seconds());
  if($('modal').open && $('stats') && live.lastSecond!==elapsed){
   live.lastSecond=elapsed;
   renderDiagnostics();
  }
  $('time').textContent=time(elapsed);
  return;
 }
 const now=performance.now(),dt=Math.min((now-prior)/1000,.5);prior=now;
 if(!running||ended||$('modal').open||document.hidden)return;
 seconds+=dt*rate;
 if(idx+1<lines.length&&seconds>=lines[idx+1][0])change(idx+1,false);
 $('time').textContent=time(seconds)
},150);
// Local amplitude and silence experiment. No MediaRecorder or network calls.
let stream,ctx,frame,request=0,delay=950;
function pauseDetector(){
 let start=0,last=0,began=0;
 return function detect(rms,now,pause){
  if(rms>.014){
   if(!began)began=now;
   if(!start&&now-began>=80)start=began;
   last=now;
  }else began=0;
  let duration=null;
  if(start&&now-last>pause){duration=last-start;start=0}
  return {duration,label:start?(now-last>130?'Brief pause…':'Sound detected'):'Waiting for sound'};
 }
}
function stopMic(){
 request++;
 if(frame)cancelAnimationFrame(frame);
 if(stream)stream.getTracks().forEach(t=>t.stop());
 if(ctx)ctx.close().catch(()=>{});
 stream=ctx=frame=null;
}
$('mic').onclick=()=>{
 modal('Test microphone','<p>Speak, then pause. This test measures volume on your device. No audio is saved, sent or transcribed.</p><div id="meter"><strong id="status">Microphone off</strong><canvas id="signal" width="740" height="144"></canvas><div id="micMsg" role="status">The demo pauses during this test.</div></div><label for="silence" class="setting">Silence between segments <b id="delay"></b></label><input id="silence" type="range" min="350" max="2000" step="50" value="'+delay+'"><button class="dark" id="startMic">Enable microphone</button>');
 const update=()=>{delay=Number($('silence').value);$('delay').textContent=(delay/1000).toLocaleString('en-US')+' s'};
 $('silence').oninput=update;update();
 const canvas=$('signal'),g=canvas.getContext('2d'),bars=Array(74).fill(0);
 function draw(v){bars.shift();bars.push(v);g.clearRect(0,0,740,144);g.fillStyle='#80baff';bars.forEach((amp,i)=>{const h=Math.max(3,amp*138);g.fillRect(10*i+2,72-h/2,6,h)})}
 draw(0);
 const btn=$('startMic'),status=$('status'),msg=$('micMsg');
 function halt(text){stopMic();status.textContent='Microphone off';msg.textContent=text;btn.textContent='Enable microphone';btn.disabled=false;bars.fill(0);draw(0)}
 btn.onclick=async()=>{
  if(stream){halt('Test complete. No audio saved.');return}
  if(!navigator.mediaDevices?.getUserMedia||!(window.AudioContext||window.webkitAudioContext)){halt('Open this page in its own HTTPS tab in a browser that supports microphone access.');return}
  const token=++request;btn.disabled=true;btn.textContent='Waiting for permission…';msg.textContent='Allow microphone access in your browser to begin.';
  try{
   ctx=new (window.AudioContext||window.webkitAudioContext)();
   await ctx.resume();
   if(token!==request)return;
   const source=await navigator.mediaDevices.getUserMedia({audio:true,video:false});
   if(token!==request||!$('modal').open){source.getTracks().forEach(t=>t.stop());return}
   stream=source;let audio=ctx.createMediaStreamSource(stream),analyser=ctx.createAnalyser();
   audio.connect(analyser);analyser.fftSize=2048;
   let data=new Float32Array(analyser.fftSize),count=0,prev=0,detect=pauseDetector();
   stream.getAudioTracks()[0].onended=()=>{if(token===request)halt('The browser stopped microphone access.')};
   btn.disabled=false;btn.textContent='Disable microphone';msg.textContent='Speak for a few seconds and pause.';
   function listen(now){
    if(token!==request)return;
    frame=requestAnimationFrame(listen);if(now-prev<33)return;prev=now;
    analyser.getFloatTimeDomainData(data);
    let sum=0;for(const v of data)sum+=v*v;
    const rms=Math.sqrt(sum/data.length);draw(Math.min(1,rms*9));
    const {duration,label}=detect(rms,now,delay);
    if(duration!==null){
     count++;msg.textContent='Segment '+count+' · '+(duration/1000).toFixed(1)+' s of sound detected';
    }
    status.textContent=label;
   }
   frame=requestAnimationFrame(listen);
  }catch(err){
   if(token!==request)return;
   halt(err.name==='NotAllowedError'?'Microphone blocked. Open this site in a separate tab and allow microphone access in your browser settings.':err.name==='NotFoundError'?'No microphone found. Connect one and try again.':'Microphone unavailable. Check your device and browser permissions.')
  }
 }
};
window.addEventListener('pagehide',stopMic);
document.addEventListener('visibilitychange',()=>{if(document.hidden&&ctx){stopMic();closeModal()}});

function reference({note}){
 return note?'<p class="reference">'+icon('book')+'<span>'+escapeText(note.name)+' · line '+note.line+' — '+escapeText(note.text)+'</span></p>':'';
}
function sayLine(card){
 if(!card.say||card.say===card.body||card.say===card.why)return '';
 return '<div class="say"><strong>You could say</strong><div>“'+escapeText(card.say)+'”</div></div>';
}
// The reply log is append-only for the life of this meeting. Transcript
// events, modal changes and model status must never replace earlier replies.
function renderLive(){
 if(live.hasEntries)return;
 const label=live.model?'Cue':'';
 const title=!running?'Paused':label?'Listening for context':live.input==='live'?'Listening':'Replaying conversation';
 let hint=focusMode?'Exit focus to see the transcript.':'Transcript only. Advice is off.';
 if(label)hint=escapeText(label)+' will reply here when there’s something to add.';
 else if(live.status==='Connecting…'||live.status==='Checking Codex…')hint=live.status;
 if(label&&live.profile==='solo')hint='Think aloud, ask a question or read a ticket. You can steer by voice.';
 if(!running)hint='Resume when you’re ready to continue.';
 $('suggestion').innerHTML='<article class="hero plain"><div><h3>'+title+'</h3><p>'+hint+'</p></div></article>';
}
function atLatest(el){
 const last=el.lastElementChild;
 return el.scrollHeight-el.clientHeight-el.scrollTop<40 ||
  (last && last.offsetHeight>el.clientHeight && Math.abs(last.getBoundingClientRect().top-el.getBoundingClientRect().top)<=4);
}
// Show the entire latest reply when it fits, otherwise start at its conclusion.
function showLatest(log){
 const last=log.lastElementChild;
 if(last)log.scrollTop=log.scrollHeight-Math.max(log.clientHeight,last.offsetHeight);
}
function appendScriptLine(text){
 const entry=document.createElement('article');
 entry.className='reply scripted';
 entry.innerHTML='<div class="byline"><strong>Programmer · Scripted line '+live.stats.segments+'</strong><time>'+time(seconds)+'</time></div><p class="analysis"></p>';
 entry.lastElementChild.textContent=text;
 appendEntry(entry);
}
function appendReply(card,model,detailId){
 const id='card'+(++live.sequence);
 live.cards.set(id,card);
 if(detailId){
  card.detailId=detailId;
  live.details.set(detailId,id);
 }
 const author=model==='gpt-6.3-astra'?'Astra':model==='gpt-6.2-sol'?'Sol':model||'Codex';
 const entry=document.createElement('article');
 entry.className='reply';
 // Conversation's complete answer lives in body, including for Reply now.
 // Keep the original card for the dialogs and do not clip qualifications.
 const answer=live.profile==='conversation'
  ? '<h3 class="insight">'+escapeText(card.body)+'</h3>'
  : '<h3>'+escapeText(card.title)+'</h3><p class="analysis">'+escapeText(card.body)+'</p>'+reference(card);
 entry.innerHTML='<div class="byline">'+icon('spark')+'<strong>'+escapeText(author)+'</strong><time>'+time(seconds)+'</time>'+
  (base?'<span class="sourceName">'+escapeText(bases[base].name)+'</span>':'')+'</div>'+
  answer+suggestionActions(id);
 appendEntry(entry);
}
function appendEntry(entry){
 const log=$('suggestion');
 const follow=!live.hasEntries||atLatest(log);
 if(!live.hasEntries)log.replaceChildren();
 live.hasEntries=true;
 log.append(entry);
 if(follow)showLatest(log);
 $('latest').hidden=follow;
}
$('suggestion').onscroll=()=>{
 if(live?.hasEntries)$('latest').hidden=atLatest($('suggestion'));
};
$('latest').onclick=()=>showLatest($('suggestion'));
$('steerToggle').onclick=()=>{
 const log=$('suggestion');
 const pinned=log.scrollHeight-log.clientHeight-log.scrollTop<4;
 $('steer').hidden=!$('steer').hidden;
 $('steerToggle').setAttribute('aria-expanded',!$('steer').hidden);
 // Keep a reader partway through a long reply at the same passage.
 if(pinned&&live.hasEntries)log.scrollTop=log.scrollHeight;
};

// Keep only event labels and session timestamps, never the underlying speech.
function activity(label){
 const list=live.stats.events;
 list.unshift({at:time(seconds),label});
 if(list.length>8)list.pop();
}

function sessionState(){
 if(!running)return 'Paused';
 if(!live.ready)return 'Connecting…';
 if(live.offline)return 'Replies unavailable';
 if(live.busy)return live.stage==='answer'?'Writing a reply…':live.stage==='review'?'Checking the draft against new speech…':'Checking whether to reply…';
 if(live.holding)return 'Waiting for you to finish';
 if(live.due)return 'Next check in '+Math.max(0,Math.ceil((live.due-Date.now())/1000))+' s';
 if(live.complete)return 'Replay finished';
 if(live.input!=='live')return 'Playing the script';
 return live.audio || (live.active?'Listening':'Starting the microphone…');
}

const discardLabels={
 answered:'Point already resolved',contradicted:'Contradicted by a correction',obsolete:'No longer applicable',
 off_topic:'Topic changed',misleading:'Would mislead',review_limit:'Speech advanced through both reviews',
 replaced:'New information prompted another draft',overflow:'Too much speech to review',drop:'Dropped by monitor',hold:'Replies on hold'
};
const stages={queue:'Scheduling wait',monitor:'Monitor check',answer:'Reply generation',review:'Relevance review',detail:'Optional details'};
const numberFormat=new Intl.NumberFormat('en');
function renderDiagnostics(){
 const d=live.stats;
 const sourceOf=slot=>{
  if(!slot?.segment)return '—';
  const index=live.transcript.length-(d.segments-slot.segment)-1;
  const at=live.transcript[index]?.[0];
  return 'Segment '+slot.segment+(slot.channel?' · '+channelLabel(slot.channel):'')+(at==null?'':' · '+time(at));
 };
 const memoryHistory=slot=>slot?slot.kept+' kept · '+slot.replaced+' replaced · '+slot.cleared+' cleared':'—';
 const {problem,objective}=d.memory??{};
 const duration=ms=>ms==null?'—':(ms/1000).toFixed(1)+' s';
 const reports=(tokens,count)=>count?numberFormat.format(tokens):'—';
 const values={
  state:sessionState(),elapsed:time(live.clock.seconds()),segments:d.segments,shown:live.sequence,
  last:!live.advice?'Transcript only. Model requests are off.':d.events.length?
   d.events[0].at+' · '+d.events[0].label:'No decisions yet',issue:d.issue,
  latency:duration(d.lastLatency),average:duration(d.timed?d.totalLatency/d.timed:null),
  checks:d.checks,waits:d.waits,reviews:d.reviews,attempts:d.requests,
  quiet:d.quiet,duplicates:d.duplicates,stale:d.stale,rejected:d.rejected,
  problem:sourceOf(problem),problemChanges:memoryHistory(problem),
  objective:sourceOf(objective),objectiveChanges:memoryHistory(objective),
  ignoredUpdates:(problem?.ignored??0)+(objective?.ignored??0),
  replyMemory:d.replyMemory??'—',
  replyModel:d.replyModel||'—',monitor:d.monitor||'—',monitorEffort:d.monitorEffort||'—',
  replyEffort:d.replyEffort||'—',
  ...d.tiers,...d.discards,fallbacks:d.fallbacks,
  ...Object.fromEntries(Object.entries(d.selected).map(([tier,count])=>['pick_'+tier,count])),
  ...Object.fromEntries(Object.keys(stages).map(stage=>{
   const sample=d.timings[stage];
   return ['time_'+stage,sample?duration(sample.total/sample.count)+' · '+sample.count:'—'];
  })),
  backgroundUsage:reports(d.backgroundTokens,d.backgroundReports),background:d.background,
  detailUsage:reports(d.detailTokens,d.detailReports),details:d.details,
  replyUsage:reports(d.replyTokens,d.replyReports),monitorUsage:reports(d.monitorTokens,d.monitorReports),
  total:reports(live.tokens,d.replyReports+d.monitorReports+d.detailReports+d.backgroundReports),
  coverage:(d.replyReports+d.monitorReports+d.detailReports+d.backgroundReports)+' of '+(d.requests+d.checks+d.reviews+d.details+d.background),
  source:bases[base].name,profile:live.profile==='solo'?'Solo':'Conversation',
  input:live.replay?.name??{live:live.sharing?'Microphone + tab':'Microphone',script:'Team handoff',correction:'Friday replay'}[live.input],
  capture:live.input==='live'?(live.active?'On':'Off'):d.segments+' / '+(live.total??'—'),
  audio:time(d.bytes/32000),tabAudio:time((d.tabBytes||0)/32000),echoes:d.echoes||0,filtered:d.filtered,gaps:d.gaps,retries:d.retries,errors:d.errors,
  sessions:d.sessions??'—',recent:d.lastSegment==null?'—':time(d.lastSegment)
 };
 const checks=$('replayChecks');
 if(checks){
  const changed=live.manual || base!==0;
  // A rejected draft is a delivery failure. Optional details are independent
  // of the first answer. Other issues can leave line decisions incomplete.
  const blocked=live.offline||d.errors!==d.rejected+d.detailFailures;
  const summary=live.complete&&!changed&&!blocked&&live.model
   ? replayChecks(live.replay.turns,d.outcomes) : null;
  checks.querySelector('dl').hidden=!summary;
  if(summary){
   Object.assign(values,summary);
   const reported=d.monitorReports+d.replyReports;
   values.tokensPerLine=reported&&reported===d.checks+d.requests+d.reviews
    ? numberFormat.format(Math.round((d.monitorTokens+d.replyTokens)/d.segments)) : '—';
  }
  const note=changed?'Run again on General without pausing, skipping, steering or requesting a reply.'
   : blocked?'This run had a session issue. Retry before comparing results.'
   : !summary?'Checks appear after the last decision. Let the script play automatically.'
   : d.rejected?'Missed questions include rejected drafts. Mean wait covers displayed answers only. See Validation failures for each reason.'
   : 'Time includes scheduling for questions with replies. Tokens cover monitoring, writing and review. Optional details count separately. Check each reply for accuracy.';
  const hint=checks.querySelector('p');
  if(hint.textContent!==note)hint.textContent=note;
 }
 const report=$('latencyReport');
 if(report){
  const button=$('copyLatency');
  const invalid=live.manual||base!==0;
  const count=d.traces.length;
  $('latencyHint').textContent=invalid?'Run automatically on General for per-line timings.':
   !count?'Waiting for a decision.':
   count+' of '+live.replay.turns.length+' decisions. Means cover answered questions. Indented times are part of each call.';
  button.disabled=invalid||!count;
  $('latencyData').hidden=button.disabled;
  if(!button.disabled && report.count!==count){
   const {rows,text}=latencyReport(live.replay.name,live.replay.turns,d.traces);
   report.count=count;
   report.value=text;
   $('copyStatus').textContent='';
   $('latencySummary').innerHTML=rows.map(([label,value])=>
    '<div><dt>'+escapeText(label)+'</dt><dd>'+escapeText(value)+'</dd></div>').join('');
  }
 }
 const panel=$('stats');
 panel.querySelectorAll('[data-stat]').forEach(node=>{
  const value=String(values[node.dataset.stat]??'');
  if(node.textContent!==value)node.textContent=value;
 });
 const breakdown=$('modelUsage');
 if(breakdown && breakdown.reports!==d.replyReports+d.monitorReports+d.detailReports+d.backgroundReports){
  breakdown.reports=d.replyReports+d.monitorReports+d.detailReports+d.backgroundReports;
  breakdown.innerHTML=Array.from(d.usage,([model,c])=>{
   const rate=c.share!=null?(100*c.share).toFixed(1)+'%':'—';
   const entries={'Input':c.inputTokens,'Cached input':c.cachedInputTokens,'Cached share':rate,
    'Output':c.outputTokens,'Reasoning':c.reasoningOutputTokens,'Detailed reports':c.complete+' of '+c.reports};
   return '<strong>'+escapeText(model)+'</strong><dl>'+Object.entries(entries).map(([label,value])=>
    '<div><dt>'+label+'</dt><dd>'+(typeof value==='string'?value:reports(value,c.complete))+'</dd></div>').join('')+'</dl>';
  }).join('')||'<p>Waiting for usage reports.</p>';
 }
 $('sources').disabled=!live.ready;
 $('sessionIssue').hidden=!d.issue;
 const failures=$('validationFailures');
 if(d.rejected&&failures.count!==d.rejected){
  failures.hidden=false;
  failures.count=d.rejected;
  failures.querySelector('dl').replaceChildren(...d.failures.map(({where,reason})=>{
   const row=document.createElement('div'),label=document.createElement('dt'),detail=document.createElement('dd');
   label.textContent=where;
   detail.textContent=reason;
   row.append(label,detail);
   return row;
  }));
  failures.querySelector('p').hidden=d.rejected===d.failures.length;
 }
 const history=$('activity');
 if(history.firstEntry!==d.events[0]){
  history.firstEntry=d.events[0];
  history.replaceChildren(...d.events.map(({at,label})=>{
   const li=document.createElement('li'),stamp=document.createElement('time');
   stamp.textContent=at;
   li.append(stamp,label);
   return li;
  }));
 }
 $('activityGroup').hidden=!d.events.length;
}

// Build the controls once so live updates preserve keyboard focus and expanded sections.
$('diagnostics').onclick=()=>{
 const rows=items=>'<dl>'+Object.entries(items).map(([key,label])=>
  '<div><dt>'+label+'</dt><dd data-stat="'+key+'"></dd></div>').join('')+'</dl>';
 const group=(title,items,hint='')=>'<details><summary>'+title+'</summary>'+rows(items)+
  (hint?'<p>'+hint+'</p>':'')+'</details>';
 const mic=live.input==='live';
 const discardRows={...discardLabels};
 if(live.profile==='solo'){
  for(const key of ['answered','contradicted','obsolete','off_topic','misleading','replaced'])delete discardRows[key];
 }else delete discardRows.hold;
 modal('Session',`<div id="stats">
  <button id="sources">${icon('book')}Knowledge base <span data-stat="source"></span>${icon('down')}</button>
  <h3>Diagnostics</h3>
  <div class="current"><strong data-stat="state"></strong><time data-stat="elapsed"></time></div>
  <p data-stat="last"></p>
  <p id="sessionIssue" hidden>Latest issue · <span data-stat="issue"></span></p>
  <div class="totals">${rows(live.advice?{segments:'Segments',shown:'Replies shown',latency:'Last reply time'}:
   {segments:'Segments',recent:'Last segment',...(mic?{gaps:'Audio gaps'}:{capture:'Lines played'})})}</div>
  ${live.replay&&live.advice?`<details id="replayChecks"><summary>Replay checks</summary>${rows({
   answered:'Questions with a reply',missed:'Missed question lines',interrupted:'Replies during holds',interruptLines:'Interrupted lines',
   ...(live.replay.turns.includes('open')?{offered:'Unprompted reply lines'}:{}),rejectedLines:'Rejected lines',questionTime:'Mean wait for an answer',
   tokensPerLine:'Tokens per scripted line'
  })}<p></p></details>`:''}
  ${live.replay&&live.advice?`<details><summary>Replay latency</summary>
   <p id="latencyHint"></p>
   <div id="latencyData" hidden>
    <dl id="latencySummary"></dl>
    <button id="copyLatency">Copy timings</button> <span id="copyStatus" role="status"></span>
    <p>Includes every measured line and its decision calls. Excludes optional details. No transcript or reply text.</p>
    <textarea id="latencyReport" aria-label="Per-line timings in milliseconds" readonly wrap="off" rows="6"></textarea>
   </div>
  </details>`:''}
  <details id="validationFailures" hidden ${mic?'':'open'}><summary>Validation failures · <span data-stat="rejected"></span></summary>
   <dl></dl><p hidden>Showing the last 20 failures.</p>
  </details>
  ${live.advice?group('Reply decisions',{checks:'Monitor checks',waits:'Kept listening',attempts:'Reply attempts',reviews:'Relevance reviews',quiet:'No contribution',duplicates:'Already answered',stale:'Superseded by new speech',rejected:'Failed validation',average:'Average reply time'},
   'Times run from the first model call to display. Only shown replies count. Attempts include retries.') : ''}
  ${live.advice?group('Average time and count',Object.fromEntries(Object.entries(stages).map(([key,label])=>['time_'+key,label])),
   'Each model attempt counts, including retries and discarded drafts. Scheduling wait runs from the first queued input to processing and can overlap a previous call.') : ''}
  ${live.advice&&live.profile==='conversation'?group('Conversation memory',{
   problem:'Problem',problemChanges:'Problem history',objective:'Desired outcome',objectiveChanges:'Outcome history',
   ignoredUpdates:'Invalid updates ignored',replyMemory:'Sent for last shown reply'
  },'Numbers identify transcript segments. Kept counts later checks that retained a quote. Changing the knowledge base resets these counts.') : ''}
  ${live.advice?group('Why drafts were superseded',discardRows) : ''}
  ${live.advice?group('Routes chosen by monitor',{pick_solLow:'Sol low',pick_solMedium:'Sol medium',pick_astraMedium:'Astra medium',pick_astraHigh:'Astra high',fallbacks:'Tier unavailable'},
   'Counts per automatic reply attempt, including retries. See Models and usage for actual attempts, including Reply now.') : ''}
  ${live.advice?group('Models and usage',{replyModel:'Last reply model',monitor:'Monitor',monitorEffort:'Monitor effort',replyEffort:'Last reply effort',solLow:'Sol low replies attempted',solMedium:'Sol medium replies attempted',astraMedium:'Astra medium replies attempted',astraHigh:'Astra high replies attempted',replyUsage:'Reply tokens',monitorUsage:'Monitor and review tokens',details:'Detail attempts',detailUsage:'Detail tokens',...(live.anticipate?{background:'Background attempts',backgroundUsage:'Background tokens'}:{}),total:'Total reported tokens',coverage:'Calls with usage reports'},
   'A dash means no report. Incomplete calls may still use your subscription. Token counts do not indicate remaining quota.') : ''}
  ${live.advice?'<details><summary>Token cache by model</summary><div id="modelUsage"></div><p>Sol totals combine monitor and writer calls. Cached share is cached input divided by input across detailed reports. Cached input and reasoning are already included in input and output respectively. A dash means unavailable.</p></details>':''}
  ${group('Input and reliability',{profile:'Mode',input:'Input',capture:mic?'Microphone':'Lines played',...(mic?{audio:'Mic audio sent locally',...(live.profile==='conversation'?{tabAudio:'Tab audio sent locally',echoes:'Likely mic echoes skipped'}:{}),gaps:'Audio gaps',filtered:'Non-speech clips skipped'}:{}),recent:'Last transcript at',retries:'Retries scheduled',errors:'Issues',sessions:'Active sessions on server'})}
  <details id="activityGroup"><summary>Recent activity</summary><ol id="activity"></ol></details>
 </div>`);
 if($('copyLatency'))$('copyLatency').onclick=async()=>{
  const report=$('latencyReport'),status=$('copyStatus');
  try{
   await navigator.clipboard.writeText(report.value);
   status.textContent='Copied';
  }catch{
   report.focus();
   report.select();
   status.textContent='Timings selected. Copy with your keyboard.';
  }
 };
 $('sources').onclick=chooseBase;
};
$('keep').onclick=()=>send({type:'keep'});
$('replyNow').onclick=()=>{
 if(!live?.model||live.busy||!running)return;
 $('replyNow').disabled=true;
 $('steerToggle').click();
 live.manual=true;
 send({type:'reply'});
};

$('live').onclick=()=>{
 modal('Start a session','<label class="setting">Mode<select id="profile"><option value="solo">Solo</option><option value="conversation">Conversation</option></select></label><p id="profileHint"></p><label class="setting">Input<select id="input"><option value="live">Live microphone</option><option value="solo-cutover">Replay demo lines</option><option value="solo-peak">Replay peak audience</option><option value="solo-demo">Replay demo live</option><option value="script">Replay team handoff</option><option value="correction">Replay Friday correction</option></select></label><label class="setting">Speech<select id="language"><option value="auto">Auto</option><option value="pt">Português (Brasil)</option><option value="en">English</option></select></label><p>Recent text, conversation memory, directions, matching excerpts and draft replies go to OpenAI through your ChatGPT sign-in. Usage limits apply. Audio stays on this Mac.</p><div class="launch"><button id="begin" class="dark">Start with Codex</button><button id="localOnly" class="bare">Transcript only</button></div>');
 const profile=$('profile'),input=$('input');
 profile.onchange=()=>{
  if(profile.value==='conversation'&&soloReplays[input.value])input.value='script';
  if(profile.value==='solo'&&['script','correction'].includes(input.value))input.value=defaultSoloReplay;
  const replay=soloReplays[input.value];
  $('profileHint').textContent=replay
   ? replay.hint+' No microphone. Auto plays English. Choose Português for Brazilian Portuguese.'
   : input.value==='script'?'The original 16-line conversation about delays between teams. English only.'
   : input.value==='correction'?'Three lines about what is due Friday. English only.'
   : profile.value==='solo'
   ? 'Think aloud or ask questions directly. Say “let me finish” to hold replies, then ask for input when ready.'
   : 'Only the on-screen controls steer Cue.';
  if(profile.value==='conversation'&&input.value==='live')$('profileHint').textContent+=$('meetingNotice').textContent;
  $('profileHint').textContent+=$('detailNotice').textContent;
 };
 profile.onchange();
 input.onchange=()=>{
  if(input.value!=='live')profile.value=soloReplays[input.value]?'solo':'conversation';
  profile.onchange();
 };
 $('begin').onclick=()=>startLive($('input').value,$('language').value,true);
 $('localOnly').onclick=()=>startLive($('input').value,$('language').value,false);
};

function send(event){
 if(live?.ws.readyState===WebSocket.OPEN)live.ws.send(JSON.stringify(event));
}
function resetPending(){
 live.due=0;
 live.outcome='';
}
function updateControl(event){
 if(!live)return;
 // Pausing to read a finished run doesn't change the result.
 if(!['pause','resume'].includes(event.type)||!live.complete||live.busy||live.due)live.manual=true;
 resetPending();
 send({...event,version:++live.version});
}
function steer(){
 if(!live || (live.mode===mode && live.direction===direction))return;
 live.mode=mode;
 live.direction=direction;
 updateControl({type:'steer',mode:modes[mode]??'Direct reply',direction});
}
function sourceChanged(){
 const {folder,name,body}=bases[base];
 updateControl({type:'source',folder,name,body});
}

function startLive(input,language,advice){
 const profile=($('modal').open?$('profile'):$('homeMode')).value;
 if($('home').hidden)base=0;
 leaveHome();
 closeModal();
 const ws=new WebSocket('ws://'+location.host+'/session');
 const stats={usage:new Map(),background:0,backgroundReports:0,backgroundTokens:0,details:0,detailFailures:0,detailTokens:0,detailReports:0,checks:0,waits:0,reviews:0,monitorTokens:0,replyTokens:0,events:[],bytes:0,gaps:0,filtered:0,duplicates:0,rejected:0,timed:0,totalLatency:0,replyReports:0,monitorReports:0,segments:0,requests:0,tiers:{solLow:0,solMedium:0,astraMedium:0,astraHigh:0},quiet:0,stale:0,retries:0,errors:0};
 stats.selected={...stats.tiers};
 stats.fallbacks=0;
 stats.timings={};
 stats.failures=[];
 stats.discards=Object.fromEntries(Object.keys(discardLabels).map(reason=>[reason,0]));
 const replay=soloReplays[input];
 if(replay&&advice){stats.outcomes=[];stats.traces=[]}
 const session=live={stats,profile,input,replay,advice,ws,clock:new SessionClock(),mic:new Microphone(),cards:new Map(),details:new Map(),sequence:0,transcript:[],status:'Connecting…',tokens:0,version:0,mode:-1,direction:''};
 for(const id of ['demo','mic','prev','speed','config','summary'])$(id).hidden=true;
 document.body.classList.add('meeting');
 $('suggestion').setAttribute('role','log');
 $('suggestion').setAttribute('aria-label','Live replies');
 $('suggestion').tabIndex=0;
 $('steer').hidden=$('latest').hidden=true;
 $('steerToggle').setAttribute('aria-expanded','false');
 $('monitor').hidden=$('work').hidden=$('liveTools').hidden=false;
 $('attention').hidden=true;
 $('live').disabled=true;
 $('base').disabled=true;
 running=true;focusMode=advice;ended=false;tab='talk';mode=-1;seconds=0;marks.clear();
 $('instruction').value=direction='';
 renderAll();
 ws.onopen=()=>{if(live===session)send({type:'start',profile,input,language,advice})};
 ws.onclose=()=>{if(live===session)finishLive('Local connection closed.')};
 ws.onmessage=e=>{
  if(live!==session)return;
  // Stamp the transcript, cards and activity at receipt, even between repaints.
  const received=performance.now();
  seconds=session.clock.seconds(received);
  const msg=JSON.parse(e.data);
  if(['retry','gap'].includes(msg.type)||msg.failed){
   stats.errors++;
   stats.issue=msg.text||'Session issue';
  }
  switch(msg.type){
   case 'sessions':stats.sessions=msg.count;break;
   case 'warning':
    if($('modal').open)closeModal();
    $('warning').textContent='Cue will pause in '+msg.seconds+' seconds.';
    $('attention').hidden=false;break;
   case 'active':$('attention').hidden=true;break;
   case 'pause':
    live.transition=false;
    live.clock.pause();
    stopCapture();
    running=false;live.audio='';
    $('attention').hidden=true;renderMain();break;
   case 'inactive':live.outcome='Auto-paused · Resume to continue';break;
   case 'resume':
    live.transition=false;
    live.clock.resume();
    running=true;live.outcome='';
    if(input==='live')listen();
    renderMain();break;
   case 'retry':activity('Retry scheduled');stats.retries++;live.outcome=msg.text;break;
   case 'superseded':{
    const reason=Object.hasOwn(discardLabels,msg.reason)?msg.reason:'drop';
    stats.discards[reason]++;
    stats.stale++;
    activity('Draft skipped · '+discardLabels[reason]);break;
   }
   case 'memory':
    stats.memory=msg.reset?null:msg;
    if(msg.reset)stats.replyMemory=null;
    break;
   case 'timing':{
    if(Object.hasOwn(stages,msg.stage)&&Number.isFinite(msg.ms)&&msg.ms>=0){
     const sample=stats.timings[msg.stage]??={total:0,count:0};
     sample.total+=msg.ms;
     sample.count++;
    }
    break;
   }
   case 'holding':live.holding=msg.holding;break;
   case 'started':
    live.anticipate=msg.anticipate;
    live.total=msg.total;
    if(msg.profile!==profile)return finishLive('The server needs a restart to use this mode.');
    send({type:'visibility',visible:!document.hidden});
    for(const folder of msg.folders)bases.push({name:'Local · '+folder,folder});
    live.clock.resume();
    live.ready=true;$('base').disabled=false;
    if(base)sourceChanged();
    if(live.status==='Connecting…')live.status='Checking Codex…';
    if(input==='live')listen();
    else if(replay)send({type:'next'});
    else {
     send({type:'next'});
     live.timer=setInterval(()=>{if(live===session&&running&&!session.complete)send({type:'next'})},8000);
    }
    break;
   case 'complete':live.complete=true;clearInterval(live.timer);break;
   case 'final':
    stats.segments++;stats.lastSegment=seconds;stats.received=received;
    if(replay)appendScriptLine(msg.text);
    live.transcript.push([seconds,msg.text,msg.channel]);
    if(live.transcript.length>150)live.transcript.shift();
    renderFeed();break;
   case 'clear':resetPending();break;
   case 'queued':live.due=Date.now()+msg.wait;break;
   case 'quiet':
    if(msg.duplicate)stats.duplicates++;else stats.quiet++;
    live.outcome=msg.duplicate?'Already answered':'No new reply this time';
    activity(msg.duplicate?'Skipped a repeated answer':'The reply model had nothing to add');break;
   case 'rejected':{
    const where=(input==='live'?'Segment ':'Line ')+(msg.segment??stats.segments);
    const reason=msg.reason||'Reply failed validation';
    stats.errors++;
    stats.rejected++;
    stats.failures.push({where,reason});
    if(stats.failures.length>20)stats.failures.shift();
    stats.issue=where+' · '+reason;
    live.outcome='Reply rejected · '+where;
    activity(live.outcome);
    break;
   }
   case 'wait':activity(live.holding?'Replies on hold':'Monitor chose to keep listening');stats.waits++;live.outcome='Listening';break;
   case 'thinking':
    if(!live.busy)stats.started=performance.now();
    live.stage=msg.stage||'answer';
    if(live.stage==='monitor')stats.checks++;
    else if(live.stage==='review')stats.reviews++;
    else {
     stats.requests++;
     stats.replyEffort=msg.effort;
     stats.replyModel=msg.model;
     if(Object.hasOwn(stats.tiers,msg.tier))stats.tiers[msg.tier]++;
     if(Object.hasOwn(stats.selected,msg.selected)){
      stats.selected[msg.selected]++;
      if(msg.selected!==msg.tier)stats.fallbacks++;
     }
    }
    live.due=0;live.outcome='';live.busy=true;break;
   case 'idle':live.busy=false;break;
   case 'background':stats.background++;break;
   case 'usage':
    if(msg.counts)stats.usage.set(msg.model,msg.counts);
    live.tokens+=msg.tokens;
    if(!msg.stage||msg.stage==='answer'){stats.replyReports++;stats.replyTokens+=msg.tokens}
    else if(msg.stage==='background'){stats.backgroundReports++;stats.backgroundTokens+=msg.tokens}
    else if(msg.stage==='detail'){stats.detailReports++;stats.detailTokens+=msg.tokens}
    else {stats.monitorReports++;stats.monitorTokens+=msg.tokens}
    break;
   case 'filtered':stats.filtered++;break;
   case 'echo':stats.echoes=(stats.echoes||0)+1;break;
   case 'gap':stats.gaps++;live.gap=msg.text;break;
   case 'audio':live.audio=running?msg.text:'';break;
   case 'status':
    if(msg.model)Object.assign(stats,{model:msg.model,monitorEffort:msg.monitorEffort,monitor:msg.monitor});
    live.offline=!!msg.failed;live.monitor=msg.monitor;live.status=msg.text;live.model=msg.model;renderMain();break;
   case 'error':return finishLive(msg.text);
   case 'detail':
    if(msg.status==='loading')stats.details++;
    if(msg.status==='failed'){
     stats.errors++;
     stats.detailFailures++;
     stats.issue='Optional details unavailable';
     activity(stats.issue);
    }
    updateDetail(msg);
    break;
   case 'advice':
    if(msg.early){
     stats.replyModel=msg.model;
     stats.replyEffort=msg.effort;
    }
    live.outcome='';
    if(!running||msg.version!==live.version)return;
    if(profile==='conversation'){
     const {problem,objective}=stats.memory??{};
     stats.replyMemory=[problem?.segment&&'Problem #'+problem.segment,objective?.segment&&'Outcome #'+objective.segment]
      .filter(Boolean).join(' · ')||'Neither';
    }
    if(stats.started!=null){
     stats.lastLatency=msg.elapsed??(performance.now()-stats.started);
     stats.totalLatency+=stats.lastLatency;
     stats.timed++;
    }
    appendReply(msg.card,msg.model,msg.detailId);
    activity('Reply shown'+(live.stage==='review'?' after a relevance check':''));break;
  }
  // Optional details and their telemetry must not restart the reading break.
  if(replay && msg.type!=='detail' && msg.stage!=='detail'){
   if(advice&&!session.manual){
    const outcome=replayOutcome(msg,stats.segments,seconds-stats.lastSegment);
    if(outcome){
     stats.outcomes.push(outcome);
     if(msg.trace?.line===stats.segments){
      const updated=performance.now();
      stats.traces.push({...msg.trace,outcome:msg.type,totalMs:updated-stats.received,uiMs:updated-received});
     }
    }
   }
   clearTimeout(session.timer);
   // Leave room to read each response. A wait decision, missing model,
   // or transcript-only run must also advance without a click.
   if(running&&!session.complete&&stats.segments&&!session.busy&&!session.due&&
      (!advice||session.model||msg.failed||session.offline)){
    session.timer=setTimeout(()=>{
     if(live===session&&running&&!session.complete)send({type:'next'});
    },8000);
   }
  }
  setControls();
 };
}
// Raw 100 ms mic frames remain compatible with the original protocol.
// Only tab frames have a one-byte prefix, after an explicit start event.
function audioFrame(session,buffer,tab=false){
 if(live!==session||!running||session.ws.readyState!==WebSocket.OPEN)return;
 if(session.ws.bufferedAmount>320000)return finishLive('Local connection fell behind.');
 if(tab){
  const frame=new Uint8Array(buffer.byteLength+1);
  frame[0]=1;
  frame.set(new Uint8Array(buffer),1);
  session.ws.send(frame);
  session.stats.tabBytes=(session.stats.tabBytes||0)+buffer.byteLength;
  return;
 }
 session.ws.send(buffer);
 session.stats.bytes+=buffer.byteLength;
}

function stopCapture(){
 clearInterval(live.silence);
 live.mic.stop();
 live.active=live.sharing=live.picking=false;
 live.tabStatus='';
 if($('consentTab') && $('modal').open)closeModal();
}

function tabState(active,reason){
 clearInterval(live.silence);
 live.picking=false;
 if(active || live.sharing)send({type:'tab',active});
 live.sharing=active;
 live.tabStatus=active?'Tab on · waiting for sound':reason+' · mic only';
 if(active){
  live.lastSound=0;
  live.silence=setInterval(()=>{
   const status=performance.now()-live.lastSound<5000&&live.lastSound?'Tab on':'Tab on · no recent sound';
   if(live.tabStatus!==status){live.tabStatus=status;setControls()}
  },1000);
 }
 setControls();
}

$('shareTab').onclick=()=>{
 if(!live?.active)return;
 if(live.sharing||live.picking){
  live.mic.stopTab();
  return tabState(false,'Tab off');
 }
 modal('Add meeting tab audio','<p>Get everyone’s agreement, including newcomers. Choose only the meeting tab and enable Share tab audio. Chrome asks to share video too. Cue immediately stops video and uses only audio.</p><p>All sound from that tab can reach the local transcript, even after navigation. '+(live.advice?'Recent text goes to OpenAI for replies. ':'')+'Microphone and tab labels show sources. Neither identifies people.</p><button id="consentTab" class="dark">Everyone agrees · Choose tab</button>');
 $('consentTab').onclick=()=>{
  closeModal();
  if(!live?.active)return;
  const session=live;
  session.picking=true;
  session.tabStatus='Choosing tab · mic only';
  setControls();
  session.mic.share(buffer=>{
   if(new Int16Array(buffer).some(sample=>Math.abs(sample)>150))session.lastSound=performance.now();
   audioFrame(session,buffer,true);
  },tabState);
 };
};

async function listen(){
 const session=live;
 const ok=await session.mic.start(buffer=>audioFrame(session,buffer),reason=>{
  if(!session.active)return finishLive(reason);
  pauseLive();
  session.micIssue=reason+' Resume to retry.';
  setControls();
 });
 if(ok&&live===session&&running&&session.mic.node){
  live.active=true;
  live.micIssue='';
  if(live.profile==='conversation')live.tabStatus='Mic only';
  setControls();
 }
}
function pauseLive(){
 if(!live.ready||live.transition)return;
 live.transition=true;
 if(running){
  live.clock.pause();
  stopCapture();
  running=false;
  updateControl({type:'pause'});
 }else updateControl({type:'resume'});
 setControls();
}
function finishLive(message){
 if(!live)return;
 clearInterval(live.timer);
 stopCapture();
 send({type:'end'});
 live.ws.close();
 live=null;running=false;ended=true;marks.clear();
 document.body.classList.remove('meeting');
 $('suggestion').removeAttribute('role');
 $('liveTools').hidden=true;
 for(const id of ['work','monitor','live'])$(id).hidden=true;
 for(const id of ['feed','suggestion','content','direction','base'])$(id).replaceChildren();
 bases.splice(3);
 $('instruction').value=direction='';
 closeModal();setControls();
 $('summary').hidden=false;
 $('summary').innerHTML='<h2>'+escapeText(message)+'</h2><button class="dark" id="newSession">New session</button> <button id="backDemo">Back to Demo</button>';
 $('newSession').onclick=()=>location.replace(location.pathname);
 $('backDemo').onclick=()=>{location.hash='demo';location.reload()};
}
document.addEventListener('visibilitychange',()=>{
 if(live?.ready)send({type:'visibility',visible:!document.hidden});
});
window.addEventListener('pagehide',()=>finishLive('Session ended.'));
