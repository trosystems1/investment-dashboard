import { NextResponse } from 'next/server';
import { Redis } from '@upstash/redis';
import { readJsonWithLimit, requireSession } from '@/lib/request-auth';

const redis = Redis.fromEnv();
const MAX_BODY_BYTES = 8 * 1024;
const MAX_TICKERS = 200;

export async function GET() {
  const denied = await requireSession();
  if (denied) return denied;

  const tickers = await redis.get<string[]>('signal:watchlist');
  return NextResponse.json({ tickers: tickers ?? [] });
}

export async function POST(req: Request) {
  const denied = await requireSession();
  if (denied) return denied;

  const parsed = await readJsonWithLimit(req, MAX_BODY_BYTES);
  if (!parsed.ok) return parsed.response;
  const body = (parsed.value ?? {}) as { tickers?: unknown };
  const { tickers } = body;
  if (!Array.isArray(tickers)) {
    return NextResponse.json({ error: 'Invalid tickers' }, { status: 400 });
  }
  if (tickers.length > MAX_TICKERS) {
    return NextResponse.json({ error: 'Too many tickers' }, { status: 400 });
  }
  const normalized = tickers
    .map((t: unknown) => String(t).trim().toUpperCase())
    .filter(Boolean);
  await redis.set('signal:watchlist', normalized);
  return NextResponse.json({ success: true, tickers: normalized });
}
