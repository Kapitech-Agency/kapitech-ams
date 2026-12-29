import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Protected admin auth is server-session authoritative', async () => {
  const guard = await fs.readFile(path.join(root, 'src/components/admin/RequireAdminAuth.tsx'), 'utf8');
  const auth = await fs.readFile(path.join(root, 'src/lib/adminAuth.ts'), 'utf8');

  assert.ok(guard.includes('api.auth.me()'));
  assert.ok(guard.includes('cacheAdminSession(res.data.user, rememberMe)'));
  assert.ok(auth.includes('(rememberMe ? localStorage : sessionStorage).setItem(ADMIN_PROFILE_KEY, serialized)'));
  assert.ok(auth.includes('const raw = sessionStorage.getItem(ADMIN_PROFILE_KEY) || localStorage.getItem(ADMIN_PROFILE_KEY)'));
  assert.ok(auth.includes('HttpOnly'));
  assert.ok(!auth.includes("localStorage.setItem('kapitech_session_token'"));
  assert.ok(!auth.includes("localStorage.setItem('kapitech_admin_session_v1'"));
});

test('Admin logout clears legacy client-side authentication artifacts', async () => {
  const auth = await fs.readFile(path.join(root, 'src/lib/adminAuth.ts'), 'utf8');
  assert.ok(auth.includes("sessionStorage.removeItem(ADMIN_PROFILE_KEY)"));
  assert.ok(auth.includes("localStorage.removeItem('kapitech_session_token')"));
  assert.ok(auth.includes("sessionStorage.removeItem('kapitech_session_token')"));
  assert.ok(auth.includes("localStorage.removeItem('kapitech_admin_session_v1')"));
  assert.ok(auth.includes("sessionStorage.removeItem('kapitech_admin_session_v1')"));
});

test('Projects and Clients sibling navigation retains only a previously verified, inert shell while revalidating', async () => {
  const guard = await fs.readFile(path.join(root, 'src/components/admin/RequireAdminAuth.tsx'), 'utf8');
  assert.match(guard, /status === 'authenticated'\s*&& getAdminSession\(\)\?\.user\?\.mfaEnabled === true\s*&& \(isProjectsSiblingTransition/);
  assert.match(guard, /isClientsSiblingTransition\(lastPathname.current, location.pathname\)/);
  assert.match(guard, /if \(pathnameChanged\) setStatus\('checking'\)/);
  assert.match(guard, /const preserveShell = \(projectsPath \|\| clientsPath\) && keepVerifiedSiblingShell && status === 'checking'/);
  assert.match(guard, /if \(status === 'checking' && !preserveShell\)/);
  assert.match(guard, /inert=\{preserveShell\} aria-busy=\{preserveShell \|\| undefined\}/);
  assert.match(guard, /api\.auth\.me\(\)\.then/);
  assert.match(guard, /\}, \[location\.pathname, location\.search\]\);/);
  assert.match(guard, /setStatus\('unauthenticated'\)/);
  assert.match(guard, /window\.location\.replace\('\/admin\/settings\?tab=security&mfaRequired=1'\)/);
  assert.match(guard, /if \(status === 'unauthenticated'\)/);
});
