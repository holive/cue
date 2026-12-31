(() => {
'use strict';
const $ = id => document.getElementById(id);
const input = document.querySelector('textarea');
const model = document.querySelector('select');
const scroll = $('scroll');
const ok = {ok:true}, offline = {ok:false,code:'OFFLINE'};
const chats = new Map();
let session, capture, turn, reading, sequence = 0, chatNumber = 0;
let chat = createChat('main');

function createChat(id) {
  const number = ++chatNumber;
  const item = {number,id:id || 'c'+number,articles:[],draft:'',notice:'',follow:true,top:0};
  chats.set(item.id,item);
  return item;
}

const nearBottom = () => scroll.scrollHeight-scroll.scrollTop-scroll.clientHeight<42;
scroll.addEventListener('scroll',()=>{ if(!capture && session?.ready)chat.follow = nearBottom(); });

function title(item) {
  const topic = item.title || item.draft.trim() || item.file?.name || (item.file ? 'Screenshot' : 'New chat');
  return item.number+' · '+topic.replace(/\s+/g,' ').slice(0,70);
}
function notice(item,message) {
  item.notice = message;
  if(item===chat)$('notice').textContent = message;
}
function update() {
  const active = !!session?.ready;
  const cropping = !!capture?.shown;
  const here = turn?.chat===chat;
  const blocked = here || !!reading;
  $('idle').hidden = active;
  $('crop').hidden = !cropping;
  document.querySelector('main').hidden = !active || cropping;
  document.querySelector('nav').hidden = !active;
  $('empty').hidden = !chat.articles.length;
  $('chatTitle').textContent = active ? title(chat) : '';
  $('reset').disabled = $('chats').disabled = !!capture || !!reading || !session?.choices?.length;
  $('end').disabled = !!turn || !!reading;
  $('remove').disabled = $('upload').disabled = blocked || !!chat.lost;
  input.readOnly = blocked || !!chat.lost;
  model.disabled = here || !session?.choices?.length || !!chat.lost;
  $('background').hidden = !turn || here;
  $('background').disabled = !!reading;
  $('send').hidden = here;
  $('send').disabled = !!turn || blocked || !model.value || (!chat.file && !input.value.trim()) || !!chat.lost;
  $('stop').hidden = !here;
  $('stop').disabled = !!turn?.stopping;
}

function showFile() {
  const file = chat.file;
  const area = $('attachment'), img = area.querySelector('img'), label = area.querySelector('span');
  area.hidden = !file;
  img.hidden = !file?.thumbnail;
  if(file?.thumbnail)img.src = file.thumbnail;
  else img.removeAttribute('src');
  label.textContent = file?.name || (file ? file.width+' × '+file.height : '');
  label.title = label.textContent;
  if(file?.content) {
    const sample = document.createElement('small');
    sample.textContent = file.content.trim().slice(0,120).replace(/\s+/g,' ');
    label.append(sample);
  }
  input.placeholder = file ? 'Ask a question or send just the attachment…' : 'Ask Cue…';
}

function showList() {
  $('chatList').replaceChildren();
  for(const item of Array.from(chats.values()).reverse()) {
    const row = document.createElement('div'), choose = document.createElement('button');
    row.className = 'chatRow'+(item===chat?' current':'');
    choose.dataset.chat = item.id;
    choose.setAttribute('aria-current',String(item===chat));
    const name = document.createElement('span'), state = document.createElement('span');
    name.className = 'chatName';
    name.textContent = choose.title = title(item);
    state.className = 'chatState';
    state.textContent = item.lost ? 'Offline' : item===turn?.chat ? 'Replying…' :
      item.unread ? 'New reply' : item.draft || item.file ? 'Draft' : item===chat ? 'Current' : '';
    choose.append(name,state);
    choose.onclick = ()=>selectChat(item);
    const remove = document.createElement('button');
    remove.className = 'deleteChat';
    remove.textContent = '×';
    remove.title = 'Delete chat';
    remove.setAttribute('aria-label','Delete '+title(item));
    remove.disabled = item===turn?.chat;
    remove.onclick = ()=>{
      if(remove.textContent==='×') {
        remove.className = 'deleteChat confirm';
        remove.textContent = 'Delete?';
        return;
      }
      if(item===turn?.chat || !post({type:'deleteChat',chat:item.id}))return;
      chats.delete(item.id);
      if(item===chat)selectChat(Array.from(chats.values()).at(-1) || createChat());
      else showList();
    };
    row.append(choose,remove);
    $('chatList').append(row);
  }
}

function panel(open) {
  $('chatPanel').hidden = !open;
  $('chats').setAttribute('aria-expanded',String(open));
  if(open)showList();
  else $('chatList').replaceChildren();
}
$('chats').onclick = ()=>panel($('chatPanel').hidden);
document.addEventListener('click',event=>{
  if(!$('chatPanel').hidden && !$('chats').contains(event.target) && !event.composedPath().includes($('chatPanel')))panel(false);
});
document.addEventListener('keydown',event=>{
  if(event.key==='Escape' && !$('chatPanel').hidden){panel(false);$('chats').focus();}
});

function selectChat(next) {
  panel(false);
  if(next===chat || reading)return;
  chat.draft = input.value;
  chat.model = model.value;
  chat.top = scroll.scrollTop;
  chat = next;
  chat.unread = false;
  $('history').replaceChildren(...chat.articles);
  $('notice').textContent = chat.notice;
  input.value = chat.draft;
  if(chat.model!=null)model.value = chat.model;
  showFile();
  resize();
  scroll.scrollTop = chat.follow ? scroll.scrollHeight : chat.top;
  if(!input.readOnly)input.focus({preventScroll:true});
}

$('background').onclick = ()=>{ if(turn)selectChat(turn.chat); };
function newChat() {
  const next = createChat();
  if(chat.lost) {
    next.draft = input.value;
    next.file = chat.file;
  }
  selectChat(next);
}
$('reset').onclick = newChat;

const crop = window.createCueCrop(file => {
  chat.file = file;
  showFile();
  releasePreview();
  input.focus();
});
function releasePreview() {
  capture = null;
  crop.release();
  resize();
}

$('file').accept = window.cueFileAccept;
$('upload').onclick = ()=>$('file').click();
$('file').onchange = async()=>{
  const file = $('file').files[0];
  $('file').value = '';
  if(!file || !session?.ready || capture || $('upload').disabled)return;
  const token = reading = {};
  notice(chat,'Reading file…');
  update();
  try {
    const result = await window.readCueFile(file);
    if(reading!==token)return;
    chat.file = result;
    showFile();
    notice(chat,'');
  } catch(error) {
    if(reading===token)notice(chat,error.message || 'Could not read the file.');
  } finally {
    if(reading===token) {
      reading = null;
      resize();
      focusIfIdle();
    }
  }
};
$('remove').onclick = ()=>{ chat.file=null; showFile(); update(); input.focus(); };

function finish(message = 'Choose Open Ask or Capture Screen from the Cue menu.') {
  const old = session;
  session = reading = null;
  panel(false);
  old?.resume?.(offline);
  if(turn)receive({type:'error',id:turn.id,message:'Connection lost.',code:'CODEX_ERROR'});
  // Keep rendered history available, but never pass it off as a live thread.
  for(const item of chats.values()) {
    if(item.articles.length) {
      item.lost = true;
      notice(item,'This chat is offline. Start a New Chat to continue.');
    }
  }
  if(chat.lost)newChat();
  notice(chat,'');
  $('project').hidden = true;
  model.replaceChildren(new Option('Checking models…',''));
  releasePreview();
  $('idle').textContent = message;
  if(!old)return;
  if(old.socket.readyState===WebSocket.OPEN)old.socket.send(JSON.stringify({type:'end'}));
  old.socket.close();
}

function suspend() {
  if(!session || turn || reading)return;
  panel(false);
  if(!session.choices?.length)return finish();
  if(!post({type:'suspend'}))return finish();
  session.ready = false;
  session.paused = true;
  $('idle').textContent = 'Chats kept until you quit Cue. Choose Open Ask to return.';
  releasePreview();
}
$('end').onclick = suspend;

function resume(owner) {
  return new Promise(resolve=>{
    const timer = setTimeout(()=>finish('Unable to resume Ask. Try again.'),10000);
    owner.resume = result=>{
      clearTimeout(timer);
      owner.resume = null;
      resolve(result);
    };
    if(!post({type:'resume'}))finish();
  });
}

function connect() {
  const socket = new WebSocket('ws://'+location.host+'/ask');
  const owner = session = {socket,ready:false};
  return new Promise(resolve => {
    const timer = setTimeout(() => {
      if(owner===session && !owner.ready)finish('Unable to open Ask.');
      resolve(offline);
    },10000);
    socket.onopen = () => {
      if(owner===session)socket.send(JSON.stringify({type:'start'}));
    };
    socket.onclose = () => {
      clearTimeout(timer);
      if(owner===session)finish('Connection lost. Reopen Ask to start a new chat.');
      resolve(offline);
    };
    socket.onmessage = event => {
      if(owner!==session)return;
      const msg = JSON.parse(event.data);
      if(msg.type==='suspended')return;
      if(owner.resume && (msg.type==='resumed' || msg.type==='error')) {
        if(msg.type==='error')return owner.resume({ok:false,code:msg.code});
        owner.ready = true;
        owner.paused = false;
        resize();
        if(!capture)input.focus();
        return owner.resume(ok);
      }
      if(msg.type==='ready') {
        clearTimeout(timer);
        owner.ready = true;
        resize();
        if(!capture)input.focus();
        resolve(ok);
      } else if(msg.type==='error' && !owner.ready) {
        resolve({ok:false,code:msg.code==='MODE_BUSY'?'MODE_BUSY':'OFFLINE'});
        finish(msg.message);
      } else receive(msg);
    };
  });
}

// Only the Swift menu can supply a frame. Loading the page leaves Live alone.
async function prepare(intent) {
  if(!['open','capture'].includes(intent) || reading || session?.resume ||
    (session && !session.ready && !session.paused) ||
    (intent==='capture' && (capture || turn?.chat===chat)))return {ok:false,code:'BUSY'};
  panel(false);
  if(intent==='capture' && chat.lost)newChat();
  if(intent==='capture')capture = {fresh:!session,paused:session?.paused};
  if(session?.ready)return ok;
  try {
    const result = await (session ? resume(session) : connect());
    if(!result.ok)capture = null;
    return result;
  } catch { finish('Unable to open Ask.'); return offline; }
}

async function preview({pngBase64,widthPx,heightPx}) {
  const pending = capture;
  if(!pending || pending.image || !session?.ready)return offline;
  const image = pending.image = new Image();
  image.src = 'data:image/png;base64,'+pngBase64;
  try {
    await image.decode();
    if(pending!==capture)return offline;
    if(image.naturalWidth!==widthPx || image.naturalHeight!==heightPx)throw Error();
    pending.shown = true;
    crop.show(image);
    update();
    const controls = ['full','apply'].every(id => {
      const r = $(id).getBoundingClientRect();
      return r.width>0 && r.height>0 && r.left>=-1 && r.top>=-1 &&
        r.bottom<=innerHeight+1 && r.right<=innerWidth+1;
    });
    return {ok:true,controls};
  } catch {
    if(pending===capture)await abortCapture();
    return offline;
  }
}

async function abortCapture() {
  if(!capture)return;
  if(capture.fresh)return finish();
  if(capture.paused)return suspend();
  releasePreview();
  input.focus();
}
window.cueAsk = {prepare,preview,abortCapture};

function post(event) {
  if(session?.socket.readyState!==WebSocket.OPEN)return false;
  session.socket.send(JSON.stringify(event));
  return true;
}

function resize() {
  update();
  input.style.height = 'auto';
  input.style.height = input.scrollHeight+'px';
}

function ask(event) {
  event.preventDefault();
  if(!session?.ready || capture || $('send').disabled)return;
  const text = input.value.trim(), id = String(++sequence), file = chat.file;
  const choice = session.choices[Number(model.value)];
  const request = {type:'send',id,chat:chat.id,text,model:choice.model,effort:choice.effort};
  if(file?.content)request.textFile = {name:file.name,content:file.content};
  else if(file)request.pngBase64 = file.url.split(',')[1];
  if(!post(request))return;
  const article = document.createElement('article');
  const question = document.createElement('div'), answer = document.createElement('div');
  question.className = 'question';
  if(file?.thumbnail)question.append($('attachment').querySelector('img').cloneNode());
  if(file?.name) {
    const name = document.createElement('span');
    name.className = 'fileName';
    name.textContent = name.title = file.name;
    question.append(name);
  }
  if(text)question.append(text);
  else question.className = 'question imageOnly';
  answer.className = 'answer';
  answer.setAttribute('aria-label','Cue reply');
  if(!text)answer.textContent = file.name ? 'Adding file…' : 'Adding screenshot…';
  article.append(question,answer);
  chat.articles.push(article);
  if(!chat.title || chat.title==='Screenshot')chat.title = text || file?.name || 'Screenshot';
  $('history').append(article);
  turn = {id,text,file,article,answer,chat,partial:''};
  notice(chat,'');
  chat.file = null;
  chat.draft = input.value = '';
  showFile();
  resize();
  chat.follow = true;
  scroll.scrollTop = scroll.scrollHeight;
}

function paint(job,text) {
  // A final event often repeats the last delta. Keep any selection intact.
  if(job.rendered===text)return;
  job.rendered = text;
  const follow = job.chat===chat && nearBottom();
  const offsets = Array.from(job.answer.querySelectorAll('pre,.table'),el=>el.scrollLeft);
  if(window.renderCueReply)window.renderCueReply(job.answer,text);
  else job.answer.textContent = text;
  if(offsets.some(Boolean))job.answer.querySelectorAll('pre,.table').forEach((el,i)=>{
    if(offsets[i])el.scrollLeft = offsets[i];
  });
  if(follow)scroll.scrollTop = scroll.scrollHeight;
}

function receive(msg) {
  if(msg.type==='ended')return finish();
  if(msg.type==='models') {
    session.choices = msg.choices;
    const project = $('project');
    project.hidden = !msg.project;
    const access = msg.scratch ? 'Temp sandbox' : 'Read-only';
    $('access').textContent = access + (msg.network ? ' · Network on ·' : ' · Network off ·');
    $('projectPath').textContent = msg.project || '';
    const scope = msg.scratch ? 'Writes allowed only in this chat’s temporary folder. ' : '';
    const network = msg.network ? 'Commands can contact other services without confirmation. ' : 'Command networking is off. ';
    project.title = msg.project ? 'Read-only project · '+msg.project+' · '+scope+network+'Command output may be sent to OpenAI.' : '';
    model.replaceChildren(new Option(msg.choices.length ? 'Select a model' : 'Models unavailable',''));
    msg.choices.forEach(({model:name,effort},i) => {
      const label = name.replace(/^gpt-([0-9.]+)-(sol|astra|luna|terra)$/,
        (_,version,family) => family[0].toUpperCase()+family.slice(1)+' '+version);
      model.add(new Option(label+' · '+effort.charAt(0).toUpperCase()+effort.slice(1),String(i)));
      if(name==='gpt-6.2-sol' && effort==='high')model.value = String(i);
    });
    if(!model.value)notice(chat,msg.choices.length ?
      'Sol High is unavailable. Select another model.' : 'No image models available. Check Codex and reopen Ask.');
  } else if(msg.type==='error' && !msg.id) {
    if(!session.choices)model.replaceChildren(new Option('Models unavailable',''));
    notice(chat,msg.message);
  } else if(turn && msg.id===turn.id) {
    const job = turn, owner = job.chat;
    if(msg.type==='waiting' || msg.type==='stopping') {
      notice(owner,msg.type==='stopping' ?
        'Waiting for Codex to stop this reply…' :
        'Still waiting for Codex. You can wait or stop this reply and keep the chat.');
      job.delayed = true;
      return;
    }
    if(job.delayed) {
      notice(owner,'');
      job.delayed = false;
    }
    if(msg.type==='command') {
      if(!job.status) {
        job.status = document.createElement('div');
        job.status.className = 'command';
        job.status.setAttribute('role','status');
        job.answer.before(job.status);
      }
      job.status.textContent = msg.status==='inProgress' ? 'Running locally…' :
        Number.isInteger(msg.exitCode) ? 'Local command · exit '+msg.exitCode : 'Local command · '+msg.status;
      return;
    }
    if(msg.type==='delta') {
      job.partial += msg.text;
      job.frame ??= requestAnimationFrame(() => {
        job.frame = null;
        if(job===turn)paint(job,job.partial);
      });
      return;
    }
    if(!['done','cancelled','error'].includes(msg.type))return;
    cancelAnimationFrame(job.frame);
    if(msg.type==='done' && !msg.text.trim()) {
      job.answer.className = 'waiting';
      job.answer.removeAttribute('aria-label');
      job.answer.setAttribute('role','status');
      job.answer.textContent = job.text ? 'Waiting for your next message…' :
        job.file.name ? 'File added to this chat.' : 'Screenshot added to this chat.';
      if(owner===chat && owner.follow)scroll.scrollTop = scroll.scrollHeight;
    } else if(msg.type==='done')paint(job,msg.text);
    else {
      // Keep already streamed work visible, including the last unpainted chunk.
      if(job.partial.trim()) {
        paint(job,job.partial);
        const label = document.createElement('p');
        label.className = 'command';
        label.textContent = 'Partial reply · Interrupted';
        job.article.append(label);
      } else {
        owner.articles.pop();
        job.article.remove();
      }
      owner.draft = job.text;
      owner.file = job.file;
      notice(owner,msg.message || 'Stopped. Your question is ready to edit.');
      if(msg.code==='CODEX_ERROR')owner.lost = true;
      if(owner===chat) {
        input.value = owner.draft;
        showFile();
      }
    }
    turn = null;
    if(owner===chat) {
      resize();
      focusIfIdle();
    } else owner.unread = true;
    if(!$('chatPanel').hidden)showList();
  }
  update();
}

// The floating window may be visible while the user works in another app.
function focusIfIdle() {
  if(document.hasFocus() && document.activeElement===document.body && document.getSelection()?.isCollapsed)
    input.focus({preventScroll:true});
}

$('cancel').onclick = abortCapture;
$('stop').onclick = () => {
  if(turn && post({type:'cancel',id:turn.id}))turn.stopping = true;
  update();
};
model.onchange = () => {
  if(!chat.lost)notice(chat,'');
  update();
};
document.querySelector('form').onsubmit = ask;
input.oninput = ()=>{ chat.draft = input.value; resize(); };
window.addEventListener('resize',()=>{
  if(!session?.ready || capture)return;
  resize();
  if(chat.follow)scroll.scrollTop = scroll.scrollHeight;
});
input.onkeydown = event => {
  if(event.key==='Enter' && !event.shiftKey && !event.isComposing)ask(event);
};
})();
