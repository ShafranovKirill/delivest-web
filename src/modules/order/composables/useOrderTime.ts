import { ref, computed, onMounted, onUnmounted, watch, type Ref } from 'vue'
import { useBranchStore } from '@/modules/branch/stores/branch.store'
import type { WorkingHoursMap } from '@/modules/branch/composables/useBranchSchedule'
import { addDays, workWindow } from '@/modules/branch/utils/workWindow'
import {
  atMinutes,
  clockMinutes,
  formatClock,
  fromClockMinutes,
  isoDate,
  wallClock,
  type WallClock,
} from '@/modules/branch/utils/zonedTime'
import { intlLocale, t } from '@/i18n'
import { mergeOrderWindows, orderTimeTimeline } from '@/modules/order/utils/orderTimeTimeline'

export type Fulfillment = 'delivery' | 'pickup' | 'dine_in'

export interface TimeRange {
  start: string
  end: string
}

export interface SlotDay {
  key: string
  label: string
  ranges: TimeRange[]
  suggestions: string[]
}

const DEFAULT_DELIVERY_MINUTES = 60
const MIN_PICKUP_MINUTES = 20
const DAY_MINUTES = 24 * 60

function time(clock: WallClock): string {
  return `${String(clock.hour).padStart(2, '0')}:${String(clock.minute).padStart(2, '0')}`
}

export function useOrderTime(
  fulfillment: Ref<Fulfillment>,
  zoneMinutes: Ref<number | null> = ref(null),
  cartPrepMinutes: Ref<number | null> = ref(null),
) {
  const branchStore = useBranchStore()
  const timezone = computed(() => branchStore.activeBranch?.branch_info?.timezone ?? null)
  const instant = ref(new Date())
  const now = computed(() => wallClock(timezone.value, instant.value))
  let timer: ReturnType<typeof setInterval> | undefined

  onMounted(() => {
    timer = setInterval(() => (instant.value = new Date()), 30_000)
  })
  onUnmounted(() => clearInterval(timer))
  watch(timezone, () => (instant.value = new Date()))

  const deliveryMinutes = computed(() => {
    const info = branchStore.activeBranch?.branch_info
    const minutes = info?.fixed_delivery_minutes ?? info?.delivery_time
    return typeof minutes === 'number' && minutes > 0 ? minutes : DEFAULT_DELIVERY_MINUTES
  })

  const leadMinutes = computed(() => {
    const info = branchStore.activeBranch?.branch_info
    if (info?.timing_mode === 'calculated') {
      const preparation =
        cartPrepMinutes.value && cartPrepMinutes.value > 0
          ? cartPrepMinutes.value
          : (info.kitchen_minutes ?? 25) +
            (info.packing_minutes ?? 0) +
            (info.intake?.extra_minutes ?? 0)
      if (fulfillment.value !== 'delivery') return preparation
      const travel =
        zoneMinutes.value && zoneMinutes.value > 0 ? zoneMinutes.value : (info.travel_minutes ?? 35)
      return preparation + travel
    }
    return fulfillment.value === 'delivery'
      ? deliveryMinutes.value
      : Math.max(MIN_PICKUP_MINUTES, Math.round(deliveryMinutes.value / 2))
  })

  const workingHours = computed(() => {
    const hours = branchStore.activeBranch?.branch_info?.working_hours
    if (!hours || typeof hours !== 'object' || Object.keys(hours).length === 0) return null
    return hours as unknown as WorkingHoursMap
  })

  const specialHours = computed(() => {
    const hours = branchStore.activeBranch?.branch_info?.special_hours
    if (!hours || typeof hours !== 'object' || Object.keys(hours).length === 0) return null
    return hours as unknown as WorkingHoursMap
  })

  const isPaused = computed(() => {
    const info = branchStore.activeBranch?.branch_info
    return info?.intake?.mode === 'paused' || info?.maintenance?.enabled === true
  })
  const preorderEnabled = computed(
    () => branchStore.activeBranch?.branch_info?.preorder_enabled !== false,
  )
  const preorderWhenClosed = computed(
    () => branchStore.activeBranch?.branch_info?.preorder_when_closed !== false,
  )
  const preorderDays = computed(() => {
    const value = branchStore.activeBranch?.branch_info?.preorder_days
    return typeof value === 'number' && Number.isInteger(value)
      ? Math.min(30, Math.max(0, value))
      : 2
  })

  function dayLabel(day: WallClock, offset: number): string {
    if (offset === 0) return t('order.timeSelect.today')
    if (offset === 1) return t('order.timeSelect.tomorrow')
    if (offset === 2) return t('order.timeSelect.dayAfterTomorrow')
    return formatClock(day, intlLocale(), { weekday: 'short', day: 'numeric', month: 'short' })
  }

  const timeline = computed(() => {
    const zone = timezone.value
    return orderTimeTimeline((date) => clockMinutes(wallClock(zone, date)))
  })
  const windows = computed(() => {
    const result: Array<{ start: number; end: number; explicit: boolean }> = []
    if (isPaused.value) return result
    for (let offset = -1; offset <= Math.max(2, preorderDays.value); offset++) {
      const day = addDays(now.value, offset)
      const window = workWindow(workingHours.value, day, DAY_MINUTES, specialHours.value, 'intake')
      if (!window) continue
      const start = timeline.value.boundary(clockMinutes(window.open))
      const end = timeline.value.boundary(clockMinutes(window.close))
      if (start < end) result.push({ start, end, explicit: window.explicitCutoff === true })
    }
    return result
  })

  const utcMinute = computed(() => instant.value.getTime() / 60_000)
  const earliest = computed(() => Math.ceil(utcMinute.value) + leadMinutes.value)
  const mergedWindows = computed(() => mergeOrderWindows(windows.value))
  const currentWindow = computed(() =>
    mergedWindows.value.find(({ start, end }) => start <= utcMinute.value && utcMinute.value < end),
  )
  const intervals = computed(() =>
    mergedWindows.value.map(({ start, end }) => ({
      start: Math.max(earliest.value, start + leadMinutes.value),
      end,
    })),
  )
  const days = computed<SlotDay[]>(() => {
    if (!preorderEnabled.value || (!preorderWhenClosed.value && !currentWindow.value)) return []
    return Array.from({ length: preorderDays.value + 1 }, (_, offset) => {
      const day = addDays(now.value, offset)
      const dayStart = clockMinutes(atMinutes(day, 0))
      const merged = timeline.value.selectableRanges(dayStart, intervals.value)

      const ranges = merged.map(({ start, end }) => ({
        start: time(fromClockMinutes(start)),
        end: time(fromClockMinutes(end - 1)),
      }))
      const suggestions: string[] = []
      const first = merged[0]?.start
      if (first !== undefined) {
        suggestions.push(time(fromClockMinutes(first)))
        let target = Math.ceil((first + 1) / 15) * 15
        while (suggestions.length < 3) {
          const choice = merged.find((range) => range.end > target)
          if (!choice) break
          const selected = Math.max(target, Math.ceil(choice.start / 15) * 15)
          if (selected >= choice.end) {
            target = choice.end
            continue
          }
          suggestions.push(time(fromClockMinutes(selected)))
          target = selected + 15
        }
      }
      return { key: isoDate(day), label: dayLabel(day, offset), ranges, suggestions }
    })
  })

  const explicitIntakeOpen = computed(() =>
    windows.value.some(
      ({ start, end, explicit }) => explicit && start <= utcMinute.value && utcMinute.value < end,
    ),
  )
  const asapAvailable = computed(
    () =>
      !!currentWindow.value &&
      (explicitIntakeOpen.value || earliest.value < currentWindow.value.end),
  )
  const asapLabel = computed(() => {
    const eta = wallClock(timezone.value, new Date(earliest.value * 60_000))
    const localMinute = clockMinutes(eta)
    const rounded = earliest.value + Math.ceil(localMinute / 10) * 10 - localMinute
    const canRound =
      explicitIntakeOpen.value || (currentWindow.value && rounded < currentWindow.value.end)
    return t('order.timeSelect.asapEta', {
      time: time(canRound ? wallClock(timezone.value, new Date(rounded * 60_000)) : eta),
    })
  })

  function isAvailable(value: string | null): boolean {
    if (value === null) return asapAvailable.value
    const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):00$/.exec(value)
    if (!match) return false
    if (Number(match[2]) > 23 || Number(match[3]) > 59) return false
    const day = days.value.find((item) => item.key === match[1])
    if (!day) return false
    const selected = `${match[2]}:${match[3]}`
    return day.ranges.some((range) => selected >= range.start && selected <= range.end)
  }

  function fallback(): string | null {
    if (asapAvailable.value) return null
    const day = days.value.find((item) => item.ranges.length > 0)
    if (!day) return null
    return `${day.key}T${day.ranges[0]!.start}:00`
  }

  function selectedLabel(value: string): string {
    if (!isAvailable(value)) return t('order.timeSelect.pick')
    const day = days.value.find((item) => value.startsWith(`${item.key}T`))!
    return `${day.label}, ${value.slice(11, 16)}`
  }

  return { days, asapAvailable, asapLabel, leadMinutes, isAvailable, fallback, selectedLabel }
}
