import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

function reader(browser={}) {
  const window = {};
  for(const name of ['ask-crop','ask-files']) {
    const script = readFileSync(new URL('../public/'+name+'.js',import.meta.url),'utf8');
    runInNewContext(script,{window,document:{getElementById:()=>({})},TextDecoder,...browser});
  }
  return window;
}

test('UTF-8 attachments preserve content and permit up to 256 KiB independently of the question',async()=>{
  const {readCueFile,cueFileAccept} = reader();
  const content = 'ação\t<script>\r\n';
  for(const ext of ['txt','md','csv','log','json','swift','js']) {
    assert(cueFileAccept.split(',').includes('.'+ext));
    const name='🔎.'+ext.toUpperCase();
    const result=await readCueFile(new File([content],name));
    assert.equal(result.name,name);
    assert.equal(result.content,content);
  }
  const full='é'.repeat(128*1024);
  assert.equal((await readCueFile(new File([full],'large.txt'))).content,full);
  await assert.rejects(readCueFile(new File([full+'x'],'large.txt')),/256 KiB/);
});

test('file reader rejects empty, binary, malformed, renamed or oversized inputs before decoding an image',async()=>{
  const {readCueFile}=reader();
  for(const [name,content,reason] of [
    ['empty.txt',' \n',/empty/],['zero.png','',/empty/],['denied.pdf','PDF',/Choose/],
    ['a.txt',new Uint8Array([0xff]),/UTF-8/],['notes.txt','abc\0',/binary/],
    ['../file.txt','data',/Rename/],['x'.repeat(252)+'.txt','data',/Rename/],
    ['test.svg','<svg/>',/Choose/],['fake.jpg','<svg/>',/extension/]
  ])await assert.rejects(readCueFile(new File([content],name)),reason);
  await assert.rejects(readCueFile({name:'large.png',size:20*1024*1024+1}),/20 MiB/);
});

test('image attachment releases local blob URLs after decoding and rejects excessive dimensions before canvas allocation',async()=>{
  const revoked=[];
  class Image {
    naturalWidth=8000;
    naturalHeight=4001;
    set src(url){ this.onload(); }
  }
  const {readCueFile}=reader({Image,URL:{
    createObjectURL:blob=>'blob:'+blob.type,
    revokeObjectURL:url=>revoked.push(url)
  }});
  for(const [name,signature] of [
    ['test.png',new Uint8Array([137,80,78,71,13,10,26,10])],
    ['photo.jpg',new Uint8Array([255,216,255])],
    ['image.webp','RIFF1234WEBP']
  ])await assert.rejects(readCueFile(new File([signature],name)),/32 megapixels/);
  assert.deepEqual(revoked,['blob:image/png','blob:image/jpeg','blob:image/webp']);
});
