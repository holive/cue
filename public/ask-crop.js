(() => {
'use strict';
const $ = id => document.getElementById(id);
const svg = $('surface');
const hint = $('instruction');
const source = $('source');

function rectangle(a,b) {
  return {x:Math.min(a.x,b.x), y:Math.min(a.y,b.y),
    width:Math.abs(a.x-b.x), height:Math.abs(a.y-b.y)};
}

// Screenshots and uploaded images share one size limit and encoding path.
// Only pixels from the chosen rectangle are included in the PNG and thumbnail.
window.cueImageAttachment = async function(image,{x,y,width,height}) {
  if(!width || !height || width*height>32000000)throw Error('Choose an image up to 32 megapixels.');
  const canvas = document.createElement('canvas');
  try {
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d').drawImage(image,x,y,width,height,0,0,width,height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve,'image/png'));
    if(!blob || blob.size>20*1024*1024)throw Error('Choose a smaller image. The converted PNG must fit in 20 MiB.');
    const url = await new Promise((resolve,reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(Error('Could not read this image.'));
      reader.readAsDataURL(blob);
    });
    const scale = Math.min(1,480/width,280/height);
    const thumb = document.createElement('canvas');
    thumb.width = Math.max(1,Math.round(width*scale));
    thumb.height = Math.max(1,Math.round(height*scale));
    thumb.getContext('2d').drawImage(canvas,0,0,thumb.width,thumb.height);
    return {url,width,height,thumbnail:thumb.toDataURL('image/png')};
  } finally { canvas.width = canvas.height = 0; }
};

window.createCueCrop = function(accept) {
  let image, first, selection, busy;
  function draw(box) {
    const {naturalWidth:w,naturalHeight:h} = image;
    $('apply').disabled = !selection || busy;
    $('clear').disabled = (!first && !selection) || busy;
    $('full').disabled = busy;
    $('shade').removeAttribute('d');
    $('outline').setAttribute('width',0);
    hint.textContent = first ? 'Click the opposite corner.' :
      'Click two opposite corners to crop, or use the full screen.';
    const dot = $('anchor');
    dot.setAttribute('r',first ? 5/svg.getScreenCTM().a : 0);
    if(first) {
      dot.setAttribute('cx',first.x);
      dot.setAttribute('cy',first.y);
    }
    if (!box) return;
    const {x,y,width,height} = box;
    if (selection) hint.textContent = width + ' × ' + height + ' px selected. Click to start over.';
    $('shade').setAttribute('d','M0 0H'+w+'V'+h+'H0Z M'+x+' '+y+'h'+width+'v'+height+'h-'+width+'Z');
    for(const [key,value] of Object.entries(box)) $('outline').setAttribute(key,value);
  }
  function point(event) {
    const p = new DOMPoint(event.clientX,event.clientY).matrixTransform(svg.getScreenCTM().inverse());
    const x = Math.round(p.x), y = Math.round(p.y);
    if(x>=0 && y>=0 && x<=image.naturalWidth && y<=image.naturalHeight)return {x,y};
  }
  svg.onclick = event => {
    if(busy || !image)return;
    const p = point(event);
    if(!p)return;
    if(!first) {
      first = p;
      selection = null;
    } else {
      const box = rectangle(first,p);
      if(!box.width || !box.height)return;
      selection = box;
      first = null;
    }
    draw(selection);
  };
  svg.onpointermove = event => {
    if(!first || busy)return;
    const p = point(event);
    if(p)draw(rectangle(first,p));
  };
  $('clear').onclick = () => { first = selection = null; draw(); };

  async function confirm(box) {
    if(!image || busy || !box)return;
    const original = image;
    busy = true;
    draw(selection);
    try {
      const file = await window.cueImageAttachment(original,box);
      if(original===image)accept(file);
    } catch {
      if(original===image) {
        busy = false;
        draw(selection);
        hint.textContent = 'Couldn’t attach this image. Try a smaller crop.';
      }
    }
  }
  $('apply').onclick = () => confirm(selection);
  $('full').onclick = () => confirm({x:0,y:0,width:image.naturalWidth,height:image.naturalHeight});
  return {
    show(img) {
      image = img;
      const w = img.naturalWidth, h = img.naturalHeight;
      svg.setAttribute('viewBox','0 0 '+w+' '+h);
      source.setAttribute('width',w);
      source.setAttribute('height',h);
      source.setAttribute('href',img.src);
      busy = false;
      first = selection = null;
      draw();
    },
    release() {
      image = first = selection = null;
      source.removeAttribute('href');
    }
  };
};
})();
