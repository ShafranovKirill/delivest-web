import type { components } from '@/api/types'

export type ActiveOrder = components['schemas']['ActiveOrder']
export type OrdersPage = { data: ActiveOrder[]; next_cursor: string | null }
