import path from 'node:path'

import { Effect } from 'effect'
import type { OpenAPI } from 'oas-truth'

import { readdir, readFile } from '../file/index.js'
import type { Route } from '../helper/operations.js'
import { collectRoutes, collectWebhookRoutes } from '../helper/operations.js'
import type { HandlerName } from '../merge/index.js'
import {
  chainedCalls,
  handlerRouteKeys,
  isCarriedWhole,
  mergeRouteBodies,
  writtenHandlers,
} from '../merge/index.js'
import { freeFileName, looseName, toOperationVarName } from '../utils/index.js'
import type { Layout, TakibiHonoConfig } from './layout.js'
import { LayoutError } from './layout.js'

/** The groups of the handlers directory and the file each is written to. */
export type HandlerFiles = {
  /** The routes of each group (a first path segment), by its name. */
  readonly groups: ReadonlyMap<string, readonly Route[]>
  /** The file of each group, without `.ts` (see {@link matchHandlerFiles}). */
  readonly fileOf: ReadonlyMap<string, string>
  /** The handler files already in the directory, without `.ts`, sorted, with their code. */
  readonly existing: ReadonlyMap<string, string>
  /**
   * The existing files no handler is carried from: `webhooks` when it holds the handlers of
   * webhooks the document no longer has (see {@link resolveHandlerFiles}).
   */
  readonly retired: ReadonlySet<string>
}

/**
 * The line of the handlers barrel that says `webhooks.ts` is the file of the webhooks, which
 * the barrel does not export: written while that file holds webhooks, so that the next run
 * knows it for theirs once the document has none.
 */
export const WEBHOOKS_MARKER = '// webhooks.ts holds the webhooks, and is not exported here.'

/** Whether the handlers barrel (`code`, `null` when there is none) has {@link WEBHOOKS_MARKER}. */
function hasWebhooksMarker(code: string | null) {
  return code?.split('\n').some((line) => line.trim() === WEBHOOKS_MARKER) === true
}

/**
 * Whether the handlers barrel (`code`, `null` when there is none) exports `webhooks.ts`. It
 * lists the file of every path group, and never the file of the webhooks.
 */
function barrelExportsWebhooks(code: string | null) {
  return code !== null && /from\s*(['"])\.\/webhooks(?:\.[cm]?[jt]s)?\1/u.test(code)
}

/**
 * The file of each group: the file named as the group when there is one, else an existing file
 * whose name matches once case and what is no letter or digit are ignored (`realtimeevents.ts`
 * for `real-time-events`, `v1.0.ts` for `v1-0`, `{org_id}.ts` for `org-id`, or a file renamed
 * by hand), else the group's own name. A project whose files were written lowercased, before
 * kebab case, keeps them. No file is taken twice.
 *
 * `reserved` are the files of the handlers directory that are no group's (the barrel `index`,
 * `webhooks`), which `existing` does not list. A group of such a name
 * (`/index`, or `/_index` and `/{index}` in kebab case) is written to that name behind `__`
 * (`__index.ts`, which still exports `indexHandler`) rather than over the reserved file.
 */
function matchHandlerFiles(
  names: readonly string[],
  existing: readonly string[],
  reserved: readonly string[],
) {
  const exact = new Set(names.filter((name) => existing.includes(name)))
  // A group of a reserved name finds its `__` file only by the loose match, so it looks first:
  // a group added later (`/_index` beside `/index`) does not take that file from it.
  const ordered = [
    ...names.filter((name) => reserved.includes(name)),
    ...names.filter((name) => !reserved.includes(name)),
  ]
  const matched = ordered.reduce((files, name) => {
    if (exact.has(name)) return files.set(name, name)
    const taken = new Set([...exact, ...files.values()])
    const loose = looseName(name)
    const found = existing.find((file) => !taken.has(file) && looseName(file) === loose)
    if (found !== undefined) return files.set(name, found)
    const used = new Set([...reserved, ...names.filter((other) => other !== name), ...taken])
    return files.set(name, reserved.includes(name) ? freeFileName(`__${name}`, used) : name)
  }, new Map<string, string>())
  return new Map(names.map((name) => [name, matched.get(name) ?? name]))
}

/**
 * The handler files that hold a route whose first segment is a path parameter (`/{slug}`,
 * `/{org_id}/items`). Such a route matches the first segment of every other group, so the app
 * entry registers these files after the others (`makeAppCode`).
 */
export function parameterFiles(files: HandlerFiles) {
  return [...files.groups]
    .filter(([, routes]) =>
      routes.some((route) => route.path.split('/').find(Boolean)?.includes(':') === true),
    )
    .map(([group]) => files.fileOf.get(group) ?? group)
}

/**
 * Reads the handlers directory and works out the file of every group.
 *
 * `webhooks.ts` is the file of the webhooks and, without them, may be the file of a path group
 * named so (`/webhooks`). Which of the two it was the last run writes in the handlers barrel,
 * which exports the file of a group, and marks the file of the webhooks ({@link WEBHOOKS_MARKER}). A file of webhooks the
 * document no longer has is retired: no group takes it or the handlers in it, and a group
 * named so is written beside it (`__webhooks.ts`), so that a new route does not answer with the
 * handler of a webhook that had its method and path (#252). A file of a group, where the
 * document now has webhooks and still has the group, or a webhook on a route of the file, stops
 * the run: the handlers of the group would be merged into the webhooks. The barrel is written on
 * every run, empty without groups; a project with none (one an older version wrote) has its
 * `webhooks.ts` read as it always was.
 */
export function resolveHandlerFiles(
  openapi: OpenAPI,
  config: TakibiHonoConfig,
  layout: Layout,
  routeNames: readonly HandlerName[],
) {
  return Effect.gen(function* () {
    const { handlersDir } = layout
    const groups = collectRoutes(openapi)
    const webhooks = config.openapi === true && collectWebhookRoutes(openapi).length > 0
    const entries = yield* readdir(handlersDir)
    const barrel = entries.includes('index.ts')
      ? yield* readFile(path.join(handlersDir, 'index.ts'))
      : null
    const names = entries
      .filter((entry) => entry.endsWith('.ts'))
      .filter((entry) => entry !== 'index.ts')
      .map((entry) => entry.slice(0, -'.ts'.length))
      .toSorted()
    const codes = yield* Effect.forEach(names, (name) =>
      Effect.map(readFile(path.join(handlersDir, `${name}.ts`)), (code) => [name, code] as const),
    )
    const hasFile = names.includes('webhooks')
    const groupFile = hasFile && barrelExportsWebhooks(barrel)
    if (webhooks && groupFile) {
      // The group still in the document would lose the file to the webhooks, and a webhook on
      // a route of the file would take the handler of that route.
      const code = codes.find(([name]) => name === 'webhooks')?.[1]
      // A handler file of `split: 'handlers'` declares the handler of each route under its
      // name: the name of a path's route, or the one a webhook's route is declared under.
      const webhookNames = collectWebhookRoutes(openapi).map((route) => ({
        method: route.method,
        path: route.path,
        name: toOperationVarName(route.method, route.path),
      }))
      const keys =
        code === null || code === undefined
          ? undefined
          : handlerRouteKeys(code, [...routeNames, ...webhookNames])
      const taken = [...matchHandlerFiles([...groups.keys()], names, ['index']).values()].includes(
        'webhooks',
      )
      const collides = collectWebhookRoutes(openapi).some(
        (route) => keys === undefined || keys.has(`${route.method}:${route.path}`),
      )
      if (taken || collides) {
        return yield* new LayoutError({
          message: `${path.join(handlersDir, 'webhooks.ts')} holds the handlers of the path group webhooks, and the document now has webhooks, whose handlers are written to that file. Rename it to __webhooks.ts, where the handlers of the group are written beside the webhooks, and run again. If it holds the webhooks, ${path.join(handlersDir, 'index.ts')} is not the barrel takibi-hono writes (an older version, or written by hand): remove it and run again.`,
        })
      }
    }
    // Only a barrel that says so marks the file as the webhooks': a file of a group may be
    // missing from it too, kept by an earlier run for a helper of the user's.
    const retired = !webhooks && hasFile && !groupFile && hasWebhooksMarker(barrel)
    const reserved = webhooks || retired
    const files: HandlerFiles = {
      groups,
      fileOf: matchHandlerFiles(
        [...groups.keys()],
        names.filter((name) => !(reserved && name === 'webhooks')),
        ['index', ...(reserved ? ['webhooks'] : [])],
      ),
      existing: new Map(
        codes.flatMap(([name, code]) =>
          code === null || (webhooks && name === 'webhooks') ? [] : [[name, code]],
        ),
      ),
      retired: new Set(retired ? ['webhooks'] : []),
    }
    return files
  })
}

/**
 * Carries into the generated code of each group (`generated`) the handlers its routes have in
 * other existing files, found by method and path, or by the name a file declares the handler
 * of a route under (`names`): a project whose files were written before
 * kebab case can have a route move to another file (`/user_profiles` and `/user-profiles` are one group in kebab case,
 * `/userProfiles` and `/userprofiles` two). The imports and
 * helpers the handlers use come with them (`mergeRouteBodies`).
 *
 * Answers the code of each group and the files no group takes that must not be deleted: one
 * that does not parse, one that still holds a helper that was not carried, and one whose
 * handlers could not be carried because the file they go to does not parse (its merge keeps it
 * as it is until it parses again). Every other file no group takes is deleted.
 */
export function carryMovedRoutes(
  files: HandlerFiles,
  generated: ReadonlyMap<string, string>,
  names: readonly HandlerName[],
) {
  const claimed = new Set(files.fileOf.values())
  const keysOf = new Map(
    [...files.existing].map(([file, code]) => [file, handlerRouteKeys(code, names)] as const),
  )
  const groupKeys = new Map(
    [...generated].map(
      ([group, code]) => [group, [...(handlerRouteKeys(code, names) ?? [])]] as const,
    ),
  )
  const holds = (file: string, group: string) =>
    (groupKeys.get(group) ?? []).some((key) => keysOf.get(file)?.has(key) === true)
  const ownOf = (group: string) => files.fileOf.get(group) ?? group
  const broken = (file: string) => files.existing.has(file) && keysOf.get(file) === undefined
  const codes = new Map(
    [...generated].map(([group, code]) => {
      const own = ownOf(group)
      if (broken(own)) return [group, code] as const
      const ownCode = files.existing.get(own)
      const carried = [...files.existing]
        .filter(
          ([file]) =>
            file !== own && !files.retired.has(file) && !broken(file) && holds(file, group),
        )
        .reduce((result, [, source]) => mergeRouteBodies(source, result, ownCode, names), code)
      return [group, carried] as const
    }),
  )
  const groups = [...generated.keys()]
  const kept = [...files.existing]
    .filter(([file]) => !claimed.has(file))
    .filter(
      ([file, code]) =>
        groups.some(
          (group) => broken(ownOf(group)) && !files.retired.has(file) && holds(file, group),
        ) || !isCarriedWhole(code, [...codes.values()], names),
    )
    .map(([file]) => file)
  return { codes, kept }
}

/**
 * Fails when the handlers are to be written inline (`defineHandler` without `split`) and the
 * handlers directory still holds handler files with handlers: those of an app generated with
 * handler files, which was what `defineHandler: {}` wrote before `defineHandler.split`, each
 * a Hono with its routes, and those of `layout: 'single'`, each handler declared under the name
 * of its route (`routeNames`) for the entry to register. Their handlers are the user's, and the
 * inline app would start from stubs beside them.
 */
export function checkNoHandlerFiles(layout: Layout, routeNames: readonly HandlerName[]) {
  return Effect.gen(function* () {
    const { handlersDir } = layout
    const entries = yield* readdir(handlersDir)
    const names = entries
      .filter((entry) => entry.endsWith('.ts') && entry !== 'index.ts')
      .toSorted()
    const codes = yield* Effect.forEach(names, (name) => readFile(path.join(handlersDir, name)))
    const held = names.filter((_, index) => {
      const code = codes[index]
      return code !== null && code !== undefined && handlerRouteKeys(code, routeNames)?.size !== 0
    })
    if (held.length > 0) {
      yield* new LayoutError({
        message: `defineHandler writes the handlers inline in ${layout.app}, and ${handlersDir} holds handler files (${held.join(', ')}). Set defineHandler: { split: true } or { split: 'handlers' } to keep a handler file per first path segment, or move their handlers and delete the files to have them inline.`,
      })
    }
  })
}

/**
 * Fails when the handlers are to be written in handler files and the app entry holds handlers
 * of the user's inline, as `defineHandler` without `split` writes them, each declared under the
 * name of its route (`routeNames`). An entry that mounts handler files declares no handler, so
 * its regeneration would drop theirs while the handler files start from stubs. A handler that
 * is still the stub holds nothing of the user's.
 */
export function checkNoInlineHandlers(layout: Layout, routeNames: readonly HandlerName[]) {
  return Effect.gen(function* () {
    const code = yield* readFile(layout.app)
    const held = code === null ? [] : writtenHandlers(code, routeNames)
    if (held.length > 0) {
      yield* new LayoutError({
        message: `The handlers are written in handler files in ${layout.handlersDir}, and ${layout.app} holds handlers written inline (${held.join(', ')}), which it would no longer declare. Set defineHandler: {} to keep them inline, or empty them (async (c) => {}) and run again to have the handler files, then move what they held into them.`,
      })
    }
  })
}

/**
 * Fails when the handler files are to export the handler of each route (`split: 'handlers'`)
 * and one of them has something of the user's on its Hono beside the routes of the document
 * (`routeNames`): a middleware (`.use(auth)`), an error handler, a sub-app. Such a file has no
 * Hono, and a route would answer without the middleware in front of it. What stands in front of
 * one handler goes with that handler.
 */
export function checkNoChainedCalls(layout: Layout, routeNames: readonly HandlerName[]) {
  return Effect.gen(function* () {
    const { handlersDir } = layout
    const entries = yield* readdir(handlersDir)
    const names = entries
      .filter((entry) => entry.endsWith('.ts') && entry !== 'index.ts')
      .toSorted()
    const codes = yield* Effect.forEach(names, (name) => readFile(path.join(handlersDir, name)))
    const held = names.flatMap((name, index) => {
      const code = codes[index]
      const calls = code === null || code === undefined ? [] : chainedCalls(code, routeNames)
      return calls.length === 0 ? [] : [`${name}: ${[...new Set(calls)].join(', ')}`]
    })
    if (held.length > 0) {
      yield* new LayoutError({
        message: `defineHandler: { split: 'handlers' } writes handler files that export their handlers and have no Hono, and ${handlersDir} holds files with more than routes on theirs (${held.join('; ')}), which would be lost. Move that to ${layout.app}, in front of the routes it is for, or set defineHandler: { split: true } to keep a Hono per handler file.`,
      })
    }
  })
}
