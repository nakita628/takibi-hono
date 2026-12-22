import path from 'node:path'

import { Effect } from 'effect'
import type { OpenAPI } from 'oas-truth'

import { emit } from '../emit/index.js'
import { COMPONENT_KINDS, makeComponentCode } from '../generator/components.js'
import { makeSchemaDeclarations, makeSchemasPrologue } from '../generator/schemas.js'
import type { ImportEntry } from '../helper/imports.js'
import { withImports } from '../helper/imports.js'
import { makeInlineAdapter, makeLibraryImports } from '../helper/library.js'
import { makeBarrel } from '../utils/index.js'
import type { Layout, TakibiHonoConfig, Target } from './layout.js'
import { LayoutError, makeSpecifier } from './layout.js'

/**
 * A split target gets one file per entry plus an `index.ts` barrel; otherwise the
 * entries share the target file. `module` turns an entry body into a full module.
 */
function placeEntries(
  target: Target,
  entries: readonly { readonly fileName: string; readonly code: string }[],
  module: (code: string, file: string) => string,
) {
  if (entries.length === 0) return []
  if (!target.split) {
    return [
      {
        path: target.output,
        code: module(entries.map((entry) => entry.code).join('\n\n'), target.output),
      },
    ]
  }
  const files = entries.map((entry) => {
    const file = path.join(target.output, `${entry.fileName}.ts`)
    return { path: file, code: module(entry.code, file) }
  })
  const barrel = makeBarrel(entries.map((entry) => entry.fileName).toSorted())
  return [...files, { path: path.join(target.output, 'index.ts'), code: barrel }]
}

/**
 * Every component of the aggregate module, as code without imports: the schemas, then every
 * other kind. `prologue` is what the schemas need before them (arktype's `ref` augmentation).
 */
export function makeAggregateCode(openapi: OpenAPI, config: TakibiHonoConfig, layout: Layout) {
  const lib = config.schema
  const useOpenAPI = config.openapi === true
  const readonly = config.readonly ?? false
  const components = openapi.components ?? {}
  const adapter = makeInlineAdapter(lib, { resolver: useOpenAPI })
  const schemaOptions = {
    lib,
    exportTypes: layout.targets.schemas?.exportTypes ?? false,
    readonly,
    registerRef: useOpenAPI,
  }
  const declarations = makeSchemaDeclarations(components.schemas ?? {}, schemaOptions)
  return {
    prologue: declarations.length > 0 ? makeSchemasPrologue(schemaOptions) : '',
    parts: [
      ...declarations.map((declaration) => declaration.code),
      ...COMPONENT_KINDS.flatMap((kind) =>
        makeComponentCode(kind, components, adapter, {
          exportTypes: false,
          readonly,
          split: false,
        }).map((entry) => entry.code),
      ),
    ],
  }
}

/**
 * `components.schemas` through oas-truth's `makeSchemaDeclarations` (`ref: true`
 * for hono-openapi registration), every other kind through its declarations. In
 * hono-openapi mode each `schema:` slot is wrapped in `resolver(...)` and each
 * schema registers itself under `components.schemas`.
 */
export function writeComponents(openapi: OpenAPI, config: TakibiHonoConfig, layout: Layout) {
  const lib = config.schema
  const useOpenAPI = config.openapi === true
  const readonly = config.readonly ?? false
  const components = openapi.components ?? {}
  const adapter = makeInlineAdapter(lib, { resolver: useOpenAPI })
  const libraryImports = makeLibraryImports(lib)
  const schemaOptions = {
    lib,
    exportTypes: layout.targets.schemas?.exportTypes ?? false,
    readonly,
    registerRef: useOpenAPI,
  }
  const declarations = makeSchemaDeclarations(components.schemas ?? {}, schemaOptions)
  const prologue = declarations.length > 0 ? makeSchemasPrologue(schemaOptions) : ''

  if (layout.aggregate !== undefined) {
    // The app of `defineHandler` holds the components: its writer writes them together.
    if (layout.single && layout.aggregate === layout.app) return Effect.void
    const { parts } = makeAggregateCode(openapi, config, layout)
    if (parts.length === 0) return Effect.void
    return emit(withImports(`${prologue}${parts.join('\n\n')}`, libraryImports), layout.aggregate)
  }

  const schemasTarget = layout.targets.schemas
  // Split schema files import each other by file name; a single file declares them all.
  const siblingSchemas: readonly ImportEntry[] = declarations.map((declaration) => ({
    name: declaration.varName,
    from: `./${declaration.fileName}`,
  }))
  const schemaFiles =
    schemasTarget !== undefined
      ? placeEntries(schemasTarget, declarations, (code) =>
          withImports(`${prologue}${code}`, [...libraryImports, ...siblingSchemas]),
        )
      : []
  const schemaImports = (file: string): readonly ImportEntry[] =>
    schemasTarget !== undefined
      ? declarations.map((declaration) => ({
          name: declaration.varName,
          from: makeSpecifier(layout, path.dirname(file), schemasTarget),
        }))
      : []
  const componentFiles = COMPONENT_KINDS.flatMap((kind) => {
    const target = layout.targets[kind]
    if (target === undefined) return []
    return placeEntries(
      target,
      makeComponentCode(kind, components, adapter, { ...target, readonly }),
      (code, file) => withImports(code, [...libraryImports, ...schemaImports(file)]),
    )
  })
  const files = [...schemaFiles, ...componentFiles]
  // A file of a split kind takes the name of its entry, which may be the one of the app entry
  // beside it (`app.ts` for a schema `App`): nothing is written over the entry (#217).
  const entry = path.resolve(layout.app)
  const over = files.find((file) => path.resolve(file.path) === entry)
  if (over !== undefined) {
    return Effect.fail(
      new LayoutError({
        message: `A component would be written over the app entry, ${layout.app}. Set the output of its kind to another directory.`,
      }),
    )
  }
  // One file at a time, stopping at the first failure.
  return Effect.forEach(files, (file) => emit(file.code, file.path), { discard: true })
}
