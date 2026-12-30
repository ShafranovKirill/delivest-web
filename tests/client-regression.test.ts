import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { reactive, nextTick, effectScope, ref } from 'vue'
import { emptyDeliveryAddress } from '@/modules/fulfillment/utils/deliveryAddress'
const session = vi.hoisted(() => ({ pending: null as Promise<unknown> | null }))

function memoryStorage(): Storage {
  const entries = new Map<string, string>()
  return {
    get length() {
      return entries.size
    },
    clear: () => entries.clear(),
    getItem: (key) => entries.get(key) ?? null,
    key: (index) => [...entries.keys()][index] ?? null,
    removeItem: (key) => {
      entries.delete(key)
    },
    setItem: (key, value) => {
      entries.set(key, value)
    },
  }
}
Object.defineProperty(globalThis, 'sessionStorage', { value: memoryStorage() })
Object.defineProperty(globalThis, 'localStorage', { value: memoryStorage() })

const branch = reactive({
  activeBranch: { id: 'A' } as { id: string } | null,
  requiresCoordinates: false,
  operatorAddress: false,
})
const auth = reactive<{ sessionEpoch: number; sessionChanging: boolean; client: { id: string } | null }>({
  sessionEpoch: 0,
  sessionChanging: false,
  client: null,
})
const getCart = vi.fn()
const addItem = vi.fn()
const removeItem = vi.fn()
const setFulfillment = vi.fn()
const startCall = vi.fn()
const confirmCode = vi.fn()
const checkCall = vi.fn()
let quoteOptions: { queryKey: { value: unknown[] }; queryFn: (context: { queryKey: unknown[]; signal: AbortSignal }) => Promise<unknown> } | undefined
const runQuote = () => quoteOptions!.queryFn({ queryKey: quoteOptions!.queryKey.value, signal: new AbortController().signal })
const requestQuote = vi.fn()
const quoteData = ref<{ status: string; price: number } | null>(null)
const quoteFetching = ref(false)
const quotePending = ref(false)
const quoteError = ref(false)

vi.mock('@/modules/branch/stores/branch.store', () => ({ useBranchStore: () => branch }))
vi.mock('@/modules/auth/stores/auth.store', () => ({ useAuthStore: () => auth }))
vi.mock('@/modules/franchise/stores/franchise.store', () => ({
  useFranchiseStore: () => ({ addressMap: false }),
}))
vi.mock('@/modules/cart/api/cart.service', () => ({
  CartService: { getCart, addItem, removeItem, setFulfillment },
}))
vi.mock('@/api/storefront', () => ({ pendingPrivateSession: () => session.pending }))
vi.mock('@/api/errors', () => ({ getApiErrorCode: () => null }))
vi.mock('@/api/socket', () => ({ getSocket: vi.fn() }))
vi.mock('@/i18n', () => ({ t: (key: string) => key }))
vi.mock('@/modules/auth/api/auth.service', () => ({
  AuthService: { startCall, confirmCode, checkCall },
}))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@tanstack/vue-query', () => ({
  useQuery: (options: typeof quoteOptions) => {
    quoteOptions = options
    return {
      data: quoteData,
      isFetching: quoteFetching,
      isPending: quotePending,
      isError: quoteError,
    }
  },
}))
vi.mock('@/modules/fulfillment/api/delivery.service', () => ({
  DeliveryService: { quote: requestQuote },
}))
vi.mock('@/modules/fulfillment/utils/fulfillmentMethods', () => ({
  fulfillmentMethods: () => ['delivery', 'pickup'],
}))

const { useCartStore } = await import('@/modules/cart/stores/cart.store')
const { useFulfillmentStore } = await import('@/modules/fulfillment/stores/fulfillment.store')
Object.defineProperty(globalThis, 'document', {
  value: { addEventListener: vi.fn(), removeEventListener: vi.fn(), visibilityState: 'visible' },
})
const { useCallConfirmation } = await import('@/modules/auth/composables/useCallConfirmation')
const { useDeliveryQuote } = await import('@/modules/fulfillment/composables/useDeliveryQuote')
const { useCheckoutFulfillmentSync } = await import('@/modules/order/composables/useCheckoutFulfillmentSync')

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((done, fail) => {
    resolve = done
    reject = fail
  })
  return { promise, resolve, reject }
}
function cart(id: string, quantity = 0) {
  return {
    id,
    items: quantity ? [{ key: 'item', product_id: 'p', quantity }] : [],
    total_quantity: quantity,
    total_amount: 100 * quantity,
  }
}

beforeEach(() => {
  setActivePinia(createPinia())
  branch.activeBranch = { id: 'A' }
  branch.requiresCoordinates = false
  branch.operatorAddress = false
  auth.sessionEpoch = 0
  auth.sessionChanging = false
  auth.client = null
  getCart.mockReset()
  addItem.mockReset()
  removeItem.mockReset()
  setFulfillment.mockReset()
  startCall.mockReset()
  confirmCode.mockReset()
  checkCall.mockReset()
  sessionStorage.clear()
  localStorage.clear()
  quoteData.value = null
  quoteFetching.value = false
  quotePending.value = false
  quoteError.value = false
  requestQuote.mockReset()
  session.pending = null
})

describe('delivery quote freshness', () => {
  it('uses the current cart total in key, request, and returned subtotal', async () => {
    getCart.mockResolvedValue(cart('A-cart', 2))
    const cartStore = useCartStore()
    await cartStore.fetchCart('A')
    const address = ref({ latitude: 1, longitude: 2, city: 'A', street: 'Main', house: '7' })
    const quote = useDeliveryQuote(() => cartStore.totalAmount, () => address.value as never)
    expect(quoteOptions?.queryKey.value.at(-1)).toBe(200)
    expect(quote.subtotal.value).toBe(200)
    requestQuote.mockResolvedValue({ status: 'ok', price: 25 })
    await runQuote()
    expect(requestQuote).toHaveBeenLastCalledWith('A', null, null, 200, expect.any(AbortSignal))
    getCart.mockResolvedValue(cart('A-cart', 3))
    await cartStore.fetchCart('A', true)
    expect(quoteOptions?.queryKey.value.at(-1)).toBe(300)
    expect(quote.subtotal.value).toBe(300)
    await runQuote()
    expect(requestQuote).toHaveBeenLastCalledWith('A', null, null, 300, expect.any(AbortSignal))
  })
  it('hides a previous quote while a changed address or cart is pending', async () => {
    branch.requiresCoordinates = true
    getCart.mockResolvedValue(cart('A-cart', 1))
    const cartStore = useCartStore()
    await cartStore.fetchCart('A')
    const address = ref({ latitude: 1, longitude: 2, city: 'A', street: 'Main', house: '7' })
    quoteData.value = { status: 'ok', price: 100 }
    const quote = useDeliveryQuote(() => cartStore.totalAmount, () => address.value as never)
    const oldKey = JSON.stringify(quoteOptions?.queryKey.value)
    expect(quote.price.value).toBe(100)
    address.value = { latitude: 3, longitude: 4, city: 'B', street: 'Second', house: '9' }
    quoteFetching.value = true
    expect(JSON.stringify(quoteOptions?.queryKey.value)).not.toBe(oldKey)
    expect(quote.price.value).toBeNull()
    expect(quote.blocked.value).toBe(true)
    quoteFetching.value = false
    quoteData.value = { status: 'ok', price: 150 }
    expect(quote.price.value).toBe(150)
  })

  it('quotes a manual address by subtotal without coordinates', async () => {
    const address = ref({
      latitude: 55.75,
      longitude: 37.61,
      city: 'A',
      street: 'Main',
      house: '7',
    })
    const quote = useDeliveryQuote(() => 0, () => address.value as never)
    expect(quote.ready.value).toBe(true)
    expect(quoteOptions?.queryKey.value.slice(3, 5)).toEqual([null, null])
    requestQuote.mockResolvedValue({ status: 'ok', price: 100 })
    await runQuote()
    expect(requestQuote).toHaveBeenCalledWith('A', null, null, 0, expect.any(AbortSignal))
  })

  it('hides a cached quote after a request error and a branch change', () => {
    const address = ref({ latitude: 1, longitude: 2, city: 'A', street: 'Main', house: '7' })
    quoteData.value = { status: 'ok', price: 100 }
    const quote = useDeliveryQuote(() => 0, () => address.value as never)
    expect(quote.price.value).toBe(100)
    quoteError.value = true
    expect(quote.quote.value).toBeNull()
    expect(quote.blocked.value).toBe(true)
    quoteError.value = false
    branch.activeBranch = { id: 'B' }
    quoteFetching.value = true
    expect(quote.price.value).toBeNull()
  })
})

describe('call confirmation attempts', () => {
  it('ignores late start success after reset and a newer start', async () => {
    const old = deferred<{ confirmation_id: string; expires_in: number }>()
    startCall
      .mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce({ confirmation_id: 'new', expires_in: 30 })
    const scope = effectScope()
    const confirmation = scope.run(() => useCallConfirmation(vi.fn()))!
    const pending = confirmation.start('old')
    confirmation.reset()
    const current = confirmation.start('new')
    await current
    old.resolve({ confirmation_id: 'old', expires_in: 30 })
    await pending
    expect(confirmation.confirmation.value?.confirmation_id).toBe('new')
    scope.stop()
  })

  it('ignores late start error after dispose', async () => {
    const old = deferred<{ confirmation_id: string; expires_in: number }>()
    startCall.mockReturnValue(old.promise)
    const scope = effectScope()
    const confirmation = scope.run(() => useCallConfirmation(vi.fn()))!
    const pending = confirmation.start('old')
    scope.stop()
    old.resolve({ confirmation_id: 'old', expires_in: 30 })
    await pending
    expect(confirmation.confirmation.value).toBeNull()
    expect(confirmation.isStarting.value).toBe(false)
  })

  it('ignores a late error from the old attempt after a new start', async () => {
    const old = deferred<{ confirmation_id: string; expires_in: number }>()
    startCall
      .mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce({ confirmation_id: 'new', expires_in: 30 })
    const scope = effectScope()
    const confirmation = scope.run(() => useCallConfirmation(vi.fn()))!
    const pending = confirmation.start('old')
    confirmation.reset()
    await confirmation.start('new')
    old.reject(new Error('Old network failure'))
    await pending
    expect(confirmation.confirmation.value?.confirmation_id).toBe('new')
    expect(confirmation.errorMessage.value).toBeNull()
    scope.stop()
  })
})

describe('cart response ownership', () => {
  it('checkout freshness expires after five seconds without a reactive clock', async () => {
    vi.useFakeTimers()
    try {
      const store = useCartStore()
      store.setSessionCart(cart('existing-cart') as never)
      expect(store.hasFreshCart()).toBe(true)
      vi.advanceTimersByTime(5_001)
      expect(store.hasFreshCart()).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })
  it('first add waits for a private session and creates a cart after its null response', async () => {
    const privateRequest = deferred<unknown>()
    session.pending = privateRequest.promise
    getCart.mockResolvedValue(cart('new-cart'))
    addItem.mockResolvedValue(cart('new-cart', 1))
    const store = useCartStore()
    const adding = store.addItem('p')
    await Promise.resolve()
    expect(getCart).not.toHaveBeenCalled()
    privateRequest.resolve({ cart: null })
    await adding
    expect(getCart).toHaveBeenCalledOnce()
    expect(addItem).toHaveBeenCalledWith('new-cart', 'p', undefined)
    expect(store.totalQuantity).toBe(1)
  })
  it('first add reuses an existing cart returned by a private session', async () => {
    const privateRequest = deferred<unknown>()
    session.pending = privateRequest.promise
    addItem.mockResolvedValue(cart('existing-cart', 1))
    const store = useCartStore()
    const adding = store.addItem('p')
    privateRequest.resolve({ cart: cart('existing-cart') })
    await adding
    expect(getCart).not.toHaveBeenCalled()
    expect(addItem).toHaveBeenCalledWith('existing-cart', 'p', undefined)
  })
  it('first add recovers through cart GET when private bootstrap fails', async () => {
    const privateRequest = deferred<unknown>()
    session.pending = privateRequest.promise
    getCart.mockResolvedValue(cart('fallback-cart'))
    addItem.mockResolvedValue(cart('fallback-cart', 1))
    const store = useCartStore()
    const adding = store.addItem('p')
    privateRequest.reject(new Error('offline'))
    await adding
    expect(getCart).toHaveBeenCalledOnce()
    expect(addItem).toHaveBeenCalledWith('fallback-cart', 'p', undefined)
  })
  it('ignores a late A response after switching to B', async () => {
    const a = deferred<ReturnType<typeof cart>>()
    const b = deferred<ReturnType<typeof cart>>()
    getCart.mockImplementation((id: string) => (id === 'A' ? a.promise : b.promise))
    const store = useCartStore()
    const old = store.fetchCart('A')
    branch.activeBranch = { id: 'B' }
    const fresh = store.fetchCart('B')
    b.resolve(cart('B-cart'))
    await fresh
    a.resolve(cart('A-cart'))
    await old
    expect(store.cart?.id).toBe('B-cart')
  })

  it('serializes rapid relative changes and retains the latest quantity', async () => {
    getCart.mockResolvedValue(cart('A-cart', 1))
    const first = deferred<ReturnType<typeof cart>>()
    addItem.mockReturnValueOnce(first.promise).mockResolvedValueOnce(cart('A-cart', 3))
    const store = useCartStore()
    await store.fetchCart('A')
    const one = store.addItem('p')
    const two = store.addItem('p')
    await nextTick()
    expect(addItem).toHaveBeenCalledTimes(1)
    first.resolve(cart('A-cart', 2))
    await Promise.all([one, two])
    expect(addItem).toHaveBeenCalledTimes(2)
    expect(store.totalQuantity).toBe(3)
  })

  it('does not let an old account mutation overwrite a new account cart', async () => {
    getCart.mockResolvedValueOnce(cart('A-cart', 1)).mockResolvedValueOnce(cart('B-cart'))
    const oldMutation = deferred<ReturnType<typeof cart>>()
    addItem.mockReturnValue(oldMutation.promise)
    const store = useCartStore()
    await store.fetchCart('A')
    const pending = store.addItem('p')
    await nextTick()
    auth.sessionEpoch++
    await store.fetchCart('A')
    oldMutation.resolve(cart('A-cart', 2))
    await pending
    expect(store.cart?.id).toBe('B-cart')
    expect(store.totalQuantity).toBe(0)
  })

  it('keeps B cart when an A mutation completes after a branch switch', async () => {
    getCart.mockResolvedValueOnce(cart('A-cart', 1)).mockResolvedValueOnce(cart('B-cart', 0))
    const oldMutation = deferred<ReturnType<typeof cart>>()
    addItem.mockReturnValue(oldMutation.promise)
    const store = useCartStore()
    await store.fetchCart('A')
    const pending = store.addItem('p')
    await nextTick()
    branch.activeBranch = { id: 'B' }
    await store.fetchCart('B')
    oldMutation.resolve(cart('A-cart', 2))
    await pending
    expect(store.cart?.id).toBe('B-cart')
  })

  it('rejects an old A mutation after A to B to A', async () => {
    getCart.mockResolvedValueOnce(cart('old-A', 1)).mockResolvedValueOnce(cart('new-A', 0))
    const oldMutation = deferred<ReturnType<typeof cart>>()
    addItem.mockReturnValue(oldMutation.promise)
    const store = useCartStore()
    await store.fetchCart('A')
    const pending = store.addItem('p')
    await nextTick()
    branch.activeBranch = { id: 'B' }
    branch.activeBranch = { id: 'A' }
    await store.fetchCart('A')
    oldMutation.resolve(cart('old-A', 2))
    await pending
    expect(store.cart?.id).toBe('new-A')
  })

  it('queues fast fulfillment toggles in user order', async () => {
    getCart.mockResolvedValue({ ...cart('A-cart', 1), fulfillment_type: 'delivery' })
    setFulfillment.mockImplementation(async (_id: string, type: string) => ({
      ...cart('A-cart', 1),
      fulfillment_type: type,
    }))
    const store = useCartStore()
    await store.fetchCart('A')
    await Promise.all([store.setFulfillment('pickup'), store.setFulfillment('delivery')])
    expect(setFulfillment.mock.calls.map((call) => call[1])).toEqual(['pickup', 'delivery'])
    expect(store.cart?.fulfillment_type).toBe('delivery')
  })

  it('blocks checkout while an unavailable row remains and clears it with remove all', async () => {
    const unavailableCart = {
      ...cart('A-cart', 1),
      items: [{ key: 'missing', product_id: 'p', quantity: 1, unavailable: true }],
      total_quantity: 0,
      total_amount: 0,
    }
    getCart.mockResolvedValue(unavailableCart)
    removeItem.mockResolvedValue(cart('A-cart'))
    const store = useCartStore()
    await store.fetchCart('A')
    expect(store.hasStopped).toBe(true)
    expect(store.isEmpty).toBe(false)

    await store.removeAllOfItem('missing')
    expect(removeItem).toHaveBeenCalledWith('A-cart', 'missing', true)
    expect(store.hasStopped).toBe(false)
    expect(store.isEmpty).toBe(true)
  })
})

describe('checkout fulfillment synchronization', () => {
  it('does not publish an old cart during logout and reloads after the session settles', async () => {
    const old = deferred<ReturnType<typeof cart>>()
    getCart.mockReturnValueOnce(old.promise).mockResolvedValueOnce(cart('guest-cart', 1))
    const store = useCartStore()
    store.initBranchSync()
    const loading = store.fetchCart('A')
    auth.sessionChanging = true
    auth.sessionEpoch++
    old.resolve(cart('signed-in-cart', 2))
    await loading
    expect(store.cart).toBeNull()
    auth.client = null
    auth.sessionChanging = false
    await vi.waitFor(() => expect(store.cart?.id).toBe('guest-cart'))
  })

  it.each(['branch', 'session', 'branch round trip'] as const)('fences a response across a %s change', async (change) => {
    const old = deferred<ReturnType<typeof cart>>()
    const fresh = deferred<ReturnType<typeof cart>>()
    setFulfillment.mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise)
    const store = useCartStore()
    store.setSessionCart(cart('old-cart', 1) as never)
    const scope = effectScope()
    const sync = scope.run(() => useCheckoutFulfillmentSync(ref('pickup'), ref(true)))!
    try {
      await vi.waitFor(() => expect(setFulfillment).toHaveBeenNthCalledWith(1, 'old-cart', 'pickup'))
      expect(sync.status.value).toBe('pending')

      if (change === 'session') {
        auth.sessionChanging = true
        auth.sessionEpoch++
      } else {
        branch.activeBranch = { id: 'B' }
        if (change === 'branch round trip') branch.activeBranch = { id: 'A' }
      }
      expect(sync.status.value).toBe('pending')
      store.setSessionCart(cart('new-cart', 2) as never)
      auth.sessionChanging = false
      await vi.waitFor(() => expect(setFulfillment).toHaveBeenNthCalledWith(2, 'new-cart', 'pickup'))

      old.resolve(cart('old-cart', 3))
      await new Promise<void>((resolve) => setImmediate(resolve))
      expect(sync.status.value).toBe('pending')
      expect(store.cart?.id).toBe('new-cart')
      fresh.resolve(cart('new-cart', 2))
      await vi.waitFor(() => expect(sync.status.value).toBe('ready'))
    } finally {
      scope.stop()
    }
  })

  it('keeps synchronization ready when the selected branch metadata refreshes', async () => {
    setFulfillment.mockResolvedValue(cart('A-cart', 1))
    const store = useCartStore()
    store.setSessionCart(cart('A-cart', 1) as never)
    const scope = effectScope()
    const sync = scope.run(() => useCheckoutFulfillmentSync(ref('pickup'), ref(true)))!
    try {
      await vi.waitFor(() => expect(sync.status.value).toBe('ready'))
      branch.activeBranch = { id: 'A' }
      await nextTick()
      expect(sync.status.value).toBe('ready')
      expect(setFulfillment).toHaveBeenCalledOnce()
    } finally {
      scope.stop()
    }
  })

  it('waits for pickup after delivery and retries the failed current choice', async () => {
    const delivery = deferred<ReturnType<typeof cart>>()
    setFulfillment
      .mockReturnValueOnce(delivery.promise)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(cart('A-cart', 1))
    const store = useCartStore()
    store.setSessionCart(cart('A-cart', 1) as never)
    const mode = ref<'delivery' | 'pickup'>('delivery')
    const scope = effectScope()
    const sync = scope.run(() => useCheckoutFulfillmentSync(mode, ref(true)))!
    try {
      await vi.waitFor(() => expect(setFulfillment).toHaveBeenNthCalledWith(1, 'A-cart', 'delivery'))
      mode.value = 'pickup'
      expect(sync.status.value).toBe('pending')
      delivery.resolve(cart('A-cart', 1))
      await vi.waitFor(() => expect(sync.status.value).toBe('failed'))
      sync.retry()
      expect(sync.status.value).toBe('pending')
      await vi.waitFor(() => expect(sync.status.value).toBe('ready'))
      expect(setFulfillment.mock.calls).toEqual([
        ['A-cart', 'delivery'],
        ['A-cart', 'pickup'],
        ['A-cart', 'pickup'],
      ])
    } finally {
      scope.stop()
    }
  })
})

describe('fulfillment address ownership', () => {
  it('keeps guest choice on first login and clears A address on logout and B login', () => {
    const store = useFulfillmentStore()
    const address = { ...emptyDeliveryAddress('A secret'), street: 'Main', house: '7' }
    store.choose('A', { type: 'delivery', address })
    auth.client = { id: 'A' }
    expect(store.deliveryAddress).toEqual(address)
    auth.client = null
    auth.client = { id: 'B' }
    expect(store.deliveryAddress).toBeNull()
    expect(JSON.parse(sessionStorage.getItem('fulfillment:v2')!).owner).toBe('B')
    setActivePinia(createPinia())
    expect(useFulfillmentStore().deliveryAddress).toBeNull()
  })

  it('requires a choice again when an older session silently saved an empty delivery address', () => {
    sessionStorage.setItem(
      'fulfillment:v2',
      JSON.stringify({
        owner: 'guest',
        choices: { A: { type: 'delivery', address: emptyDeliveryAddress() } },
      }),
    )
    const store = useFulfillmentStore()
    expect(store.current).toBeNull()
  })

  it('ignores an incomplete delivery choice from an older session', () => {
    sessionStorage.setItem(
      'fulfillment:v2',
      JSON.stringify({
        owner: 'guest',
        choices: { A: { type: 'delivery', address: { city: 'Moscow' } } },
      }),
    )
    expect(useFulfillmentStore().current).toBeNull()
  })

  it('recovers a legacy choice with the house in the street line', () => {
    sessionStorage.setItem(
      'fulfillment:v2',
      JSON.stringify({
        owner: 'guest',
        choices: {
          A: {
            type: 'delivery',
            address: { city: 'Москва', street: 'Тверская, 7 к 1', apartment: '12' },
          },
        },
      }),
    )
    const choice = useFulfillmentStore().current
    expect(choice?.type).toBe('delivery')
    if (choice?.type === 'delivery') {
      expect(choice.address?.street).toBe('Тверская')
      expect(choice.address?.house).toBe('7 к 1')
      expect(choice.address?.apartment).toBe('12')
    }
  })

  it('rejects a persisted operator choice when the branch no longer allows it', () => {
    const store = useFulfillmentStore()
    store.choose('A', { type: 'delivery', address: null, addressByOperator: true })
    expect(store.current).toBeNull()
    branch.operatorAddress = true
    expect(store.current?.type).toBe('delivery')
  })

  it('requires a point for a saved map choice but accepts a legacy manual address', () => {
    const store = useFulfillmentStore()
    store.choose('A', {
      type: 'delivery',
      address: { ...emptyDeliveryAddress(), street: 'Main', house: '7' },
    })
    expect(store.current?.type).toBe('delivery')
    branch.requiresCoordinates = true
    expect(store.current).toBeNull()
  })

  it('rejects unowned legacy persisted addresses', () => {
    auth.client = { id: 'B' }
    setActivePinia(createPinia())
    sessionStorage.clear()
    localStorage.setItem(
      'fulfillment',
      JSON.stringify({ choices: { A: { type: 'delivery', address: { city: 'A secret' } } } }),
    )
    const store = useFulfillmentStore()
    expect(store.deliveryAddress).toBeNull()
    expect(localStorage.getItem('fulfillment')).toBeNull()
  })
})
