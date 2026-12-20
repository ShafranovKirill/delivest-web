import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSSRApp, reactive } from 'vue'
import { renderToString } from 'vue/server-renderer'
import PoweredByDelivest from '../src/modules/widgets/powered-by/PoweredByDelivest.vue'

const franchise = reactive({ name: '' })

vi.mock('@/modules/franchise/stores/franchise.store', () => ({
  useFranchiseStore: () => franchise,
}))
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key }),
}))

async function linkFor(placement: 'sidebar' | 'footer') {
  const html = await renderToString(createSSRApp(PoweredByDelivest, { placement }))
  const href = html.match(/href="([^"]+)"/)?.[1]
  expect(href).toBeDefined()
  return new URL(href!.replaceAll('&amp;', '&'))
}

afterEach(() => {
  vi.unstubAllGlobals()
  franchise.name = ''
})

describe('PoweredByDelivest referral link', () => {
  it.each(['sidebar', 'footer'] as const)('uses the %s placement and encodes the franchise name', async (placement) => {
    vi.stubGlobal('window', { location: { hostname: 'cafe.example' } })
    franchise.name = '  Café & Бар  '

    const url = await linkFor(placement)
    expect(url.origin + url.pathname).toBe('https://delivest.ru/')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      utm_source: 'cafe.example',
      utm_medium: 'referral',
      utm_campaign: 'Café & Бар',
      utm_content: `delivest_${placement}`,
    })
  })

  it('falls back to the hostname and reacts when the franchise name arrives', async () => {
    vi.stubGlobal('window', { location: { hostname: 'cafe.example' } })
    franchise.name = '  '
    expect((await linkFor('footer')).searchParams.get('utm_campaign')).toBe('cafe.example')

    franchise.name = 'New name'
    expect((await linkFor('footer')).searchParams.get('utm_campaign')).toBe('New name')
  })
})
