// order.store.ts
import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue'
import axios from 'axios'
import { OrderService, type CreateOrderPayload, type Order } from '../api/order.service'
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
import { DELIVERY_QUOTE_KEY } from '@/modules/fulfillment'

const PRICE_ERRORS = [
  'price_changed',
  'cart_changed',
  'combo_requires_delivest',
  'promo_unavailable',
  'promo_gift_not_available',
  'payment_amount_changed',
]

interface CheckoutAttempt {
  branchId: string
  key: string
  payload: CreateOrderPayload
}

interface StoredCheckoutAttempt extends CheckoutAttempt {
  owner: string
}

const checkoutAttemptKey = 'checkout-attempt-v1'

function readCheckoutAttempt(): StoredCheckoutAttempt | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(checkoutAttemptKey) ?? 'null')
    if (
      typeof saved?.owner === 'string' &&
      typeof saved.branchId === 'string' &&
      typeof saved.key === 'string' &&
      saved.payload?.branch_id === saved.branchId &&
      saved.payload?.cart_id === saved.key
    ) {
      return saved
    }
  } catch {
    // Checkout can still retry within this page when storage is unavailable.
  }
  return null
}

function isUncertainCheckoutError(error: unknown) {
  if (!axios.isAxiosError(error)) return false
  const status = error.response?.status
  return (
    !status ||
    status === 408 ||
    (status >= 500 && getApiErrorCode(error) !== 'storefront_maintenance')
  )
}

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
  const savedAttempt = shallowRef(readCheckoutAttempt())
  const branchId = () => branchStore.activeBranch?.id ?? branchStore.getBranchIdFromCookie()
  const owner = () => authStore.client?.id ?? 'guest'
  const pendingAttempt = computed(() => {
    const attempt = savedAttempt.value
    if (attempt?.owner === owner() && attempt.branchId === branchId()) return attempt
    return null
  })
  const sendingInitialRequest = ref(false)
  const needsVerification = computed(
    () => pendingAttempt.value !== null && !sendingInitialRequest.value,
  )
  let loadVersion = 0
  let submitVersion = 0
  const context = () => `${branchId() ?? ''}:${authStore.sessionEpoch}:${owner()}`
  watch(context, resetOrderState, { flush: 'sync' })
  watch([() => authStore.sessionEpoch, owner], () => saveAttempt(null), { flush: 'sync' })

  function saveAttempt(attempt: CheckoutAttempt | null) {
    const saved = attempt ? { ...attempt, owner: owner() } : null
    savedAttempt.value = saved
    try {
      if (saved) sessionStorage.setItem(checkoutAttemptKey, JSON.stringify(saved))
      else sessionStorage.removeItem(checkoutAttemptKey)
    } catch {
      // The in-memory attempt remains available when storage is disabled.
    }
  }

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
    sendingInitialRequest.value = false
    activeStep.value = 1
    createdOrderId.value = null
    lastCreatedOrder.value = null
    errorMessage.value = null
  }

  function clearCreatedOrder() {
    resetOrderState()
  }

  async function loadOrder(id: string) {
    const cached = String(createdOrderId.value) === id && lastCreatedOrder.value
    const hadPendingRequest = isLoading.value
    const version = ++loadVersion
    const requestedContext = context()
    submitVersion++
    sendingInitialRequest.value = false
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
    if (
      isLoading.value ||
      createdOrderId.value ||
      pendingAttempt.value ||
      authStore.sessionChanging
    )
      return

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

    const payload = buildCreateOrderPayload(form, {
      branchId,
      cartId,
      cartRevision: cartStore.cart?.revision ?? undefined,
      expectedTotal: cartStore.totalAmount,
      authenticated: authStore.isAuthenticated,
      persons: useFranchiseStore().cutleryEnabled ? cartStore.cutleryCount : undefined,
    })

    return submitAttempt({ branchId, key: cartId, payload }, false)
  }

  async function verifyOrder(): Promise<Order | void> {
    if (
      isLoading.value ||
      createdOrderId.value ||
      !pendingAttempt.value ||
      authStore.sessionChanging
    )
      return
    return submitAttempt(pendingAttempt.value, true)
  }

  async function submitAttempt(
    attempt: CheckoutAttempt,
    verifying: boolean,
  ): Promise<Order | void> {
    const { branchId, key, payload } = attempt
    isLoading.value = true
    errorMessage.value = null
    const version = ++submitVersion
    const requestedContext = context()
    const isCurrent = () => version === submitVersion && requestedContext === context()

    try {
      if (!verifying) {
        await metrika.flushIdentity()
        if (!isCurrent()) return
        sendingInitialRequest.value = true
        saveAttempt(attempt)
      }

      let order: Order
      try {
        order = await OrderService.createOrder(payload, key)
      } catch (error) {
        if (verifying || !isUncertainCheckoutError(error)) throw error
        if (!isCurrent()) return
        sendingInitialRequest.value = false
        verifying = true
        order = await OrderService.createOrder(payload, key)
      }

      if (!isCurrent()) {
        if (requestedContext === context() && branchStore.activeBranch?.id === branchId) {
          void cartStore.fetchCart(branchId, true).catch(console.error)
        }
        queryClient.invalidateQueries({ queryKey: ACTIVE_ORDERS_KEY })
        queryClient.invalidateQueries({ queryKey: MY_ORDERS_KEY })
        return
      }
      saveAttempt(null)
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
      if (!isCurrent()) return
      const errorCode = getApiErrorCode(error)
      const status = axios.isAxiosError(error) ? error.response?.status : undefined
      if (
        verifying &&
        (isUncertainCheckoutError(error) || !errorCode || [401, 403, 429].includes(status ?? 0))
      ) {
        queryClient.invalidateQueries({ queryKey: ACTIVE_ORDERS_KEY })
        queryClient.invalidateQueries({ queryKey: MY_ORDERS_KEY })
        return
      }
      saveAttempt(null)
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
      if (errorCode === 'payment_amount_changed') {
        void queryClient.invalidateQueries({ queryKey: [DELIVERY_QUOTE_KEY, branchId] })
      }
      throw error
    } finally {
      if (isCurrent()) {
        sendingInitialRequest.value = false
        isLoading.value = false
      }
    }
  }

  return {
    isLoading,
    lastCreatedOrder,
    activeStep,
    createdOrderId,
    errorMessage,
    consumeCancellationError,
    needsVerification,
    handleStepChange,
    resetOrderState,
    clearCreatedOrder,
    loadOrder,
    createOrder,
    verifyOrder,
  }
})
