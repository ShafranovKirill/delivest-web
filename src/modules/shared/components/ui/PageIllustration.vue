<script setup lang="ts">
import { computed } from 'vue'
import SvgArtwork from './SvgArtwork.vue'
import branch from '@/assets/illustrations/page-branch.svg?raw'
import contacts from '@/assets/illustrations/page-contacts.svg?raw'
import promotions from '@/assets/illustrations/page-promotions.svg?raw'

const props = defineProps<{ kind: 'branch' | 'contacts' | 'stock' }>()
const source = computed(() => ({ branch, contacts, stock: promotions })[props.kind])
</script>

<template>
  <SvgArtwork :source="source" class="block w-full" />
</template>
