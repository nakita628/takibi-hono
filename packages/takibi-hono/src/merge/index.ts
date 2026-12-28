import type {
  CallExpression,
  IdentifierName,
  ImportDeclaration,
  Node,
  Program,
  Statement,
  StringLiteral,
} from 'oxc-parser'

import { descendantsWhere, parseSource, textOf } from '../helper/syntax.js'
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

/**
 * One of the things that stand in a row in a file: the calls of a chain, or what stands in front
 * of the handler of a route. `key` is what the generator writes it for, by which it is found in
 * the regenerated row. One without is the user's, `text` as they wrote it.
 */
type Part = {
  readonly key: string | undefined
  readonly text: string
}

/** What a route of the existing file contributes to the regenerated one. */
type RouteInfo = {
  readonly method: string
  readonly routePath: string
  /** What stands in front of the handler: the user's middleware, among what the generator wrote. */
  readonly middleware: readonly Part[]
  /** The comments above the handler, inside the call. */
  readonly above: string
  /** The handler, as a node of `source`, the file it is in. */
  readonly handler: Node
  readonly source: Source
  /**
   * The comments the user wrote above the handler: above its declaration, with the line breaks
   * between them and it, or above its call in a chain.
   */
  readonly comment: string | undefined
}

/** What the user gave the Hono of a file, which goes into the regenerated one (`chainEdits`). */
type Given = {
  /** What each of its routes is given, by `method:path`. */
  readonly routes: ReadonlyMap<string, RouteInfo>
  /** Its calls, in their order. */
  readonly calls: readonly Part[]
  /** What it starts from, when that is not the `new Hono()` the generator writes. */
  readonly root?: string | undefined
}

/**
 * The name the handler of a route is declared under where a handler file declares its handlers
 * apart for the app entry to register, as `defineHandler: { layout: 'single' }` wrote them up
 * to 0.13 (`export const getPetsHandler = defineHandler({...})(handler)`): by it, the merge finds
 * the handler of the route in such a file.
 */
export type HandlerName = {
  readonly method: string
  readonly path: string
  readonly name: string
}

/** A `.get('/path', ...)` or `.on('METHOD', '/path', ...)` call, by the name it is called by. */
type RouteCall = {
  readonly name: IdentifierName
  /** Where what it is called on ends: the call before it in the chain, or `new Hono()`. */
  readonly from: number
  readonly method: string
  readonly routePath: string
  readonly path: Node
  /** What stands between the path and the handler. */
  readonly middleware: readonly Node[]
  /** The handler, the last argument. */
  readonly handler: Node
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
  // Up to 0.2 the generator wrote these two so as well, which Hono has no method for.
  'head',
  'trace',
])

/**
 * What the generator writes in front of a handler, each a call of a function it imports under
 * this name: the documentation of the route, and a validator per target.
 */
const WRITTEN_MIDDLEWARE: ReadonlySet<string> = new Set([
  'describeRoute',
  'validator',
  'sValidator',
  'tbValidator',
  // The validator of effect up to 0.3.
  'effectValidator',
])

function parseSnippet(code: string): Source {
  return { code, ...parseSource(code) }
}

function isStringLiteral(node: Node | undefined): node is StringLiteral {
  return node?.type === 'Literal' && typeof node.value === 'string'
}

/**
 * An expression without what is around it that changes no value: parentheses, and TypeScript's
 * type checks and assertions (`... satisfies Pick<Hono, 'fetch'>`, `... as Hono`, `<Hono>...`,
 * `...!`).
 */
function unwrapped(node: Node): Node {
  return node.type === 'ParenthesizedExpression' ||
    node.type === 'TSSatisfiesExpression' ||
    node.type === 'TSAsExpression' ||
    node.type === 'TSTypeAssertion' ||
    node.type === 'TSNonNullExpression'
    ? unwrapped(node.expression)
    : node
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
 * The code of `source` from `from` to `to` without the import declarations in it, each with the
 * comments above it and on its line: what the user wrote among the imports — a helper above the
 * first, `const app = new Hono()` between two — is theirs as much as what is below the last, and
 * goes below the imports a merge writes again (#200).
 */
function withoutImports(source: Source, from: number, to: number) {
  const ops = source.program.body.flatMap((statement, index) => {
    if (statement.type !== 'ImportDeclaration' || statement.start < from || statement.end > to) {
      return []
    }
    const start = Math.max(from, index === 0 ? 0 : statementEnd(source, index - 1))
    const end = Math.min(to, statementEnd(source, index))
    return [[start - from, end - from, ''] as const]
  })
  return applyRangeOps(source.code.slice(from, to), ops)
}

/**
 * Whether `code` refers to a name a declaration binds. Every identifier counts, a member name
 * (`x.store`) included: keeping an import that is not needed is a lint warning, dropping one
 * that is is a broken file.
 */
function isReferenced(decl: ImportDeclaration, code: string) {
  const locals = new Set(decl.specifiers.map((specifier) => specifier.local.name))
  return identifiersIn(parseSource(code).program).some((name) => locals.has(name))
}

/** The name of every identifier under `node`, the node itself included. */
function identifiersIn(node: Node) {
  return descendantsWhere(
    node,
    (candidate): candidate is Node & { readonly name: string } =>
      (candidate.type === 'Identifier' || candidate.type === 'JSXIdentifier') &&
      'name' in candidate,
  ).map((identifier) => identifier.name)
}

/** The name an import specifier imports (`a` in `{ a as b }`). */
function importedName(specifier: ImportDeclaration['specifiers'][number]) {
  if (specifier.type !== 'ImportSpecifier') return undefined
  return specifier.imported.type === 'Identifier'
    ? specifier.imported.name
    : specifier.imported.value
}

/** A call as the route call it is, or nothing when it registers no route. */
function toRouteCall(call: CallExpression): readonly RouteCall[] {
  const { callee, arguments: args } = call
  if (callee.type !== 'MemberExpression' || callee.property.type !== 'Identifier') return []
  const name = callee.property
  // `.on('TRACE', '/pets', ...)` is given the method, by which the others are called.
  const isOn = name.name === 'on'
  const [first] = args
  const method = isOn && isStringLiteral(first) ? first.value.toLowerCase() : name.name
  const [path, ...registered] = isOn ? args.slice(1) : args
  const handler = registered.at(-1)
  if (isOn ? !isStringLiteral(first) : !CHAIN_METHODS.has(method)) return []
  if (!isStringLiteral(path) || handler === undefined) return []
  const middleware = registered.slice(0, -1)
  return [
    { name, from: callee.object.end, method, routePath: path.value, path, middleware, handler },
  ]
}

/**
 * The name `local` has where the generator imports it from, or the name itself when nothing in
 * the file binds it. Nothing for a name the file has from elsewhere (`validator` of
 * `hono/validator`) or declares.
 */
function managedName(source: Source, local: string) {
  const [imported] = importDeclarations(source).flatMap((decl) =>
    decl.specifiers
      .filter((specifier) => specifier.local.name === local)
      .map((specifier) => ({ from: decl.source.value, name: importedName(specifier) })),
  )
  if (imported !== undefined) {
    return HANDLER_IMPORT_SOURCES.has(imported.from) ? imported.name : undefined
  }
  return topLevelNames(source).includes(local) ? undefined : local
}

/**
 * What the generator writes a middleware of a route for: the target a validator reads (`query`
 * of `sValidator('query', ...)`), or `describeRoute`. Nothing for a middleware of the user's.
 */
function middlewareKey(source: Source, node: Node) {
  const call = unwrapped(node)
  if (call.type !== 'CallExpression' || call.callee.type !== 'Identifier') return undefined
  const name = managedName(source, call.callee.name)
  if (name === undefined || !WRITTEN_MIDDLEWARE.has(name)) return undefined
  if (name === 'describeRoute') return name
  const [target] = call.arguments
  return isStringLiteral(target) ? target.value : undefined
}

// What stands between an argument and the comma behind it, and the comma.
const COMMA = /^(?:\s|\/\/[^\n]*\n|\/\*(?:[^*]|\*(?!\/))*\*\/)*,/u

/**
 * What stands in front of the handler of a route call (`RouteInfo`): each middleware with the
 * comments above it, the comma behind it and the comment behind that on its line, and the
 * comments between the last of them and the handler. A comment behind the path, on its line, is
 * the path's.
 */
function beforeHandler(
  source: Source,
  { path, middleware, handler }: RouteCall,
  keyOf: (source: Source, node: Node) => string | undefined,
) {
  const { code } = source
  const nodes = [path, ...middleware]
  const ends = nodes.map((node, index) => {
    const [comma = ''] = COMMA.exec(code.slice(node.end, (nodes[index + 1] ?? handler).start)) ?? []
    return lineCommentEnd(code, node.end + comma.length)
  })
  const above = code.slice(ends.at(-1), handler.start).trim()
  return {
    middleware: middleware.map((node, index): Part => {
      const text = code.slice(ends[index], ends[index + 1]).trim()
      const isBare = text === `${textOf(code, node)},`
      return { key: keyOf(source, node), text: isBare ? `${text} ` : `\n${text}\n` }
    }),
    above: above === '' ? '' : `\n${above}\n`,
  }
}

/**
 * Where what the user put into a row (`parts`) goes in the regenerated one, which holds what the
 * generator writes in `order`: answers what goes in front of the one at an index, and behind
 * them all at `order.length`.
 *
 * A part stays in front of everything it was in front of, wherever the document has that now: a
 * middleware runs for what is behind it, and a route it guards stays guarded. As far as that lets
 * it, it stays behind what it was behind, and right behind the last of it, so that what is new
 * there is guarded too, not open. One behind everything stays the last (`.notFound(...)`).
 */
function placeOwnParts(parts: readonly Part[], order: readonly (string | undefined)[]) {
  const keysOf = (some: readonly Part[]) =>
    new Set<string | undefined>(some.flatMap((part) => part.key ?? []))
  const placed = parts.flatMap((part, index) => {
    if (part.key !== undefined) return []
    const [front, behind] = [keysOf(parts.slice(0, index)), keysOf(parts.slice(index + 1))]
    if (front.size > 0 && behind.size === 0) return [{ at: order.length, text: part.text }]
    const next = order.findIndex((key) => behind.has(key))
    const reach = next === -1 ? order : order.slice(0, next)
    return [{ at: reach.findLastIndex((key) => front.has(key)) + 1, text: part.text }]
  })
  const byPlace = Map.groupBy(placed, ({ at }) => at)
  return (at: number) => (byPlace.get(at) ?? []).map(({ text }) => text).join('')
}

/** What the user put into a row, as they wrote it. */
function ownText(parts: readonly Part[]) {
  return parts.flatMap(({ key, text }) => (key === undefined ? [text] : [])).join('')
}

/**
 * The expressions the top-level statements of a module start a chain from: what each of its
 * declarations binds (`export const petsHandler = new Hono()...`), an expression statement
 * (`petsHandler.get(...)`), and the expression a default export is.
 */
function topLevelExpressions(source: Source): readonly Node[] {
  return source.program.body.flatMap((statement): readonly Node[] => {
    if (statement.type === 'ExpressionStatement') return [statement.expression]
    if (statement.type === 'ExportDefaultDeclaration') return [statement.declaration]
    const node = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement
    if (node?.type !== 'VariableDeclaration') return []
    return node.declarations.flatMap((decl) => (decl.init === null ? [] : [decl.init]))
  })
}

/**
 * Every route call of the file, in order: the calls of the chains its top-level statements start
 * from. A call inside a handler or a helper registers no route, however it is spelled
 * (`axios.get('/pets', { timeout: 1000 })`).
 */
function routeCalls(source: Source): readonly RouteCall[] {
  return topLevelExpressions(source).flatMap((expression) =>
    chainOf(expression).links.flatMap((link) => toRouteCall(link.call)),
  )
}

// Comments and the space around them, and nothing else. A line comment runs to the end of its
// line, so a `//` inside it is never read as one more.
const ONLY_COMMENTS = /^(?:\s|\/\/[^\n]*(?=\n|$)|\/\*(?:[^*]|\*(?!\/))*\*\/)*$/u

/**
 * What the user wrote above the top-level statement at `index`: the comments from the statement
 * before (`statementEnd`), or from the start of the file, with the line breaks between them and
 * the statement. `undefined` when there are none.
 */
function commentsAbove(source: Source, index: number) {
  const statement = source.program.body[index]
  if (statement === undefined) return undefined
  const start = index === 0 ? 0 : statementEnd(source, index - 1)
  // The space the statement is indented by is not the comments'.
  const text = source.code
    .slice(start, statement.start)
    .trimStart()
    .replace(/[^\S\n]+$/u, '')
  return text === '' ? undefined : text
}

/**
 * The comments above a route call of a chain: from the line after the call before it, whose own
 * a comment on its line is, as `statementEnd` reads a statement's, to the `.` of this one.
 */
function commentsAboveCall(code: string, route: RouteCall) {
  const between = code.slice(route.from, code.lastIndexOf('.', route.name.start))
  const lineBreak = between.indexOf('\n')
  const text = (lineBreak === -1 ? between : between.slice(lineBreak + 1)).trim()
  return text !== '' && ONLY_COMMENTS.test(text) ? text : undefined
}

/** What the user wrote above the imports, at the top of the file: a header, `// @ts-nocheck`. */
function fileHeader(source: Source) {
  const [first] = source.program.body
  return first?.type === 'ImportDeclaration' ? commentsAbove(source, 0) : undefined
}

/** `text` with `comment` above it, on a line of its own. */
function withCommentAbove(comment: string | undefined, text: string) {
  if (comment === undefined) return text
  return comment.endsWith('\n') ? `${comment}${text}` : `${comment}\n${text}`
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
 * A handler written with `defineHandler` (`inlineHandler`), with `.respondWith(...)` behind it
 * when the user put it there: Hono's own way to make the response of what the handler returns
 * (`defineHandler({...})(handler).respondWith((c, value) => c.html(...))`).
 */
function definedHandler(node: Node | undefined) {
  if (
    node?.type === 'CallExpression' &&
    node.callee.type === 'MemberExpression' &&
    node.callee.property.type === 'Identifier' &&
    node.callee.property.name === 'respondWith'
  ) {
    return inlineHandler(node.callee.object)
  }
  return inlineHandler(node)
}

/**
 * What the middleware and the handler of a `defineHandler` handler are handed to — the
 * `defineHandler({...})` of one with options, the `defineHandler` of one without — in what the
 * user made of it: the handler itself, `.respondWith(...)` behind it, a function of theirs
 * around it (`withLog(defineHandler({...})(handler))`). Not inside a function: what the handler
 * and its middleware do is theirs.
 */
function handlerHeadsIn(node: Node): readonly Node[] {
  const value = unwrapped(node)
  if (value.type === 'MemberExpression') return handlerHeadsIn(value.object)
  if (value.type !== 'CallExpression') return []
  const called = inlineHandler(value)
  if (called !== undefined) return [called.head]
  return [value.callee, ...value.arguments].flatMap(handlerHeadsIn)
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
      return node.declarations.flatMap((decl) =>
        decl.id.type === 'Identifier' ? [decl.id.name] : [],
      )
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
  return node.declarations.some(
    (decl) => decl.id.type === 'Identifier' && generatedNames.has(decl.id.name),
  )
}

/**
 * The handlers a file declares apart, each under the name of its route (`names`):
 * `export const getPetsHandler = defineHandler({...})(handler)`, or whatever the user made of
 * it under that name — `.respondWith(...)` behind it, a function of theirs around it, a handler
 * of their own. A declaration the file registers for another route is the handler of that
 * route, whatever its name: a local of the user's (`const getPetsCountHandler`, registered for
 * `/pets/summary`) is not the handler of a route the document names that way later (#216).
 */
function declaredHandlers(source: Source, names: readonly HandlerName[]) {
  const inits = new Map(variableInits(source).map((decl) => [decl.name, decl]))
  if (!names.some((handler) => inits.has(handler.name))) return []
  const registered = Map.groupBy(routeCalls(source), handlerNameOf)
  return names.flatMap(({ method, path, name }) => {
    const decl = inits.get(name)
    if (decl === undefined) return []
    const key = routeKeyOf({ method, routePath: path })
    const elsewhere = (registered.get(name) ?? []).some((route) => routeKeyOf(route) !== key)
    return elsewhere ? [] : [{ method, routePath: path, decl }]
  })
}

/** Whether `node` is the Hono of a handler file: a chain with routes. */
function isRouteChain(node: Node) {
  return chainOf(node).links.some((link) => toRouteCall(link.call).length > 0)
}

/**
 * Whether a top-level statement of an existing handler file declares what the generator
 * writes: the handler of a route under the name of the route (`routeHandlerNames`, as
 * `layout: 'single'` wrote them), whatever the user made of it, which the merge carries into
 * the route, or, under a name the generator gives (`…Handler`), a Hono with routes (the group
 * of an earlier run) or a `defineHandler` handler (one of an operation the document no longer
 * has). A local of the user's is neither, whatever its name.
 */
function isGeneratorDeclaration(statement: Statement, routeHandlerNames: ReadonlySet<string>) {
  const node = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement
  if (node?.type !== 'VariableDeclaration') return false
  return node.declarations.some(
    (decl) =>
      decl.id.type === 'Identifier' &&
      decl.init !== null &&
      (routeHandlerNames.has(decl.id.name) ||
        (decl.id.name.endsWith('Handler') &&
          (definedHandler(decl.init) !== undefined || isRouteChain(decl.init)))),
  )
}

/**
 * The top-level statements of an existing handler file that the regenerated file stands in
 * for: those that declare what the generator writes (`isGeneratorDeclaration`), unless what the
 * user keeps refers to them — a Hono with routes, with all that is chained on it, a handler
 * declared under the name of its route, or another statement of the file. A declaration dropped
 * while a route still names it would leave the name unbound.
 */
function generatorStatements(source: Source, names: readonly HandlerName[]) {
  const routeHandlerNames = new Set(names.map((handler) => handler.name))
  const { body } = source.program
  const candidates = new Set(
    body.filter((statement) => isGeneratorDeclaration(statement, routeHandlerNames)),
  )
  const kept: readonly Node[] = [
    ...topLevelExpressions(source).filter(isRouteChain),
    ...declaredHandlers(source, names).map((handler) => handler.decl.init),
    ...body.filter((statement) => !candidates.has(statement)),
  ]
  const referenced = new Set(kept.flatMap(identifiersIn))
  return new Set(
    [...candidates].filter((statement) =>
      (declarationOf(source, statement)?.names ?? []).every((name) => !referenced.has(name)),
    ),
  )
}

/**
 * What each route of the file contributes, by `method:path`: the handler of its route call, or,
 * for a route the file has no call of, the handler it declares apart under the route's name
 * (`declaredHandlers`), which goes into the route of the regenerated file.
 */
function extractRouteInfo(source: Source, names: readonly HandlerName[] = []) {
  const declared = declaredHandlers(source, names).map(
    ({ method, routePath, decl }): RouteInfo => ({
      method,
      routePath,
      middleware: [],
      above: '',
      handler: decl.init,
      source,
      comment: commentsAbove(source, source.program.body.indexOf(decl.statement)),
    }),
  )
  return routesByKey([
    ...declared,
    ...routeCalls(source).map((route) => routeInfoOf(source, route, middlewareKey)),
  ])
}

/**
 * What a route call contributes. `keyOf` tells what the generator writes in front of a handler
 * from the user's middleware.
 */
function routeInfoOf(
  source: Source,
  route: RouteCall,
  keyOf: (source: Source, node: Node) => string | undefined,
): RouteInfo {
  const { method, routePath, handler } = route
  const comment = commentsAboveCall(source.code, route)
  return { method, routePath, ...beforeHandler(source, route, keyOf), handler, source, comment }
}

/** What each route contributes, by `method:path`: the last of those of one route. */
function routesByKey(infos: readonly RouteInfo[]): ReadonlyMap<string, RouteInfo> {
  return new Map(infos.map((info) => [routeKeyOf(info), info]))
}

/** Whether a route holds nothing of the user's: the stub, behind what the generator writes. */
function isUntouched({ middleware, above, handler }: RouteInfo) {
  return isStubHandler(handler) && above === '' && middleware.every(({ key }) => key !== undefined)
}

/**
 * The declaration of the Hono of a generated handler file: one, exported, or none where the file
 * exports its handlers apart. A helper carried into it from another file (`mergeRouteBodies`) has
 * no `export`.
 */
function handlerFileHono(generated: Source) {
  return variableInits(generated).filter(
    ({ statement, init }) =>
      statement.type === 'ExportNamedDeclaration' &&
      (isRouteChain(init) || isCreated(chainOf(init).root)),
  )
}

/**
 * The generated handler file with what the user gave the existing one (`given`): its Hono with
 * all that is theirs on it (`chainEdits`), or, where the generated file declares the handlers
 * apart under the names of their routes (`names`), each with what its route was given: the
 * comments above it, and the middleware in front of it, handed to its `defineHandler`.
 */
function withGiven(generated: Source, given: Given, names: readonly HandlerName[]) {
  const declared = declaredHandlers(generated, names).flatMap(({ method, routePath, decl }) => {
    const route = given.routes.get(routeKeyOf({ method, routePath }))
    if (route === undefined) return []
    const { statement, init } = decl
    const front = `${ownText(route.middleware)}${route.above}`
    const handler = mergeHandler(generated, init, route, front)
    const comment = route.comment === undefined ? '' : withCommentAbove(route.comment, '')
    return [
      [init.start, init.end, handler] as const,
      [statement.start, statement.start, comment] as const,
    ]
  })
  const inits = handlerFileHono(generated).map((decl) => decl.init)
  return applyRangeOps(generated.code, [
    ...declared,
    ...chainEdits(generated, inits, given, keyOfLink),
  ])
}

/**
 * Merges generated handler file with existing user-modified version.
 *
 * - Route handler bodies present in existing are preserved; generated metadata
 *   (path, describeRoute call) is taken from generated. A handler given to `defineHandler`
 *   keeps what it is called with, under the generated options (`mergeHandler`).
 * - The middleware in front of a handler stays, where it stood among the validators, and so does
 *   what the user chained on the Hono of the file or has it start from: `.use(auth)`,
 *   `.onError(...)`, a sub-app, `new Hono<Env>()` (`chainEdits`).
 * - A handler the existing file declares apart under the name of its route (`names`), as
 *   the handler files of `split: 'handlers'` (0.13's `layout: 'single'`) export them, goes into
 *   its route the same way, with the comments above it, and its declaration goes
 *   (`generatorStatements`).
 * - Where the generated file declares the handlers apart itself (`split: 'handlers'`), each
 *   takes what the existing file gave its route, declared or written in a route call, and the
 *   comments above it; the Hono of an earlier run goes, and what is chained on it has no place
 *   (`chainedCalls`).
 * - A handler that is still the generator's stub is regenerated.
 * - Non-handler statements in existing (helpers, constants) are preserved with their comments,
 *   except one that declares a name the generated file declares (a schema in a one-file output).
 * - The comments above a declaration the generator writes go back above the regenerated one:
 *   by its route for a handler, by its name for the rest (the Hono of the file, a schema). One
 *   the document no longer has takes its comments with it.
 * - Imports are reconciled: user imports kept, generator-managed imports overwritten. What the
 *   user wrote above them stays at the top of the file.
 * - The comments above a route call in existing are restored above its regenerated call.
 * - An existing file that does not parse is kept as it is: its edit is still in progress.
 */
export function mergeHandlerFile(
  existingCode: string,
  generatedCode: string,
  names: readonly HandlerName[] = [],
) {
  const existingFile = parseSnippet(existingCode)
  if (existingFile.errors.length > 0) return existingCode
  const generatedFile = withTypeChecks(existingFile, generatedCode)

  const generatedNames = declaredNames(generatedFile)
  const generators = generatorStatements(existingFile, names)
  const isReplaced = (statement: Statement) =>
    generators.has(statement) || isRedeclared(statement, generatedNames)
  const honoNames = new Set(handlerFileHono(generatedFile).map((decl) => decl.name))
  const written = routeKeys(generatedFile, names)
  const chains = variableInits(existingFile)
    .filter((decl) => isReplaced(decl.statement))
    .filter((decl) => honoNames.has(decl.name) || hasRouteOf(decl, written))
    .map((decl) => decl.init)
  const given = givenBy(existingFile, chains, names, written)
  const { body } = existingFile.program
  const nonHandlerCode = body.flatMap((statement, index) =>
    statement.type === 'ImportDeclaration' || isReplaced(statement)
      ? []
      : [withComments(existingFile, index)],
  )
  // A handler declared under the name of its route takes its comments by the route instead.
  const routeHandlers = new Set(
    declaredHandlers(existingFile, names).map((handler) => handler.decl.statement),
  )
  const aboveOf = new Map(
    body.flatMap((statement, index) => {
      if (routeHandlers.has(statement) || !isReplaced(statement)) return []
      const comment = commentsAbove(existingFile, index)
      const [name] = statementNames(existingFile, statement)
      return comment === undefined || name === undefined ? [] : [[name, comment] as const]
    }),
  )
  const mergedGenerated = withCommentsAboveNames(
    parseSnippet(withGiven(generatedFile, given, names)),
    aboveOf,
    names,
  )

  const mergedGeneratedFile = parseSnippet(mergedGenerated)
  const generatedImportText = extractImportSection(mergedGeneratedFile)
  const mergedGeneratedBody = mergedGenerated.slice(generatedImportText.length).trimStart()
  const nonHandlerSection = nonHandlerCode.length > 0 ? `${nonHandlerCode.join('\n\n')}\n\n` : ''
  const code = nonHandlerSection + mergedGeneratedBody
  const mergedImports = mergeImports(existingFile, importsFor(mergedGeneratedFile, code), code)
  return `${[withCommentAbove(fileHeader(existingFile), mergedImports), '', code]
    .join('\n')
    .replaceAll(/\n{3,}/gu, '\n\n')
    .trim()}\n`
}

/**
 * `source` with the comments of `aboveOf` above the top-level statement of each name. A handler
 * declared under the name of its route (`names`) has them from `withGiven`, by its route.
 */
function withCommentsAboveNames(
  source: Source,
  aboveOf: ReadonlyMap<string, string>,
  names: readonly HandlerName[],
) {
  const routeHandlers = new Set(declaredHandlers(source, names).map((handler) => handler.decl.name))
  const ops = source.program.body.flatMap((statement) => {
    const [name] = statementNames(source, statement)
    const comment = name === undefined || routeHandlers.has(name) ? undefined : aboveOf.get(name)
    return comment === undefined
      ? []
      : [[statement.start, statement.start, withCommentAbove(comment, '')] as const]
  })
  return applyRangeOps(source.code, ops)
}

/** One call of a method chain: `.get('/pets', ...)`, from the end of what it is called on. */
type Link = { readonly call: CallExpression; readonly start: number; readonly name: string }

/**
 * A method chain taken apart: what it starts from (`new Hono()`) and its calls, in order. It is
 * read through what is around it and around any part of it (`unwrapped`): a type check is no end
 * of the chain, and the handlers behind it are the user's (#232). What is around the start of
 * the chain is in `root`: `(new Hono() as Hono<Env>)`.
 */
function chainOf(node: Node): { readonly root: Node; readonly links: readonly Link[] } {
  // A loop, not recursion: a handler file chains one call per route, and a few thousand of
  // them would overflow the call stack.
  const links: Link[] = []
  const pending = [unwrapped(node)]
  while (pending.length > 0) {
    const current = pending.pop() ?? node
    const call = unwrapped(current)
    if (
      call.type !== 'CallExpression' ||
      call.callee.type !== 'MemberExpression' ||
      call.callee.property.type !== 'Identifier'
    ) {
      return { root: current, links: links.toReversed() }
    }
    links.push({ call, start: call.callee.object.end, name: call.callee.property.name })
    pending.push(call.callee.object)
  }
  return { root: node, links: links.toReversed() }
}

/** Whether a chain starts from a Hono it creates: `new Hono()`, or `new Hono<Env>()`. */
function isCreated(root: Node) {
  return unwrapped(root).type === 'NewExpression'
}

/**
 * The regenerated file with each Hono of it — the one of a handler file, `app`, and the chains
 * of its routes — in what the user put around the one of its name (`unwrapped`), and its start
 * in what they put around that: `(app as Hono<Env>).get(...) satisfies Pick<Hono, 'fetch'>`. A
 * merge starts from it, so that the imports only a type check refers to are kept. What stood
 * around the part of a chain up to one of its calls is not put back: the routes are the
 * document's, in its order.
 */
function withTypeChecks(existing: Source, generatedCode: string) {
  const generated = parseSnippet(generatedCode)
  const existingInits = new Map(variableInits(existing).map((decl) => [decl.name, decl.init]))
  const chains = variableInits(generated).map(({ name, init }) => {
    const { root } = chainOf(init)
    return { name, init, root }
  })
  const created = new Set(chains.filter(({ root }) => isCreated(root)).map(({ name }) => name))
  // The start of a chain is at the start of the chain: what is around the start goes in first,
  // and ends up inside what is around the chain.
  const ops = chains.flatMap(({ name, init, root }) => {
    const isHono = created.has(name) || (root.type === 'Identifier' && created.has(root.name))
    const own = isHono ? existingInits.get(name) : undefined
    if (own === undefined) return []
    return [[chainOf(own).root, root] as const, [own, init] as const].flatMap(([around, node]) => {
      const { start, end } = unwrapped(around)
      return [
        [node.start, node.start, existing.code.slice(around.start, start)] as const,
        [node.end, node.end, existing.code.slice(end, around.end)] as const,
      ]
    })
  })
  return parseSnippet(applyRangeOps(generatedCode, ops))
}

/**
 * A handler written in its route: `defineHandler({...})(handler)`, with `.respondWith(...)`
 * behind it or not, or a bare function.
 */
function isWrittenInRoute(node: Node) {
  return definedHandler(unwrapped(node)) !== undefined || isBareFunction(node)
}

/** `(c) => ...` or `function (c) {...}`: a handler that is handed to no `defineHandler`. */
function isBareFunction(node: Node) {
  const { type } = unwrapped(node)
  return type === 'ArrowFunctionExpression' || type === 'FunctionExpression'
}

/**
 * What the user gave the handler of a route of the inline app: what they made of its
 * declaration, whatever it is, or, in an app written before the handlers were declared apart,
 * the handler written in its route. Nothing for the stub, which is regenerated.
 */
function givenHandler(declared: Node | undefined, route: Node | undefined) {
  if (declared !== undefined && !isStubHandler(declared)) return declared
  return route !== undefined && isWrittenInRoute(route) && !isStubHandler(route) ? route : undefined
}

/**
 * A handler of the user's under the options the document has now (`head`, the generated
 * `defineHandler({...})`, or `defineHandler` for an operation that validates nothing): the
 * `defineHandler` it is built on takes them, with what the user made of it around it kept
 * (`handlerHeadsIn`), and a bare function (`(c) => ...`, of an app generated before
 * `defineHandler`) is handed to it. Anything else — a handler of the user's own module, one
 * built on no `defineHandler` or on several — stays as it is.
 *
 * `front` is what the handler's route had in front of it (`auth, `), for a handler declared
 * apart: only a `defineHandler` takes it there (`defineHandler({...})(auth, handler)`), so that
 * one built on none is handed to the generated one with it.
 */
function withOptions(head: string, source: Source, node: Node, front = '') {
  const text = textOf(source.code, node)
  const handed = `${head}(${front}${text})`
  if (isBareFunction(node)) return handed
  const [own, ...more] = handlerHeadsIn(node)
  if (own === undefined || more.length > 0) return front === '' ? text : handed
  const called = source.code.slice(own.end, node.end).replace('(', () => `(${front}`)
  return `${source.code.slice(node.start, own.start)}${head}${called}`
}

/** The name a route call registers as its handler, when it is one: `.get('/pets', getPetsHandler)`. */
function handlerNameOf(route: { readonly handler: Node }) {
  const value = unwrapped(route.handler)
  return value.type === 'Identifier' ? value.name : undefined
}

/**
 * The handler of a regenerated route (`written`), with what the user gave the existing one: the
 * options of `defineHandler` are the generated ones (none, when the operation validates nothing
 * any more), and the rest the user's (`withOptions`, which also says what `front` is): what it
 * is called with — the middleware and the handler — and what they made of it, `.respondWith(...)`
 * behind it or a function of theirs around it. A handler written bare (`(c) => ...`, of an app
 * generated before `defineHandler`) is handed to the generated `defineHandler`; anything else
 * the user put in its place (a handler of their own module) stays as it is.
 */
function mergeHandler(generated: Source, written: Node, given: RouteInfo, front = '') {
  // The stub is written again. A handler the generated file declares (`getPetsHandler`) is
  // registered by its name: one written in the route is moved to the declaration
  // (`mergeInlineAppFile`). One it imports from a handler file is not: what the user wrote in
  // the route stays there.
  const isRegenerated =
    isStubHandler(given.handler) ||
    (written.type === 'Identifier' &&
      isWrittenInRoute(given.handler) &&
      variableInits(generated).some((decl) => decl.name === written.name))
  const { source, handler } = isRegenerated ? { source: generated, handler: written } : given
  const head = inlineHandler(written)?.head
  if (head === undefined) return textOf(source.code, handler)
  return withOptions(textOf(generated.code, head), source, handler, front)
}

/**
 * What puts all that a route is given into its generated call: the handler, the middleware in
 * front of it, and the comments above the call.
 */
function routeEdits(
  generated: Source,
  { name, middleware, handler }: RouteCall,
  given: RouteInfo | undefined,
) {
  if (given === undefined) return []
  const order = middleware.map((node) => middlewareKey(generated, node))
  const ownAt = placeOwnParts(given.middleware, order)
  const front = `${ownAt(order.length)}${given.above}`
  const dot = generated.code.lastIndexOf('.', name.start)
  const comment = given.comment === undefined ? '' : `\n  ${given.comment.trim()}\n  `
  return [
    [handler.start, handler.end, `${front}${mergeHandler(generated, handler, given)}`] as const,
    ...middleware.map(({ start }, index) => [start, start, ownAt(index)] as const),
    [dot, dot, comment] as const,
  ]
}

// The Hono of a handler file as the generator names it: `petsHandler`, numbered where two files
// would share a name (`userProfilesHandler2`), and bare for a file name with no ASCII letter or
// digit (`Handler`).
const HANDLER_VAR_NAME = /Handler\d*$/u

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
    HANDLER_VAR_NAME.test(mounted.name)
  )
}

/** `.basePath('/api')`, which only `app` has: the config's, or the user's when it has none. */
function isBasePath(link: Link) {
  return link.name === 'basePath'
}

/** The route a call of a chain registers, as `method:path`, or nothing. */
function keyOfLink(link: Link) {
  return toRouteCall(link.call).map(routeKeyOf)[0]
}

/** What the generator writes a call of the chain of an entry for: a route, or a handler file. */
function keyOfEntryLink(link: Link) {
  const [, mounted] = link.call.arguments
  return isHandlerMount(link) && mounted?.type === 'Identifier' ? mounted.name : keyOfLink(link)
}

/**
 * The calls of a chain (`links`) in a row, each by what the generator writes it for (`keyOf`);
 * `written` holds what it writes now. A call it never writes is the user's (`.use(auth)`), and so
 * are two that read as a route and are how a middleware is registered for one method, unless they
 * are the stub:
 *
 * - of two calls for one route the one in front, which a request goes through first
 *   (`.get('/pets', auth).get('/pets', handler)`);
 * - a call for a path with a `*` the document does not have (`.on('GET', '/pets/*', auth)`).
 *
 * A call has the comments above it and the one behind it on its line.
 */
function chainCalls(
  { code }: Source,
  links: readonly Link[],
  keyOf: (link: Link) => string | undefined,
  written: ReadonlySet<string | undefined>,
): readonly Part[] {
  const lastOf = new Map(links.map((link) => [keyOf(link), link]))
  return links.map((link, index) => {
    const key = keyOf(link)
    const isRoute =
      (lastOf.get(key) === link && (written.has(key) || key?.includes('*') !== true)) ||
      toRouteCall(link.call).every((route) => isStubHandler(route.handler))
    const isBehind = links[index - 1]?.call.end === link.start
    const start = isBehind ? lineCommentEnd(code, link.start) : link.start
    const isFollowed = links[index + 1]?.start === link.call.end
    const end = isFollowed ? lineCommentEnd(code, link.call.end) : link.call.end
    const lineBreak = end === link.call.end ? '' : '\n'
    return { key: isRoute ? key : undefined, text: `${code.slice(start, end)}${lineBreak}` }
  })
}

/** What some chains start from, when that is not the `new Hono()` the generator writes. */
function ownRoot(source: Source, chains: readonly Node[]) {
  return chains
    .map((init) => textOf(source.code, chainOf(init).root))
    .find((text) => text !== 'new Hono()')
}

/**
 * What the user gave the Hono of a handler file, held by `chains`, which has the routes of
 * `written` now. What these have for a route is what it is given, also where another Hono of the
 * file has one of the same path: a sub-app of the user's.
 */
function givenBy(
  source: Source,
  chains: readonly Node[],
  names: readonly HandlerName[],
  written: ReadonlySet<string>,
): Given {
  const links = chains.flatMap((init) => chainOf(init).links)
  const routes = links
    .flatMap((link) => toRouteCall(link.call))
    .map((route) => routeInfoOf(source, route, middlewareKey))
  return {
    routes: new Map([...extractRouteInfo(source, names), ...routesByKey(routes)]),
    calls: chainCalls(source, links, keyOfLink, written),
    root: ownRoot(source, chains),
  }
}

/**
 * What puts all that the user gave a Hono (`given`) into the generated chains that hold its
 * routes (`inits`: the one of a handler file, `api`, or the groups of a split app), as edits of
 * the generated code: what the chain starts from (`new Hono<Env>()`), the handler and the
 * middleware of each route (`routeEdits`) with the comments above it, and every call that
 * registers no route of the document's — `.use(...)`, `.onError(...)`, `.notFound(...)` — where
 * `placeOwnParts` has it go. The routes are the generated ones, in their order.
 *
 * The chains are read as one, and so are the existing ones, so that a route finds its handler
 * in whichever chain had it and an app moves between `api` and groups with nothing lost. A call
 * goes to the chain that holds what it stays in front of; one in front of everything is in the
 * first chain and one behind the last in the last, each written once.
 */
function chainEdits(
  generated: Source,
  inits: readonly Node[],
  given: Given,
  keyOf: (link: Link) => string | undefined,
) {
  const { root: own, calls, routes } = given
  const chains = inits.map(chainOf)
  const written = chains
    .flatMap((chain) => chain.links)
    .flatMap((link) => {
      const key = keyOf(link)
      return key === undefined ? [] : [{ key, link }]
    })
  const ownAt = placeOwnParts(
    calls,
    written.map(({ key }) => key),
  )
  const ends = inits.slice(-1).map((init) => unwrapped(init).end)
  return [
    ...(own === undefined ? [] : chains.map(({ root }) => [root.start, root.end, own] as const)),
    ...written.flatMap(({ key, link }, index) => [
      ...toRouteCall(link.call).flatMap((call) => routeEdits(generated, call, routes.get(key))),
      [link.start, link.start, ownAt(index)] as const,
    ]),
    ...ends.map((end) => [end, end, ownAt(written.length)] as const),
  ]
}

/**
 * What puts what the user made of `app` into the generated one: what it starts from
 * (`new Hono<Env>()`, `createApp()`), and what they chained on it, a route of their own included.
 * An `app` that held the routes itself (`hasRoutes`) keeps no more than its `basePath`: the rest
 * of its chain goes where the routes go, to `api`. The `basePath` of the config stands in for the
 * existing one, where that stood, or in front of all; without one, it is the user's.
 */
function appEdits(
  existing: Source,
  existingInit: Node,
  generated: Source,
  generatedInit: Node,
  hasRoutes: boolean,
) {
  const isBased = chainOf(generatedInit).links.some(isBasePath)
  const keyOf = (link: Link) => (isBased && isBasePath(link) ? link.name : undefined)
  const { links } = chainOf(existingInit)
  const calls = chainCalls(existing, hasRoutes ? links.filter(isBasePath) : links, keyOf, new Set())
  const given: Given = {
    routes: new Map(),
    calls: calls.some(({ key }) => key !== undefined)
      ? calls
      : [{ key: 'basePath', text: '' }, ...calls],
    root: ownRoot(existing, [existingInit]),
  }
  return chainEdits(generated, [generatedInit], given, keyOf)
}

/**
 * A definition as the release before the app of `defineHandler` wrote it into this file:
 * `export const getPetsHandler = defineHandler({...})`, which nothing calls any more.
 */
function isFormerDefinition(statement: Statement) {
  const node = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement
  if (node?.type !== 'VariableDeclaration') return false
  return node.declarations.every(
    (decl) =>
      decl.id.type === 'Identifier' &&
      decl.id.name.endsWith('Handler') &&
      decl.init !== null &&
      isDefineHandlerCall(decl.init) &&
      decl.init.arguments.length === 1 &&
      decl.init.arguments[0]?.type === 'ObjectExpression',
  )
}

/** A top-level `const name = init`, exported or not, with the statement that declares it. */
function variableInits(source: Source) {
  return source.program.body.flatMap((statement) => {
    const node = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement
    if (node?.type !== 'VariableDeclaration') return []
    return node.declarations.flatMap((decl) =>
      decl.id.type === 'Identifier' && decl.init !== null
        ? [{ name: decl.id.name, init: decl.init, statement }]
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
  const root = unwrapped(chainOf(declaration.init).root)
  return declaration.name !== 'app' && root.type === 'Identifier' && root.name === 'app'
}

/** The route calls of the chains some declarations start from. */
function routesOf(inits: readonly { readonly init: Node }[]) {
  return inits.flatMap((decl) => chainOf(decl.init).links).flatMap((link) => toRouteCall(link.call))
}

/** Whether a declaration is a chain with one of the routes `keys` holds, as `method:path`. */
function hasRouteOf(declaration: { readonly init: Node }, keys: ReadonlySet<string>) {
  return routesOf([declaration]).some((route) => keys.has(routeKeyOf(route)))
}

// The rest of a line after a statement, when it is a comment (`// the page size`, `/* why */`).
const TRAILING_COMMENT = /^\s*(?:\/\/.*|\/\*(?:[^*]|\*(?!\/))*\*\/)\s*$/u

/** `end`, or the end of the comment behind it when that is all the rest of the line holds. */
function lineCommentEnd(code: string, end: number) {
  const lineEnd = code.indexOf('\n', end)
  const rest = code.slice(end, lineEnd === -1 ? code.length : lineEnd)
  return TRAILING_COMMENT.test(rest) ? end + rest.trimEnd().length : end
}

/**
 * Where the top-level statement at `index` ends, with the comment on its last line
 * (`const limit = 10 // the page size`), which is its own and not the next statement's.
 */
function statementEnd(source: Source, index: number) {
  return lineCommentEnd(source.code, source.program.body[index]?.end ?? 0)
}

/**
 * A top-level statement as the user wrote it: with the comments above it, from the statement
 * before, and the comment on its last line. `from` leaves out the start of the statement: its
 * `export`, for a helper carried into another file.
 */
function withComments(source: Source, index: number, from?: number) {
  const statement = source.program.body[index]
  if (statement === undefined) return ''
  const start = index === 0 ? 0 : statementEnd(source, index - 1)
  const above = source.code.slice(start, statement.start)
  return `${above}${source.code.slice(from ?? statement.start, statementEnd(source, index))}`.trim()
}

/**
 * Merges the regenerated app of `defineHandler` — `app`, the one Hono instance, and `api`, the
 * routes chained on it — with the existing file.
 *
 * - `api` is the generated chain with the user's parts of the existing one (`chainEdits`):
 *   the middleware in front of each handler, and the calls that register no route.
 *   A file whose routes are chained on `app` itself is read the same way.
 * - A handler the generated app declares apart (`const getPetsHandler = defineHandler(...)`)
 *   keeps what the user gave it, under the options the document has now, and the comments
 *   above it. One written in its route by an app generated before is moved to its declaration.
 * - `app` keeps what the user made of it (`appEdits`): its `Env`, the middleware chained on it.
 * - What the generated file declares (the components, `app`, `api`, the default
 *   export) stands in for the existing declaration of that name, under the comments that stood
 *   above it.
 * - Every other statement is the user's and is kept, with the comments above it, in front of
 *   the declaration it stood in front of: `app.use(logger())` between `app` and `api`, where
 *   it is in front of the routes. One behind the last of them stays at the end.
 * - Imports are reconciled as `mergeHandlerFile` does, with what stood above them, and the
 *   comments above a route restored.
 * - An existing file that does not parse is kept as it is: its edit is still in progress.
 */
export function mergeInlineAppFile(existingCode: string, generatedCode: string) {
  const existingFile = parseSnippet(existingCode)
  if (existingFile.errors.length > 0) return existingCode
  const generatedFile = withTypeChecks(existingFile, generatedCode)
  const existing = new Map(variableInits(existingFile).map((decl) => [decl.name, decl]))
  const generated = new Map(variableInits(generatedFile).map((decl) => [decl.name, decl]))
  const existingApp = existing.get('app')
  const generatedApp = generated.get('app')
  // A chain of the user's that registers no route (`const guarded = app.use(auth)`) is theirs.
  const chained = variableInits(existingFile).filter(
    (decl) =>
      isChainedOnApp(decl) &&
      (decl.name === 'api' ||
        chainOf(decl.init).links.some((link) => keyOfLink(link) !== undefined)),
  )
  // A file whose routes are chained on `app` itself has no chain of its own for them.
  const routes = chained.length > 0 || existingApp === undefined ? chained : [existingApp]
  const generatedChains = variableInits(generatedFile).filter(isChainedOnApp)
  // The generator writes no middleware in an entry: what stands in front of a handler is theirs.
  const existingRoutes = routesByKey(
    routesOf(routes).map((route) => routeInfoOf(existingFile, route, () => undefined)),
  )
  const links = routes.flatMap((decl) => chainOf(decl.init).links)
  const routeOps = chainEdits(
    generatedFile,
    generatedChains.map((decl) => decl.init),
    {
      routes: existingRoutes,
      // The `basePath` is `app`'s.
      calls: chainCalls(
        existingFile,
        links.filter((link) => !isBasePath(link)),
        keyOfEntryLink,
        new Set(generatedChains.flatMap((decl) => chainOf(decl.init).links).map(keyOfEntryLink)),
      ),
    },
    keyOfEntryLink,
  )
  const appOps =
    generatedApp === undefined || existingApp === undefined
      ? []
      : appEdits(
          existingFile,
          existingApp.init,
          generatedFile,
          generatedApp.init,
          chained.length === 0,
        )
  // The handlers the generated app declares apart, each by the route that registers it.
  const handlerRoutes = new Map(
    routesOf(generatedChains).flatMap((route) => {
      const name = handlerNameOf(route)
      return name === undefined ? [] : [[name, routeKeyOf(route)] as const]
    }),
  )
  const given = routeOps.map((edit) => edit[2]).join('\n')
  // Whether a route still registers the handler of that name, or what the user has in its place.
  const isRegistered = (name: string, key: string) =>
    !existingRoutes.has(key) || new RegExp(`\\b${name}\\b`, 'u').test(given)
  const handlerOps = [...handlerRoutes].flatMap(([name, key]) => {
    const declared = generated.get(name)
    const written = inlineHandler(declared?.init)
    if (declared === undefined || written === undefined) return []
    // The user registered a handler of their own in its place: the declaration has no use.
    if (!isRegistered(name, key)) {
      return [[declared.statement.start, declared.statement.end, ''] as const]
    }
    const handler = givenHandler(existing.get(name)?.init, existingRoutes.get(key)?.handler)
    if (handler === undefined) return []
    const head = textOf(generatedFile.code, written.head)
    return [
      [declared.init.start, declared.init.end, withOptions(head, existingFile, handler)] as const,
    ]
  })
  // A handler the entry imports but no route registers any more — the user kept one of their
  // own in its place — is not imported.
  const unused = new Set(
    [...handlerRoutes].flatMap(([name, key]) =>
      generated.has(name) || isRegistered(name, key) ? [] : [name],
    ),
  )
  const importOps = importDeclarations(generatedFile).flatMap((decl) => {
    const kept = decl.specifiers.filter((specifier) => !unused.has(specifier.local.name))
    if (kept.length === decl.specifiers.length) return []
    const names = kept.map((specifier) => textOf(generatedFile.code, specifier)).join(', ')
    const from = textOf(generatedFile.code, decl.source)
    const text = kept.length === 0 ? '' : `import { ${names} } from ${from}`
    return [[decl.start, decl.end, text] as const]
  })
  const merged = parseSnippet(
    applyRangeOps(generatedFile.code, [...routeOps, ...appOps, ...handlerOps, ...importOps]),
  )
  // The handler of a route the document no longer has is gone with the route.
  const dropped = new Set(
    [...existingRoutes.values()].flatMap((route) => {
      const name = handlerNameOf(route)
      return name !== undefined &&
        !handlerRoutes.has(name) &&
        definedHandler(existing.get(name)?.init) !== undefined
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
    [...chained.map((decl) => decl.name), 'AppType'].filter((name) => !declared.has(name)),
  )
  const generatedNames = new Set([...declared, ...gone])
  const firstChain = generatedChains[0]?.name
  const { body } = existingFile.program
  // What stood in front of a chain that is gone stays in front of the routes: of the first chain.
  // In an app written before the handlers were declared apart, what stood in front of a chain
  // may be what its handlers are given (a middleware): it goes in front of their declarations.
  const hoisted = ![...handlerRoutes.keys()].some((name) => existing.has(name))
  const chainNames = new Set(generatedChains.map((decl) => decl.name))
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
        : [{ anchor: anchorOf(index), text: withComments(existingFile, index) }],
    ),
    (entry) => entry.anchor,
  )
  const ownAt = (anchor: string | undefined) => (own.get(anchor) ?? []).map((entry) => entry.text)
  // What stood above a declaration the generator writes goes back above the regenerated one, and
  // what stood above a chain that is gone above the first chain, where its routes went. Above
  // one the document no longer has (a handler, `AppType`), it goes with it.
  const goneChains = new Set(chained.map((decl) => decl.name).filter((name) => gone.has(name)))
  const aboveOf = Map.groupBy(
    body.flatMap((statement, index) => {
      if (
        statement.type !== 'ExportDefaultDeclaration' &&
        !isRedeclared(statement, replaced) &&
        !isFormerDefinition(statement)
      ) {
        return []
      }
      const comment = commentsAbove(existingFile, index)
      const [name] = statementNames(existingFile, statement)
      if (comment === undefined || name === undefined) return []
      return [{ name: goneChains.has(name) ? (firstChain ?? name) : name, comment }]
    }),
    (entry) => entry.name,
  )
  const placed = new Set<string | undefined>()
  const code = [
    ...merged.program.body.flatMap((statement, index) => {
      if (statement.type === 'ImportDeclaration') return []
      const names = statementNames(merged, statement)
      const anchors = names.filter((name) => !placed.has(name))
      for (const name of anchors) placed.add(name)
      const comments = names.flatMap((name) => aboveOf.get(name) ?? [])
      const text = comments.reduceRight(
        (below, entry) => withCommentAbove(entry.comment, below),
        withComments(merged, index),
      )
      return [...anchors.flatMap(ownAt), text]
    }),
    // What stood in front of a declaration the file no longer has, and what stood behind all.
    ...[...own.keys()].filter((anchor) => !placed.has(anchor)).flatMap(ownAt),
  ].join('\n\n')
  // An import of a name the file declares now is what the declaration stands in for: the
  // handlers the entry of `layout: 'single'` imported from its handler files.
  const imports = mergeImports(
    withoutImportsOf(existingFile, new Set(mergedNames)),
    importsFor(merged, code),
    code,
  )
  return `${[withCommentAbove(fileHeader(existingFile), imports), '', code]
    .join('\n')
    .replaceAll(/\n{3,}/gu, '\n\n')
    .trim()}\n`
}

/**
 * The imports of a merged file without `Hono`, when the user has its Hono start from something
 * else (`createApp()`) and nothing in `code` refers to it.
 */
function importsFor(merged: Source, code: string) {
  const isUsed = identifierNames(code).has('Hono')
  return extractImportSection(isUsed ? merged : withoutImportsOf(merged, new Set(['Hono'])))
}

/**
 * The file without the names its imports bring in that `declared` holds, each import keeping
 * its other names; an import left with none goes. A name imported beside its declaration would
 * be bound twice.
 */
function withoutImportsOf(source: Source, declared: ReadonlySet<string>) {
  const ops = importDeclarations(source).flatMap((decl) => {
    const kept = decl.specifiers.filter((specifier) => !declared.has(specifier.local.name))
    if (kept.length === decl.specifiers.length) return []
    const named = kept.filter((specifier) => specifier.type === 'ImportSpecifier')
    const clause = [
      ...kept
        .filter((specifier) => specifier.type !== 'ImportSpecifier')
        .map((specifier) => textOf(source.code, specifier)),
      ...(named.length > 0
        ? [`{ ${named.map((specifier) => textOf(source.code, specifier)).join(', ')} }`]
        : []),
    ].join(', ')
    const kind = decl.importKind === 'type' ? 'type ' : ''
    const from = source.code.slice(decl.source.start, decl.end)
    const text = kept.length === 0 ? '' : `import ${kind}${clause} from ${from}`
    return [[decl.start, decl.end, text] as const]
  })
  return ops.length === 0 ? source : parseSnippet(applyRangeOps(source.code, ops))
}

/** A route as the merge knows it: `method:path`. */
function routeKeyOf(call: { readonly method: string; readonly routePath: string }) {
  return `${call.method}:${call.routePath}`
}

/**
 * The name an app entry registers the handler of each route by, `.get('/pets', getPetsHandler)`,
 * in `api`, a group or a chain on `app`: the names an earlier run gave the handlers, which the
 * handler files and the entry declare them under. Nothing for a route registered by what is no
 * name, nor for a file that does not parse.
 */
export function registeredHandlers(code: string): readonly HandlerName[] {
  const source = parseSnippet(code)
  if (source.errors.length > 0) return []
  return routeCalls(source).flatMap((route) => {
    const name = handlerNameOf(route)
    return name === undefined ? [] : [{ method: route.method, path: route.routePath, name }]
  })
}

/**
 * The routes a handler file holds a handler of, as `method:path`: the routes it calls, and those
 * whose handler it declares apart under the name of the route (`names`). `undefined` for a file
 * that does not parse.
 */
export function handlerRouteKeys(
  code: string,
  names: readonly HandlerName[] = [],
): ReadonlySet<string> | undefined {
  const source = parseSnippet(code)
  return source.errors.length > 0 ? undefined : routeKeys(source, names)
}

/** The routes of `handlerRouteKeys`, of a file that is parsed. */
function routeKeys(source: Source, names: readonly HandlerName[]): ReadonlySet<string> {
  return new Set([...routeCalls(source), ...declaredHandlers(source, names)].map(routeKeyOf))
}

/**
 * The name of each route of the document (`names`) whose handler a file holds with code of the
 * user's: declared apart under that name, as the app of `defineHandler` without `split`
 * declares it (`const getPetsHandler = defineHandler({...})(handler)`), or written in its route,
 * and not the stub. One registered by a name it imports is held elsewhere. Nothing for a file
 * that does not parse, which the merge keeps as it is.
 */
export function writtenHandlers(code: string, names: readonly HandlerName[]) {
  const source = parseSnippet(code)
  if (source.errors.length > 0) return []
  const declared = declaredHandlers(source, names)
    .filter((handler) => !isStubHandler(handler.decl.init))
    .map(routeKeyOf)
  const written = routeCalls(source)
    .filter(({ handler }) => isWrittenInRoute(handler) && !isStubHandler(handler))
    .map(routeKeyOf)
  const held = new Set([...declared, ...written])
  return names
    .filter(({ method, path }) => held.has(routeKeyOf({ method, routePath: path })))
    .map((handler) => handler.name)
}

/**
 * What the user has on the Hono of a handler file beside the routes of the document (`names`),
 * as they call it: `.use(...)`, `.onError(...)`, or `createApp()` for what the Hono starts from.
 * It runs for the routes, and a handler file that exports its handlers apart
 * (`split: 'handlers'`) has no Hono for it. Nothing for a file that does not parse, which the
 * merge keeps as it is.
 */
export function chainedCalls(code: string, names: readonly HandlerName[]): readonly string[] {
  const source = parseSnippet(code)
  if (source.errors.length > 0) return []
  const written = new Set(names.map(({ method, path }) => routeKeyOf({ method, routePath: path })))
  return variableInits(source)
    .filter(({ name, init }) => HANDLER_VAR_NAME.test(name) && isRouteChain(init))
    .flatMap(({ init }) => {
      const { root, links } = chainOf(init)
      const parts = chainCalls(source, links, keyOfLink, written)
      const own = links.filter((_link, index) => parts[index]?.key === undefined)
      const start = isCreated(root) ? [] : [textOf(source.code, root)]
      return [start, own.map((link) => `.${link.name}(...)`)].flat()
    })
}

/** The names a top-level statement declares, and where it starts without its `export`. */
function declarationOf(source: Source, statement: Statement) {
  const node = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement
  if (node === null) return undefined
  const names =
    node.type === 'VariableDeclaration'
      ? node.declarations.flatMap((decl) => (decl.id.type === 'Identifier' ? [decl.id.name] : []))
      : (node.type === 'FunctionDeclaration' ||
            node.type === 'ClassDeclaration' ||
            node.type === 'TSTypeAliasDeclaration' ||
            node.type === 'TSInterfaceDeclaration') &&
          node.id !== null
        ? [node.id.name]
        : []
  return names.length > 0 ? { names, start: node.start } : undefined
}

/** Every name the top-level statements of a file declare, functions and classes included. */
function topLevelNames(source: Source) {
  return source.program.body.flatMap((statement) => declarationOf(source, statement)?.names ?? [])
}

/** Every identifier name in `code`. */
function identifierNames(code: string) {
  return new Set(identifiersIn(parseSource(code).program))
}

/**
 * The top-level declarations of a handler file that are not the generator's
 * (`generatorStatements`), which are the user's helpers, each with its comments, or `undefined`
 * when it holds a statement that declares nothing (`app.use(...)`), which cannot be carried
 * anywhere.
 */
function helperDeclarations(source: Source, names: readonly HandlerName[]) {
  const generators = generatorStatements(source, names)
  const declarations = source.program.body.flatMap((statement, index) => {
    if (statement.type === 'ImportDeclaration' || generators.has(statement)) return []
    const declaration = declarationOf(source, statement)
    // With the comments the user wrote above it, and without its `export`.
    return [
      declaration === undefined
        ? undefined
        : { names: declaration.names, text: withComments(source, index, declaration.start) },
    ]
  })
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
    more.flatMap((index) => helpers[index]?.text ?? []).join(';\n'),
    new Set([...chosen, ...more]),
  )
}

/**
 * Carries into `generatedCode` the handlers `existingCode` holds of the routes it generates,
 * with the middleware in front of them and what is chained on the Hono they are on, the imports
 * and the top-level helpers these refer to, and the imports that bind no name
 * (`withUserImports`) — a helper without its `export`, so that two files never export one name,
 * and only when neither `generatedCode` nor `ownCode` (the file it is merged into next, when
 * there is one) declares its name already. For routes that moved from another handler file, as
 * the files written before kebab case do. A route `ownCode` has something of the user's for is
 * not carried: it moved in an earlier run, or is the route of that file. A handler declared
 * apart under the name of its route (`names`) is carried as `mergeHandlerFile` carries it.
 */
export function mergeRouteBodies(
  existingCode: string,
  generatedCode: string,
  ownCode: string | undefined,
  names: readonly HandlerName[] = [],
) {
  const existingFile = parseSnippet(existingCode)
  if (existingFile.errors.length > 0) return generatedCode
  const generatedFile = parseSnippet(generatedCode)
  const keys = routeKeys(generatedFile, names)
  const ownFiles = ownCode === undefined ? [] : [parseSnippet(ownCode)]
  const held = new Map(ownFiles.flatMap((file) => [...extractRouteInfo(file, names)]))
  const isMoved = (key: string, route: RouteInfo) => {
    const own = held.get(key)
    return keys.has(key) && (own === undefined || (isUntouched(own) && !isUntouched(route)))
  }
  const generators = generatorStatements(existingFile, names)
  const chains = variableInits(existingFile)
    .filter((decl) => generators.has(decl.statement) && hasRouteOf(decl, keys))
    .map((decl) => decl.init)
  const found = givenBy(existingFile, chains, names, keys)
  const routes = new Map([...found.routes].filter(([key, route]) => isMoved(key, route)))
  if (routes.size === 0) return generatedCode
  // What is chained on their Hono goes in front of those that moved, behind the other routes of the
  // file they are in now, which it was not in front of.
  const others = [...keys].filter((key) => !routes.has(key)).map((key) => ({ key, text: '' }))
  const given = { ...found, routes, calls: [...others, ...found.calls] }
  const merged = withGiven(generatedFile, given, names)
  const declared = new Set([generatedFile, ...ownFiles].flatMap(topLevelNames))
  const helpers = (helperDeclarations(existingFile, names) ?? []).filter((helper) =>
    helper.names.every((name) => !declared.has(name)),
  )
  const moved = codeOf(given)
  const chosen = referencedHelpers(helpers, moved)
  const carried = helpers.filter((_helper, index) => chosen.has(index)).map((helper) => helper.text)
  const importText = extractImportSection(parseSnippet(merged))
  const uses = [...carried, moved].join(';\n')
  const used = identifierNames(uses)
  const unused = importDeclarations(existingFile)
    .flatMap((decl) => decl.specifiers.map((specifier) => specifier.local.name))
    .filter((name) => !used.has(name))
  const imports = mergeImports(withoutImportsOf(existingFile, new Set(unused)), importText, uses)
  const body = merged.slice(importText.length).trimStart()
  return [imports, ...carried, body].join('\n\n').replaceAll(/\n{3,}/gu, '\n\n')
}

/** What the user gave a Hono, as statements of a module: for the names it refers to. */
function codeOf({ routes, calls, root }: Given) {
  const handlers = [...routes.values()].map(
    ({ middleware, source, handler }) =>
      `void [${ownText(middleware)}${textOf(source.code, handler)}]`,
  )
  return [...handlers, `void (${root ?? 0})${ownText(calls)}`].join(';\n')
}

/**
 * Whether nothing of `existingCode` is lost once it is deleted: it parses, and each of its
 * helpers is declared in one of `codes`, and each module it imports for its side effects
 * imported in one (carried there with the handlers that use them). `names` are those a handler
 * is declared apart under, as `mergeRouteBodies` takes them.
 */
export function isCarriedWhole(
  existingCode: string,
  codes: readonly string[],
  names: readonly HandlerName[] = [],
) {
  const existingFile = parseSnippet(existingCode)
  if (existingFile.errors.length > 0) return false
  const helpers = helperDeclarations(existingFile, names)
  if (helpers === undefined) return false
  const files = codes.map(parseSnippet)
  const declared = new Set(files.flatMap(topLevelNames))
  const imported = new Set(files.flatMap(importDeclarations).map((decl) => decl.source.value))
  return (
    helpers.every((helper) => helper.names.every((name) => declared.has(name))) &&
    importDeclarations(existingFile).every(
      (decl) => decl.specifiers.length > 0 || imported.has(decl.source.value),
    )
  )
}

// `export type AppType = typeof api`: the type of the whole app, which the generator once wrote
// below `api`. The client is typed by `api` itself now, so an entry that has the line loses it.
const APP_TYPE = /^export\s+type\s+AppType\s*=\s*typeof\s+api\s*;?[^\S\n]*\n?/mu

export function mergeAppFile(existingCode: string, generatedCode: string) {
  const existingFile = parseSnippet(existingCode)
  if (existingFile.errors.length > 0) return existingCode
  const generatedFile = withTypeChecks(existingFile, generatedCode)
  const existingRoutes = routeExports(existingFile)
  const generatedRoutes = routeExports(generatedFile)
  const [existingFirst, generatedFirst] = [existingRoutes[0], generatedRoutes[0]]
  const [existingLast, generatedLast] = [existingRoutes.at(-1), generatedRoutes.at(-1)]
  if (
    existingFirst === undefined ||
    existingLast === undefined ||
    generatedFirst === undefined ||
    generatedLast === undefined
  ) {
    return generatedCode
  }
  const generatedImportText = extractImportSection(generatedFile)
  const beforeRoutes = withoutImports(existingFile, 0, existingFirst.start).replace(APP_TYPE, '')
  const routes = generatedFile.code.slice(generatedFirst.start, generatedLast.end)
  const afterRoutes = withoutImports(existingFile, existingLast.end, existingCode.length).replace(
    APP_TYPE,
    '',
  )
  const mergedImports = mergeAppImports(
    existingFile,
    generatedImportText,
    beforeRoutes + routes + afterRoutes,
  )
  return `${[
    withCommentAbove(fileHeader(existingFile), mergedImports.trimEnd()),
    '\n',
    beforeRoutes,
    routes,
    afterRoutes,
  ]
    .join('')
    .replaceAll(/\n{3,}/gu, '\n\n')
    .trim()}\n`
}

/**
 * A group of a split app, as the generator writes it: handler files mounted on `app`
 * (`export const users = app.route('/', usersHandler)`), and nothing else in the chain.
 */
function isMountGroup(init: Node) {
  const { root, links } = chainOf(init)
  return unwrapped(root).type === 'Identifier' && links.length > 0 && links.every(isHandlerMount)
}

/**
 * The exports the generator owns: `api`, the whole app, or the groups of a split one. The
 * span from the first to the last is what a regeneration replaces, so switching `split` on or
 * off swaps one form for the other; any other export of the user's is kept.
 */
function routeExports(source: Source) {
  const owned = new Set(
    variableInits(source)
      .filter((decl) => decl.name === 'api' || isMountGroup(decl.init))
      .map((decl) => decl.statement),
  )
  return source.program.body.filter(
    (statement) => statement.type === 'ExportNamedDeclaration' && owned.has(statement),
  )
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
  return withUserImports(existingFile, generatedImports, (decl) => {
    const spec = decl.source.value
    if (spec === 'hono' || generatedSpecifiers.has(spec)) return undefined
    // The handlers imported from where they were before `output` moved.
    const named = decl.specifiers.map(importedName).filter((name) => name !== undefined)
    if (named.length > 0 && named.every((name) => generatedNamedImports.has(name))) return undefined
    return !spec.startsWith('.') || isReferenced(decl, body)
      ? textOf(existingFile.code, decl)
      : undefined
  })
}

/**
 * The generated imports with the user's. `keep` answers what stays of one that binds a name,
 * which goes behind the generated ones, or nothing. One that binds none
 * (`import './register-hooks'`) is there for what its module does as it loads, so that no use
 * of a name tells whether it is still needed: it stays (#233), unless a generated import loads
 * the module anyway, and in front of the generated imports it was in front of, whose modules
 * may count on it (`import './instrument'` above the handlers).
 */
function withUserImports(
  existingFile: Source,
  generatedImports: string,
  keep: (decl: ImportDeclaration) => string | undefined,
) {
  const generated = importDeclarations(parseSnippet(generatedImports))
  // An `import type` loads nothing.
  const loaded = new Set(
    generated.filter((decl) => decl.importKind !== 'type').map((decl) => decl.source.value),
  )
  const existing = importDeclarations(existingFile)
  const kept = existing.flatMap((decl, index) => {
    if (decl.specifiers.length > 0) {
      const text = keep(decl)
      return text === undefined ? [] : [{ at: generatedImports.length, text }]
    }
    if (loaded.has(decl.source.value)) return []
    const behind = new Set(existing.slice(index + 1).map((other) => other.source.value))
    const next = generated.find((other) => behind.has(other.source.value))
    return [{ at: next?.start ?? generatedImports.length, text: textOf(existingFile.code, decl) }]
  })
  return applyRangeOps(
    generatedImports,
    [...Map.groupBy(kept, ({ at }) => at)].map(
      ([at, entries]) => [at, at, entries.map(({ text }) => `${text}\n`).join('')] as const,
    ),
  )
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
  const generatedSpecifiers = new Set(generatedDecls.map((decl) => decl.source.value))
  const generatedNamedImports = new Set(
    generatedDecls.flatMap((decl) =>
      decl.specifiers.map(importedName).filter((name) => name !== undefined),
    ),
  )
  const generatedTypeSources = new Set(
    generatedDecls.filter((decl) => decl.importKind === 'type').map((decl) => decl.source.value),
  )
  const generatedLocals = new Set(
    generatedDecls.flatMap((decl) => decl.specifiers.map((specifier) => specifier.local.name)),
  )
  return withUserImports(existingFile, generatedImports, (decl) => {
    // The generator hardly writes `import type`, so a type-only import is the user's even
    // when it names a module the generator imports from (`import type { Pet } from
    // '../components'` beside the generated `import { PetSchema } from '../components'`).
    const spec = decl.source.value
    const named = decl.specifiers.map(importedName).filter((name) => name !== undefined)
    // Except one it does write.
    if (decl.importKind === 'type') {
      return generatedTypeSources.has(spec) &&
        named.every((name) => generatedNamedImports.has(name))
        ? undefined
        : textOf(existingFile.code, decl)
    }
    // A namespace or default import the generated file no longer has, which the user's code
    // still reads (`import * as z from 'zod'` beside a handler kept in its route).
    if (
      named.length === 0 &&
      decl.specifiers.every((specifier) => !generatedLocals.has(specifier.local.name)) &&
      isReferenced(decl, body)
    ) {
      return textOf(existingFile.code, decl)
    }
    if (
      HANDLER_IMPORT_SOURCES.has(spec) ||
      generatedSpecifiers.has(spec) ||
      (named.length > 0 && named.every((name) => generatedNamedImports.has(name)))
    ) {
      return userSpecifiers(existingFile, decl, generatedNamedImports, body)
    }
    // A relative value import is the generator's when nothing refers to it any more: one
    // of a component module that moved, or of a component the document dropped. One the
    // user's code still uses (`import { db } from '../db'`) is the user's.
    return !spec.startsWith('.') || isReferenced(decl, body)
      ? textOf(existingFile.code, decl)
      : undefined
  })
}

/**
 * A specifier as the module it names, so that one module written two ways is one:
 * `./client.ts` is `./client`, `./lib/index.ts` is `./lib`. One without an extension is
 * answered as it is, as hono-takibi reads it.
 */
function canonicalSpecifier(specifier: string) {
  const bare = specifier.replace(/\.(?:ts|js|mts|mjs|cts|cjs)$/u, '')
  if (bare === specifier) return specifier
  if (bare === './index') return '.'
  if (bare === '../index') return '..'
  return bare.replace(/\/index$/u, '')
}

/** What a module re-exports: `export * from './client'`, `export { a } from './a'`. */
function reexports(source: Source) {
  return source.program.body.flatMap((statement) =>
    (statement.type === 'ExportAllDeclaration' || statement.type === 'ExportNamedDeclaration') &&
    statement.source !== null
      ? [
          {
            module: canonicalSpecifier(statement.source.value),
            text: textOf(source.code, statement),
          },
        ]
      : [],
  )
}

/**
 * The barrel beside the client (`index.ts`) with what `generatedCode` re-exports — the client,
 * `export * from './client'` — as hono-takibi merges it: every export the barrel has stays, as
 * it may re-export modules of the user's, and a module it re-exports already, however it is
 * written (`./client.ts`), is not re-exported twice. A file that does not parse is kept as it is.
 */
export function mergeBarrelFile(existingCode: string, generatedCode: string) {
  const existingFile = parseSnippet(existingCode)
  if (existingFile.errors.length > 0) return existingCode
  const exported = new Set(reexports(existingFile).map((reexport) => reexport.module))
  const missing = reexports(parseSnippet(generatedCode))
    .filter((reexport) => !exported.has(reexport.module))
    .map((reexport) => reexport.text)
  if (missing.length === 0) return existingCode
  const base = existingCode.trimEnd()
  return `${base === '' ? '' : `${base}\n`}${missing.join('\n')}\n`
}
