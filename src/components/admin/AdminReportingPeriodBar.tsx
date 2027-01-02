import React, { useRef, useState, useId, useEffect } from 'react';
import { CalendarDays, ChevronDown, RotateCcw, X } from 'lucide-react';
import Button from '../ui/Button';
import { DropdownPortal } from '../ui/DropdownPortal';
import { CustomReportPeriodPicker } from '../ui/CustomReportPeriodPicker';
import { useReportingPeriod } from '../../lib/ReportingPeriodContext';
import { useLanguage } from '../../lib/LanguageContext';
import { formatReportingPeriodLabel, getCurrentReportingPeriodValue } from '../../lib/reportingPeriods';

/** Visible period control owned by a single register/report, never app chrome. */
export const AdminComponentPeriodControl: React.FC<{ scopeLabel: string; report?: boolean; yearOnly?: boolean; matchDesktopWidth?: boolean }> = ({ scopeLabel, report = false, yearOnly = false, matchDesktopWidth = false }) => {
  const { language } = useLanguage();
  const isId = language === 'id';
  const locale = isId ? 'id-ID' : 'en-US';
  const { mode, value, enabled, setMode, setValue, clearFilter } = useReportingPeriod();
  const [open, setOpen] = useState(false);
  const [desktop, setDesktop] = useState(() => matchDesktopWidth && typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(min-width: 1120px)').matches);
  useEffect(() => {
    if (!matchDesktopWidth || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(min-width: 1120px)');
    const sync = () => setDesktop(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, [matchDesktopWidth]);
  const matched = matchDesktopWidth && desktop;
  const anchorRef = useRef<HTMLButtonElement>(null);
  const popoverId = 'component-reporting-period-' + useId();
  const label = formatReportingPeriodLabel(value, mode, locale);
  const selectedLabel = mode === 'month'
    ? new Intl.DateTimeFormat(locale, { month: 'short', year: 'numeric' }).format(new Date(value + '-01T00:00:00'))
    : mode === 'quarter'
      ? (() => {
          const match = /^(\d{4})-Q([1-4])$/.exec(value);
          return match ? 'Q' + match[2] + ' ' + match[1] : value;
        })()
      : value;

  return (
    <div className={"ams-component-period-control relative shrink-0" + (matchDesktopWidth ? " ams-component-period-control--match-desktop" : "")} data-ams-slug="component-reporting-period-filter">
      <Button
        ref={anchorRef}
        type="button"
        variant="secondary"
        icon={<CalendarDays size={14} aria-hidden="true" />}
        onClick={() => setOpen((current) => !current)}
        aria-label={(isId ? 'Pilih periode: ' : 'Choose period: ') + scopeLabel}
        aria-expanded={open}
        aria-controls={popoverId}
        title={scopeLabel + ' · ' + (report || enabled ? label : (isId ? 'Semua tanggal' : 'All dates'))}
        className={[
          'h-auto min-h-11 gap-2 px-3 py-2 text-xs min-w-[124px] sm:justify-between',
          enabled ? 'border-line bg-panel-hover text-fg' : '',
          matchDesktopWidth ? 'ams-stable-period-trigger' : ''
        ].join(' ')}
        slug="component-reporting-period-trigger"
      >
        <span className="ams-v2-component-period-value"><span>{report || enabled ? selectedLabel : (isId ? 'Semua tanggal' : 'All dates')}</span><small>{scopeLabel}</small></span>
        {enabled && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-muted" aria-hidden="true" />}
        {matched && <ChevronDown size={14} aria-hidden="true" className="shrink-0 text-muted" />}
      </Button>

      <DropdownPortal open={open} anchorRef={anchorRef} onClose={() => setOpen(false)} align="right" allowNestedPopovers matchAnchorWidth={false} stableGeometry={matchDesktopWidth}
        className="ams-popover-surface ams-component-period-popover w-[min(360px,calc(100vw-24px))] px-3 py-4">
        <section
          id={popoverId}
          role="dialog"
          aria-label={isId ? 'Periode laporan' : 'Reporting period'}
          data-ams-slug="component-reporting-period-popover"
        >
          <div className="flex min-w-0 items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-xs font-semibold text-fg">{isId ? 'Periode laporan' : 'Reporting period'}</h2>
              <p className="mt-0.5 text-[11px] text-muted">
                {report || enabled ? label : (isId ? 'Semua tanggal' : 'All dates')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={isId ? 'Tutup periode laporan' : 'Close reporting period'}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-control text-muted transition-colors hover:bg-bg hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>

          <div className="mt-3">
            <CustomReportPeriodPicker
              mode={mode}
              value={value}
              onModeChange={setMode}
              onChange={setValue}
              locale={locale}
              compact
              stable={matchDesktopWidth}
              allowedModes={yearOnly ? ['year'] : undefined}
              slug="component-reporting-period-picker"
            />
          </div>

          <p className="mt-2 text-[10px] leading-4 text-muted">
            {isId
              ? 'Pilihan ini hanya berlaku pada komponen ini. Data tanpa tanggal yang valid tetap terlihat; periode komponen lain dan penutupan bulan Finance tidak berubah.'
              : 'This period applies only to this register or report. Undated records remain visible; other workspaces and monthly closing keep their own periods.'}
          </p>

          <div className="mt-3 flex items-center justify-between gap-2 border-t border-line pt-2">
            <Button
              type="button"
              variant="ghost"
              icon={<RotateCcw size={12} aria-hidden="true" />}
              className="h-9 min-h-9 px-3 text-xs"
              disabled={!report && !enabled}
              onClick={() => {
                if (report) setValue(getCurrentReportingPeriodValue(mode));
                clearFilter();
                setOpen(false);
              }}
              slug="component-reporting-period-clear"
            >
              {report ? (isId ? 'Periode saat ini' : 'Current period') : (isId ? 'Semua tanggal' : 'All dates')}
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setOpen(false)}
              className="h-9 min-h-9 px-3 text-xs"
            >
              {isId ? 'Selesai' : 'Done'}
            </Button>
          </div>
        </section>
      </DropdownPortal>
    </div>
  );
};

export default AdminComponentPeriodControl;
