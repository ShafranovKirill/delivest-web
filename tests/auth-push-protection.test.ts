import { beforeEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { ClientSession } from '@/modules/auth'

const cache = vi.hoisted(() => ({
  cancelQueries: vi.fn(),
  removeQueries: vi.fn(),
  invalidateQueries: vi.fn(),
}))
vi.mock('@/api/client', () => ({ queryClient: cache }))
vi.mock('@/modules/franchise/stores/franchise.store', () => ({
  useFranchiseStore: () => ({ clientAuth: true, clientAuthRequired: false }),
}))

import { installPushIdentityProtection, useAuthStore } from '@/modules/auth'

const session = (id: string): ClientSession =>
  ({
    access_token: `${id}-token`,
    refresh_token: `${id}-refresh`,
    client: { id },
  }) as ClientSession

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
})

it('waits for push cleanup before switching the authenticated identity', async () => {
  const protect = vi.fn<(...args: [string | null, () => void]) => Promise<void>>()
  let release!: () => void
  protect.mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        release = resolve
      }),
  )
  installPushIdentityProtection(protect)
  const auth = useAuthStore()
  await auth.signIn(session('first'))
  const switching = auth.signIn(session('second'))
  expect(protect).toHaveBeenCalledWith('first-token', expect.any(Function))
  expect(auth.client?.id).toBe('first')
  release()
  await switching
  expect(auth.client?.id).toBe('second')
})
