import { Effect } from 'effect'
import type { OpenAPI, SchemaLib } from 'oas-truth'

import { ImportStyle, makeImportStyle, completeWritten } from '../file/specifier.js'
import { FormatOptions } from '../format/index.js'
import { pathItemsOf } from '../helper/operations.js'
import { parseOpenAPI } from '../openapi/index.js'
import { makeClients } from './client.js'
import { writeComponents } from './components.js'
import { resolveHandlerFiles } from './handler-files.js'
import { writeApp, writeHandlers, writeInlineApp, writeRegisteredApp } from './handlers.js'
import type { TakibiHonoConfig } from './layout.js'
import { checkPackages, resolveLayout } from './layout.js'
import { makePackageRoot } from './packages.js'

/**
 * Parses the spec and writes components, then the handlers and the app entry (or, with
 * `defineHandler`, the one app that holds its handlers) and (opt-in) clients, in that order,
 * formatting with the config's `format` block. The
 * `FileSystem` everything writes through comes from the caller's environment.
 */
export function hono(config: TakibiHonoConfig) {
  return Effect.gen(function* () {
    const parsed = yield* parseOpenAPI(config.input)
    // Every generator below, the client generators included, reads `paths` as the Path Items
    // of the document: without the extensions it may carry, and empty when it is left out.
    const openapi = { ...parsed, paths: pathItemsOf(parsed) }
    const shape = resolveLayout(config)
    yield* generate(openapi, config, shape).pipe(
      Effect.provideService(ImportStyle, makeImportStyle(config.pathAlias, shape.appDir)),
    )
  }).pipe(Effect.provideService(FormatOptions, config.format ?? {}))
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
    yield* completeWritten()
  })
}

function write(
  openapi: OpenAPI,
  config: TakibiHonoConfig,
  shape: ReturnType<typeof resolveLayout>,
) {
  return Effect.gen(function* () {
    const layout = { ...shape, packageRoot: yield* makePackageRoot(shape) }
    yield* checkPackages(openapi, layout)
    yield* writeComponents(openapi, config, layout)
    if (layout.single) {
      yield* writeInlineApp(openapi, config, layout)
    } else {
      const handlerFiles = yield* resolveHandlerFiles(openapi, config, layout)
      const fileOf = yield* writeHandlers(openapi, config, layout, handlerFiles)
      yield* layout.registered
        ? writeRegisteredApp(openapi, config, layout, fileOf)
        : writeApp(handlerFiles, config, layout)
      return yield* makeClients(openapi, config, layout, process.cwd(), fileOf)
    }
    return yield* makeClients(openapi, config, layout, process.cwd())
  })
}

/**
 * The one-shot mode, `takibi-hono <input> -o <output.ts>`: `defineHandler: { output }` and
 * nothing else — the document's components and the app, every route with its `defineHandler`
 * in place, in a single file, as hono-takibi's `-o` writes its routes.
 */
export function honoFile(input: string, output: string, lib: SchemaLib) {
  return hono({ input, schema: lib, defineHandler: { output } })
}
