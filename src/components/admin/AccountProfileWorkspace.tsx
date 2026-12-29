import React from 'react';
import UserAvatar from './UserAvatar';
import './AccountProfileWorkspace.css';

export const AccountProfileSummary: React.FC<{
  name: string;
  avatarUrl?: string | null;
  role?: string;
  children?: React.ReactNode;
}> = ({ name, avatarUrl, role, children }) => (
  <section className="ams-account-summary" aria-label="Account identity">
    <UserAvatar name={name} imageUrl={avatarUrl} size="lg" />
    <div className="ams-account-summary__identity">
      <h3 data-ams-drawer-keep-typography>{name || 'Your name'}</h3>
      {role && <p data-ams-drawer-keep-typography>{role}</p>}
      {children && <div className="ams-account-summary__actions">{children}</div>}
    </div>
  </section>
);

export const AccountProfileSection: React.FC<{
  title: string;
  description?: string;
  children: React.ReactNode;
  slug?: string;
}> = ({ title, description, children, slug }) => (
  <section className="ams-account-section" data-ams-slug={slug} aria-label={title}>
    <header className="ams-account-section__header">
      <h3 data-ams-drawer-keep-typography>{title}</h3>
      {description && <p data-ams-drawer-keep-typography>{description}</p>}
    </header>
    {children}
  </section>
);

export const AccountDataRows: React.FC<{
  rows: ReadonlyArray<{ label: string; value?: string | null }>;
}> = ({ rows }) => (
  <dl className="ams-account-data">
    {rows.map(({ label, value }) => (
      <div key={label} className="ams-account-data__row">
        <dt>{label}</dt>
        <dd>{value?.trim() || 'Not provided'}</dd>
      </div>
    ))}
  </dl>
);
