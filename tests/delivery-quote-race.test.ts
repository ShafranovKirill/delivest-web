import { afterEach, expect, it, vi } from 'vitest'
import { effectScope, nextTick, reactive, ref } from 'vue'
import { QueryClient } from '@tanstack/vue-query'

const branch = reactive({
  activeBranch: { id: 'A' },
  requiresCoordinates: true,
  mapAddress: true,
})
const address = ref({ city: 'City', street: 'Main', house: '7', latitude: 1, longitude: 2 })
const amount = ref(200)
const requests: Array<{
  branch: string
  subtotal: number
  signal: AbortSignal
  resolve: (value: { status: 'ok'; price: number }) => void
}> = []
let client: QueryClient

vi.mock('@/modules/branch/stores/branch.store', () => ({ useBranchStore: () => branch }))
vi.mock('@/modules/fulfillment/stores/fulfillment.store', () => ({
  useFulfillmentStore: () => ({ deliveryAddress: null }),
}))
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key }),
}))
vi.mock('@/modules/fulfillment/api/delivery.service', () => ({
  DeliveryService: {
    quote: (
      requestedBranch: string,
      _latitude: number,
      _longitude: number,
      subtotal: number,
      signal: AbortSignal,
    ) =>
      new Promise((resolve) =>
        requests.push({ branch: requestedBranch, subtotal, signal, resolve }),
      ),
  },
}))
vi.mock('@tanstack/vue-query', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/vue-query')>()
  return {
    ...actual,
    useQuery: (options: Parameters<typeof actual.useQuery>[0]) => actual.useQuery(options, client),
  }
})

const { useDeliveryQuote } = await import('@/modules/fulfillment/composables/useDeliveryQuote')
let scope: ReturnType<typeof effectScope> | undefined
afterEach(() => {
  scope?.stop()
  client?.clear()
  requests.length = 0
  branch.activeBranch = { id: 'A' }
  address.value = { city: 'City', street: 'Main', house: '7', latitude: 1, longitude: 2 }
  amount.value = 200
})

it.each([
  ['branch', 'B', 200, 1, 2],
  ['subtotal', 'A', 300, 1, 2],
  ['address', 'A', 200, 3, 4],
] as const)(
  'keeps A2 after late B and A1 responses when %s changes',
  async (_, nextBranch, nextAmount, latitude, longitude) => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    scope = effectScope()
    const quote = scope.run(() => useDeliveryQuote(amount, address))!
    await vi.waitFor(() => expect(requests).toHaveLength(1))
    expect(requests[0]).toMatchObject({ branch: 'A', subtotal: 200 })

    branch.activeBranch = { id: nextBranch }
    address.value = { city: 'City', street: 'Other', house: '9', latitude, longitude }
    amount.value = nextAmount
    await nextTick()
    await vi.waitFor(() => expect(requests).toHaveLength(2))
    expect(quote.blocked.value).toBe(true)
    expect(requests[1]).toMatchObject({ branch: nextBranch, subtotal: nextAmount })

    branch.activeBranch = { id: 'A' }
    address.value = { city: 'City', street: 'Main', house: '7', latitude: 1, longitude: 2 }
    amount.value = 200
    await nextTick()
    await vi.waitFor(() => expect(requests).toHaveLength(3))
    expect(quote.blocked.value).toBe(true)
    expect(requests[0]!.signal.aborted).toBe(true)
    expect(requests[1]!.signal.aborted).toBe(true)
    requests[2]!.resolve({ status: 'ok', price: 25 })
    await vi.waitFor(() => expect(quote.price.value).toBe(25))
    requests[1]!.resolve({ status: 'ok', price: 99 })
    await nextTick()
    expect(quote.price.value).toBe(25)
    requests[0]!.resolve({ status: 'ok', price: 77 })
    await nextTick()
    expect(quote.price.value).toBe(25)
    expect(quote.subtotal.value).toBe(200)
    expect(quote.blocked.value).toBe(false)
  },
)

it('blocks checkout while an unchanged amount is requoted after payment rejection', async () => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  scope = effectScope()
  const quote = scope.run(() => useDeliveryQuote(amount, address))!
  await vi.waitFor(() => expect(requests).toHaveLength(1))
  requests[0]!.resolve({ status: 'ok', price: 25 })
  await vi.waitFor(() => expect(quote.price.value).toBe(25))

  const refreshing = client.invalidateQueries({ queryKey: ['delivery-quote', 'A'] })
  await vi.waitFor(() => expect(requests).toHaveLength(2))
  expect(quote.blocked.value).toBe(true)
  expect(quote.price.value).toBeNull()
  requests[1]!.resolve({ status: 'ok', price: 30 })
  await refreshing
  await vi.waitFor(() => expect(quote.price.value).toBe(30))
  expect(quote.blocked.value).toBe(false)
})
