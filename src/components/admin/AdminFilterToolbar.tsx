import React, { useId, useState } from 'react';
import { Filter, Search, X } from '../../lib/untitled-ui-icon-bridge';
import { DashboardControl } from './DashboardControls';
import { cn } from '../../lib/cn';
import './AdminFilterToolbar.css';

export interface AdminFilterToolbarProps {
  slug?: string;
  className?: string;
  ariaLabel?: string;
  searchValue: string;
  onSearchChange: (value: string) => void;
  searchLabel: string;
  searchPlaceholder?: string;
  activeFilterCount: number;
  onReset: () => void;
  resetDisabled?: boolean;
  actions?: React.ReactNode;
  actionsSlug?: string;
  columns?: 3 | 4;
  compactFields?: boolean;
  children?: React.ReactNode;
}

/** Inbox disclosure pattern: search stays visible; filtering state belongs to the caller. */
export const AdminFilterToolbar: React.FC<AdminFilterToolbarProps> = (p) => {
  const [open, setOpen] = useState(false);
  const filterCount = React.Children.toArray(p.children).filter(child => typeof child !== 'boolean').length;
  const hasFilters = filterCount > 0;
  const panelId = 'ams-filters-' + useId();
  const controlsRef = React.useRef<HTMLDivElement>(null);
  // Match the group to the *rendered* widths of its controls, not the
  // unreliable intrinsic width of nested select sizing grids. The row
  // can shrink the search first and wrap the entire group when necessary.
  React.useLayoutEffect(() => {
    const group = controlsRef.current;
    if (!group) return;
    const measure = () => {
      const controls = Array.from(group.children).filter((child): child is HTMLElement =>
        child instanceof HTMLElement && child.getBoundingClientRect().width > 0);
      const gap = Number.parseFloat(getComputedStyle(group).columnGap) || 0;
      const width = Math.ceil(controls.reduce((sum, child) =>
        sum + child.getBoundingClientRect().width, 0) + Math.max(0, controls.length - 1) * gap);
      if (width > 0 && group.style.getPropertyValue('--ams-toolbar-controls-width') !== width + 'px') {
        group.style.setProperty('--ams-toolbar-controls-width', width + 'px');
      }
    };
    measure();
    const frame = requestAnimationFrame(measure);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(group);
    if (group.parentElement) observer?.observe(group.parentElement);
    for (const child of Array.from(group.children)) if (child instanceof Element) observer?.observe(child);
    let active = true;
    void document.fonts?.ready.then(() => { if (active) measure(); });
    return () => { active = false; cancelAnimationFrame(frame); observer?.disconnect(); };
  });
  const closeFilters=()=>{setOpen(false);requestAnimationFrame(()=>controlsRef.current?.querySelector<HTMLButtonElement>('[aria-controls="'+panelId+'"]')?.focus());};
  return <section className={cn('ams-filter-toolbar', p.className)} aria-label={p.ariaLabel || 'Search and filters'} data-ams-feature-slug={p.slug} data-ams-slug={p.slug}>
    <div className="ams-filter-toolbar-row">
      <label className="ams-filter-toolbar-search" data-ams-focus-owner="compound">
        <Search size={16} aria-hidden="true" /><span className="sr-only">{p.searchLabel}</span>
        <input aria-label={p.searchLabel} value={p.searchValue} onChange={event => p.onSearchChange(event.target.value)} placeholder={p.searchPlaceholder} />
        {p.searchValue && <button type="button" onClick={() => p.onSearchChange('')} aria-label={'Clear ' + p.searchLabel.toLowerCase()}><X size={14} /></button>}
      </label>
      {(hasFilters || p.actions) && <div ref={controlsRef} className="ams-filter-toolbar-controls" data-ams-feature-slug={p.actionsSlug}>
        {hasFilters && <DashboardControl variant="filter" active={open || p.activeFilterCount > 0} ariaPressed={open} ariaExpanded={open} ariaControls={panelId} onClick={() => setOpen(value => !value)} icon={<Filter size={16} />} count={p.activeFilterCount || undefined}>Filters</DashboardControl>}
        {p.actions}
      </div>}
    </div>
    {hasFilters && open && <div id={panelId} className={cn("ams-filter-toolbar-panel", p.compactFields && "ams-filter-toolbar-panel--compact")} role="region" aria-label="Filter options" onKeyDown={event=>{if(event.key==='Escape'&&!event.defaultPrevented){event.preventDefault();closeFilters();}}}>
      <div className={cn('ams-filter-toolbar-fields', filterCount === 1 && 'ams-filter-toolbar-fields--one', filterCount === 2 && 'ams-filter-toolbar-fields--two', filterCount >= 4 && p.columns === 4 && 'ams-filter-toolbar-fields--four')}>{p.children}</div>
      <div className="ams-filter-toolbar-footer"><DashboardControl variant={p.compactFields ? "action" : "quiet"} icon={<X size={14} />} onClick={p.onReset} disabled={p.resetDisabled ?? (!p.activeFilterCount && !p.searchValue)}>Reset filters</DashboardControl><DashboardControl variant="action" onClick={closeFilters}>Done</DashboardControl></div>
    </div>}
    {hasFilters && p.activeFilterCount > 0 && !open && <div className="ams-filter-toolbar-applied" aria-live="polite"><span className="ams-filter-toolbar-applied-count"><Filter size={12} aria-hidden="true" />{p.activeFilterCount} {p.activeFilterCount === 1 ? 'filter' : 'filters'} applied</span><button type="button" onClick={p.onReset}>Clear filters</button></div>}
  </section>;
};

/** Visible label and select/control stay together across responsive grid changes. */
export const AdminFilterField: React.FC<{label: string; children: React.ReactNode}> = ({label, children}) => <div className="ams-filter-toolbar-field"><span>{label}</span>{children}</div>;
