import type { OpenAPI, Operation, Parameter, PathItem, Reference } from 'oas-truth'
import { isRecord, schemaRefToName } from 'oas-truth'

import { isParameterPath, toKebabCase } from '../utils/index.js'

/**
 * The methods a route is written for. `head` is not one of them: Hono answers a HEAD request
 * with the GET route of its path, the body left out, before any route is matched, so a handler
 * registered for HEAD is never called (https://hono.dev/docs/guides/best-practices).
 */
const HTTP_METHODS = ['get', 'put', 'post', 'delete', 'options', 'patch', 'trace'] as const

export type Route = {
  readonly method: (typeof HTTP_METHODS)[number]
  /** Hono path (`/users/:id`). */
  readonly path: string
  readonly operation: Operation
  /** Path Item level parameters, shared by every operation under the path. */
  readonly parameters: readonly (Parameter | Reference)[]
}

function isInline<T extends object>(value: T | Reference): value is T {
  return !('$ref' in value && typeof value.$ref === 'string')
}

function isPath(key: string): key is `/${string}` {
  return key.startsWith('/')
}

/**
 * The Path Items of the document, by path. `paths` is optional (a document may hold only
 * `webhooks`), and beside its paths, which start with `/`, it may carry specification
 * extensions, which are no Path Item whatever they hold (`x-context-root: /api`,
 * `x-internal: null`): only what is under a path is read.
 */
export function pathItemsOf(openapi: OpenAPI): { readonly [path: string]: PathItem } {
  const paths = openapi.paths ?? {}
  return Object.fromEntries(
    Object.keys(paths).flatMap((path) => {
      if (!isPath(path)) return []
      const pathItem = paths[path]
      return isRecord(pathItem) ? [[path, pathItem]] : []
    }),
  )
}

/**
 * Follows a Path Item's local `$ref` into `components.pathItems` (`undefined` when it does not
 * resolve). oas-truth follows the references of the other Objects of a route
 * (`resolveParameter`, `resolveRequestBody`, `resolveResponse`).
 */
function resolveRef<T extends object>(
  value: T | Reference,
  map: { readonly [k: string]: T } | undefined,
): T | undefined {
  if (isInline(value)) return value
  return value.$ref === undefined ? undefined : map?.[schemaRefToName(value.$ref)]
}

function makeRoutes(path: string, rawPathItem: PathItem, openapi: OpenAPI): readonly Route[] {
  const pathItem = resolveRef(rawPathItem, openapi.components?.pathItems)
  if (pathItem === undefined) return []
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
    const routes = makeRoutes(path.replaceAll(/\{([^}]+)\}/gu, ':$1'), pathItem, openapi)
    const name = nameOf(path)
    return routes.length > 0 ? groups.set(name, [...(groups.get(name) ?? []), ...routes]) : groups
  }, new Map<string, readonly Route[]>())
}

/** OAS 3.1 webhooks, each served as `/<name>`. */
export function collectWebhookRoutes(openapi: OpenAPI) {
  return Object.entries(openapi.webhooks ?? {}).flatMap(([name, pathItem]) =>
    isRecord(pathItem) ? makeRoutes(`/${name}`, pathItem, openapi) : [],
  )
}
