import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const root = path.resolve(
  process.env.ATHENA_GRAPH_SRC ??
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src'),
)
const baselinePath = path.resolve(
  process.env.ATHENA_GRAPH_BASELINE ??
    path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      'athena-module-graph-exceptions.json',
    ),
)
const extensions = ['.ts', '.tsx', '.js', '.jsx', '.vue', '.mjs']
const modulesRoot = path.join(root, 'modules')
const modules = new Set(
  fs
    .readdirSync(modulesRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name),
)

function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    return entry.isDirectory()
      ? files(full)
      : extensions.some((ext) => full.endsWith(ext))
        ? [full]
        : []
  })
}
function moduleOf(file) {
  const parts = path.relative(modulesRoot, file).split(path.sep)
  return parts.length > 1 && modules.has(parts[0]) ? parts[0] : null
}
function resolveImport(source, specifier) {
  let base
  if (specifier.startsWith('@/')) base = path.join(root, specifier.slice(2))
  else if (specifier.startsWith('.')) base = path.resolve(path.dirname(source), specifier)
  else return null
  const candidates = [
    base,
    ...extensions.map((ext) => base + ext),
    ...extensions.map((ext) => path.join(base, 'index' + ext)),
  ]
  return (
    candidates.find((candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile()) ??
    null
  )
}
function scripts(file) {
  const code = fs.readFileSync(file, 'utf8')
  if (!file.endsWith('.vue')) return [code]
  return [...code.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((match) => match[1])
}
function imports(file) {
  const found = []
  for (const code of scripts(file)) {
    const ast = ts.createSourceFile(
      file,
      code,
      ts.ScriptTarget.Latest,
      true,
      file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    )
    function visit(node) {
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
        const spec = node.moduleSpecifier
        if (spec && ts.isStringLiteral(spec)) {
          const typeOnly = Boolean(
            node.isTypeOnly ||
            node.importClause?.isTypeOnly ||
            (node.importClause?.namedBindings &&
              ts.isNamedImports(node.importClause.namedBindings) &&
              !node.importClause.name &&
              node.importClause.namedBindings.elements.length > 0 &&
              node.importClause.namedBindings.elements.every((item) => item.isTypeOnly)) ||
            (ts.isExportDeclaration(node) &&
              node.exportClause &&
              ts.isNamedExports(node.exportClause) &&
              node.exportClause.elements.length > 0 &&
              node.exportClause.elements.every((item) => item.isTypeOnly)),
          )
          found.push({
            specifier: spec.text,
            kind: typeOnly ? 'type' : 'runtime',
            reexport: ts.isExportDeclaration(node),
            all: ts.isExportDeclaration(node) && !node.exportClause,
          })
        }
      } else if (
        ts.isCallExpression(node) &&
        node.expression.kind === ts.SyntaxKind.ImportKeyword &&
        node.arguments.length === 1 &&
        ts.isStringLiteral(node.arguments[0])
      ) {
        found.push({ specifier: node.arguments[0].text, kind: 'runtime', dynamic: true })
      } else if (
        ts.isImportTypeNode(node) &&
        ts.isLiteralTypeNode(node.argument) &&
        ts.isStringLiteral(node.argument.literal)
      ) {
        found.push({ specifier: node.argument.literal.text, kind: 'type' })
      }
      ts.forEachChild(node, visit)
    }
    visit(ast)
  }
  return found
}
function stronglyConnected(edges) {
  const adjacency = new Map([...modules].map((name) => [name, new Set()]))
  for (const edge of edges.filter((edge) => edge.kind === 'runtime'))
    adjacency.get(edge.fromModule).add(edge.toModule)
  let number = 0
  const stack = [],
    indices = new Map(),
    lows = new Map(),
    onStack = new Set(),
    groups = []
  function visit(v) {
    indices.set(v, number)
    lows.set(v, number++)
    stack.push(v)
    onStack.add(v)
    for (const w of adjacency.get(v)) {
      if (!indices.has(w)) {
        visit(w)
        lows.set(v, Math.min(lows.get(v), lows.get(w)))
      } else if (onStack.has(w)) lows.set(v, Math.min(lows.get(v), indices.get(w)))
    }
    if (lows.get(v) === indices.get(v)) {
      const group = []
      let w
      do {
        w = stack.pop()
        onStack.delete(w)
        group.push(w)
      } while (w !== v)
      if (group.length > 1) groups.push(group.sort())
    }
  }
  for (const name of modules) if (!indices.has(name)) visit(name)
  return groups.sort((a, b) => a.join().localeCompare(b.join()))
}
export function analyze() {
  const edges = [],
    wildcard = [],
    externalDeep = []
  for (const file of files(root)) {
    const fromModule = moduleOf(file)
    for (const item of imports(file)) {
      const target = resolveImport(file, item.specifier)
      if (!target) continue
      const toModule = moduleOf(target)
      const from = path.relative(root, file).replaceAll(path.sep, '/')
      const to = path.relative(root, target).replaceAll(path.sep, '/')
      if (
        item.all &&
        fromModule &&
        path.dirname(file) === path.join(modulesRoot, fromModule) &&
        path.basename(file).match(/^index\./)
      )
        wildcard.push(`${from} -> ${to}`)
      if (
        !fromModule &&
        toModule &&
        (!/^index\.[^/]+$/.test(path.basename(target)) ||
          path.dirname(target) !== path.join(modulesRoot, toModule))
      ) {
        externalDeep.push({
          from,
          to,
          kind: item.kind,
          dynamic: Boolean(item.dynamic),
          reexport: Boolean(item.reexport),
        })
      }
      if (!fromModule || !toModule || fromModule === toModule) continue
      edges.push({
        from,
        to,
        fromModule,
        toModule,
        kind: item.kind,
        reexport: Boolean(item.reexport),
        dynamic: Boolean(item.dynamic),
        deep:
          !/^index\.[^/]+$/.test(path.basename(target)) ||
          path.dirname(target) !== path.join(modulesRoot, toModule),
      })
    }
  }
  edges.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
  const directions = [
    ...new Set(edges.map((e) => `${e.fromModule} -> ${e.toModule} [${e.kind}]`)),
  ].sort()
  return {
    edges,
    externalDeep,
    directions,
    cycles: stronglyConnected(edges),
    wildcard: [...new Set(wildcard)].sort(),
  }
}
export function violations(result) {
  const membership = new Map(
    result.cycles.flatMap((group) => group.map((name) => [name, group.join('|')])),
  )
  return [
    ...new Set([
      ...result.edges
        .filter((edge) => edge.deep)
        .map((edge) => `${edge.from} -> ${edge.to} [${edge.kind}]`),
      ...result.wildcard.map((edge) => `wildcard ${edge}`),
      ...result.externalDeep.map(
        (edge) => `external-deep ${edge.from} -> ${edge.to} [${edge.kind}]`,
      ),
      ...new Set(
        result.edges
          .filter(
            (edge) =>
              edge.kind === 'runtime' &&
              membership.get(edge.fromModule) &&
              membership.get(edge.fromModule) === membership.get(edge.toModule),
          )
          .map((edge) => `cycle-edge ${edge.fromModule} -> ${edge.toModule}`),
      ),
    ]),
  ].sort()
}
function parseEdge(edge) {
  const match = edge.match(
    /^(?:wildcard |cycle-edge |external-deep )?(.+?) -> (.+?)(?: \[(type|runtime)\])?$/,
  )
  return {
    consumer: match?.[1] ?? edge,
    target: match?.[2] ?? edge,
    reason: edge.startsWith('wildcard ')
      ? 'Wildcard public reexport'
      : edge.startsWith('cycle-edge ')
        ? 'Runtime cycle direction'
        : edge.startsWith('external-deep ')
          ? match?.[3] === 'type'
            ? 'External deep type import'
            : 'External deep runtime import'
          : match?.[3] === 'type'
            ? 'Deep type import'
            : 'Deep runtime import',
  }
}
function key(item) {
  return `${item.consumer} -> ${item.target} [${item.reason}]`
}
function main() {
  const result = analyze(),
    current = violations(result)
  if (process.argv.includes('--report')) {
    console.log(
      JSON.stringify(
        {
          files: files(root).length,
          edges: result.edges,
          externalDeep: result.externalDeep,
          directions: result.directions,
          cycles: result.cycles,
          wildcard: result.wildcard,
          violations: current,
        },
        null,
        2,
      ),
    )
    return
  }
  if (process.argv.includes('--snapshot')) {
    fs.writeFileSync(
      baselinePath,
      JSON.stringify(
        current.map((edge) => ({
          ...parseEdge(edge),
          owner: edge.startsWith('cycle-edge ')
            ? edge.split(' ')[1]
            : edge.startsWith('external-deep ')
              ? parseEdge(edge).consumer.split('/')[0]
              : (edge.match(/^(?:wildcard )?modules\/([^/]+)/)?.[1] ?? 'client architecture'),
          remove_when: edge.startsWith('cycle-edge ')
            ? 'Remove this direction or break the runtime cycle.'
            : 'Replace with a narrow public module export or remove the dependency.',
        })),
        null,
        2,
      ) + '\n',
    )
    console.log(`Recorded ${current.length} existing violations in ${baselinePath}`)
    return
  }
  const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'))
  const allowed = baseline.map(key)
  const currentKeys = current.map((edge) => key(parseEdge(edge)))
  const added = currentKeys.filter((e) => !allowed.includes(e))
  const stale = allowed.filter((e) => !currentKeys.includes(e))
  const invalid = baseline.filter(
    (e) =>
      !e.owner ||
      !e.remove_when ||
      !e.reason ||
      allowed.indexOf(key(e)) !== allowed.lastIndexOf(key(e)),
  )
  if (added.length || stale.length || invalid.length) {
    console.error(JSON.stringify({ added, stale, invalid }, null, 2))
    process.exitCode = 1
  } else
    console.log(
      `Module graph OK: ${result.edges.length} edges, ${result.directions.length} typed directions, ${current.length} tracked exceptions`,
    )
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
