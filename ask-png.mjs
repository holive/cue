import { createInflate } from 'node:zlib';

const maxBytes=20*1024*1024;
const signature=Buffer.from('89504e470d0a1a0a','hex');
const crcTable=Uint32Array.from({length:256},(_,n)=>{
  for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0);
  return n;
});
function crc(bytes,start,end){
  let value=0xffffffff;
  for(let i=start;i<end;i++)value=(value>>>8)^crcTable[(value^bytes[i])&255];
  return (value^0xffffffff)>>>0;
}

// Accept static, noninterlaced PNGs from canvas. Verify the compressed
// scanlines without allocating a full decoded copy of the screenshot.
export async function pngError(raw,signal){
  const invalid='INVALID_INPUT';
  if(typeof raw!=='string')return invalid;
  if(raw.length>4*Math.ceil(maxBytes/3))return 'IMAGE_TOO_LARGE';
  const png=Buffer.from(raw,'base64');
  if(png.length>maxBytes)return 'IMAGE_TOO_LARGE';
  if(png.length<57 || !png.subarray(0,8).equals(signature) || png.toString('base64')!==raw ||
    png.readUInt32BE(8)!==13 || png.toString('latin1',12,16)!=='IHDR')return invalid;
  const width=png.readUInt32BE(16),height=png.readUInt32BE(20);
  if(!width || !height)return invalid;
  if(width*height>32000000)return 'IMAGE_TOO_LARGE';
  const depth=png[24],color=png[25],channels=[1,0,3,1,2,0,4][color];
  if(!channels || ![1,2,4,8,16].includes(depth) || (depth<8 && color!==0 && color!==3) ||
    (depth===16 && color===3) || png[26] || png[27] || png[28])return invalid;

  const parts=[];
  let palette=false,ended=false;
  for(let i=8;i+12<=png.length;){
    const size=png.readUInt32BE(i),end=i+8+size;
    const type=png.toString('latin1',i+4,i+8);
    if(end+4>png.length || crc(png,i+4,end)!==png.readUInt32BE(end))return invalid;
    if(type==='IDAT')parts.push(png.subarray(i+8,end));
    else if(type==='PLTE'){
      if(palette || parts.length || !size || size%3 || size>768)return invalid;
      palette=true;
    }else if(type==='IEND'){
      ended=!size && end+4===png.length;
      break;
    }else if(i!==8 && (!/^[a-z][a-zA-Z]{3}$/.test(type) || type==='acTL'))return invalid;
    i=end+4;
  }
  if(!ended || !parts.length || (color===3 && !palette))return invalid;
  const stride=1+Math.ceil(width*channels*depth/8);
  const stream=createInflate({signal});
  const compressed=parts.length===1?parts[0]:Buffer.concat(parts);
  stream.end(compressed);
  let total=0;
  try {
    for await(const block of stream){
      for(let i=(stride-total%stride)%stride;i<block.length;i+=stride)
        if(block[i]>4)return invalid;
      total+=block.length;
      if(total>stride*height)return invalid;
    }
    if(total!==stride*height || stream.bytesWritten!==compressed.length)return invalid;
  } catch {return invalid}
}
