import { effectScope, ref } from 'vue'
import { afterEach, expect, it, vi } from 'vitest'
import { useCheckoutPreview } from '@/modules/order/composables/useCheckoutPreview'

const { post } = vi.hoisted(() => ({ post: vi.fn() }))
vi.mock('@/api/client', () => ({ api: { post } }))

afterEach(() => {
  vi.useRealTimers()
  post.mockReset()
})

const input = {
  cartId: 'cart',
  revision: 'v1',
  sessionEpoch: 1,
  subtotal: 10000,
  addressKey: 'a',
  body: {
    branch_id: 'a',
    fulfillment_type: 'delivery' as const,
    spend_points: false,
    address_by_operator: false,
  },
}
const response = (total: number) => ({
  data: { data: { total, branch_id: 'a', cart_revision: 'v1', status: 'ok' } },
})

it.each([
  { sessionEpoch: 2 },
  { subtotal: 9000 },
  { addressKey: 'b' },
  { revision: 'v2' },
  { body: { ...input.body, branch_id: 'b' } },
  { body: { ...input.body, spend_points: true } },
])('drops late preview on context change %j, including A-B-A', async (change) => {
  vi.useFakeTimers()
  let complete!: (result: ReturnType<typeof response>) => void
  post.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        complete = resolve
      }),
  )
  const current = ref(input)
  const scope = effectScope()
  const state = scope.run(() => useCheckoutPreview(() => current.value))!
  try {
    await vi.advanceTimersByTimeAsync(100)
    current.value = { ...input, ...change }
    expect(post.mock.calls[0]![2].signal.aborted).toBe(true)
    expect(state.preview.value).toBeNull()
    current.value = input
    post.mockResolvedValueOnce(response(9050))
    await vi.advanceTimersByTimeAsync(100)
    complete(response(1111))
    await Promise.resolve()
    expect(state.preview.value?.total).toBe(9050)
  } finally {
    scope.stop()
  }
})

it('clears the confirmed amount on network failure and retries', async () => {
  vi.useFakeTimers()
  post.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(response(10000))
  const scope = effectScope()
  const state = scope.run(() => useCheckoutPreview(() => input))!
  try {
    await vi.advanceTimersByTimeAsync(100)
    expect(state.failed.value).toBe(true)
    expect(state.preview.value).toBeNull()
    state.retry()
    await vi.advanceTimersByTimeAsync(100)
    expect(state.preview.value?.total).toBe(10000)
  } finally {
    scope.stop()
  }
})
