import React, { useState, useRef, useEffect, useId } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { DropdownPortal } from './DropdownPortal';

export interface SelectOption {
  value: string;
  label: string;
  icon?: React.ReactNode;
  badge?: string;
  badgeColor?: string;
  description?: string;
  disabled?: boolean;
}

interface CustomSelectProps {
  id?: string;
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  triggerClassName?: string;
  menuClassName?: string;
  align?: 'left' | 'right';
  size?: 'xs' | 'sm' | 'md';
  disabled?: boolean;
  prefixIcon?: React.ReactNode;
  fitMenuWidth?: boolean;
  stable?: boolean;
  /** Position and focus within a drawer instead of a document-root portal. */
  withinDrawer?: boolean;
  slug?: string;
  'aria-label'?: string;
}

export const CustomSelect: React.FC<CustomSelectProps> = ({
  id,
  options,
  value,
  onChange,
  placeholder = 'Select option...',
  className = '',
  triggerClassName = '',
  menuClassName = '',
  align = 'left',
  size = 'sm',
  disabled = false,
  prefixIcon,
  fitMenuWidth = !/(?:^|\s)(?:[\w-]+:)*w-(?:full|\[|\d+|screen|auto|max|min)/.test(className+' '+triggerClassName),
  stable = true,
  withinDrawer = false,
  slug,
  'aria-label': ariaLabel
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const keyboardNavigation = useRef(false);
  const listboxId = useId();

  const selectedOption = options.find((opt) => opt.value === value);
  const selectedIndex = Math.max(0, options.findIndex((opt) => opt.value === value));
  const nextEnabledIndex = (startIndex: number, delta: 1 | -1): number => {
    if (!options.length) return 0;
    for (let offset = 1; offset <= options.length; offset += 1) {
      const candidate = ((startIndex + delta * offset) % options.length + options.length) % options.length;
      if (!options[candidate].disabled) return candidate;
    }
    return startIndex;
  };
  const firstEnabledIndex = options.findIndex((option) => !option.disabled);
  const lastEnabledIndex = (() => {
    for (let index = options.length - 1; index >= 0; index -= 1) {
      if (!options[index].disabled) return index;
    }
    return -1;
  })();

  useEffect(() => setActiveIndex(selectedIndex), [selectedIndex]);
  // Keep an active keyboard option visible by scrolling only its own menu.
  useEffect(() => {
    if (!stable || !isOpen || !keyboardNavigation.current) return;
    const frame = requestAnimationFrame(() => {
      const option = document.getElementById(`${listboxId}-option-${activeIndex}`);
      const menu = option?.closest<HTMLElement>('.ams-stable-select-popover');
      if (!option || !menu) return;
      const row = option.getBoundingClientRect();
      const box = menu.getBoundingClientRect();
      if (row.top < box.top) menu.scrollTop -= box.top - row.top;
      else if (row.bottom > box.bottom) menu.scrollTop += row.bottom - box.bottom;
    });
    return () => cancelAnimationFrame(frame);
  }, [stable, isOpen, activeIndex, listboxId]);

  const sizeClasses = {
    xs: 'h-8 min-h-8 px-2.5 text-[11px] gap-2 rounded-control',
    sm: 'h-10 sm:h-9 px-3 text-[13px] gap-2.5 rounded-control',
    md: 'h-10 px-3.5 text-[13px] gap-3 rounded-control'
  };

  return (
    <div data-ams-slug={slug} className={`relative inline-block text-left ${className} ${fitMenuWidth ? 'ams-dashboard-fit-select' : ''} ${stable ? 'ams-stable-select' : ''}`}>
      {fitMenuWidth ? <span aria-hidden="true" className="ams-dashboard-select-sizer" style={{paddingInline:size==='xs'?28:size==='md'?36:32}}>{[{label:placeholder==='Select option...'?'':placeholder},...options].map((option,index)=><span key={index} style={{paddingInlineStart:(prefixIcon?24:0)+('icon' in option&&option.icon?24:0),paddingInlineEnd:'badge' in option&&option.badge?16:0}}>{option.label}{'badge' in option&&option.badge?<> {option.badge}</>:null}</span>)}</span> : null}
      <button
        id={id}
        type="button"
        disabled={disabled}
        onClick={() => { if (!disabled) { keyboardNavigation.current = true; setIsOpen(open => !open); } }}
        onKeyDown={(e) => {
          if (disabled) return;
          keyboardNavigation.current = true;

          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            const delta = e.key === 'ArrowDown' ? 1 : -1;
            setActiveIndex(nextEnabledIndex(activeIndex, delta as 1 | -1));
            setIsOpen(true);
          } else if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            if (isOpen && options[activeIndex] && !options[activeIndex].disabled) {
              onChange(options[activeIndex].value);
              setIsOpen(false);
            } else {
              setIsOpen(true);
            }
          } else if (e.key === 'Home' || e.key === 'End') {
            e.preventDefault();
            const edgeIndex = e.key === 'Home' ? firstEnabledIndex : lastEnabledIndex;
            if (edgeIndex >= 0) setActiveIndex(edgeIndex);
            setIsOpen(true);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            setIsOpen(false);
          } else if (e.key === 'Tab') {
            setIsOpen(false);
          }
        }}
        ref={triggerRef}
        role="combobox"
        aria-label={ariaLabel || selectedOption?.label || placeholder}
        aria-haspopup="listbox"
        data-ams-focus-control="field"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listboxId : undefined}
        aria-activedescendant={isOpen && options[activeIndex] ? `${listboxId}-option-${activeIndex}` : undefined}
        aria-disabled={disabled || undefined}
        className={`flex w-full items-center justify-between font-sans transition-colors duration-150 border select-none    ${
          sizeClasses[size]
        } ${
          isOpen
            ? 'bg-panel border-muted text-fg'
            : 'bg-panel hover:bg-panel-hover border-line hover:border-muted text-fg'
        } ${
          disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
        } ${triggerClassName}`}
      >
        <div className="flex items-center gap-2 min-w-0 pr-2">
          {prefixIcon && <span className="text-muted shrink-0">{prefixIcon}</span>}
          {selectedOption?.icon && <span className="shrink-0">{selectedOption.icon}</span>}
          <span className="truncate font-medium" title={selectedOption?.label||placeholder}>
            {selectedOption ? selectedOption.label : placeholder}
          </span>
          {selectedOption?.badge && (
            <span
              className={`px-1.5 py-0.5 rounded-badge text-[10px] font-semibold shrink-0 ${
                selectedOption.badgeColor || 'bg-panel text-muted border border-line'
              }`}
            >
              {selectedOption.badge}
            </span>
          )}
        </div>

        <ChevronDown
          size={size === 'xs' ? 14 : 16}
          className={`text-muted shrink-0 transition-transform duration-150 ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      <DropdownPortal
        open={isOpen}
        anchorRef={triggerRef}
        onClose={() => setIsOpen(false)}
        align={align}
        matchAnchorWidth={fitMenuWidth || stable}
        stableGeometry={stable}
        withinDrawer={withinDrawer}
        maxMenuHeight={stable ? 320 : undefined}
        className={`ams-popover-surface w-max min-w-[140px] sm:min-w-[180px] max-w-[calc(100vw-16px)] max-h-[min(320px,calc(100dvh-16px))] overflow-y-auto overscroll-contain p-1 custom-scrollbar font-sans text-xs ${menuClassName} ${fitMenuWidth ? 'ams-dashboard-matched-popover' : ''} ${stable ? 'ams-stable-select-popover' : ''}`}
      >
        <div id={listboxId} role="listbox" aria-label={placeholder}>
          {options.length === 0 ? (
            <div className="px-3 py-2.5 text-muted">No options available</div>
          ) : (
            options.map((option, index) => {
              const isSelected = option.value === value;
              const isActive = index === activeIndex && !option.disabled;

              return (
                <button
                  key={option.value}
                  id={`${listboxId}-option-${index}`}
                  type="button"
                  disabled={option.disabled}
                  aria-disabled={option.disabled || undefined}
                  onMouseEnter={() => { keyboardNavigation.current = false; if (!option.disabled) setActiveIndex(index); }}
                  onClick={() => {
                    if (option.disabled) return;
                    onChange(option.value);
                    setActiveIndex(index);
                    setIsOpen(false);
                    if (stable) triggerRef.current?.focus({ preventScroll: true });
                    else triggerRef.current?.focus();
                  }}
                  role="option"
                  tabIndex={-1}
                  aria-selected={isSelected}
                  data-selected={isSelected}
                  data-active={isActive}
                  className={`ams-dropdown-item w-max min-w-full flex items-center justify-between min-h-10 sm:min-h-9 text-left transition-colors  group ${
                    option.disabled
                      ? 'cursor-not-allowed opacity-50 text-muted'
                      : isSelected
                        ? 'bg-panel-hover text-fg font-semibold'
                        : isActive
                          ? 'text-fg bg-panel-hover'
                          : 'text-muted hover:text-fg hover:bg-panel-hover'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0 pr-2">
                    {option.icon && (
                      <span className={isSelected ? 'text-fg' : 'text-muted group-hover:text-fg'}>
                        {option.icon}
                      </span>
                    )}
                    <div className="min-w-0">
                      <div className="ams-select-option-label whitespace-nowrap font-medium" title={option.label}>{option.label}</div>
                      {option.description && (
                        <div className="text-[10px] truncate text-muted">{option.description}</div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {option.badge && (
                      <span
                        className={`px-1.5 py-0.5 rounded-badge text-[9px] font-semibold ${
                          isSelected
                            ? 'bg-bg text-fg border border-line'
                            : option.badgeColor || 'bg-panel text-muted border border-line'
                        }`}
                      >
                        {option.badge}
                      </span>
                    )}
                    {isSelected && <Check size={14} className="text-fg shrink-0" />}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </DropdownPortal>
    </div>
  );
};

export default CustomSelect;
