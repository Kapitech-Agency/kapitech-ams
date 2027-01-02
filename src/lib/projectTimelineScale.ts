/** Read-only presentation scale; never changes recorded dates or project progress. */
export const TIMELINE_DAY_MS=86400000;
type Entry={startMs:number;endMs:number};
const fmt=(ms:number,options:Intl.DateTimeFormatOptions)=>new Date(ms).toLocaleDateString('en-GB',{...options,timeZone:'UTC'});
export function buildProjectTimelineScale(entries:Entry[]){
 if(!entries.length)return null;
 const first=Math.min(...entries.map(e=>e.startMs)),last=Math.max(...entries.map(e=>e.endMs));
 const span=Math.floor((last-first)/TIMELINE_DAY_MS)+1;
 const pad=span<=21?3:span<=120?7:14;
 const rangeStart=first-pad*TIMELINE_DAY_MS;
 // End is exclusive; a one-day delivery has exactly one day's geometry.
 const rangeEnd=last+(pad+1)*TIMELINE_DAY_MS;
 const rangeDays=(rangeEnd-rangeStart)/TIMELINE_DAY_MS;
 const unit=rangeDays<=28?'Daily':rangeDays<=140?'Weekly':rangeDays<=730?'Monthly':rangeDays<=1825?'Quarterly':'Yearly';
 const position=(ms:number)=>(ms-rangeStart)/(rangeEnd-rangeStart)*100;
 const ticks:{key:string;left:number;label:string}[]=[];
 const add=(ms:number,label:string)=>ticks.push({key:String(ms),left:position(ms),label});
 if(unit==='Daily'||unit==='Weekly'){
  const step=unit==='Daily'?1:7;
  for(let i=0;i<rangeDays;i+=step){const ms=rangeStart+i*TIMELINE_DAY_MS;add(ms,fmt(ms,{day:'numeric',month:'short'}));}
 }else{
  add(rangeStart,fmt(rangeStart,{day:'numeric',month:'short'}));
  const d=new Date(rangeStart);d.setUTCDate(1);
  const step=unit==='Monthly'?1:unit==='Quarterly'?3:12;
  d.setUTCMonth(d.getUTCMonth()+step);
  for(let i=0;d.getTime()<rangeEnd&&i<240;i++,d.setUTCMonth(d.getUTCMonth()+step)){
   if(d.getTime()-rangeStart<5*TIMELINE_DAY_MS)continue;
   add(d.getTime(),fmt(d.getTime(),unit==='Yearly'?{year:'numeric'}:{month:'short',year:'2-digit'}));
  }
 }
 const minTrack=Math.max(620,Math.min(2500,ticks.length*68));
 return {rangeStart,rangeEnd,rangeDays,unit,ticks,minTrack,position,
   rangeLabel:fmt(rangeStart,{day:'numeric',month:'short',year:'numeric'})+' – '+fmt(rangeEnd-TIMELINE_DAY_MS,{day:'numeric',month:'short',year:'numeric'}),
   bar:(start:number,end:number)=>({left:position(start),width:position(end+TIMELINE_DAY_MS)-position(start)})};
}
