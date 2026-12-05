<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import courierIcon from '@/assets/icons/fulfillment/courier.webp'
import restaurantIcon from '@/assets/icons/fulfillment/restaurant.webp'
import type { FulfillmentType } from '@/modules/cart/api/cart.service'
import DeliveryAddressForm from '@/modules/fulfillment/components/delivery/DeliveryAddressForm.vue'
import type { DeliveryAddress } from '@/modules/fulfillment/utils/deliveryAddress'
import { captionClass, sectionClass } from '../utils/formLayout'

defineProps<{
  fulfillmentType: FulfillmentType
  fulfillmentOptions: Array<{ value: FulfillmentType; label: string }>
  isDelivery: boolean
  hasPickup: boolean
  addressCaption: string
  addressText: string
  needsAddressEntry: boolean
  inlineAddress: DeliveryAddress
  showCity: boolean
  city: string | null
  canUseOperator: boolean
  callOperator: boolean
  addressError: boolean
  closedNotice: string | null
  checkingDelivery: boolean
  deliveryHint: string | null
  deliveryBlocked: boolean
}>()
const emit = defineEmits<{
  selectFulfillment: [method: FulfillmentType]
  openPicker: []
  'update:address': [address: DeliveryAddress]
  'update:callOperator': [enabled: boolean]
}>()
const { t } = useI18n()
const addressSection = ref<HTMLElement | null>(null)

function focusInvalidField() {
  requestAnimationFrame(() => {
    const input = addressSection.value?.querySelector<HTMLInputElement>('input')
    input?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    input?.focus()
  })
}

defineExpose({ focusInvalidField })
</script>

<template>
  <div ref="addressSection" :class="sectionClass">
    <p :class="[captionClass, 'sr-only lg:not-sr-only']">{{ addressCaption }}</p>
    <div class="flex flex-col gap-1.5 rounded-2xl bg-gray-100 p-1.5">
      <div class="flex gap-1 rounded-xl bg-gray-200 p-1" role="group" :aria-label="addressCaption">
        <button
          v-for="option in fulfillmentOptions"
          :key="option.value"
          type="button"
          class="relative min-w-0 flex-1 cursor-pointer rounded-xl px-1 py-2 text-center text-[13px] font-medium leading-tight transition-colors focus-visible:outline-2 focus-visible:outline-primary"
          :class="
            fulfillmentType === option.value
              ? 'bg-white text-gray-900 shadow-sm'
              : 'text-gray-700 hover:bg-white/50'
          "
          :aria-pressed="fulfillmentType === option.value"
          @click="emit('selectFulfillment', option.value)"
        >
          <span
            v-if="isDelivery && option.value === 'dine_in' && hasPickup"
            aria-hidden="true"
            class="pointer-events-none absolute -start-0.5 top-1/2 h-5 w-px -translate-y-1/2 bg-gray-400/65"
          />
          {{ option.label }}
        </button>
      </div>
      <DeliveryAddressForm
        v-if="needsAddressEntry && !callOperator"
        :model-value="inlineAddress"
        :suggest="false"
        manual
        :show-city="showCity"
        :city="city"
        floating-labels
        class="px-2 pb-2"
        @update:model-value="emit('update:address', $event)"
      />
      <button
        v-else
        type="button"
        class="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors duration-150 hover:bg-gray-200 focus-visible:bg-gray-200 motion-reduce:transition-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
        :aria-label="`${addressCaption}: ${addressText}`"
        @click="emit('openPicker')"
      >
        <span
          class="h-8 w-8 shrink-0 bg-current text-gray-900"
          :style="{
            mask: `url(${isDelivery ? courierIcon : restaurantIcon}) center / contain no-repeat`,
            maskMode: 'alpha',
          }"
          aria-hidden="true"
        />
        <span
          class="min-w-0 flex-1 text-sm font-medium leading-snug text-gray-900 sm:text-[15px]"
          >{{ addressText }}</span
        >
        <svg
          class="h-7 w-7 shrink-0 text-gray-500"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="m9 5 7 7-7 7"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </button>
    </div>

    <label
      v-if="canUseOperator"
      class="mt-3 flex cursor-pointer items-center gap-2 text-sm text-gray-700"
    >
      <input
        :checked="callOperator"
        type="checkbox"
        class="accent-primary"
        @change="emit('update:callOperator', ($event.target as HTMLInputElement).checked)"
      />
      {{ t('fulfillment.tellOperator') }}
    </label>
    <p v-if="addressError" class="mt-2 text-sm font-medium text-red-600" role="alert">
      {{ t('order.form.addressError') }}
    </p>

    <p v-if="closedNotice" class="mt-2 text-sm font-medium text-amber-700">
      {{ closedNotice }}
    </p>

    <p v-if="checkingDelivery" class="mt-2 text-sm font-medium text-gray-600" role="status">
      {{ t('delivery.checking') }}
    </p>
    <p
      v-if="deliveryHint"
      class="mt-2 text-sm font-medium"
      :class="deliveryBlocked ? 'text-red-500' : 'text-gray-700'"
    >
      {{ deliveryHint }}
    </p>
  </div>
</template>
