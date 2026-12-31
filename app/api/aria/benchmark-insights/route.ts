import { NextResponse } from 'next/server'
import { listBenchmarkInsights } from '@/lib/aria-hub'
import { requireSessionOrAriaHubSecret } from '@/lib/request-auth'

// 毎回 最新の分析を返す（キャッシュすると n8n が前日分を受け取る）
export const dynamic = 'force-dynamic'

// GET: 直近の競合分析インサイトを取得（n8n・ダッシュボードページ両方から利用）
export async function GET(req: Request) {
  const denied = await requireSessionOrAriaHubSecret(req)
  if (denied) return denied

  const rows = await listBenchmarkInsights(20)
  return NextResponse.json({ insights: rows })
}
