<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import ResponsiveSheet from '@/modules/shared/components/ui/ResponsiveSheet.vue'
import CashBanknoteFilledIcon from '~icons/tabler/cash-banknote-filled'
import CreditCardFilledIcon from '~icons/tabler/credit-card-filled'
import OrderPickRow from './OrderPickRow.vue'
import type { SavedPaymentMethod } from '../api/savedPaymentMethods.service'
import type { PaymentMethod } from '../utils/checkoutPayload'
import { captionClass, sectionClass } from '../utils/formLayout'

defineProps<{
  method: PaymentMethod
  paymentLabel: string
  paymentOptions: Array<{ value: PaymentMethod; label: string }>
  savedPaymentAvailable: boolean
  savedMethods: SavedPaymentMethod[]
  selectedId: string | null
  removingId: string | null
  error: boolean
}>()
const emit = defineEmits<{
  selectPayment: [method: PaymentMethod]
  selectSavedPayment: [id: string]
  removeSavedPayment: [id: string]
}>()
const { t } = useI18n()
const paymentOpen = ref(false)

function pickPayment(method: PaymentMethod) {
  emit('selectPayment', method)
  paymentOpen.value = false
}

function selectSavedPayment(id: string) {
  emit('selectSavedPayment', id)
  paymentOpen.value = false
}
</script>

<template>
  <div :class="sectionClass">
    <p :class="captionClass">{{ t('order.form.paymentCaption') }}</p>
    <OrderPickRow
      :title="paymentLabel"
      :text="t('order.form.changePayment')"
      aria-haspopup="dialog"
      @click="paymentOpen = true"
    >
      <template #icon>
        <CashBanknoteFilledIcon v-if="method === 'cash'" class="size-[22px]" />
        <CreditCardFilledIcon v-else class="size-[22px]" />
      </template>
    </OrderPickRow>
  </div>

  <ResponsiveSheet
    v-model:visible="paymentOpen"
    :aria-label="t('order.form.paymentCaption')"
    desktop-class="w-[min(92vw,420px)]"
  >
    <template #header>
      <h3 class="text-xl font-extrabold text-gray-950">{{ t('order.form.paymentCaption') }}</h3>
    </template>
    <div class="flex flex-col gap-2">
      <button
        v-for="option in paymentOptions"
        :key="option.value"
        type="button"
        class="flex items-center justify-between rounded-2xl border-2 px-4 py-3.5 text-left font-semibold transition-colors cursor-pointer"
        :class="
          method === option.value
            ? 'border-primary-fill bg-white text-gray-950'
            : 'border-gray-100 bg-gray-50 text-gray-800 hover:border-primary'
        "
        @click="pickPayment(option.value)"
      >
        <span>{{ option.label }}</span>
        <i v-if="method === option.value" class="pi pi-check text-sm" />
      </button>
      <template v-if="method === 'online' && savedPaymentAvailable">
        <div v-for="method in savedMethods" :key="method.id" class="flex gap-2">
          <button
            type="button"
            class="flex min-w-0 flex-1 items-center justify-between rounded-2xl border-2 px-4 py-3.5 text-left font-semibold"
            :class="
              selectedId === method.id
                ? 'border-primary-fill bg-white'
                : 'border-gray-100 bg-gray-50'
            "
            @click="selectSavedPayment(method.id)"
          >
            <span class="truncate"
              >{{ method.title }}{{ method.last4 ? ` · ${method.last4}` : '' }}</span
            >
            <i v-if="selectedId === method.id" class="pi pi-check text-sm" />
          </button>
          <button
            type="button"
            class="rounded-2xl px-3 text-red-600 hover:bg-red-50"
            :disabled="removingId !== null"
            :aria-label="
              t('order.savedPayment.remove', {
                title: `${method.title}${method.last4 ? ` · ${method.last4}` : ''}`,
              })
            "
            @click="emit('removeSavedPayment', method.id)"
          >
            <i class="pi pi-trash" aria-hidden="true" />
          </button>
        </div>
        <p v-if="error" class="text-sm text-red-600">
          {{ t('order.savedPayment.loadFailed') }}
        </p>
      </template>
    </div>
  </ResponsiveSheet>
</template>
