import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { getToken } from 'next-auth/jwt'

function isPublicPath(pathname: string): boolean {
  return (
    pathname === '/login' ||
    pathname.startsWith('/login/') ||
    pathname.startsWith('/api/auth') ||
    pathname.startsWith('/_next/static') ||
    pathname.startsWith('/_next/image') ||
    pathname === '/favicon.ico'
  )
}

/** Machine callers authenticate in the route handler with a shared secret. */
function isMachinePath(pathname: string): boolean {
  return (
    pathname === '/api/cron' ||
    pathname.startsWith('/api/cron/') ||
    pathname === '/api/fudosan/ingest' ||
    pathname === '/api/fudosan/rescore' ||
    pathname === '/api/fudosan/area-index' ||
    pathname === '/api/aria/market-data' ||
    pathname === '/api/aria/daily-input' ||
    pathname === '/api/aria/benchmark-insights'
  )
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl
  if (isPublicPath(pathname) || isMachinePath(pathname)) {
    return NextResponse.next()
  }

  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET })
  if (token) return NextResponse.next()

  if (pathname.startsWith('/api/')) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const login = new URL('/login', req.url)
  login.searchParams.set('callbackUrl', req.nextUrl.pathname)
  return NextResponse.redirect(login)
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}
