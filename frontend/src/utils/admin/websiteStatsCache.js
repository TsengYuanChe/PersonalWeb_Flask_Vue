import { normalizeWebsiteStats, todayInReportingTimezone } from './websiteStats.js'

export const statisticsCachePolicy = Object.freeze({
  currentYearTtlMs: 5 * 60 * 1000,
  historicalYearTtlMs: 30 * 60 * 1000,
  maxEntries: 24,
})

const siteKey = 'adamtseng'

export function createWebsiteStatsCache(fetchStats, now = () => Date.now()) {
  const entries = new Map()
  const inFlight = new Map()
  let generation = 0

  function key(period) {
    return `${siteKey}:${period.year}:${period.month}`
  }

  function getCached(period) {
    const cacheKey = key(period)
    const entry = entries.get(cacheKey)
    if (!entry) return null
    const currentYear = todayInReportingTimezone(new Date(now())).year
    const ttl = period.year === currentYear ? statisticsCachePolicy.currentYearTtlMs : statisticsCachePolicy.historicalYearTtlMs
    if (now() - entry.fetchedAt >= ttl) {
      entries.delete(cacheKey)
      return null
    }
    entries.delete(cacheKey)
    entries.set(cacheKey, entry)
    return entry
  }

  function load(period, { refresh = false } = {}) {
    if (!refresh) {
      const cached = getCached(period)
      if (cached) return Promise.resolve(cached)
    }
    const cacheKey = key(period)
    if (inFlight.has(cacheKey)) return inFlight.get(cacheKey)
    const requestGeneration = generation
    const request = Promise.resolve().then(() => fetchStats(period.year, period.month)).then((response) => {
      if (requestGeneration !== generation) throw new Error('Your Admin session has changed. Please reload the page.')
      const stats = normalizeWebsiteStats(response, period)
      const entry = { siteKey, year: period.year, month: period.month, stats, fetchedAt: now() }
      entries.delete(cacheKey)
      entries.set(cacheKey, entry)
      if (entries.size > statisticsCachePolicy.maxEntries) entries.delete(entries.keys().next().value)
      return entry
    }).finally(() => {
      if (inFlight.get(cacheKey) === request) inFlight.delete(cacheKey)
    })
    inFlight.set(cacheKey, request)
    return request
  }

  function clear() {
    generation += 1
    entries.clear()
    inFlight.clear()
  }

  return { getCached, load, clear }
}
