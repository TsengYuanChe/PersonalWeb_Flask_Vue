export const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const reportingTimezone = 'Asia/Taipei'
export const firstReportingYear = 2000
export const displayedPagePaths = ['/', '/about', '/journey', '/project']

function counts(value, length) {
  if (!Array.isArray(value) || (length && value.length !== length) || !value.every((n) => Number.isInteger(n) && n >= 0)) throw new Error('Unexpected website statistics response.')
  return value
}

export function normalizeWebsiteStats(raw, expectedPeriod) {
  if (raw?.site_key !== 'adamtseng' || !Number.isInteger(raw.year) || raw.year < firstReportingYear || raw.year > 9998 || !Number.isInteger(raw.month) || raw.month < 1 || raw.month > 12 || (expectedPeriod && (raw.year !== expectedPeriod.year || raw.month !== expectedPeriod.month)) || !raw.pages || typeof raw.pages !== 'object' || Array.isArray(raw.pages) || !raw.pages.total) throw new Error('Unexpected website statistics response.')
  const days = new Date(Date.UTC(raw.year, raw.month, 0)).getUTCDate()
  const pages = Object.fromEntries(Object.entries(raw.pages).map(([path, page]) => {
    if (!page || !Number.isInteger(page.yearly) || page.yearly < 0) throw new Error('Unexpected website statistics response.')
    const daily = counts(page.daily)
    if (daily.length !== days) throw new Error('Unexpected website statistics response.')
    return [path, { yearly: page.yearly, monthly: counts(page.monthly, 12), daily }]
  }))
  return { year: raw.year, month: raw.month, pages }
}

export function selectDisplayedWebsiteStats(stats) {
  const trackedPages = displayedPagePaths.filter((path) => Object.hasOwn(stats.pages, path))
  const pages = Object.fromEntries(trackedPages.map((path) => [path, stats.pages[path]]))
  const sum = (values) => values.reduce((total, value) => total + value, 0)
  const total = {
    yearly: sum(trackedPages.map((path) => pages[path].yearly)),
    monthly: Array.from({ length: 12 }, (_, index) => sum(trackedPages.map((path) => pages[path].monthly[index]))),
    daily: Array.from({ length: stats.pages.total.daily.length }, (_, index) => sum(trackedPages.map((path) => pages[path].daily[index]))),
  }
  return { ...stats, pages: { total, ...pages } }
}

export function todayInReportingTimezone(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: reportingTimezone, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(now)
  const value = Object.fromEntries(parts.map((part) => [part.type, Number(part.value)]))
  return { year: value.year, month: value.month, day: value.day }
}

export function recentReportingMonths(today) {
  return Array.from({ length: 6 }, (_, index) => {
    const date = new Date(Date.UTC(today.year, today.month - 1 - (5 - index), 1))
    return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 }
  })
}

export function isValidReportingPeriod(period, today) {
  return Number.isInteger(period.year) && period.year >= firstReportingYear && period.year <= 9998 && Number.isInteger(period.month) && period.month >= 1 && period.month <= 12 && (period.year < today.year || (period.year === today.year && period.month <= today.month))
}

export function observedCounts(stats, today, period) {
  const values = stats.pages.total[period]
  if (stats.year > today.year || (stats.year === today.year && stats.month > today.month)) return []
  if (period === 'monthly') return values.map((value, index) => stats.year === today.year && index + 1 > today.month ? null : value)
  if (stats.year === today.year && stats.month === today.month) return values.slice(0, today.day)
  return values
}

export function pagePerformance(stats, period) {
  const index = stats.month - 1
  const total = period === 'yearly' ? stats.pages.total.yearly : stats.pages.total.monthly[index]
  return Object.entries(stats.pages).filter(([path]) => path !== 'total').map(([path, page]) => {
    const views = period === 'yearly' ? page.yearly : page.monthly[index]
    return { path, views, percent: total ? Math.min(100, views / total * 100) : 0 }
  }).sort((a, b) => b.views - a.views || a.path.localeCompare(b.path))
}
