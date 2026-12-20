import path from 'node:path'

import { Data, Effect } from 'effect'
import { docs } from 'hono-takibi/docs'
import { hooks } from 'hono-takibi/hooks'
import { rpc } from 'hono-takibi/rpc'
import { type as typeDeclarations } from 'hono-takibi/type'
import type { OpenAPI } from 'oas-truth'

import { emit, emitMerged, specifyImport } from '../emit/index.js'
import { makeClientCode } from '../generator/client.js'
import { nameGroups } from '../generator/handler.js'
import { collectRoutes, nameHandlerFiles, pathItemsOf } from '../helper/operations.js'
import type { Route } from '../helper/operations.js'
import { mergeBarrelFile } from '../merge/index.js'
import { reservedGroupNames } from './handlers.js'
import type { ClientOptions, HookLibrary, Layout, Target, TakibiHonoConfig } from './layout.js'
import { HOOK_LIBRARIES, makeAppSpecifier, makeSpecifier, targetModule } from './layout.js'

// The client generators are delegated to hono-takibi; their entrypoint type is
// the single source of truth for the OpenAPI shape they accept.
type ClientOpenAPI = Parameters<typeof rpc>[0]

// The config keys the hooks as hono-takibi's `hooks` names the library. This makes a
// hono-takibi rename of a library surface here as a build error instead of a silent miss.
const HOOKS: readonly Parameters<typeof hooks>[3][] =
  HOOK_LIBRARIES satisfies readonly HookLibrary[]

function isTsPath(output: string): output is `${string}.ts` {
  return output.endsWith('.ts')
}

/** A client generator failed, or was handed an output path it must not write to. */
export class ClientError extends Data.TaggedError('ClientError')<{ readonly message: string }> {}

/**
 * hono-takibi's emit layer writes to any path it is handed without validation.
 * Resolve the output against the project directory and refuse anything that
 * escapes it, so a config (or spec-derived) path cannot traverse outside.
 */
function resolveWithin(baseDir: string, output: string) {
  const resolved = path.resolve(baseDir, output)
  const rel = path.relative(baseDir, resolved)
  // Only a parent-traversal segment (`..` or `../`) or an absolute path escapes;
  // a normal name that merely begins with `..` (e.g. `..foo`) stays inside.
  const escapes =
    rel === '' || rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)
  return escapes
    ? Effect.fail(
        new ClientError({
          message: `Client output path "${output}" escapes the project directory. Use a path inside the project (remove leading "/" or "..").`,
        }),
      )
    : Effect.succeed(resolved)
}

/** Whether `from` (a file to write) and `target` sit in different packages. */
function isCrossPackage(layout: Layout, from: string, target: Target) {
  return layout.packageRoot(from) !== layout.packageRoot(targetModule(target))
}

/**
 * The module the typed client imports the type of the app from: `client.import`, or the app
 * entry, under `pathAlias` (`@/index`, or `@/api` for an alias that names the directory of the
 * entry) or relatively. An app entry in another package has to be named.
 */
function appSpecifier(layout: Layout, client: ClientOptions, target: Target) {
  if (client.import !== undefined) return Effect.succeed(client.import)
  const app = {
    output: layout.app,
    split: false,
    exportTypes: false,
    package: undefined,
  }
  return isCrossPackage(layout, target.output, app)
    ? Effect.fail(
        new ClientError({
          message: `client imports the app from another package: set client.import to the name of the package ${app.output} is written into.`,
        }),
      )
    : Effect.succeed(makeAppSpecifier(layout, path.dirname(target.output), app))
}

/**
 * What rpc or a query hook written to `output` imports the client from, as hono-takibi has it:
 * the barrel beside the client (`clientBarrel`), or the client's own file when there is no
 * barrel or `output` is beside the client — the barrel is for the others, and may come to
 * re-export the file that would import it.
 */
function clientModule(layout: Layout, client: Target, output: string): Target {
  const beside = path.resolve(path.dirname(output)) === path.resolve(path.dirname(client.output))
  return layout.clientBarrel === undefined || beside
    ? client
    : { ...client, output: path.dirname(layout.clientBarrel), split: true }
}

/**
 * The module rpc or a query hook imports the client from (`clientModule`): relatively (or
 * under `pathAlias`), or by `client.package` from another package.
 */
function clientSpecifier(layout: Layout, key: string, output: string) {
  const target = layout.client
  if (target === undefined) {
    return Effect.fail(
      new ClientError({
        message: `${key} needs client: rpc and the hooks call the client the client block generates.`,
      }),
    )
  }
  return isCrossPackage(layout, output, target) && target.package === undefined
    ? Effect.fail(
        new ClientError({
          message: `${key} imports the client from another package: set client.package to the name of the package ${target.output} is written into.`,
        }),
      )
    : Effect.succeed(
        makeSpecifier(layout, path.dirname(output), clientModule(layout, target, output)),
      )
}

/** The handler file of each group, as `writeHandlers` answers it; a group missing from it is its own file. */
type HandlerFiles = ReadonlyMap<string, string>

/** The name of the handler of each route, as `readHandlerNames` answers them. */
type HandlerNames = ReadonlyMap<string, string>

/** Whether a group starts at a path parameter: the app entry registers, and so exports, it last. */
function isLast(routes: readonly Route[]) {
  return routes.some((route) => route.path.split('/').find(Boolean)?.startsWith(':') === true)
}

/** The handler file of every group of the document, in the order the app entry exports them. */
function groupFiles(openapi: OpenAPI, config: TakibiHonoConfig, handlerFiles: HandlerFiles) {
  const groups = [...collectRoutes(openapi)]
  return [
    ...groups.filter(([, routes]) => !isLast(routes)),
    ...groups.filter(([, routes]) => isLast(routes)),
  ].map(([group]) => handlerFiles.get(group) ?? group)
}

/**
 * The group an operation of a split app belongs to, as rpc and the hooks are handed it: the
 * export of its handler file, as the app entry names it.
 */
function makeGrouping(
  openapi: OpenAPI,
  config: TakibiHonoConfig,
  layout: Layout,
  handlerFiles: HandlerFiles,
  names: HandlerNames,
) {
  const groupOf = nameGroups(
    groupFiles(openapi, config, handlerFiles),
    reservedGroupNames(layout, names),
  )
  const nameOf = nameHandlerFiles(openapi)
  return (route: string) => {
    const group = nameOf(route)
    return groupOf(handlerFiles.get(group) ?? group)
  }
}

/** The groups of a split app, in the order the app entry exports them. */
function makeGroups(
  openapi: OpenAPI,
  config: TakibiHonoConfig,
  layout: Layout,
  handlerFiles: HandlerFiles,
  names: HandlerNames,
) {
  const files = groupFiles(openapi, config, handlerFiles)
  return files.map(nameGroups(files, reservedGroupNames(layout, names)))
}

/** Writes the typed client (one per group of a split app), which rpc and the hooks import. */
function writeClient(
  openapi: OpenAPI,
  config: TakibiHonoConfig,
  layout: Layout,
  baseDir: string,
  handlerFiles: HandlerFiles,
  names: HandlerNames,
) {
  return Effect.gen(function* () {
    const client = config.client
    const target = layout.client
    if (client === undefined || target === undefined) return
    const output = yield* resolveWithin(baseDir, target.output)
    // A document with no operation has no group: its client is the one of `api`, as unsplit.
    const groups =
      config.split === true ? makeGroups(openapi, config, layout, handlerFiles, names) : []
    const code = makeClientCode({
      appImport: yield* appSpecifier(layout, client, target),
      baseUrl: client.baseUrl,
      basePath: config.basePath,
      credentials: client.credentials,
      ...(groups.length > 0 && { groups }),
    })
    yield* emit(code, output)
    // The `index.ts` beside it re-exports it, as hono-takibi writes one: one there already keeps
    // what it exports and gains the client (`mergeBarrelFile`).
    if (layout.clientBarrel !== undefined) {
      yield* emitMerged(
        `export * from './${path.basename(output, '.ts')}'\n`,
        yield* resolveWithin(baseDir, layout.clientBarrel),
        mergeBarrelFile,
      )
    }
  })
}

/**
 * Writes the typed client, then generates the rest of the client code by delegating to
 * hono-takibi. Every output path passes through `resolveWithin` before reaching
 * hono-takibi's unvalidated emit layer. Runs after the server pipeline; reuses the
 * already-parsed spec. `handlerFiles` is what `writeHandlers` answered and `names` what
 * `readHandlerNames` did, so that the groups are the ones the app entry exports.
 */
export function makeClients(
  openapi: OpenAPI,
  config: TakibiHonoConfig,
  layout: Layout,
  baseDir: string,
  handlerFiles: HandlerFiles = new Map(),
  names: HandlerNames = new Map(),
) {
  return Effect.gen(function* () {
    yield* writeClient(openapi, config, layout, baseDir, handlerFiles, names)
    yield* delegateClients(openapi, config, layout, baseDir, handlerFiles, names)
  })
}

/** Every Path Item of `items` without its `head` operation. */
function dropHead<Item extends object>(items: { readonly [key: string]: Item }) {
  return Object.fromEntries(
    Object.entries(items).map(([key, item]) => [
      key,
      Object.fromEntries(Object.entries(item).filter(([method]) => method !== 'head')),
    ]),
  )
}

/**
 * The document without its `head` operations, as the app is written: a HEAD request is
 * answered by the GET route of its path, so the app has no route of its own for one, and the
 * client of the app no `$head` to call.
 */
function withoutHead(openapi: OpenAPI): OpenAPI {
  const pathItems = openapi.components?.pathItems
  return {
    ...openapi,
    paths: dropHead(pathItemsOf(openapi)),
    ...(openapi.components !== undefined &&
      pathItems !== undefined && {
        components: { ...openapi.components, pathItems: dropHead(pathItems) },
      }),
  }
}

/** The query hooks of one library, by hono-takibi, over the client (of each group of a split app). */
function writeHooks(
  openapi: ClientOpenAPI,
  library: HookLibrary,
  configured: string,
  run: {
    readonly config: TakibiHonoConfig
    readonly layout: Layout
    readonly baseDir: string
    readonly grouping: (route: string) => string
  },
) {
  return Effect.gen(function* () {
    const { basePath } = run.config
    const output = yield* resolveWithin(run.baseDir, configured)
    const importPath = yield* specifyImport(
      yield* clientSpecifier(run.layout, library, configured),
      output,
    )
    yield* hooks(openapi, output, importPath, library, {
      clientName: 'client',
      ...(basePath !== undefined && { basePath }),
      ...(run.config.split === true && { grouping: run.grouping }),
    })
  })
}

/** rpc, the query hooks, the types and the docs, by hono-takibi. */
function delegateClients(
  openapi: OpenAPI,
  config: TakibiHonoConfig,
  layout: Layout,
  baseDir: string,
  handlerFiles: HandlerFiles,
  names: HandlerNames,
) {
  const { basePath } = config
  const grouping = makeGrouping(openapi, config, layout, handlerFiles, names)
  return Effect.gen(function* () {
    // hono-takibi writes these files itself, and the client is the one generated file each
    // imports: under a `#` `pathAlias` its specifier is completed to the file here
    // (`specifyImport`).
    // hono-takibi declares its own (structurally equivalent) OpenAPI document type.
    // oxlint-disable-next-line typescript/consistent-type-assertions, typescript/no-unsafe-type-assertion -- see above
    const oa = withoutHead(openapi) as ClientOpenAPI
    // The docs describe the document as it is written, `head` operations included.
    // oxlint-disable-next-line typescript/consistent-type-assertions, typescript/no-unsafe-type-assertion -- see above
    const documented = openapi as ClientOpenAPI
    yield* Effect.forEach(
      HOOKS,
      (library) => {
        const cfg = config[library]
        return cfg === undefined
          ? Effect.void
          : writeHooks(oa, library, cfg.output, { config, layout, baseDir, grouping })
      },
      { discard: true },
    )
    if (config.rpc !== undefined) {
      const output = yield* resolveWithin(baseDir, config.rpc.output)
      const importPath = yield* specifyImport(
        yield* clientSpecifier(layout, 'rpc', config.rpc.output),
        output,
      )
      yield* rpc(
        oa,
        output,
        importPath,
        'client',
        config.rpc.parseResponse,
        basePath,
        config.rpc.docs,
        config.split === true ? grouping : undefined,
      )
    }
    if (config.type !== undefined) {
      const output = yield* resolveWithin(baseDir, config.type.output)
      if (!isTsPath(output)) {
        return yield* new ClientError({
          message: `type output "${config.type.output}" must end with ".ts".`,
        })
      }
      yield* typeDeclarations(oa, output, config.type.readonly)
    }
    if (config.docs !== undefined) {
      const output = yield* resolveWithin(baseDir, config.docs.output)
      yield* docs(
        documented,
        output,
        config.docs.entry,
        basePath,
        config.docs.curl,
        config.docs.baseUrl,
      )
    }
    return undefined
  }).pipe(
    // hono-takibi's own error classes are not part of its public API; carry their message.
    Effect.mapError((error) =>
      error instanceof ClientError ? error : new ClientError({ message: error.message }),
    ),
  )
}
