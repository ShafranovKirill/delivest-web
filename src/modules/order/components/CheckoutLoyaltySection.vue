<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useStarsLabel } from '@/modules/account/composables/useStarsLabel'
import { sectionClass } from '../utils/formLayout'

defineProps<{ maxStars: number; useStars: boolean }>()
const emit = defineEmits<{ 'update:useStars': [enabled: boolean] }>()
const { t } = useI18n()
const starsLabel = useStarsLabel()
</script>

<template>
  <div v-if="maxStars > 0" :class="sectionClass">
    <label
      id="spend-stars"
      class="flex w-full cursor-pointer items-center gap-2.5 rounded-2xl bg-gray-100 px-4 py-3 transition-colors hover:bg-gray-200/70 lg:col-start-2"
    >
      <span class="grid h-8 w-8 shrink-0 place-items-center text-gray-900" aria-hidden="true">
        <i class="pi pi-star-fill text-[19px]!" />
      </span>
      <span class="min-w-0 flex-1 text-sm font-medium leading-snug text-gray-900 sm:text-[15px]">
        {{ t('loyalty.spend', { stars: starsLabel(maxStars) }) }}
      </span>
      <ToggleSwitch
        :model-value="useStars"
        @update:model-value="emit('update:useStars', $event)"
        class="shrink-0"
        style="
          --p-toggleswitch-background: var(--color-gray-200);
          --p-toggleswitch-hover-background: var(--color-gray-200);
        "
      />
    </label>
  </div>
</template>
