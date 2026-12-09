import { Effect } from 'effect'
import type { OpenAPI, SchemaLib } from 'oas-truth'

import { ImportStyle, makeImportStyle, completeWritten } from '../file/specifier.js'
import { FormatOptions } from '../format/index.js'
import { parseOpenAPI } from '../openapi/index.js'
import { makeClients } from './client.js'
import { writeComponents } from './components.js'
import { plainHandlerFiles, resolveHandlerFiles } from './handler-files.js'
import { writeApp, writeDefinitions, writeHandlers } from './handlers.js'
import type { TakibiHonoConfig } from './layout.js'
import { checkPackages, resolveLayout } from './layout.js'
import { makePackageRoot } from './packages.js'

/**
 * Parses the spec and writes components, the `defineHandler` definitions, handlers, the app
 * entry and (opt-in) clients, in that order, formatting with the config's `format` block.
 * Definitions without `template` stand alone: nothing after them is written. The
 * `FileSystem` everything writes through comes from the caller's environment.
 */
export function hono(config: TakibiHonoConfig) {
  return Effect.gen(function* () {
    const openapi = yield* parseOpenAPI(config.input)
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
    // A run without the handler files reads nothing of their directory.
    const handlerFiles = layout.scaffold
      ? yield* resolveHandlerFiles(openapi, config, layout)
      : plainHandlerFiles(openapi)
    const named = yield* writeDefinitions(openapi, config, layout, handlerFiles)
    if (!layout.scaffold) return
    const fileOf = yield* writeHandlers(openapi, config, layout, named, handlerFiles)
    yield* writeApp(handlerFiles, config, layout, named)
    yield* makeClients(openapi, config, layout, process.cwd(), fileOf, [...(named?.values() ?? [])])
  })
}

/**
 * The one-shot mode, `takibi-hono <input> -o <output.ts>`: `defineHandler: { output }` and
 * nothing else — the document's components and the definition of every operation, in a
 * single file the user's handlers import, as hono-takibi's `-o` writes its routes.
 */
export function honoFile(input: string, output: string, lib: SchemaLib) {
  return hono({ input, schema: lib, defineHandler: { output } })
}
