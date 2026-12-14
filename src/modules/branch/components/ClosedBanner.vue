<script setup lang="ts">
import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import { useI18n } from 'vue-i18n'
import { intlLocale } from '@/i18n'
import SvgArtwork from '@/modules/shared/components/ui/SvgArtwork.vue'
import maintenanceArtwork from '@/assets/illustrations/maintenance-cafe.svg?raw'
import { useBranchOpening } from '../composables/useBranchOpening'
import { useBranchStore } from '../stores/branch.store'
import { formatPausedUntil } from '../utils/pausedUntil'
import { addDays } from '../utils/workWindow'
import { formatClock, sameDay } from '../utils/zonedTime'
import ClosedCafeIllustration from './ClosedCafeIllustration.vue'

const { t } = useI18n()
const { activeBranch } = storeToRefs(useBranchStore())
const { isScheduleOpen, isPaused, opensAt, isOrderIntakeOpen, orderIntakeOpensAt, now } =
  useBranchOpening()

const state = computed(() => {
  if (!isScheduleOpen.value) return 'closed'
  if (isPaused.value) return 'paused'
  if (!isOrderIntakeOpen.value) return 'cutoff'
  return null
})

const description = computed(() => {
  if (state.value === 'closed' && isPaused.value) return t('branch.closed.noOpening')
  if (state.value === 'paused') {
    const info = activeBranch.value?.branch_info
    const until = info?.intake?.until
    const time = until && formatPausedUntil(until, intlLocale(), info.timezone)
    return time ? t('branch.paused.until', { time }) : null
  }
  const isCutoff = state.value === 'cutoff'
  const date = isCutoff ? orderIntakeOpensAt.value : opensAt.value
  if (!date) return null

  const message = isCutoff ? 'branch.cutoff' : 'branch.closed'
  const time = formatClock(date, intlLocale(), { hour: '2-digit', minute: '2-digit' })
  if (sameDay(date, now.value)) return t(`${message}.todayBanner`, { time })
  if (sameDay(date, addDays(now.value, 1))) return t(`${message}.tomorrowBanner`, { time })

  const day = formatClock(date, intlLocale(), {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
  })
  return t(`${message}.later`, { day, time })
})

const reason = computed(() =>
  state.value === 'paused' ? activeBranch.value?.branch_info?.intake?.reason : null,
)
</script>

<template>
  <div v-if="state" class="closed-banner-spacing w-full max-w-7xl mx-auto px-4 pb-4">
    <div
      class="closed-banner relative isolate flex min-h-32 items-center overflow-hidden rounded-3xl p-4 sm:min-h-36 sm:p-5"
    >
      <div class="relative z-10 min-w-0 pe-[clamp(5.5rem,28vw,10rem)] sm:pe-52">
        <p class="closed-banner__title text-xl font-semibold leading-tight sm:text-2xl">
          {{ t(`branch.${state}.title`) }}
        </p>
        <p v-if="description" class="mt-2 text-base leading-snug text-gray-700">
          {{ description }}
        </p>
        <p v-if="reason" class="mt-1 text-sm leading-snug text-gray-700">{{ reason }}</p>
      </div>
      <ClosedCafeIllustration v-if="state !== 'paused'" class="banner-artwork" aria-hidden="true" />
      <SvgArtwork v-else :source="maintenanceArtwork" class="banner-artwork" aria-hidden="true" />
    </div>
  </div>
</template>

<style scoped>
.closed-banner-spacing {
  /* The 60px header centers the 36px mobile menu icon and the 48px desktop cart. */
  --header-control-gap: calc(var(--spacing) * 3);
  --following-gap: calc(var(--spacing) * 4);
  --story-outline: 0px;
  padding-top: calc(var(--following-gap) - var(--story-outline) - var(--header-control-gap));
}

.closed-banner-spacing:has(+ .story-strip) {
  /* The story track adds 8px of padding to the 16px between sections. */
  --following-gap: calc(var(--spacing) * 6);
}

.closed-banner-spacing:has(+ .story-strip .story-card.outline-3) {
  --story-outline: 5px;
}

.closed-banner-spacing:has(+ .story-strip--loading:not(:focus-within)) {
  --story-outline: 4px;
}

@media (width >= 768px) {
  .closed-banner-spacing {
    --header-control-gap: calc(var(--spacing) * 1.5);
  }
}

.closed-banner {
  --closed-bg: color-mix(in srgb, var(--color-primary) 18%, var(--surface-card, white));
  background: var(--closed-bg);
}

.closed-banner__title {
  color: color-mix(in srgb, var(--color-primary) 55%, var(--color-gray-600));
}

.banner-artwork {
  position: absolute;
  top: 50%;
  inset-inline-end: clamp(0.75rem, 3vw, 1rem);
  z-index: 0;
  width: clamp(5.5rem, 28vw, 10rem);
  height: auto;
  transform: translateY(-50%);
  color: var(--color-primary-strong);
  pointer-events: none;
}

@media (min-width: 40rem) {
  .banner-artwork {
    width: 13rem;
  }
}
</style>
