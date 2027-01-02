import React,{useEffect,useRef,useState,useId} from 'react';
import {ProfileIdentity} from './ProfileIdentity';
import UserAvatar from './UserAvatar';
import {DropdownPortal} from '../ui/DropdownPortal';

export type AssignedIdentity={id?:string;name:string;role?:string;imageUrl?:string|null};
/** Uses only the authorized identities displayed by the actual record. */
export const AvatarGroup:React.FC<{people:AssignedIdentity[];maxVisible?:number;label?:string;showSingleName?:boolean}>=({people,maxVisible=4,label='Assigned team',showSingleName=false})=>{
 const unique:AssignedIdentity[]=[...new Map<string,AssignedIdentity>(people.filter(p=>p.name.trim()&&p.name.toLowerCase()!=='unassigned').map(p=>[p.id||p.name.trim().toLowerCase(),p] as [string,AssignedIdentity])).values()];
 const [open,setOpen]=useState(false);const [selected,setSelected]=useState<AssignedIdentity|null>(null);const ref=useRef<HTMLButtonElement>(null);const listRef=useRef<HTMLUListElement>(null);const instance=useId();
 useEffect(()=>{if(!open)return;let second=0;const frame=requestAnimationFrame(()=>{second=requestAnimationFrame(()=>listRef.current?.querySelector('button')?.focus({preventScroll:true}));});return()=>{cancelAnimationFrame(frame);cancelAnimationFrame(second);};},[open]);const names=unique.map(p=>p.name+(p.role?' · '+p.role:'')).join(', ');
 if(!unique.length)return <span className="text-xs text-muted">Unassigned</span>;
 return <div className="ams-avatar-group">
  <button type="button" ref={ref} className="ams-avatar-group-trigger" aria-label={label+': '+names} title={names} aria-expanded={open} onClick={()=>setOpen(v=>!v)} onKeyDown={e=>{if(e.key==='Escape'){setOpen(false);e.stopPropagation();}if(e.key==='ArrowDown'&&!open){e.preventDefault();setOpen(true);}}}>
   {unique.slice(0,maxVisible).map(p=><UserAvatar key={p.id||p.name} name={p.name} imageUrl={p.imageUrl} size="sm" className="ams-avatar-group-member"/>)}
   {unique.length>maxVisible&&<span className="ams-avatar-group-overflow">+{unique.length-maxVisible}</span>}
   {showSingleName&&unique.length===1&&<span className="ams-avatar-group-name">{unique[0].name}</span>}
  </button>
  <DropdownPortal open={open} anchorRef={ref} onClose={()=>setOpen(false)} align="left" stableGeometry maxMenuHeight={320} className="ams-popover-surface ams-avatar-group-popover w-[272px] max-w-[calc(100vw-16px)] p-2 overflow-y-auto overscroll-contain custom-scrollbar">
    <p className="px-2 py-1 text-xs font-semibold text-fg">{label}</p>
    <ul ref={listRef} className="divide-y divide-line">{unique.map(p=><li key={p.id||p.name} className="min-w-0"><button type="button" aria-label={'Open profile for '+p.name} title={p.name} className="flex w-full min-w-0 items-center gap-2 rounded-control p-2 text-left hover:bg-panel-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent" onClick={()=>{ref.current?.focus({preventScroll:true});setOpen(false);setSelected(p);}}><UserAvatar name={p.name} imageUrl={p.imageUrl} size="sm"/><span className="min-w-0"><span className="block text-xs font-medium text-fg break-words">{p.name}</span>{p.role&&<span className="block text-[11px] text-muted">{p.role}</span>}</span></button></li>)}</ul>
  </DropdownPortal>
  {selected&&<ProfileIdentity key={selected.id||selected.name} profile={{id:selected.id,name:selected.name,role:selected.role,avatarUrl:selected.imageUrl,contextLabel:label}} detachedPreview onPreviewDismiss={()=>{setSelected(null);ref.current?.focus({preventScroll:true});}} slug={'assigned-profile-'+instance}/>}
 </div>;
};
