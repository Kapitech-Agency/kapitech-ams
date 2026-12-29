import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import {
  convertReportingPeriodValue,
  getCurrentReportingPeriodValue,
  getReportingPeriodRange,
  type ReportingPeriodMode
} from './reportingPeriods';

// The old global v1 key is intentionally not read or migrated. Each
// register/report starts with its own current period and All dates scope.
const STORAGE_PREFIX = 'kapitech_ams_component_period_v2:';
const storageKey = (scope: string) => STORAGE_PREFIX + encodeURIComponent(scope);

interface StoredReportingPeriod {
  mode: ReportingPeriodMode;
  value: string;
  enabled: boolean;
}

interface ReportingPeriodContextValue extends StoredReportingPeriod {
  setMode: (mode: ReportingPeriodMode) => void;
  setValue: (value: string) => void;
  clearFilter: () => void;
  matchesDate: (value: unknown) => boolean;
  matchesInterval: (startValue: unknown, endValue?: unknown, fallbackValue?: unknown) => boolean;
}

const ReportingPeriodContext = createContext<ReportingPeriodContextValue | null>(null);

const isMode = (value: unknown): value is ReportingPeriodMode =>
  value === 'month' || value === 'quarter' || value === 'year';

const dateOnly = (value: unknown): string => {
  if (typeof value !== 'string' && !(value instanceof Date)) return '';
  const raw = value instanceof Date ? value.toISOString() : value;
  const date = raw.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '';
};

const readInitialState = (scope: string): StoredReportingPeriod => {
  const defaultMode: ReportingPeriodMode = scope === 'finance:annual-summary' ? 'year' : 'month';
  const defaultValue = getCurrentReportingPeriodValue(defaultMode);
  try {
    const stored = window.localStorage.getItem(storageKey(scope));
    if (!stored) return { mode: defaultMode, value: defaultValue, enabled: false };
    const parsed = JSON.parse(stored) as Partial<StoredReportingPeriod>;
    if (!isMode(parsed.mode) || typeof parsed.value !== 'string' || !getReportingPeriodRange(parsed.value, parsed.mode)) {
      return { mode: defaultMode, value: defaultValue, enabled: false };
    }
    return { mode: parsed.mode, value: parsed.value, enabled: parsed.enabled === true };
  } catch {
    return { mode: defaultMode, value: defaultValue, enabled: false };
  }
};

export const ReportingPeriodProvider: React.FC<{ children: React.ReactNode; scope?: string }> = ({ children, scope = 'standalone' }) => {
  const [scopedStates, setScopedStates] = useState<Record<string, StoredReportingPeriod>>({});
  const state = useMemo(() => scopedStates[scope] ?? readInitialState(scope), [scopedStates, scope]);

  // Update only the source component. The active scope is resolved
  // synchronously on navigation, so a previous view cannot filter a new one.
  const updateScope = useCallback((update: (current: StoredReportingPeriod) => StoredReportingPeriod) => {
    setScopedStates((currentScopes) => {
      const current = currentScopes[scope] ?? readInitialState(scope);
      const next = update(current);
      if (next === current) return currentScopes;
      try { window.localStorage.setItem(storageKey(scope), JSON.stringify(next)); } catch {}
      return { ...currentScopes, [scope]: next };
    });
  }, [scope]);

  const setMode = useCallback((mode: ReportingPeriodMode) => {
    updateScope((current) => ({
      ...current,
      mode,
      value: convertReportingPeriodValue(current.value, current.mode, mode),
      enabled: true
    }));
  }, [updateScope]);

  const setValue = useCallback((value: string) => {
    updateScope((current) => {
      if (!getReportingPeriodRange(value, current.mode)) return current;
      return { ...current, value, enabled: true };
    });
  }, [updateScope]);

  const clearFilter = useCallback(() => {
    updateScope((current) => ({ ...current, enabled: false }));
  }, [updateScope]);

  const matchesDate = useCallback((value: unknown) => {
    if (!state.enabled) return true;
    const range = getReportingPeriodRange(state.value, state.mode);
    if (!range) return true;
    const date = dateOnly(value);
    // Preserve legacy/master records with no usable timestamp instead of silently hiding them.
    if (!date) return true;
    return date >= range.startDate && date <= range.endDate;
  }, [state.enabled, state.mode, state.value]);

  const matchesInterval = useCallback((startValue: unknown, endValue?: unknown, fallbackValue?: unknown) => {
    if (!state.enabled) return true;
    const range = getReportingPeriodRange(state.value, state.mode);
    if (!range) return true;
    const start = dateOnly(startValue);
    const end = dateOnly(endValue);
    if (!start && !end) return matchesDate(fallbackValue);
    const intervalStart = start || '0001-01-01';
    const intervalEnd = end || '9999-12-31';
    return intervalStart <= range.endDate && intervalEnd >= range.startDate;
  }, [matchesDate, state.enabled, state.mode, state.value]);

  const contextValue = useMemo(() => ({
    ...state,
    setMode,
    setValue,
    clearFilter,
    matchesDate,
    matchesInterval
  }), [state, setMode, setValue, clearFilter, matchesDate, matchesInterval]);

  return <ReportingPeriodContext.Provider value={contextValue}>{children}</ReportingPeriodContext.Provider>;
};

export const useReportingPeriod = (): ReportingPeriodContextValue => {
  const value = useContext(ReportingPeriodContext);
  if (!value) throw new Error('useReportingPeriod must be used inside ReportingPeriodProvider.');
  return value;
};
