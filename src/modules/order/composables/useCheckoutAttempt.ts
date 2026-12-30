import { computed, shallowRef } from 'vue'
import type { CreateOrderPayload } from '../api/order.service'

export interface CheckoutAttempt {
  branchId: string
  key: string
  payload: CreateOrderPayload
}

interface StoredCheckoutAttempt extends CheckoutAttempt {
  owner: string
}

const storageKey = 'checkout-attempt-v1'

function readAttempt(): StoredCheckoutAttempt | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null')
    if (
      typeof saved?.owner === 'string' &&
      typeof saved.branchId === 'string' &&
      typeof saved.key === 'string' &&
      saved.payload?.branch_id === saved.branchId &&
      saved.payload?.cart_id === saved.key
    ) return saved
  } catch {
    // An in-memory attempt remains usable when storage is disabled.
  }
  return null
}

export function useCheckoutAttempt(owner: () => string, branchId: () => string | undefined) {
  const savedAttempt = shallowRef(readAttempt())
  const pendingAttempt = computed(() => {
    const attempt = savedAttempt.value
    return attempt?.owner === owner() && attempt.branchId === branchId() ? attempt : null
  })

  function saveAttempt(attempt: CheckoutAttempt | null) {
    const saved = attempt ? { ...attempt, owner: owner() } : null
    savedAttempt.value = saved
    try {
      if (saved) sessionStorage.setItem(storageKey, JSON.stringify(saved))
      else sessionStorage.removeItem(storageKey)
    } catch {
      // The in-memory attempt remains usable when storage is disabled.
    }
  }

  return { pendingAttempt, saveAttempt }
}
