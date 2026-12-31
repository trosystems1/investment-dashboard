import { NextResponse } from 'next/server'
import { saveDailyRequest, listDailyRequests, dateJST } from '@/lib/aria-hub'
import { readJsonWithLimit, requireSessionOrAriaHubSecret } from '@/lib/request-auth'

const MAX_CONTENT_CHARS = 4000
/** 4000 Japanese chars can be up to 16KB in UTF-8, plus JSON wrapping. */
const MAX_BODY_BYTES = 32 * 1024
const MAX_SOURCE_CHARS = 64

// GET: 直近のリクエスト一覧を取得（n8n・ダッシュボードページ両方から利用）
export async function GET(req: Request) {
  const denied = await requireSessionOrAriaHubSecret(req)
  if (denied) return denied

  const rows = await listDailyRequests(20)
  return NextResponse.json({ requests: rows })
}

// POST: n8nのARIA_Daily_Voice_Input Webhookから中継される
export async function POST(req: Request) {
  const denied = await requireSessionOrAriaHubSecret(req)
  if (denied) return denied

  try {
    const parsed = await readJsonWithLimit(req, MAX_BODY_BYTES)
    if (!parsed.ok) return parsed.response
    const body = (parsed.value ?? {}) as Record<string, unknown>
    const content = body.content || body.chatInput || ''
    const trimmed = String(content).trim()
    if (!trimmed) {
      return NextResponse.json({ error: 'content is required' }, { status: 400 })
    }
    if (trimmed.length > MAX_CONTENT_CHARS) {
      return NextResponse.json({ error: 'content is too long' }, { status: 400 })
    }
    const source = String(body.source || 'claude_chat').slice(0, MAX_SOURCE_CHARS)
    await saveDailyRequest({
      date: dateJST(),
      content: trimmed,
      source,
    })
    return NextResponse.json({ ok: true })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
