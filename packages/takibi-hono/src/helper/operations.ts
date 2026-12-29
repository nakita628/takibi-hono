import { Result } from 'effect'
import type { OpenAPI, Operation, Parameter, PathItem, Reference } from 'oas-truth'
import { isRecord, resolveParameter } from 'oas-truth'

import { isParameterPath, toKebabCase } from '../utils/index.js'

/**
 * The methods a route is written for. `head` is not one of them: Hono answers a HEAD request
 * with the GET route of its path, the body left out, before any route is matched, so a handler
 * registered for HEAD is never called (https://hono.dev/docs/guides/best-practices).
 */
const HTTP_METHODS = ['get', 'put', 'post', 'delete', 'options', 'patch', 'trace'] as const

/** The keys of a Path Item Object that hold an operation, those no route is written for included. */
const OPERATION_KEYS: ReadonlySet<string> = new Set([...HTTP_METHODS, 'head', 'query'])

/** The other keys of a Path Item Object. */
const PATH_ITEM_KEYS: ReadonlySet<string> = new Set([
  '$ref',
  'summary',
  'description',
  'servers',
  'parameters',
  'additionalOperations',
])

export type Route = {
  readonly method: (typeof HTTP_METHODS)[number]
  /** Hono path (`/users/:id`). */
  readonly path: string
  readonly operation: Operation
  /** Path Item level parameters, shared by every operation under the path. */
  readonly parameters: readonly (Parameter | Reference)[]
}

/**
 * Whether `value`, which a `$ref` names, is a Path Item Object. An Object of another kind (a
 * schema, an operation) holds a key that a Path Item has no place for, and no operation: read
 * as a Path Item, it would be one without a route.
 */
function isPathItem(value: unknown): value is PathItem {
  if (!isRecord(value)) return false
  const keys = Object.keys(value)
  return (
    keys.some((key) => OPERATION_KEYS.has(key)) ||
    keys.every((key) => PATH_ITEM_KEYS.has(key) || key.startsWith('x-'))
  )
}

/**
 * What the local reference `ref` names in `document`, `undefined` when it names nothing, as
 * oas-truth reads one: the URI fragment percent-decoded (or as it is, where it holds a bare
 * `%`), then read as an RFC 6901 JSON pointer.
 */
export function pointerTarget(document: OpenAPI, ref: string) {
  if (!ref.startsWith('#/')) return undefined
  const pointer = ref.slice(2)
  return Result.getOrElse(
    Result.try(() => decodeURIComponent(pointer)),
    () => pointer,
  )
    .split('/')
    .map((token) => token.replaceAll('~1', '/').replaceAll('~0', '~'))
    .reduce<unknown>(
      (value, token) => (isRecord(value) && Object.hasOwn(value, token) ? value[token] : undefined),
      document,
    )
}

/**
 * The key Hono's validator reads a parameter under: header names are case-insensitive and Hono
 * hands them over lowercased, so `X-Rate-Limit` is read as `x-rate-limit`.
 */
export function wireName(parameter: { readonly name: string; readonly in: string }) {
  return parameter.in === 'header' ? parameter.name.toLowerCase() : parameter.name
}

/**
 * The parameters of a Path Item with a `$ref`: its own, then those of the Path Item it names,
 * but for one of the same name and location. Its own come first and so keep their place, by
 * which another `$ref` may name them (`#/paths/~1pets/parameters/0`, where swagger-parser's
 * `bundle` points a reference it read twice).
 */
function joinParameters(
  document: OpenAPI,
  own: PathItem['parameters'] = [],
  named: PathItem['parameters'] = [],
) {
  const keyOf = (parameter: Parameter | Reference) => {
    const resolved = resolveParameter(parameter, document)
    return resolved.ok ? `${resolved.value.in}:${wireName(resolved.value)}` : undefined
  }
  const keys = new Set(own.map(keyOf))
  return [...own, ...named.filter((parameter) => !keys.has(keyOf(parameter)))]
}

/**
 * The Path Item `pathItem` stands for in `document`: itself, or what its `$ref` names, followed
 * through further references, as oas-truth follows those of the other Objects of a route
 * (`resolveParameter`, `resolveRequestBody`, `resolveResponse`). An entry of
 * `components.pathItems` may be a `$ref` to another one with a description of its own, and
 * swagger-parser's `bundle` points a file that two paths share at the first of them
 * (`#/paths/~1pets`), so any reference inside the document is read. `refs` are those followed
 * to get to `pathItem`.
 *
 * What stands beside a `$ref` is kept with what it names, and in place of it where both have
 * it: an operation of the same method, a parameter of the same name and location.
 */
export function resolvePathItem(
  pathItem: PathItem,
  document: OpenAPI,
  refs: readonly string[] = [],
):
  | { readonly ok: true; readonly value: PathItem }
  | { readonly ok: false; readonly error: string } {
  const { $ref: ref, ...own } = pathItem
  if (typeof ref !== 'string') return { ok: true, value: pathItem }
  const followed = [...refs, ref]
  if (refs.includes(ref)) {
    return { ok: false, error: `Cyclic path item reference: ${followed.join(' -> ')}` }
  }
  const target = pointerTarget(document, ref)
  if (!isPathItem(target)) return { ok: false, error: `Not a Path Item Object: ${ref}` }
  const named = resolvePathItem(target, document, followed)
  if (!named.ok) return named
  const parameters = joinParameters(document, own.parameters, named.value.parameters)
  return {
    ok: true,
    value: { ...named.value, ...own, ...(parameters.length > 0 && { parameters }) },
  }
}

/**
 * The Path Items of `items`, by the path that `pathOf` gives a key, each as
 * {@link resolvePathItem} reads it. One whose `$ref` cannot be followed is left as it is
 * written, for `checkReferences` to stop the run at.
 */
function readPathItems(
  items: { readonly [key: string]: unknown },
  document: OpenAPI,
  pathOf: (key: string) => string | undefined,
): { readonly [path: string]: PathItem } {
  return Object.fromEntries(
    Object.entries(items).flatMap(([key, pathItem]) => {
      const path = pathOf(key)
      if (path === undefined || !isRecord(pathItem)) return []
      const resolved = resolvePathItem(pathItem, document)
      return [[path, resolved.ok ? resolved.value : pathItem]]
    }),
  )
}

/**
 * The Path Items of the document, by path, their references followed. `paths` is optional (a
 * document may hold only `webhooks`), and beside its paths, which start with `/`, it may carry
 * specification extensions, which are no Path Item whatever they hold (`x-context-root: /api`,
 * `x-internal: null`): only what is under a path is read.
 */
export function pathItemsOf(openapi: OpenAPI) {
  return readPathItems(openapi.paths ?? {}, openapi, (key) =>
    key.startsWith('/') ? key : undefined,
  )
}

/** The OAS 3.1 webhooks of the document, by the path each is served at (`/<name>`). */
export function webhooksOf(openapi: OpenAPI) {
  return readPathItems(openapi.webhooks ?? {}, openapi, (name) => `/${name}`)
}

function makeRoutes(path: string, pathItem: PathItem): readonly Route[] {
  return HTTP_METHODS.flatMap((method) => {
    const operation = pathItem[method]
    return operation !== undefined
      ? [{ method, path, operation, parameters: pathItem.parameters ?? [] }]
      : []
  })
}

/**
 * `/users/{id}` → group `users`; `/` → `__root`. One group per handler file. The first segment
 * is written in kebab case (`/realTimeEvents` → `real-time-events`); a segment with no ASCII letter or digit, which
 * kebab case would leave empty, is lowercased rather than taken for the root.
 */
export function makeHandlerFileName(path: string) {
  const segment = path.split('/').find(Boolean)
  if (segment === undefined) return '__root'
  const kebab = toKebabCase(segment)
  return kebab === '' ? segment.toLowerCase() : kebab
}

/**
 * The group of every path of the document, as `makeHandlerFileName` names it, but for a first
 * segment that is a parameter and would share its kebab-case name with a static one
 * (`/{user}` beside `/user`, `/{org_id}` beside `/org-id`): it keeps its lowercased name
 * (`{user}`), a group of its own. In one group, and so one handler file, the parameter route
 * would answer for the static one, or the static one be registered behind the parameter
 * routes of other files.
 */
export function nameHandlerFiles(openapi: OpenAPI) {
  const statics = new Set(
    Object.keys(pathItemsOf(openapi))
      .filter((path) => !isParameterPath(path))
      .map(makeHandlerFileName),
  )
  return (path: string) => {
    const name = makeHandlerFileName(path)
    return isParameterPath(path) && statics.has(name)
      ? (path.split('/').find(Boolean) ?? name).toLowerCase()
      : name
  }
}

export function collectRoutes(openapi: OpenAPI) {
  const nameOf = nameHandlerFiles(openapi)
  return Object.entries(pathItemsOf(openapi)).reduce((groups, [path, pathItem]) => {
    const routes = makeRoutes(path.replaceAll(/\{([^}]+)\}/gu, ':$1'), pathItem)
    const name = nameOf(path)
    return routes.length > 0 ? groups.set(name, [...(groups.get(name) ?? []), ...routes]) : groups
  }, new Map<string, readonly Route[]>())
}

export function collectWebhookRoutes(openapi: OpenAPI) {
  return Object.entries(webhooksOf(openapi)).flatMap(([path, pathItem]) =>
    makeRoutes(path, pathItem),
  )
}
