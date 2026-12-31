import { NextResponse } from 'next/server'
import { buildFacts, fetchAriaDailyData, saveAriaDailyInsight, toAriaDailyRecord } from '@/lib/aria-daily'
import { requireCronAuth } from '@/lib/request-auth'

export const maxDuration = 60

export async function GET(req: Request) {
  const denied = requireCronAuth(req)
  if (denied) return denied

  try {
    const data = await fetchAriaDailyData()
    const facts = buildFacts(data)
    const record = toAriaDailyRecord(data, facts)
    await saveAriaDailyInsight(record)

    return NextResponse.json({
      ok: true,
      date: record.date,
      facts,
      errors: data.errors,
    })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    console.error('[cron/aria-daily]', msg)
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
