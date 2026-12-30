<script setup lang="ts">
import { StarRewardBadge } from '@/modules/shared'
import { useBranchStore } from '@/modules/branch'
import ProductLoadState from './ProductLoadState.vue'

import ProductNutrition from '../ProductNutrition.vue'
import { ProductImage } from '@/modules/shared'
import ModifierPicker from '../ModifierPicker.vue'
import { useMenuStore } from '@/modules/menu/stores/menu.store.ts'
import { storeToRefs } from 'pinia'
import ResponsiveSheet from '@/modules/shared/components/ui/ResponsiveSheet.vue'
import AddToCartButton from '../button/AddToCartButton.vue'
import ProductTagPills from '../tags/ProductTagPills.vue'
import { useI18n } from 'vue-i18n'
import { computed, ref } from 'vue'

const menuStore = useMenuStore()
const { t } = useI18n()
const { activeProduct } = storeToRefs(menuStore)

const weightKey = computed(() =>
  activeProduct.value?.measure_unit === 'ml' ? 'common.milliliters' : 'common.grams',
)
const groups = computed(() => activeProduct.value?.modifier_groups ?? [])
const selected = ref<string[]>([])

const branchStore = useBranchStore()
</script>

<template>
  <ResponsiveSheet
    v-model:visible="menuStore.isProductModalOpen"
    focus-close
    sheet-class="product-sheet h-[94dvh]!"
    :sheet-pt="{
      content: { class: 'min-h-0! flex-1 overflow-y-auto! overscroll-contain p-4! pt-2!' },
      footer: { class: 'border-t border-gray-100 px-4! pt-4!' },
    }"
  >
    <ProductLoadState v-if="menuStore.productLoadState !== 'idle'" />
    <div v-else>
      <div class="w-full flex justify-center items-center shrink-0">
        <ProductImage
          :src="activeProduct?.photo_url"
          :variants="activeProduct?.photo_variants"
          sizes="(min-width: 640px) 256px, 200px"
          :alt="activeProduct?.name"
          class="aspect-square w-full max-w-50 rounded-4xl sm:max-w-64"
          :class="{ 'opacity-50 grayscale': activeProduct?.stopped }"
        />
      </div>

      <div class="mt-3 flex flex-col">
        <div class="flex flex-col gap-2">
          <ProductTagPills :tags="activeProduct?.tags ?? []" />
          <h2 class="min-w-0 text-2xl font-semibold tracking-tight text-gray-900 [overflow-wrap:anywhere]">
            {{ activeProduct?.name }}
          </h2>

          <div
            v-if="activeProduct?.weight || activeProduct?.quantity"
            class="flex items-center gap-2 text-sm text-gray-500"
          >
            <span v-if="activeProduct?.weight">
              {{ t(weightKey, { value: activeProduct.weight }) }}
            </span>
            <span v-if="activeProduct?.weight && activeProduct?.quantity" aria-hidden="true"
              >·</span
            >
            <span v-if="activeProduct?.quantity">
              {{ t('common.pieces', { count: activeProduct.quantity }) }}
            </span>
          </div>

          <p
            v-if="activeProduct?.description"
            class="text-sm leading-relaxed text-gray-600 sm:text-base"
          >
            {{ activeProduct.description }}
          </p>
          <ProductNutrition :nutrition="activeProduct?.nutrition" />
          <StarRewardBadge :enabled="branchStore.activeBranch?.branch_info?.loyalty?.enabled === true" :amount="activeProduct?.stars_reward" />
          <ModifierPicker
            v-if="groups.length && !activeProduct?.stopped"
            :key="activeProduct?.id"
            v-model="selected"
            :groups="groups"
            :combo="activeProduct?.is_combo"
            class="pt-2"
          />
        </div>
      </div>
    </div>
    <template #footer>
      <AddToCartButton v-if="menuStore.productLoadState === 'idle'"
        v-model="selected"
        :product="activeProduct"
        :show-modifiers="false"
        class="w-full"
        @added="menuStore.closeProductModal()"
      />
    </template>
  </ResponsiveSheet>
</template>

<style>
@media (max-width: 767px) {
  .p-dialog.responsive-sheet.product-sheet {
    max-height: 94dvh !important;
    padding-bottom: 0 !important;
  }
}
</style>
