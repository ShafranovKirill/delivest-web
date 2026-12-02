<script setup lang="ts">
import { computed } from 'vue'
import SvgArtwork from '@/modules/shared/components/ui/SvgArtwork.vue'
import delivery from '@/assets/illustrations/fulfillment-delivery.svg?raw'
import pickup from '@/assets/illustrations/fulfillment-pickup.svg?raw'

const props = defineProps<{ kind: 'delivery' | 'pickup' }>()
const source = computed(() => (props.kind === 'delivery' ? delivery : pickup))
</script>

<template>
  <SvgArtwork :source="source" />
</template>
