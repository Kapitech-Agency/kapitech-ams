import React, { useId } from 'react';

/** Settings composes the canonical AMS drawer section and field contracts.
 * The same structure is also used by inline configuration previews. */
export const SettingsEditorSection:React.FC<{title:string;description?:string;divider?:boolean;children:React.ReactNode}> = ({title,description,divider=false,children}) => {
  const id=useId();
  return <section aria-labelledby={id} data-ams-drawer-layout="sections" className={'ams-drawer-form-section ams-settings-editor-section'+(divider?' border-t border-line':'')}>
    <div className="min-w-0">
      <h3 id={id} className="text-sm font-semibold text-fg">{title}</h3>
      {description&&<p className="mt-1 text-xs leading-5 text-muted">{description}</p>}
    </div>
    {children}
  </section>;
};

export const SettingsField:React.FC<{label:string;full?:boolean;help?:string;children:React.ReactNode}> = ({label,full=false,help,children}) => (
  <label className={'ams-accounting-field ams-settings-form-field'+(full?' ams-accounting-field-full':'')}>
    <span>{label}</span>
    {children}
    {help&&<small className="text-xs leading-4 font-normal text-muted">{help}</small>}
  </label>
);
