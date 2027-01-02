import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const css=readFileSync('src/index.css','utf8'),drawer=readFileSync('src/components/ui/Drawer.tsx','utf8');
const colors=(block:string)=>Object.fromEntries([...block.matchAll(/--([a-z-]+):\s*(#[a-f0-9]{6})\s*;/gi)].map(m=>[m[1],m[2]]));
const rgb=(hex:string)=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
const l=(v:number[])=>v.map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((sum,x,i)=>sum+x*[.2126,.7152,.0722][i],0);
const ratio=(a:number[],b:number[])=>{const [x,y]=[l(a),l(b)].sort((a,b)=>b-a);return (x+.05)/(y+.05);};
test('semantic status badge text meets 4.5:1 on standard light and dark surfaces',()=>{
 const light=colors(css.slice(0,css.indexOf(':root[data-theme="dark"]'))),dark={...light,...colors(css.slice(css.indexOf(':root[data-theme="dark"]'),css.indexOf('@theme inline')))};
 for(const [mode,p] of [['light',light],['dark',dark]] as const)for(const tone of ['success','warning','danger','info'])for(const surface of ['panel','bg']){const bg=rgb(p[surface]).map((v,i)=>v*.9+rgb(p[tone])[i]*.1);assert.ok(ratio(rgb(p['badge-'+tone+'-text']),bg)>=4.5,mode+' '+tone+' on '+surface);}
});
test('drawer explicitly restores pointer interaction during immediate reopen',()=>{assert.match(drawer,/initial=\{\{pointerEvents:'auto'\}\} animate=\{\{pointerEvents:'auto'\}\} exit=\{\{pointerEvents:'none'\}\}/);});
