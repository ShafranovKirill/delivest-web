<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useStarsLabel } from '../composables/useStarsLabel'
defineProps<{
  plain?: boolean
  baseStars: number
  productStars: number
  enabled: boolean
}>()
const { t } = useI18n()
const label = useStarsLabel()
</script>
<template>
  <p v-if="plain && baseStars + productStars > 0 && enabled" class="flex items-center justify-between gap-3 text-sm">
    <span class="text-gray-500">{{ t('loyalty.earnForOrder') }}</span>
    <span class="inline-flex items-center gap-1.5 whitespace-nowrap font-medium tabular-nums text-primary">
      <i class="pi pi-star-fill" aria-hidden="true" />+{{ label(baseStars + productStars) }}
    </span>
  </p>
  <div
    v-else-if="!plain && baseStars + productStars > 0 && enabled"
    class="space-y-2 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800"
  >
    <div v-if="productStars > 0" class="space-y-1 text-xs text-amber-700">
      <div class="flex justify-between gap-3">
        <span>{{ t('loyalty.fromAmount') }}</span
        ><span>+{{ label(baseStars) }}</span>
      </div>
      <div class="flex justify-between gap-3">
        <span>{{ t('loyalty.fromProducts') }}</span
        ><span>+{{ label(productStars) }}</span>
      </div>
    </div>
    <div class="flex items-center justify-between gap-3 font-semibold">
      <span>{{ t('loyalty.earnTotal') }}</span>
      <span class="inline-flex items-center gap-1.5 whitespace-nowrap"
        ><i class="pi pi-star-fill" aria-hidden="true" />+{{ label(baseStars + productStars) }}</span
      >
    </div>
  </div>
</template>
