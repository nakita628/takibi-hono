import path from 'node:path'

import { Effect } from 'effect'
import type { OpenAPI } from 'oas-truth'
import {
  makeSchemaIdentifiers,
  resolveParameter,
  resolveRequestBody,
  resolveResponse,
} from 'oas-truth'

import { emit } from '../emit/index.js'
import { readFile, unlink } from '../file/index.js'
import {
  findBodyConflict,
  makeAppCode,
  makeHandlerCode,
  makeInlineAppCode,
  makeRegisteredAppCode,
  nameOperations,
  nameHandlers,
  nameGroups,
  routeKey,
} from '../generator/handler.js'
import { withImports } from '../helper/imports.js'
import { makeLibraryImports } from '../helper/library.js'
import type { Route } from '../helper/operations.js'
import {
  collectRoutes,
  collectWebhookRoutes,
  pathItemsOf,
  resolvePathItem,
  webhooksOf,
} from '../helper/operations.js'
import {
  mergeAppFile,
  mergeHandlerFile,
  mergeInlineAppFile,
  registeredHandlers,
} from '../merge/index.js'
import { OpenAPIError } from '../openapi/index.js'
import { makeBarrel } from '../utils/index.js'
import { makeAggregateCode } from './components.js'
import type { HandlerFiles } from './handler-files.js'
import { carryMovedRoutes, parameterFiles, WEBHOOKS_MARKER } from './handler-files.js'
import type { Layout, TakibiHonoConfig } from './layout.js'
import { makeHandlersSpecifier, makeSpecifier } from './layout.js'

/** Writes `code`, keeping the hand-written parts of an existing file via `merge`. */
function writeMerged(
  file: string,
  code: string,
  merge: (existing: string, code: string) => string,
) {
  return Effect.gen(function* () {
    const existing = yield* readFile(file)
    yield* emit(existing === null ? code : merge(existing, code), file)
  })
}

/** The imports a module in `fromDir` needs for the components it may refer to. */
function componentImports(openapi: OpenAPI, layout: Layout, fromDir: string) {
  const components = openapi.components
  const schemas = layout.targets.schemas
  const responses = layout.targets.responses
  return [
    ...(schemas !== undefined
      ? [...makeSchemaIdentifiers(components?.schemas ?? {}).values()].map((ident) => ({
          name: `${ident}Schema`,
          from: makeSpecifier(layout, fromDir, schemas),
        }))
      : []),
    ...(responses !== undefined
      ? [...makeSchemaIdentifiers(components?.responses ?? {}).values()].map((ident) => ({
          name: `${ident}Response`,
          from: makeSpecifier(layout, fromDir, responses),
        }))
      : []),
  ]
}

/**
 * The routes of the document in the order one app registers them: Hono answers with the first
 * registered route that matches, so those whose first segment is a path parameter (`/{slug}`)
 * come after the others, which they would otherwise answer for.
 */
function orderRoutes(openapi: OpenAPI) {
  const routes = [...collectRoutes(openapi).values()].flat()
  return [...routes.filter((route) => !isParameterRoute(route)), ...routes.filter(isParameterRoute)]
}

/**
 * The name of the handler of each route, by `routeKey` (`nameOperations`): the entry of an app
 * with its handlers inline declares it under that name (`getPetsHandler`), and each handler file
 * of `defineHandler: { split: 'handlers' }` exports it under that name for the entry to register,
 * as the handler files of 0.13's `layout: 'single'` did. A route keeps the name the existing
 * entry registers it by, under which the handler the user wrote is declared: a route the
 * document puts in front of it under the same name takes another (#199).
 */
export function readHandlerNames(openapi: OpenAPI, layout: Layout) {
  return Effect.gen(function* () {
    const entry = yield* readFile(layout.app)
    const registered = entry === null ? [] : registeredHandlers(entry)
    return nameOperations(
      orderRoutes(openapi),
      new Map(registered.map((handler) => [routeKey(handler), handler.name])),
    )
  })
}

/**
 * The name of the handler of each route (`names`, as `readHandlerNames` reads them), in the
 * order of the routes: the merge finds the handler of a route in a handler file by it.
 */
export function handlerNames(openapi: OpenAPI, names: ReadonlyMap<string, string>) {
  return orderRoutes(openapi).flatMap((route) => {
    const name = names.get(routeKey(route))
    return name === undefined ? [] : [{ method: route.method, path: route.path, name }]
  })
}

/**
 * What the entry of an app that registers its routes by the names of their handlers (`names`)
 * binds beside its groups, which no group is named: `app`, and the handlers it declares
 * (inline) or imports (`split: 'handlers'`).
 */
export function reservedGroupNames(layout: Layout, names: ReadonlyMap<string, string>) {
  return layout.single || layout.registered ? ['app', ...names.values()] : []
}

/**
 * The group of each route of a split app that registers its routes by name (`names`), by
 * `routeKey`: the export of its handler file (`fileOf`; a group missing from it is its own
 * file), as the client names its groups.
 */
function routeGroups(
  openapi: OpenAPI,
  layout: Layout,
  fileOf: ReadonlyMap<string, string>,
  names: ReadonlyMap<string, string>,
) {
  const groups = collectRoutes(openapi)
  const files = [...groups.keys()].map((group) => fileOf.get(group) ?? group)
  const groupOf = nameGroups(files, reservedGroupNames(layout, names))
  return new Map(
    [...groups].flatMap(([group, routes]) =>
      routes.map((route) => [routeKey(route), groupOf(fileOf.get(group) ?? group)] as const),
    ),
  )
}

/**
 * Stops the run at a `$ref` that cannot be followed to the Object it stands for: one that names
 * an Object of another kind, or that leads back to itself (`parseOpenAPI` refuses one that
 * names nothing). A path would have no route, as if it had left the document, and the handlers
 * the user wrote for it would be removed (#235); a route would be written without the
 * parameter, the request body or the response, and check nothing of what it names.
 */
export function checkReferences(openapi: OpenAPI, config: TakibiHonoConfig) {
  return Effect.gen(function* () {
    const [lost] = [
      ...Object.entries(pathItemsOf(openapi)),
      ...(config.openapi === true ? Object.entries(webhooksOf(openapi)) : []),
    ].flatMap(([route, pathItem]) => {
      const result = resolvePathItem(pathItem, openapi)
      return result.ok ? [] : [`${route}: ${result.error}`]
    })
    if (lost !== undefined) {
      yield* new OpenAPIError({
        message: `${lost}. Point the $ref at the Path Item it stands for: read without it, the path would have no route, and its handlers would be removed.`,
      })
    }
    const routes = [
      ...orderRoutes(openapi),
      ...(config.openapi === true ? collectWebhookRoutes(openapi) : []),
    ]
    const [broken] = routes.flatMap((route) => {
      const { operation } = route
      const results = [
        ...[...route.parameters, ...(operation.parameters ?? [])].map((parameter) =>
          resolveParameter(parameter, openapi),
        ),
        ...(operation.requestBody === undefined
          ? []
          : [resolveRequestBody(operation.requestBody, openapi)]),
        ...Object.values(operation.responses ?? {}).map((response) =>
          resolveResponse(response, openapi),
        ),
      ]
      return results.flatMap((result) =>
        result.ok ? [] : [`${route.method.toUpperCase()} ${route.path}: ${result.error}`],
      )
    })
    if (broken !== undefined) {
      yield* new OpenAPIError({
        message: `${broken}. Point the $ref at the Object it stands for: written without it, the route would not check it.`,
      })
    }
  })
}

/**
 * Stops the run at a request body whose media types of one validator target carry different
 * schemas, with no `application/json` to validate by: Hono checks each body of a target by one
 * schema, so the request of one media type would be checked by the schema of another, picked
 * by the order the document lists them in (#251).
 */
export function checkRequestBodies(openapi: OpenAPI, config: TakibiHonoConfig) {
  return Effect.gen(function* () {
    const routes = [
      ...orderRoutes(openapi),
      ...(config.openapi === true ? collectWebhookRoutes(openapi) : []),
    ]
    const [conflict] = routes.flatMap((route) => {
      const types = findBodyConflict(route, openapi)
      return types === undefined ? [] : [`${route.method.toUpperCase()} ${route.path}: ${types}`]
    })
    if (conflict !== undefined) {
      yield* new OpenAPIError({
        message: `${conflict} have different request body schemas. Hono validates every body of a validator target by one schema, so a request of one would be checked by the schema of another: give them one schema, or, for JSON, add application/json for the body to be validated by.`,
      })
    }
  })
}

/** Whether the first segment of a route's path is a path parameter (`/:slug`). */
function isParameterRoute(route: Route) {
  return route.path.split('/').find(Boolean)?.startsWith(':') === true
}

/**
 * The app of `defineHandler` with its handlers inline: one file with the one Hono instance,
 * every route chained on it by the handler declared for it
 * (`const getPetsHandler = defineHandler({...})(handler)`), and the components above it when
 * they have no module of their own. The handlers are the user's, so the file is merged
 * (`mergeInlineAppFile`): their bodies, the middleware in the chain and everything else of
 * the user's survive, and the options of each `defineHandler` are the document's again.
 */
export function writeInlineApp(
  openapi: OpenAPI,
  config: TakibiHonoConfig,
  layout: Layout,
  names: ReadonlyMap<string, string>,
) {
  const shared = layout.aggregate === layout.app
  const { prologue, parts } = shared
    ? makeAggregateCode(openapi, config, layout)
    : { prologue: '', parts: [] }
  const app = makeInlineAppCode(
    orderRoutes(openapi),
    { lib: config.schema, document: openapi },
    {
      basePath: config.basePath,
      names,
      ...(config.split === true && { groups: routeGroups(openapi, layout, new Map(), names) }),
    },
  )
  const code = withImports(`${prologue}${[...parts, app].join('\n\n')}`, [
    ...makeLibraryImports(config.schema),
    ...(shared ? [] : componentImports(openapi, layout, layout.appDir)),
  ])
  return writeMerged(layout.app, code, mergeInlineAppFile)
}

/**
 * One handler file per first path segment, a barrel, and (hono-openapi mode) the
 * OAS 3.1 webhooks in `webhooks.ts`. Existing handler bodies survive through
 * `mergeHandlerFile`; `.ts` files no route maps to any more are deleted. Each group is written to
 * the file `handlerFiles` names, with the handlers of routes that moved from another file
 * carried in (`carryMovedRoutes`).
 */
export function writeHandlers(
  openapi: OpenAPI,
  config: TakibiHonoConfig,
  layout: Layout,
  handlerFiles: HandlerFiles,
  names: ReadonlyMap<string, string>,
) {
  return Effect.gen(function* () {
    const { handlersDir } = layout
    const useOpenAPI = config.openapi === true
    const { groups, fileOf, existing } = handlerFiles
    const webhooks = useOpenAPI ? collectWebhookRoutes(openapi) : []
    const context = {
      lib: config.schema,
      openapi: useOpenAPI,
      document: openapi,
      responseRefs: layout.targets.responses !== undefined,
      imports: componentImports(openapi, layout, handlersDir),
      inline: layout.inline,
      ...(layout.registered && { handlers: names }),
    }
    const handlerOf = nameHandlers([...fileOf.values()])
    // A handler file of `split: 'handlers'` (0.13's `layout: 'single'`) declares the handler of
    // each route under its name.
    const routeNames = handlerNames(openapi, names)
    const { codes, kept } = carryMovedRoutes(
      handlerFiles,
      new Map(
        [...groups].map(([group, routes]) => [
          group,
          makeHandlerCode(handlerOf(fileOf.get(group) ?? group), routes, context),
        ]),
      ),
      routeNames,
    )
    const grouped = [...codes].map(([group, code]) => ({
      name: fileOf.get(group) ?? group,
      code,
    }))
    const files = [
      ...grouped,
      ...(webhooks.length > 0
        ? [
            {
              name: 'webhooks',
              code: makeHandlerCode('webhooksHandler', webhooks, context),
            },
          ]
        : []),
    ]
    yield* Effect.forEach(
      files,
      (file) =>
        writeMerged(path.join(handlersDir, `${file.name}.ts`), file.code, (before, code) =>
          mergeHandlerFile(before, code, routeNames),
        ),
      { discard: true },
    )
    const fileNames = [...fileOf.values()]
    // The barrel says which file holds the webhooks, the one it does not export: by it the next
    // run tells the file of a group from the file of the webhooks (`resolveHandlerFiles`). It
    // is written beside them when there is no group too, and while a file of webhooks the
    // document no longer has is kept.
    const webhooksFile =
      webhooks.length > 0 || (handlerFiles.retired.has('webhooks') && kept.includes('webhooks'))
    if (fileNames.length > 0 || webhooksFile) {
      yield* emit(
        [
          ...(webhooksFile ? [WEBHOOKS_MARKER] : []),
          fileNames.length > 0 ? makeBarrel(fileNames) : 'export{}',
        ].join('\n'),
        path.join(handlersDir, 'index.ts'),
      )
    }
    const expected = new Set([...files.map((file) => file.name), ...kept])
    yield* Effect.forEach(
      [...existing.keys()].filter((file) => !expected.has(file)),
      (file) => unlink(path.join(handlersDir, `${file}.ts`)),
      { discard: true },
    )
    return fileOf
  })
}

/**
 * The app entry of `defineHandler: { split: 'handlers' }`: the one Hono instance, with every
 * route registered on it by the handler its handler file exports. The middleware the user put
 * on the app or in front of a route, and the rest of their code, survive through
 * `mergeInlineAppFile`.
 */
export function writeRegisteredApp(
  openapi: OpenAPI,
  config: TakibiHonoConfig,
  layout: Layout,
  fileOf: ReadonlyMap<string, string>,
  names: ReadonlyMap<string, string>,
) {
  const code = makeRegisteredAppCode(orderRoutes(openapi), names, {
    basePath: config.basePath,
    handlersImport: makeHandlersSpecifier(layout),
    ...(config.split === true && { groups: routeGroups(openapi, layout, fileOf, names) }),
  })
  return writeMerged(layout.app, code, mergeInlineAppFile)
}

/**
 * The app entry; user imports and middleware survive through `mergeAppFile`. The files with a route that starts at a path parameter are registered last.
 */
export function writeApp(handlerFiles: HandlerFiles, config: TakibiHonoConfig, layout: Layout) {
  const code = makeAppCode([...handlerFiles.fileOf.values()], {
    basePath: config.basePath,
    split: config.split,
    last: parameterFiles(handlerFiles),
    exportApp: layout.inline,
    handlersImport: makeHandlersSpecifier(layout),
  })
  // The entry of `defineHandler` is merged link by link, so what the user chained on `api`
  // beside the mounts (`.notFound()`, a sub-app of their own) stays.
  return writeMerged(layout.app, code, layout.inline ? mergeInlineAppFile : mergeAppFile)
}
