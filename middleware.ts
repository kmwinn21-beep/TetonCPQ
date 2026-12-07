/**
 * Everything requires a signed-in user except the login and first-time setup
 * pages and their APIs. Pages redirect to /login; APIs get 401.
 * (Route handlers and pages also re-check the user against the database.)
 */
import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE, verifySession } from '@/lib/auth/session';

// One-time invite / password reset links and the forgot-password form check their own token.
// The web app manifest is fetched by the phone without a session.
// Proposal links shared with prospects (/p/…) check their own access (email, and code if set).
// SignuDoc's updates and the daily job check their own signature or secret; the test signing stand-in checks its key.
const PUBLIC = ['/login', '/setup', '/api/auth/login', '/api/auth/setup', '/invite', '/forgot', '/api/auth/invite', '/api/auth/forgot', '/manifest.webmanifest', '/p', '/api/share', '/api/esign/webhook', '/api/esign/cron', '/api/esign/test', '/esign/test'];

export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (PUBLIC.some((p) => pathname === p || pathname.startsWith(p + '/'))) return NextResponse.next();
  // Profile photos are shown to prospects on shared links and in emails.
  if (/^\/api\/users\/\d+\/photo$/.test(pathname)) return NextResponse.next();
  // So are saved card images (by an unguessable key).
  if (/^\/api\/card-images\/[0-9a-f]{24}$/.test(pathname)) return NextResponse.next();
  const session = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  if (session) return NextResponse.next();
  if (pathname.startsWith('/api/')) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = '/login';
  url.search = pathname === '/' ? '' : `?next=${encodeURIComponent(pathname + search)}`;
  return NextResponse.redirect(url);
}

export const config = {
  // Skip Next internals and static files.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|svg|ico|webp)$).*)'],
};
