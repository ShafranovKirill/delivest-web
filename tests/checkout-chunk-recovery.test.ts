import { describe, expect, it, vi } from 'vitest'
import { finishCheckoutChunkRecovery, recoverCheckoutChunk } from '@/router/checkoutChunkRecovery'

function browserFixture(online = true) {
  const values = new Map([
    ['checkout-draft', '{"cook_by":"2027-01-03T11:00:00"}'],
    ['guest-session', 'guest'],
  ])
  const replace = vi.fn()
  const browser = {
    sessionStorage: {
      getItem: (key: string) => values.get(key),
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    },
    location: { replace },
    navigator: { onLine: online },
  } as unknown as Window
  return { browser, replace, values }
}

describe('checkout chunk recovery', () => {
  const failedImport = new TypeError('Failed to fetch dynamically imported module: /assets/old.js')
  const target = '/store/checkout?source=cart#time'

  it('recovers the exact target once across a reload without modifying draft or session data', () => {
    const { browser, replace, values } = browserFixture()
    expect(recoverCheckoutChunk(failedImport, target, browser)).toBe(true)
    expect(recoverCheckoutChunk(failedImport, target, browser)).toBe(false)
    expect(replace.mock.calls).toEqual([[target]])
    expect(values.get('checkout-draft')).toBe('{"cook_by":"2027-01-03T11:00:00"}')
    expect(values.get('guest-session')).toBe('guest')

    finishCheckoutChunkRecovery(browser)
    expect(recoverCheckoutChunk(failedImport, target, browser)).toBe(true)
  })

  it('stays on the current document when offline or when the error is unrelated', () => {
    const offline = browserFixture(false)
    expect(recoverCheckoutChunk(failedImport, target, offline.browser)).toBe(false)
    expect(offline.replace).not.toHaveBeenCalled()

    const online = browserFixture()
    expect(recoverCheckoutChunk(new Error('order submission failed'), target, online.browser)).toBe(
      false,
    )
    expect(online.replace).not.toHaveBeenCalled()
  })

  it('does not reload when it cannot persist the retry guard', () => {
    const { browser, replace } = browserFixture()
    vi.spyOn(browser.sessionStorage, 'setItem').mockImplementation(() => {
      throw new Error('Storage disabled')
    })
    expect(recoverCheckoutChunk(failedImport, target, browser)).toBe(false)
    expect(replace).not.toHaveBeenCalled()
  })
})
