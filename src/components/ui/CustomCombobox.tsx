import React, { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { DropdownPortal } from './DropdownPortal';
import type { SelectOption } from './CustomSelect';
import './CustomCombobox.css';

interface CustomComboboxProps {
  id?: string;
  label: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  describedBy?: string;
}

/** Editable counterpart of CustomSelect. Suggestions are presentation only:
 * the existing controlled value can still be entered manually. */
export const CustomCombobox: React.FC<CustomComboboxProps> = ({
  id, label, value, options, onChange, placeholder, className = '', disabled = false, describedBy
}) => {
  const anchor = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listboxId = useId();
  const keyboardNavigation = useRef(false);
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const [active, setActive] = useState(-1);
  const visible = options.filter(option => {
    const query = filter.trim().toLowerCase();
    return !query || [option.label, option.value, option.description].some(text => text?.toLowerCase().includes(query));
  });

  const close = () => { setOpen(false); setFilter(''); setActive(-1); };
  const show = () => { if (!disabled) { setOpen(true); setFilter(''); setActive(-1); } };
  const select = (option: SelectOption) => {
    if (option.disabled) return;
    onChange(option.value);
    close();
    input.current?.focus({ preventScroll: true });
  };

  const move = (direction: 1 | -1) => {
    keyboardNavigation.current=true;
    if (!open) {
      setOpen(true);
      setFilter('');
      const enabled = options.map((item, index) => item.disabled ? -1 : index).filter(index=>index>=0);
      setActive(direction===1 ? enabled[0] ?? -1 : enabled.at(-1) ?? -1);
      return;
    }
    if (!visible.length) return;
    for (let offset=1;offset<=visible.length;offset++) {
      const start=active<0 ? (direction===1 ? -1 : 0) : active;
      const candidate=(start+direction*offset+visible.length)%visible.length;
      if (!visible[candidate].disabled) { setActive(candidate); return; }
    }
  };

  useEffect(() => {
    if (!open || active<0 || !keyboardNavigation.current) return;
    const frame=requestAnimationFrame(()=>{
      const item=document.getElementById(listboxId+'-option-'+active);
      const menu=item?.closest<HTMLElement>('.ams-stable-select-popover');
      if(!item||!menu)return;
      const row=item.getBoundingClientRect(),box=menu.getBoundingClientRect();
      if(row.top<box.top)menu.scrollTop-=box.top-row.top;
      else if(row.bottom>box.bottom)menu.scrollTop+=row.bottom-box.bottom;
    });
    return ()=>cancelAnimationFrame(frame);
  },[open,active,listboxId]);

  return <div className={'ams-editable-select '+className}>
    <div className="ams-editable-select-control" data-ams-focus-owner="compound" ref={anchor} data-expanded={open} data-disabled={disabled}>
      <input
        id={id} ref={input} role="combobox" aria-label={label} aria-autocomplete="list"
        aria-expanded={open} aria-controls={open?listboxId:undefined}
        aria-activedescendant={open&&active>=0&&visible[active]?listboxId+'-option-'+active:undefined}
        aria-describedby={describedBy} autoComplete="off" disabled={disabled} value={value} placeholder={placeholder}
        onClick={()=>{if(!open)show();}}
        onChange={event=>{keyboardNavigation.current=false;onChange(event.target.value);setFilter(event.target.value);setActive(-1);setOpen(true);}}
        onBlur={close}
        onKeyDown={event=>{
          if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();move(event.key==='ArrowDown'?1:-1);}
          else if(event.key==='Enter'&&open){event.preventDefault();if(active>=0&&visible[active])select(visible[active]);else close();}
          else if(event.key==='Escape'&&open){event.preventDefault();event.stopPropagation();close();}
          else if(event.key==='Tab')close();
        }}
      />
      <button type="button" aria-label={(open?'Hide ':'Show ')+label.toLowerCase()+' options'} aria-controls={open?listboxId:undefined}
        aria-expanded={open} tabIndex={-1} disabled={disabled}
        onMouseDown={event=>event.preventDefault()}
        onClick={()=>{if(open)close();else{input.current?.focus({preventScroll:true});show();}}}
      ><ChevronDown size={16} aria-hidden="true" className={open?'rotate-180':''}/></button>
    </div>
    <DropdownPortal open={open} anchorRef={anchor} onClose={close} matchAnchorWidth stableGeometry maxMenuHeight={320}
      className="ams-popover-surface ams-stable-select-popover ams-editable-select-popover overflow-y-auto overscroll-contain p-1 custom-scrollbar font-sans text-xs">
      <div id={listboxId} role="listbox" aria-label={label+' suggestions'}>
        {visible.length===0?<div className="px-3 py-2.5 text-muted">No matching suggestions. You can enter a value manually.</div>:visible.map((option,index)=><button
          type="button" tabIndex={-1} role="option" key={option.value+'-'+index} id={listboxId+'-option-'+index}
          aria-selected={option.value===value} aria-disabled={option.disabled||undefined} disabled={option.disabled}
          data-selected={option.value===value} data-active={index===active}
          className="ams-dropdown-item w-full min-h-9 flex items-center justify-between gap-2 text-left text-muted hover:text-fg"
          onMouseDown={event=>event.preventDefault()} onMouseEnter={()=>{keyboardNavigation.current=false;if(!option.disabled)setActive(index);}} onClick={()=>select(option)}>
          <span className="min-w-0"><span className="block break-words">{option.label}</span>{option.description&&<small className="block text-muted">{option.description}</small>}</span>
          {option.value===value&&<Check size={14} aria-hidden="true" className="shrink-0"/>}
        </button>)}
      </div>
    </DropdownPortal>
  </div>;
};
