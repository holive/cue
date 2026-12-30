// Loading this page must never claim Ask or request a capture.
const endButton = document.querySelector('#end');
const cancelButton = document.querySelector('#cancel');
const hint = document.querySelector('#hint');
const statusLine = document.querySelector('#status');
const figure = document.querySelector('figure');
const ok = {ok:true};
const offline = {ok:false, code:'OFFLINE'};
let session, capture;

function releasePreview() {
  capture = null;
  figure.querySelector('img').removeAttribute('src');
  figure.hidden = cancelButton.hidden = true;
  hint.hidden = false;
}

function finish(message = 'Idle') {
  const previous = session;
  session = null;
  releasePreview();
  endButton.hidden = true;
  hint.textContent = 'Choose Open Ask or Capture Screen from the Cue menu.';
  statusLine.textContent = message;
  if (!previous) return;
  const {socket} = previous;
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({type:'end'}));
  socket.close();
}

function connect() {
  const socket = new WebSocket('ws://' + location.host + '/ask');
  const owner = session = {socket, ready:false};
  // Release a stalled claim before the native bridge times out.
  return new Promise(resolve => {
    const timer = setTimeout(() => {
      if (session === owner && !owner.ready) finish('Unable to open Ask.');
      resolve(offline);
    }, 10000);
    socket.onopen = () => {
      if (owner === session) socket.send(JSON.stringify({type:'start'}));
    };
    socket.onclose = () => {
      clearTimeout(timer);
      if (owner === session) finish('Disconnected. Reopen Ask from the Cue menu.');
      resolve(offline);
    };
    socket.onmessage = event => {
      if (owner !== session) return;
      const message = JSON.parse(event.data);
      if (message.type === 'ready') {
        clearTimeout(timer);
        owner.ready = true;
        endButton.hidden = false;
        hint.textContent = 'Choose Capture Screen from the Cue menu to preview your display.';
        statusLine.textContent = 'Ask is open';
        resolve(ok);
      } else if (message.type === 'error' && !owner.ready) {
        resolve({ok:false, code:message.code === 'MODE_BUSY' ? 'MODE_BUSY' : 'OFFLINE'});
        finish(message.message);
      } else if (message.type === 'error') {
        owner.warning = message.message;
        statusLine.textContent = owner.warning;
      } else if (message.type === 'ended') finish();
    };
  });
}

async function prepare(intent) {
  if (!['capture','open'].includes(intent) || (session && !session.ready) ||
      (intent === 'capture' && capture)) return {ok:false,code:'BUSY'};
  if (intent === 'capture') capture = {fresh:!session};
  if (session) return ok;
  try { return await connect(); }
  catch { finish('Unable to open Ask.'); return offline; }
}

async function preview({pngBase64,widthPx,heightPx}) {
  const pending = capture;
  if (!pending || pending.image || !session?.ready) return offline;
  const image = pending.image = new Image();
  image.alt = 'Local screen preview';
  image.draggable = false;
  image.src = 'data:image/png;base64,' + pngBase64;
  try {
    await image.decode();
    if (pending !== capture) return offline;
    if (image.naturalWidth !== widthPx || image.naturalHeight !== heightPx)
      throw Error('Unexpected image dimensions');
    figure.replaceChildren(image);
    hint.hidden = true;
    figure.hidden = cancelButton.hidden = false;
    statusLine.textContent = session.warning || 'Local preview · ' + widthPx + ' × ' + heightPx;
    return ok;
  } catch {
    if (pending === capture) await abortCapture();
    return offline;
  }
}

async function abortCapture() {
  if (!capture) return;
  if (capture.fresh) return finish();
  releasePreview();
  statusLine.textContent = session.warning || 'Ask is open';
}

endButton.onclick = () => finish();
cancelButton.onclick = abortCapture;
window.cueAsk = {prepare, preview, abortCapture};
