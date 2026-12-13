import path from 'node:path'

import { Effect } from 'effect'
import type { OpenAPI } from 'oas-truth'
import { makeSchemaIdentifiers, toIdentifierPascalCase } from 'oas-truth'

import { emit } from '../emit/index.js'
import { readFile, unlink } from '../file/index.js'
import {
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
import { collectRoutes, collectWebhookRoutes } from '../helper/operations.js'
import {
  mergeAppFile,
  mergeHandlerFile,
  mergeHandlersFile,
  mergeInlineAppFile,
} from '../merge/index.js'
import { makeBarrel } from '../utils/index.js'
import { makeAggregateCode } from './components.js'
import type { HandlerFiles } from './handler-files.js'
import { carryMovedRoutes, parameterFiles } from './handler-files.js'
import type { Layout, TakibiHonoConfig } from './layout.js'
import { makeSpecifier } from './layout.js'

/** Writes `code`, keeping the hand-written parts of an existing file via `merge`. */
function writeMerged(
  file: string,
  code: string,
  merge: (existing: string, code: string) => string,
) {
  return Effect.gen(function* () {
    const existing = yield* readFile(file)
    yield* emit(existing === null ? code : merge(existing, code), path.dirname(file), file)
  })
}

/** The imports a module in `fromDir` needs for the components it may refer to. */
function componentImports(openapi: OpenAPI, layout: Layout, fromDir: string) {
  const components = openapi.components
  const schemas = layout.targets.schemas
  const responses = layout.targets.responses
  return [
    ...(schemas
      ? [...makeSchemaIdentifiers(components?.schemas ?? {}).values()].map((ident) => ({
          name: `${ident}Schema`,
          from: makeSpecifier(layout, fromDir, schemas),
        }))
      : []),
    ...(responses
      ? Object.keys(components?.responses ?? {}).map((name) => ({
          name: `${toIdentifierPascalCase(name)}Response`,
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
  return [...routes.filter((r) => !startsAtParameter(r)), ...routes.filter(startsAtParameter)]
}

/**
 * What the entry of `defineHandler: { layout: 'single' }` binds beside its groups, which no
 * group is named: `app`, and the handlers it declares.
 */
export function reservedGroupNames(openapi: OpenAPI, layout: Layout) {
  return layout.single || layout.registered
    ? ['app', ...nameOperations(orderRoutes(openapi)).values()]
    : []
}

/**
 * The group of each route of a split `layout: 'single'` app, by `routeKey`: the export of its handler
 * file (`fileOf`; a group missing from it is its own file), as the client names its groups.
 */
function routeGroups(openapi: OpenAPI, layout: Layout, fileOf: ReadonlyMap<string, string>) {
  const groups = collectRoutes(openapi)
  const files = [...groups.keys()].map((group) => fileOf.get(group) ?? group)
  const groupOf = nameGroups(files, reservedGroupNames(openapi, layout))
  return new Map(
    [...groups].flatMap(([group, routes]) =>
      routes.map((route) => [routeKey(route), groupOf(fileOf.get(group) ?? group)] as const),
    ),
  )
}

/** Whether the first segment of a route's path is a path parameter (`/:slug`). */
function startsAtParameter(route: Route) {
  return route.path.split('/').find(Boolean)?.startsWith(':') === true
}

/**
 * The app of `defineHandler`: one file with the one Hono instance, every route chained on it
 * by the handler declared for it (`const getPetsHandler = defineHandler({...})(handler)`), and the components above it when
 * they have no module of their own. The handlers are the user's, so the file is merged
 * (`mergeInlineAppFile`): their bodies, the middleware in the chain and everything else of
 * the user's survive, and the options of each `defineHandler` are the document's again.
 */
export function writeInlineApp(openapi: OpenAPI, config: TakibiHonoConfig, layout: Layout) {
  const shared = layout.aggregate === layout.app
  const { prologue, parts } = shared
    ? makeAggregateCode(openapi, config, layout)
    : { prologue: '', parts: [] }
  const app = makeInlineAppCode(
    orderRoutes(openapi),
    { lib: config.schema, components: openapi.components },
    {
      basePath: config.basePath,
      ...(config.split === true && { groups: routeGroups(openapi, layout, new Map()) }),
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
) {
  return Effect.gen(function* () {
    const { handlersDir } = layout
    const useOpenAPI = config.openapi === true
    const components = openapi.components
    const { groups, fileOf, existing } = handlerFiles
    const webhooks = useOpenAPI ? collectWebhookRoutes(openapi) : []
    const context = {
      lib: config.schema,
      openapi: useOpenAPI,
      components,
      responseRefs: layout.targets.responses !== undefined,
      imports: componentImports(openapi, layout, handlersDir),
      inline: layout.inline,
      ...(layout.registered && { handlers: nameOperations(orderRoutes(openapi)) }),
    }
    const handlerOf = nameHandlers([...fileOf.values()])
    const { codes, kept } = carryMovedRoutes(
      handlerFiles,
      new Map(
        [...groups].map(([group, routes]) => [
          group,
          makeHandlerCode(handlerOf(fileOf.get(group) ?? group), routes, context),
        ]),
      ),
    )
    const grouped = [...groups.keys()].map((group) => ({
      name: fileOf.get(group) ?? group,
      code: codes.get(group) ?? '',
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
        writeMerged(
          path.join(handlersDir, `${file.name}.ts`),
          file.code,
          layout.registered ? mergeHandlersFile : mergeHandlerFile,
        ),
      { discard: true },
    )
    const names = [...fileOf.values()]
    if (names.length > 0) {
      yield* emit(makeBarrel(names), handlersDir, path.join(handlersDir, 'index.ts'))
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
 * The app entry of `defineHandler: { layout: 'single' }`: the one Hono instance, with every
 * route registered on it by the handler its handler file exports. The middleware the user put
 * on the app or in front of a route, and the rest of their code, survive through
 * `mergeInlineAppFile`.
 */
export function writeRegisteredApp(
  openapi: OpenAPI,
  config: TakibiHonoConfig,
  layout: Layout,
  fileOf: ReadonlyMap<string, string>,
) {
  const routes = orderRoutes(openapi)
  const code = makeRegisteredAppCode(routes, nameOperations(routes), {
    basePath: config.basePath,
    ...(config.split === true && { groups: routeGroups(openapi, layout, fileOf) }),
    handlersImport: `./${path.relative(layout.appDir, layout.handlersDir).replaceAll('\\', '/')}`,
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
    handlersImport: `./${path.relative(layout.appDir, layout.handlersDir).replaceAll('\\', '/')}`,
  })
  // The entry of `defineHandler` is merged link by link, so what the user chained on `api`
  // beside the mounts (`.notFound()`, a sub-app of their own) stays.
  return writeMerged(layout.app, code, layout.inline ? mergeInlineAppFile : mergeAppFile)
}
