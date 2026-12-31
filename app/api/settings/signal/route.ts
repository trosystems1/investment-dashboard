import { NextResponse } from 'next/server';
import { Redis } from '@upstash/redis';
import { reconcileLastRun, type SignalLastRun } from '@/lib/signal-run';
import { readJsonWithLimit, requireSession } from '@/lib/request-auth';
import {
  MAX_SIGNAL_RULE_CHARS,
  MAX_SIGNAL_RULES,
  MAX_SIGNAL_RULES_BODY_BYTES,
} from '@/lib/signal-limits';

const redis = Redis.fromEnv();

const DEFAULT_TICKERS = ['228A0', '43970', '43740', '431A0', '44430', '44780', '39940', '47760', '40580', '48110'];

export async function GET() {
  const denied = await requireSession();
  if (denied) return denied;

  const [rules, prompt, lastRun, watchlist] = await Promise.all([
    redis.get<string[]>('signal:rules'),
    redis.get<string>('signal:prompt'), // 旧形式の互換
    redis.get<SignalLastRun>('signal:last_run'),
    redis.get<string[]>('signal:watchlist'),
  ]);
  const tickers = (watchlist && watchlist.length > 0) ? watchlist : DEFAULT_TICKERS;
  const reconciled = await reconcileLastRun(redis, lastRun ?? null, tickers);
  return NextResponse.json({
    rules: rules ?? (prompt ? [prompt] : []),
    prompt: prompt ?? '',
    lastRun: reconciled,
  });
}

function normalizeRules(rules: unknown[]): string[] | null {
  if (rules.length > MAX_SIGNAL_RULES) return null;
  const normalized: string[] = [];
  for (const rule of rules) {
    if (typeof rule !== 'string') return null;
    const trimmed = rule.trim();
    if (!trimmed) continue;
    if (trimmed.length > MAX_SIGNAL_RULE_CHARS) return null;
    normalized.push(trimmed);
  }
  return normalized;
}

export async function POST(req: Request) {
  const denied = await requireSession();
  if (denied) return denied;

  const parsed = await readJsonWithLimit(req, MAX_SIGNAL_RULES_BODY_BYTES);
  if (!parsed.ok) return parsed.response;
  const body = (parsed.value ?? {}) as Record<string, unknown>;

  // 複数ルール形式
  if (Array.isArray(body.rules)) {
    const rules = normalizeRules(body.rules);
    if (!rules) {
      return NextResponse.json({ error: 'Invalid rules' }, { status: 400 });
    }
    await redis.set('signal:rules', rules);
    return NextResponse.json({ success: true });
  }

  // 旧形式の互換（単一プロンプト）
  if (typeof body.prompt === 'string') {
    const prompt = body.prompt.trim();
    if (prompt.length > MAX_SIGNAL_RULE_CHARS) {
      return NextResponse.json({ error: 'Prompt too long' }, { status: 400 });
    }
    await redis.set('signal:prompt', prompt);
    await redis.set('signal:rules', [prompt]);
    return NextResponse.json({ success: true });
  }

  return NextResponse.json({ error: 'Invalid body' }, { status: 400 });
}
