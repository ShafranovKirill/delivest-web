import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useToast } from 'primevue/usetoast'
import { getApiErrorMessage } from '@/api/errors'
import type { ActiveOrder } from '@/modules/order'
import { useCartStore, useOpenCart } from '@/modules/cart'

export function useRepeatOrder() {
  const { t } = useI18n()
  const toast = useToast()
  const cartStore = useCartStore()
  const openCart = useOpenCart()
  const repeatingId = ref<string | null>(null)

  function warn(detail: string) {
    toast.add({ severity: 'warn', summary: t('account.orders.repeatOrder'), detail, life: 4000 })
  }

  async function repeat(order: ActiveOrder) {
    if (repeatingId.value) return
    const generation = cartStore.contextGeneration
    repeatingId.value = order.id
    try {
      const result = await cartStore.repeatOrder(order.id)
      if (
        cartStore.contextGeneration !== generation ||
        cartStore.cart?.id !== result.id ||
        cartStore.cart?.revision !== result.revision
      )
        return
      const missing = result.repeat?.skipped.length
      if (cartStore.isEmpty) return warn(t('account.orders.repeatEmpty'))
      if (missing) warn(t('account.orders.repeatPartial'))
      openCart()
    } catch (error) {
      if (cartStore.contextGeneration !== generation) return
      toast.add({
        severity: 'error',
        summary: t('cart.title'),
        detail: getApiErrorMessage(error),
        life: 3000,
      })
    } finally {
      repeatingId.value = null
    }
  }

  return { repeat, repeatingId }
}
