import { watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/modules/auth/stores/auth.store'
import { SourceClaimService } from './sourceClaim.service'

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

export function useMobileCampaign() {
  const auth = useAuthStore()
  const route = useRoute()
  const router = useRouter()

  watch(
    () => [route.query.mobile_campaign, auth.accessToken, auth.isAuthenticated] as const,
    ([id, token, signedIn], _, onCleanup) => {
      if (typeof id !== 'string' || !uuid.test(id) || !token || !signedIn) return

      const request = new AbortController()
      onCleanup(() => request.abort())
      void SourceClaimService.claimMobile(id, token, request.signal)
        .then(() => {
          if (request.signal.aborted || route.query.mobile_campaign !== id) return
          const query = { ...route.query }
          delete query.mobile_campaign
          void router.replace({ path: route.path, query, hash: route.hash })
        })
        .catch(() => undefined)
    },
    { immediate: true },
  )
}
