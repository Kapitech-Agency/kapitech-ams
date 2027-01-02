import {ShieldCheck} from '../../lib/untitled-ui-icon-bridge';
import {InfoDisclosureSummary} from '../ui/InfoDisclosureSummary';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Briefcase,
  Building2,
  CalendarDays,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Mail,
  LogOut,
  Moon,
  Phone,
  Settings,
  Sun,
  UserRound,
} from '../../lib/untitled-ui-icon-bridge';
import Button from '../ui/Button';
import { Modal } from '../ui/Modal';
import { Drawer } from '../ui/Drawer';
import { AccountProfileSummary, AccountProfileSection, AccountDataRows } from './AccountProfileWorkspace';
import UserAvatar from './UserAvatar';

export interface PublicProfileData {
  id?: string;
  name: string;
  role?: string;
  division?: string;
  contextLabel?: string;
  username?: string;
  companyEmail?: string;
  personalEmail?: string;
  phone?: string;
  additionalPhone?: string;
  bio?: string;
  avatarUrl?: string | null;
  lastActive?: string;
  status?: 'active' | 'away' | 'offline';
}

interface ProfileIdentityProps {
  profile: PublicProfileData;
  size?: 'sm' | 'md' | 'lg';
  compact?: boolean;
  /** Render a selected identity's modal without an additional visible trigger. */
  detachedPreview?: boolean;
  onPreviewDismiss?: () => void;
  className?: string;
  showRole?: boolean;
  onEdit?: () => void;
  onSessions?: () => void;
  onLogout?: () => void;
  directOpen?: boolean;
  actionMenu?: boolean;
  menuPlacement?: 'below' | 'above';
  secondaryLabel?: string;
  showMenuChevron?: boolean;
  theme?: 'light' | 'dark';
  onToggleTheme?: () => void;
  slug?: string;
}

const statusClass: Record<NonNullable<PublicProfileData['status']>, string> = {
  active: 'border-success/20 bg-success/10 text-success',
  away: 'border-warning/20 bg-warning/10 text-warning',
  offline: 'border-line bg-bg text-muted',
};

const statusLabel: Record<NonNullable<PublicProfileData['status']>, string> = {
  active: 'Active',
  away: 'Away',
  offline: 'Offline',
};

const formatLastActive = (value?: string) => {
  if (!value) return '';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const getProfileCompleteness = (profile: PublicProfileData) => {
  const fields = [
    Boolean(profile.name.trim()),
    Boolean(profile.avatarUrl),
    Boolean(profile.role),
    Boolean(profile.division),
    Boolean(profile.companyEmail),
    Boolean(profile.bio?.trim())
  ];
  return Math.round(fields.filter(Boolean).length / fields.length * 100);
};

const copyProfileValue = async (value: string) => {
  if (!value) return false;
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
};

export const ProfileIdentity: React.FC<ProfileIdentityProps> = ({
  profile,
  size = 'md',
  compact = false,
  detachedPreview = false,
  onPreviewDismiss,
  className,
  showRole = true,
  onEdit,
  onSessions,
  onLogout,
  directOpen = false,
  actionMenu = false,
  menuPlacement = 'below',
  secondaryLabel,
  showMenuChevron = false,
  theme,
  onToggleTheme,
  slug = 'profile',
}) => {
  const [quickOpen, setQuickOpen] = useState(detachedPreview);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const [fullOpen, setFullOpen] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const status = profile.status;
  const hasContact = Boolean(
    profile.companyEmail || profile.personalEmail || profile.phone || profile.additionalPhone
  );
  const formattedLastActive = formatLastActive(profile.lastActive);
  const completeness = useMemo(() => getProfileCompleteness(profile), [profile]);

  const handleCopy = async (key: string, value: string) => {
    if (!(await copyProfileValue(value))) return;
    setCopied(key);
    window.setTimeout(() => setCopied(current => current === key ? null : current), 1400);
  };

  const openFullProfile = () => {
    setMenuOpen(false);
    setQuickOpen(false);
    setFullOpen(true);
  };

  const handleProfileClick = () => {
    if (actionMenu) {
      setMenuOpen((open) => !open);
      return;
    }
    if (directOpen) {
      setFullOpen(true);
      return;
    }
    setQuickOpen(true);
  };

  const closeAll = () => {
    setMenuOpen(false);
    setQuickOpen(false);
    setFullOpen(false);
    onPreviewDismiss?.();
  };

  const closeActionMenu = () => {
    setMenuOpen(false);
    triggerRef.current?.focus({ preventScroll: true });
  };

  useEffect(() => {
    if (!menuOpen) return;
    const getItems = (): HTMLButtonElement[] => {
      const container: HTMLDivElement | null = menuRef.current;
      return container ? Array.from(container.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')) : [];
    };
    const focusItem = (item?: HTMLButtonElement) => {
      if (!item) return;
      item.focus({ preventScroll: true });
      const menu = menuRef.current?.querySelector<HTMLElement>('[role="menu"]');
      if (!menu) return;
      const bounds = menu.getBoundingClientRect();
      const row = item.getBoundingClientRect();
      if (row.top < bounds.top) menu.scrollTop -= bounds.top - row.top;
      else if (row.bottom > bounds.bottom) menu.scrollTop += row.bottom - bounds.bottom;
    };
    const focusFrame = window.requestAnimationFrame(() => focusItem(getItems()[0]));
    const handlePointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const handleFocusIn = (event: FocusEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!menuRef.current?.contains(document.activeElement)) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        setMenuOpen(false);
        triggerRef.current?.focus({ preventScroll: true });
        return;
      }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      const items = getItems();
      if (!items.length) return;
      event.preventDefault();
      const index = items.indexOf(document.activeElement as HTMLButtonElement);
      if (event.key === 'Home') focusItem(items[0]);
      else if (event.key === 'End') focusItem(items[items.length - 1]);
      else if (event.key === 'ArrowDown') focusItem(items[(index + 1 + items.length) % items.length]);
      else focusItem(items[index <= 0 ? items.length - 1 : index - 1]);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('focusin', handleFocusIn);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('focusin', handleFocusIn);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  return (
    <div ref={menuRef} className="relative inline-flex">
      {!detachedPreview && <button
        ref={triggerRef}
        type="button"
        data-ams-feature-slug={slug}
        data-ams-slug={slug}
        onClick={handleProfileClick}
        onKeyDown={event => {
          if (actionMenu && (event.key === 'ArrowDown' || event.key === 'ArrowUp') && !menuOpen) {
            event.preventDefault();
            setMenuOpen(true);
          }
        }}
        className={[
          'group/profile inline-flex min-w-0 items-center text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
          compact
            ? 'rounded-full'
            : 'gap-2 rounded-control px-1.5 py-1 hover:bg-panel-hover',
          className || '',
        ].join(' ')}
        aria-haspopup={actionMenu ? 'menu' : 'dialog'}
        aria-expanded={actionMenu ? menuOpen : undefined}
        aria-controls={actionMenu ? slug + '-action-menu' : undefined}
        aria-label={actionMenu ? 'Open profile menu for ' + profile.name : 'Open profile for ' + profile.name}
        title={compact ? profile.name : undefined}
      >
        <UserAvatar
          name={profile.name}
          imageUrl={profile.avatarUrl}
          size={size}
          online={status === 'active'}
        />
        {!compact && (
          <span className="ams-profile-identity-label min-w-0 flex-1">
            <span className="block truncate text-xs font-medium text-fg" title={profile.name}>
              {profile.name}
            </span>
            {showRole && (secondaryLabel || profile.role) && (
              <span className="mt-0.5 block truncate text-[10px] text-muted" title={profile.role}>{secondaryLabel || profile.role}</span>
            )}
          </span>
        )}
        {actionMenu && showMenuChevron && <ChevronDown size={15} className={`ams-profile-menu-chevron shrink-0 text-muted ${menuOpen ? 'rotate-180' : ''}`} aria-hidden="true"/>}
      </button>}

      {actionMenu && menuOpen && (
        <div
          id={slug + '-action-menu'}
          role="menu"
          aria-label="Profile actions"
          data-ams-feature-slug={slug + '-action-menu'}
          className={'absolute z-[70] overflow-hidden rounded-card border border-line bg-panel ' + (menuPlacement === 'above' ? 'bottom-full left-0 mb-2 w-full ams-sidebar-profile-menu' : 'right-0 top-full mt-2 w-56 ams-account-menu-mobile')}
        >
          {compact && (
            <div className="ams-account-menu-identity">
              <UserAvatar name={profile.name} imageUrl={profile.avatarUrl} size="sm" />
              <div className="min-w-0">
                <p>{profile.name}</p>
                <span>{profile.role || 'AMS user'}</span>
              </div>
            </div>
          )}
          <button
            type="button"
            role="menuitem"
            onClick={() => { closeActionMenu(); setFullOpen(true); }}
            className="ams-account-menu-item"
          >
            <UserRound size={16} aria-hidden="true" />
            <span>My profile</span>
          </button>
          {onEdit && <button type="button" role="menuitem" onClick={() => { closeActionMenu(); onEdit(); }}
            className="ams-account-menu-item">
            <Settings size={16} aria-hidden="true" />
            <span>Edit profile</span>
          </button>}
          {onSessions && <button type="button" role="menuitem" onClick={() => { closeActionMenu(); onSessions(); }} className="ams-account-menu-item"><ShieldCheck size={16} aria-hidden="true"/><span>Active sessions</span></button>}
          {onToggleTheme && <button type="button" role="menuitem" onClick={() => { closeActionMenu(); onToggleTheme(); }}
            className="ams-account-menu-item">
            {theme === 'dark' ? <Sun size={16} aria-hidden="true"/> : <Moon size={16} aria-hidden="true"/>}
            <span>{theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}</span>
          </button>}
          {onLogout && (
            <>
              <div role="separator" className="ams-account-menu-divider" />
              <button
                type="button"
                role="menuitem"
                onClick={() => { closeActionMenu(); onLogout(); }}
                className="ams-account-menu-item ams-account-menu-item--signout"
              >
                <LogOut size={16} aria-hidden="true" />
                <span>Sign out</span>
              </button>
            </>
          )}
        </div>
      )}

      <Modal
        open={quickOpen}
        onClose={closeAll}
        size="sm"
        slug={slug + '-quick-view'}
        title="Profile"
        description="Quick profile overview."
        footer={(
          <>
            <Button type="button" variant="secondary" onClick={closeAll}>
              Close
            </Button>
            <Button
              type="button"
              variant="primary"
              icon={<ExternalLink size={14} />}
              onClick={openFullProfile}
            >
              View full profile
            </Button>
          </>
        )}
      >
        <div className="space-y-3" data-ams-feature-slug={slug + '-quick-view'}>
          <section className="rounded-card border border-line bg-bg p-4" data-ams-slug={slug + '-quick-identity'}>
            <div className="flex items-start gap-3">
              <UserAvatar
                name={profile.name}
                imageUrl={profile.avatarUrl}
                size="lg"
                online={status === 'active'}
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="min-w-0 truncate text-sm font-semibold text-fg">{profile.name}</h3>
                  {status && (
                    <span className={"rounded-badge border px-1.5 py-0.5 text-[9px] font-semibold " + (status ? statusClass[status] : "")}>
                      {statusLabel[status]}
                    </span>
                  )}
                </div>
                {profile.role && <p className="mt-1 text-xs text-muted">{profile.role}</p>}
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {profile.division && (
                    <span className="inline-flex items-center gap-1.5 rounded-badge border border-line bg-panel px-2 py-1 text-[10px] text-muted">
                      <Building2 size={11} />
                      {profile.division}
                    </span>
                  )}
                  {profile.contextLabel && (
                    <span className="inline-flex items-center gap-1.5 rounded-badge border border-line bg-panel px-2 py-1 text-[10px] text-muted">
                      {profile.contextLabel}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </section>

          <section className="rounded-card border border-line bg-panel p-3.5" data-ams-slug={slug + '-quick-completeness'}>
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">Profile completeness</div>
                <div className="mt-1 text-xs font-medium text-fg">{completeness}% ready</div>
              </div>
              <span className="text-[10px] text-muted">{completeness === 100 ? 'Complete' : 'Review profile details'}</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line">
              <div className="h-full rounded-full bg-accent" style={{ width: completeness + '%' }} />
            </div>
          </section>

          {(profile.companyEmail || profile.phone || profile.bio) && (
            <div className="grid gap-2.5 sm:grid-cols-2">
              {profile.companyEmail && (
                <div className="rounded-control border border-line bg-bg p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-[0.08em] text-muted">
                      <Mail size={11} />
                      Email
                    </div>
                    <button type="button" data-ams-slug={slug + '-quick-copy-email'} className="flex h-7 w-7 items-center justify-center rounded-control border border-line bg-panel text-muted hover:text-fg" aria-label="Copy company email" onClick={() => void handleCopy('quick-email', profile.companyEmail || '')}>
                      {copied === 'quick-email' ? <Check size={12} className="text-success" /> : <Copy size={12} />}
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="mt-1 break-all text-xs font-medium text-fg">{profile.companyEmail}</div>
                    <button type="button" data-ams-slug={slug + '-public-copy-email'} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-control border border-line bg-bg text-muted hover:text-fg" aria-label="Copy company email" onClick={() => void handleCopy('public-email', profile.companyEmail || '')}>
                      {copied === 'public-email' ? <Check size={12} className="text-success" /> : <Copy size={12} />}
                    </button>
                  </div>
                </div>
              )}
              {profile.phone && (
                <div className="rounded-control border border-line bg-bg p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-[0.08em] text-muted">
                      <Phone size={11} />
                      Phone
                    </div>
                    <button type="button" data-ams-slug={slug + '-quick-copy-phone'} className="flex h-7 w-7 items-center justify-center rounded-control border border-line bg-panel text-muted hover:text-fg" aria-label="Copy phone" onClick={() => void handleCopy('quick-phone', profile.phone || '')}>
                      {copied === 'quick-phone' ? <Check size={12} className="text-success" /> : <Copy size={12} />}
                    </button>
                  </div>
                  <div className="mt-1 text-xs font-medium text-fg">{profile.phone}</div>
                </div>
              )}
              {profile.bio && (
                <div className="rounded-card border border-line bg-bg p-3.5 sm:col-span-2">
                  <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                    <UserRound size={12} />
                    About
                  </div>
                  <p className="mt-2 text-xs leading-5 text-muted line-clamp-3">{profile.bio}</p>
                </div>
              )}
            </div>
          )}
        </div>
      </Modal>

      <Drawer
        open={fullOpen}
        onClose={closeAll}
        size="xl"
        slug={slug + '-public'}
        title={actionMenu ? 'My profile' : 'Public profile'}
        description={actionMenu ? 'Review your identity and account information.' : 'Complete profile information available within your current AMS visibility scope.'}
        footer={(
          <>
            <Button type="button" variant="secondary" slug={slug + '-public-close'} onClick={closeAll}>
              Close
            </Button>
            {onEdit && (
              <Button
                type="button"
                variant="primary"
                slug={slug + '-public-edit'}
                onClick={() => {
                  closeAll();
                  onEdit();
                }}
              >
                Edit profile
              </Button>
            )}
            {onLogout && !actionMenu && (
              <Button
                type="button"
                variant="destructive"
                slug={slug + '-public-logout'}
                icon={<LogOut size={14} />}
                onClick={() => {
                  closeAll();
                  onLogout();
                }}
              >
                Sign out
              </Button>
            )}
          </>
        )}
      >
        {actionMenu ? (
          <div className="ams-account-workspace" data-ams-feature-slug={slug + '-account-profile'}>
            <AccountProfileSummary name={profile.name} avatarUrl={profile.avatarUrl} role={profile.role} />
            <AccountProfileSection title="Work account" description="Identity and contact information administered by Kapitech.">
              <AccountDataRows rows={[
                { label: 'Username', value: profile.username },
                { label: 'Division', value: profile.division },
                { label: 'Company email', value: profile.companyEmail },
                { label: 'Primary phone', value: profile.phone },
                { label: 'Last sign-in', value: formattedLastActive },
              ]} />
              {profile.id && <details className="ams-account-identifier"><InfoDisclosureSummary compact>Account identifier</InfoDisclosureSummary><p>{profile.id}</p></details>}
            </AccountProfileSection>
            <AccountProfileSection title="Personal details" description="Optional information you can manage through Edit profile.">
              {profile.personalEmail || profile.additionalPhone || profile.bio ? <>
                {(profile.personalEmail || profile.additionalPhone) && <AccountDataRows rows={[
                  { label: 'Personal email', value: profile.personalEmail },
                  { label: 'Additional phone', value: profile.additionalPhone },
                ]} />}
                {profile.bio && <div><h4>Professional bio</h4><p className="ams-account-note" data-ams-drawer-keep-typography>{profile.bio}</p></div>}
              </> : <p className="ams-account-note" data-ams-drawer-keep-typography>No personal contact details or professional bio added.</p>}
            </AccountProfileSection>
          </div>
        ) : (
        <div className="space-y-4" data-ams-feature-slug={slug + '-public-profile'}>
          <section className="rounded-card border border-line bg-bg p-5" data-ams-slug={slug + '-public-identity'}>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <UserAvatar
                name={profile.name}
                imageUrl={profile.avatarUrl}
                size="lg"
                online={status === 'active'}
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-semibold text-fg">{profile.name}</h2>
                  {status && (
                    <span className={"rounded-badge border px-2 py-0.5 text-[10px] font-semibold " + (status ? statusClass[status] : "")}>
                      {statusLabel[status]}
                    </span>
                  )}
                </div>
                {profile.role && <p className="mt-1 text-sm text-muted">{profile.role}</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  {profile.division && (
                    <span className="inline-flex items-center gap-1.5 rounded-badge border border-line bg-panel px-2.5 py-1 text-[10px] font-medium text-muted">
                      <Building2 size={12} />
                      {profile.division}
                    </span>
                  )}
                  {profile.contextLabel && (
                    <span className="inline-flex items-center gap-1.5 rounded-badge border border-line bg-panel px-2.5 py-1 text-[10px] font-medium text-muted">
                      {profile.contextLabel}
                    </span>
                  )}
                  {profile.username && (
                    <span className="inline-flex items-center gap-1.5 rounded-badge border border-line bg-panel px-2.5 py-1 text-[10px] font-medium text-muted">
                      <UserRound size={12} />
                      {profile.username}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </section>

          <section className="rounded-card border border-line bg-panel p-3.5" data-ams-slug={slug + '-public-completeness'}>
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">Profile completeness</div>
                <div className="mt-1 text-xs font-medium text-fg">{completeness}% ready</div>
              </div>
              <span className="text-[10px] text-muted">{completeness === 100 ? 'Complete profile' : 'Some optional details are missing'}</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line">
              <div className="h-full rounded-full bg-accent" style={{ width: completeness + '%' }} />
            </div>
          </section>

          {profile.bio && (
            <section className="rounded-card border border-line bg-panel p-4">
              <div className="mb-4 flex items-center gap-2 border-b border-line pb-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-control border border-line bg-bg text-muted">
                  <UserRound size={15} />
                </div>
                <div>
                  <h3 className="text-xs font-semibold text-fg">About</h3>
                  <p className="mt-0.5 text-[10px] text-muted">Professional profile information.</p>
                </div>
              </div>
              <p className="text-xs leading-6 text-muted">{profile.bio}</p>
            </section>
          )}

          {(profile.role || profile.division || profile.contextLabel || profile.id) && (
            <section className="rounded-card border border-line bg-panel p-4">
              <div className="mb-4 flex items-center gap-2 border-b border-line pb-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-control border border-line bg-bg text-muted">
                  <Briefcase size={15} />
                </div>
                <div>
                  <h3 className="text-xs font-semibold text-fg">Work context</h3>
                  <p className="mt-0.5 text-[10px] text-muted">Profile and organizational context currently available.</p>
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {profile.role && (
                  <div>
                    <div className="text-[10px] uppercase tracking-[0.08em] text-muted">Role</div>
                    <div className="mt-1 text-xs font-medium text-fg">{profile.role}</div>
                  </div>
                )}
                {profile.division && (
                  <div>
                    <div className="text-[10px] uppercase tracking-[0.08em] text-muted">Division</div>
                    <div className="mt-1 text-xs font-medium text-fg">{profile.division}</div>
                  </div>
                )}
                {profile.contextLabel && (
                  <div>
                    <div className="text-[10px] uppercase tracking-[0.08em] text-muted">Context</div>
                    <div className="mt-1 text-xs font-medium text-fg">{profile.contextLabel}</div>
                  </div>
                )}
                {profile.id && (
                  <div>
                    <div className="text-[10px] uppercase tracking-[0.08em] text-muted">Profile ID</div>
                    <div className="mt-1 break-all text-xs font-medium text-fg">{profile.id}</div>
                  </div>
                )}
              </div>
            </section>
          )}

          {hasContact && (
            <section className="rounded-card border border-line bg-panel p-4">
              <div className="mb-4 flex items-center gap-2 border-b border-line pb-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-control border border-line bg-bg text-muted">
                  <Mail size={15} />
                </div>
                <div>
                  <h3 className="text-xs font-semibold text-fg">Contact</h3>
                  <p className="mt-0.5 text-[10px] text-muted">Contact details available within the current profile scope.</p>
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {profile.companyEmail && (
                  <div className="rounded-control border border-line bg-bg p-3">
                    <div className="text-[10px] uppercase tracking-[0.08em] text-muted">Company email</div>
                    <div className="mt-1 break-all text-xs font-medium text-fg">{profile.companyEmail}</div>
                  </div>
                )}
                {profile.personalEmail && (
                  <div className="rounded-control border border-line bg-bg p-3">
                    <div className="text-[10px] uppercase tracking-[0.08em] text-muted">Personal email</div>
                    <div className="mt-1 break-all text-xs font-medium text-fg">{profile.personalEmail}</div>
                  </div>
                )}
                {profile.phone && (
                  <div className="rounded-control border border-line bg-bg p-3">
                    <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-[0.08em] text-muted">
                      <Phone size={11} />
                      Primary phone
                    </div>
                    <div className="mt-1 text-xs font-medium text-fg">{profile.phone}</div>
                  </div>
                )}
                {profile.additionalPhone && (
                  <div className="rounded-control border border-line bg-bg p-3">
                    <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-[0.08em] text-muted">
                      <Phone size={11} />
                      Additional phone
                    </div>
                    <div className="mt-1 text-xs font-medium text-fg">{profile.additionalPhone}</div>
                  </div>
                )}
              </div>
            </section>
          )}

          {formattedLastActive && (
            <section className="rounded-card border border-line bg-bg p-4">
              <div className="flex items-start gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control border border-line bg-panel text-muted">
                  <CalendarDays size={14} />
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] uppercase tracking-[0.08em] text-muted">Last active</div>
                  <div className="mt-1 text-xs font-medium text-fg">{formattedLastActive}</div>
                </div>
              </div>
            </section>
          )}

          <section className="rounded-card border border-line bg-bg p-4" data-ams-slug={slug + '-public-visibility'}>
            <div className="flex items-start gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control border border-accent/20 bg-accent/8 text-accent-text">
                <UserRound size={15} />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-fg">Profile visibility</div>
                <p className="mt-1 text-[11px] leading-5 text-muted">This drawer shows the professional identity shared inside AMS. Private contact fields remain available from Edit profile.</p>
              </div>
            </div>
          </section>

          {!profile.bio &&
            !profile.role &&
            !profile.division &&
            !profile.contextLabel &&
            !profile.username &&
            !hasContact &&
            !formattedLastActive &&
            !profile.id && (
              <section className="rounded-card border border-line bg-bg p-4">
                <p className="text-xs leading-5 text-muted">
                  Only the profile identity is currently available in this module.
                </p>
              </section>
            )}
        </div>
        )}
      </Drawer>
    </div>
  );
};

export default ProfileIdentity;
