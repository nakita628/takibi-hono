import path from 'node:path'

import { Data, Effect } from 'effect'
import type { OpenAPI } from 'oas-truth'
import type { FormatConfig } from 'oxfmt'

import type { BaseUrl, Credentials } from '../generator/client.js'
import type { ComponentKind } from '../generator/components.js'
import { COMPONENT_KINDS } from '../generator/components.js'
import { toSpecifier } from '../utils/index.js'

/** One `.ts` file (`parseConfig` normalizes a directory to `<dir>/index.ts`). */
type CallerOptions = { readonly output: string }

/** The query-hook generators, keyed as hono-takibi keys them. */
export const HOOK_LIBRARIES = [
  'swr',
  'tanstack-query',
  'preact-query',
  'solid-query',
  'vue-query',
  'svelte-query',
  'angular-query',
] as const

export type HookLibrary = (typeof HOOK_LIBRARIES)[number]

/** The typed client: the `client` block, as hono-takibi's. */
export type ClientOptions = {
  readonly output: string
  readonly baseUrl: BaseUrl
  /** The module the client imports the type of the app from. */
  readonly import?: string | undefined
  /** The name other packages import the client by: the package it is written into. */
  readonly package?: string | undefined
  readonly credentials?: Credentials | undefined
}

/** The client-side keys of the config, each opt-in, keyed as hono-takibi keys them. */
export type ClientConfig = {
  readonly client?: ClientOptions | undefined
  readonly rpc?:
    | (CallerOptions & {
        readonly parseResponse?: boolean | undefined
        readonly docs?: boolean | undefined
      })
    | undefined
  readonly type?: { readonly output: string; readonly readonly?: boolean | undefined } | undefined
  readonly docs?:
    | {
        readonly output: string
        readonly curl: boolean
        readonly entry?: string | undefined
        readonly baseUrl?: string | undefined
      }
    | undefined
} & { readonly [K in HookLibrary]?: CallerOptions | undefined }

type TargetConfig = {
  readonly output: string
  readonly split?: boolean | undefined
  /** The name other packages import this output by: the package it is written into. */
  readonly package?: string | undefined
  readonly exportTypes?: boolean | undefined
}

/** The `takibi-hono` config `hono()` runs from (the shape `parseConfig` returns). */
export type TakibiHonoConfig = ClientConfig & {
  readonly input:
    | `${string}.yaml`
    | `${string}.yml`
    | `${string}.json`
    | `${string}.tsp`
    | `http://${string}`
    | `https://${string}`
  readonly schema: 'zod' | 'valibot' | 'typebox' | 'arktype' | 'effect'
  readonly output?: string | undefined
  readonly basePath?: string | undefined
  readonly openapi?: boolean | undefined
  /**
   * Hono's `defineHandler` in place of the validator middleware, the app entry `index.ts`
   * beside the handlers directory. `true`, or no `split`: the handlers are inline, declared in
   * the entry in front of the routes that register them (`app.get('/pets', getPetsHandler)`),
   * and no handler file is written. `split: true`: each handler file is a Hono with its
   * routes, each handler written in its route, and the entry mounts them
   * (`app.route('/', petsHandler)`). `split: 'handlers'`: each handler file exports the
   * handlers of its routes (`export const getPetsHandler = defineHandler({...})(handler)`),
   * and the entry registers every route by name. `output` is the one-shot mode of the CLI,
   * not a key of the config: the inline app in the file it names, the components with it.
   */
  readonly defineHandler?:
    | true
    | { readonly split?: boolean | 'handlers' | undefined }
    | { readonly output: string }
    | undefined
  readonly format?: FormatConfig | undefined
  readonly readonly?: boolean | undefined
  /** One export, and one client, for each group of routes (a first path segment). */
  readonly split?: boolean | undefined
  readonly pathAlias?: string | undefined
  readonly components?:
    | ({ readonly output?: string | undefined; readonly package?: string | undefined } & {
        readonly [K in 'schemas' | ComponentKind]?: TargetConfig | undefined
      })
    | undefined
}

export type Target = {
  /** A `.ts` file, or the directory of a split target. */
  readonly output: string
  readonly split: boolean
  readonly exportTypes: boolean
  readonly package: string | undefined
}

export type Layout = {
  readonly handlersDir: string
  readonly appDir: string
  /** The app entry: `index.ts` beside the handlers directory, or the file of `defineHandler.output`. */
  readonly app: string
  /**
   * Whether the handlers of `defineHandler` are inline: the handler of every route declared
   * in the app entry and registered on its Hono instance by name, so that no handler file is
   * written (`defineHandler` without `split`, and the one-shot `-o`).
   */
  readonly single: boolean
  /**
   * Whether a handler file writes each handler in its route, `defineHandler({...})(handler)`,
   * in place of the validator middleware (`defineHandler: { split: true }`).
   */
  readonly inline: boolean
  /**
   * Whether a handler file exports the handler of each of its routes,
   * `export const getPetsHandler = defineHandler({...})(handler)`, and the app entry registers
   * every route by that name (`defineHandler: { split: 'handlers' }`).
   */
  readonly registered: boolean
  /** The typed client, when the `client` block is set. */
  readonly client: Target | undefined
  /**
   * The `index.ts` beside the client that re-exports it, which rpc and the query hooks import
   * the client through, as hono-takibi writes one: for a client that is not an `index.ts`
   * itself, unless that file is another output (`clientBarrelOf`).
   */
  readonly clientBarrel: string | undefined
  /** The directories the typed client, rpc and the query hooks are written into. */
  readonly clientDirs: readonly string[]
  readonly pathAlias: string | undefined
  /** Set when every component kind lives in one module. */
  readonly aggregate: string | undefined
  readonly targets: { readonly [K in 'schemas' | ComponentKind]?: Target }
  /**
   * The package a generated file belongs to: the directory of the nearest `package.json`
   * above it, or `undefined` when there is none. `resolveLayout` knows no package; `hono()`
   * fills this in from the filesystem.
   */
  readonly packageRoot: (file: string) => string | undefined
}

/** A generated file would import another package that names no `package`. */
export class LayoutError extends Data.TaggedError('LayoutError')<{ readonly message: string }> {}

/** Every component kind the layout places: the schemas, then the other Components kinds. */
const KINDS = ['schemas', ...COMPONENT_KINDS] as const

function toFile(output: string) {
  return output.endsWith('.ts') ? output : path.join(output, 'index.ts')
}

/** A per-kind config as a target; `split` only applies to a directory output. */
function toTarget(entry: TargetConfig): Target {
  const split = entry.split === true && !entry.output.endsWith('.ts')
  return {
    output: split ? entry.output : toFile(entry.output),
    split,
    exportTypes: entry.exportTypes ?? false,
    package: entry.package,
  }
}

/** The directory a target's files are written into. */
export function targetDirectory(target: Target) {
  return target.split ? target.output : path.dirname(target.output)
}

/** The module a target is imported by: its file, or the `index.ts` barrel of a split directory. */
export function targetModule(target: Target) {
  return target.split ? path.join(target.output, 'index.ts') : target.output
}

/** Where each output of the config is written (`placeOutputs`), and the barrel of the client. */
export function resolveLayout(config: TakibiHonoConfig): Layout {
  const layout = placeOutputs(config)
  return { ...layout, clientBarrel: clientBarrelOf(config, layout) }
}

/**
 * The `index.ts` beside the client that re-exports it, as hono-takibi writes one: for a client
 * that is not an `index.ts` itself, unless that file is another output — the app entry beside
 * the client, the barrel of the handlers, a components module, rpc, a query hook, the types.
 */
function clientBarrelOf(config: TakibiHonoConfig, layout: Omit<Layout, 'clientBarrel'>) {
  const { client } = layout
  if (client === undefined || path.basename(client.output) === 'index.ts') return undefined
  const barrel = path.join(path.dirname(client.output), 'index.ts')
  const written = [
    layout.app,
    path.join(layout.handlersDir, 'index.ts'),
    ...Object.values(layout.targets).map(targetModule),
    config.rpc?.output,
    config.type?.output,
    ...HOOK_LIBRARIES.map((library) => config[library]?.output),
  ]
  return written.some((file) => file !== undefined && path.resolve(file) === path.resolve(barrel))
    ? undefined
    : barrel
}

/**
 * Two modes. Per-kind: any `components.<kind>` config places that kind (schemas
 * default to `src/components/index.ts`; a kind with no config is not generated).
 * Aggregate: otherwise every kind shares one module — `components.output`, or
 * `src/components/index.ts`.
 */
function placeOutputs(config: TakibiHonoConfig): Omit<Layout, 'clientBarrel'> {
  const handlersDir = config.output ?? 'src/handlers'
  const client = config.client
  const define = config.defineHandler
  const named = typeof define === 'object' && 'output' in define ? define.output : undefined
  const split = typeof define === 'object' && 'split' in define ? define.split : undefined
  const inline = split === true
  const registered = split === 'handlers'
  const single = define !== undefined && !inline && !registered
  const app = named === undefined ? path.join(path.dirname(handlersDir), 'index.ts') : toFile(named)
  const appDir = path.dirname(app)
  const layout = {
    handlersDir,
    appDir,
    app,
    single,
    inline,
    registered,
    client:
      client === undefined
        ? undefined
        : { output: client.output, split: false, exportTypes: false, package: client.package },
    clientDirs: [
      client?.output,
      config.rpc?.output,
      ...HOOK_LIBRARIES.map((library) => config[library]?.output),
    ].flatMap((output) => (output === undefined ? [] : [path.dirname(output)])),
    pathAlias: config.pathAlias,
    packageRoot: () => undefined,
  }
  const components = config.components
  const configured = KINDS.filter((kind) => components?.[kind] !== undefined)
  if (configured.length === 0) {
    // The file of the one-shot mode holds the components too, unless `components` says where
    // they go.
    const shared = named !== undefined && components?.output === undefined
    const file = shared ? app : toFile(components?.output ?? 'src/components')
    const target = { output: file, split: false, package: components?.package }
    return {
      ...layout,
      aggregate: file,
      targets: Object.fromEntries(
        KINDS.map((kind) => [kind, { ...target, exportTypes: kind === 'schemas' }]),
      ),
    }
  }
  return {
    ...layout,
    aggregate: undefined,
    targets: {
      schemas: toTarget(components?.schemas ?? { output: 'src/components/index.ts' }),
      ...Object.fromEntries(
        configured.flatMap((kind) => {
          const target = components?.[kind]
          return target !== undefined ? [[kind, toTarget(target)]] : []
        }),
      ),
    },
  }
}

/**
 * The path alias without its trailing slash, for a module written to `from`: the alias is
 * the one of the app's package, so only a module of that package uses it.
 */
function aliasPrefixFor(layout: Layout, from: string) {
  return layout.pathAlias !== undefined &&
    layout.pathAlias !== '' &&
    layout.packageRoot(from) === layout.packageRoot(layout.app)
    ? layout.pathAlias.replace(/\/$/u, '')
    : undefined
}

/**
 * The specifier a module in `fromDir` imports a target with: the target's `package` from
 * another package; the path alias when both sit in the app's package and the target is in
 * the app directory; relative otherwise.
 */
export function makeSpecifier(layout: Layout, fromDir: string, target: Target) {
  const file = targetModule(target)
  const from = path.join(fromDir, 'index.ts')
  const sameRoot = layout.packageRoot(from) === layout.packageRoot(file)
  if (!sameRoot && target.package !== undefined) return target.package
  const inside = toSpecifier(path.relative(layout.appDir, file))
  const prefix = aliasPrefixFor(layout, from)
  if (prefix !== undefined && sameRoot && inside !== '' && !inside.startsWith('..')) {
    return `${prefix}/${inside}`
  }
  const rel = toSpecifier(path.relative(fromDir, file))
  return rel === '' ? '.' : rel.startsWith('.') ? rel : `./${rel}`
}

/**
 * The specifier a module in `fromDir` imports the app entry with, as hono-takibi writes it:
 * under the path alias, which stands for the directory the app entry is in, from a module of
 * the app's package — the directory itself for an alias that names one (`@/api`), its `index`
 * for an alias that names a root (`@/index`) — and as any other target otherwise.
 */
export function makeAppSpecifier(layout: Layout, fromDir: string, app: Target) {
  const prefix = aliasPrefixFor(layout, path.join(fromDir, 'index.ts'))
  if (prefix === undefined) return makeSpecifier(layout, fromDir, app)
  return prefix.includes('/') ? prefix : `${prefix}/index`
}

/**
 * The specifier the app entry imports the handlers directory beside it with: under the path
 * alias, as hono-takibi's entry imports its routes (`@/handlers`), or relatively.
 */
export function makeHandlersSpecifier(layout: Layout) {
  return makeSpecifier(layout, layout.appDir, {
    output: layout.handlersDir,
    split: true,
    exportTypes: false,
    package: undefined,
  })
}

/**
 * Fails when a components module is the app entry: the file `components.output` or a
 * `components.<kind>.output` names, or the `index.ts` barrel of a split kind. The components
 * would be written over the entry, and the merge of the entry would then read them in place of
 * the handlers and the middleware the user wrote there (#217). Whatever the document declares:
 * a kind it has no entry of yet writes nothing, until it has one. The one file of
 * `defineHandler` that holds the components too is written by one writer, and is no overlap.
 */
export function checkOutputs(layout: Layout) {
  if (layout.single && layout.aggregate === layout.app) return Effect.void
  const app = path.resolve(layout.app)
  const kind = KINDS.find((key) => {
    const target = layout.targets[key]
    return target !== undefined && path.resolve(targetModule(target)) === app
  })
  if (kind === undefined) return Effect.void
  const key = layout.aggregate === undefined ? `components.${kind}.output` : 'components.output'
  return Effect.fail(
    new LayoutError({
      message: `${key} is the app entry, ${layout.app}: the components would be written over the handlers and the middleware of the entry. Set ${key} to another file or directory.`,
    }),
  )
}

/**
 * Fails when a generated file would import an output of another package that names no
 * `package`: the import could not be written. The handlers (or, with `defineHandler`, the
 * app) import the schemas, and the handlers the responses; every other component kind
 * imports the schemas — each only when the document declares some.
 */
export function checkPackages(openapi: OpenAPI, layout: Layout) {
  const declared = (kind: 'schemas' | 'responses') =>
    Object.keys(openapi.components?.[kind] ?? {}).length > 0
  const schemas = layout.targets.schemas
  const responses = layout.targets.responses
  const schemaReader = layout.single
    ? (['defineHandler', layout.appDir] as const)
    : (['handlers', layout.handlersDir] as const)
  const edges = [
    ...(schemas !== undefined &&
    declared('schemas') &&
    !(layout.single && schemas.output === layout.app)
      ? [[...schemaReader, 'components.schemas', schemas] as const]
      : []),
    ...(responses !== undefined &&
    declared('responses') &&
    !layout.single &&
    !layout.inline &&
    !layout.registered
      ? [['handlers', layout.handlersDir, 'components.responses', responses] as const]
      : []),
    ...(schemas !== undefined && declared('schemas')
      ? COMPONENT_KINDS.flatMap((kind) => {
          const target = layout.targets[kind]
          return target !== undefined
            ? [
                [
                  `components.${kind}`,
                  targetDirectory(target),
                  'components.schemas',
                  schemas,
                ] as const,
              ]
            : []
        })
      : []),
  ]
  const missing = edges.find(
    ([, fromDir, , target]) =>
      target.package === undefined &&
      layout.packageRoot(path.join(fromDir, 'index.ts')) !==
        layout.packageRoot(targetModule(target)),
  )
  if (missing === undefined) return Effect.void
  const [from, , key, target] = missing
  return Effect.fail(
    new LayoutError({
      message: `${from} imports ${key} from another package: set ${key}.package to the name of the package ${target.output} is written into.`,
    }),
  )
}
