import type { InjectionKey, Ref } from 'vue'
import type { components } from '@/api/types'

export type AddressQuery = { data: Ref<components['schemas']['ClientAddress'][] | undefined> }
export const addressQueryKey: InjectionKey<AddressQuery> = Symbol('addressQuery')
