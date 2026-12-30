import { AxiosError, AxiosHeaders } from 'axios'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import type { OrderFormValues } from '@/modules/order/utils/checkoutPayload'

const fetchCart = vi.fn().mockResolvedValue(undefined)
const resetCutleryCount = vi.fn()
const createOrder = vi.fn()
const invalidateQueries = vi.fn()
const auth = reactive({
  client: { id: 'client-a' },
  sessionEpoch: 1,
  isAuthenticated: true,
  openModal: vi.fn(),
})
const cart = {
  isEmpty: false,
  cart: { id: 'cart-a', revision: 'rev-a' },
  totalAmount: 59000,
  cutleryCount: 0,
  fetchCart,
  resetCutleryCount,
}

const form: OrderFormValues = {
  customer_name: 'Customer',
  customer_phone: '+79990001122',
  fulfillment_type: 'pickup',
  payment_method: 'online',
  cash_given: null,
  spend_points: 0,
  confirmed_payment_total: 59000,
  comment: '',
  cook_by: null,
  address: null,
  call_operator_for_address: false,
}

vi.mock('@/modules/branch/stores/branch.store', () => ({
  useBranchStore: () => ({
    activeBranch: { id: 'branch-a' },
    getBranchIdFromCookie: () => null,
    refreshBranches: vi.fn().mockResolvedValue(undefined),
  }),
}))
vi.mock('@/modules/franchise/stores/franchise.store', () => ({
  useFranchiseStore: () => ({
    cutleryEnabled: false,
    init: vi.fn().mockResolvedValue(undefined),
  }),
}))
vi.mock('@/modules/cart/stores/cart.store', () => ({ useCartStore: () => cart }))
vi.mock('@/modules/auth/stores/auth.store', () => ({
  useAuthStore: () => auth,
}))
vi.mock('@/modules/analytics/useMetrikaAnalytics', () => ({
  useMetrikaAnalytics: () => ({ flushIdentity: vi.fn().mockResolvedValue(undefined) }),
}))
vi.mock('@/modules/order/api/order.service', () => ({ OrderService: { createOrder } }))
vi.mock('@/api/client', () => ({ queryClient: { invalidateQueries } }))
vi.mock('@/i18n', () => ({ t: (key: string) => key, i18n: { global: { te: () => true } } }))

const { useOrderStore } = await import('@/modules/order/stores/order.store')

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  auth.client = { id: 'client-a' }
  auth.sessionEpoch = 1
  cart.isEmpty = false
  cart.cart = { id: 'cart-a', revision: 'rev-a' }
  createOrder.mockResolvedValue({ id: 'order-a', awaiting_payment: true, branch_id: 'branch-a' })
})

afterEach(() => vi.unstubAllGlobals())

describe('pending order cart lifecycle', () => {
  it('resumes an online attempt after reload and clears it on a session change or success', async () => {
    const storage = new Map<string, string>()
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    })
    const timeout = new AxiosError('timed out', 'ECONNABORTED')
    createOrder.mockRejectedValueOnce(timeout).mockRejectedValueOnce(timeout)
    await useOrderStore().createOrder(form)

    setActivePinia(createPinia())
    const restored = useOrderStore()
    expect(restored.needsVerification).toBe(true)
    createOrder.mockResolvedValueOnce({
      id: 'order-a',
      awaiting_payment: true,
      payment: { confirmation_url: 'https://example.test/confirm' },
    })
    await expect(restored.verifyOrder()).resolves.toMatchObject({
      id: 'order-a',
      payment: { confirmation_url: 'https://example.test/confirm' },
    })
    expect(createOrder.mock.calls[2]).toEqual(createOrder.mock.calls[0])
    expect(createOrder.mock.calls[2]?.[0]).toMatchObject({
      expected_total: 59000,
      confirmed_payment_total: 59000,
    })
    expect(storage.size).toBe(0)

    restored.resetOrderState()
    createOrder.mockRejectedValueOnce(timeout).mockRejectedValueOnce(timeout)
    await restored.createOrder(form)
    expect(restored.needsVerification).toBe(true)
    auth.sessionEpoch++
    expect(restored.needsVerification).toBe(false)
    expect(storage.size).toBe(0)
  })

  it('refreshes the consumed cart immediately while the payment is pending', async () => {
    const store = useOrderStore()
    const result = await store.createOrder(form)
    expect(result).toMatchObject({ id: 'order-a', awaiting_payment: true })
    expect(resetCutleryCount).toHaveBeenCalledOnce()
    expect(fetchCart).toHaveBeenCalledWith('branch-a', true)
  })

  it('checks the submitted order with the original snapshot after the cart is replaced', async () => {
    const timeout = new AxiosError('timed out', 'ECONNABORTED')
    createOrder.mockRejectedValueOnce(timeout).mockRejectedValueOnce(timeout)
    const store = useOrderStore()

    await expect(store.createOrder(form)).resolves.toBeUndefined()
    expect(store.needsVerification).toBe(true)
    expect(createOrder).toHaveBeenCalledTimes(2)

    cart.cart = { id: 'cart-b', revision: 'rev-b' }
    cart.isEmpty = true
    store.resetOrderState()
    await store.createOrder({ ...form, comment: 'new draft' })
    expect(createOrder).toHaveBeenCalledTimes(2)

    await expect(store.verifyOrder()).resolves.toMatchObject({ id: 'order-a' })
    expect(createOrder.mock.calls).toEqual([
      createOrder.mock.calls[0],
      createOrder.mock.calls[0],
      createOrder.mock.calls[0],
    ])
    expect(createOrder).toHaveBeenLastCalledWith(
      expect.objectContaining({ cart_id: 'cart-a', cart_revision: 'rev-a', comment: null }),
      'cart-a',
    )
    expect(store.needsVerification).toBe(false)
  })

  it('keeps a definite checkout rejection on the form without replaying it', async () => {
    const headers = new AxiosHeaders()
    const maintenance = new AxiosError('maintenance', 'ERR_BAD_RESPONSE', undefined, undefined, {
      status: 503,
      statusText: 'Service Unavailable',
      headers,
      config: { headers },
      data: { error: 'storefront_maintenance' },
    })
    createOrder.mockRejectedValueOnce(maintenance)
    const store = useOrderStore()

    await expect(store.createOrder(form)).rejects.toBe(maintenance)
    expect(createOrder).toHaveBeenCalledOnce()
    expect(store.needsVerification).toBe(false)
  })

  it('refreshes the same delivery quote after a changed payment amount', async () => {
    const headers = new AxiosHeaders()
    const changed = new AxiosError('changed', 'ERR_BAD_RESPONSE', undefined, undefined, {
      status: 409,
      statusText: 'Conflict',
      headers,
      config: { headers },
      data: { error: 'payment_amount_changed' },
    })
    createOrder.mockRejectedValueOnce(changed)

    await expect(useOrderStore().createOrder(form)).rejects.toBe(changed)
    expect(fetchCart).toHaveBeenCalledWith('branch-a', true)
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['delivery-quote', 'branch-a'] })
    expect(createOrder).toHaveBeenCalledOnce()
  })
})

it('reports a rejected certificate once per cancelled order across repeated responses', () => {
  const store = useOrderStore()
  const rejected = {
    id: 'a',
    status: 'cancelled',
    cancellation_error_code: 'promo_certificate_invalid',
  } as const
  expect(store.consumeCancellationError({ ...rejected, status: 'created' })).toBeUndefined()
  expect(store.consumeCancellationError({ id: 'a', status: 'cancelled' })).toBeUndefined()
  expect(store.consumeCancellationError(rejected)).toBe('promo_certificate_invalid')
  expect(store.consumeCancellationError({ ...rejected })).toBeUndefined()
  expect(store.consumeCancellationError({ ...rejected, id: 'b' })).toBe('promo_certificate_invalid')
})
