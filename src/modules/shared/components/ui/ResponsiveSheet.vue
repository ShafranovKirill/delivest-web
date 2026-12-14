<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import Dialog from 'primevue/dialog'
import { useI18n } from 'vue-i18n'
import { useViewportStore } from '@/modules/shared/stores/viewport.store'

const props = withDefaults(
  defineProps<{
    desktopClass?: string
    desktopPt?: Record<string, { class?: string }>
    sheetClass?: string
    sheetMaxHeightClass?: string
    sheetPt?: Record<string, { class?: string }>
    sheetWhen?: boolean
    dismissableMask?: boolean
    focusReturn?: () => HTMLElement | null
    focusClose?: boolean
  }>(),
  {
    desktopClass: 'w-[min(92vw,420px)]',
    sheetWhen: true,
    dismissableMask: true,
  },
)
const visible = defineModel<boolean>('visible', { required: true })
const viewportStore = useViewportStore()
const { t } = useI18n()
const mobile = computed(() => viewportStore.isMobile && props.sheetWhen)
const dialogClass = computed(() =>
  mobile.value
    ? `responsive-sheet m-0! w-full! max-w-full! ${props.sheetMaxHeightClass ?? 'max-h-[calc(100dvh-2rem)]!'} rounded-t-4xl! rounded-b-none! overflow-hidden ${props.sheetClass ?? ''}`
    : props.desktopClass,
)
const dialogPt = computed(() => {
  if (!mobile.value)
    return {
      ...props.desktopPt,
      root: {
        ...props.desktopPt?.root,
        class: props.desktopPt?.root?.class ?? 'rounded-4xl! overflow-hidden',
      },
    }
  return {
    ...props.sheetPt,
    root: {
      ...props.sheetPt?.root,
      class: `relative flex flex-col overflow-hidden rounded-t-4xl! rounded-b-none! bg-white ${props.sheetPt?.content?.class ? 'pb-[env(safe-area-inset-bottom)]!' : ''} ${props.sheetPt?.root?.class ?? ''}`,
    },
    header: {
      ...props.sheetPt?.header,
      class: `shrink-0 pt-9! ${props.sheetPt?.header?.class ?? ''}`,
    },
    content: {
      ...props.sheetPt?.content,
      class:
        props.sheetPt?.content?.class ??
        'min-h-0 overflow-y-auto! overscroll-contain pb-[max(1rem,env(safe-area-inset-bottom))]!',
    },
    footer: {
      ...props.sheetPt?.footer,
      class: `shrink-0 pb-[max(1rem,env(safe-area-inset-bottom))]! ${props.sheetPt?.footer?.class ?? ''}`,
    },
  }
})

const handle = ref<HTMLButtonElement | null>(null)
let returnTarget: HTMLElement | null = null

function topMobileDialog() {
  const dialog = handle.value?.closest<HTMLElement>('[role="dialog"]')
  const dialogs = Array.from(
    document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]'),
  ).filter(
    (element) =>
      element.getClientRects().length && !element.classList.contains('p-dialog-leave-active'),
  )
  return visible.value && mobile.value && dialog === dialogs.at(-1) ? dialog : null
}

function keepTabInSheet(event: KeyboardEvent) {
  if (event.key !== 'Tab' || event.defaultPrevented) return
  const dialog = topMobileDialog()
  if (!dialog) return

  const focusable = Array.from(
    dialog.querySelectorAll<HTMLElement>(
      'button, a[href], input, select, textarea, [tabindex], [contenteditable="true"]',
    ),
  ).filter(
    (element) =>
      element.tabIndex >= 0 &&
      !element.matches(':disabled, [data-p-hidden-focusable]') &&
      !element.closest('[inert], [hidden]') &&
      element.getClientRects().length > 0 &&
      getComputedStyle(element).visibility === 'visible',
  )
  const active = document.activeElement
  const first = focusable[0]
  const last = focusable.at(-1)
  if (
    first &&
    last &&
    (!focusable.includes(active as HTMLElement) ||
      (event.shiftKey ? active === first : active === last))
  ) {
    event.preventDefault()
    ;(event.shiftKey ? last : first).focus()
  }
}

function onSheetKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented || !topMobileDialog())
    return
  event.preventDefault()
  event.stopPropagation()
  visible.value = false
}

function onSheetShow() {
  returnTarget = document.activeElement instanceof HTMLElement ? document.activeElement : null
  document.addEventListener('keydown', keepTabInSheet, true)
  void nextTick(() => {
    const dialog = topMobileDialog()
    if (dialog && !dialog.contains(document.activeElement))
      (dialog.querySelector<HTMLElement>('[autofocus]') ?? handle.value)?.focus({
        preventScroll: true,
      })
  })
}

function removeTabListener() {
  document.removeEventListener('keydown', keepTabInSheet, true)
}

function onSheetAfterHide() {
  clearClosingRoot()
  if (visible.value) return
  removeTabListener()
  if (document.activeElement === document.body) {
    const target =
      returnTarget?.isConnected && returnTarget !== document.body
        ? returnTarget
        : props.focusReturn?.()
    target?.focus({ preventScroll: true })
  }
  returnTarget = null
}

onBeforeUnmount(removeTabListener)

let pointerId: number | null = null
let startY = 0
let startX = 0
let distance = 0
let maxMovement = 0
let root: HTMLElement | null = null
let closingRoot: HTMLElement | null = null
let suppressClick = false

function clearClosingRoot() {
  closingRoot?.style.removeProperty('--sheet-drag-y')
  closingRoot = null
}
watch(visible, (isVisible) => {
  if (isVisible) clearClosingRoot()
})

function onPointerDown(event: PointerEvent) {
  suppressClick = false
  if (!event.isPrimary || !mobile.value || (event.pointerType === 'mouse' && event.button !== 0))
    return
  pointerId = event.pointerId
  startY = event.clientY
  startX = event.clientX
  distance = 0
  maxMovement = 0
  root = (event.currentTarget as HTMLElement).closest('.p-dialog')
  if (root) root.style.setProperty('transition', 'none', 'important')
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}
function onPointerMove(event: PointerEvent) {
  if (pointerId !== event.pointerId) return
  const deltaY = event.clientY - startY
  maxMovement = Math.max(maxMovement, Math.abs(deltaY), Math.abs(event.clientX - startX))
  distance = deltaY > Math.abs(event.clientX - startX) ? Math.max(0, deltaY) : 0
  if (root) root.style.setProperty('--sheet-drag-y', `${distance}px`)
}
function finishPointer(event: PointerEvent, cancelled = false) {
  if (pointerId !== event.pointerId) return
  const handle = event.currentTarget as HTMLElement
  if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId)
  const deltaY = event.clientY - startY
  maxMovement = Math.max(maxMovement, Math.abs(deltaY), Math.abs(event.clientX - startX))
  suppressClick = cancelled || maxMovement > 6
  const shouldClose = !cancelled && distance > 96 && deltaY > Math.abs(event.clientX - startX)
  if (root) {
    root.style.removeProperty('transition')
    if (!shouldClose) root.style.setProperty('--sheet-drag-y', '0px')
  }
  if (shouldClose) {
    closingRoot = root
    visible.value = false
  }
  root = null
  pointerId = null
  distance = 0
  maxMovement = 0
}
function onHandleClick(event: MouseEvent) {
  if (!suppressClick || event.detail === 0) visible.value = false
  suppressClick = false
}
</script>

<template>
  <Dialog
    v-model:visible="visible"
    modal
    :dismissable-mask="dismissableMask"
    :closable="!mobile"
    :close-on-escape="!mobile"
    :draggable="false"
    :position="mobile ? 'bottom' : 'center'"
    :class="dialogClass"
    :pt="dialogPt"
    @show="onSheetShow"
    @after-hide="onSheetAfterHide"
    @keydown="onSheetKeydown"
  >
    <template v-if="$slots.header" #header><slot name="header" /></template>
    <button
      v-if="mobile"
      ref="handle"
      type="button"
      :aria-label="t('common.close')"
      :autofocus="focusClose"
      class="absolute top-0 left-1/2 z-20 h-8 w-24 -translate-x-1/2 cursor-grab touch-none rounded-full before:absolute before:top-3.5 before:left-1/2 before:h-1 before:w-10 before:-translate-x-1/2 before:rounded-full before:bg-gray-400"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="finishPointer"
      @pointercancel="finishPointer($event, true)"
      @click="onHandleClick"
    />
    <slot />
    <template v-if="$slots.footer" #footer><slot name="footer" /></template>
  </Dialog>
</template>

<style>
@media (max-width: 767px) {
  .p-dialog.responsive-sheet {
    transform: translateY(var(--sheet-drag-y, 0px));
    transition: transform 220ms ease-out !important;
    animation: none !important;
  }

  .p-dialog.responsive-sheet.p-dialog-enter-from,
  .p-dialog.responsive-sheet.p-dialog-leave-to {
    transform: translateY(100%);
  }
}
@media (prefers-reduced-motion: reduce) {
  .p-dialog.responsive-sheet {
    transition-duration: 0.01ms !important;
    animation-duration: 0.01ms !important;
  }
}
</style>
