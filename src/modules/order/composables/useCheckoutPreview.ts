import { ref, shallowRef, watch } from 'vue'
import { api } from '@/api/client'
import type { paths } from '@/api/types'

type Operation = paths['/client/cart/{cart_id}/preview']['post']
type Preview = Operation['responses'][200]['content']['application/json']['data']
type Input = {
  cartId: string
  revision: string
  sessionEpoch: number
  subtotal: number
  addressKey: string
  body: NonNullable<Operation['requestBody']>['content']['application/json']
}

export function useCheckoutPreview(input: () => Input | null) {
  const preview = shallowRef<Preview | null>(null)
  const failed = ref(false)
  const attempt = ref(0)
  watch(
    [input, attempt],
    ([request], _, invalidate) => {
      preview.value = null
      failed.value = false
      if (!request) return
      const controller = new AbortController()
      const { signal } = controller
      // A second visit to the same address owns a different signal, even if transport ignores abort.
      const timer = setTimeout(async () => {
        try {
          const { data } = await api.post<{ data: Preview }>(
            `/client/cart/${request.cartId}/preview`,
            request.body,
            { signal },
          )
          if (signal.aborted) return
          const result = data.data
          if (
            result.branch_id !== request.body.branch_id ||
            result.cart_revision !== request.revision ||
            result.status !== 'ok' ||
            result.total == null
          ) {
            failed.value = true
            return
          }
          preview.value = result
        } catch {
          if (!signal.aborted) failed.value = true
        }
      }, 100)
      invalidate(() => {
        clearTimeout(timer)
        controller.abort()
      })
    },
    { immediate: true, flush: 'sync' },
  )
  return { preview, failed, retry: () => attempt.value++ }
}
