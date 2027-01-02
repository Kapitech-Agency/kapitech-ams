import {resolveMetricIndicatorTone,metricIndicatorClass,metricIndicatorColor,type MetricIndicatorTone} from '../../lib/metricIndicatorTone';
import type { KpiComparison } from '../../lib/kpiComparison';
import './OperationalWorkspace.css';
import './AdminModuleHeader.css';
import React, { useEffect, useId, useRef, useState } from 'react';
import { Search, ChevronLeft, ChevronRight, CheckCircle2, AlertCircle, AlertTriangle, HelpCircle, ArrowUpRight, X, TrendingUp, TrendingDown, Minus } from '../../lib/untitled-ui-icon-bridge';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { CustomSelect } from '../ui/CustomSelect';
import { cn } from '../../lib/cn';
import { getAdminSession, hasAdminPermission } from '../../lib/adminAuth';
import { canAccessAmsRoute, getAmsRole } from '../../lib/amsNavigationAccess';
import { fitWorkspaceTabs } from '../../lib/workspaceTabLayout';

import { Skeleton } from '../ui/Skeleton';
export { Skeleton } from '../ui/Skeleton';


export interface AdminPageShellProps {
  children: React.ReactNode;
  className?: string;
  featureSlug?: string;
}

export const AdminPageShell: React.FC<AdminPageShellProps> = ({
  children,
  className,
  featureSlug
}) => {
  return (
    <div
      data-ams-feature-slug={featureSlug}
      data-ams-slug={featureSlug}
      className={cn('ams-page-shell ams-ui-workspace min-h-full min-w-0', className)}
    >
      {children}
    </div>
  );
};

export interface AdminSectionTabItem {
  key: string;
  label: string;
  to: string;
  slug?: string;
  permission?: string;
  /** False when the target workspace is documented but does not have a functional destination yet. */
  available?: boolean;
}

export interface AdminWorkspaceNavigationValue {
  items: AdminSectionTabItem[];
  activeKey: string;
  moduleLabel?: string;
}

/** Supplies the current module's contextual navigation to its page shell. */
export const AdminWorkspaceNavigationContext = React.createContext<AdminWorkspaceNavigationValue | null>(null);

export interface AdminSectionTabsProps {
  items: AdminSectionTabItem[];
  activeKey: string;
  ariaLabel: string;
  className?: string;
  variant?: 'primary' | 'secondary';
  overflow?: 'wrap' | 'scroll';
}

function canRenderNavigationTab(item: AdminSectionTabItem): boolean {
  const session = getAdminSession();
  if (!session?.user) return !item.permission || hasAdminPermission(item.permission as Parameters<typeof hasAdminPermission>[0]);

  const target = new URL(item.to, 'https://ams.kapitech.local');
  const role = getAmsRole(session.user);
  const currentMfaSetup = session.user.mfaEnabled !== true
    && target.pathname === '/admin/settings'
    && target.searchParams.get('tab') === 'security';

  return currentMfaSetup || canAccessAmsRoute(role, target.pathname, target.search);
}

/** One shared page-level workspace navigation: visible destinations retain
 * their actual links. A measured More selector holds only overflow links. */
export const AdminWorkspaceTabs: React.FC<Omit<AdminSectionTabsProps, 'variant'>> = ({
  items, activeKey, ariaLabel, className, overflow: overflowMode = 'wrap'
}) => {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const measurementRef = React.useRef<HTMLDivElement | null>(null);
  const scrollRef = React.useRef<HTMLElement | null>(null);
  const scrollable = overflowMode === 'scroll';
  const [visibleIndexes, setVisibleIndexes] = React.useState<number[] | null>(null);
  const navigate = useNavigate();
  const allowed = items.filter(canRenderNavigationTab);
  const signature = allowed.map(item => item.key + ':' + item.label + ':' + item.available).join('|');
  React.useLayoutEffect(() => {
    const container = containerRef.current;
    const measurement = measurementRef.current;
    if (scrollable || !container || !measurement) return;
    const update = () => {
      const widths = Array.from(measurement.children as HTMLCollectionOf<HTMLElement>, child => Math.ceil(child.getBoundingClientRect().width));
      const measuredGap = Number.parseFloat(window.getComputedStyle(measurement).columnGap);
      const next = fitWorkspaceTabs(widths, container.clientWidth - 4, allowed.findIndex(item => item.key === activeKey), 88, Number.isFinite(measuredGap) ? measuredGap : 6);
      setVisibleIndexes(previous => previous?.length === next.length && previous.every((value, index) => value === next[index]) ? previous : next);
    };
    update();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    observer?.observe(container);
    observer?.observe(measurement);
    for (const child of Array.from(measurement.children as HTMLCollectionOf<HTMLElement>)) observer?.observe(child);
    window.addEventListener('resize', update);
    return () => { observer?.disconnect(); window.removeEventListener('resize', update); };
  }, [signature, activeKey, scrollable]);
  React.useLayoutEffect(() => {
    const nav = scrollRef.current;
    if (!scrollable || !nav) return;
    const active = nav.querySelector<HTMLElement>('[aria-current="page"]');
    if (!active) return;
    const alignActive = () => {
      const outer = nav.getBoundingClientRect(), inner = active.getBoundingClientRect();
      if(inner.left < outer.left + 2) nav.scrollLeft += inner.left - outer.left - 4;
      else if(inner.right > outer.right - 2) nav.scrollLeft += inner.right - outer.right + 4;
    };
    alignActive();
    const frame = requestAnimationFrame(alignActive);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(alignActive);
    observer?.observe(nav);
    observer?.observe(active);
    let alive = true;
    void document.fonts?.ready.then(() => { if (alive) alignActive(); });
    return () => { alive = false; cancelAnimationFrame(frame); observer?.disconnect(); };
  }, [scrollable, activeKey, signature]);

  if (allowed.length <= 1) return null; // no redundant single-destination tab
  const visible = scrollable || visibleIndexes === null ? allowed : allowed.filter((_, index) => visibleIndexes.includes(index));
  const overflow = allowed.filter(item => !visible.some(candidate => candidate.key === item.key));
  const activeInOverflow = overflow.some(item => item.key === activeKey);
  return (
    <div ref={containerRef} className={cn('ams-workspace-navigation min-w-0', className)} data-ams-slug="workspace-navigation">
      {!scrollable && <div ref={measurementRef} className="ams-workspace-tab-measure" aria-hidden="true" inert>
        {allowed.map(item => <span key={item.key} className="ams-workspace-tab">{item.label}</span>)}
      </div>}
      <nav ref={scrollRef} className={cn("ams-workspace-tabs",scrollable&&"ams-workspace-tabs--scroll ams-topnav-scroll")} aria-label={ariaLabel}>
        {visible.map(item => item.available === false ? (
          <span key={item.key} className="ams-workspace-tab" aria-disabled="true"
            aria-label={item.label + ' (not available yet)'} title="This workspace is not available yet."
            data-ams-slug={item.slug ?? item.key} data-ams-navigation-status="target-only">{item.label}</span>
        ) : (
          <Link key={item.key} className="ams-workspace-tab" to={item.to}
            aria-current={activeKey === item.key ? 'page' : undefined}
            data-ams-slug={item.slug ?? item.key}>{item.label}</Link>
        ))}
        {overflow.length > 0 && <CustomSelect
          key={overflow.map(item => item.key).join(':')}
          slug="compact-workspace-navigation"
          size="sm"
          className={activeInOverflow ? 'ams-workspace-overflow ams-workspace-overflow--current' : 'ams-workspace-overflow'}
          triggerClassName="ams-workspace-more-trigger"
          value={activeInOverflow ? activeKey : ''}
          placeholder="More"
          aria-label={ariaLabel + ' — ' + (activeInOverflow ? 'current: ' + (overflow.find(item => item.key === activeKey)?.label || 'Workspace') : 'More workspaces')}
          options={overflow.map(item => ({value:item.key,label:item.available === false ? item.label + ' (not available)' : item.label,disabled:item.available === false}))}
          onChange={key => {
            const destination = overflow.find(item => item.key === key && item.available !== false);
            if (destination) navigate(destination.to);
          }}
        />}
      </nav>
    </div>
  );
};

export const AdminSectionTabs: React.FC<AdminSectionTabsProps> = ({
  items,
  activeKey,
  ariaLabel,
  className,
  overflow = 'wrap'
}) => {
  const navigate = useNavigate();
  const allowed = items.filter(canRenderNavigationTab);
  const scrollRef = React.useRef<HTMLElement>(null);
  const scrollable = overflow === 'scroll';
  const mobileCompact = !scrollable && allowed.length > 4;
  React.useLayoutEffect(() => {
    const nav = scrollRef.current;
    if (!scrollable || !nav) return;
    const active = nav.querySelector<HTMLElement>('[aria-current="page"]');
    if (!active) return;
    const outer = nav.getBoundingClientRect();
    const inner = active.getBoundingClientRect();
    // Reveal the selected worksheet horizontally without scrolling the page.
    if (inner.left < outer.left + 2) nav.scrollLeft += inner.left - outer.left - 4;
    else if (inner.right > outer.right - 2) nav.scrollLeft += inner.right - outer.right + 4;
  }, [scrollable, activeKey]);
  return (
  <>
  {mobileCompact && <div className="ams-mobile-worksheet-select min-[600px]:hidden">
    <CustomSelect aria-label={ariaLabel} value={activeKey} onChange={key => { const item = allowed.find(entry => entry.key === key && entry.available !== false); if (item) navigate(item.to); }}
      options={allowed.map(item => ({value:item.key,label:item.label,disabled:item.available === false}))} placeholder="Choose workspace" triggerClassName="w-full min-h-11" />
  </div>}
  <nav
    ref={scrollRef}
    aria-label={ariaLabel}
    className={cn('ams-section-tabs flex max-w-full min-w-0 flex-wrap items-center gap-1 ams-topnav-scroll', scrollable && 'ams-section-tabs--scroll', mobileCompact && 'ams-mobile-worksheet-tabs', className)} data-ams-tab-level="worksheet"
  >
    {allowed.map((item) => {
      const active = item.available !== false && activeKey === item.key;
      if (item.available === false) {
        return (
          <span
            key={item.key}
            aria-disabled="true"
            aria-label={item.label + " (not available yet)"}
            title="This workspace is documented but not available yet."
            data-ams-slug={item.slug ?? item.key}
            data-ams-navigation-status="target-only"
            className="ams-worksheet-tab"
          >
            {item.label}
          </span>
        );
      }
      return (
        <Link
          key={item.key}
          to={item.to}
          aria-current={active ? 'page' : undefined}
          data-ams-slug={item.slug ?? item.key}
          className="ams-worksheet-tab"
        >
          {item.label}
        </Link>
      );
    })}
  </nav>
  </>
  );
};

export type AdminModuleNoticeTone = 'success' | 'danger' | 'warning' | 'info';

export interface AdminModuleNoticeProps {
  tone: AdminModuleNoticeTone;
  children: React.ReactNode;
  onDismiss?: () => void;
  className?: string;
  slug?: string;
}

export const AdminModuleNotice: React.FC<AdminModuleNoticeProps> = ({
  tone,
  children,
  onDismiss,
  className,
  slug
}) => {
  const toneStyles = {
    success: { Icon: CheckCircle2, classes: 'border-success/25 bg-success/10 text-success' },
    danger: { Icon: AlertCircle, classes: 'border-danger/25 bg-danger/10 text-danger' },
    warning: { Icon: AlertTriangle, classes: 'border-warning/25 bg-warning/10 text-warning' },
    info: { Icon: HelpCircle, classes: 'border-info/25 bg-info/10 text-info' },
  } as const;
  const { Icon, classes } = toneStyles[tone];

  return (
    <div
      data-ams-slug={slug}
      className={cn('ams-module-notice flex min-w-0 items-start gap-2.5 rounded-control border px-3 py-2.5 text-xs leading-5', classes, className)}
      role={tone === 'danger' ? 'alert' : 'status'}
      aria-live={tone === 'danger' ? 'assertive' : 'polite'}
    >
      <Icon size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1 text-fg">{children}</div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-control text-muted transition-colors hover:bg-panel hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          aria-label="Dismiss notification"
        >
          <X size={13} />
        </button>
      )}
    </div>
  );
};

export interface AdminStatusBadgeProps {
  slug?: string;
  tone?: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
  icon?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export const AdminStatusBadge: React.FC<AdminStatusBadgeProps> = ({
  tone = 'neutral',
  icon,
  children,
  className,
  slug
}) => {
  const toneClasses = {
    success: 'border-success/20 bg-success/10 text-success',
    warning: 'border-warning/20 bg-warning/10 text-warning',
    danger: 'border-danger/20 bg-danger/10 text-danger',
    info: 'border-info/20 bg-info/10 text-info',
    neutral: 'border-line bg-bg text-muted'
  } as const;

  return (
    <span
      data-ams-slug={slug}
      data-ams-badge-tone={tone}
      className={cn(
        'inline-flex min-h-6 items-center gap-1.5 rounded-badge border px-2 py-1 text-[11px] font-semibold',
        toneClasses[tone],
        className
      )}
    >
      {icon}
      {children}
    </span>
  );
};

/** Shared contextual breadcrumb labels for workspace and worksheet headers. */
export const AdminWorkspaceBreadcrumb: React.FC<{items: readonly string[]}> = ({ items }) => (
  <span className="ams-workspace-breadcrumb inline-flex min-w-0 flex-wrap items-center gap-1" role="group" aria-label={items.join(" › ")}>
    {items.map((label, index) => <React.Fragment key={index}>
      {index > 0 && <ChevronRight size={12} className="shrink-0" aria-hidden="true" />}
      <span>{label}</span>
    </React.Fragment>)}
  </span>
);

export interface AdminModuleHeaderProps {
  /** Approved Overview geometry; use for every new or redesigned workspace. */
  variant?: 'workspace';
  title: React.ReactNode;
  description?: React.ReactNode;
  eyebrow?: React.ReactNode;
  icon?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
  slug?: string;
}

export const AdminModuleHeader: React.FC<AdminModuleHeaderProps> = ({
  variant = 'workspace',
  title,
  description,
  eyebrow,
  icon,
  actions,
  className,
  slug
}) => {
  const navigation = React.useContext(AdminWorkspaceNavigationContext);
  const header = (
  <header data-ams-feature-slug={slug} data-ams-slug={slug || (typeof title === 'string' ? 'header-' + title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') : undefined)} className={cn(
    'ams-page-header mb-6 flex flex-col gap-3 border-b border-line pb-4 sm:flex-row sm:items-center sm:justify-between',
    variant === 'workspace' && 'ams-module-header--workspace',
    className, navigation && navigation.items.length > 1 && 'mb-0'
  )}>
    <div className="min-w-0">
      {(eyebrow || (navigation && typeof title === 'string')) && <div className="ams-module-breadcrumb mb-1 flex items-center gap-2 text-xs font-medium text-muted">{eyebrow || <span>{navigation?.moduleLabel === title ? 'Kapitech Agency' : navigation?.moduleLabel || 'Workspace'} <span aria-hidden="true">›</span> {title}</span>}</div>}
      <h1 className={cn(
        'min-w-0 text-xl font-semibold leading-7 tracking-[-0.01em] text-fg',
        icon ? 'flex items-center gap-2.5' : 'block'
      )}>
        {icon && <span className="shrink-0 text-accent-text">{icon}</span>}
        <span className="min-w-0 break-words [overflow-wrap:anywhere]">{title}</span>
      </h1>
      {description && (
        <p className="ams-module-header-description mt-1 min-w-0 text-xs leading-5 text-muted" title={typeof description === 'string' ? description : undefined}>
          {description}
        </p>
      )}
    </div>
    <div data-ams-page-header-utilities className="ams-page-header-utilities" />
    {actions && (
      <div className="ams-page-module-actions flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto sm:justify-end">
        {actions}
      </div>
    )}
  </header>
  );
  if (!navigation || navigation.items.length <= 1) return header;
  return <div className="ams-workspace-navigation-group flex min-w-0 flex-col">
    {header}
    <AdminWorkspaceTabs ariaLabel="Module navigation" activeKey={navigation.activeKey} items={navigation.items} />
  </div>;
};

export interface AdminMetric {
  id?: string;
  slug?: string;
  label: React.ReactNode;
  value: React.ReactNode;
  context?: React.ReactNode;
  change?: React.ReactNode;
  changeToneClassName?: string;
  sparkline?: number[];
  sparklineLabel?: string;
  comparison?: KpiComparison | null;
  comparisonNote?: {text:string;label:string};
  icon?: React.ReactNode;
  toneClassName?: string;
  sourceLabel?: React.ReactNode;
  href?: string;
  linkLabel?: string;
}

export interface AdminMetricStripProps {
  metrics: AdminMetric[];
  slug?: string;
  className?: string;
  itemClassName?: string;
}

const normalizeMetricSeries = (values: number[]) => {
  return values.length>=2&&values.every(Number.isFinite)?values:[];
};

const buildSparklinePath = (values: number[], width: number, height: number, pad: number) => {
  const series = normalizeMetricSeries(values);
  if(series.length<2)return {path:'',points:[]};
  const min = Math.min(...series);
  const max = Math.max(...series);
  const range = Math.max(1, max - min);
  const points = series.map((value, index) => ({
    x: pad + (series.length <= 1 ? (width - pad * 2) / 2 : (index / (series.length - 1)) * (width - pad * 2)),
    y: max === min ? (max===0?height-pad:height/2) : height - pad - ((value - min) / range) * (height - pad * 2),
  }));

  if (points.length === 1) return { path: `M ${points[0].x} ${points[0].y}`, points };

  const slopes = points.slice(0, -1).map((point, index) => {
    const next = points[index + 1];
    return (next.y - point.y) / Math.max(1, next.x - point.x);
  });

  const tangents = points.map((_, index) => {
    if (index === 0) return slopes[0];
    if (index === points.length - 1) return slopes[slopes.length - 1];

    const previousSlope = slopes[index - 1];
    const nextSlope = slopes[index];

    if (previousSlope === 0 || nextSlope === 0 || Math.sign(previousSlope) !== Math.sign(nextSlope)) return 0;
    return (previousSlope + nextSlope) / 2;
  });

  const path = points.slice(0, -1).reduce((result, point, index) => {
    const next = points[index + 1];
    const dx = (next.x - point.x) / 3;
    const cp1 = { x: point.x + dx, y: point.y + tangents[index] * dx };
    const cp2 = { x: next.x - dx, y: next.y - tangents[index + 1] * dx };
    return `${result} C ${cp1.x.toFixed(2)} ${cp1.y.toFixed(2)}, ${cp2.x.toFixed(2)} ${cp2.y.toFixed(2)}, ${next.x.toFixed(2)} ${next.y.toFixed(2)}`;
  }, `M ${points[0].x} ${points[0].y}`);

  return { path, points };
};

export const MetricSparkline: React.FC<{ values?: number[]; label: React.ReactNode; toneClassName?: string; periodLabel?:string }> = ({ values = [], label, toneClassName,periodLabel }) => {
  const series = normalizeMetricSeries(values);
  const gradientId = `metric-fill-${useId().replace(/:/g, '')}`;
  const chartRef=useRef<SVGSVGElement>(null);
  const [width,setWidth]=useState(200);
  const [height,setHeight]=useState(44);
  useEffect(()=>{
    const chart=chartRef.current;if(!chart)return;
    const measure=()=>{const rect=chart.getBoundingClientRect();if(rect.width>12&&rect.height>12){setWidth(rect.width);setHeight(rect.height);}};
    measure();if(typeof ResizeObserver==='undefined')return;
    const observer=new ResizeObserver(measure);observer.observe(chart);return()=>observer.disconnect();
  },[]);
  const pad = 4;
  const { path, points } = buildSparklinePath(series, width, height, pad);
  if(points.length<2)return null;
  const baseline = height - pad;
  const areaPath = `${path} L ${points[points.length - 1].x} ${baseline} L ${points[0].x} ${baseline} Z`;
  const indicatorTone=resolveMetricIndicatorTone(label,toneClassName);
  const color=metricIndicatorColor[indicatorTone];

  return (
    <svg ref={chartRef} viewBox={`0 0 ${width} ${height}`} className="ams-kpi-sparkline" data-ams-indicator-tone={indicatorTone} preserveAspectRatio="none" role="img" aria-label={`${String(label)} recorded trend${periodLabel?' · '+periodLabel:''}`}>
      <title>{String(label)+": "+series.map(n=>n.toLocaleString("en-US")).join(", ")+" ("+(periodLabel || "recorded series")+")"}</title>
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.18" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <line x1={pad} x2={width - pad} y1={baseline} y2={baseline} stroke="var(--line)" strokeWidth="1" opacity="0.8" vectorEffect="non-scaling-stroke" />
      <path d={areaPath} fill={`url(#${gradientId})`} />
      <path d={path} fill="none" stroke={color} strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      <circle cx={points[points.length - 1].x} cy={points[points.length - 1].y} r="2.75" fill="var(--panel)" stroke={color} strokeWidth="1.75" vectorEffect="non-scaling-stroke" />
    </svg>
  );
};

export const MetricMiniChart: React.FC<{values?:number[];label:React.ReactNode;toneClassName?:string;periodLabel?:string;comparison?:KpiComparison|null;comparisonNote?:{text:string;label:string}}> = ({values,label,toneClassName,periodLabel,comparison,comparisonNote}) => {
  const series=normalizeMetricSeries(values || []);
  return <div className="ams-kpi-mini-chart">
    {(comparison||comparisonNote)&&<div className="ams-kpi-chart-indicator">
      {comparison?<KpiComparisonLabel value={comparison} embedded/>:<div className="ams-kpi-comparison ams-kpi-comparison--embedded" data-ams-kpi-comparison="context"><span className="ams-kpi-comparison-badge text-info" data-tone="info" title={comparisonNote!.label}>{comparisonNote!.text}</span><small>{comparisonNote!.label}</small></div>}
    </div>}
    {series.length>=2 ? <><MetricSparkline values={series} label={label} toneClassName={toneClassName} periodLabel={periodLabel}/><div className="ams-kpi-chart-caption"><span>{periodLabel || 'Recorded series'}</span></div></>
    : <><div className="ams-kpi-chart-unavailable" role="img" aria-label="No dated trend data"><svg viewBox="0 0 100 44" preserveAspectRatio="none" aria-hidden="true"><path d="M0 12H100 M0 26H100 M0 40H100" stroke="var(--line)" strokeWidth="1" strokeDasharray="2 4" vectorEffect="non-scaling-stroke" fill="none"/></svg></div><div className="ams-kpi-chart-caption"><span>Trend unavailable</span></div></>}
  </div>;
};

export const KpiComparisonLabel: React.FC<{value?:KpiComparison|null;embedded?:boolean}> = ({value,embedded=false}) => {
 const tone=value?.direction==='flat'?'muted':value?.tone==='success'?'success':value?.tone==='warning'?'warning':'info';
 const TrendIcon=value?.direction==='up'?TrendingUp:value?.direction==='down'?TrendingDown:Minus;
 return <div className={'ams-kpi-comparison'+(embedded?' ams-kpi-comparison--embedded':'')} data-ams-kpi-comparison={value?.direction||'unavailable'}>
  {value?<><span className={'ams-kpi-comparison-badge text-'+tone} data-tone={tone} title={value.label}><TrendIcon className="ams-kpi-trend-icon" size={14} aria-hidden="true"/>{value.text}</span><small>{value.label}</small></>:<span className="ams-kpi-comparison-badge text-info" data-tone="info" title="A comparable historical source is not currently available">Comparison unavailable</span>}
 </div>;
};

/** Always expose an honest, colored indicator. A missing comparison is never a
 * percentage change, up/down arrow, or invented historical baseline. */
export const KpiCardIndicator:React.FC<{comparison?:KpiComparison|null;comparisonNote?:{text:string;label:string};series?:number[];value?:React.ReactNode;indicatorTone:MetricIndicatorTone;change?:React.ReactNode;changeToneClassName?:string;context?:React.ReactNode}>=({comparison,comparisonNote,series,value,indicatorTone,change,changeToneClassName,context})=>{
  if(comparison)return <div className="ams-kpi-chart-indicator" data-ams-kpi-indicator="comparison"><KpiComparisonLabel value={comparison} embedded/></div>;
  const validSeries=Array.isArray(series)&&series.length>=2&&series.every(Number.isFinite);
  const unavailable=value===null||value===undefined||(typeof value==='number'&&!Number.isFinite(value))||(typeof value==='string'&&/^(?:-|–|—|n\/a|unavailable|not available)$/i.test(value.trim()));
  const explicitChange=change!==undefined&&change!==null&&change!=='';
  const unavailableChange=typeof change==='string'&&/^(?:unavailable|loading records)$/i.test(change);
  const display=explicitChange?change:comparisonNote?.text??(unavailable?'Data unavailable':validSeries?'Recorded trend':'Current snapshot');
  const basis=explicitChange?context:comparisonNote?.label??(unavailable?'Source not confirmed':context??(validSeries?'No prior-period comparison':'No dated trend available'));
  const tone:MetricIndicatorTone=unavailable||unavailableChange?'warning':explicitChange&&changeToneClassName&&changeToneClassName!=='text-muted'?resolveMetricIndicatorTone('',changeToneClassName):comparisonNote?'info':indicatorTone;
  return <div className="ams-kpi-chart-indicator" data-ams-kpi-indicator={explicitChange?'status':comparisonNote?'context':unavailable?'unavailable':validSeries?'recorded':'snapshot'}><div className="ams-kpi-comparison ams-kpi-comparison--embedded" data-ams-kpi-comparison="context"><span className={cn('ams-kpi-comparison-badge',metricIndicatorClass[tone])} data-tone={tone}><span className="ams-kpi-indicator-dot" aria-hidden="true"/>{display}</span>{basis&&<small>{basis}</small>}</div></div>;
};
export const AdminMetricCard: React.FC<AdminMetric & { className?: string; valueLayout?: 'inline' | 'stacked' }> = ({
  label, value, context, change, changeToneClassName = 'text-muted', sparkline, sparklineLabel, comparison, comparisonNote, icon, toneClassName = 'text-fg', slug, id, sourceLabel, linkLabel, className, valueLayout = 'inline'
}) => {
  const indicatorTone=resolveMetricIndicatorTone(label,toneClassName);
  const chartVariant=Array.isArray(sparkline)&&sparkline.length>=2&&sparkline.every(Number.isFinite);
  return <article data-ams-kpi-variant={chartVariant?'chart-01':'icon-01'} title={typeof context==='string'?context:undefined} data-ams-indicator-tone={indicatorTone} data-ams-slug={slug || (id ? 'metric-' + String(id).replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase() : undefined)} className={cn('ams-dashboard-card ams-taskly-metric-card rounded-card border border-line bg-panel p-4 transition-colors hover:bg-panel-hover', className)}>
    <div className="ams-taskly-metric-heading flex items-center gap-2">
      {icon && !chartVariant && <span className={cn('ams-taskly-metric-icon flex h-7 w-7 shrink-0 items-center justify-center rounded-control', metricIndicatorClass[indicatorTone])}>{icon}</span>}
      <div className="min-w-0 flex-1"><span className="block whitespace-normal text-xs font-medium leading-4 text-muted">{label}</span></div>
      {linkLabel && <ArrowUpRight size={14} aria-hidden="true" className="shrink-0 text-muted"/>}
    </div>
    <div className={cn('ams-kpi-card-body', (typeof value==='string'&&value.length>6)||valueLayout==='stacked'?'is-wide-value':undefined)}>
      <div className={cn('ams-kpi-card-value flex min-w-0 gap-4', valueLayout === 'stacked' ? 'flex-col items-start' : 'items-end justify-between flex-wrap')}>
        <div className={cn('ams-v2-metric-value min-w-0 text-2xl font-semibold leading-8 tracking-[-0.02em] tabular-nums', 'max-w-full break-words', toneClassName.includes('text-danger') ? toneClassName : 'text-fg')}>{value}</div>
      </div>
      <div className="ams-kpi-card-summary">
        <KpiCardIndicator comparison={comparison} comparisonNote={comparisonNote} series={sparkline} value={value} indicatorTone={indicatorTone} change={change} changeToneClassName={changeToneClassName} context={context}/>
        {((comparison && change !== undefined) || ((comparison||comparisonNote) && context !== undefined)) && (
          <div className={cn("ams-taskly-metric-detail flex min-w-0 flex-wrap items-center gap-2",chartVariant&&"sr-only")}>
            {comparison && change !== undefined && <span className={cn('shrink-0 text-[11px] font-medium tabular-nums', changeToneClassName)}>{change}</span>}
            {context !== undefined && <span className="ams-metric-context min-w-0 break-words text-[11px] leading-4 text-muted">{context}</span>}
          </div>
        )}
      </div>
      {chartVariant?<MetricMiniChart values={sparkline} label={label} toneClassName={metricIndicatorClass[indicatorTone]} periodLabel={sparklineLabel}/>:<div className="sr-only" role="status">Trend unavailable. No dated series.</div>}
    </div>
    {sourceLabel !== undefined && <p className="mt-2 text-[10px] leading-4 text-muted">Source: {sourceLabel}</p>}
    {linkLabel && linkLabel !== 'Open details' && <p className="mt-2 text-[11px] font-medium text-muted">{linkLabel}</p>}
  </article>;
};

const getAdminMetricStripGridClassName = (metricCount: number): string => {
  if (metricCount <= 1) return 'grid-cols-1';
  if (metricCount === 2) return 'grid-cols-1 min-[600px]:grid-cols-2';
  if (metricCount === 3) return 'grid-cols-1 min-[600px]:grid-cols-2 min-[900px]:grid-cols-3';
  return 'grid-cols-1 min-[600px]:grid-cols-2 min-[900px]:grid-cols-3 min-[1100px]:grid-cols-4';
};

export const AdminMetricStrip: React.FC<AdminMetricStripProps> = ({ metrics, className, itemClassName, slug }) => (
  <div data-ams-feature-slug={slug} data-ams-slug={slug} className={cn('grid gap-3', getAdminMetricStripGridClassName(metrics.length), className)}>
    {metrics.map((metric) => {
      const { href, linkLabel, ...cardMetric } = metric;
      const key = metric.id || String(metric.label);
      if (!href) return <AdminMetricCard key={key} {...cardMetric} className={itemClassName} />;
      return (
        <NavLink
          key={key}
          to={href}
          aria-label={linkLabel || 'Open ' + String(metric.label)}
          className="block h-full min-w-0 rounded-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <AdminMetricCard {...cardMetric} linkLabel={linkLabel || 'Open details'} className={cn(itemClassName, 'h-full')} />
        </NavLink>
      );
    })}
  </div>
);

export interface AdminFilterBarProps {
  slug?: string;
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
  searchLabel?: string;
  searchClassName?: string;
  children?: React.ReactNode;
  actions?: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
}

export const AdminFilterBar: React.FC<AdminFilterBarProps> = ({
  searchValue,
  onSearchChange,
  searchPlaceholder,
  searchLabel = 'Search',
  searchClassName,
  children,
  actions,
  footer,
  className,
  slug
}) => (
  <section data-ams-slug={slug} className={cn(
    'ams-filter-bar rounded-card border border-line bg-panel p-4',
    className
  )}>
    <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
      <div className="ams-legacy-filter-fields flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        {onSearchChange && (
          <label className={cn('ams-legacy-filter-search relative min-w-0 flex-1', searchClassName)}>
            <span className="sr-only">{searchLabel}</span>
            <Search
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2 text-muted"
            />
            <input
              value={searchValue || ''}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder={searchPlaceholder}
              aria-label={searchLabel}
              className="h-9 min-h-9 w-full rounded-control border border-line bg-bg pl-9 pr-3 text-xs text-fg outline-none placeholder:text-muted focus:border-accent"
            />
          </label>
        )}
        {children}
      </div>
      {actions && (
        <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
          {actions}
        </div>
      )}
    </div>
    {footer && (
      <div className="mt-3 border-t border-line pt-3">
        {footer}
      </div>
    )}
  </section>
);

export interface AdminPanelProps {
  title?: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  slug?: string;
  featureSlug?: string;
  ariaLabel?: string;
  headerDivider?: boolean;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({
  title,
  description,
  actions,
  children,
  className,
  bodyClassName,
  slug,
  featureSlug,
  ariaLabel,
  headerDivider = true
}) => (
  <section data-ams-feature-slug={featureSlug} aria-label={ariaLabel} data-ams-slug={slug} className={cn('ams-shared-panel rounded-card border border-line bg-panel', className)}>
    {(title || description || actions) && (
      <div className={cn('ams-admin-panel-header flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-start sm:justify-between sm:px-5', headerDivider ? 'border-b border-line' : '')}>
        <div className="min-w-0">
          {title && <h2 className="text-sm font-semibold text-fg">{title}</h2>}
          {description && <p className="mt-1 text-xs leading-5 text-muted">{description}</p>}
        </div>
        {actions && <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:shrink-0 sm:flex-wrap sm:items-center">{actions}</div>}
      </div>
    )}
    <div className={cn('min-w-0', bodyClassName)}>{children}</div>
  </section>
);


export interface AdminDataTableShellProps {
  children: React.ReactNode;
  className?: string;
  slug?: string;
  embedded?: boolean;
}

/** Shared outer surface for a data table and its pagination footer. */
export const AdminDataTableShell: React.FC<AdminDataTableShellProps> = ({
  children,
  className,
  slug,
  embedded = false
}) => (
  <section
    data-ams-feature-slug={slug}
    data-ams-slug={slug}
    className={cn('ams-data-table-shell overflow-hidden rounded-card border border-line bg-panel', embedded && 'ams-data-table-shell--embedded', className)}
  >
    {children}
  </section>
);

/** Loading representation for a responsive register. Desktop uses the same
 * table surface as the settled register; narrow viewports use a list. All
 * placeholders are decorative, never sample records or interactive rows. */
export const AdminRegisterLoading: React.FC<{label: string; columns: string[]; rows?: number; embedded?: boolean}> = ({label, columns, rows = 4, embedded = false}) => (
  <AdminDataTableShell embedded={embedded}>
    <div role="status" aria-label={label} aria-busy="true">
      <span className="sr-only">{label}</span>
      <div className="hidden min-[1280px]:block" aria-hidden="true">
        <table className="ams-data-table w-full table-fixed text-left">
          <thead><tr className="border-b border-line text-muted">
            {columns.map((column,index)=><th key={index} className="px-4 py-3 text-xs font-medium">{column}</th>)}
          </tr></thead>
          <tbody className="divide-y divide-line">
            {Array.from({length:rows},(_,row)=><tr key={row} className="h-16">
              {columns.map((_,column)=><td key={column} className="px-4 py-3"><Skeleton className={column===0?'h-4 w-4/5':'h-3 w-3/5'}/>{column===0&&<Skeleton className="mt-2 h-3 w-3/5"/>}</td>)}
            </tr>)}
          </tbody>
        </table>
      </div>
      <div className="grid gap-3 p-3 min-[1280px]:hidden sm:p-4" aria-hidden="true">
        {Array.from({length:rows},(_,row)=><div key={row} className="min-w-0 rounded-control border border-line p-4"><Skeleton className="h-4 w-3/5"/><Skeleton className="mt-3 h-3 w-full"/><Skeleton className="mt-2 h-3 w-2/3"/></div>)}
      </div>
    </div>
  </AdminDataTableShell>
);

export interface AdminTablePaginationProps {
  total: number;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  itemLabel?: string;
  pageSizeOptions?: number[];
  slug?: string;
  secondaryLabel?: React.ReactNode;
  pageSizeAriaLabel?: string;
  showTopDivider?: boolean;
  fitPageSizeMenuWidth?: boolean;
  stablePageSizeMenu?: boolean;
}

export const AdminTablePagination: React.FC<AdminTablePaginationProps> = ({
  total,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  itemLabel = 'records',
  pageSizeOptions = [10, 25, 50],
  slug,
  secondaryLabel,
  pageSizeAriaLabel = 'Rows per page',
  showTopDivider = true,
  fitPageSizeMenuWidth = true,
  stablePageSizeMenu = true
}) => {
  const normalizedPageSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(Math.max(0, total) / normalizedPageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const canChoosePageSize = pageSizeOptions.length > 1 && total > Math.min(...pageSizeOptions);
  const hasMultiplePages = totalPages > 1;
  const first = total > 0 ? (safePage - 1) * normalizedPageSize + 1 : 0;
  const last = Math.min(safePage * normalizedPageSize, total);

  const pageItems: Array<number | 'ellipsis'> = (() => {
    if (totalPages <= 5) return Array.from({ length: totalPages }, (_, index) => index + 1);
    if (safePage <= 3) return [1, 2, 3, 4, 'ellipsis', totalPages];
    if (safePage >= totalPages - 2) return [1, 'ellipsis', totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
    return [1, 'ellipsis', safePage - 1, safePage, safePage + 1, 'ellipsis', totalPages];
  })();

  const handlePageSizeChange = (value: string) => {
    const nextSize = Number(value);
    if (!Number.isFinite(nextSize) || nextSize <= 0) return;
    onPageSizeChange(nextSize);
    onPageChange(1);
  };

  if (total <= 0) return null;
  return (
    <nav
      aria-label="Table pagination"
      data-ams-slug={slug}
      className={cn('ams-table-pagination bg-transparent px-4 py-3 sm:px-5', showTopDivider ? 'border-t border-line' : '')}
    >
      <div className="ams-pagination-layout flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-[11px] leading-4 text-muted">
            {total > 0 ? (
              <>
                Showing <span className="font-semibold tabular-nums text-fg">{first}</span>
                {' '}to{' '}
                <span className="font-semibold tabular-nums text-fg">{last}</span>
                {' '}of{' '}
                <span className="font-semibold tabular-nums text-fg">{total}</span>
                {' '}{itemLabel}
              </>
            ) : (
              <>No {itemLabel}</>
            )}
          </p>
          {secondaryLabel && <div className="mt-1 text-[10px] leading-4 text-muted">{secondaryLabel}</div>}
        </div>

        {(canChoosePageSize || hasMultiplePages) && <div className="ams-pagination-controls flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-end sm:gap-4">
          {canChoosePageSize && <div className="ams-pagination-page-size flex items-center justify-between gap-2 sm:justify-start">
            <span className="shrink-0 text-[11px] text-muted">Rows per page</span>
            <CustomSelect
              value={String(normalizedPageSize)}
              onChange={handlePageSizeChange}
              options={pageSizeOptions.map((value) => ({ value: String(value), label: String(value) }))}
              size="xs"
              aria-label={pageSizeAriaLabel}
              fitMenuWidth={fitPageSizeMenuWidth}
              stable={stablePageSizeMenu}
              className={stablePageSizeMenu ? "ams-stable-page-size-select" : undefined}
              menuClassName={stablePageSizeMenu ? "ams-stable-page-size-popover" : undefined}
              triggerClassName={fitPageSizeMenuWidth ? "shrink-0 h-9 min-h-9" : "w-[76px] shrink-0 h-9 min-h-9"}
            />
          </div>}

          {hasMultiplePages && <div className="ams-page-button-group flex min-w-0 items-center" role="group" aria-label="Page navigation">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => onPageChange(Math.max(1, safePage - 1))}
              className="ams-page-button ams-page-button--direction"
              aria-label="Previous page"
              data-ams-slug={slug ? slug + '-prev' : undefined}
            >
              <ChevronLeft size={14} />
              <span className="hidden sm:inline">Previous</span>
            </button>

            <span className="ams-pagination-mobile-status" aria-live="polite">Page {safePage} of {totalPages}</span>
            {pageItems.map((item, index) =>
              item === 'ellipsis' ? (
                <span
                  key={'ellipsis-' + index}
                  className="ams-page-ellipsis"
                  aria-hidden="true"
                >
                  …
                </span>
              ) : (
                <button
                  key={item}
                  type="button"
                  aria-current={safePage === item ? 'page' : undefined}
                  onClick={() => onPageChange(item)}
                  className="ams-page-button ams-page-button--number"
                  data-ams-page-number={item} data-ams-slug={slug ? slug + '-page-' + item : undefined}
                >
                  {item}
                </button>
              )
            )}

            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => onPageChange(Math.min(totalPages, safePage + 1))}
              className="ams-page-button ams-page-button--direction"
              aria-label="Next page"
              data-ams-slug={slug ? slug + '-next' : undefined}
            >
              <span className="hidden sm:inline">Next</span>
              <ChevronRight size={14} />
            </button>
          </div>}
        </div>}
      </div>
    </nav>
  );
};

export default AdminModuleHeader;
