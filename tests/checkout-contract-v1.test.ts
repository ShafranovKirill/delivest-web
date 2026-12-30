import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, it, vi } from 'vitest'

const fixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('../contracts/checkout-v1.json', import.meta.url)), 'utf8'),
)
const { post } = vi.hoisted(() => ({ post: vi.fn() }))
vi.mock('@/api/client', () => ({ api: { post } }))
const { OrderService } = await import('@/modules/order/api/order.service')
const { checkoutStarLimit } = await import('@/modules/order/utils/checkoutPayload')
const { wallClock } = await import('@/modules/branch/utils/zonedTime')

it('uses the v1 money and revision fields and replays the same operation after a lost response', async () => {
  expect(fixture.version).toBe(1)
  expect(fixture.money_unit).toBe('minor')
  const body = { ...fixture.request, branch_id: 'branch', cart_id: 'cart' }
  expect(body.expected_total).toBe(fixture.cart.total_amount)
  expect(body.confirmed_payment_total).toBe(fixture.cart.total_amount)
  expect(checkoutStarLimit(fixture.cart.total_amount, fixture.rounding.max_percent)).toBe(
    fixture.rounding.expected_points,
  )
  const clock = wallClock(fixture.time.timezone, new Date(fixture.time.instant))
  expect(
    `${clock.year}-${String(clock.month).padStart(2, '0')}-${String(clock.day).padStart(2, '0')}T${String(clock.hour).padStart(2, '0')}:${String(clock.minute).padStart(2, '0')}:${String(clock.second).padStart(2, '0')}`,
  ).toBe(fixture.time.branch_local)
  post.mockReset()
  post.mockRejectedValueOnce(new Error('response lost'))
  post.mockResolvedValueOnce({
    data: {
      data: {
        id: 'order',
        status: fixture.retry.same_order_status,
        total_amount: fixture.retry.same_order_total,
      },
    },
  })
  await expect(OrderService.createOrder(body, fixture.retry.key)).rejects.toThrow('response lost')
  await expect(OrderService.createOrder(body, fixture.retry.key)).resolves.toMatchObject({
    id: 'order',
    status: 'created',
    total_amount: fixture.cart.total_amount,
  })
  expect(post).toHaveBeenNthCalledWith(1, '/client/orders', body, {
    headers: { 'Idempotency-Key': fixture.retry.key },
  })
  expect(post).toHaveBeenNthCalledWith(2, '/client/orders', body, {
    headers: { 'Idempotency-Key': fixture.retry.key },
  })
  expect(body.cart_revision).toBe(fixture.cart.revision)
  post.mockRejectedValueOnce({
    response: { status: 409, data: { error: fixture.retry.changed_payload_error } },
  })
  await expect(
    OrderService.createOrder({ ...body, comment: 'changed' }, fixture.retry.key),
  ).rejects.toMatchObject({ response: { data: { error: fixture.retry.changed_payload_error } } })
  post.mockRejectedValueOnce({
    response: { status: 409, data: { error: fixture.retry.stale_revision_error } },
  })
  await expect(
    OrderService.createOrder(
      { ...body, cart_revision: 'stale' },
      'f9335100-9e15-4828-af8f-d6b0bd853d14',
    ),
  ).rejects.toMatchObject({
    response: { status: 409, data: { error: fixture.retry.stale_revision_error } },
  })
  post.mockRejectedValueOnce({
    response: { status: 422, data: { error: fixture.retry.invalid_key_error } },
  })
  await expect(OrderService.createOrder(body, 'invalid')).rejects.toMatchObject({
    response: { status: 422, data: { error: fixture.retry.invalid_key_error } },
  })
})
