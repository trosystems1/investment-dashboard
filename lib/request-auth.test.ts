import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import {
  bearerMatchesEnv,
  extractBearer,
  headerMatchesEnv,
  requireCronAuth,
  requireFudosanIngestSecret,
  safeEqual,
} from './request-auth'

const ORIGINAL_ENV = { ...process.env }

afterEach(() => {
  for (const key of Object.keys(process.env)) {
    if (!(key in ORIGINAL_ENV)) delete process.env[key]
  }
  Object.assign(process.env, ORIGINAL_ENV)
})

function req(headers: Record<string, string> = {}) {
  return new Request('http://localhost/api/test', { headers })
}

describe('safeEqual', () => {
  it('accepts identical strings and rejects different ones', () => {
    assert.equal(safeEqual('abc', 'abc'), true)
    assert.equal(safeEqual('abc', 'abd'), false)
    assert.equal(safeEqual('short', 'longer-value'), false)
  })
})

describe('extractBearer', () => {
  it('reads a Bearer token and ignores other schemes', () => {
    assert.equal(extractBearer('Bearer secret-value'), 'secret-value')
    assert.equal(extractBearer('bearer secret-value'), 'secret-value')
    assert.equal(extractBearer('Basic secret-value'), null)
    assert.equal(extractBearer(null), null)
  })
})

describe('requireCronAuth', () => {
  it('rejects when CRON_SECRET is unset', () => {
    delete process.env.CRON_SECRET
    const denied = requireCronAuth(req({ authorization: 'Bearer anything' }))
    assert.equal(denied?.status, 401)
  })

  it('rejects a missing or wrong bearer token', () => {
    process.env.CRON_SECRET = 'cron-test-secret'
    assert.equal(requireCronAuth(req())?.status, 401)
    assert.equal(requireCronAuth(req({ authorization: 'Bearer wrong' }))?.status, 401)
    assert.equal(requireCronAuth(req({ 'x-vercel-cron': '1' }))?.status, 401)
  })

  it('accepts Authorization: Bearer CRON_SECRET', () => {
    process.env.CRON_SECRET = 'cron-test-secret'
    assert.equal(requireCronAuth(req({ authorization: 'Bearer cron-test-secret' })), null)
  })
})

describe('shared secrets', () => {
  it('fails closed when the env var is unset', () => {
    delete process.env.ARIA_API_SECRET
    delete process.env.FUDOSAN_INGEST_SECRET
    assert.equal(bearerMatchesEnv(req({ authorization: 'Bearer x' }), 'ARIA_API_SECRET'), false)
    assert.equal(requireFudosanIngestSecret(req({ 'x-ingest-secret': 'x' }))?.status, 401)
  })

  it('accepts the configured ingest header', () => {
    process.env.FUDOSAN_INGEST_SECRET = 'ingest-test-secret'
    assert.equal(
      headerMatchesEnv(req({ 'x-ingest-secret': 'ingest-test-secret' }), 'x-ingest-secret', 'FUDOSAN_INGEST_SECRET'),
      true,
    )
    assert.equal(requireFudosanIngestSecret(req({ 'x-ingest-secret': 'ingest-test-secret' })), null)
  })
})
