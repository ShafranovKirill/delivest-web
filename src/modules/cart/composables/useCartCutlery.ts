import { computed, ref, watch, type Ref } from 'vue'
import type { Cart } from '../api/cart.service'

export function useCartCutlery(
  cart: Ref<Cart | null>,
  totalAmount: Ref<number>,
  isEmpty: Ref<boolean>,
  initialized: Ref<boolean>,
  enabled: Ref<boolean>,
  branchId: () => string,
  ownerId: () => string,
) {
  const cutlerySelection = ref<{
    cartId: string
    branchId: string
    ownerId: string
    quantity: number
  } | null>(null)

  const cutleryCount = computed(() => {
    if (!enabled.value || isEmpty.value) return 0
    const selection = cutlerySelection.value
    if (selection && selection.cartId === cart.value?.id &&
        selection.branchId === branchId() && selection.ownerId === ownerId())
      return selection.quantity
    return Math.min(99, Math.max(1, Math.ceil(totalAmount.value / 100_000)))
  })

  function setCutleryCount(quantity: number) {
    if (!enabled.value || isEmpty.value || !cart.value?.id || !Number.isFinite(quantity)) return
    cutlerySelection.value = {
      cartId: cart.value.id,
      branchId: branchId(),
      ownerId: ownerId(),
      quantity: Math.min(99, Math.max(0, Math.trunc(quantity))),
    }
  }

  function resetCutleryCount() {
    cutlerySelection.value = null
  }

  watch([() => cart.value?.id, isEmpty, initialized], () => {
    if (initialized.value && (!cart.value?.id || isEmpty.value ||
        cutlerySelection.value?.cartId !== cart.value.id)) resetCutleryCount()
  }, { flush: 'sync' })

  return { cutlerySelection, cutleryCount, setCutleryCount, resetCutleryCount }
}
