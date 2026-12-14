// order.store.ts
import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { OrderService, type Order } from '../api/order.service'
import { useBranchStore } from '@/modules/branch/stores/branch.store'
import { useFranchiseStore } from '@/modules/franchise/stores/franchise.store'
import { useCartStore } from '@/modules/cart/stores/cart.store'
import { getApiErrorCode, getApiErrorMessage } from '@/api/errors'
import { queryClient } from '@/api/client'
import { buildCreateOrderPayload, type OrderFormValues } from '../utils/checkoutPayload'
import { ACTIVE_ORDERS_KEY } from '../composables/useActiveOrdersQuery'
import { MY_ORDERS_KEY } from '@/modules/account/composables/useMyOrdersQuery'
import { ADDRESSES_KEY } from '@/modules/account/composables/useAddressesQuery'
import { t } from '@/i18n'
import { useAuthStore } from '@/modules/auth/stores/auth.store'
import { useMetrikaAnalytics } from '@/modules/analytics/useMetrikaAnalytics'

const PRICE_ERRORS = [
  'price_changed',
  'cart_changed',
  'combo_requires_delivest',
  'promo_unavailable',
  'promo_gift_not_available',
  'payment_amount_changed',
]

export const useOrderStore = defineStore('order', () => {
  const branchStore = useBranchStore()
  const cartStore = useCartStore()
  const authStore = useAuthStore()
  const metrika = useMetrikaAnalytics()

  const isLoading = ref(false)
  const lastCreatedOrder = ref<Order | null>(null)

  const activeStep = ref<number>(1)
  const createdOrderId = ref<string | number | null>(null)
  const errorMessage = ref<string | null>(null)
  let loadVersion = 0
  let submitVersion = 0
  const context = () => `${branchStore.activeBranch?.id ?? ''}:${authStore.sessionEpoch}`
  watch(context, () => resetOrderState(), { flush: 'sync' })

  const notifiedCancellations = new Set<string>()

  function consumeCancellationError(
    order: Pick<Order, 'id' | 'status' | 'cancellation_error_code'>,
  ) {
    if (
      order.status !== 'cancelled' ||
      order.cancellation_error_code !== 'promo_certificate_invalid' ||
      notifiedCancellations.has(order.id)
    )
      return
    notifiedCancellations.add(order.id)
    return order.cancellation_error_code
  }

  function handleStepChange(step: string | number) {
    const numericStep = Number(step)

    if (createdOrderId.value && numericStep !== 3) {
      return
    }

    if (Number(activeStep.value) === 3 && numericStep !== 3) {
      return
    }
    activeStep.value = numericStep
  }

  function resetOrderState() {
    loadVersion++
    submitVersion++
    isLoading.value = false
    activeStep.value = 1
    createdOrderId.value = null
    lastCreatedOrder.value = null
    errorMessage.value = null
  }

  function clearCreatedOrder() {
    loadVersion++
    submitVersion++
    isLoading.value = false
    createdOrderId.value = null
    lastCreatedOrder.value = null
    activeStep.value = 1
    errorMessage.value = null
  }

  async function loadOrder(id: string) {
    const cached = String(createdOrderId.value) === id && lastCreatedOrder.value
    const hadPendingRequest = isLoading.value
    const version = ++loadVersion
    const requestedContext = context()
    submitVersion++
    if (cached && !hadPendingRequest) return
    isLoading.value = true
    errorMessage.value = null
    try {
      const order = await OrderService.getOrder(id)
      if (version !== loadVersion || requestedContext !== context()) return
      lastCreatedOrder.value = order
      createdOrderId.value = order.id
      activeStep.value = 3
    } catch {
      if (version !== loadVersion || requestedContext !== context()) return
      createdOrderId.value = null
      lastCreatedOrder.value = null
      activeStep.value = 1
      errorMessage.value = t('order.success.loadFailed')
    } finally {
      if (version === loadVersion && requestedContext === context()) isLoading.value = false
    }
  }

  async function createOrder(form: OrderFormValues): Promise<Order | void> {
    if (isLoading.value || createdOrderId.value) return

    errorMessage.value = null

    if (cartStore.isEmpty) {
      errorMessage.value = t('errors.codes.cart_is_empty')
      activeStep.value = 1
      return
    }

    const branchId = branchStore.activeBranch?.id || branchStore.getBranchIdFromCookie()
    const cartId = cartStore.cart?.id

    if (!branchId) {
      throw new Error('[OrderStore] branch_id is missing')
    }

    if (!cartId) {
      throw new Error('[OrderStore] cart_id is missing')
    }

    isLoading.value = true
    const version = ++submitVersion
    const requestedContext = context()

    const payload = buildCreateOrderPayload(form, {
      branchId,
      cartId,
      cartRevision: cartStore.cart?.revision ?? undefined,
      expectedTotal: cartStore.totalAmount,
      authenticated: authStore.isAuthenticated,
      persons: useFranchiseStore().cutleryEnabled ? cartStore.cutleryCount : undefined,
    })

    try {
      await metrika.flushIdentity()
      if (version !== submitVersion || requestedContext !== context()) return
      const order = await OrderService.createOrder(payload, cartId)
      if (version !== submitVersion || requestedContext !== context()) {
        if (requestedContext === context() && branchStore.activeBranch?.id === branchId) {
          void cartStore.fetchCart(branchId, true).catch(console.error)
        }
        queryClient.invalidateQueries({ queryKey: ACTIVE_ORDERS_KEY })
        queryClient.invalidateQueries({ queryKey: MY_ORDERS_KEY })
        return
      }
      lastCreatedOrder.value = order
      createdOrderId.value = order.id
      activeStep.value = 3

      cartStore.resetCutleryCount()
      void cartStore.fetchCart(branchId, true).catch((error) => {
        console.error('[OrderStore] Failed to refresh cart after order creation:', error)
      })
      queryClient.invalidateQueries({ queryKey: ACTIVE_ORDERS_KEY })
      queryClient.invalidateQueries({ queryKey: MY_ORDERS_KEY })
      queryClient.invalidateQueries({ queryKey: ADDRESSES_KEY })

      return order
    } catch (error: unknown) {
      if (version !== submitVersion || requestedContext !== context()) return
      const errorCode = getApiErrorCode(error)
      errorMessage.value = getApiErrorMessage(error, t('order.failed'))
      if (errorCode === 'client_auth_required' || errorCode === 'unauthorized') {
        authStore.openModal()
      }
      if (errorCode === 'idempotency_conflict' || errorCode === 'payment_unavailable') {
        queryClient.invalidateQueries({ queryKey: ACTIVE_ORDERS_KEY })
        queryClient.invalidateQueries({ queryKey: MY_ORDERS_KEY })
      }
      if (
        errorCode &&
        [
          'preorder_unavailable',
          'cook_by_in_past',
          'cook_by_outside_hours',
          'branch_closed',
          'branch_paused',
        ].includes(errorCode)
      ) {
        await Promise.all([
          branchStore.refreshBranches().catch(() => null),
          cartStore.fetchCart(branchId, true).catch(() => null),
        ])
      }
      if (errorCode === 'fulfillment_unavailable') {
        await branchStore.refreshBranches().catch(() => null)
      }
      if (errorCode === 'storefront_maintenance') {
        await branchStore.refreshBranches().catch(() => null)
        await useFranchiseStore()
          .init()
          .catch(() => null)
      }
      if (PRICE_ERRORS.includes(errorCode ?? '')) {
        await cartStore.fetchCart(branchId, true).catch(() => null)
      }
      throw error
    } finally {
      if (version === submitVersion && requestedContext === context()) isLoading.value = false
    }
  }

  return {
    isLoading,
    lastCreatedOrder,
    activeStep,
    createdOrderId,
    errorMessage,
    consumeCancellationError,
    handleStepChange,
    resetOrderState,
    clearCreatedOrder,
    loadOrder,
    createOrder,
  }
})
