const recoveryKey = 'checkout-chunk-recovery'
const importFailure =
  /failed to fetch dynamically imported module|error loading dynamically imported module|importing a module script failed|unable to preload css/i

export function recoverCheckoutChunk(error: unknown, href: string, browser: Window = window) {
  if (
    !browser.navigator.onLine ||
    !(error instanceof Error) ||
    !importFailure.test(error.message)
  )
    return false

  try {
    if (browser.sessionStorage.getItem(recoveryKey)) return false
    browser.sessionStorage.setItem(recoveryKey, href)
  } catch {
    // Without a persisted attempt, a broken build could keep reloading the tab.
    return false
  }

  browser.location.replace(href)
  return true
}

export function finishCheckoutChunkRecovery(browser: Window = window) {
  try {
    browser.sessionStorage.removeItem(recoveryKey)
  } catch {
    // A storage restriction must not interfere with a successful navigation.
  }
}
