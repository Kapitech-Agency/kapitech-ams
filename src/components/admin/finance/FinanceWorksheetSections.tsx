import React, { useState } from 'react';
import { DashboardFilterGroup } from '../DashboardControls';

type FinanceSection = {
  key: string;
  label: string;
  content: React.ReactNode;
};

/** Switch between working surfaces without discarding register search or pagination. */
export function FinanceWorksheetSections({
  label,
  sections,
  defaultSection,
  activeSection,
  hideTabs = false,
  controls,
  showLabel = !controls,
}: {
  label: string;
  sections: FinanceSection[];
  defaultSection?: string;
  activeSection?: string;
  hideTabs?: boolean;
  controls?: (active: string) => React.ReactNode;
  showLabel?: boolean;
}) {
  const [selected, setSelected] = useState(defaultSection ?? sections[0].key);
  const requested = activeSection ?? selected;
  const active = sections.some(section => section.key === requested) ? requested : sections[0].key;
  if (hideTabs) return <div className="min-w-0 space-y-4">{sections.find(section => section.key === active)?.content}</div>;
  return (
    <div className="min-w-0 space-y-4 ams-v2-finance-worksections">
      <div className="ams-v2-finance-worksections-bar flex min-w-0 flex-wrap items-center justify-between gap-3">
        {showLabel && <p className="text-xs font-semibold text-muted">{label}</p>}
        <DashboardFilterGroup
          ariaLabel={label}
          value={active}
          options={sections.map(section => ({ value: section.key, label: section.label }))}
          onChange={setSelected}
        />
        {controls && <div className="ams-finance-section-controls flex min-w-0 flex-wrap items-center justify-end gap-2">{controls(active)}</div>}
      </div>
      {sections.map(section => (
        <section
          key={section.key}
          aria-label={section.label}
          hidden={section.key !== active}
          className="min-w-0 space-y-4"
        >
          {section.content}
        </section>
      ))}
    </div>
  );
}
