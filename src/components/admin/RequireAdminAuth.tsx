import React, { useEffect, useRef, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { api } from '../../lib/apiClient';
import { cacheAdminSession, getAdminSession } from '../../lib/adminAuth';

import Skeleton from '../ui/Skeleton';
/** Presentation only: these two routes belong to the same Projects shell. */
export const isProjectsSiblingTransition = (previous: string, next: string): boolean => {
  const workspacePath = (path: string) => ['/admin/projects', '/admin/tasks'].includes(path.replace(/\/+$/, '').toLowerCase());
  return previous !== next && workspacePath(previous) && workspacePath(next);
};

const isClientsWorkspacePath = (path: string): boolean =>
  ['/admin/clients/all-clients','/admin/contracts','/admin/clients/retainers','/admin/clients/sla-monitoring'].includes(path.replace(/\/+$/, '').toLowerCase());
const isClientsSiblingTransition = (previous: string, next: string): boolean =>
  previous !== next && isClientsWorkspacePath(previous) && isClientsWorkspacePath(next);

interface RequireAdminAuthProps {
  children: React.ReactNode;
}

export const RequireAdminAuth: React.FC<RequireAdminAuthProps> = ({ children }) => {
  const location = useLocation();
  const lastPathname = useRef(location.pathname);
  const [status, setStatus] = useState<'checking' | 'authenticated' | 'unauthenticated'>('checking');
  const [keepVerifiedSiblingShell, setKeepVerifiedSiblingShell] = useState(false);

  useEffect(() => {
    const pathnameChanged = lastPathname.current !== location.pathname;
    // Keep the already verified workspace mounted during a Projects or Clients sibling
    // navigation, but inert while the exact same server verification is pending.
    // Initial entry, expired sessions, MFA, failed reads and other modules retain
    // the existing authentication gate and redirect behavior.
    if (pathnameChanged) {
      setKeepVerifiedSiblingShell(status === 'authenticated'
        && getAdminSession()?.user?.mfaEnabled === true
        && (isProjectsSiblingTransition(lastPathname.current, location.pathname) || isClientsSiblingTransition(lastPathname.current, location.pathname)));
    }
    lastPathname.current = location.pathname;
    if (pathnameChanged) setStatus('checking');
    let mounted = true;
    let rememberMe = false;

    const handleAuthStateChanged = () => {
      if (mounted) setStatus('unauthenticated');
    };
    window.addEventListener('kapitech_auth_state_changed', handleAuthStateChanged);

    try {
      const raw =
        sessionStorage.getItem('kapitech_admin_profile_v2') ||
        localStorage.getItem('kapitech_admin_profile_v2');
      if (raw) rememberMe = Boolean(JSON.parse(raw)?.rememberMe);
    } catch {
      rememberMe = false;
    }

    api.auth.me().then((res) => {
      if (!mounted) return;
      setKeepVerifiedSiblingShell(false);
      if (res.success && res.data?.success && res.data.user) {
        cacheAdminSession(res.data.user, rememberMe);

        const needsMfa = res.data.user.mfaEnabled !== true;
        const isMfaSetupRoute =
          location.pathname === '/admin/settings' &&
          new URLSearchParams(location.search).get('tab') === 'security';

        if (needsMfa && !isMfaSetupRoute) {
          setStatus('authenticated');
          window.location.replace('/admin/settings?tab=security&mfaRequired=1');
          return;
        }

        setStatus('authenticated');
      } else {
        setStatus('unauthenticated');
      }
    }).catch(() => {
      if (mounted) {
        setKeepVerifiedSiblingShell(false);
        setStatus('unauthenticated');
      }
    });

    return () => {
      mounted = false;
      window.removeEventListener('kapitech_auth_state_changed', handleAuthStateChanged);
    };
  }, [location.pathname, location.search]);

  const projectsPath = ['/admin/projects', '/admin/tasks'].includes(location.pathname.replace(/\/+$/, '').toLowerCase());
  const clientsPath = isClientsWorkspacePath(location.pathname);
  const preserveShell = (projectsPath || clientsPath) && keepVerifiedSiblingShell && status === 'checking';

  if (status === 'checking' && !preserveShell) {
    return (
      <div className="min-h-screen bg-bg text-fg flex items-center justify-center p-6 font-sans">
        <div className="w-full max-w-[640px] space-y-3" role="status" aria-label="Verifying server session">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-4 w-72 max-w-full" />
          <div className="grid gap-3 sm:grid-cols-3">
            <Skeleton className="h-20" />
            <Skeleton className="h-20" />
            <Skeleton className="h-20" />
          </div>
        </div>
      </div>
    );
  }

  if (status === 'unauthenticated') {
    return <Navigate to={`/admin/login?redirect=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  }

  // The same wrapper is rendered before and after revalidation. The shell is
  // never remounted for a successful sibling transition, and cannot accept
  // interactive input until verification succeeds.
  if (projectsPath || clientsPath) return <div className="contents" inert={preserveShell} aria-busy={preserveShell || undefined}>{children}</div>;
  return <>{children}</>;
};

export default RequireAdminAuth;
