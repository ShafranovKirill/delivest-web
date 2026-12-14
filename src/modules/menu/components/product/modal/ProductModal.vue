<script setup lang="ts">
import DesktopProductModal from './DesktopProductModal.vue'
import MobileProductModal from './MobileProductModal.vue'
import { computed } from 'vue'
import { useMenuStore } from '@/modules/menu/stores/menu.store.ts'
import { useViewportStore } from '@/modules/shared/stores/viewport.store'
import { useI18n } from 'vue-i18n'

const menuStore = useMenuStore()
const viewport = useViewportStore()
const { t } = useI18n()
const dialogLabel = computed(() => {
  if (menuStore.activeProduct) return menuStore.activeProduct.name
  if (menuStore.productLoadState === 'unavailable') return t('menu.productUnavailable')
  if (menuStore.productLoadState === 'error') return t('menu.productLoadError')
  return t('menu.productLoading')
})
</script>

<template>
  <component
    :is="viewport.isMobile ? MobileProductModal : DesktopProductModal"
    v-model:visible="menuStore.isProductModalOpen"
    :aria-label="dialogLabel"
    :aria-labelledby="null"
  />
</template>
