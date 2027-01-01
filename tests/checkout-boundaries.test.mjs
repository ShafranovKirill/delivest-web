import assert from 'node:assert/strict'
import { test } from 'node:test'
import { analyze } from '../tools/athena-module-graph.mjs'

const checkout = new Set(['account', 'order', 'branch', 'menu', 'cart'])
const edges = analyze().edges.filter(({ fromModule, toModule }) => checkout.has(fromModule) && checkout.has(toModule))

test('checkout modules have no mutual imports, including type imports', () => {
  const directions = new Set(edges.map(({ fromModule, toModule }) => `${fromModule}:${toModule}`))
  const mutual = [...directions].filter((direction) => {
    const [from, to] = direction.split(':')
    return from < to && directions.has(`${to}:${from}`)
  })
  assert.deepEqual(mutual, [])
})

test('checkout modules import each other through public entry points', () => {
  assert.deepEqual(edges.filter(({ deep }) => deep).map(({ from, to }) => `${from} -> ${to}`), [])
})

test('checkout runtime imports contain no cycle of three or more modules', () => {
  const links = new Map([...checkout].map((name) => [name, new Set()]))
  for (const edge of edges.filter(({ kind }) => kind === 'runtime')) links.get(edge.fromModule).add(edge.toModule)
  const cycles = new Set()
  function walk(start, current, path) {
    for (const next of links.get(current)) {
      if (next === start && path.length >= 3) cycles.add([...path, start].join(' -> '))
      else if (!path.includes(next)) walk(start, next, [...path, next])
    }
  }
  for (const start of checkout) walk(start, start, [start])
  assert.deepEqual([...cycles], [])
})

test('storefront composition leaves no runtime cycle, including lazy routes and reexports', () => {
  assert.deepEqual(analyze().cycles, [])
})
