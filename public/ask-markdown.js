(() => {
'use strict';
// Only build known DOM nodes. Model output never becomes HTML or a resource URL.
const tags = new Map(Object.entries({paragraph:'p',strong:'strong',em:'em',del:'del',
  blockquote:'blockquote',codespan:'code',hr:'hr',br:'br'}));

function element(tag,text) {
  const node = document.createElement(tag);
  if(text!=null)node.textContent = text;
  return node;
}

function codeBlock(token) {
  const box = element('div'), bar = element('div',token.lang?.split(/\s/)[0] || 'Code');
  const copy = element('button','Copy'), pre = element('pre');
  box.className = 'code';
  bar.className = 'codeBar';
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(token.text);
      copy.textContent = 'Copied';
    } catch {
      const range = document.createRange();
      range.selectNodeContents(pre);
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      copy.textContent = 'Press ⌘C';
    }
    setTimeout(() => copy.textContent = 'Copy',1800);
  };
  bar.append(copy);
  pre.append(element('code',token.text));
  box.append(bar,pre);
  return box;
}

function tableBlock(token) {
  const wrap = element('div'), table = element('table');
  wrap.className = 'table';
  for(const cells of [token.header,...token.rows]) {
    const row = table.insertRow();
    for(const cell of cells) {
      const el = element(cell.header?'th':'td');
      el.append(nodes(cell.tokens));
      row.append(el);
    }
  }
  wrap.append(table);
  return wrap;
}

function nodes(tokens) {
  const fragment = document.createDocumentFragment();
  for(const t of tokens) {
    if(t.type==='space' || t.type==='def')continue;
    if(t.type==='code')fragment.append(codeBlock(t));
    else if(t.type==='table')fragment.append(tableBlock(t));
    else if(t.type==='list') {
      const list = element(t.ordered?'ol':'ul');
      if(t.ordered)list.start = t.start;
      for(const item of t.items) {
        const li = element('li');
        li.append(nodes(item.tokens));
        list.append(li);
      }
      fragment.append(list);
    } else if(t.type==='checkbox')fragment.append(t.checked?'☑ ':'☐ ');
    else if(t.type==='image')fragment.append(t.text || '[image]');
    else {
      const tag = t.type==='heading'?'h'+Math.min(t.depth+1,6):tags.get(t.type);
      const content = t.tokens ? nodes(t.tokens) : t.text ?? t.raw;
      if(tag) {
        const block = element(tag);
        if(!['br','hr'].includes(tag))block.append(content);
        fragment.append(block);
      } else fragment.append(content);
    }
  }
  return fragment;
}

window.renderCueReply = function(node,text) {
  try { node.replaceChildren(nodes(window.marked.lexer(text))); }
  catch { node.textContent = text; }
};
})();
