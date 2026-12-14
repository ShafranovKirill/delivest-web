import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSSRApp, reactive, ref } from 'vue'
import { renderToString } from 'vue/server-renderer'
import OrderTimeSelect from '@/modules/order/components/OrderTimeSelect.vue'
import { useOrderTime } from '@/modules/order/composables/useOrderTime'

type Schedule = {
  enabled: boolean
  open: string | null
  close: string | null
  order_until?: string
}
const branch = reactive<{
  activeBranch: {
    branch_info: {
      timezone: string
      delivery_time: number
      fixed_delivery_minutes?: number
      timing_mode?: 'fixed' | 'calculated'
      kitchen_minutes?: number
      packing_minutes?: number
      travel_minutes?: number
      working_hours: Record<string, Schedule> | null
      special_hours: Record<string, Schedule> | null
      intake: { mode: string; extra_minutes?: number }
      preorder_enabled?: boolean
      preorder_when_closed?: boolean
      preorder_days?: number
    }
  }
}>({
  activeBranch: {
    branch_info: {
      timezone: 'Europe/Moscow',
      delivery_time: 30,
      working_hours: null,
      special_hours: null,
      intake: { mode: 'open' },
    },
  },
})

vi.mock('@/modules/shared/components/ui/ResponsiveSheet.vue', () => ({
  default: { render: () => null },
}))
vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string, params?: { time: string }) => params?.time ?? key }),
}))

vi.mock('@/modules/branch/stores/branch.store', () => ({ useBranchStore: () => branch }))
vi.mock('@/i18n', () => ({
  intlLocale: () => 'en-US',
  t: (key: string, params?: { time: string }) =>
    key === 'order.timeSelect.asapEta' ? `≈ ${params?.time}` : key,
}))

const open = (start: string, end: string): Schedule => ({ enabled: true, open: start, close: end })
const closed: Schedule = { enabled: false, open: null, close: null }

beforeEach(() => {
  vi.useFakeTimers()
  // 10:15:30 in Moscow, Monday 16 November 2026.
  vi.setSystemTime(new Date('2026-11-16T07:15:30Z'))
  branch.activeBranch.branch_info.timezone = 'Europe/Moscow'
  branch.activeBranch.branch_info.delivery_time = 30
  branch.activeBranch.branch_info.fixed_delivery_minutes = undefined
  branch.activeBranch.branch_info.timing_mode = 'fixed'
  branch.activeBranch.branch_info.kitchen_minutes = undefined
  branch.activeBranch.branch_info.packing_minutes = undefined
  branch.activeBranch.branch_info.travel_minutes = undefined
  branch.activeBranch.branch_info.intake.extra_minutes = undefined
  branch.activeBranch.branch_info.working_hours = null
  branch.activeBranch.branch_info.special_hours = null
  branch.activeBranch.branch_info.intake.mode = 'open'
  branch.activeBranch.branch_info.preorder_enabled = undefined
  branch.activeBranch.branch_info.preorder_when_closed = undefined
  branch.activeBranch.branch_info.preorder_days = undefined
})
afterEach(() => vi.useRealTimers())

describe('useOrderTime', () => {
  it('uses the full fixed delivery value without changing for zone or cart', () => {
    branch.activeBranch.branch_info.fixed_delivery_minutes = 45
    const zone = ref<number | null>(20)
    const prep = ref<number | null>(16)
    const result = useOrderTime(ref('delivery'), zone, prep)
    expect(result.leadMinutes.value).toBe(45)
    zone.value = 55
    prep.value = 31
    expect(result.leadMinutes.value).toBe(45)
  })

  it('combines cart preparation and zone travel only in calculated mode', () => {
    branch.activeBranch.branch_info.timing_mode = 'calculated'
    branch.activeBranch.branch_info.kitchen_minutes = 25
    branch.activeBranch.branch_info.packing_minutes = 3
    branch.activeBranch.branch_info.travel_minutes = 35
    branch.activeBranch.branch_info.intake.extra_minutes = 10
    const fulfillment = ref<'delivery' | 'pickup'>('delivery')
    const zone = ref<number | null>(null)
    const prep = ref<number | null>(null)
    const result = useOrderTime(fulfillment, zone, prep)
    expect(result.leadMinutes.value).toBe(73)
    prep.value = 31
    zone.value = 20
    expect(result.leadMinutes.value).toBe(51)
    fulfillment.value = 'pickup'
    expect(result.leadMinutes.value).toBe(31)
  })

  it('shows exact minutes and the next three branch calendar days, including 24/7 carryover', () => {
    const result = useOrderTime(ref('delivery'))
    expect(result.days.value.map((day) => day.key)).toEqual([
      '2026-11-16',
      '2026-11-17',
      '2026-11-18',
    ])
    expect(result.days.value[0]?.ranges).toEqual([{ start: '10:46', end: '23:59' }])
    expect(result.days.value[1]?.ranges).toEqual([{ start: '00:00', end: '23:59' }])
    expect(result.days.value[0]?.suggestions).toEqual(['10:46', '11:00', '11:15'])
    expect(result.asapAvailable.value).toBe(true)
    expect(result.asapLabel.value).toBe('≈ 10:50')
    expect(result.isAvailable('2026-11-16T10:46:00')).toBe(true)
    expect(result.isAvailable('2026-11-16T10:45:00')).toBe(false)
    expect(result.isAvailable('2026-11-16T13:99:00')).toBe(false)
    expect(result.isAvailable('2026-11-17T00:00:00')).toBe(true)
    expect(result.fallback()).toBeNull()
    expect(result.selectedLabel('2026-11-17T00:00:00')).toBe('order.timeSelect.tomorrow, 00:00')
  })

  it('applies lead time from opening and excludes the closing minute', () => {
    branch.activeBranch.branch_info.working_hours = {
      monday: open('11:00', '12:00'),
      tuesday: closed,
      wednesday: closed,
    }
    const result = useOrderTime(ref('delivery'))
    expect(result.days.value[0]?.ranges).toEqual([{ start: '11:30', end: '11:59' }])
    expect(result.days.value[1]?.ranges).toEqual([])
    expect(result.asapAvailable.value).toBe(false)
    expect(result.fallback()).toBe('2026-11-16T11:30:00')
    expect(result.isAvailable('2026-11-16T12:00:00')).toBe(false)
  })

  it('accepts an ASAP order after closing and keeps the delivery estimate when the cutoff is later', () => {
    branch.activeBranch.branch_info.working_hours = {
      monday: { ...open('09:00', '10:00'), order_until: '10:25' },
    }

    const result = useOrderTime(ref('delivery'))

    expect(result.asapAvailable.value).toBe(true)
    expect(result.asapLabel.value).toBe('≈ 10:50')
    expect(result.fallback()).toBeNull()
  })

  it('stops immediately at the explicit cutoff even when the branch is still open', () => {
    vi.setSystemTime(new Date('2026-11-16T07:15:00Z'))
    branch.activeBranch.branch_info.working_hours = {
      monday: { ...open('09:00', '20:00'), order_until: '10:15' },
    }

    const result = useOrderTime(ref('delivery'))

    expect(result.asapAvailable.value).toBe(false)
    expect(result.days.value[0]?.ranges).toEqual([])
  })

  it('keeps an ASAP estimate already on a ten-minute boundary', () => {
    vi.setSystemTime(new Date('2026-11-16T07:10:00Z')) // 10:10 Moscow
    const result = useOrderTime(ref('delivery'))
    expect(result.asapAvailable.value).toBe(true)
    expect(result.asapLabel.value).toBe('≈ 10:40')
  })

  it('rounds an ASAP estimate across midnight within one overnight interval', () => {
    vi.setSystemTime(new Date('2026-11-16T20:25:30Z')) // Monday 23:25:30 Moscow
    branch.activeBranch.branch_info.working_hours = {
      monday: open('22:00', '02:00'),
      tuesday: closed,
    }
    const result = useOrderTime(ref('delivery'))
    expect(result.asapAvailable.value).toBe(true)
    expect(result.asapLabel.value).toBe('≈ 00:00')
    expect(result.days.value[1]?.ranges).toEqual([{ start: '00:00', end: '01:59' }])
  })

  it('keeps the exact ASAP estimate when rounding would cross closing', () => {
    vi.setSystemTime(new Date('2026-11-16T08:25:30Z')) // Monday 11:25:30 Moscow
    branch.activeBranch.branch_info.working_hours = { monday: open('10:00', '12:00') }
    const result = useOrderTime(ref('delivery'))
    expect(result.asapAvailable.value).toBe(true)
    expect(result.asapLabel.value).toBe('≈ 11:56')
  })

  it('suggests the first exact minute followed by convenient quarter hours', () => {
    vi.setSystemTime(new Date('2026-11-16T15:10:00Z')) // 18:10 Moscow
    branch.activeBranch.branch_info.working_hours = {
      monday: open('17:00', '20:00'),
    }
    const result = useOrderTime(ref('delivery'))
    expect(result.days.value[0]?.ranges).toEqual([{ start: '18:40', end: '19:59' }])
    expect(result.days.value[0]?.suggestions).toEqual(['18:40', '18:45', '19:00'])
  })

  it('keeps an overnight carryover separate from a later opening and honors exceptions', () => {
    branch.activeBranch.branch_info.working_hours = {
      sunday: open('22:00', '02:00'),
      monday: open('18:00', '23:00'),
      tuesday: open('10:00', '14:00'),
      wednesday: closed,
    }
    branch.activeBranch.branch_info.special_hours = {
      '2026-11-17': open('12:00', '15:00'),
    }
    vi.setSystemTime(new Date('2026-11-15T22:00:00Z')) // Monday 01:00 Moscow
    const result = useOrderTime(ref('delivery'))
    expect(result.days.value[0]?.ranges).toEqual([
      { start: '01:30', end: '01:59' },
      { start: '18:30', end: '22:59' },
    ])
    expect(result.days.value[1]?.ranges).toEqual([{ start: '12:30', end: '14:59' }])
    expect(result.days.value[0]?.suggestions).toEqual(['01:30', '01:45', '18:30'])
    expect(result.asapAvailable.value).toBe(true)
    expect(result.isAvailable('2026-11-16T02:00:00')).toBe(false)
  })

  it('merges adjacent shifts across midnight and prepares from the next opening after a closure', () => {
    vi.setSystemTime(new Date('2026-11-16T20:50:00Z'))
    const info = branch.activeBranch.branch_info
    info.timing_mode = 'calculated'
    info.working_hours = { monday: open('22:00', '00:00'), tuesday: open('00:00', '03:00') }
    const result = useOrderTime(ref('pickup'))
    expect(result.asapAvailable.value).toBe(true)
    expect(result.days.value[1]?.ranges).toEqual([{ start: '00:15', end: '02:59' }])
    info.working_hours = null
    info.special_hours = { '2026-11-16': closed }
    expect(result.asapAvailable.value).toBe(false)
    expect(result.days.value[1]?.ranges).toEqual([{ start: '00:25', end: '23:59' }])
  })

  it('rejects the spring gap and uses the first occurrence of repeated slots in fall', () => {
    const info = branch.activeBranch.branch_info
    info.timezone = 'Europe/Berlin'
    info.timing_mode = 'calculated'
    vi.setSystemTime(new Date('2027-03-28T00:55:00Z'))
    const spring = useOrderTime(ref('pickup'))
    expect(spring.days.value[0]?.ranges).toEqual([{ start: '03:20', end: '23:59' }])
    expect(spring.isAvailable('2027-03-28T02:30:00')).toBe(false)
    expect(spring.isAvailable('2027-03-28T03:19:00')).toBe(false)

    vi.setSystemTime(new Date('2027-10-30T22:00:00Z'))
    expect(useOrderTime(ref('pickup')).isAvailable('2027-10-31T02:30:00')).toBe(true)
    vi.setSystemTime(new Date('2027-10-31T00:50:00Z'))
    const fall = useOrderTime(ref('pickup'))
    expect(fall.isAvailable('2027-10-31T02:30:00')).toBe(false)
    expect(fall.isAvailable('2027-10-31T03:00:00')).toBe(true)
  })

  it('enforces a 30-day horizon from the branch date and adds travel to preparation', () => {
    vi.setSystemTime(new Date('2026-11-16T21:15:00Z'))
    const info = branch.activeBranch.branch_info
    info.preorder_days = 30
    info.timing_mode = 'calculated'
    info.working_hours = { tuesday: open('10:00', '22:00') }
    expect(useOrderTime(ref('pickup')).days.value[0]?.suggestions[0]).toBe('10:25')
    const delivery = useOrderTime(ref('delivery'), ref(35))
    expect(delivery.days.value[0]?.suggestions[0]).toBe('11:00')
    expect(delivery.days.value.at(-1)?.key).toBe('2026-12-17')
    expect(delivery.isAvailable('2026-12-18T12:00:00')).toBe(false)
  })

  it('removes all availability while intake is paused', () => {
    branch.activeBranch.branch_info.intake.mode = 'paused'
    const result = useOrderTime(ref('delivery'))
    expect(result.days.value.every((day) => day.ranges.length === 0)).toBe(true)
    expect(result.asapAvailable.value).toBe(false)
    expect(result.isAvailable(null)).toBe(false)
    expect(result.fallback()).toBeNull()
  })

  it('keeps ASAP independent when preorders are disabled', () => {
    branch.activeBranch.branch_info.preorder_enabled = false
    const result = useOrderTime(ref('delivery'))
    expect(result.days.value).toEqual([])
    expect(result.asapAvailable.value).toBe(true)
    expect(result.isAvailable(null)).toBe(true)
    expect(result.isAvailable('2026-11-16T11:00:00')).toBe(false)
  })

  it('hides preorders while intake is closed when the setting is off', () => {
    branch.activeBranch.branch_info.preorder_when_closed = false
    branch.activeBranch.branch_info.working_hours = {
      monday: open('11:00', '20:00'),
      tuesday: open('11:00', '20:00'),
    }
    const result = useOrderTime(ref('delivery'))
    expect(result.days.value).toEqual([])
    expect(result.asapAvailable.value).toBe(false)
    branch.activeBranch.branch_info.preorder_when_closed = true
    expect(result.days.value[0]?.ranges).toEqual([{ start: '11:30', end: '19:59' }])
  })

  it('limits scheduled days ahead without changing ASAP', () => {
    branch.activeBranch.branch_info.preorder_days = 0
    const result = useOrderTime(ref('delivery'))
    expect(result.days.value.map((day) => day.key)).toEqual(['2026-11-16'])
    expect(result.isAvailable('2026-11-17T12:00:00')).toBe(false)
    expect(result.asapAvailable.value).toBe(true)
    branch.activeBranch.branch_info.preorder_days = 4
    expect(result.days.value.map((day) => day.key)).toHaveLength(5)
    expect(result.isAvailable('2026-11-20T12:00:00')).toBe(true)
    expect(result.isAvailable('2026-11-21T12:00:00')).toBe(false)
  })
})

describe('checkout time confirmation', () => {
  async function renderSelection(modelValue: string | null) {
    const update = vi.fn()
    const html = await renderToString(
      createSSRApp(OrderTimeSelect, {
        fulfillment: 'delivery',
        orderTime: useOrderTime(ref('delivery')),
        modelValue,
        'onUpdate:modelValue': update,
      }),
    )
    expect(update).not.toHaveBeenCalled()
    return html
  }

  it('offers the next day without selecting it for the customer', async () => {
    branch.activeBranch.branch_info.working_hours = {
      monday: closed,
      tuesday: open('10:00', '22:00'),
    }
    const html = await renderSelection(null)
    expect(html).toContain('order-time-preorder-action')
    expect(html).toContain('order.timeSelect.tomorrow, 10:30')
  })

  it('does not offer a preorder when no times are available', async () => {
    branch.activeBranch.branch_info.preorder_when_closed = false
    branch.activeBranch.branch_info.working_hours = {
      monday: closed,
      tuesday: open('10:00', '22:00'),
    }
    const html = await renderSelection(null)
    expect(html).toContain('order.timeSelect.noSlots')
    expect(html).not.toContain('order-time-preorder-action')
  })

  it('asks for confirmation when a selected time has expired even if ASAP is available', async () => {
    const html = await renderSelection('2026-11-16T09:00:00')
    expect(html).toContain('order.timeSelect.selectionExpired')
    expect(html).toContain('order-time-preorder-action')
  })
})
