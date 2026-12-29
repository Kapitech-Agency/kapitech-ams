/** Convert a persisted ISO instant to the editor's explicitly local date/time.
 * Merely opening the editor never changes the saved timestamp.
 */
const pad=(value:number)=>String(value).padStart(2,'0');
export function insightPublicationParts(instant?:string|null){
 const parsed=instant?new Date(instant):null;
 if(!parsed||!Number.isFinite(parsed.getTime()))return {date:'',hour:'00',minute:'00'};
 return {date:parsed.getFullYear()+'-'+pad(parsed.getMonth()+1)+'-'+pad(parsed.getDate()),hour:pad(parsed.getHours()),minute:pad(parsed.getMinutes())};
}
export function insightPublicationInstant(date:string,hour:string,minute:string):string|null{
 if(!date)return null;
 const next=new Date(date+'T'+hour+':'+minute+':00');
 return Number.isFinite(next.getTime())?next.toISOString():null;
}
