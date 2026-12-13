import type {
  CallExpression,
  IdentifierName,
  ImportDeclaration,
  Node,
  Program,
  Statement,
  StringLiteral,
} from 'oxc-parser'

import { descendantsWhere, parseSource, textOf } from '../syntax/index.js'
import { applyRangeOps } from '../utils/index.js'

/**
 * A parsed file. The tree is read for positions and names only; every piece of text that
 * is kept or moved is sliced from `code`, so comments and formatting survive a merge.
 *
 * `errors` is what stopped the parser, for a file that does not parse. Such a file has an
 * empty tree, in which every handler, route and import looks missing: a merge would write
 * the generated file over the edit that broke it. So the existing file is left exactly as
 * it is until it parses again, and the merge is taken up on the run after.
 */
type Source = {
  readonly code: string
  readonly program: Program
  readonly errors: readonly string[]
}

/** What a route call in the existing file contributes to the regenerated one. */
type RouteInfo = {
  readonly method: string
  readonly routePath: string
  /** The handler, the call's last argument, as written. */
  readonly body: string
  /** The handler as a node of `source`, the file it is in. */
  readonly last: Node | undefined
  readonly source: Source
  /** The JSDoc right above the call, if any. */
  readonly comment: string | undefined
  /** The handler is still the stub the generator wrote: nothing of the user's in it. */
  readonly stub: boolean
}

/** A `.get('/path', ...)` or `.on('METHOD', '/path', ...)` call, by the name it is called by. */
type RouteCall = {
  readonly name: IdentifierName
  readonly method: string
  readonly routePath: string
  readonly args: readonly Node[]
}

/**
 * A top-level `const` / `let` / `var` statement, exported or not. `fullStart` is where the
 * trivia before it begins — the end of the statement before, or the start of the file — so
 * that a range covering it takes its comments along.
 */
type VariableStatement = {
  readonly start: number
  readonly end: number
  readonly fullStart: number
  readonly exported: boolean
  readonly names: readonly string[]
  readonly text: string
}

const HANDLER_IMPORT_SOURCES = new Set<string>([
  'hono',
  'hono/factory',
  'hono/handler',
  'hono-openapi',
  'hono-openapi/zod',
  'hono-openapi/valibot',
  'hono-openapi/typebox',
  'hono-openapi/arktype',
  'hono-openapi/effect',
  '@hono/standard-validator',
  '@hono/zod-validator',
  '@hono/valibot-validator',
  '@hono/typebox-validator',
  '@hono/effect-validator',
  'zod',
  'valibot',
  'typebox',
  '@sinclair/typebox',
  'typebox/compile',
  'arktype',
  'effect',
  'effect/Schema',
])

/** Hono's chain methods; `trace` goes through `.on('METHOD', path, ...)`. */
const CHAIN_METHODS: ReadonlySet<string> = new Set([
  'get',
  'post',
  'put',
  'patch',
  'delete',
  'options',
])

function parseSnippet(code: string): Source {
  return { code, ...parseSource(code) }
}

function isStringLiteral(node: Node | undefined): node is StringLiteral {
  return node?.type === 'Literal' && typeof node.value === 'string'
}

function importDeclarations(source: Source) {
  return source.program.body.filter(
    (statement): statement is ImportDeclaration => statement.type === 'ImportDeclaration',
  )
}

/** The import declarations as written, through the end of the last one, or ''. */
function extractImportSection(source: Source) {
  const end = importDeclarations(source).at(-1)?.end ?? 0
  return end === 0 ? '' : `${source.code.slice(0, end)}\n`
}

/**
 * Whether `code` refers to a name a declaration binds. Every identifier counts, a member name
 * (`x.store`) included: keeping an import that is not needed is a lint warning, dropping one
 * that is is a broken file.
 */
function isReferenced(decl: ImportDeclaration, code: string) {
  const locals = new Set(decl.specifiers.map((specifier) => specifier.local.name))
  const { program } = parseSource(code)
  return descendantsWhere(
    program,
    (node): node is Node & { readonly name: string } =>
      (node.type === 'Identifier' || node.type === 'JSXIdentifier') && 'name' in node,
  ).some((node) => locals.has(node.name))
}

/** The name an import specifier imports (`a` in `{ a as b }`). */
function importedName(specifier: ImportDeclaration['specifiers'][number]) {
  if (specifier.type !== 'ImportSpecifier') return undefined
  return specifier.imported.type === 'Identifier'
    ? specifier.imported.name
    : specifier.imported.value
}

function variableStatements(source: Source): readonly VariableStatement[] {
  const { body } = source.program
  return body.flatMap((statement, index) => {
    const node = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement
    if (node?.type !== 'VariableDeclaration') return []
    return [
      {
        start: statement.start,
        end: statement.end,
        fullStart: index === 0 ? 0 : (body[index - 1]?.end ?? 0),
        exported: statement.type === 'ExportNamedDeclaration',
        names: node.declarations.flatMap((d) => (d.id.type === 'Identifier' ? [d.id.name] : [])),
        text: textOf(source.code, statement),
      },
    ]
  })
}

/** `.on('METHOD', '/path'` or `.get('/path'`: the start of a route call, as the generator writes it. */
function routeCallPrefix(method: string, routePath: string) {
  return CHAIN_METHODS.has(method)
    ? `.${method}('${routePath}'`
    : `.on('${method.toUpperCase()}','${routePath}'`
}

/** A call as the route call it is, or nothing when it registers no route. */
function toRouteCall(call: CallExpression): readonly RouteCall[] {
  const { callee } = call
  if (callee.type !== 'MemberExpression' || callee.property.type !== 'Identifier') return []
  const name = callee.property
  const args = call.arguments
  if (name.name === 'on') {
    const [methodArg, pathArg] = args
    if (args.length < 3 || !isStringLiteral(methodArg) || !isStringLiteral(pathArg)) return []
    return [{ name, method: methodArg.value.toLowerCase(), routePath: pathArg.value, args }]
  }
  const [pathArg] = args
  if (!CHAIN_METHODS.has(name.name) || args.length < 2 || !isStringLiteral(pathArg)) return []
  return [{ name, method: name.name, routePath: pathArg.value, args }]
}

/** Every route call in the file, outermost first — the order the tree is walked in. */
function routeCalls(source: Source): readonly RouteCall[] {
  return descendantsWhere(
    source.program,
    (node): node is CallExpression => node.type === 'CallExpression',
  ).flatMap(toRouteCall)
}

/** The JSDoc that ends right before `end`, if one does. */
function commentBefore(code: string, end: number) {
  return code.slice(0, end).match(/(\/\*\*(?:[^*]|\*(?!\/))*\*\/)\s*$/u)?.[1]
}

/** `async (c, { json }) => {}` or `(c) => {}`: a handler with nothing in it yet. */
function isEmptyHandler(node: Node) {
  return (
    node.type === 'ArrowFunctionExpression' &&
    node.body.type === 'BlockStatement' &&
    node.body.body.length === 0
  )
}

/** `defineHandler(...)`, by name. */
function isDefineHandlerCall(node: Node): node is CallExpression {
  return (
    node.type === 'CallExpression' &&
    node.callee.type === 'Identifier' &&
    node.callee.name === 'defineHandler'
  )
}

/**
 * A handler written with `defineHandler`, as the app of `defineHandler` writes each route:
 * `defineHandler({...})(auth, handler)` with options, `defineHandler(auth, handler)` without.
 * `head` is what the middleware and the handler are handed to (`defineHandler({...})`, or
 * `defineHandler`), `args` are those.
 */
function inlineHandler(node: Node | undefined) {
  if (node?.type !== 'CallExpression') return undefined
  if (isDefineHandlerCall(node.callee)) return { head: node.callee, args: node.arguments }
  return isDefineHandlerCall(node) ? { head: node.callee, args: node.arguments } : undefined
}

/**
 * The handler argument of a route call as the generator writes it: the empty handler, bare or
 * handed alone to `defineHandler` (`defineHandler({ query })(async (c, { query }) => {})`).
 * The user's middleware before the handler, or a body, makes it theirs.
 */
function isStubHandler(node: Node) {
  if (isEmptyHandler(node)) return true
  const [only, ...rest] = inlineHandler(node)?.args ?? []
  return only !== undefined && rest.length === 0 && isEmptyHandler(only)
}

/**
 * The names the top-level declarations of a module bind: variables and type aliases,
 * exported or not.
 */
function declaredNames(source: Source) {
  return new Set(
    source.program.body.flatMap((statement) => {
      const node = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement
      if (node?.type === 'TSTypeAliasDeclaration') return [node.id.name]
      if (node?.type !== 'VariableDeclaration') return []
      return node.declarations.flatMap((d) => (d.id.type === 'Identifier' ? [d.id.name] : []))
    }),
  )
}

/**
 * Whether a statement of the existing file declares something the generated file declares
 * too (a schema, its type alias, the app): the generated declaration stands in for it, where
 * keeping both would declare the name twice.
 */
function isRedeclared(statement: Statement, generatedNames: ReadonlySet<string>) {
  const node = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement
  if (node?.type === 'TSTypeAliasDeclaration') return generatedNames.has(node.id.name)
  if (node?.type !== 'VariableDeclaration') return false
  return node.declarations.some((d) => d.id.type === 'Identifier' && generatedNames.has(d.id.name))
}

function extractRouteInfo(source: Source) {
  const result = new Map<string, RouteInfo>()
  for (const { args, name, method, routePath } of routeCalls(source)) {
    const last = args.at(-1)
    result.set(`${method}:${routePath}`, {
      method,
      routePath,
      body: last ? textOf(source.code, last) : '',
      last,
      source,
      comment: commentBefore(source.code, name.start - 1),
      stub: last === undefined || isStubHandler(last),
    })
  }
  return result
}

function replaceRouteParts(generated: Source, existingRoutes: ReadonlyMap<string, RouteInfo>) {
  const seenPositions = new Set<number>()
  const ops: (readonly [start: number, end: number, text: string])[] = []
  for (const { args, name, method, routePath } of routeCalls(generated)) {
    if (seenPositions.has(name.start)) continue
    seenPositions.add(name.start)
    const existing = existingRoutes.get(`${method}:${routePath}`)
    if (!existing || existing.stub) continue
    const last = args.at(-1)
    if (last === undefined) continue
    // Under the options the document has now, when the handler is given to `defineHandler`.
    const kept =
      existing.last === undefined
        ? existing.body
        : mergeHandler(generated, last, existing.source, existing.last)
    ops.push([last.start, last.end, kept])
  }
  return applyRangeOps(generated.code, ops)
}

/**
 * Merges generated handler file with existing user-modified version.
 *
 * - Route handler bodies present in existing are preserved; generated metadata
 *   (path, describeRoute call) is taken from generated. A handler given to `defineHandler`
 *   keeps what it is called with, under the generated options (`mergeHandler`).
 * - A handler that is still the generator's stub is regenerated.
 * - Non-handler statements in existing (helpers, constants) are preserved, except one that
 *   declares a name the generated file declares (a schema in a one-file output).
 * - Imports are reconciled: user imports kept, generator-managed imports overwritten.
 * - Leading JSDoc comments above route calls in existing are restored on output.
 * - An existing file that does not parse is kept as it is: its edit is still in progress.
 */
export function mergeHandlerFile(existingCode: string, generatedCode: string) {
  const existingFile = parseSnippet(existingCode)
  if (existingFile.errors.length > 0) return existingCode
  const existingRoutes = extractRouteInfo(existingFile)
  const generatedFile = parseSnippet(generatedCode)
  const mergedGenerated = replaceRouteParts(generatedFile, existingRoutes)

  const existingImportText = extractImportSection(existingFile)
  const existingBodyFile = parseSnippet(existingCode.slice(existingImportText.length))
  const generatedNames = declaredNames(generatedFile)
  const handlerRanges = variableStatements(existingBodyFile)
    .filter((s) => s.names.some((name) => name.endsWith('Handler') || generatedNames.has(name)))
    .map((s) => [s.fullStart, s.end] as const)
  const isInsideHandlerRange = (pos: number) =>
    handlerRanges.some(([start, end]) => pos >= start && pos <= end)
  const nonHandlerCode = existingBodyFile.program.body
    .filter((s) => !isInsideHandlerRange(s.start) && !isRedeclared(s, generatedNames))
    .map((s) => textOf(existingBodyFile.code, s))

  const mergedGeneratedFile = parseSnippet(mergedGenerated)
  const generatedImportText = extractImportSection(mergedGeneratedFile)
  const mergedGeneratedBody = mergedGenerated.slice(generatedImportText.length).trimStart()
  const nonHandlerSection = nonHandlerCode.length > 0 ? `${nonHandlerCode.join('\n\n')}\n\n` : ''
  const mergedImports = mergeImports(
    existingFile,
    generatedImportText,
    nonHandlerSection + mergedGeneratedBody,
  )
  const assembled = `${[mergedImports, '', nonHandlerSection + mergedGeneratedBody]
    .join('\n')
    .replaceAll(/\n{3,}/gu, '\n\n')
    .trim()}\n`
  return restoreRouteComments(assembled, existingRoutes)
}

/** One call of a method chain: `.get('/pets', ...)`, from the end of what it is called on. */
type Link = { readonly call: CallExpression; readonly start: number; readonly name: string }

/** A method chain taken apart: what it starts from (`new Hono()`) and its calls, in order. */
function chainOf(node: Node): { readonly root: Node; readonly links: readonly Link[] } {
  if (
    node.type !== 'CallExpression' ||
    node.callee.type !== 'MemberExpression' ||
    node.callee.property.type !== 'Identifier'
  ) {
    return { root: node, links: [] }
  }
  const inner = chainOf(node.callee.object)
  const link = { call: node, start: node.callee.object.end, name: node.callee.property.name }
  return { root: inner.root, links: [...inner.links, link] }
}

/** A handler written in its route: `defineHandler({...})(handler)`, or a bare function. */
function isWrittenInRoute(node: Node) {
  return (
    inlineHandler(node) !== undefined ||
    node.type === 'ArrowFunctionExpression' ||
    node.type === 'FunctionExpression'
  )
}

/**
 * What the user gave a handler, to hand to the `defineHandler` of the regenerated one: the
 * middleware and the handler of `defineHandler({...})(auth, handler)`, or a bare function.
 * Nothing for the stub, which is regenerated.
 */
function givenTo(source: Source, node: Node | undefined) {
  if (node === undefined || isStubHandler(node)) return undefined
  const called = inlineHandler(node)
  if (called !== undefined) return source.code.slice(called.head.end, node.end)
  return isWrittenInRoute(node) ? `(${textOf(source.code, node)})` : undefined
}

/** The name a route call registers as its handler, when it is one: `.get('/pets', getPetsHandler)`. */
function handlerNameOf(route: RouteCall) {
  const last = route.args.at(-1)
  return last?.type === 'Identifier' ? last.name : undefined
}

/**
 * The handler of a regenerated route, with what the user gave the existing one: the options of
 * `defineHandler` are the generated ones (none, when the operation validates nothing any more),
 * and what it is called with — the middleware and the handler — the user's. A handler written
 * bare (`(c) => ...`, of an app generated before `defineHandler`) is handed to the generated
 * `defineHandler`; anything else the user put in its place (a handler of their own module)
 * stays as it is.
 */
function mergeHandler(
  generated: Source,
  generatedLast: Node,
  existing: Source,
  existingLast: Node,
) {
  const written = inlineHandler(generatedLast)
  const kept = textOf(existing.code, existingLast)
  if (isStubHandler(existingLast)) return textOf(generated.code, generatedLast)
  // A handler the generated file declares (`getPetsHandler`) is registered by its name: one
  // written in the route is moved to the declaration (`mergeInlineAppFile`). One it imports
  // from a handler file is not: what the user wrote in the route stays there.
  if (
    generatedLast.type === 'Identifier' &&
    isWrittenInRoute(existingLast) &&
    variableInits(generated).some((d) => d.name === generatedLast.name)
  ) {
    return textOf(generated.code, generatedLast)
  }
  if (written === undefined) return kept
  const head = textOf(generated.code, written.head)
  const called = inlineHandler(existingLast)
  if (called !== undefined) {
    return `${head}${existing.code.slice(called.head.end, existingLast.end)}`
  }
  return existingLast.type === 'ArrowFunctionExpression' ||
    existingLast.type === 'FunctionExpression'
    ? `${head}(${kept})`
    : kept
}

/** A regenerated route call, with the handler and the route's own middleware of the existing one. */
function mergeRouteLink(
  generated: Source,
  link: Link,
  route: RouteCall,
  existing: Source,
  existingRoute: RouteCall,
) {
  const generatedLast = route.args.at(-1)
  const existingLast = existingRoute.args.at(-1)
  if (generatedLast === undefined || existingLast === undefined) {
    return generated.code.slice(link.start, link.call.end)
  }
  // What stands between the path and the handler is middleware the user put on the route.
  const paths = existingRoute.name.name === 'on' ? 2 : 1
  const middleware = existingRoute.args.slice(paths, -1).map((arg) => textOf(existing.code, arg))
  const handler = mergeHandler(generated, generatedLast, existing, existingLast)
  return `${generated.code.slice(link.start, generatedLast.start)}${[...middleware, handler].join(', ')}${generated.code.slice(generatedLast.end, link.call.end)}`
}

/**
 * `.route('/', petsHandler)`: a handler file mounted by an entry written before the routes
 * were registered on the one app. A sub-app of the user's (`.route('/admin', admin)`) is not.
 */
function isHandlerMount(link: Link) {
  const [at, mounted] = link.call.arguments
  return (
    link.name === 'route' &&
    isStringLiteral(at) &&
    at.value === '/' &&
    mounted?.type === 'Identifier' &&
    mounted.name.endsWith('Handler')
  )
}

/** The route a call of a chain registers, as `method:path`, or nothing. */
function keyOfLink(link: Link) {
  return toRouteCall(link.call).map(routeKeyOf)[0]
}

/** Where a call of the user's that registers no route stays in the regenerated chain. */
const CHAIN_START = 'start'
const CHAIN_END = 'end'

/**
 * The chain of the regenerated app with what the existing one holds of the user's: what the
 * chain starts from (`new Hono<Env>()`), the handler and middleware of each route
 * (`mergeRouteLink`), and every call that registers no route of the document's — `.use(...)`,
 * `.onError(...)`, `.notFound(...)`. Such a call stays in front of every route it was in front
 * of, wherever the document has them now, since a middleware runs for the routes registered
 * behind it; one in front of every route stays in front of them all, a new one included, and
 * one behind the last (`.notFound(...)`) stays the last. The routes are the generated ones, in
 * their order, and so is `basePath` when the config has one.
 */
function mergeChain(
  existing: Source,
  existingInit: Node,
  generated: Source,
  generatedInit: Node,
  keepsRoot: boolean,
) {
  const [merged = ''] = mergeChains(existing, [existingInit], generated, [generatedInit], keepsRoot)
  return merged
}

/**
 * `mergeChain` over the chains that hold the routes of an app between them: `api`, or the
 * groups of a split app. The existing chains are read as one, in their order, and so are the
 * generated ones, so that a route finds its handler in whichever chain had it and an app
 * moves between `api` and groups with nothing lost. A call that registers no route goes to
 * the chain that holds the route it stays in front of; one in front of every route is in the
 * first chain and one behind the last in the last, each written once.
 */
function mergeChains(
  existing: Source,
  existingInits: readonly Node[],
  generated: Source,
  generatedInits: readonly Node[],
  keepsRoot: boolean,
) {
  const from = existingInits.map(chainOf)
  const fromLinks = from.flatMap((chain) => chain.links)
  const to = generatedInits.map(chainOf)
  const toLinks = to.flatMap((chain) => chain.links)
  const generatedKeys = new Set(toLinks.flatMap((link) => keyOfLink(link) ?? []))
  const existingRoutes = new Map(
    fromLinks
      .toReversed()
      .flatMap((link) =>
        toRouteCall(link.call).map((route) => [routeKeyOf(route), route] as const),
      ),
  )
  // The routes of the existing chains the document still has, by their place in them.
  const surviving = fromLinks.map((link) => {
    const key = keyOfLink(link)
    return key !== undefined && generatedKeys.has(key) ? key : undefined
  })
  const order = toLinks.flatMap((link) => keyOfLink(link) ?? [])
  // The `basePath` of the config stands in for the existing one; without one, it is the user's.
  // It is `app`'s: the chain of the routes (`keepsRoot` false) has none.
  const based = !keepsRoot || toLinks.some((link) => link.name === 'basePath')
  const kept = Map.groupBy(
    fromLinks.flatMap((link, index) => {
      if (keyOfLink(link) !== undefined || (link.name === 'basePath' && based)) return []
      if (isHandlerMount(link)) return []
      const before = surviving.slice(0, index).some((key) => key !== undefined)
      const behind = new Set(surviving.slice(index + 1))
      // The first route of the regenerated chains that it was in front of.
      const next = order.find((key) => behind.has(key))
      const anchor = next === undefined ? CHAIN_END : before ? `before ${next}` : CHAIN_START
      return [{ anchor, text: existing.code.slice(link.start, link.call.end) }]
    }),
    (entry) => entry.anchor,
  )
  const keptAt = (anchor: string) => (kept.get(anchor) ?? []).map((entry) => entry.text).join('')
  const firstRoute = order[0]
  const existingRoot = from[0]?.root
  return to.map((chain, chainIndex) => {
    const root =
      keepsRoot && existingRoot?.type === 'NewExpression'
        ? textOf(existing.code, existingRoot)
        : textOf(generated.code, chain.root)
    const links = chain.links.map((link) => {
      const [route] = toRouteCall(link.call)
      if (route === undefined) return generated.code.slice(link.start, link.call.end)
      const key = routeKeyOf(route)
      const existingRoute = existingRoutes.get(key)
      const merged =
        existingRoute === undefined
          ? generated.code.slice(link.start, link.call.end)
          : mergeRouteLink(generated, link, route, existing, existingRoute)
      return `${key === firstRoute ? keptAt(CHAIN_START) : ''}${keptAt(`before ${key}`)}${merged}`
    })
    const start = firstRoute === undefined && chainIndex === 0 ? keptAt(CHAIN_START) : ''
    const end = chainIndex === to.length - 1 ? keptAt(CHAIN_END) : ''
    return `${root}${links.join('')}${start}${end}`
  })
}

/**
 * The generated chain, started from what the existing one starts from (`new Hono<Env>()`),
 * under the `basePath` the user gave it when the config has none.
 */
function keepRoot(existing: Source, existingInit: Node, generated: Source, generatedInit: Node) {
  const from = chainOf(existingInit)
  const to = chainOf(generatedInit)
  const root =
    from.root.type === 'NewExpression'
      ? textOf(existing.code, from.root)
      : textOf(generated.code, to.root)
  const based = to.links.some((link) => link.name === 'basePath')
  const basePath = from.links.find((link) => link.name === 'basePath')
  const own =
    based || basePath === undefined ? '' : existing.code.slice(basePath.start, basePath.call.end)
  return `${root}${own}${generated.code.slice(to.root.end, generatedInit.end)}`
}

/**
 * A definition as the release before the app of `defineHandler` wrote it into this file:
 * `export const getPetsHandler = defineHandler({...})`, which nothing calls any more.
 */
function isFormerDefinition(statement: Statement) {
  const node = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement
  if (node?.type !== 'VariableDeclaration') return false
  return node.declarations.every(
    (d) =>
      d.id.type === 'Identifier' &&
      d.id.name.endsWith('Handler') &&
      d.init !== null &&
      isDefineHandlerCall(d.init) &&
      d.init.arguments.length === 1 &&
      d.init.arguments[0]?.type === 'ObjectExpression',
  )
}

/** A top-level `const name = init`, exported or not, with the statement that declares it. */
function variableInits(source: Source) {
  return source.program.body.flatMap((statement) => {
    const node = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement
    if (node?.type !== 'VariableDeclaration') return []
    return node.declarations.flatMap((d) =>
      d.id.type === 'Identifier' && d.init !== null
        ? [{ name: d.id.name, init: d.init, statement }]
        : [],
    )
  })
}

/** What a top-level statement is known by: the names it declares, or `default` for the default export. */
function statementNames(source: Source, statement: Statement) {
  if (statement.type === 'ExportDefaultDeclaration') return ['default']
  return declarationOf(source, statement)?.names ?? []
}

/**
 * Whether a declaration is a chain of the routes of the app: `api`, or a group of a split app,
 * each `app.get(...)...` (or `app` alone, for an app without routes).
 */
function isChainedOnApp(declaration: { readonly name: string; readonly init: Node }) {
  const { root } = chainOf(declaration.init)
  return declaration.name !== 'app' && root.type === 'Identifier' && root.name === 'app'
}

/** The route calls of the chains some declarations start from. */
function routesOf(inits: readonly { readonly init: Node }[]) {
  return inits.flatMap((d) => chainOf(d.init).links).flatMap((link) => toRouteCall(link.call))
}

/** A top-level statement with the comments above it: from the end of the statement before. */
function withLeadingComments(source: Source, index: number) {
  const { body } = source.program
  return source.code.slice(body[index - 1]?.end ?? 0, body[index]?.end ?? 0).trim()
}

/**
 * Merges the regenerated app of `defineHandler` — `app`, the one Hono instance, and `api`, the
 * routes chained on it — with the existing file.
 *
 * - `api` is the generated chain with the user's parts of the existing one (`mergeChain`):
 *   the middleware in front of each handler, and the calls that register no route.
 *   A file whose routes are chained on `app` itself is read the same way.
 * - A handler the generated app declares apart (`const getPetsHandler = defineHandler(...)`)
 *   keeps what the user gave it, under the options the document has now, and the JSDoc above
 *   it. One written in its route by an app generated before is moved to its declaration.
 * - `app` keeps what the user made of it: its `Env`, the middleware chained on it.
 * - What the generated file declares (the components, `app`, `api`, the default
 *   export) stands in for the existing declaration of that name.
 * - Every other statement is the user's and is kept, with the comments above it, in front of
 *   the declaration it stood in front of: `app.use(logger())` between `app` and `api`, where
 *   it is in front of the routes. One behind the last of them stays at the end.
 * - Imports are reconciled as `mergeHandlerFile` does, and the JSDoc above a route restored.
 * - An existing file that does not parse is kept as it is: its edit is still in progress.
 */
export function mergeInlineAppFile(existingCode: string, generatedCode: string) {
  const existingFile = parseSnippet(existingCode)
  if (existingFile.errors.length > 0) return existingCode
  const generatedFile = parseSnippet(generatedCode)
  const existing = new Map(variableInits(existingFile).map((d) => [d.name, d]))
  const generated = new Map(variableInits(generatedFile).map((d) => [d.name, d]))
  const existingApp = existing.get('app')
  const generatedApp = generated.get('app')
  // A chain of the user's that registers no route (`const guarded = app.use(auth)`) is theirs.
  const chained = variableInits(existingFile).filter(
    (d) =>
      isChainedOnApp(d) &&
      (d.name === 'api' || chainOf(d.init).links.some((link) => keyOfLink(link) !== undefined)),
  )
  // A file whose routes are chained on `app` itself has no chain of its own for them.
  const routes = chained.length > 0 || existingApp === undefined ? chained : [existingApp]
  const generatedChains = variableInits(generatedFile).filter(isChainedOnApp)
  const chains =
    routes.length === 0
      ? []
      : mergeChains(
          existingFile,
          routes.map((d) => d.init),
          generatedFile,
          generatedChains.map((d) => d.init),
          false,
        )
  const ops = [
    ...generatedChains.flatMap((d, index) => {
      const text = chains[index]
      return text === undefined ? [] : [[d.init.start, d.init.end, text] as const]
    }),
    ...(generatedApp === undefined || existingApp === undefined
      ? []
      : [
          [
            generatedApp.init.start,
            generatedApp.init.end,
            chained.length === 0
              ? // Its routes went to the chains above: only what it starts from stays.
                keepRoot(existingFile, existingApp.init, generatedFile, generatedApp.init)
              : mergeChain(existingFile, existingApp.init, generatedFile, generatedApp.init, true),
          ] as const,
        ]),
  ]
  const existingRoutes = new Map(routesOf(routes).map((route) => [routeKeyOf(route), route]))
  // The handlers the generated app declares apart, each by the route that registers it.
  const handlerRoutes = new Map(
    routesOf(generatedChains).flatMap((route) => {
      const name = handlerNameOf(route)
      return name === undefined ? [] : [[name, routeKeyOf(route)] as const]
    }),
  )
  const registered = chains.join('\n')
  const handlerOps = [...handlerRoutes].flatMap(([name, key]) => {
    const declared = generated.get(name)
    const written = inlineHandler(declared?.init)
    if (declared === undefined || written === undefined) return []
    // The user registered a handler of their own in its place: the declaration has no use.
    if (chains.length > 0 && !new RegExp(`\\b${name}\\b`, 'u').test(registered)) {
      return [[declared.statement.start, declared.statement.end, ''] as const]
    }
    const own = existing.get(name)
    // What it was given where it was declared, or in its route by an app written before the
    // handlers were declared apart.
    const given =
      givenTo(existingFile, own?.init) ??
      givenTo(existingFile, existingRoutes.get(key)?.args.at(-1))
    const comment = own === undefined ? undefined : commentBefore(existingCode, own.statement.start)
    return [
      comment === undefined
        ? []
        : [[declared.statement.start, declared.statement.start, `${comment}\n`] as const],
      given === undefined ? [] : [[written.head.end, declared.init.end, given] as const],
    ].flat()
  })
  // A handler the entry imports but no route registers any more — the user kept one of their
  // own in its place — is not imported.
  const unused = new Set(
    chains.length === 0
      ? []
      : [...handlerRoutes.keys()].filter(
          (name) => !generated.has(name) && !new RegExp(`\\b${name}\\b`, 'u').test(registered),
        ),
  )
  const importOps = importDeclarations(generatedFile).flatMap((decl) => {
    const kept = decl.specifiers.filter((specifier) => !unused.has(specifier.local.name))
    if (kept.length === decl.specifiers.length) return []
    const names = kept.map((specifier) => textOf(generatedCode, specifier)).join(', ')
    const text =
      kept.length === 0 ? '' : `import { ${names} } from ${textOf(generatedCode, decl.source)}`
    return [[decl.start, decl.end, text] as const]
  })
  const merged = parseSnippet(applyRangeOps(generatedCode, [...ops, ...handlerOps, ...importOps]))
  // The handler of a route the document no longer has is gone with the route.
  const dropped = new Set(
    [...existingRoutes.values()].flatMap((route) => {
      const name = handlerNameOf(route)
      return name !== undefined &&
        !handlerRoutes.has(name) &&
        inlineHandler(existing.get(name)?.init) !== undefined
        ? [name]
        : []
    }),
  )
  // What the generated file declares or imports stands in for a declaration of that name.
  const declared = new Set([
    ...merged.program.body.flatMap((statement) => statementNames(merged, statement)),
    ...importDeclarations(generatedFile).flatMap((decl) =>
      decl.specifiers.map((specifier) => specifier.local.name),
    ),
  ])
  // A chain of routes the app no longer has under that name (`api` of an app that is split
  // now, the group of a path that is gone) went into the chains above, and `AppType` with it.
  const gone = new Set(
    [...chained.map((d) => d.name), 'AppType'].filter((name) => !declared.has(name)),
  )
  const generatedNames = new Set([...declared, ...gone])
  const firstChain = generatedChains[0]?.name
  const { body } = existingFile.program
  // What stood in front of a chain that is gone stays in front of the routes: of the first chain.
  // In an app written before the handlers were declared apart, what stood in front of a chain
  // may be what its handlers are given (a middleware): it goes in front of their declarations.
  const hoisted = ![...handlerRoutes.keys()].some((name) => existing.has(name))
  const chainNames = new Set(generatedChains.map((d) => d.name))
  // The first handler declared in front of each chain.
  const mergedNames = merged.program.body.flatMap((statement) => statementNames(merged, statement))
  const frontOf = new Map(
    mergedNames.flatMap((name, index) => {
      if (!chainNames.has(name)) return []
      const since = mergedNames.slice(0, index).findLastIndex((n) => chainNames.has(n))
      const first = mergedNames.slice(since + 1, index).find((n) => handlerRoutes.has(n))
      return first === undefined ? [] : [[name, first] as const]
    }),
  )
  const anchorOf = (index: number) => {
    const name = body
      .slice(index + 1)
      .flatMap((statement) => statementNames(existingFile, statement))
      .find((candidate) => generatedNames.has(candidate))
    const anchor = name !== undefined && gone.has(name) ? (firstChain ?? name) : name
    return hoisted && anchor !== undefined ? (frontOf.get(anchor) ?? anchor) : anchor
  }
  // The handlers are the generator's by name, also one it leaves out now.
  const replaced = new Set([...generatedNames, ...dropped, ...handlerRoutes.keys()])
  const own = Map.groupBy(
    body.flatMap((statement, index) =>
      statement.type === 'ImportDeclaration' ||
      statement.type === 'ExportDefaultDeclaration' ||
      isRedeclared(statement, replaced) ||
      isFormerDefinition(statement)
        ? []
        : [{ anchor: anchorOf(index), text: withLeadingComments(existingFile, index) }],
    ),
    (entry) => entry.anchor,
  )
  const ownAt = (anchor: string | undefined) => (own.get(anchor) ?? []).map((entry) => entry.text)
  const placed = new Set<string | undefined>()
  const code = [
    ...merged.program.body.flatMap((statement, index) => {
      if (statement.type === 'ImportDeclaration') return []
      const anchors = statementNames(merged, statement).filter((name) => !placed.has(name))
      for (const name of anchors) placed.add(name)
      return [...anchors.flatMap(ownAt), withLeadingComments(merged, index)]
    }),
    // What stood in front of a declaration the file no longer has, and what stood behind all.
    ...[...own.keys()].filter((anchor) => !placed.has(anchor)).flatMap(ownAt),
  ].join('\n\n')
  const imports = mergeImports(existingFile, extractImportSection(merged), code)
  const assembled = `${[imports, '', code]
    .join('\n')
    .replaceAll(/\n{3,}/gu, '\n\n')
    .trim()}\n`
  return restoreRouteComments(assembled, extractRouteInfo(existingFile))
}

/**
 * What the existing file gave the handler `name`: `(auth, handler)`, as written. Either the
 * handler is declared there (`export const getPetsHandler = defineHandler({...})(auth,
 * handler)`), or the file calls a definition of that name with it, as a handler file written
 * before the handlers were exports did (`.get('/pets', getPetsHandler(auth, handler))`).
 * Nothing for the generator's stub.
 */
function givenToHandler(existing: Source, name: string) {
  const declared = variableInits(existing).find((d) => d.name === name)
  if (declared !== undefined) {
    const called = inlineHandler(declared.init)
    return called === undefined || isStubHandler(declared.init)
      ? undefined
      : existing.code.slice(called.head.end, declared.init.end)
  }
  const [call] = descendantsWhere(
    existing.program,
    (node): node is CallExpression =>
      node.type === 'CallExpression' &&
      node.callee.type === 'Identifier' &&
      node.callee.name === name,
  )
  return call === undefined || isStubHandler(call)
    ? undefined
    : existing.code.slice(call.callee.end, call.end)
}

/**
 * Whether a statement of an existing handler file is the generator's, which the generated
 * file stands in for: a handler it declares now, a handler of an operation the document no
 * longer has, or the Hono instance a handler file exported before the app entry registered
 * the routes.
 */
function isGeneratedHandler(statement: Statement, generatedNames: ReadonlySet<string>) {
  const node = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement
  if (node?.type !== 'VariableDeclaration') return false
  return node.declarations.some((d) => {
    if (d.id.type !== 'Identifier') return false
    if (generatedNames.has(d.id.name)) return true
    if (!d.id.name.endsWith('Handler') || d.init === null) return false
    return (
      inlineHandler(d.init) !== undefined ||
      chainOf(d.init).links.some((link) => toRouteCall(link.call).length > 0)
    )
  })
}

/**
 * Merges a regenerated handler file of `defineHandler: { layout: 'single' }` — one `export const
 * getPetsHandler = defineHandler({...})(handler)` per route — with the existing file.
 *
 * - Each handler keeps what the user gave it (`givenToHandler`): the middleware and the
 *   handler, under the options the document has now. A stub is regenerated.
 * - The JSDoc above an existing handler stays above it.
 * - Every other statement is the user's and is kept above the handlers, except the
 *   generator's own of an earlier run (`isGeneratedHandler`).
 * - Imports are reconciled as `mergeHandlerFile` does.
 * - An existing file that does not parse is kept as it is: its edit is still in progress.
 */
export function mergeHandlersFile(existingCode: string, generatedCode: string) {
  const existingFile = parseSnippet(existingCode)
  if (existingFile.errors.length > 0) return existingCode
  const generatedFile = parseSnippet(generatedCode)
  const generated = variableInits(generatedFile)
  const existingByName = new Map(variableInits(existingFile).map((d) => [d.name, d]))
  const ops = generated.flatMap(({ name, init, statement }) => {
    const written = inlineHandler(init)
    const given = givenToHandler(existingFile, name)
    const declared = existingByName.get(name)
    const comment =
      declared === undefined ? undefined : commentBefore(existingCode, declared.statement.start)
    return [
      ...(comment === undefined
        ? []
        : [[statement.start, statement.start, `${comment}\n`] as const]),
      ...(written === undefined || given === undefined
        ? []
        : [[written.head.end, init.end, given] as const]),
    ]
  })
  const merged = applyRangeOps(generatedCode, ops)
  const generatedNames = new Set(generated.map((d) => d.name))
  const { body } = existingFile.program
  const own = body.flatMap((statement, index) =>
    statement.type === 'ImportDeclaration' || isGeneratedHandler(statement, generatedNames)
      ? []
      : [existingCode.slice(body[index - 1]?.end ?? 0, statement.end).trim()],
  )
  const generatedImportText = extractImportSection(parseSnippet(merged))
  const code = [...own, merged.slice(generatedImportText.length).trim()].join('\n\n')
  // An import of a name the file declares now (a definition it called) is gone with the call.
  const stale = importDeclarations(existingFile).filter(
    (decl) =>
      decl.specifiers.length > 0 &&
      decl.specifiers.every((specifier) => generatedNames.has(specifier.local.name)),
  )
  const imported = parseSnippet(
    applyRangeOps(
      existingCode,
      stale.map((decl) => [decl.start, decl.end, ''] as const),
    ),
  )
  const imports = mergeImports(imported, generatedImportText, code)
  return `${[imports, '', code]
    .join('\n')
    .replaceAll(/\n{3,}/gu, '\n\n')
    .trim()}\n`
}

/** A route as the merge knows it: `method:path`. */
function routeKeyOf(call: { readonly method: string; readonly routePath: string }) {
  return `${call.method}:${call.routePath}`
}

/** The routes a handler file holds, as `method:path`; `undefined` for a file that does not parse. */
export function handlerRouteKeys(code: string): ReadonlySet<string> | undefined {
  const source = parseSnippet(code)
  if (source.errors.length > 0) return undefined
  return new Set(routeCalls(source).map(routeKeyOf))
}

/** The names a top-level statement declares, and its text without `export`. */
function declarationOf(source: Source, statement: Statement) {
  const node = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement
  if (node === null || node === undefined) return undefined
  const names =
    node.type === 'VariableDeclaration'
      ? node.declarations.flatMap((d) => (d.id.type === 'Identifier' ? [d.id.name] : []))
      : (node.type === 'FunctionDeclaration' ||
            node.type === 'ClassDeclaration' ||
            node.type === 'TSTypeAliasDeclaration' ||
            node.type === 'TSInterfaceDeclaration') &&
          node.id !== null
        ? [node.id.name]
        : []
  return names.length > 0 ? { names, text: textOf(source.code, node) } : undefined
}

/** Every name the top-level statements of a file declare, functions and classes included. */
function topLevelNames(source: Source) {
  return source.program.body.flatMap((statement) => declarationOf(source, statement)?.names ?? [])
}

/** Every identifier name in `code`. */
function identifierNames(code: string) {
  return new Set(
    descendantsWhere(
      parseSource(code).program,
      (node): node is Node & { readonly name: string } =>
        (node.type === 'Identifier' || node.type === 'JSXIdentifier') && 'name' in node,
    ).map((node) => node.name),
  )
}

/**
 * The top-level declarations of a handler file that are not its handler (the user's helpers),
 * or `undefined` when it holds a statement that declares nothing (`app.use(...)`), which
 * cannot be carried anywhere.
 */
function helperDeclarations(source: Source) {
  const statements = source.program.body.filter(
    (statement) =>
      statement.type !== 'ImportDeclaration' &&
      !(declarationOf(source, statement)?.names ?? []).some((name) => name.endsWith('Handler')),
  )
  const declarations = statements.map((statement) => declarationOf(source, statement))
  return declarations.every((declaration) => declaration !== undefined) ? declarations : undefined
}

/** The helpers `code` refers to, and the helpers those refer to, in the order of the file. */
function referencedHelpers(
  helpers: readonly { readonly names: readonly string[]; readonly text: string }[],
  code: string,
  chosen: ReadonlySet<number> = new Set(),
): ReadonlySet<number> {
  const names = identifierNames(code)
  const more = helpers.flatMap((helper, index) =>
    !chosen.has(index) && helper.names.some((name) => names.has(name)) ? [index] : [],
  )
  if (more.length === 0) return chosen
  return referencedHelpers(
    helpers,
    more.map((index) => helpers[index]?.text ?? '').join(';\n'),
    new Set([...chosen, ...more]),
  )
}

/**
 * Carries into `generatedCode` the handlers `existingCode` holds of the routes it generates,
 * with the imports and the top-level helpers they refer to — a helper without its `export`, so
 * that two files never export one name, and only when neither `generatedCode` nor `ownCode`
 * (the file it is merged into next) declares its name already. For routes that moved from
 * another handler file, as the files written before kebab case do.
 */
export function mergeRouteBodies(existingCode: string, generatedCode: string, ownCode: string) {
  const existingFile = parseSnippet(existingCode)
  if (existingFile.errors.length > 0) return generatedCode
  const existingRoutes = extractRouteInfo(existingFile)
  const generatedFile = parseSnippet(generatedCode)
  const keys = new Set(routeCalls(generatedFile).map(routeKeyOf))
  const moved = [...existingRoutes]
    .filter(([key, info]) => keys.has(key) && !info.stub)
    .map(([, info]) => info.body)
  if (moved.length === 0) return generatedCode
  const merged = replaceRouteParts(generatedFile, existingRoutes)
  const ownFile = parseSnippet(ownCode)
  const declared = new Set([...topLevelNames(generatedFile), ...topLevelNames(ownFile)])
  const helpers = (helperDeclarations(existingFile) ?? []).filter((helper) =>
    helper.names.every((name) => !declared.has(name)),
  )
  const chosen = referencedHelpers(helpers, moved.map((body) => `void (${body})`).join(';\n'))
  const carried = helpers.filter((_helper, index) => chosen.has(index)).map((h) => h.text)
  const importText = extractImportSection(parseSnippet(merged))
  const taken = new Set(importDeclarations(parseSnippet(importText)).map((d) => d.source.value))
  const uses = [...carried, ...moved.map((body) => `void (${body})`)].join(';\n')
  const imports = importDeclarations(existingFile)
    .filter(
      (decl) =>
        !HANDLER_IMPORT_SOURCES.has(decl.source.value) &&
        !taken.has(decl.source.value) &&
        isReferenced(decl, uses),
    )
    .map((decl) => textOf(existingFile.code, decl))
  const body = merged.slice(importText.length).trimStart()
  const assembled = [[importText, ...imports].join('\n'), ...carried, body]
    .join('\n\n')
    .replaceAll(/\n{3,}/gu, '\n\n')
  return restoreRouteComments(assembled, existingRoutes)
}

/**
 * Whether nothing of `existingCode` is lost once it is deleted: it parses, and each of its
 * helpers is declared in one of `codes` (carried there with the handlers that use it).
 */
export function isCarriedWhole(existingCode: string, codes: readonly string[]) {
  const existingFile = parseSnippet(existingCode)
  if (existingFile.errors.length > 0) return false
  const helpers = helperDeclarations(existingFile)
  if (helpers === undefined) return false
  const declared = new Set(codes.flatMap((code) => topLevelNames(parseSnippet(code))))
  return helpers.every((helper) => helper.names.every((name) => declared.has(name)))
}

// `export type AppType = typeof api`: the type of the whole app, which the generator once wrote
// below `api`. The client is typed by `api` itself now, so an entry that has the line loses it.
const APP_TYPE = /^export\s+type\s+AppType\s*=\s*typeof\s+api\s*;?[^\S\n]*\n?/mu

export function mergeAppFile(existingCode: string, generatedCode: string) {
  const existingFile = parseSnippet(existingCode)
  if (existingFile.errors.length > 0) return existingCode
  const generatedFile = parseSnippet(generatedCode)
  const existingRoutes = routeExports(existingFile)
  const generatedRoutes = routeExports(generatedFile)
  const [existingFirst, generatedFirst] = [existingRoutes[0], generatedRoutes[0]]
  const [existingLast, generatedLast] = [existingRoutes.at(-1), generatedRoutes.at(-1)]
  if (!existingFirst || !existingLast || !generatedFirst || !generatedLast) return generatedCode
  const generatedImportText = extractImportSection(generatedFile)
  const existingImportText = extractImportSection(existingFile)
  const betweenImportsAndRoutes = existingCode
    .slice(existingImportText.length, existingFirst.start)
    .replace(APP_TYPE, '')
  const routes = generatedCode.slice(generatedFirst.start, generatedLast.end)
  const afterRoutes = existingCode.slice(existingLast.end).replace(APP_TYPE, '')
  const mergedImports = mergeAppImports(
    existingFile,
    generatedImportText,
    betweenImportsAndRoutes + routes + afterRoutes,
  )
  return `${[mergedImports.trimEnd(), '\n', betweenImportsAndRoutes, routes, afterRoutes]
    .join('')
    .replaceAll(/\n{3,}/gu, '\n\n')
    .trim()}\n`
}

// `export const <name>=<app>.route('/',<file>Handler)…`: a group of a split app, as the
// generator writes it, its handler numbered too (`userProfilesHandler2`) or bare when the file
// name has no ASCII letter or digit (`export const _=app.route('/',Handler)`).
const GROUP_EXPORT =
  /^export\s+const\s+[A-Za-z_$][\w$]*\s*=\s*[A-Za-z_$][\w$]*(?:\s*\.route\(\s*['"]\/['"]\s*,\s*(?:[A-Za-z_$][\w$]*)?Handler\d*\s*,?\s*\))+\s*;?$/u

/**
 * The exports the generator owns: `api`, the whole app, or the groups of a split one. The
 * span from the first to the last is what a regeneration replaces, so switching `split` on or
 * off swaps one form for the other; any other export of the user's is kept.
 */
function routeExports(source: Source) {
  return variableStatements(source).filter(
    (stmt) => stmt.exported && (stmt.names.includes('api') || GROUP_EXPORT.test(stmt.text)),
  )
}

/** Puts each route's JSDoc back above the first occurrence of its regenerated call. */
function restoreRouteComments(code: string, existingRoutes: ReadonlyMap<string, RouteInfo>) {
  return [...existingRoutes.values()]
    .flatMap((info) => (info.comment === undefined ? [] : [[info, info.comment] as const]))
    .reduce((result, [info, comment]) => {
      const call = routeCallPrefix(info.method, info.routePath)
      // A replacer function, so a `$` in the comment is not read as a replacement pattern.
      return result.replace(call, () => `\n  ${comment}\n  ${call}`)
    }, code)
}

/**
 * `hono` and the modules the generated entry imports (the handlers) are generator-managed, and
 * so is a relative import `body` no longer refers to; everything else from the user, a
 * relative one their code still uses (`import { auth } from './auth'`) included, is preserved
 * verbatim.
 */
function mergeAppImports(existingFile: Source, generatedImports: string, body: string) {
  const generatedDecls = importDeclarations(parseSnippet(generatedImports))
  const generatedSpecifiers = new Set(generatedDecls.map((decl) => decl.source.value))
  const generatedNamedImports = new Set(
    generatedDecls.flatMap((decl) =>
      decl.specifiers.map(importedName).filter((name) => name !== undefined),
    ),
  )
  const userImports = importDeclarations(existingFile)
    .filter((decl) => {
      const spec = decl.source.value
      if (spec === 'hono' || generatedSpecifiers.has(spec)) return false
      // The handlers imported from where they were before `output` moved.
      const named = decl.specifiers.map(importedName).filter((name) => name !== undefined)
      if (named.length > 0 && named.every((name) => generatedNamedImports.has(name))) return false
      return !spec.startsWith('.') || isReferenced(decl, body)
    })
    .map((decl) => textOf(existingFile.code, decl))
  return userImports.length > 0
    ? `${generatedImports}${userImports.join('\n')}\n`
    : generatedImports
}

/**
 * The named specifiers of a generator-managed import that are the user's own — `Context`
 * in `import { Hono, type Context } from 'hono'`, `createMiddleware` beside `defineHandler`
 * from 'hono/handler' — as an import of their own, when `body` refers to one of them. The
 * generator's names are left to the generated import.
 */
function userSpecifiers(
  existingFile: Source,
  decl: ImportDeclaration,
  generatedNamedImports: ReadonlySet<string>,
  body: string,
) {
  const own = decl.specifiers.filter((specifier) => {
    const name = importedName(specifier)
    return name !== undefined && !generatedNamedImports.has(name)
  })
  if (own.length === 0) return undefined
  const kept = { ...decl, specifiers: own }
  if (!isReferenced(kept, body)) return undefined
  const names = own.map((specifier) => textOf(existingFile.code, specifier)).join(', ')
  return `import { ${names} } from ${textOf(existingFile.code, decl.source)}`
}

/**
 * User imports are preserved unless generator-managed (HANDLER_IMPORT_SOURCES), duplicated by
 * generated names, or a relative import `body` no longer refers to. Of a generator-managed
 * import, the names the generator does not import are kept as an import of their own.
 */
function mergeImports(existingFile: Source, generatedImports: string, body: string) {
  const generatedDecls = importDeclarations(parseSnippet(generatedImports))
  const generatedSpecifiers = new Set(generatedDecls.map((d) => d.source.value))
  const generatedNamedImports = new Set(
    generatedDecls.flatMap((d) =>
      d.specifiers.map(importedName).filter((name) => name !== undefined),
    ),
  )
  const generatedTypeSources = new Set(
    generatedDecls.filter((d) => d.importKind === 'type').map((d) => d.source.value),
  )
  const generatedLocals = new Set(
    generatedDecls.flatMap((d) => d.specifiers.map((specifier) => specifier.local.name)),
  )
  const userImports = importDeclarations(existingFile).flatMap((decl) => {
    // The generator hardly writes `import type`, so a type-only import is the user's even
    // when it names a module the generator imports from (`import type { Pet } from
    // '../components'` beside the generated `import { PetSchema } from '../components'`).
    const spec = decl.source.value
    const named = decl.specifiers.map(importedName).filter((name) => name !== undefined)
    // Except one it does write.
    if (decl.importKind === 'type') {
      return generatedTypeSources.has(spec) &&
        named.every((name) => generatedNamedImports.has(name))
        ? []
        : [textOf(existingFile.code, decl)]
    }
    // A namespace or default import the generated file no longer has, which the user's code
    // still reads (`import * as z from 'zod'` beside a handler kept in its route).
    if (
      named.length === 0 &&
      decl.specifiers.length > 0 &&
      decl.specifiers.every((specifier) => !generatedLocals.has(specifier.local.name)) &&
      isReferenced(decl, body)
    ) {
      return [textOf(existingFile.code, decl)]
    }
    if (
      HANDLER_IMPORT_SOURCES.has(spec) ||
      generatedSpecifiers.has(spec) ||
      (named.length > 0 && named.every((name) => generatedNamedImports.has(name)))
    ) {
      const own = userSpecifiers(existingFile, decl, generatedNamedImports, body)
      return own === undefined ? [] : [own]
    }
    // A relative value import is the generator's when nothing refers to it any more: one
    // of a component module that moved, or of a component the document dropped. One the
    // user's code still uses (`import { db } from '../db'`) is the user's.
    return !spec.startsWith('.') || isReferenced(decl, body)
      ? [textOf(existingFile.code, decl)]
      : []
  })
  return userImports.length > 0
    ? `${generatedImports}${userImports.join('\n')}\n`
    : generatedImports
}
