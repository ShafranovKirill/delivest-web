import { computed, inject } from 'vue'
import { addressQueryKey, type AddressQuery } from '@/modules/shared'

export function useDeliveryAddresses(source?: AddressQuery) {
  const query = source ?? inject(addressQueryKey)
  if (!query) throw new Error('Address query provider is missing')
  const { data } = query
  return computed(() => data.value ?? [])
}
