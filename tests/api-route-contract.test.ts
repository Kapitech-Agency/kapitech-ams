import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('API route contract protects state-changing and private routes', async () => {
  const source = await fs.readFile(path.join(root, 'server/routes.ts'), 'utf8');
  const routePattern = /apiRouter\.(get|post|put|patch|delete)\(\s*(['\"])([^'\"]+)\2,([^\n]*)/g;
  const publicRoutes = new Set([
    'POST /auth/login',
    'POST /auth/firebase-login',
    'POST /auth/mfa/verify',
    'POST /leads/submit',
    'POST /leads/resume-upload',
    'POST /leads/brief-upload',
    'GET /cms/services',
    'GET /cms/projects',
    'GET /cms/testimonials',
    'GET /cms/careers',
    'GET /cms/public-settings',
    'GET /cms/insights',
    'GET /cms/insights/sitemap.xml',
    'GET /cms/insights/:slug',
    'GET /cms/insight-categories',
    'GET /cms/insight-authors',
    'GET /cms/insight-tags'
  ]);
  const routes: Array<{ method: string; path: string; tail: string }> = [];
  let match: RegExpExecArray | null;
  while ((match = routePattern.exec(source))) routes.push({ method: match[1].toUpperCase(), path: match[3], tail: match[4] });
  assert.ok(routes.length >= 80, 'Expected the full AMS API surface to be present.');
  for (const route of routes) {
    const key = `${route.method} ${route.path}`;
    if (publicRoutes.has(key)) continue;
    assert.match(route.tail, /requireAuth|requireMaster|requirePermission|requireAnyPermission|documentAccessMiddleware|documentMutationMiddleware|backupAccessMiddleware/,
      `Private route is missing an authentication/authorization guard: ${key}`);
  }
  for (const route of routes.filter(item => ['POST','PUT','PATCH','DELETE'].includes(item.method))) {
    const key = `${route.method} ${route.path}`;
    if (publicRoutes.has(key)) continue;
    assert.match(route.tail, /requireAuth|requireMaster|requirePermission|requireAnyPermission|documentMutationMiddleware|backupAccessMiddleware/,
      `State-changing route is missing an authentication guard: ${key}`);
  }
});

test('Dashboard API endpoints match the frontend API client contract', async () => {
  const serverParts = await Promise.all([
    fs.readFile(path.join(root, 'server/routes.ts'), 'utf8'),
    fs.readFile(path.join(root, 'server/insight-routes.ts'), 'utf8')
  ]);
  const server = serverParts.join('\n');
  const client = await fs.readFile(path.join(root, 'src/lib/apiClient.ts'), 'utf8');
  assert.ok(server.includes("apiRouter.get('/dashboard/overview', requireAuth, handleOverview);"));
  assert.ok(server.includes("apiRouter.get('/executive/overview', requireAuth, handleOverview);"));
  assert.ok(client.includes("'/api/dashboard/overview'")); assert.ok(client.includes("'/api/executive/overview'"));
});

test('Frontend API client literal endpoints exist on the server route surface', async () => {
  const serverParts = await Promise.all([
    fs.readFile(path.join(root, 'server/routes.ts'), 'utf8'),
    fs.readFile(path.join(root, 'server/insight-routes.ts'), 'utf8')
  ]);
  const server = serverParts.join('\n');
  const client = await fs.readFile(path.join(root, 'src/lib/apiClient.ts'), 'utf8');

  const routePattern = /apiRouter\.(?:get|post|put|patch|delete)\(\s*(['`])([^'`]+)\1/g;
  const serverPaths = new Set<string>();
  let routeMatch: RegExpExecArray | null;
  while ((routeMatch = routePattern.exec(server))) serverPaths.add(routeMatch[2].replace(/\/+$/, ''));

  const endpointPattern = /apiRequest(?:<[^>]*>)?\(\s*(['`])(\/api\/[^'`?]+)(?:\?[^'`]*)?\1/g;
  const clientPaths = new Set<string>();
  let endpointMatch: RegExpExecArray | null;
  while ((endpointMatch = endpointPattern.exec(client))) clientPaths.add(endpointMatch[2].replace(/^\/api/, '').replace(/\/+$/, ''));

  assert.ok(clientPaths.size >= 20, 'Expected a broad frontend API contract surface.');
  for (const clientPath of clientPaths) {
    const normalized = clientPath.replace(/:\w+/g, ':id').replace(/\$\{[^}]+\}/g, ':id');
    const exists = [...serverPaths].some(serverPath => serverPath.replace(/:\w+/g, ':id') === normalized);
    assert.ok(exists, 'Frontend API endpoint is not implemented by server routes: ' + clientPath);
  }
});
test('Public CMS endpoints preserve legacy content and hide explicit drafts', async () => {
  const source = await fs.readFile(path.join(root, 'server/routes.ts'), 'utf8');
  assert.match(source, /const services = canManage[\s\S]{0,220}item\.isPublished === true/);
  assert.match(source, /const projects = canManage[\s\S]{0,150}adminEditorialStages\('project',source\)[\s\S]{0,50}: source\.filter\(\(item: any\) => item\.isPublished !== false\)/);
  assert.match(source, /const testimonials = canManage[\s\S]{0,150}adminEditorialStages\('testimonial',source\)[\s\S]{0,50}: source\.filter\(\(item: any\) => item\.isPublished !== false\)/);
  assert.match(source, /replace\(\/\^seed_srv_\//);
  assert.match(source, /mobile-app-design/);
});
test('Lead-to-client conversion is permission-checked, transactional, and idempotent', async () => {
  const routes = await fs.readFile(path.join(root, 'server/routes.ts'), 'utf8');
  const repository = await fs.readFile(path.join(root, 'server/postgres-lead-repository.ts'), 'utf8');
  const apiClient = await fs.readFile(path.join(root, 'src/lib/apiClient.ts'), 'utf8');
  const inbox = await fs.readFile(path.join(root, 'src/pages/admin/AdminInbox.tsx'), 'utf8');
  assert.match(routes, /apiRouter\.post\('\/leads\/:id\/convert-to-client', requireAuth, requirePermission\('canManageClients'\)/);
  assert.match(routes, /Only client inquiries can be converted to clients/);
  assert.match(repository, /SELECT \* FROM leads WHERE id = \$1 FOR UPDATE/);
  assert.match(repository, /lockCanonicalClientIdentity/);
  const controls=await fs.readFile(path.join(root,'server/inquiry-controls.ts'),'utf8');assert.match(controls,/pg_advisory_xact_lock/);assert.match(controls,/FOR UPDATE/);
  assert.match(repository, /convertedClientId/);
  assert.match(repository, /appendWithinTransaction/);
  assert.match(apiClient, /\/leads\/\$\{id\}\/convert-to-client/);
  assert.match(inbox, /handleConvertToClient/);
});
test('Vendor expense links are validated and preserved as structured data', async () => {
  const routes = await fs.readFile(path.join(root, 'server/routes.ts'), 'utf8');
  const expenses = await fs.readFile(path.join(root, 'server/postgres-expense-repository.ts'), 'utf8');
  const migration = await fs.readFile(path.join(root, 'db/postgres/049_structured_vendor_expense_links.sql'), 'utf8');
  const finance = await fs.readFile(path.join(root, 'src/pages/admin/AdminInvoicing.tsx'), 'utf8');
  assert.match(routes, /rawVendorPayment = exp\?\.metadata\?\.vendorPayment/);
  assert.match(routes, /selected vendor contract is unavailable for this currency/);
  assert.match(expenses, /vendor_id,vendor_contract_id/);
  assert.match(migration, /idx_expenses_vendor_contract/);
  assert.match(finance, /metadata:\s*\{\s*vendorPayment:/);
  assert.doesNotMatch(finance, /const description = VENDOR_PAYMENT_MARKER/);
});
test('Vendor deletion preserves linked financial records', async () => {
  const source = await fs.readFile(path.join(root, 'server/routes.ts'), 'utf8');
  assert.match(source, /vendor has linked financial records/i);
  assert.match(source, /error\.code === '23503'/);
});
