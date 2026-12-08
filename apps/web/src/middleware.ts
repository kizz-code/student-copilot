import { NextResponse, type NextRequest } from 'next/server';

/**
 * Fast redirect for signed-out visitors. This only checks that a session cookie exists;
 * the API validates the session on every request, so this is a UX shortcut, not the
 * security boundary.
 */
export function middleware(req: NextRequest) {
  if (!req.cookies.get('sc_session')?.value) {
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    url.search = `?next=${encodeURIComponent(req.nextUrl.pathname + req.nextUrl.search)}`;
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/dashboard/:path*', '/onboarding/:path*', '/roadmaps/:path*', '/projects/:path*', '/quizzes/:path*', '/settings/:path*', '/admin/:path*'],
};
