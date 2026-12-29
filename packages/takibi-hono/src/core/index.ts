import path from 'node:path'

import { Effect } from 'effect'
import type { OpenAPI, SchemaLib } from 'oas-truth'

import { WriteOptions } from '../context/index.js'
import { pathItemsOf } from '../helper/operations.js'
import { completeWritten } from '../helper/specifier.js'
import { parseOpenAPI } from '../openapi/index.js'
import { makeClients } from './client.js'
import { writeComponents } from './components.js'
import {
  checkNoChainedCalls,
  checkNoHandlerFiles,
  checkNoInlineHandlers,
  resolveHandlerFiles,
} from './handler-files.js'
import {
  checkReferences,
  checkRequestBodies,
  handlerNames,
  readHandlerNames,
  writeApp,
  writeHandlers,
  writeInlineApp,
  writeRegisteredApp,
} from './handlers.js'
import type { TakibiHonoConfig } from './layout.js'
import { checkOutputs, checkPackages, resolveLayout } from './layout.js'
import { makePackageRoot } from './packages.js'

/**
 * Parses the spec and writes components, then the handlers and the app entry (or, with the
 * handlers of `defineHandler` inline, the one app that holds them) and (opt-in) clients, in that order,
 * formatting with the config's `format` block. The
 * `FileSystem` everything writes through comes from the caller's environment.
 *
 * The run is given its `WriteOptions` here: the `format`, and the import style of the
 * `pathAlias`. A `#` alias is package.json `imports`, which Node resolves without searching
 * for an extension or resolving a directory, so every specifier of a generated file is
 * completed to its file, the alias standing for the app's directory. Any other config is
 * written as it is.
 */
export function hono(config: TakibiHonoConfig) {
  return Effect.gen(function* () {
    const parsed = yield* parseOpenAPI(config.input)
    // Every generator below, the client generators included, reads `paths` as the Path Items
    // of the document: each in place of its `$ref`, which the client generators do not follow,
    // without the extensions it may carry, and empty when it is left out.
    const openapi = { ...parsed, paths: pathItemsOf(parsed) }
    const shape = resolveLayout(config)
    const format = config.format ?? {}
    const { pathAlias } = config
    if (pathAlias?.startsWith('#') !== true) {
      return yield* generate(openapi, config, shape).pipe(
        Effect.provideService(WriteOptions, { format }),
      )
    }
    const importStyle = {
      fullySpecified: true,
      written: new Set<string>(),
      alias: {
        prefix: pathAlias.endsWith('/') ? pathAlias : `${pathAlias}/`,
        directory: path.resolve(shape.appDir),
      },
    }
    return yield* generate(openapi, config, shape).pipe(
      Effect.provideService(WriteOptions, { format, importStyle }),
    )
  })
}

/**
 * The files of a run, in the order they import one another, and then the pass that completes
 * their specifiers under a `#` `pathAlias`, once every file is there.
 */
function generate(
  openapi: OpenAPI,
  config: TakibiHonoConfig,
  shape: ReturnType<typeof resolveLayout>,
) {
  return Effect.gen(function* () {
    yield* write(openapi, config, shape)
    yield* completeWritten((yield* WriteOptions).importStyle)
  })
}

function write(
  openapi: OpenAPI,
  config: TakibiHonoConfig,
  shape: ReturnType<typeof resolveLayout>,
) {
  return Effect.gen(function* () {
    const layout = { ...shape, packageRoot: yield* makePackageRoot(shape) }
    yield* checkOutputs(layout)
    yield* checkPackages(openapi, layout)
    yield* checkReferences(openapi, config)
    yield* checkRequestBodies(openapi, config)
    const names = yield* readHandlerNames(openapi, layout)
    // The one-shot mode names its file; a config with the handlers inline has a handlers
    // directory it does not write, which may hold the handler files of an earlier run. One
    // with handler files has an entry that may hold the inline handlers of an earlier run.
    if (layout.single && layout.aggregate !== layout.app) {
      yield* checkNoHandlerFiles(layout, handlerNames(openapi, names))
    }
    if (!layout.single) yield* checkNoInlineHandlers(layout, handlerNames(openapi, names))
    if (layout.registered) yield* checkNoChainedCalls(layout, handlerNames(openapi, names))
    // The handler files are read before anything is written, as they may stop the run.
    const handlerFiles = layout.single
      ? undefined
      : yield* resolveHandlerFiles(openapi, config, layout, handlerNames(openapi, names))
    yield* writeComponents(openapi, config, layout)
    if (handlerFiles === undefined) {
      yield* writeInlineApp(openapi, config, layout, names)
    } else {
      const fileOf = yield* writeHandlers(openapi, config, layout, handlerFiles, names)
      yield* layout.registered
        ? writeRegisteredApp(openapi, config, layout, fileOf, names)
        : writeApp(handlerFiles, config, layout)
      return yield* makeClients(openapi, config, layout, process.cwd(), fileOf, names)
    }
    return yield* makeClients(openapi, config, layout, process.cwd(), new Map(), names)
  })
}

/**
 * The one-shot mode, `takibi-hono <input> -o <output.ts>`: `defineHandler: { output }` and
 * nothing else — the document's components and the app, every route with its `defineHandler`
 * in place, in a single file, as hono-takibi's `-o` writes its routes.
 */
export function honoFile(input: TakibiHonoConfig['input'], output: string, lib: SchemaLib) {
  return hono({ input, schema: lib, defineHandler: { output } })
}
