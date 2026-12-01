import { expect, it } from 'vitest'
import { formatPausedUntil } from '@/modules/branch/utils/pausedUntil'

it('uses the branch timezone across midnight and the spring DST jump', () => {
  const instant = '2026-03-29T01:30:00Z'
  const berlin = formatPausedUntil(instant, 'en-US', 'Europe/Berlin')
  const newYork = formatPausedUntil(instant, 'en-US', 'America/New_York')
  expect(berlin).toMatch(/March 29.*03:30/)
  expect(newYork).toMatch(/March 28.*09:30/)
})

it('omits the offset during the repeated fall DST hour', () => {
  const first = formatPausedUntil('2026-10-25T00:30:00Z', 'en-US', 'Europe/Berlin')
  const second = formatPausedUntil('2026-10-25T01:30:00Z', 'en-US', 'Europe/Berlin')
  expect(first).toMatch(/October 25.*02:30/)
  expect(first).toBe(second)
  expect(first).not.toMatch(/GMT|CEST|CET/)
})

it('formats Russian dates with the full month in the branch timezone', () => {
  const until = formatPausedUntil('2026-12-01T20:59:00Z', 'ru-RU', 'Europe/Moscow')
  expect(until).toMatch(/^1 декабря.*23:59$/)
})
