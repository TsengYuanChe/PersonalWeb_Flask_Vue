<script setup>
import { computed, ref, watch } from 'vue'
import { firstReportingYear, isValidReportingPeriod, months, recentReportingMonths } from '@/utils/admin/websiteStats'

const props = defineProps({ selected: { type: Object, required: true }, today: { type: Object, required: true } })
const emit = defineEmits(['apply'])
const draftYear = ref(props.selected.year)
const draftMonth = ref(props.selected.month)
const recent = computed(() => recentReportingMonths(props.today))
const years = computed(() => Array.from({ length: props.today.year - firstReportingYear + 1 }, (_, index) => props.today.year - index))
const availableMonths = computed(() => months.map((name, index) => ({ name, value: index + 1, disabled: draftYear.value === props.today.year && index + 1 > props.today.month })))
const draft = computed(() => ({ year: Number(draftYear.value), month: Number(draftMonth.value) }))
const canApply = computed(() => isValidReportingPeriod(draft.value, props.today) && (draft.value.year !== props.selected.year || draft.value.month !== props.selected.month))

watch(() => [props.selected.year, props.selected.month], ([year, month]) => {
  draftYear.value = year
  draftMonth.value = month
})

watch(draftYear, (year) => {
  if (Number(year) === props.today.year && Number(draftMonth.value) > props.today.month) draftMonth.value = props.today.month
})

function select(period) {
  if (period.year === props.selected.year && period.month === props.selected.month) return
  emit('apply', period)
}

function selectRecent(period) {
  draftYear.value = period.year
  draftMonth.value = period.month
  select(period)
}
</script>

<template>
  <section class="admin-panel admin-period" aria-labelledby="admin-period-title">
    <h2 id="admin-period-title">Reporting Period</h2>
    <div class="admin-period__recent" role="group" aria-label="Recent months">
      <button v-for="period in recent" :key="`${period.year}-${period.month}`" type="button" :aria-pressed="selected.year === period.year && selected.month === period.month" @click="selectRecent(period)">{{ months[period.month - 1] }} {{ period.year }}</button>
    </div>
    <form class="admin-period__custom" @submit.prevent="canApply && select(draft)">
      <label>Year <select v-model.number="draftYear"><option v-for="year in years" :key="year" :value="year">{{ year }}</option></select></label>
      <label>Month <select v-model.number="draftMonth"><option v-for="month in availableMonths" :key="month.value" :value="month.value" :disabled="month.disabled">{{ month.name }}</option></select></label>
      <button type="submit" :disabled="!canApply">Apply</button>
    </form>
  </section>
</template>
