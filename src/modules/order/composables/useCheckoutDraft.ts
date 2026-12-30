import { watch, type Ref } from 'vue'
import type { CheckoutDraft } from '../utils/checkoutPayload'

const storageKey = 'checkout-draft'

interface DraftContext {
  owner: Ref<string>
  sessionEpoch: Ref<number>
  authRequired: Ref<boolean>
  cartId: Ref<string | undefined>
  branchId: Ref<string | undefined>
  customerName: Ref<string>
  customerPhone: Ref<string>
  form: CheckoutDraft
  pickupKind: Ref<'pickup' | 'dine_in'>
  restorePickupKind: (branchId: string, kind: 'pickup' | 'dine_in') => void
  useStars: Ref<boolean>
}

export function useCheckoutDraft(context: DraftContext) {
  const {
    owner, sessionEpoch, authRequired, cartId, branchId, customerName,
    customerPhone, form, pickupKind, restorePickupKind, useStars,
  } = context
  let restoredCartId: string | null = null

  watch([sessionEpoch, owner], () => {
    restoredCartId = null
    form.customer_name = customerName.value
    form.customer_phone = customerPhone.value
    form.comment = ''
    form.cook_by = null
    form.cash_given = null
    useStars.value = false
    try { sessionStorage.removeItem(storageKey) } catch { /* Storage is optional. */ }
  }, { flush: 'sync' })

  watch([cartId, branchId], ([nextCart, nextBranch]) => {
    if (!authRequired.value || !nextCart || !nextBranch || nextCart === restoredCartId) return
    restoredCartId = nextCart
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null')
      if (saved?.owner === owner.value && saved?.branchId === nextBranch && saved?.cartId === nextCart) {
        const savedForm = { ...saved.form }
        delete savedForm.call_operator_for_address
        Object.assign(form, savedForm)
        if (saved.pickupKind === 'pickup' || saved.pickupKind === 'dine_in')
          restorePickupKind(nextBranch, saved.pickupKind)
        useStars.value = saved.useStars === true
      } else if (saved) {
        sessionStorage.removeItem(storageKey)
      }
    } catch {
      // Checkout remains available when storage is unavailable.
    }
  }, { immediate: true })

  watch([form, pickupKind, useStars], () => {
    if (!authRequired.value || !cartId.value || !branchId.value) return
    try {
      sessionStorage.setItem(storageKey, JSON.stringify({
        owner: owner.value,
        branchId: branchId.value,
        cartId: cartId.value,
        form,
        pickupKind: pickupKind.value,
        useStars: useStars.value,
      }))
    } catch {
      // Checkout remains available when storage is unavailable.
    }
  }, { deep: true })
}
