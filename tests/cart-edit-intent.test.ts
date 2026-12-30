import { describe, expect, it } from 'vitest'
import { createCartEditCoordinator, matchesCartEditIntent } from '@/modules/shared/contracts/productRoute'

const intent = {
  branchId: 'branch-a', cartId: 'cart-a', productId: 'product-a', itemKey: 'item-a',
  sessionEpoch: 2, ownerId: 'client-a',
}

describe('cart edit intent', () => {
  it('is consumed once and a failed navigation clears only its own intent', () => {
    const coordinator = createCartEditCoordinator()
    coordinator.set(intent)
    coordinator.clear(intent)
    expect(coordinator.take()).toBeNull()
    coordinator.set(intent)
    coordinator.set({ ...intent, itemKey: 'item-b' })
    coordinator.clear(intent)
    expect(coordinator.take()?.itemKey).toBe('item-b')
    expect(coordinator.take()).toBeNull()
  })

  it('rejects a vanished line or a different checkout identity', () => {
    const context = { ...intent, itemKeys: ['item-a'] }
    expect(matchesCartEditIntent(intent, context)).toBe(true)
    expect(matchesCartEditIntent(intent, { ...context, itemKeys: [] })).toBe(false)
    expect(matchesCartEditIntent(intent, { ...context, sessionEpoch: 3 })).toBe(false)
    expect(matchesCartEditIntent(intent, { ...context, branchId: 'branch-b' })).toBe(false)
  })
})
