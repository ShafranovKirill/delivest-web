import { computed, shallowRef, ref, watch, type Ref } from 'vue'
import { useAuthStore } from '@/modules/auth/stores/auth.store'
import { useBranchStore } from '@/modules/branch/stores/branch.store'
import type { FulfillmentType } from '@/modules/cart/api/cart.service'
import { useCartStore } from '@/modules/cart/stores/cart.store'

export function useCheckoutFulfillmentSync(
  fulfillment: Readonly<Ref<FulfillmentType>>,
  hasChoice: Readonly<Ref<boolean>>,
) {
  const auth = useAuthStore()
  const branch = useBranchStore()
  const cart = useCartStore()
  const hasBranch = computed(() => Boolean(branch.activeBranch?.id))
  const attempt = ref(0)
  const request = computed(() => {
    if (!hasBranch.value || auth.sessionChanging || !hasChoice.value) return null
    return {
      generation: cart.contextGeneration,
      fulfillment: fulfillment.value,
      attempt: attempt.value,
    }
  })
  const settled = shallowRef<{
    request: NonNullable<typeof request.value>
    status: 'ready' | 'failed'
  }>()
  const status = computed(() => {
    if (auth.sessionChanging) return 'pending'
    if (!request.value) return 'ready'
    return settled.value?.request === request.value ? settled.value.status : 'pending'
  })

  watch(
    request,
    async (current, _previous, onCleanup) => {
      if (!current) return

      let active = true
      onCleanup(() => {
        active = false
      })
      try {
        await cart.setFulfillment(current.fulfillment)
        if (active && request.value === current)
          settled.value = { request: current, status: 'ready' }
      } catch {
        if (active && request.value === current)
          settled.value = { request: current, status: 'failed' }
      }
    },
    { immediate: true },
  )

  function retry() {
    if (status.value === 'failed') attempt.value++
  }

  return { status, retry }
}
