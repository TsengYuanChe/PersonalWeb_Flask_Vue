import test from 'node:test'
import assert from 'node:assert/strict'
import { isValidReportingPeriod, normalizeWebsiteStats, observedCounts, pagePerformance, recentReportingMonths, selectDisplayedWebsiteStats, todayInReportingTimezone } from '../src/utils/admin/websiteStats.js'
import { createWebsiteStatsCache, statisticsCachePolicy } from '../src/utils/admin/websiteStatsCache.js'

function response(year, month, views = 0) {
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return { site_key: 'adamtseng', year, month, pages: { total: { yearly: views, monthly: Array(12).fill(views), daily: Array(days).fill(views) } } }
}

test('recent months cross the year boundary and future periods are rejected', () => {
  const today = { year: 2027, month: 1, day: 2 }
  assert.deepEqual(todayInReportingTimezone(new Date('2026-12-31T16:30:00Z')), { year: 2027, month: 1, day: 1 })
  assert.deepEqual(recentReportingMonths(today), [
    { year: 2026, month: 8 }, { year: 2026, month: 9 }, { year: 2026, month: 10 },
    { year: 2026, month: 11 }, { year: 2026, month: 12 }, { year: 2027, month: 1 },
  ])
  assert.equal(isValidReportingPeriod({ year: 2027, month: 2 }, today), false)
  assert.equal(isValidReportingPeriod({ year: 1999, month: 12 }, today), false)
  assert.equal(isValidReportingPeriod({ year: 2026, month: 12 }, today), true)
})

test('response validation checks requested period and leap-year daily length', () => {
  assert.equal(normalizeWebsiteStats(response(2024, 2), { year: 2024, month: 2 }).pages.total.daily.length, 29)
  assert.throws(() => normalizeWebsiteStats(response(2024, 2), { year: 2024, month: 3 }))
  const incomplete = response(2024, 2)
  incomplete.pages.total.daily.pop()
  assert.throws(() => normalizeWebsiteStats(incomplete))
  const zero = normalizeWebsiteStats(response(2027, 1))
  assert.equal(observedCounts(zero, { year: 2027, month: 1, day: 2 }, 'daily').length, 2)
  assert.equal(observedCounts(zero, { year: 2027, month: 1, day: 2 }, 'monthly')[1], null)
})

test('dashboard totals and page performance include only the four displayed routes', () => {
  const raw = response(2026, 12)
  const page = (views) => ({ yearly: views, monthly: Array(12).fill(views), daily: Array(31).fill(views) })
  raw.pages['/'] = page(2)
  raw.pages['/about'] = page(3)
  raw.pages['/contact'] = page(50)
  raw.pages.total = page(55)
  const validated = normalizeWebsiteStats(raw)
  const displayed = selectDisplayedWebsiteStats(validated)
  assert.deepEqual(Object.keys(displayed.pages), ['total', '/', '/about'])
  assert.equal(displayed.pages.total.yearly, 5)
  assert.equal(displayed.pages.total.monthly[11], 5)
  assert.equal(displayed.pages.total.daily[0], 5)
  assert.equal(pagePerformance(displayed, 'yearly')[0].percent, 60)
  assert.equal(validated.pages['/contact'].yearly, 50)
  const empty = selectDisplayedWebsiteStats(normalizeWebsiteStats({ ...raw, pages: { total: page(50), '/contact': page(50) } }))
  assert.deepEqual(Object.keys(empty.pages), ['total'])
})

test('cache deduplicates, expires by reporting year, and refresh bypasses entries', async () => {
  let time = Date.parse('2027-01-02T00:00:00Z')
  let calls = 0
  const cache = createWebsiteStatsCache(async (year, month) => { calls++; return response(year, month) }, () => time)
  const current = { year: 2027, month: 1 }
  const old = { year: 2026, month: 12 }
  const first = cache.load(current)
  assert.strictEqual(cache.load(current), first)
  await first
  assert.equal(calls, 1)
  await cache.load(current)
  assert.equal(calls, 1)
  time += statisticsCachePolicy.currentYearTtlMs
  await cache.load(current)
  assert.equal(calls, 2)
  await cache.load(old)
  time += statisticsCachePolicy.currentYearTtlMs
  await cache.load(old)
  assert.equal(calls, 3)
  await cache.load(old, { refresh: true })
  assert.equal(calls, 4)
  time += statisticsCachePolicy.historicalYearTtlMs
  await cache.load(old)
  assert.equal(calls, 5)
})

test('cache evicts least recently used periods and ignores pending work after clearing', async () => {
  let resolvePending
  const pending = new Promise((resolve) => { resolvePending = resolve })
  const cache = createWebsiteStatsCache((year, month) => year === 2027 ? pending : Promise.resolve(response(year, month)))
  const waiting = cache.load({ year: 2027, month: 1 })
  for (let year = 2000; year < 2024; year++) await cache.load({ year, month: 1 })
  cache.getCached({ year: 2000, month: 1 })
  await cache.load({ year: 2024, month: 1 })
  assert.equal(cache.getCached({ year: 2001, month: 1 }), null)
  assert.ok(cache.getCached({ year: 2000, month: 1 }))
  cache.clear()
  resolvePending(response(2027, 1))
  await assert.rejects(waiting)
  assert.equal(cache.getCached({ year: 2027, month: 1 }), null)
})

test('failed and malformed requests are not cached or left in flight', async () => {
  let calls = 0
  const period = { year: 2026, month: 2 }
  const cache = createWebsiteStatsCache(async () => {
    calls += 1
    if (calls === 1) throw new Error('Network error')
    if (calls === 2) return response(2026, 3)
    return response(2026, 2)
  })
  await assert.rejects(cache.load(period))
  await assert.rejects(cache.load(period))
  assert.equal(cache.getCached(period), null)
  await cache.load(period)
  assert.equal(calls, 3)
})

test('authentication clearing removes analytics entries', async () => {
  const saved = new Map()
  globalThis.sessionStorage = {
    getItem: (key) => saved.get(key) ?? null,
    setItem: (key, value) => saved.set(key, value),
    removeItem: (key) => saved.delete(key),
  }
  const { onAuthSessionReset, useAuth } = await import('../src/composables/admin/useAuth.js')
  const cache = createWebsiteStatsCache(async (year, month) => response(year, month))
  const unsubscribe = onAuthSessionReset(cache.clear)
  const auth = useAuth()
  auth.setToken('test-token')
  await cache.load({ year: 2026, month: 1 })
  auth.clearAuth()
  assert.equal(cache.getCached({ year: 2026, month: 1 }), null)
  unsubscribe()
})
