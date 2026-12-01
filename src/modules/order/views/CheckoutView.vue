<script setup lang="ts">
import { computed, onMounted, onUnmounted, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import Message from 'primevue/message'

import { useCartStore } from '@/modules/cart/stores/cart.store'
import { useBranchStore } from '@/modules/branch/stores/branch.store'
import { useOrderStore } from '../stores/order.store'
import { useReturnToCart } from '@/modules/cart/composables/useReturnToCart'
import OrderForm from '../components/OrderForm.vue'
import OrderComposition from '../components/OrderComposition.vue'
import OrderSuccess from '../components/OrderSuccess.vue'
import PageShell from '@/modules/shared/components/ui/PageShell.vue'
import EmptyState from '@/modules/shared/components/ui/EmptyState.vue'
import SkeletonList from '@/modules/shared/components/ui/SkeletonList.vue'
import { useI18n } from 'vue-i18n'
import { useFunnelAnalytics } from '@/modules/analytics/useFunnelAnalytics'
import { pendingPrivateSession } from '@/api/storefront'
import { useAuthStore } from '@/modules/auth/stores/auth.store'
import AuthRequired from '@/modules/auth/components/AuthRequired.vue'

const router = useRouter()
const route = useRoute()
const returnToCart = useReturnToCart()
const cartStore = useCartStore()
const branchStore = useBranchStore()
const authStore = useAuthStore()
const orderStore = useOrderStore()
const { t } = useI18n()
const analytics = useFunnelAnalytics()
watch(
  () => [
    route.name,
    branchStore.activeBranch?.id,
    branchStore.activeBranch?.branch_info?.analytics_funnel_enabled,
  ],
  ([name, branchId]) => {
    if (name === 'checkout' && branchId) analytics.track('checkout_start')
  },
  { immediate: true },
)

const step = computed(() => Number(orderStore.activeStep))

function jumpToTop() {
  window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
}

onMounted(async () => {
  jumpToTop()
  if (route.params.orderId) return
  orderStore.resetOrderState()
  try {
    const pending = pendingPrivateSession(branchStore.activeBranch?.id ?? '', authStore.sessionEpoch)
    if (pending) await pending.catch(() => undefined)
    if (!cartStore.hasFreshCart()) await cartStore.fetchCart(branchStore.activeBranch?.id, true)
  } catch (e) {
    console.error(e)
  }
})

watch(
  [
    () => route.params.slug,
    () => route.params.orderId,
    () => route.params.orderId ? authStore.sessionEpoch : null,
    () => Boolean(route.params.orderId && authStore.sessionChanging),
  ],
  ([slug, id, , sessionChanging], [previousSlug]) => {
    if (previousSlug && (!id || slug !== previousSlug)) orderStore.resetOrderState()
    if (id && !sessionChanging) void orderStore.loadOrder(String(id))
  },
  { immediate: true },
)
onUnmounted(() => orderStore.resetOrderState())

async function submitOrder(form: Parameters<typeof orderStore.createOrder>[0]) {
  const checkoutPath = route.fullPath
  const slug = route.params.slug
  const order = await orderStore.createOrder(form)
  if (order && route.fullPath === checkoutPath) {
    await router.replace({
      name: 'order-confirmation',
      params: { slug, orderId: order.id },
    })
    if (order.payment?.confirmation_url) window.location.assign(order.payment.confirmation_url)
  }
}

watch(() => orderStore.activeStep, jumpToTop, { flush: 'post' })
watch(
  () => orderStore.createdOrderId,
  (id) => {
    if (id) {
      try {
        sessionStorage.removeItem('checkout-draft')
      } catch {
        // Checkout remains available when storage is unavailable.
      }
    }
  },
)
</script>

<template>
  <PageShell>
    <Message
      v-if="orderStore.errorMessage && !route.params.orderId"
      severity="error"
      class="mb-4 rounded-2xl!"
      :closable="false"
    >
      {{ orderStore.errorMessage }}
    </Message>

    <SkeletonList
      v-if="
        (cartStore.isLoading && !cartStore.isInitialized && !route.params.orderId) ||
        (route.params.orderId && (orderStore.isLoading || authStore.sessionChanging))
      "
      class="flex flex-col gap-3 sm:gap-4"
      item-class="h-40 rounded-3xl!"
    />

    <AuthRequired
      v-else-if="route.params.orderId && step !== 3 && authStore.isEnabled && !authStore.isAuthenticated"
      :text="t('order.success.signInToOpen')"
    />

    <EmptyState
      v-else-if="route.params.orderId && step !== 3"
      icon="pi-exclamation-circle"
      :title="t('order.success.loadFailed')"
      :text="t('order.success.loadFailedHint')"
    >
      <div class="flex flex-wrap justify-center gap-3">
        <Button
          :label="t('order.success.backToMenu')"
          rounded
          @click="router.push({ name: 'menu', params: { slug: route.params.slug } })"
        />
        <Button
          :label="t('common.callUs')"
          severity="secondary"
          rounded
          @click="router.push({ name: 'contacts', params: { slug: route.params.slug } })"
        />
      </div>
    </EmptyState>

    <EmptyState
      v-else-if="cartStore.isEmpty && step !== 3"
      icon="pi-shopping-cart"
      :title="t('cart.empty')"
      :text="t('cart.emptyHint')"
    >
      <Button :label="t('cart.toMenu')" rounded @click="router.push('/')" />
    </EmptyState>

    <div
      v-else-if="step !== 3"
      class="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] lg:grid-rows-[auto_auto] gap-3 sm:gap-4 lg:gap-y-6 items-start"
    >
      <OrderForm :isLoading="orderStore.isLoading" @submit="submitOrder" @back="returnToCart" />
      <aside class="hidden lg:col-start-2 lg:row-start-2 lg:block lg:self-start sticky top-28">
        <OrderComposition />
      </aside>
    </div>

    <OrderSuccess v-else />
  </PageShell>
</template>
