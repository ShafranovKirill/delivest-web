import type { InjectionKey } from 'vue'

export const PRODUCT_QUERY_KEY = 'product'

export type CartEditIntent = {
  branchId: string
  cartId: string
  productId: string
  itemKey: string
  sessionEpoch: number
  ownerId: string
}

export type CartEditCoordinator = {
  set: (intent: CartEditIntent) => void
  take: () => CartEditIntent | null
  clear: (intent: CartEditIntent) => void
}

export const cartEditCoordinatorKey: InjectionKey<CartEditCoordinator> = Symbol('cartEditCoordinator')

export function createCartEditCoordinator(): CartEditCoordinator {
  let current: CartEditIntent | null = null
  return {
    set(intent) { current = intent },
    take() {
      const intent = current
      current = null
      return intent
    },
    clear(intent) {
      if (current === intent) current = null
    },
  }
}

export function matchesCartEditIntent(
  intent: CartEditIntent,
  context: Omit<CartEditIntent, 'itemKey'> & { itemKeys: readonly string[] },
) {
  return intent.branchId === context.branchId && intent.cartId === context.cartId &&
    intent.productId === context.productId && intent.sessionEpoch === context.sessionEpoch &&
    intent.ownerId === context.ownerId && context.itemKeys.includes(intent.itemKey)
}
