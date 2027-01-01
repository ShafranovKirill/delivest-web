import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { useColorMode, useStorage } from '@vueuse/core'

export type ThemeMode = 'light' | 'dark' | 'auto'

export const THEME_STORAGE_KEY = 'delivest-theme'

export const useThemeStore = defineStore('theme', () => {
  const defaultTheme = ref<ThemeMode>('light')
  const preference = useStorage<ThemeMode | null>(THEME_STORAGE_KEY, null, undefined, {
    writeDefaults: false,
  })
  const colorMode = useColorMode({
    storageKey: null,
    initialValue: 'light',
    disableTransition: true,
  })

  watch(
    [preference, defaultTheme],
    ([selected, defaultTheme]) => {
      colorMode.store.value =
        selected === 'light' || selected === 'dark' || selected === 'auto'
          ? selected
          : defaultTheme
    },
    { immediate: true, flush: 'sync' },
  )

  const mode = computed<ThemeMode>({
    get: () => colorMode.store.value as ThemeMode,
    set: (value) => (preference.value = value),
  })

  const isDark = computed(() => colorMode.state.value === 'dark')

  function toggle() {
    mode.value = isDark.value ? 'light' : 'dark'
  }

  function setDefaultTheme(value: ThemeMode) { defaultTheme.value = value }

  return { mode, isDark, toggle, setDefaultTheme }
})
