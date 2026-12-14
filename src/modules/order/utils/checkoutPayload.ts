import type { FulfillmentType } from '@/modules/cart/api/cart.service'
import {
  emptyDeliveryAddress,
  toAddressPayload,
  type DeliveryAddress,
} from '@/modules/fulfillment/utils/deliveryAddress'
import type { CreateOrderPayload } from '../api/order.service'

export function checkoutStarLimit(total: number, maxPercent: number) {
  const discountable = Math.max(total - 100, 0)
  return Math.min(Math.floor((total * maxPercent) / 10_000), Math.floor(discountable / 100))
}

export type PaymentMethod = 'cash' | 'card_offline' | 'online'

export interface CheckoutDraft {
  customer_name: string
  customer_phone: string
  payment_method: PaymentMethod
  cash_given: number | null
  comment: string
  cook_by: string | null
  call_operator_for_address: boolean
}

export interface OrderFormValues extends CheckoutDraft {
  fulfillment_type: FulfillmentType
  spend_points: number
  address: DeliveryAddress | null
  save_payment_method?: boolean
  saved_payment_method_id?: string
  confirmed_payment_total?: number
}

interface CheckoutSnapshot {
  draft: CheckoutDraft
  cartUpdating: boolean
  authRequired: boolean
  authenticated: boolean
  authenticatedPhone: string | null
  fulfillment: FulfillmentType
  canOrder: boolean
  addressMissing: boolean
  hasFulfillmentChoice: boolean
  timeAvailable: boolean
  deliveryBlocked: boolean
  canUseOperator: boolean
  deliveryAddress: DeliveryAddress | null
  spendPoints: number
  orderTotal: number
  savedPayment: { available: boolean; selectedId: string | null; saveNew: boolean }
}

type CheckoutPreparation =
  | {
      reason:
        | 'cart_updating'
        | 'auth_required'
        | 'invalid_phone'
        | 'fulfillment_unavailable'
        | 'address_missing'
        | 'fulfillment_missing'
        | 'time_unavailable'
        | 'delivery_blocked'
    }
  | { values: OrderFormValues }

export function prepareCheckout(snapshot: CheckoutSnapshot): CheckoutPreparation {
  if (snapshot.cartUpdating) return { reason: 'cart_updating' }
  if (snapshot.authRequired && !snapshot.authenticated) return { reason: 'auth_required' }

  const { draft, fulfillment, savedPayment } = snapshot
  const customerPhone = snapshot.authenticatedPhone ?? draft.customer_phone
  if (!/^\+7\d{10}$/.test(customerPhone)) return { reason: 'invalid_phone' }
  if (!snapshot.canOrder) return { reason: 'fulfillment_unavailable' }
  if (snapshot.addressMissing) return { reason: 'address_missing' }
  if (!snapshot.hasFulfillmentChoice) return { reason: 'fulfillment_missing' }
  if (!snapshot.timeAvailable) return { reason: 'time_unavailable' }
  if (snapshot.deliveryBlocked) return { reason: 'delivery_blocked' }

  const delivery = fulfillment === 'delivery'
  const byOperator = delivery && snapshot.canUseOperator && draft.call_operator_for_address
  const values: OrderFormValues = {
    ...draft,
    customer_phone: customerPhone,
    cash_given: null,
    spend_points: snapshot.spendPoints,
    fulfillment_type: fulfillment,
    address: delivery && !byOperator ? snapshot.deliveryAddress : null,
    call_operator_for_address: byOperator,
  }
  if (draft.payment_method === 'online' && savedPayment.available) {
    if (savedPayment.selectedId) {
      values.saved_payment_method_id = savedPayment.selectedId
      values.confirmed_payment_total = snapshot.orderTotal
    } else if (savedPayment.saveNew) {
      values.save_payment_method = true
    }
  }
  return { values }
}

interface CartSnapshot {
  branchId: string
  cartId: string
  cartRevision?: NonNullable<CreateOrderPayload['cart_revision']>
  expectedTotal: number
  authenticated: boolean
  persons?: number
}

export function buildCreateOrderPayload(
  form: OrderFormValues,
  cart: CartSnapshot,
): CreateOrderPayload {
  const delivery = form.fulfillment_type === 'delivery'
  const byOperator = delivery && form.call_operator_for_address
  const address = delivery && !byOperator ? form.address : null

  const payload: CreateOrderPayload = {
    customer_name: form.customer_name || null,
    customer_phone: form.customer_phone.length === 12 ? form.customer_phone : null,
    fulfillment_type: form.fulfillment_type,
    payment_method: form.payment_method,
    cash_given: form.cash_given,
    spend_points: form.spend_points > 0 ? form.spend_points : null,
    comment: form.comment?.trim() || null,
    cook_by: form.cook_by || null,
    address: toAddressPayload(address ?? emptyDeliveryAddress()),
    address_by_operator: byOperator,
    branch_id: cart.branchId,
    cart_id: cart.cartId,
    cart_revision: cart.cartRevision,
    expected_total: cart.expectedTotal,
  }
  if (form.payment_method === 'online' && cart.authenticated) {
    if (form.saved_payment_method_id && form.confirmed_payment_total !== undefined) {
      payload.saved_payment_method_id = form.saved_payment_method_id
      payload.confirmed_payment_total = form.confirmed_payment_total
    } else if (form.save_payment_method === true) {
      payload.save_payment_method = true
    }
  }
  if (cart.persons !== undefined) payload.persons = cart.persons
  return payload
}
