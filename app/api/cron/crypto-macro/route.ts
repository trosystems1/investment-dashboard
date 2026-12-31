import { NextResponse } from 'next/server'
import { fetchBtcDominance, fetchStablecoinSupplyUsd } from '@/lib/coingecko'
import { appendBtcDominance, appendStablecoinSupply } from '@/lib/crypto-macro-store'
import { requireCronAuth } from '@/lib/request-auth'

export const maxDuration = 30

export async function GET(req: Request) {
  const denied = requireCronAuth(req)
  if (denied) return denied

  const timestamp = new Date().toISOString()
  const results: Record<string, unknown> = { timestamp }

  try {
    const dominance = await fetchBtcDominance()
    await appendBtcDominance(dominance)
    results.btcDominance = dominance
  } catch (e) {
    results.btcDominanceError = e instanceof Error ? e.message : String(e)
  }

  try {
    const stablecoinUsd = await fetchStablecoinSupplyUsd()
    await appendStablecoinSupply(stablecoinUsd)
    results.stablecoinSupplyUsd = stablecoinUsd
  } catch (e) {
    results.stablecoinError = e instanceof Error ? e.message : String(e)
  }

  return NextResponse.json(results)
}
