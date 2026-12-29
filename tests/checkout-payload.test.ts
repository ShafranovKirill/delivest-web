import { describe, expect, it } from 'vitest'
import { emptyDeliveryAddress } from '@/modules/fulfillment/utils/deliveryAddress'
import {
  buildCreateOrderPayload,
  checkoutStarLimit,
  prepareCheckout,
} from '@/modules/order/utils/checkoutPayload'

const address = {
  ...emptyDeliveryAddress('Москва'),
  street: ' Тверская ',
  house: '7',
  apartment: '42',
  latitude: 55.75,
  longitude: 37.61,
}
const snapshot: Parameters<typeof prepareCheckout>[0] = {
  draft: {
    customer_name: '',
    customer_phone: '+79990001122',
    cash_given: 100_000,
    payment_method: 'cash',
    comment: '  call on arrival  ',
    cook_by: '2026-12-05T13:15:00',
    call_operator_for_address: false,
  },
  cartUpdating: false,
  authRequired: false,
  authenticated: false,
  authenticatedPhone: null,
  fulfillment: 'delivery',
  canOrder: true,
  addressMissing: false,
  hasFulfillmentChoice: true,
  timeAvailable: true,
  deliveryBlocked: false,
  canUseOperator: true,
  deliveryAddress: address,
  spendPoints: 100,
  orderTotal: 62_000,
  savedPayment: { available: false, selectedId: null, saveNew: false },
}
const cart = {
  branchId: 'branch',
  cartId: 'cart',
  cartRevision: 'revision',
  expectedTotal: 59_000,
  authenticated: true,
  persons: 0,
}

function payload(input: Parameters<typeof prepareCheckout>[0], owner = cart) {
  const result = prepareCheckout(input)
  if ('reason' in result) throw new Error(result.reason)
  return buildCreateOrderPayload(result.values, owner)
}

describe('checkout payload', () => {
  it('reserves one ruble after promotions and spends only whole stars', () => {
    expect(
      [0, 1, 99, 100, 199, 200, 201, 10_000].map((total) => checkoutStarLimit(total, 100)),
    ).toEqual([0, 0, 0, 0, 0, 1, 1, 99])
    expect(checkoutStarLimit(10_000, 50)).toBe(50)
  })

  it('keeps normalized delivery address, scheduled time, and authoritative cart fields', () => {
    expect(payload(snapshot)).toEqual({
      customer_name: null,
      customer_phone: '+79990001122',
      payment_method: 'cash',
      fulfillment_type: 'delivery',
      cash_given: null,
      comment: 'call on arrival',
      cook_by: '2026-12-05T13:15:00',
      spend_points: 100,
      address: {
        city: 'Москва',
        street: 'Тверская',
        house: '7',
        apartment: '42',
        latitude: 55.75,
        longitude: 37.61,
        entrance: null,
        intercom: null,
        floor: null,
        comment: null,
        formatted: null,
        fias_id: null,
        postal_code: null,
        district: null,
        geo_precision: null,
      },
      address_by_operator: false,
      branch_id: 'branch',
      cart_id: 'cart',
      cart_revision: 'revision',
      expected_total: 59_000,
      confirmed_payment_total: 62_000,
      persons: 0,
    })
  })

  it.each(['pickup', 'dine_in'] as const)('clears delivery details for %s', (fulfillment) => {
    const result = payload({
      ...snapshot,
      fulfillment,
      draft: { ...snapshot.draft, call_operator_for_address: true },
    })
    expect(result).toMatchObject({ fulfillment_type: fulfillment, address_by_operator: false })
    expect(new Set(Object.values(result.address ?? {}))).toEqual(new Set([null]))
  })

  it('sends an empty address object when an operator will call', () => {
    const result = payload({
      ...snapshot,
      draft: { ...snapshot.draft, call_operator_for_address: true },
    })
    expect(result.address_by_operator).toBe(true)
    expect(new Set(Object.values(result.address ?? {}))).toEqual(new Set([null]))
  })

  it('confirms the displayed total for saved cards, new cards, and guests', () => {
    const input = {
      ...snapshot,
      authenticatedPhone: '+79991112233',
      draft: { ...snapshot.draft, payment_method: 'online' as const },
      savedPayment: { available: true, selectedId: 'saved-card', saveNew: true },
    }
    const savedCard = payload(input)
    expect(savedCard).toMatchObject({
      customer_phone: '+79991112233',
      expected_total: 59_000,
      confirmed_payment_total: 62_000,
      saved_payment_method_id: 'saved-card',
    })
    expect(savedCard).not.toHaveProperty('save_payment_method')

    const newCard = payload({ ...input, savedPayment: { ...input.savedPayment, selectedId: null } })
    expect(newCard).toHaveProperty('save_payment_method', true)
    expect(newCard).toHaveProperty('confirmed_payment_total', 62_000)

    const guest = payload(input, { ...cart, authenticated: false })
    expect(guest).not.toHaveProperty('saved_payment_method_id')
    expect(guest).toHaveProperty('confirmed_payment_total', 62_000)
  })

  it.each(['cash', 'card_offline', 'online'] as const)(
    'sends the displayed total for %s payment with operator delivery',
    (paymentMethod) => {
      const result = payload(
        {
          ...snapshot,
          draft: {
            ...snapshot.draft,
            payment_method: paymentMethod,
            call_operator_for_address: true,
          },
        },
        { ...cart, authenticated: false },
      )
      expect(result).toMatchObject({
        payment_method: paymentMethod,
        address_by_operator: true,
        expected_total: 59_000,
        confirmed_payment_total: 62_000,
      })
    },
  )

  it('checks authentication and the phone before address, fulfillment, and time', () => {
    const invalid = {
      ...snapshot,
      draft: { ...snapshot.draft, customer_phone: '+7' },
      authRequired: true,
      addressMissing: true,
      hasFulfillmentChoice: false,
      timeAvailable: false,
    }
    expect(prepareCheckout({ ...invalid, cartUpdating: true })).toEqual({ reason: 'cart_updating' })
    expect(prepareCheckout(invalid)).toEqual({ reason: 'auth_required' })
    expect(prepareCheckout({ ...invalid, authenticated: true })).toEqual({
      reason: 'invalid_phone',
    })

    const verifiedPhone = { ...invalid, authenticated: true, authenticatedPhone: '+79991112233' }
    expect(prepareCheckout({ ...verifiedPhone, canOrder: false })).toEqual({
      reason: 'fulfillment_unavailable',
    })
    expect(prepareCheckout(verifiedPhone)).toEqual({ reason: 'address_missing' })
    expect(prepareCheckout({ ...verifiedPhone, addressMissing: false })).toEqual({
      reason: 'fulfillment_missing',
    })
    expect(
      prepareCheckout({ ...verifiedPhone, addressMissing: false, hasFulfillmentChoice: true }),
    ).toEqual({ reason: 'time_unavailable' })
  })
})
