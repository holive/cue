(() => {
'use strict';
const $ = id => document.getElementById(id);
const input = document.querySelector('textarea');
const model = document.querySelector('select');
const scroll = $('scroll');
const ok = {ok:true}, offline = {ok:false,code:'OFFLINE'};
let session, capture, attachment, turn, sequence = 0;
const nearBottom = () => scroll.scrollHeight-scroll.scrollTop-scroll.clientHeight<42;
let following = true;
scroll.addEventListener('scroll',()=>{ following = nearBottom(); });

function update() {
  const active = !!session?.ready;
  const cropping = !!capture?.shown;
  const blocked = !!turn || !!session?.resetting;
  $('idle').hidden = active;
  $('crop').hidden = !cropping;
  document.querySelector('main').hidden = !active || cropping;
  document.querySelector('nav').hidden = !active;
  $('empty').hidden = !!$('history').childElementCount;
  $('reset').disabled = !!capture || !!session?.resetting || !session?.choices?.length;
  $('remove').disabled = input.readOnly = blocked;
  model.disabled = blocked || !session?.choices?.length;
  $('send').hidden = Boolean(turn);
  $('send').disabled = blocked || !model.value || (!attachment && !input.value.trim()) || !!session?.lost;
  $('stop').hidden = !turn;
  $('stop').disabled = !!turn?.stopping || !!session?.resetting;
}

function attach(file) {
  attachment = file;
  const area = $('attachment'), img = area.querySelector('img');
  area.hidden = !file;
  if(file) {
    img.src = file.thumbnail;
    area.querySelector('span').textContent = file.width+' × '+file.height;
  } else img.removeAttribute('src');
  input.placeholder = file ? 'Ask a question or send just the screenshot…' : 'Ask Cue…';
}

const crop = window.createCueCrop(file => {
  attach(file);
  releasePreview();
  input.focus();
});
function releasePreview() {
  capture = null;
  crop.release();
  resize();
}

function clearChat() {
  if(turn)cancelAnimationFrame(turn.frame);
  turn = null;
  $('history').replaceChildren();
  following = true;
  $('notice').textContent = '';
  attach(null);
  input.value = '';
  resize();
}

function finish(message = 'Choose Open Ask or Capture Screen from the Cue menu.', preserve = false) {
  const old = session;
  session = null;
  const draft = preserve ? {text:turn?.text ?? input.value,file:turn?.file ?? attachment} : null;
  clearChat();
  if(draft) {
    input.value = draft.text;
    attach(draft.file);
  }
  $('project').hidden = true;
  model.replaceChildren(new Option('Checking models…',''));
  releasePreview();
  $('idle').textContent = message;
  if(!old)return;
  if(old.socket.readyState===WebSocket.OPEN)old.socket.send(JSON.stringify({type:'end'}));
  old.socket.close();
}

function connect() {
  const socket = new WebSocket('ws://'+location.host+'/ask');
  const owner = session = {socket,ready:false};
  return new Promise(resolve => {
    const timer = setTimeout(() => {
      if(owner===session && !owner.ready)finish('Unable to open Ask.',true);
      resolve(offline);
    },10000);
    socket.onopen = () => {
      if(owner===session)socket.send(JSON.stringify({type:'start'}));
    };
    socket.onclose = () => {
      clearTimeout(timer);
      if(owner===session)finish('Connection lost. Reopen Ask to start a new chat.',true);
      resolve(offline);
    };
    socket.onmessage = event => {
      if(owner!==session)return;
      const msg = JSON.parse(event.data);
      if(msg.type==='ready') {
        clearTimeout(timer);
        owner.ready = true;
        resize();
        if(!capture)input.focus();
        resolve(ok);
      } else if(msg.type==='error' && !owner.ready) {
        resolve({ok:false,code:msg.code==='MODE_BUSY'?'MODE_BUSY':'OFFLINE'});
        finish(msg.message,true);
      } else receive(msg);
    };
  });
}

// Only the Swift menu can supply a frame. Loading the page leaves Live alone.
async function prepare(intent) {
  if(!['open','capture'].includes(intent) || (session && !session.ready) ||
    (intent==='capture' && (capture || turn || session?.resetting)))return {ok:false,code:'BUSY'};
  if(intent==='capture')capture = {fresh:!session};
  if(session)return ok;
  try { return await connect(); }
  catch { finish('Unable to open Ask.',true); return offline; }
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
  if(capture.fresh)return finish(undefined,true);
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
  const text = input.value.trim(), id = String(++sequence);
  const choice = session.choices[Number(model.value)];
  const request = {type:'send',id,text,model:choice.model,effort:choice.effort};
  if(attachment)request.pngBase64 = attachment.url.split(',')[1];
  if(!post(request))return;
  const article = document.createElement('article');
  const question = document.createElement('div'), answer = document.createElement('div');
  question.className = 'question';
  if(attachment)question.append($('attachment').querySelector('img').cloneNode());
  if(text)question.append(text);
  else question.className = 'question imageOnly';
  answer.className = 'answer';
  answer.setAttribute('aria-label','Cue reply');
  if(!text)answer.textContent = 'Adding screenshot…';
  article.append(question,answer);
  $('history').append(article);
  turn = {id,text,file:attachment,article,answer,partial:''};
  $('notice').textContent = '';
  attach(null);
  input.value = '';
  resize();
  following = true;
  scroll.scrollTop = scroll.scrollHeight;
}

function paint(job,text) {
  // A final event often repeats the last delta. Keep any selection intact.
  if(job.rendered===text)return;
  job.rendered = text;
  const follow = nearBottom();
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
    $('projectPath').textContent = msg.project || '';
    project.title = msg.project ? msg.project+' · Command output may be sent to OpenAI.' : '';
    model.replaceChildren(new Option(msg.choices.length ? 'Select a model' : 'Models unavailable',''));
    msg.choices.forEach(({model:name,effort},i) => {
      const label = name.replace(/^gpt-([0-9.]+)-(sol|astra|luna|terra)$/,
        (_,version,family) => family[0].toUpperCase()+family.slice(1)+' '+version);
      model.add(new Option(label+' · '+effort.charAt(0).toUpperCase()+effort.slice(1),String(i)));
      if(name==='gpt-6.2-sol' && effort==='high')model.value = String(i);
    });
    if(!model.value)$('notice').textContent = msg.choices.length ?
      'Sol High is unavailable. Select another model.' : 'No image models available. Check Codex and reopen Ask.';
  } else if(msg.type==='resetDone') {
    const recovery = session.lost && {text:input.value,file:attachment};
    session.resetting = session.lost = false;
    clearChat();
    if(recovery) {
      input.value = recovery.text;
      attach(recovery.file);
      resize();
    }
    focusIfIdle();
  } else if(msg.type==='error' && !msg.id) {
    if(!session.choices)model.replaceChildren(new Option('Models unavailable',''));
    $('notice').textContent = msg.message;
  } else if(turn && msg.id===turn.id) {
    const job = turn;
    if(msg.type==='waiting' || msg.type==='stopping') {
      $('notice').textContent = msg.type==='stopping' ?
        'Waiting for Codex to stop this reply…' :
        'Still waiting for Codex. You can wait or stop this reply and keep the chat.';
      job.delayed = true;
      return;
    }
    if(job.delayed) {
      $('notice').textContent = '';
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
      job.answer.textContent = job.text ? 'Waiting for your next message…' : 'Screenshot added to this chat.';
      if(following)scroll.scrollTop = scroll.scrollHeight;
    } else if(msg.type==='done')paint(job,msg.text);
    else {
      // Keep already streamed work visible, including the last unpainted chunk.
      if(job.partial.trim()) {
        paint(job,job.partial);
        const label = document.createElement('p');
        label.className = 'command';
        label.textContent = 'Partial reply · Interrupted';
        job.article.append(label);
      } else job.article.remove();
      input.value = job.text;
      attach(job.file);
      $('notice').textContent = msg.message || 'Stopped. Your question is ready to edit.';
      if(msg.code==='CODEX_ERROR')session.lost = true;
    }
    turn = null;
    resize();
    focusIfIdle();
  }
  update();
}

// The floating window may be visible while the user works in another app.
function focusIfIdle() {
  if(document.hasFocus() && document.activeElement===document.body && document.getSelection()?.isCollapsed)
    input.focus({preventScroll:true});
}

$('end').onclick = () => finish();
$('cancel').onclick = abortCapture;
$('remove').onclick = () => { attach(null); update(); input.focus(); };
$('stop').onclick = () => {
  if(turn && post({type:'cancel',id:turn.id}))turn.stopping = true;
  update();
};
$('reset').onclick = () => {
  if(post({type:'reset'}))session.resetting = true;
  update();
};
model.onchange = () => {
  if(!session.lost && model.value)$('notice').textContent = '';
  update();
};
document.querySelector('form').onsubmit = ask;
input.oninput = resize;
window.addEventListener('resize',()=>{
  if(!session?.ready || capture)return;
  resize();
  // Use the state from before the width change rewrapped the conversation.
  if(following)scroll.scrollTop = scroll.scrollHeight;
});
input.onkeydown = event => {
  if(event.key==='Enter' && !event.shiftKey && !event.isComposing)ask(event);
};
})();
