import type { InjectionKey, Ref } from 'vue'

export type CatalogSuggestion = {
  id: string
  name: string
  photo_url?: string | null
  price: number
  popular?: boolean | null
  suggested?: boolean | null
}

export const catalogSuggestionsKey: InjectionKey<() => Ref<CatalogSuggestion[]>> = Symbol('catalogSuggestions')
