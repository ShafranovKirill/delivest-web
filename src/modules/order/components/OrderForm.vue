<script setup lang="ts">
import LoyaltyEarnings from '@/modules/account/components/LoyaltyEarnings.vue'

import { reactive, computed, ref, watch, nextTick } from 'vue'
import { useToast } from 'primevue/usetoast'
import Button from 'primevue/button'
import OrderConsent from './OrderConsent.vue'
import OrderTimeSelect from '@/modules/order/components/OrderTimeSelect.vue'
import { useOrderTime } from '@/modules/order/composables/useOrderTime'
import OrderPickRow from '@/modules/order/components/OrderPickRow.vue'
import { captionClass, sectionClass } from '@/modules/order/utils/formLayout'
import { useBranchOpening } from '@/modules/branch/composables/useBranchOpening'
import { addDays } from '@/modules/branch/utils/workWindow'
import { formatClock, sameDay } from '@/modules/branch/utils/zonedTime'
import { intlLocale } from '@/i18n'
import { formatAddress } from '@/modules/shared/utils/address'
import {
  emptyDeliveryAddress,
  isManualAddressReady,
  type DeliveryAddress,
} from '@/modules/fulfillment/utils/deliveryAddress'
import { useFulfillmentStore } from '@/modules/fulfillment/stores/fulfillment.store'
import { useFulfillmentFlowStore } from '@/modules/fulfillment/stores/fulfillmentFlow.store'
import { useAuthStore } from '@/modules/auth/stores/auth.store'
import { useCartStore } from '@/modules/cart/stores/cart.store'
import { useBranchStore } from '@/modules/branch/stores/branch.store'
import { useDeliveryQuote } from '@/modules/fulfillment/composables/useDeliveryQuote'
import { useI18n } from 'vue-i18n'
import { formatPrice } from '@/utils/money'
import { useLoyaltyQuery } from '@/modules/account/composables/useLoyaltyQuery'
import OrderComposition from './OrderComposition.vue'
import MessageFilledIcon from '~icons/tabler/message-filled'
import { useSavedPaymentMethods } from '../composables/useSavedPaymentMethods'

import { useCheckoutFulfillmentSync } from '../composables/useCheckoutFulfillmentSync'
import {
  checkoutStarLimit,
  prepareCheckout,
  type CheckoutDraft,
  type OrderFormValues,
} from '../utils/checkoutPayload'
import CheckoutContactSection from './CheckoutContactSection.vue'
import CheckoutAddressSection from './CheckoutAddressSection.vue'
import CheckoutPaymentSection from './CheckoutPaymentSection.vue'
import CheckoutLoyaltySection from './CheckoutLoyaltySection.vue'

const props = defineProps<{
  isLoading: boolean
  cartBlocked: boolean
  resetSavedPaymentKey?: number
}>()

const emit = defineEmits<{
  (e: 'submit', form: OrderFormValues): void
  (e: 'back'): void
}>()

const toast = useToast()
const { t } = useI18n()
const authStore = useAuthStore()
const cartStore = useCartStore()
const branchStore = useBranchStore()
const fulfillmentStore = useFulfillmentStore()
const flowStore = useFulfillmentFlowStore()
const contactSection = ref<InstanceType<typeof CheckoutContactSection> | null>(null)
const phoneError = ref<'order.form.phoneError' | 'order.form.phoneRejected' | null>(null)
const addressError = ref(false)
const addressSection = ref<InstanceType<typeof CheckoutAddressSection> | null>(null)

type PickupKind = Extract<OrderFormValues['fulfillment_type'], 'pickup' | 'dine_in'>

const pickupKind = computed<PickupKind>(() => {
  const choice = fulfillmentStore.current
  if (
    choice?.type === 'pickup' &&
    choice.pickupKind &&
    fulfillmentStore.methods.includes(choice.pickupKind)
  )
    return choice.pickupKind
  return fulfillmentStore.methods.includes('pickup') ? 'pickup' : 'dine_in'
})

const form = reactive<CheckoutDraft>({
  customer_name: authStore.client?.name ?? '',
  customer_phone: authStore.client?.phone ?? authStore.lastPhone ?? '+7',
  payment_method: 'cash',
  cash_given: null,
  comment: '',
  cook_by: null,
  call_operator_for_address: false,
})
const draftKey = 'checkout-draft'
const draftOwner = () => authStore.client?.id ?? 'guest'

const loyalty = useLoyaltyQuery()

const isDelivery = computed(
  () =>
    flowStore.manualDeliverySelected ||
    fulfillmentStore.current?.type === 'delivery' ||
    (!fulfillmentStore.current && fulfillmentStore.availableModes[0] === 'delivery'),
)
const canUseOperator = computed(() => isDelivery.value && branchStore.operatorAddress)
const needsAddressEntry = computed(() => isDelivery.value && !branchStore.mapAddress)
const inlineAddress = computed<DeliveryAddress>(() => {
  const branchId = branchStore.activeBranch?.id ?? ''
  return (
    flowStore.addressDrafts[branchId] ??
    (fulfillmentStore.current?.type === 'delivery' ? fulfillmentStore.current.address : null) ??
    emptyDeliveryAddress(
      branchStore.showCity ? '' : (branchStore.activeBranch?.branch_info?.city ?? ''),
    )
  )
})
const inlineAddressMissing = computed(
  () =>
    needsAddressEntry.value &&
    !form.call_operator_for_address &&
    !isManualAddressReady(inlineAddress.value, branchStore.showCity),
)
const authenticatedPhone = computed(() => {
  const phone = authStore.client?.phone
  return authStore.isAuthenticated && phone && /^\+7\d{10}$/.test(phone) ? phone : null
})

const delivery = useDeliveryQuote()

const deliveryBlocked = computed(
  () => isDelivery.value && !form.call_operator_for_address && delivery.blocked.value,
)

watch(inlineAddressMissing, (missing) => {
  if (!missing) addressError.value = false
})
watch(canUseOperator, (enabled) => {
  if (!enabled) form.call_operator_for_address = false
})
watch(
  () => form.call_operator_for_address,
  (enabled) => {
    if (!needsAddressEntry.value) return
    const branchId = branchStore.activeBranch?.id
    if (!branchId) return
    fulfillmentStore.choose(
      branchId,
      enabled
        ? { type: 'delivery', address: null, addressByOperator: true }
        : { type: 'delivery', address: { ...inlineAddress.value } },
    )
  },
)

watch(
  () => fulfillmentStore.addressByOperator,
  (value) => {
    form.call_operator_for_address = value
  },
  { immediate: true, flush: 'sync' },
)
const fulfillmentType = computed<OrderFormValues['fulfillment_type']>(() =>
  isDelivery.value ? 'delivery' : pickupKind.value,
)
const hasFulfillmentChoice = computed(() =>
  Boolean(fulfillmentStore.current || flowStore.manualDeliverySelected),
)
const orderTime = useOrderTime(
  fulfillmentType,
  computed(() => (delivery.quote.value?.status === 'ok' ? delivery.quote.value.minutes : null)),
  computed(() => cartStore.cart?.prep_minutes ?? null),
)

watch(
  [() => branchStore.activeBranch?.id, fulfillmentType],
  ([branchId, type], [previousBranchId, previousType]) => {
    if ((branchId !== previousBranchId || type !== previousType) && form.cook_by !== null)
      form.cook_by = ''
  },
)

watch(
  authenticatedPhone,
  (phone) => {
    if (phone) form.customer_phone = phone
  },
  { immediate: true },
)
watch(
  () => form.customer_phone,
  () => {
    phoneError.value = null
  },
)

const { status: fulfillmentSync, retry: retryFulfillment } = useCheckoutFulfillmentSync(
  fulfillmentType,
  hasFulfillmentChoice,
)
const cartUpdating = computed(() => cartStore.isLoading || fulfillmentSync.value !== 'ready')

watch(
  () => [branchStore.activeBranch?.id, fulfillmentStore.current] as const,
  ([branchId, choice]) => {
    if (
      branchId &&
      !choice &&
      !flowStore.manualDeliverySelected &&
      fulfillmentStore.canOrder &&
      !flowStore.isPickerOpen &&
      !flowStore.isPromptOpen
    ) {
      flowStore.openPicker(fulfillmentStore.availableModes[0] ?? 'delivery')
    }
  },
  { immediate: true },
)

const allPaymentOptions = computed<
  Array<{ value: OrderFormValues['payment_method']; label: string }>
>(() => [
  { value: 'cash', label: t('order.payment.cash') },
  { value: 'card_offline', label: t('order.payment.card_offline') },
  { value: 'online', label: t('order.payment.online') },
])

const paymentOptions = computed(() => {
  const enabled = branchStore.activeBranch?.branch_info?.payment_methods ?? ['cash', 'card_offline']
  return allPaymentOptions.value.filter((option) => enabled.includes(option.value))
})

watch(
  paymentOptions,
  (options) => {
    if (options.length && !options.some((option) => option.value === form.payment_method)) {
      form.payment_method = options[0]!.value
    }
  },
  { immediate: true },
)

const commentOpen = ref(false)
const commentInput = ref<HTMLTextAreaElement | null>(null)
const commentRejected = ref(false)

watch(
  () => form.comment,
  () => {
    commentRejected.value = false
  },
)

function clearValidationErrors() {
  phoneError.value = null
  commentRejected.value = false
}

watch([() => branchStore.activeBranch?.id, () => authStore.sessionEpoch], clearValidationErrors)

async function editComment() {
  commentOpen.value = true
  await nextTick()
  commentInput.value?.focus()
}

function closeComment(event: FocusEvent) {
  // Keep the layout steady between pointer down and click on the submit button.
  if (event.relatedTarget instanceof HTMLButtonElement && event.relatedTarget.type === 'submit') {
    return
  }
  if (!commentRejected.value) commentOpen.value = false
}

function showValidationErrors(details: unknown): boolean {
  if (typeof details !== 'object' || details === null || Array.isArray(details)) return false

  const fields = Object.entries(details)
  let displayed = 0
  for (const [field, messages] of fields) {
    if (
      !Array.isArray(messages) ||
      !messages.length ||
      !messages.every((message) => typeof message === 'string')
    )
      continue

    if (field === 'customer_phone' && contactSection.value) {
      phoneError.value = 'order.form.phoneRejected'
      displayed++
    } else if (field === 'comment') {
      commentRejected.value = true
      commentOpen.value = true
      displayed++
    }
  }

  if (phoneError.value) contactSection.value?.focusInvalidField()
  else if (commentRejected.value) void editComment()

  return displayed > 0 && displayed === fields.length
}

defineExpose({ showValidationErrors })

const savedPayment = useSavedPaymentMethods(computed(() => form.payment_method === 'online'))
watch(
  () => props.resetSavedPaymentKey,
  () => savedPayment.useOrdinaryPayment(),
)

const paymentLabel = computed(() =>
  savedPayment.selected.value
    ? `${savedPayment.selected.value.title}${savedPayment.selected.value.last4 ? ` · ${savedPayment.selected.value.last4}` : ''}`
    : t(`order.payment.${form.payment_method}`),
)

function pickPayment(method: OrderFormValues['payment_method']) {
  form.payment_method = method
  savedPayment.useOrdinaryPayment()
}

function selectSavedPayment(id: string) {
  savedPayment.selectedId.value = id
  savedPayment.saveNew.value = false
}

const { isOrderIntakeOpen, isPaused, orderIntakeOpensAt, now } = useBranchOpening()

const closedNotice = computed(() => {
  if (isOrderIntakeOpen.value || isPaused.value) return null

  const date = orderIntakeOpensAt.value
  if (!date) return null

  const time = formatClock(date, intlLocale(), { hour: '2-digit', minute: '2-digit' })
  if (sameDay(date, now.value)) {
    return t('order.form.closed.today', { time })
  }
  if (sameDay(date, addDays(now.value, 1))) {
    return t('order.form.closed.tomorrow', { time })
  }
  const day = formatClock(date, intlLocale(), {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
  })
  return t('order.form.closed.later', { day, time })
})

const deliveryFee = computed(() => (isDelivery.value ? delivery.price.value : null))
const loyaltyRate = computed(() => branchStore.activeBranch?.branch_info?.loyalty)
const useStars = ref(false)
let restoredCartId: string | null = null
watch(
  [() => authStore.sessionEpoch, () => authStore.client?.id],
  () => {
    restoredCartId = null
    form.customer_name = authStore.client?.name ?? ''
    form.customer_phone = authStore.client?.phone ?? '+7'
    form.comment = ''
    form.cook_by = null
    form.cash_given = null
    useStars.value = false
    try {
      sessionStorage.removeItem(draftKey)
    } catch {
      /* Storage is optional. */
    }
  },
  { flush: 'sync' },
)
watch(
  [() => cartStore.cart?.id, () => branchStore.activeBranch?.id],
  ([cartId, branchId]) => {
    if (!authStore.isRequired || !cartId || !branchId || cartId === restoredCartId) return
    restoredCartId = cartId
    try {
      const saved = JSON.parse(sessionStorage.getItem(draftKey) ?? 'null')
      if (
        saved?.owner === draftOwner() &&
        saved?.branchId === branchId &&
        saved?.cartId === cartId
      ) {
        const savedForm = { ...saved.form }
        delete savedForm.call_operator_for_address
        Object.assign(form, savedForm)
        const choice = fulfillmentStore.current
        if (
          choice?.type === 'pickup' &&
          !choice.pickupKind &&
          (saved.pickupKind === 'pickup' || saved.pickupKind === 'dine_in') &&
          fulfillmentStore.methods.includes(saved.pickupKind)
        ) {
          fulfillmentStore.choose(branchId, { ...choice, pickupKind: saved.pickupKind })
        }
        useStars.value = saved.useStars === true
      } else if (saved) {
        sessionStorage.removeItem(draftKey)
      }
    } catch {
      // Checkout remains available when storage is unavailable.
    }
  },
  { immediate: true },
)
watch(
  [form, pickupKind, useStars],
  () => {
    if (!authStore.isRequired || !cartStore.cart?.id || !branchStore.activeBranch?.id) return
    try {
      sessionStorage.setItem(
        draftKey,
        JSON.stringify({
          owner: draftOwner(),
          branchId: branchStore.activeBranch?.id,
          cartId: cartStore.cart?.id,
          form,
          pickupKind: pickupKind.value,
          useStars: useStars.value,
        }),
      )
    } catch {
      // Checkout remains available when storage is unavailable.
    }
  },
  { deep: true },
)
const maxStars = computed(() => {
  const rate = loyaltyRate.value
  if (!rate?.spend_enabled || !rate.max_percent || !loyalty.data.value?.enabled) return 0
  const cap = checkoutStarLimit(cartStore.totalAmount, rate.max_percent)
  return Math.max(
    Math.min(
      cap,
      Math.max(
        loyalty.data.value.balance -
          cartStore.items.reduce((sum, item) => sum + (item.stars_price ?? 0) * item.quantity, 0),
        0,
      ),
    ),
    0,
  )
})
const starsToSpend = computed(() => (useStars.value ? maxStars.value : 0))
const orderTotal = computed(
  () => cartStore.totalAmount - starsToSpend.value * 100 + (deliveryFee.value ?? 0),
)

const headline = computed(() => {
  if (fulfillmentType.value === 'delivery') return t('order.form.headlineDelivery')
  return fulfillmentType.value === 'dine_in'
    ? t('order.form.headlineDineIn')
    : t('order.form.headlinePickup')
})

const addressCaption = computed(() =>
  isDelivery.value ? t('order.form.addressDelivery') : t('order.form.addressPickup'),
)

const addressRow = computed(() => {
  const choice = fulfillmentStore.current
  if (!choice) return { title: t('fulfillment.summary.empty'), text: null }
  if (choice.type === 'pickup') {
    return {
      title: fulfillmentType.value === 'dine_in' ? t('order.form.dineIn') : t('order.form.pickup'),
      text: branchStore.activeBranch?.branch_info?.address ?? branchStore.activeBranch?.name,
    }
  }
  return {
    title: t('order.form.delivery'),
    text: fulfillmentStore.addressByOperator
      ? t('order.addressByOperator')
      : choice.address
        ? [formatAddress(choice.address), choice.address.comment].filter(Boolean).join(' · ')
        : '',
  }
})

const fulfillmentOptions = computed(() =>
  (['delivery', 'pickup', 'dine_in'] as const)
    .filter((method) => fulfillmentStore.methods.includes(method))
    .map((method) => ({
      value: method,
      label: t(
        method === 'delivery'
          ? 'order.form.delivery'
          : method === 'pickup'
            ? 'order.form.pickup'
            : 'order.form.dineIn',
      ),
    })),
)

function selectFulfillment(method: OrderFormValues['fulfillment_type']) {
  if (method === 'delivery') {
    if (!isDelivery.value || !fulfillmentStore.current) flowStore.openPicker('delivery')
    return
  }
  if (
    fulfillmentStore.methods.includes(method) &&
    (!fulfillmentStore.current || fulfillmentType.value !== method)
  )
    flowStore.openPicker('pickup', method)
}

function openAddressPicker() {
  flowStore.openPicker(fulfillmentStore.current?.type ?? 'delivery')
}

function updateInlineAddress(address: DeliveryAddress) {
  const branchId = branchStore.activeBranch?.id
  if (!branchId) return
  const normalized = {
    ...address,
    city: branchStore.showCity ? address.city : (branchStore.activeBranch?.branch_info?.city ?? ''),
  }
  flowStore.saveAddressDraft(branchId, normalized)
  if (!form.call_operator_for_address)
    fulfillmentStore.choose(branchId, { type: 'delivery', address: normalized })
}

function handleSubmit() {
  const result = prepareCheckout({
    draft: form,
    cartUpdating: props.isLoading || props.cartBlocked || cartUpdating.value,
    authRequired: authStore.isRequired,
    authenticated: authStore.isAuthenticated,
    authenticatedPhone: authenticatedPhone.value,
    fulfillment: fulfillmentType.value,
    canOrder: fulfillmentStore.canOrder,
    addressMissing: inlineAddressMissing.value,
    hasFulfillmentChoice: Boolean(fulfillmentStore.current),
    timeAvailable: orderTime.isAvailable(form.cook_by),
    deliveryBlocked: deliveryBlocked.value,
    canUseOperator: canUseOperator.value,
    deliveryAddress: fulfillmentStore.deliveryAddress,
    spendPoints: starsToSpend.value,
    orderTotal: orderTotal.value,
    savedPayment: {
      available: savedPayment.available.value,
      selectedId: savedPayment.selectedId.value,
      saveNew: savedPayment.saveNew.value,
    },
  })
  if ('values' in result) {
    clearValidationErrors()
    emit('submit', result.values)
    return
  }

  switch (result.reason) {
    case 'auth_required':
      if (authStore.isEnabled) {
        authStore.openModal()
      } else {
        toast.add({
          severity: 'error',
          summary: t('common.error'),
          detail: t('order.authUnavailable'),
          life: 5000,
        })
      }
      break
    case 'invalid_phone':
      phoneError.value = 'order.form.phoneError'
      contactSection.value?.focusInvalidField()
      break
    case 'address_missing':
      addressError.value = true
      addressSection.value?.focusInvalidField()
      break
    case 'fulfillment_missing':
      flowStore.openPicker(fulfillmentStore.availableModes[0] ?? 'delivery')
      break
  }
}
</script>

<template>
  <form
    class="flex flex-col gap-5 lg:col-start-1 lg:row-span-2 lg:grid lg:grid-rows-subgrid lg:gap-y-6 lg:self-stretch"
    novalidate
    @submit.prevent="handleSubmit"
  >
    <div class="flex flex-col gap-5 lg:gap-6">
      <h2 class="text-xl font-bold text-gray-950">{{ headline }}</h2>

      <CheckoutContactSection
        v-if="!authenticatedPhone"
        ref="contactSection"
        v-model:phone="form.customer_phone"
        :phone-error="phoneError ? t(phoneError) : undefined"
      />
    </div>

    <div class="flex flex-col gap-5 lg:gap-6 lg:self-start">
      <CheckoutAddressSection
        ref="addressSection"
        v-model:call-operator="form.call_operator_for_address"
        :fulfillment-type="fulfillmentType"
        :fulfillment-options="fulfillmentOptions"
        :is-delivery="isDelivery"
        :has-pickup="fulfillmentStore.methods.includes('pickup')"
        :address-caption="addressCaption"
        :address-text="addressRow.text || addressRow.title"
        :needs-address-entry="needsAddressEntry"
        :inline-address="inlineAddress"
        :show-city="branchStore.showCity"
        :city="branchStore.activeBranch?.branch_info?.city ?? null"
        :can-use-operator="canUseOperator"
        :address-error="addressError && inlineAddressMissing"
        :closed-notice="closedNotice"
        :checking-delivery="isDelivery && delivery.pending.value && !form.call_operator_for_address"
        :delivery-hint="
          isDelivery && delivery.price.value !== 0 && !form.call_operator_for_address
            ? delivery.hint.value
            : null
        "
        :delivery-blocked="delivery.blocked.value"
        @select-fulfillment="selectFulfillment"
        @open-picker="openAddressPicker"
        @update:address="updateInlineAddress"
      />

      <OrderTimeSelect
        v-model="form.cook_by"
        :fulfillment="fulfillmentType"
        :order-time="orderTime"
      />

      <CheckoutPaymentSection
        :method="form.payment_method"
        :payment-label="paymentLabel"
        :payment-options="paymentOptions"
        :saved-payment-available="savedPayment.available.value"
        :saved-methods="savedPayment.methods.value"
        :selected-id="savedPayment.selectedId.value"
        :removing-id="savedPayment.removingId.value"
        :error="savedPayment.error.value"
        @select-payment="pickPayment"
        @select-saved-payment="selectSavedPayment"
        @remove-saved-payment="savedPayment.remove"
      />

      <div :class="sectionClass">
        <p :class="captionClass">{{ t('order.form.comment') }}</p>
        <OrderPickRow
          v-if="!commentOpen"
          arrow="none"
          :title="form.comment || t('order.form.addComment')"
          :text="form.comment ? undefined : t('order.form.commentPlaceholder')"
          class="[overflow-wrap:anywhere]"
          @click="editComment"
        >
          <template #icon><MessageFilledIcon class="size-[22px]" /></template>
        </OrderPickRow>
        <textarea
          v-else
          ref="commentInput"
          v-model="form.comment"
          rows="2"
          :aria-label="t('order.form.comment')"
          :aria-invalid="commentRejected || undefined"
          :aria-describedby="commentRejected ? 'checkout-comment-error' : undefined"
          :placeholder="t('order.form.commentPlaceholder')"
          class="w-full resize-y rounded-2xl bg-gray-100 px-4 py-3 text-base text-gray-900 focus:outline-2 focus:-outline-offset-2 focus:outline-primary"
          @blur="closeComment"
        />
        <p
          v-if="commentRejected"
          id="checkout-comment-error"
          role="alert"
          class="text-sm font-medium text-red-600"
        >
          {{ t('order.form.commentRejected') }}
        </p>
      </div>

      <label
        v-if="
          form.payment_method === 'online' &&
          savedPayment.available.value &&
          !savedPayment.selectedId.value
        "
        class="flex cursor-pointer items-start gap-3 rounded-2xl bg-gray-100 px-4 py-3 text-sm text-gray-900"
      >
        <input v-model="savedPayment.saveNew.value" type="checkbox" class="mt-1 accent-primary" />
        <span>{{ t('order.savedPayment.saveConsent') }}</span>
      </label>

      <CheckoutLoyaltySection v-model:use-stars="useStars" :max-stars="maxStars" />

      <div>
        <OrderComposition compact class="mb-4 lg:hidden" />
        <div class="flex flex-col gap-2 text-sm text-gray-600">
          <div class="flex justify-between">
            <span>{{ t('order.form.itemsSubtotal') }}</span>
            <span class="tabular-nums">{{ formatPrice(cartStore.subtotalAmount) }}</span>
          </div>
          <div v-if="cartStore.discountAmount > 0" class="flex justify-between">
            <span>{{ t('cart.discount') }}</span>
            <span class="tabular-nums">−{{ formatPrice(cartStore.discountAmount) }}</span>
          </div>
          <div v-if="starsToSpend > 0" class="flex justify-between">
            <span>{{ t('loyalty.spent') }}</span>
            <span class="tabular-nums">−{{ formatPrice(starsToSpend * 100) }}</span>
          </div>
          <button
            v-if="deliveryFee !== null"
            type="button"
            class="flex w-full cursor-pointer justify-between text-left"
            @click="openAddressPicker"
          >
            <span>{{ t('delivery.line') }}</span>
            <span class="tabular-nums">
              {{ deliveryFee ? formatPrice(deliveryFee) : t('common.free') }}
            </span>
          </button>
          <div
            class="mt-1 flex justify-between border-t border-gray-200 pt-3 text-base font-bold text-gray-950"
          >
            <span>{{ t('order.form.orderTotal') }}</span>
            <span class="tabular-nums">{{ formatPrice(orderTotal) }}</span>
          </div>
          <LoyaltyEarnings plain :spend-points="starsToSpend" />
        </div>
      </div>

      <p v-if="!fulfillmentStore.canOrder" class="text-center text-sm font-medium text-red-500">
        {{ t('errors.codes.fulfillment_unavailable') }}
      </p>
      <p v-if="deliveryBlocked" class="text-center text-sm font-medium text-red-500">
        {{ delivery.hint.value }}
      </p>
      <div v-if="fulfillmentSync === 'failed'" role="alert" class="text-center text-sm">
        <p>{{ t('order.form.fulfillmentSyncFailed') }}</p>
        <Button type="button" variant="text" :label="t('common.retry')" @click="retryFulfillment" />
      </div>
      <div class="flex items-center gap-3">
        <div class="hidden shrink-0 md:block">
          <Button
            type="button"
            :label="t('order.form.backToCart')"
            icon="pi pi-angle-left"
            variant="text"
            severity="secondary"
            class="h-12 rounded-full! text-sm font-semibold"
            @click="emit('back')"
          />
        </div>
        <Button
          type="submit"
          :label="
            savedPayment.selectedId.value && savedPayment.available.value
              ? t('order.savedPayment.payAmount', { amount: formatPrice(orderTotal) })
              : t('order.form.submit')
          "
          :disabled="
            cartBlocked ||
            cartUpdating ||
            deliveryBlocked ||
            !fulfillmentStore.canOrder ||
            !orderTime.isAvailable(form.cook_by)
          "
          icon="pi pi-check"
          iconPos="right"
          :loading="isLoading"
          class="min-w-0 flex-1 h-12 rounded-full! text-sm font-semibold"
        />
      </div>

      <OrderConsent />
    </div>
  </form>
</template>
