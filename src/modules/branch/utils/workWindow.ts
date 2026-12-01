import type { WorkingHoursMap } from '../composables/useBranchSchedule'
import {
  addDays as addWallDays,
  addMinutes as addWallMinutes,
  atMinutes as wallAtMinutes,
  compare,
  fromClockMinutes,
  isoDate,
  type WallClock,
} from './zonedTime'

export type SpecialHoursMap = WorkingHoursMap

export interface WorkWindow {
  open: WallClock
  close: WallClock
  explicitCutoff?: true
}

type WindowKind = 'hours' | 'intake'

const DAY_MINUTES = 24 * 60
const dayKeys = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']

export const atMinutes = wallAtMinutes
export const addDays = addWallDays

function parseClock(value: string | null | undefined): number | null {
  const match = value?.match(/^(\d{1,2}):(\d{2})/)
  if (!match) return null
  return Number(match[1]) * 60 + Number(match[2])
}

export function workWindow(
  hours: WorkingHoursMap | null,
  day: WallClock,
  lastMinute = DAY_MINUTES,
  special: SpecialHoursMap | null = null,
  kind: WindowKind = 'hours',
): WorkWindow | null {
  const exception = special?.[isoDate(day)]
  if (!hours && !exception) {
    return { open: atMinutes(day, 0), close: atMinutes(day, lastMinute) }
  }

  const schedule = exception ?? hours?.[dayKeys[day.weekday]!]
  if (!schedule?.enabled) return null

  const open = parseClock(schedule.open) ?? 0
  const cutoff =
    kind === 'intake' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(schedule.order_until ?? '')
      ? parseClock(schedule.order_until)
      : null
  const close = cutoff ?? parseClock(schedule.close) ?? lastMinute
  return {
    open: atMinutes(day, open),
    close: atMinutes(day, close <= open ? close + DAY_MINUTES : close),
    ...(cutoff === null ? {} : { explicitCutoff: true }),
  }
}

export function hasExplicitIntakeAt(
  hours: WorkingHoursMap | null,
  at: WallClock,
  special: SpecialHoursMap | null,
): boolean {
  return [addDays(at, -1), at].some((day) => {
    const window = workWindow(hours, day, DAY_MINUTES, special, 'intake')
    return !!window?.explicitCutoff && contains(window, at)
  })
}

function contains(window: WorkWindow | null, at: WallClock): boolean {
  return !!window && compare(at, window.open) >= 0 && compare(at, window.close) < 0
}

export function isOpenAt(
  hours: WorkingHoursMap | null,
  at: WallClock,
  special: SpecialHoursMap | null = null,
  kind: WindowKind = 'hours',
): boolean {
  return [addDays(at, -1), at].some((day) =>
    contains(workWindow(hours, day, DAY_MINUTES, special, kind), at),
  )
}

export function nextOpening(
  hours: WorkingHoursMap | null,
  from: WallClock,
  daysAhead = 7,
  special: SpecialHoursMap | null = null,
  kind: WindowKind = 'hours',
): WallClock | null {
  for (let offset = 0; offset <= daysAhead; offset++) {
    const window = workWindow(hours, addDays(from, offset), DAY_MINUTES, special, kind)
    if (window && compare(window.open, from) > 0) return window.open
  }
  return null
}

export { addWallMinutes as addMinutes, compare, fromClockMinutes }
