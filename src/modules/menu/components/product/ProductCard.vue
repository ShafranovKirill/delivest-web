<script setup lang="ts">
import { StarRewardBadge } from '@/modules/shared'
import { useBranchStore } from '@/modules/branch'

import type { MenuProduct } from '../../api/menu.service'
import { ProductImage } from '@/modules/shared'
import { useMenuStore } from '../../stores/menu.store'
import AddToCartSwitch from './button/AddToCartSwitch.vue'
import ProductTagBadges from './tags/ProductTagBadges.vue'
import { CARD_IMAGE_SIZES } from '@/modules/shared'

const props = defineProps<{ product: MenuProduct }>()
const menuStore = useMenuStore()

const branchStore = useBranchStore()
</script>

<template>
  <Card
    class="group relative w-full h-full flex flex-col shrink-0 grow-0 rounded-4xl! p-2 overflow-hidden shadow-none!"
  >
    <template #content>
      <div class="flex flex-col h-full items-center justify-between">
        <button
          type="button"
          :aria-label="props.product.name"
          class="absolute inset-0 w-full cursor-pointer rounded-4xl focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
          @click="menuStore.openProductModal(product)"
        />
        <div class="pointer-events-none relative flex flex-col items-center w-full">
          <div class="absolute left-2 top-2 z-10 flex items-start gap-1">
            <ProductTagBadges :tags="product.tags ?? []" />
            <StarRewardBadge :enabled="branchStore.activeBranch?.branch_info?.loyalty?.enabled === true" :amount="product.stars_reward" compact />
          </div>
          <ProductImage
            coordinated
            :src="product.photo_url"
            :variants="product.photo_variants"
            :sizes="CARD_IMAGE_SIZES"
            :alt="product.name"
            class="w-full mb-2 aspect-square rounded-4xl transition-transform duration-500 ease-in-out group-hover:translate-y-1.5 motion-reduce:transition-none motion-reduce:transform-none"
            :class="{ 'opacity-50 grayscale': product.stopped }"
          />
          <p class="text-xl font-bold text-center mb-2">{{ product.name }}</p>
        </div>

        <div class="pointer-events-none relative w-full [&_button]:pointer-events-auto">
          <AddToCartSwitch :product="product" />
        </div>
      </div>
    </template>
  </Card>
</template>

<style scoped>
:deep(.p-card-body),
:deep(.p-card-content) {
  padding: 0 !important;
  height: 100%;
  display: flex;
  flex-direction: column;
}
</style>
