import React from 'react';
import { DashboardFilterGroup, type DashboardFilterOption } from '../DashboardControls';

type ScopeProps = {
  slug: string;
  label?: string;
  ariaLabel: string;
  value: string;
  onChange: (value:string)=>void;
  options: DashboardFilterOption[];
  countsNote?: boolean;
};

/** A visible state scope above the searchable record register. Counts are only
 * supplied by an owning source that has loaded the complete directory. */
export function CmsRegisterScope({slug,label='Saved CMS status',ariaLabel,value,onChange,options,countsNote=false}: ScopeProps){
  const scopeRef=React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(()=>{
    const scope=scopeRef.current, active=scope?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if(!scope||!active)return;
    const outer=scope.getBoundingClientRect(), inner=active.getBoundingClientRect();
    if(inner.left<outer.left)scope.scrollLeft+=inner.left-outer.left-4;
    else if(inner.right>outer.right)scope.scrollLeft+=inner.right-outer.right+4;
  },[value]);
  return <div className="ams-v2-cms-register-scope" data-ams-slug={slug}>
    <div className="ams-v2-cms-scope-label"><span>{label}</span>{countsNote&&<small>All loaded records</small>}</div>
    <div className="ams-cms-scope-scroll ams-topnav-scroll" ref={scopeRef}>
      <DashboardFilterGroup ariaLabel={ariaLabel} value={value} onChange={onChange} options={options}/>
    </div>
  </div>;
}

export function cmsPublicationOptions(total:number,published:number,verified:boolean,labels?:{all:string;published:string;draft:string}):DashboardFilterOption[]{
  return [
    {value:'all',label:labels?.all||'All',count:verified?total:undefined},
    {value:'published',label:labels?.published||'Published',count:verified?published:undefined},
    {value:'draft',label:labels?.draft||'Drafts',count:verified?Math.max(0,total-published):undefined}
  ];
}
