import type { Request, Response, NextFunction } from 'express';

const PUBLIC_READ_PATHS = new Set([
  '/cms/public-settings',
  '/cms/services',
  '/cms/projects',
  '/cms/testimonials',
  '/cms/careers',
  '/cms/insight-authors',
  '/cms/insight-tags',
  '/cms/insights',
  '/cms/insights/sitemap.xml',
  '/cms/insight-categories',
]);
const PUBLIC_WRITE_PATHS = new Set([
  '/leads/submit', '/leads/resume-upload', '/leads/brief-upload',
]);

/** The same CMS collection paths may expose protected POST/PUT/DELETE routes.
 * Route names alone are not an authorization or cross-origin grant.
 */
function publicMethod(pathname: string): 'GET' | 'POST' | undefined {
  if (PUBLIC_READ_PATHS.has(pathname)
    || /^\/cms\/insights\/[a-z0-9][a-z0-9-]*$/i.test(pathname)) return 'GET';
  if (PUBLIC_WRITE_PATHS.has(pathname)) return 'POST';
}

export function isPublicApiRequest(pathname: string, method: string, preflightMethod?: string): boolean {
  const allowed = publicMethod(pathname);
  return !!allowed && (method === allowed
    || (method === 'OPTIONS' && (!preflightMethod || preflightMethod === allowed)));
}

function getPublicSiteOrigins(): Set<string> {
  const configured = String(process.env.PUBLIC_SITE_ORIGINS || '')
    .split(',').map(origin => origin.trim()).filter(Boolean);
  const origins = new Set<string>();
  for (const candidate of ['https://kapitech.id', 'https://www.kapitech.id', ...configured]) {
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') origins.add(parsed.origin);
    } catch {
      // A malformed origin must not break the API process.
    }
  }
  return origins;
}

export function applyPublicApiCors(req: Request, res: Response, next: NextFunction): void {
  if (!isPublicApiRequest(req.path, req.method, req.get('Access-Control-Request-Method'))) {
    next();
    return;
  }
  const origin = req.get('Origin');
  const allowedOrigins = getPublicSiteOrigins();
  res.vary('Origin');
  if (req.method === 'OPTIONS') res.vary('Access-Control-Request-Method');

  if (origin && allowedOrigins.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', publicMethod(req.path) + ', OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-CSRF-Token, X-Resume-Filename, X-Project-Brief-Filename, X-Public-Submission-ID');
    res.setHeader('Access-Control-Max-Age', '600');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  }
  if (req.method === 'OPTIONS') {
    if (!origin || allowedOrigins.has(origin)) {
      res.status(204).end();
      return;
    }
    res.status(403).json({ success: false, error: 'CORS origin is not allowed.' });
    return;
  }
  next();
}
