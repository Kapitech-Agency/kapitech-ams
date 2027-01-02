import React from 'react';
import {ChevronDown} from 'lucide-react';

/** Native details/summary keeps keyboard and screen-reader behavior intact.
 * The visual action is a label, not a nested interactive button. */
export function InfoDisclosureSummary({children,compact=false,className=''}:{children:React.ReactNode;compact?:boolean;className?:string}){
 return <summary className={['ams-info-disclosure-summary','ams-supplementary-disclosure-trigger',compact?'ams-info-disclosure-summary--compact':'',className].filter(Boolean).join(' ')}>
  <span className="ams-info-disclosure-title">{children}</span>
  <span className="ams-info-disclosure-action ams-supplementary-disclosure-action"><span className="ams-info-disclosure-show">View details</span><span className="ams-info-disclosure-hide">Hide details</span><ChevronDown size={14} aria-hidden="true"/></span>
 </summary>;
}
