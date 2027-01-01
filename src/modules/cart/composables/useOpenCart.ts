import { useI18n } from 'vue-i18n'
import CartComponent from '../components/CartComponent.vue'
import { useViewportStore } from '@/modules/shared/stores/viewport.store'
import { useMobileModalStore } from '@/modules/shared'
import { useDesktopModalStore } from '@/modules/shared'

export function useOpenCart() {
  const { t } = useI18n()
  const viewportStore = useViewportStore()
  const mobileModalStore = useMobileModalStore()
  const desktopModalStore = useDesktopModalStore()

  return () => {
    const options = { component: CartComponent, headerTitle: t('cart.title') }
    if (viewportStore.isMobile) mobileModalStore.openModal({ ...options, kind: 'cart' })
    else desktopModalStore.openModal(options)
  }
}
