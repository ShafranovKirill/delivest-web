import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('../tools/athena-module-graph.mjs', import.meta.url))
test('fulfillment has no cart imports, including type imports and reexports', () => {
  const report = spawnSync(process.execPath, [script, '--report'], { encoding: 'utf8' })
  assert.equal(report.status, 0)
  const { edges } = JSON.parse(report.stdout)
  assert.deepEqual(edges.filter((edge) => edge.fromModule === 'fulfillment' && edge.toModule === 'cart'), [])
})
test('graph accepts baseline and rejects new, stale, and restored violations', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'athena-graph-'))
  const src = path.join(tmp, 'src')
  const env = {
    ...process.env,
    ATHENA_GRAPH_SRC: src,
    ATHENA_GRAPH_BASELINE: path.join(tmp, 'exceptions.json'),
  }
  const write = (name, value) => {
    const file = path.join(src, name)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, value)
  }
  const run = (...args) => spawnSync(process.execPath, [script, ...args], { env, encoding: 'utf8' })
  try {
    write('modules/a/index.ts', 'export const a = 1')
    write('modules/b/index.ts', 'export const b = 1')
    write(
      'modules/a/consumer.vue',
      `<script setup lang="ts">import { b } from '@/modules/b'; import('../b/internal')</script>`,
    )
    write('modules/b/internal.ts', 'export const internal = 1')
    assert.equal(run('--snapshot').status, 0)
    assert.equal(run().status, 0)
    write('modules/b/index.ts', `export { a } from '../a/index'`)
    assert.notEqual(run().status, 0, 'new cycle direction')
    write('modules/b/index.ts', 'export const b = 1')
    assert.equal(run().status, 0)
    write(
      'modules/a/consumer.vue',
      '<script setup lang="ts">import { b } from "@/modules/b"</script>',
    )
    assert.notEqual(run().status, 0, 'removed deep edge is stale')
    assert.equal(run('--snapshot').status, 0)
    assert.equal(run().status, 0)
    write(
      'modules/a/consumer.vue',
      `<script setup lang="ts">import { b } from '@/modules/b'; import('../b/internal')</script>`,
    )
    assert.notEqual(run().status, 0, 'removed exception cannot return')
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})

test('report distinguishes type imports, reexports, dynamic imports, and wildcard index', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'athena-graph-syntax-'))
  const src = path.join(tmp, 'src')
  const env = {
    ...process.env,
    ATHENA_GRAPH_SRC: src,
    ATHENA_GRAPH_BASELINE: path.join(tmp, 'exceptions.json'),
  }
  const write = (name, value) => {
    const file = path.join(src, name)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, value)
  }
  try {
    write('modules/b/internal.ts', 'export type T = number; export const b = 1')
    write('modules/b/index.ts', `export * from './internal'`)
    write('modules/a/index.ts', `export { type T } from '../b/internal'`)
    write(
      'modules/a/consumer.ts',
      `import type { T } from '@/modules/b/internal'; type U = import('../b/internal').T; import('../b/internal')`,
    )
    write(
      'App.vue',
      `<script setup lang="ts">import type { T } from '@/modules/b/internal'</script>`,
    )
    const report = spawnSync(process.execPath, [script, '--report'], { env, encoding: 'utf8' })
    assert.equal(report.status, 0)
    const data = JSON.parse(report.stdout)
    assert.ok(data.edges.some((e) => e.reexport && e.kind === 'type'))
    assert.ok(data.edges.some((e) => e.dynamic && e.kind === 'runtime'))
    assert.ok(data.edges.some((e) => e.kind === 'type' && e.from.endsWith('consumer.ts')))
    assert.ok(data.wildcard.includes('modules/b/index.ts -> modules/b/internal.ts'))
    assert.ok(data.externalDeep.some((e) => e.from === 'App.vue' && e.kind === 'type'))
    const snapshot = spawnSync(process.execPath, [script, '--snapshot'], { env, encoding: 'utf8' })
    assert.equal(snapshot.status, 0)
    const baseline = JSON.parse(fs.readFileSync(env.ATHENA_GRAPH_BASELINE, 'utf8'))
    assert.equal(
      new Set(baseline.map((e) => `${e.consumer}:${e.target}:${e.reason}`)).size,
      baseline.length,
    )
    fs.writeFileSync(
      env.ATHENA_GRAPH_BASELINE,
      JSON.stringify(baseline.filter((e) => e.reason !== 'Wildcard public reexport')),
    )
    const rejected = spawnSync(process.execPath, [script], { env, encoding: 'utf8' })
    assert.notEqual(rejected.status, 0, 'unapproved wildcard public reexport must fail')
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})
