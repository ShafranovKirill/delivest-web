<script setup lang="ts">
import SvgArtwork from '@/modules/shared/components/ui/SvgArtwork.vue'
import envelope from '@/assets/illustrations/contacts-envelope.svg?raw'
import map from '@/assets/illustrations/contacts-map.svg?raw'
defineProps<{
  title: string
  kind: 'reach' | 'place'
}>()
</script>

<template>
  <div
    class="contact-section-header flex min-h-24 items-center justify-between gap-3 border-b border-primary/10 px-5 py-3 sm:px-6"
  >
    <h2 class="min-w-0 text-lg font-bold leading-tight text-gray-950 sm:text-xl">{{ title }}</h2>

    <SvgArtwork
      v-if="kind === 'reach'"
      :source="envelope"
      class="w-[85px] shrink-0 text-primary-strong"
    />

    <SvgArtwork v-else :source="map" class="w-[85px] shrink-0 text-primary-strong" />
  </div>
</template>

<style scoped>
.contact-section-header {
  background: color-mix(in srgb, var(--color-primary) 9%, var(--surface-card, white));
}
</style>
