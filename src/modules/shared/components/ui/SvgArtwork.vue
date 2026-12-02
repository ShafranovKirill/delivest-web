<script setup lang="ts">
import { computed, useId } from 'vue'

const props = defineProps<{ source: string }>()
const instanceId = `artwork-${useId()}`

// Artwork is imported from static, trusted SVG files in this repository.
const artwork = computed(() => {
  const source = props.source.trim()
  const opening = source.match(/^<svg\b[^>]*>/s)?.[0] ?? ''
  const attribute = (name: string) => opening.match(new RegExp(`\\b${name}="([^"]+)"`))?.[1]
  const body = source.replace(/^<svg\b[^>]*>/s, '').replace(/<\/svg>\s*$/, '')
  const ids = new Map(
    [...body.matchAll(/\bid="([^"]+)"/g)].map(([, id]) => [id, `${instanceId}-${id}`]),
  )
  return {
    viewBox: attribute('viewBox'),
    preserveAspectRatio: attribute('preserveAspectRatio'),
    fill: attribute('fill'),
    stroke: attribute('stroke'),
    strokeLinecap: attribute('stroke-linecap') as 'inherit' | 'butt' | 'round' | 'square' | undefined,
    strokeLinejoin: attribute('stroke-linejoin') as 'inherit' | 'round' | 'miter' | 'bevel' | undefined,
    fillRule: attribute('fill-rule') as 'inherit' | 'nonzero' | 'evenodd' | undefined,
    body: body
      .replace(/\bid="([^"]+)"/g, (_, id: string) => `id="${ids.get(id)}"`)
      .replace(/url\(#([^)]+)\)/g, (_, id: string) => `url(#${ids.get(id) ?? id})`)
      .replace(
        /\b(href|xlink:href)="#([^"]+)"/g,
        (_, attr: string, id: string) => `${attr}="#${ids.get(id) ?? id}"`,
      ),
  }
})
</script>

<template>
  <svg
    xmlns="http://www.w3.org/2000/svg"
    :viewBox="artwork.viewBox"
    :preserveAspectRatio="artwork.preserveAspectRatio"
    :fill="artwork.fill"
    :stroke="artwork.stroke"
    :stroke-linecap="artwork.strokeLinecap"
    :stroke-linejoin="artwork.strokeLinejoin"
    :fill-rule="artwork.fillRule"
    aria-hidden="true"
    focusable="false"
    v-html="artwork.body"
  />
</template>
