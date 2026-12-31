import { createHash, timingSafeEqual } from 'crypto'
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from './auth-options'

export const ARIA_HUB_SECRET_HEADER = 'x-aria-hub-secret'

export function unauthorized(body: Record<string, unknown> = { error: 'Unauthorized' }) {
  return NextResponse.json(body, { status: 401 })
}

/** Compare secrets without leaking length or content through timing. */
export function safeEqual(left: string, right: string): boolean {
  const leftHash = createHash('sha256').update(left).digest()
  const rightHash = createHash('sha256').update(right).digest()
  return timingSafeEqual(leftHash, rightHash)
}

export function extractBearer(header: string | null): string | null {
  if (!header) return null
  const match = header.match(/^Bearer\s+(\S.*)$/i)
  return match ? match[1] : null
}

function envSecret(name: string): string | null {
  const value = process.env[name]
  if (!value) return null
  return value
}

export function bearerMatchesEnv(req: Request, envName: string): boolean {
  const secret = envSecret(envName)
  if (!secret) return false
  const token = extractBearer(req.headers.get('authorization'))
  if (!token) return false
  return safeEqual(token, secret)
}

export function headerMatchesEnv(req: Request, headerName: string, envName: string): boolean {
  const secret = envSecret(envName)
  if (!secret) return false
  const provided = req.headers.get(headerName)
  if (!provided) return false
  return safeEqual(provided, secret)
}

/** Vercel Cron: Authorization: Bearer ${CRON_SECRET}. Fail closed if unset. */
export function requireCronAuth(req: Request): NextResponse | null {
  if (!bearerMatchesEnv(req, 'CRON_SECRET')) {
    return unauthorized()
  }
  return null
}

export async function hasLoginSession(): Promise<boolean> {
  const session = await getServerSession(authOptions)
  return Boolean(session)
}

export async function requireSession(): Promise<NextResponse | null> {
  if (await hasLoginSession()) return null
  return unauthorized()
}

/**
 * Logged-in dashboard users, or a machine caller that sends ARIA_HUB_SECRET.
 * Accepts Authorization: Bearer <secret> or x-aria-hub-secret.
 */
export async function requireSessionOrAriaHubSecret(req: Request): Promise<NextResponse | null> {
  if (await hasLoginSession()) return null
  if (bearerMatchesEnv(req, 'ARIA_HUB_SECRET')) return null
  if (headerMatchesEnv(req, ARIA_HUB_SECRET_HEADER, 'ARIA_HUB_SECRET')) return null
  return unauthorized()
}

export function requireAriaApiSecret(req: Request): NextResponse | null {
  if (!bearerMatchesEnv(req, 'ARIA_API_SECRET')) {
    return unauthorized()
  }
  return null
}

export function requireFudosanIngestSecret(
  req: Request,
  body: Record<string, unknown> = { ok: false, error: 'unauthorized' },
): NextResponse | null {
  if (!headerMatchesEnv(req, 'x-ingest-secret', 'FUDOSAN_INGEST_SECRET')) {
    return unauthorized(body)
  }
  return null
}

export async function readJsonWithLimit(
  req: Request,
  maxBytes: number,
): Promise<{ ok: true; value: unknown } | { ok: false; response: NextResponse }> {
  const declared = req.headers.get('content-length')
  if (declared) {
    const length = Number(declared)
    if (Number.isFinite(length) && length > maxBytes) {
      return {
        ok: false,
        response: NextResponse.json({ error: 'Payload too large' }, { status: 413 }),
      }
    }
  }

  const text = await req.text()
  if (Buffer.byteLength(text, 'utf8') > maxBytes) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Payload too large' }, { status: 413 }),
    }
  }

  try {
    return { ok: true, value: text ? JSON.parse(text) : null }
  } catch {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }),
    }
  }
}
