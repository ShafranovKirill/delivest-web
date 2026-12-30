import { watch, type Ref } from 'vue'
import { useOrderTime, type Fulfillment } from './useOrderTime'

export function useCheckoutTime(
  branchId: Ref<string | undefined>,
  fulfillment: Ref<Fulfillment>,
  deliveryMinutes: Ref<number | null>,
  prepMinutes: Ref<number | null>,
  cookBy: Ref<string | null>,
) {
  const orderTime = useOrderTime(fulfillment, deliveryMinutes, prepMinutes)

  watch([branchId, fulfillment], ([nextBranch, nextType], [previousBranch, previousType]) => {
    if ((nextBranch !== previousBranch || nextType !== previousType) && cookBy.value !== null)
      cookBy.value = ''
  })

  return orderTime
}
