import type { RequestHandler } from 'express';

const LOCAL_HOSTNAMES = ['localhost', '127.0.0.1', '[::1]'];

/** Extra hostnames the app may be opened under, from ALLOWED_HOSTS (comma-separated). */
export function getAllowedHosts(): string[] {
  return (process.env.ALLOWED_HOSTS || '')
    .split(',')
    .map(host => host.trim().toLowerCase())
    .filter(Boolean);
}

function parseUrl(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

/**
 * The API has no login, so other websites must not be able to use it through the
 * author's browser:
 * - the Host check stops DNS rebinding, where a site points its own name at this server
 * - the Origin check stops cross-site requests, including ones that need no CORS preflight
 */
export const localAccessOnly: RequestHandler = (req, res, next) => {
  const allowedHosts = getAllowedHosts();
  const host = parseUrl(`http://${req.headers.host}`);
  if (!host || ![...LOCAL_HOSTNAMES, ...allowedHosts].includes(host.hostname)) {
    return res.status(403).json({ error: 'Host not allowed. Add its name to ALLOWED_HOSTS to use it.' });
  }

  if (req.headers.origin !== undefined) {
    const origin = parseUrl(req.headers.origin);
    // Reverse proxies may rewrite Host, so explicitly allowed names are accepted too
    if (!origin || (origin.host !== host.host && !allowedHosts.includes(origin.hostname))) {
      return res.status(403).json({ error: 'Cross-origin requests are not allowed.' });
    }
  }

  next();
};
