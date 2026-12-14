import { formatClock, wallClock } from './zonedTime'

export function formatPausedUntil(
  value: string,
  locale: string,
  zone?: string | null,
): string | null {
  const instant = new Date(value)
  if (Number.isNaN(instant.getTime())) return null

  return formatClock(wallClock(zone, instant), locale, {
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  })
}
