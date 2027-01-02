import {deflateSync,inflateSync} from 'node:zlib';
const signature=Buffer.from([137,80,78,71,13,10,26,10]);
const MAX_BYTES=300_000,MAX_DIMENSION=256;
const crcTable=Array.from({length:256},(_,i)=>{let c=i;for(let k=0;k<8;k++)c=(c&1)?(0xedb88320^(c>>>1)):(c>>>1);return c>>>0});
function crc32(data:Buffer){let c=0xffffffff;for(const b of data)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
function chunk(type:string,data:Buffer){const out=Buffer.alloc(12+data.length);out.writeUInt32BE(data.length,0);out.write(type,4,'ascii');data.copy(out,8);out.writeUInt32BE(crc32(out.subarray(4,8+data.length)),8+data.length);return out;}
function invalid():never{throw Error('PROFILE_PHOTO_INVALID');}
/** Only bounded 8-bit RGB/RGBA PNG from the local canvas. Validate chunks,
 * checksum, dimensions, filters and decompressed length, then discard all
 * ancillary metadata and repack IDAT; never store or serve supplied bytes. */
export function canonicalProfilePng(raw:unknown):Buffer{
 if(typeof raw!=='string'||raw.length>400_030||!raw.startsWith('data:image/png;base64,'))return invalid();
 const encoded=raw.slice('data:image/png;base64,'.length);
 if(!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)||encoded.length%4!==0)return invalid();
 const bytes=Buffer.from(encoded,'base64');
 if(bytes.length>MAX_BYTES||bytes.length<45||bytes.toString('base64')!==encoded||!bytes.subarray(0,8).equals(signature))return invalid();
 let offset=8,count=0,header:Buffer|undefined,ended=false,idatClosed=false;
 const parts:Buffer[]=[];let width=0,height=0,channels=0;
 while(offset<bytes.length){
  if(++count>256||offset+12>bytes.length||ended)return invalid();
  const size=bytes.readUInt32BE(offset),end=offset+12+size;
  if(size>MAX_BYTES||end>bytes.length)return invalid();
  const type=bytes.toString('ascii',offset+4,offset+8),data=bytes.subarray(offset+8,end-4);
  if(!/^[A-Za-z]{4}$/.test(type)||crc32(bytes.subarray(offset+4,end-4))!==bytes.readUInt32BE(end-4))return invalid();
  if(type==='IHDR'){
   if(count!==1||size!==13)return invalid();header=Buffer.from(data);
   width=data.readUInt32BE(0);height=data.readUInt32BE(4);channels=data[9]===6?4:data[9]===2?3:0;
   if(width<1||height<1||width>MAX_DIMENSION||height>MAX_DIMENSION||data[8]!==8||!channels||data[10]!==0||data[11]!==0||data[12]!==0)return invalid();
  }else if(type==='IDAT'){if(!header||idatClosed||!size)return invalid();parts.push(data);}
  else if(type==='IEND'){if(!header||!parts.length||size!==0||end!==bytes.length)return invalid();ended=true;}
  else {if(!header||type==='tRNS'||type==='acTL'||type==='fcTL'||type==='fdAT'||type[0]===type[0].toUpperCase())return invalid();if(parts.length)idatClosed=true;}
  offset=end;
 }
 if(!ended||!header)return invalid();
 const stride=1+width*channels,length=stride*height;let pixels:Buffer;
 try{pixels=inflateSync(Buffer.concat(parts),{maxOutputLength:length});}catch{return invalid();}
 if(pixels.length!==length)return invalid();
 for(let i=0;i<pixels.length;i+=stride)if(pixels[i]>4)return invalid();
 const canonical=Buffer.concat([signature,chunk('IHDR',header),chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]);
 if(canonical.length>MAX_BYTES)return invalid();return canonical;
}
