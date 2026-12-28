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

/** What a route call in the existing file contributes to the regenerated one. */
type RouteInfo = {
  readonly method: string
  readonly routePath: string
  /** The handler, the call's last argument, as written. */
  readonly body: string
  /** The handler as a node of `source`, the file it is in. */
  readonly last: Node | undefined
  readonly source: Source
  /**
   * The comments the user wrote above the handler: above its declaration, with the line breaks
   * between them and it, or above its call in a chain.
   */
  readonly comment: string | undefined
  /** The handler is still the stub the generator wrote: nothing of the user's in it. */
  readonly stub: boolean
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
  readonly args: readonly Node[]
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
  const { callee } = call
  if (callee.type !== 'MemberExpression' || callee.property.type !== 'Identifier') return []
  const name = callee.property
  const from = callee.object.end
  const args = call.arguments
  if (name.name === 'on') {
    const [methodArg, pathArg] = args
    if (args.length < 3 || !isStringLiteral(methodArg) || !isStringLiteral(pathArg)) return []
    return [{ name, from, method: methodArg.value.toLowerCase(), routePath: pathArg.value, args }]
  }
  const [pathArg] = args
  if (!CHAIN_METHODS.has(name.name) || args.length < 2 || !isStringLiteral(pathArg)) return []
  return [{ name, from, method: name.name, routePath: pathArg.value, args }]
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
 * Every route call of the file: the calls of the chains its top-level statements start from,
 * each chain outermost first. A call inside a handler or a helper registers no route, however
 * it is spelled (`axios.get('/pets', { timeout: 1000 })`).
 */
function routeCalls(source: Source): readonly RouteCall[] {
  return topLevelExpressions(source).flatMap((expression) =>
    chainOf(expression)
      .links.toReversed()
      .flatMap((link) => toRouteCall(link.call)),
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
 * user keeps refers to them — the middleware and handlers of the routes, a handler declared
 * under the name of its route, or another statement of the file. A declaration dropped while a
 * route still names it would leave the name unbound.
 */
function generatorStatements(source: Source, names: readonly HandlerName[]) {
  const routeHandlerNames = new Set(names.map((handler) => handler.name))
  const { body } = source.program
  const candidates = new Set(
    body.filter((statement) => isGeneratorDeclaration(statement, routeHandlerNames)),
  )
  const kept: readonly Node[] = [
    ...routeCalls(source).flatMap((route) => route.args),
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
  const result = new Map<string, RouteInfo>()
  for (const { method, routePath, decl } of declaredHandlers(source, names)) {
    result.set(routeKeyOf({ method, routePath }), {
      method,
      routePath,
      body: textOf(source.code, decl.init),
      last: decl.init,
      source,
      comment: commentsAbove(source, source.program.body.indexOf(decl.statement)),
      stub: isStubHandler(decl.init),
    })
  }
  for (const route of routeCalls(source)) {
    const { args, method, routePath } = route
    const last = args.at(-1)
    result.set(`${method}:${routePath}`, {
      method,
      routePath,
      body: last !== undefined ? textOf(source.code, last) : '',
      last,
      source,
      comment: commentsAboveCall(source.code, route),
      stub: last === undefined || isStubHandler(last),
    })
  }
  return result
}

/**
 * The generated file with what the existing one gave each route (`existingRoutes`): the handler
 * of each route call, and of each handler the generated file declares apart under the name of
 * its route (`names`), which also takes the comments that stood above the existing one.
 */
function replaceRouteParts(
  generated: Source,
  existingRoutes: ReadonlyMap<string, RouteInfo>,
  names: readonly HandlerName[] = [],
) {
  const seenPositions = new Set<number>()
  const ops: (readonly [start: number, end: number, text: string])[] = []
  for (const { method, routePath, decl } of declaredHandlers(generated, names)) {
    const existing = existingRoutes.get(routeKeyOf({ method, routePath }))
    if (existing === undefined) continue
    if (existing.comment !== undefined) {
      ops.push([decl.statement.start, decl.statement.start, withCommentAbove(existing.comment, '')])
    }
    if (existing.stub) continue
    const kept =
      existing.last === undefined
        ? existing.body
        : mergeHandler(generated, decl.init, existing.source, existing.last)
    ops.push([decl.init.start, decl.init.end, kept])
  }
  for (const { args, name, method, routePath } of routeCalls(generated)) {
    if (seenPositions.has(name.start)) continue
    seenPositions.add(name.start)
    const existing = existingRoutes.get(`${method}:${routePath}`)
    if (existing === undefined || existing.stub) continue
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
 * - A handler the existing file declares apart under the name of its route (`names`), as
 *   the handler files of `split: 'handlers'` (0.13's `layout: 'single'`) export them, goes into
 *   its route the same way, with the comments above it, and its declaration goes
 *   (`generatorStatements`).
 * - Where the generated file declares the handlers apart itself (`split: 'handlers'`), each
 *   takes what the existing file gave its route, declared or written in a route call, and the
 *   comments above it; the Hono of an earlier run goes.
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
  const existingRoutes = extractRouteInfo(existingFile, names)
  const generatedFile = withTypeChecks(existingFile, generatedCode)

  const existingBodyFile = parseSnippet(withoutImports(existingFile, 0, existingCode.length))
  const generatedNames = declaredNames(generatedFile)
  const generators = generatorStatements(existingBodyFile, names)
  const nonHandlerCode = existingBodyFile.program.body.flatMap((s, index) =>
    generators.has(s) || isRedeclared(s, generatedNames)
      ? []
      : [withComments(existingBodyFile, index)],
  )
  // A handler declared under the name of its route takes its comments by the route instead.
  const routeHandlers = new Set(
    declaredHandlers(existingBodyFile, names).map((handler) => handler.decl.statement),
  )
  const aboveOf = new Map(
    existingBodyFile.program.body.flatMap((statement, index) => {
      if (routeHandlers.has(statement)) return []
      if (!generators.has(statement) && !isRedeclared(statement, generatedNames)) return []
      const comment = commentsAbove(existingBodyFile, index)
      const [name] = statementNames(existingBodyFile, statement)
      return comment === undefined || name === undefined ? [] : [[name, comment] as const]
    }),
  )
  const mergedGenerated = withCommentsAboveNames(
    parseSnippet(replaceRouteParts(generatedFile, existingRoutes, names)),
    aboveOf,
    names,
  )

  const mergedGeneratedFile = parseSnippet(mergedGenerated)
  const generatedImportText = extractImportSection(mergedGeneratedFile)
  const mergedGeneratedBody = mergedGenerated.slice(generatedImportText.length).trimStart()
  const nonHandlerSection = nonHandlerCode.length > 0 ? `${nonHandlerCode.join('\n\n')}\n\n` : ''
  const mergedImports = mergeImports(
    existingFile,
    generatedImportText,
    nonHandlerSection + mergedGeneratedBody,
  )
  const assembled = `${[
    withCommentAbove(fileHeader(existingFile), mergedImports),
    '',
    nonHandlerSection + mergedGeneratedBody,
  ]
    .join('\n')
    .replaceAll(/\n{3,}/gu, '\n\n')
    .trim()}\n`
  return restoreRouteComments(assembled, existingRoutes)
}

/**
 * `source` with the comments of `aboveOf` above the top-level statement of each name. A handler
 * declared under the name of its route (`names`) has them from `replaceRouteParts`, by its route.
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

/** Where a chain is written again: inside what is around it. */
function chainRange(node: Node) {
  const { start, end } = unwrapped(node)
  return [start, end] as const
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
 */
function withOptions(head: string, source: Source, node: Node) {
  const text = textOf(source.code, node)
  if (isBareFunction(node)) return `${head}(${text})`
  const [own, ...more] = handlerHeadsIn(node)
  if (own === undefined || more.length > 0) return text
  return `${source.code.slice(node.start, own.start)}${head}${source.code.slice(own.end, node.end)}`
}

/** The name a route call registers as its handler, when it is one: `.get('/pets', getPetsHandler)`. */
function handlerNameOf(route: RouteCall) {
  const last = route.args.at(-1)
  const value = last === undefined ? undefined : unwrapped(last)
  return value?.type === 'Identifier' ? value.name : undefined
}

/**
 * The handler of a regenerated route, with what the user gave the existing one: the options of
 * `defineHandler` are the generated ones (none, when the operation validates nothing any more),
 * and the rest the user's (`withOptions`): what it is called with — the middleware and the
 * handler — and what they made of it, `.respondWith(...)` behind it or a function of theirs
 * around it. A handler written bare (`(c) => ...`, of an app generated before `defineHandler`)
 * is handed to the generated `defineHandler`; anything else the user put in its place (a
 * handler of their own module) stays as it is.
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
    variableInits(generated).some((decl) => decl.name === generatedLast.name)
  ) {
    return textOf(generated.code, generatedLast)
  }
  return written === undefined
    ? kept
    : withOptions(textOf(generated.code, written.head), existing, existingLast)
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
      keepsRoot && existingRoot !== undefined && isCreated(existingRoot)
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
  const root = isCreated(from.root)
    ? textOf(existing.code, from.root)
    : textOf(generated.code, to.root)
  const based = to.links.some((link) => link.name === 'basePath')
  const basePath = from.links.find((link) => link.name === 'basePath')
  const own =
    based || basePath === undefined ? '' : existing.code.slice(basePath.start, basePath.call.end)
  return `${root}${own}${generated.code.slice(to.root.end, unwrapped(generatedInit).end)}`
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

// The rest of a line after a statement, when it is a comment (`// the page size`, `/* why */`).
const TRAILING_COMMENT = /^\s*(?:\/\/.*|\/\*(?:[^*]|\*(?!\/))*\*\/)\s*$/u

/**
 * Where the top-level statement at `index` ends, with the comment on its last line
 * (`const limit = 10 // the page size`), which is its own and not the next statement's.
 */
function statementEnd(source: Source, index: number) {
  const end = source.program.body[index]?.end ?? 0
  const lineEnd = source.code.indexOf('\n', end)
  const rest = source.code.slice(end, lineEnd === -1 ? source.code.length : lineEnd)
  return TRAILING_COMMENT.test(rest) ? end + rest.trimEnd().length : end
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
 * - `api` is the generated chain with the user's parts of the existing one (`mergeChain`):
 *   the middleware in front of each handler, and the calls that register no route.
 *   A file whose routes are chained on `app` itself is read the same way.
 * - A handler the generated app declares apart (`const getPetsHandler = defineHandler(...)`)
 *   keeps what the user gave it, under the options the document has now, and the comments
 *   above it. One written in its route by an app generated before is moved to its declaration.
 * - `app` keeps what the user made of it: its `Env`, the middleware chained on it.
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
  const chains =
    routes.length === 0
      ? []
      : mergeChains(
          existingFile,
          routes.map((decl) => decl.init),
          generatedFile,
          generatedChains.map((decl) => decl.init),
          false,
        )
  const ops = [
    ...generatedChains.flatMap((decl, index) => {
      const text = chains[index]
      return text === undefined ? [] : [[...chainRange(decl.init), text] as const]
    }),
    ...(generatedApp === undefined || existingApp === undefined
      ? []
      : [
          [
            ...chainRange(generatedApp.init),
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
    const given = givenHandler(existing.get(name)?.init, existingRoutes.get(key)?.args.at(-1))
    if (given === undefined) return []
    const head = textOf(generatedFile.code, written.head)
    return [
      [declared.init.start, declared.init.end, withOptions(head, existingFile, given)] as const,
    ]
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
    const names = kept.map((specifier) => textOf(generatedFile.code, specifier)).join(', ')
    const from = textOf(generatedFile.code, decl.source)
    const text = kept.length === 0 ? '' : `import { ${names} } from ${from}`
    return [[decl.start, decl.end, text] as const]
  })
  const merged = parseSnippet(
    applyRangeOps(generatedFile.code, [...ops, ...handlerOps, ...importOps]),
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
    extractImportSection(merged),
    code,
  )
  const assembled = `${[withCommentAbove(fileHeader(existingFile), imports), '', code]
    .join('\n')
    .replaceAll(/\n{3,}/gu, '\n\n')
    .trim()}\n`
  return restoreRouteComments(assembled, extractRouteInfo(existingFile))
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
  if (source.errors.length > 0) return undefined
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
  const written = routeCalls(source).flatMap((route) => {
    const last = route.args.at(-1)
    return last !== undefined && isWrittenInRoute(last) && !isStubHandler(last)
      ? [routeKeyOf(route)]
      : []
  })
  const held = new Set([...declared, ...written])
  return names
    .filter(({ method, path }) => held.has(routeKeyOf({ method, routePath: path })))
    .map((handler) => handler.name)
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
 * with the imports and the top-level helpers they refer to, and the imports that bind no name
 * (`withUserImports`) — a helper without its `export`, so
 * that two files never export one name, and only when neither `generatedCode` nor `ownCode`
 * (the file it is merged into next, when there is one) declares its name already. For routes that moved from
 * another handler file, as the files written before kebab case do. A handler declared apart
 * under the name of its route (`names`) is carried as `mergeHandlerFile` carries it.
 */
export function mergeRouteBodies(
  existingCode: string,
  generatedCode: string,
  ownCode: string | undefined,
  names: readonly HandlerName[] = [],
) {
  const existingFile = parseSnippet(existingCode)
  if (existingFile.errors.length > 0) return generatedCode
  const existingRoutes = extractRouteInfo(existingFile, names)
  const generatedFile = parseSnippet(generatedCode)
  const keys = new Set(
    [...routeCalls(generatedFile), ...declaredHandlers(generatedFile, names)].map(routeKeyOf),
  )
  const moved = [...existingRoutes]
    .filter(([key, info]) => keys.has(key) && !info.stub)
    .map(([, info]) => info.body)
  if (moved.length === 0) return generatedCode
  const merged = replaceRouteParts(generatedFile, existingRoutes, names)
  const declared = new Set([
    ...topLevelNames(generatedFile),
    ...(ownCode === undefined ? [] : topLevelNames(parseSnippet(ownCode))),
  ])
  const helpers = (helperDeclarations(existingFile, names) ?? []).filter((helper) =>
    helper.names.every((name) => !declared.has(name)),
  )
  const chosen = referencedHelpers(helpers, moved.map((body) => `void (${body})`).join(';\n'))
  const carried = helpers.filter((_helper, index) => chosen.has(index)).map((helper) => helper.text)
  const importText = extractImportSection(parseSnippet(merged))
  const taken = new Set(
    importDeclarations(parseSnippet(importText)).map((decl) => decl.source.value),
  )
  const uses = [...carried, ...moved.map((body) => `void (${body})`)].join(';\n')
  const imports = withUserImports(existingFile, importText, (decl) =>
    !HANDLER_IMPORT_SOURCES.has(decl.source.value) &&
    !taken.has(decl.source.value) &&
    isReferenced(decl, uses)
      ? textOf(existingFile.code, decl)
      : undefined,
  )
  const body = merged.slice(importText.length).trimStart()
  const assembled = [imports, ...carried, body].join('\n\n').replaceAll(/\n{3,}/gu, '\n\n')
  return restoreRouteComments(assembled, existingRoutes)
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
 * Puts the comments above each route back above its regenerated call, a route call of a chain
 * of the file (`routeCalls`). A call inside a handler or a helper registers no route, however it
 * is spelled (`client.get('/pets', ...)`), and takes none.
 */
function restoreRouteComments(
  code: string,
  existingRoutes: ReadonlyMap<string, RouteInfo>,
): string {
  const placed = new Set<string>()
  const ops = routeCalls(parseSnippet(code)).flatMap((route) => {
    const key = routeKeyOf(route)
    const comment = existingRoutes.get(key)?.comment
    if (comment === undefined || placed.has(key)) return []
    placed.add(key)
    const dot = code.lastIndexOf('.', route.name.start)
    return [[dot, dot, `\n  ${comment.trim()}\n  `] as const]
  })
  return applyRangeOps(code, ops)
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
