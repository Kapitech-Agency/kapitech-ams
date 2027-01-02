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

export const AuthTransitionContext=React.createContext(false);

interface RequireAdminAuthProps {
  children: React.ReactNode;
}

export const RequireAdminAuth: React.FC<RequireAdminAuthProps> = ({ children }) => {
  const location = useLocation();
  const lastPathname = useRef(location.pathname);
  const [status, setStatus] = useState<'checking' | 'authenticated' | 'unauthenticated'>('checking');
  const [verifiedPathname,setVerifiedPathname]=useState<string|null>(null);

  useEffect(() => {
    const pathnameChanged = lastPathname.current !== location.pathname;
    // Preserve the verified shell for all module changes, never mount the destination's protected content until the fresh server response.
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
      if (res.success && res.data?.success && res.data.user) {
        cacheAdminSession(res.data.user, rememberMe);
        setVerifiedPathname(location.pathname);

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
        setStatus('unauthenticated');
      }
    });

    return () => {
      mounted = false;
      window.removeEventListener('kapitech_auth_state_changed', handleAuthStateChanged);
    };
  }, [location.pathname, location.search]);

  const pending=status==='checking'||verifiedPathname!==location.pathname;
  const preserveShell=pending&&verifiedPathname!==null&&getAdminSession()?.user?.mfaEnabled===true;
  if (status !== 'unauthenticated' && pending && !preserveShell) {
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

  return <AuthTransitionContext.Provider value={preserveShell}>
    <div className="contents" inert={preserveShell} aria-busy={preserveShell||undefined}>{children}</div>
  </AuthTransitionContext.Provider>;

};

export default RequireAdminAuth;
