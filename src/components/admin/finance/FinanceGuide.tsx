import React,{useEffect,useState} from 'react';
import {Check} from 'lucide-react';
import Button from '../../ui/Button';
import {AdminModuleNotice} from '../AdminModulePrimitives';
export function useFinanceGuide(open:boolean,identity=''){
 const [step,S]=useState(0),[error,E]=useState('');
 useEffect(()=>{S(0);E('');},[open,identity]);
 const next=(formId:string,validate?:()=>string)=>{
  const invalid=validate?.()||'';
  if(invalid){E(invalid);return;}
  const pane=document.getElementById(formId)?.querySelector('[data-finance-guide-step="'+step+'"]');
  for(const element of Array.from(pane?.querySelectorAll<HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement>('input,textarea,select')||[])){
   if(!element.disabled&&!element.checkValidity()){element.reportValidity();E('Complete the required fields in this step.');return;}
  }
  E('');S(n=>n+1);requestAnimationFrame(()=>{const form=document.getElementById(formId);form?.closest('.ams-drawer-body')?.scrollTo({top:0,behavior:'auto'});form?.querySelector<HTMLElement>('[data-ams-guide-heading]')?.focus({preventScroll:true});});
 };
 return {step,error,next,resumeAt:(index:number)=>{E('');S(Math.max(0,index));},back:()=>{E('');S(n=>Math.max(0,n-1));}};
}
export function FinanceGuideHeader({steps,step,error}:{steps:string[];step:number;error:string}){
 return <div className="ams-guided-flow-header">
  <div className="ams-guided-flow-heading"><span className="text-xs font-medium text-muted">Guided workflow</span><span aria-live="polite" className="text-xs text-muted">Step {step+1} of {steps.length}</span></div>
  <ol className="ams-guided-flow-steps" data-step-count={steps.length} aria-label="Workflow steps">{steps.map((name,i)=><li key={name} className="ams-guided-flow-step" data-state={i===step?'current':i<step?'complete':'upcoming'} aria-current={i===step?'step':undefined}><span className="ams-guided-flow-step-index" aria-hidden="true">{i<step?<Check size={14}/>:i+1}</span>{i===step?<h3 data-ams-guide-heading tabIndex={-1} className="ams-guided-flow-current">{name}</h3>:<span className="ams-guided-flow-step-label">{name}</span>}</li>)}</ol>
  {error&&<AdminModuleNotice tone="warning">{error}</AdminModuleNotice>}
 </div>;
}
export function FinanceStep({index,step,children}:{index:number;step:number;children:React.ReactNode}){
 return <div data-finance-guide-step={index} aria-hidden={step!==index||undefined} style={{display:step===index?undefined:'none'}} className="ams-guided-flow-fields">{children}</div>;
}
export function FinanceGuideButtons({guide,steps,formId,validate,disabled,saveLabel}:{guide:ReturnType<typeof useFinanceGuide>;steps:string[];formId:string;validate?:()=>string;disabled:boolean;saveLabel:string}){
 return <>{guide.step>0&&<Button variant="secondary" disabled={disabled} onClick={guide.back}>Back</Button>}{guide.step<steps.length-1?<Button key='guide-next' type='button' disabled={disabled} onClick={event=>{event.preventDefault();guide.next(formId,validate);}}>Continue</Button>:<Button key='guide-save' type="submit" form={formId} loading={disabled}>{saveLabel}</Button>}</>;
}
