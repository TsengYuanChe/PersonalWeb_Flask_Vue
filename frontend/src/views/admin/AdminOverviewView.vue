<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { getWebsiteVisitStats } from '@/api/adminApi'
import { onAuthSessionReset, useAuth } from '@/composables/admin/useAuth'
import TrafficChart from '@/components/admin/TrafficChart.vue'
import PagePerformance from '@/components/admin/PagePerformance.vue'
import ReportingPeriod from '@/components/admin/ReportingPeriod.vue'
import { isValidReportingPeriod, months, observedCounts, reportingTimezone, selectDisplayedWebsiteStats, todayInReportingTimezone } from '@/utils/admin/websiteStats'
import { createWebsiteStatsCache } from '@/utils/admin/websiteStatsCache'

const cache = createWebsiteStatsCache(getWebsiteVisitStats)
onAuthSessionReset(cache.clear)
const { getToken } = useAuth()
const today = ref(todayInReportingTimezone())
const applied = ref({ year: today.value.year, month: today.value.month })
const entry = ref(null)
const loading = ref(false)
const error = ref('')
let requestId = 0

const formatter = new Intl.NumberFormat('en-US')
const displayedStats = computed(() => entry.value ? selectDisplayedWebsiteStats(entry.value.stats) : null)
const stats = computed(() => displayedStats.value && Object.keys(displayedStats.value.pages).length > 1 ? displayedStats.value : null)
const monthLabel = computed(() => `${months[applied.value.month - 1]} ${applied.value.year}`)
const monthly = computed(() => stats.value ? observedCounts(stats.value, today.value, 'monthly') : [])
const daily = computed(() => stats.value ? observedCounts(stats.value, today.value, 'daily') : [])
const sameMonth = computed(() => applied.value.year === today.value.year && applied.value.month === today.value.month)
const metrics = computed(() => stats.value ? [
  { icon: 'bi-calendar3', title: 'Yearly Page Views', value: formatter.format(stats.value.pages.total.yearly), note: String(applied.value.year) },
  { icon: 'bi-calendar-month', title: 'Monthly Page Views', value: formatter.format(stats.value.pages.total.monthly[applied.value.month - 1]), note: monthLabel.value },
  { icon: 'bi-calendar-day', title: "Today's Page Views", value: sameMonth.value && stats.value.pages.total.daily[today.value.day - 1] !== undefined ? formatter.format(stats.value.pages.total.daily[today.value.day - 1]) : '—', note: sameMonth.value ? `${months[today.value.month - 1]} ${today.value.day}, ${today.value.year}` : 'Available only for the current month' },
  { icon: 'bi-file-earmark-text', title: 'Tracked Pages', value: formatter.format(Object.keys(stats.value.pages).length - 1), note: 'Displayed public pages' },
] : [])

function loadPeriod(period, { refresh = false } = {}) {
  today.value = todayInReportingTimezone()
  if (!isValidReportingPeriod(period, today.value)) return
  if (!getToken()) {
    requestId += 1
    entry.value = null
    loading.value = false
    error.value = 'Your session has expired. Please sign in again.'
    return
  }
  const identity = ++requestId
  applied.value = { year: period.year, month: period.month }
  error.value = ''
  const cached = cache.getCached(period)
  if (!refresh) entry.value = cached
  else if (!entry.value || entry.value.year !== period.year || entry.value.month !== period.month) entry.value = cached
  if (cached && !refresh) {
    loading.value = false
    return
  }
  loading.value = true
  cache.load(period, { refresh }).then((result) => {
    if (identity === requestId) entry.value = result
  }).catch((cause) => {
    if (identity === requestId) error.value = cause instanceof Error ? cause.message : 'Unable to load website statistics.'
  }).finally(() => {
    if (identity === requestId) loading.value = false
  })
}

function applyPeriod(period) {
  if (period.year === applied.value.year && period.month === applied.value.month) return
  loadPeriod(period)
}

function refresh() {
  if (loading.value) return
  loadPeriod(applied.value, { refresh: true })
}

onMounted(() => loadPeriod(applied.value))
onUnmounted(() => { requestId += 1 })
</script>

<template>
  <section class="admin-overview">
    <div class="admin-overview__heading"><div><h1>Overview</h1><p>Website traffic and analytics</p></div><button type="button" :disabled="loading" @click="refresh"><i class="bi bi-arrow-clockwise" aria-hidden="true"></i> {{ loading ? 'Refreshing…' : 'Refresh' }}</button></div>
    <ReportingPeriod :selected="applied" :today="today" @apply="applyPeriod" />
    <p v-if="error" class="admin-overview__error" role="alert"><i class="bi bi-exclamation-circle" aria-hidden="true"></i> {{ error }} <button type="button" :disabled="loading" @click="refresh">Retry</button></p>
    <div v-if="loading && !stats" class="admin-metrics" role="status" aria-label="Loading website statistics"><div v-for="index in 4" :key="index" class="admin-panel admin-metric admin-metric--loading"></div></div>
    <p v-else-if="entry && !stats" class="admin-panel admin-empty">No statistics for the displayed pages in this period.</p>
    <template v-if="stats">
      <section aria-label="Summary Metrics" class="admin-metrics"><div v-for="metric in metrics" :key="metric.title" class="admin-panel admin-metric"><i :class="`bi ${metric.icon}`" aria-hidden="true"></i><p>{{ metric.title }}</p><strong>{{ metric.value }}</strong><small>{{ metric.note }}</small></div></section>
      <TrafficChart title="Monthly Traffic" :subtitle="String(applied.year)" :labels="months" :values="monthly" :selected-month="applied.month" type="bar" />
      <TrafficChart title="Daily Traffic" :subtitle="monthLabel" :labels="daily.map((_, index) => String(index + 1))" :values="daily" type="line" />
      <PagePerformance :stats="stats" />
    </template>
    <p v-if="entry" class="admin-overview__updated">Last updated {{ new Intl.DateTimeFormat('en-US', { timeZone: reportingTimezone, dateStyle: 'medium', timeStyle: 'short' }).format(entry.fetchedAt) }} ({{ reportingTimezone }})</p>
  </section>
</template>
