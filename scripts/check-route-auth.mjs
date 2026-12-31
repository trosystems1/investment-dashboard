#!/usr/bin/env node
/**
 * Starts a local Next.js server and checks that previously public routes
 * reject unauthenticated callers and still accept the intended credentials.
 *
 * Secrets used here are throwaway test values. They are never printed.
 */
import { spawn } from 'node:child_process'
import { encode } from 'next-auth/jwt'
import { setTimeout as delay } from 'node:timers/promises'

const PORT = 3456
const BASE = `http://127.0.0.1:${PORT}`

const TEST_ENV = {
  ...process.env,
  NEXTAUTH_URL: BASE,
  NEXTAUTH_SECRET: 'test-nextauth-secret-value-32chars!!',
  GOOGLE_CLIENT_ID: 'test-google-client-id',
  GOOGLE_CLIENT_SECRET: 'test-google-client-secret',
  ALLOWED_EMAIL: 'owner@example.com',
  CRON_SECRET: 'test-cron-secret',
  ARIA_HUB_SECRET: 'test-aria-hub-secret',
  ARIA_API_SECRET: 'test-aria-api-secret',
  FUDOSAN_INGEST_SECRET: 'test-fudosan-ingest-secret',
  KV_REST_API_URL: 'https://example.upstash.io',
  KV_REST_API_TOKEN: 'test-upstash-token',
}

const CRON_PATHS = [
  '/api/cron',
  '/api/cron/screener',
  '/api/cron/signal-check',
  '/api/cron/shareholders',
  '/api/cron/nikkei-morning-summary',
  '/api/cron/aria-daily',
  '/api/cron/aria-benchmark',
  '/api/cron/reinfolib',
  '/api/cron/crypto-macro',
  '/api/cron/crypto-signal',
]

const SESSION_PATHS = [
  '/api/settings/crypto',
  '/api/settings/signal',
  '/api/settings/watchlist',
]

const ARIA_HUB_PATHS = [
  '/api/aria/daily-input',
  '/api/aria/benchmark-insights',
]

function fail(message) {
  console.error(`FAIL: ${message}`)
  process.exitCode = 1
}

async function waitForServer(child) {
  for (let i = 0; i < 60; i++) {
    if (child.exitCode != null) {
      throw new Error(`server exited early with code ${child.exitCode}`)
    }
    try {
      const res = await fetch(`${BASE}/login`, { redirect: 'manual' })
      if (res.status > 0) return
    } catch {
      // not up yet
    }
    await delay(500)
  }
  throw new Error('server did not start')
}

async function status(path, init = {}) {
  const res = await fetch(`${BASE}${path}`, {
    redirect: 'manual',
    signal: AbortSignal.timeout(20000),
    ...init,
  })
  return res.status
}

function stopServer(child) {
  if (!child.pid) return
  try {
    process.kill(-child.pid, 'SIGTERM')
  } catch {
    child.kill('SIGTERM')
  }
}

async function sessionCookie() {
  const token = await encode({
    token: { email: TEST_ENV.ALLOWED_EMAIL, name: 'owner' },
    secret: TEST_ENV.NEXTAUTH_SECRET,
  })
  return `next-auth.session-token=${token}`
}

async function main() {
  const child = spawn('npx', ['next', 'start', '-p', String(PORT)], {
    env: TEST_ENV,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  })

  let stderr = ''
  child.stderr.on('data', (chunk) => {
    stderr += chunk.toString()
  })

  try {
    await waitForServer(child)
    const cookie = await sessionCookie()

    for (const path of SESSION_PATHS) {
      const unauth = await status(path)
      if (unauth !== 401) fail(`${path} unauthenticated GET expected 401, got ${unauth}`)
      const authed = await status(path, { headers: { cookie } })
      if (authed === 401 || authed === 403) fail(`${path} session GET expected auth to pass, got ${authed}`)
    }

    for (const path of ARIA_HUB_PATHS) {
      const unauth = await status(path)
      if (unauth !== 401) fail(`${path} unauthenticated GET expected 401, got ${unauth}`)
      const withSecret = await status(path, {
        headers: { authorization: `Bearer ${TEST_ENV.ARIA_HUB_SECRET}` },
      })
      if (withSecret === 401 || withSecret === 403) {
        fail(`${path} secret GET expected auth to pass, got ${withSecret}`)
      }
      const withSession = await status(path, { headers: { cookie } })
      if (withSession === 401 || withSession === 403) {
        fail(`${path} session GET expected auth to pass, got ${withSession}`)
      }
    }

    const dailyPostUnauth = await status('/api/aria/daily-input', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ content: 'test' }),
    })
    if (dailyPostUnauth !== 401) fail(`POST /api/aria/daily-input unauthenticated expected 401, got ${dailyPostUnauth}`)

    const marketUnauth = await status('/api/aria/market-data')
    if (marketUnauth !== 401) fail(`/api/aria/market-data unauthenticated expected 401, got ${marketUnauth}`)
    const marketAuthed = await status('/api/aria/market-data', {
      headers: { authorization: `Bearer ${TEST_ENV.ARIA_API_SECRET}` },
    })
    if (marketAuthed === 401 || marketAuthed === 403) {
      fail(`/api/aria/market-data secret GET expected auth to pass, got ${marketAuthed}`)
    }

    for (const path of CRON_PATHS) {
      const unauth = await status(path)
      if (unauth !== 401) fail(`${path} unauthenticated GET expected 401, got ${unauth}`)
      const spoofed = await status(path, { headers: { 'x-vercel-cron': '1' } })
      if (spoofed !== 401) fail(`${path} spoofed x-vercel-cron expected 401, got ${spoofed}`)
      const authed = await status(path, {
        headers: { authorization: `Bearer ${TEST_ENV.CRON_SECRET}` },
      })
      if (authed === 401 || authed === 403) fail(`${path} cron secret expected auth to pass, got ${authed}`)
    }

    const ingestUnauth = await status('/api/fudosan/ingest', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    })
    if (ingestUnauth !== 401) fail(`POST /api/fudosan/ingest unauthenticated expected 401, got ${ingestUnauth}`)
    const ingestAuthed = await status('/api/fudosan/ingest', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-ingest-secret': TEST_ENV.FUDOSAN_INGEST_SECRET,
      },
      body: 'not-json',
    })
    if (ingestAuthed === 401 || ingestAuthed === 403) {
      fail(`POST /api/fudosan/ingest secret expected auth to pass, got ${ingestAuthed}`)
    }

    const areaUnauth = await status('/api/fudosan/area-index')
    if (areaUnauth !== 401) fail(`/api/fudosan/area-index unauthenticated expected 401, got ${areaUnauth}`)

    if (process.exitCode) {
      console.error(stderr.slice(-2000))
    } else {
      console.log('All unauthenticated requests returned 401; authenticated requests passed the auth gate.')
    }
  } finally {
    stopServer(child)
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
