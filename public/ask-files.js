(() => {
'use strict';
const images = new Map([['png','image/png'],['jpg','image/jpeg'],['jpeg','image/jpeg'],['webp','image/webp']]);
const text = new Set(('txt text md markdown csv tsv json jsonl ndjson log yaml yml toml ini xml html htm css sql '+
  'js jsx mjs cjs ts tsx py rb rs swift go java kt php sh bash zsh c h cpp hpp cs vue svelte diff patch').split(' '));
window.cueFileAccept = [...images.keys(),...text].map(ext=>'.'+ext).join(',');

function imageType(bytes) {
  const starts = (...signature)=>signature.every((byte,i)=>bytes[i]===byte);
  if(starts(137,80,78,71,13,10,26,10))return 'image/png';
  if(starts(255,216,255))return 'image/jpeg';
  if(starts(82,73,70,70) && String.fromCharCode(...bytes.slice(8,12))==='WEBP')return 'image/webp';
}

async function readImage(file,type) {
  if(file.size>20*1024*1024)throw Error('Choose an image up to 20 MiB.');
  // Do not load arbitrary content based on its extension or reported MIME type.
  const bytes = new Uint8Array(await file.slice(0,12).arrayBuffer());
  if(imageType(bytes)!==type)throw Error('The image does not match its file extension.');
  const url = URL.createObjectURL(file.slice(0,file.size,type));
  try {
    const img = new Image();
    await new Promise((resolve,reject)=>{
      img.onload = resolve;
      img.onerror = ()=>reject(Error('Could not open this image. Choose a PNG, JPEG or WebP file.'));
      img.src = url;
    });
    return await window.cueImageAttachment(img,{x:0,y:0,width:img.naturalWidth,height:img.naturalHeight});
  } finally { URL.revokeObjectURL(url); }
}

window.readCueFile = async function(file) {
  const {name,size} = file;
  if(!name.trim() || name.length>255 || /[\\/\x00-\x1f\x7f-\x9f\ud800-\udfff]/u.test(name))
    throw Error('Rename this file and try again.');
  if(!size)throw Error('This file is empty.');
  const ext = name.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase();
  if(images.has(ext))return {name,...await readImage(file,images.get(ext))};
  if(!text.has(ext))throw Error('Choose a PNG, JPEG, WebP or UTF-8 text file.');
  if(size>256*1024)throw Error('Choose a text file up to 256 KiB.');
  let content;
  try {
    content = new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
  } catch {
    throw Error('Could not read this file as UTF-8 text.');
  }
  if(!content.trim())throw Error('This file is empty.');
  if(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/.test(content))
    throw Error('Choose a plain text file without binary data.');
  return {name,content};
};
})();
