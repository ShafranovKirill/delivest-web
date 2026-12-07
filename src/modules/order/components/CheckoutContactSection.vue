<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import PhoneInput from '@/modules/shared/components/PhoneInput.vue'
import { captionClass, sectionClass } from '../utils/formLayout'

defineProps<{ phone: string; phoneError?: string }>()
const emit = defineEmits<{ 'update:phone': [phone: string] }>()
const { t } = useI18n()
const phoneSection = ref<HTMLElement | null>(null)

function focusInvalidField() {
  requestAnimationFrame(() => {
    const input = phoneSection.value?.querySelector<HTMLInputElement>('input[name="phone"]')
    input?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    input?.focus()
  })
}

defineExpose({ focusInvalidField })
</script>

<template>
  <div ref="phoneSection" :class="sectionClass">
    <label for="checkout-phone" :class="['block', captionClass]">{{
      t('order.form.phoneCaption')
    }}</label>
    <div class="relative">
      <span
        class="pointer-events-none absolute inset-y-0 start-4 z-10 grid w-8 place-items-center text-gray-900"
        aria-hidden="true"
      >
        <i class="pi pi-phone text-[19px]!" />
      </span>
      <PhoneInput
        id="checkout-phone"
        :model-value="phone"
        @update:model-value="emit('update:phone', $event)"
        required
        class="w-full rounded-2xl! border-0! bg-gray-100! py-3.5! ps-[58px]! pe-4! text-base! tabular-nums text-gray-900! hover:bg-gray-200/70! focus:ring-2! focus:ring-inset!"
        :class="phoneError ? 'ring-2! ring-inset! ring-red-500!' : 'focus:ring-primary!'"
        :invalid="Boolean(phoneError)"
        :aria-invalid="Boolean(phoneError) || undefined"
        :aria-describedby="phoneError ? 'checkout-phone-error' : undefined"
      />
    </div>
    <p
      v-if="phoneError"
      id="checkout-phone-error"
      class="text-sm font-medium text-red-600"
      role="alert"
    >
      {{ phoneError }}
    </p>
  </div>
</template>
