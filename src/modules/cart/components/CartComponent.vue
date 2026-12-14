<script setup lang="ts">
import { onMounted } from 'vue'
import { useFulfillmentStore } from '@/modules/fulfillment/stores/fulfillment.store'
import CartItemCard from './CartItem.vue'
import CartGiftChoiceCards from './CartGiftChoiceCards.vue'
import CartPromotions from './CartPromotions.vue'
import CartSuggestions from './CartSuggestions.vue'
import CartTotals from './CartTotals.vue'
import CartCutlery from './CartCutlery.vue'
import PromoCodeInput from './PromoCodeInput.vue'
import { useCartStore } from '../stores/cart.store.ts'
import { isNavigationFailure, NavigationFailureType, useRoute, useRouter } from 'vue-router'
import { useDesktopModalStore } from '@/modules/widgets/modal/desktop-modal/stores/modal.store.ts'
import { useMobileModalStore } from '@/modules/widgets/modal/mobile-modal/stores/modal.store.ts'
import { useI18n } from 'vue-i18n'
import { useCartHeadline } from '../composables/useCartHeadline'
import { useDeliveryQuote } from '@/modules/fulfillment/composables/useDeliveryQuote'

const cartStore = useCartStore()
const fulfillment = useFulfillmentStore()
const router = useRouter()
const route = useRoute()
const { t } = useI18n()
const delivery = useDeliveryQuote()
const headline = useCartHeadline()

const desktopModalStore = useDesktopModalStore()
const mobileModalStore = useMobileModalStore()

onMounted(() => {
  if (!cartStore.isInitialized) {
    cartStore.fetchCart().catch(console.error)
  }
})

async function handleCheckout() {
  const slug = route.params.slug
  const destination = slug ? { name: 'checkout', params: { slug } } : { name: 'checkout' }
  const failure = await router.push(destination).catch(() => true)
  if (failure && !isNavigationFailure(failure, NavigationFailureType.duplicated)) return

  desktopModalStore.closeModal()
  mobileModalStore.closeModal()
}

function goToCatalog() {
  desktopModalStore.closeModal()
  mobileModalStore.closeModal()

  const slug = route.params.slug
  if (slug) {
    router.push({ name: 'menu', params: { slug } })
  } else {
    router.push({ name: 'menu' })
  }
}
</script>

<template>
  <div class="w-full h-full min-h-0 flex flex-col overflow-hidden bg-white">
    <div
      v-if="cartStore.isLoading && !cartStore.isInitialized"
      class="p-6 text-center text-sm text-muted-foreground my-auto"
    >
      {{ t('cart.loading') }}
    </div>

    <div
      v-else-if="cartStore.isEmpty"
      class="flex flex-col items-center justify-center h-full my-auto py-12 px-6 text-center"
    >
      <div
        class="w-16 h-16 rounded-full bg-muted/60 flex items-center justify-center mb-4 text-muted-foreground"
      >
        <i class="pi pi-shopping-cart text-2xl"></i>
      </div>

      <h3 class="text-base font-semibold text-foreground mb-1">
        {{ t('errors.codes.cart_is_empty') }}
      </h3>

      <p class="text-sm text-muted-foreground max-w-xs mb-6">
        {{ t('cart.emptyText') }}
      </p>

      <button
        type="button"
        @click="goToCatalog"
        class="py-2.5 px-5 rounded-xl bg-(--p-primary-500) text-white font-medium text-sm transition-opacity hover:opacity-90"
      >
        {{ t('cart.toCatalog') }}
      </button>
    </div>

    <template v-else>
      <div
        class="flex-1 min-h-0 overflow-y-auto flex flex-col gap-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <p class="text-lg font-extrabold text-gray-950">{{ headline }}</p>

        <div class="flex flex-col gap-3">
          <CartItemCard v-for="item in cartStore.items" :key="item.key" :item="item" />
          <CartGiftChoiceCards />
          <CartCutlery v-if="cartStore.cutleryEnabled" />
        </div>

        <CartSuggestions class="pt-2" />

        <div class="mt-auto flex flex-col gap-4 border-t border-gray-200 pb-1 pt-4">
          <CartPromotions hints-mode="carousel" />
          <PromoCodeInput />
          <CartTotals />
        </div>
      </div>

      <div class="z-20 bg-white pt-2 pb-[env(safe-area-inset-bottom)]">
        <p v-if="!fulfillment.canOrder" class="mb-2 text-center text-sm text-red-500">
          {{ t('errors.codes.fulfillment_unavailable') }}
        </p>
        <p v-if="cartStore.hasStopped" class="mb-2 text-center text-sm text-red-500">
          {{ t('cart.removeSoldOut') }}
        </p>
        <p
          v-else-if="fulfillment.current?.type === 'delivery' && delivery.blocked.value"
          class="mb-2 text-center text-sm font-medium text-red-500"
        >
          {{ delivery.hint.value }}
        </p>
        <button
          type="button"
          @click="handleCheckout"
          :disabled="
            cartStore.isLoading ||
            cartStore.hasStopped ||
            !fulfillment.canOrder ||
            (fulfillment.current?.type === 'delivery' && delivery.blocked.value)
          "
          class="flex min-h-12 w-full items-center justify-between gap-3 px-5 rounded-2xl bg-(--p-primary-500) text-white font-medium text-base transition-opacity hover:opacity-90 disabled:opacity-50 shadow-sm"
        >
          <span>{{ t('cart.checkout') }}</span>
          <i class="pi pi-arrow-right text-sm" aria-hidden="true" />
        </button>
      </div>
    </template>
  </div>
</template>
