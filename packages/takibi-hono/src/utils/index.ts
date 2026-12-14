// Functions that stand alone: each takes its input and returns its output, and depends on no
// import, no constant of the module and no other function. One that needs any of them belongs
// in `helper/`. `custom/utils-self-contained` (lint/custom.js) holds the module to that.
/**
 * A path segment in kebab case: every run of what is no letter or digit is a word break, and so
 * is a change of case, an acronym being one word. `realTimeEvents` as `real-time-events`,
 * `userAPIKeys` as `user-api-keys`, `user_profiles` as `user-profiles`. As hono-takibi names its
 * handler files.
 */
export function toKebabCase(segment: string) {
  return segment
    .replaceAll(/\{([^}]+)\}/gu, '$1')
    .replaceAll(/[^0-9A-Za-z]+/gu, '-')
    .replaceAll(/([a-z0-9])([A-Z])/gu, '$1-$2')
    .replaceAll(/([A-Z])([A-Z][a-z])/gu, '$1-$2')
    .replaceAll(/^-+|-+$/gu, '')
    .toLowerCase()
}

/** Whether the first segment of `path` holds a path parameter (`/{slug}`, `/{org_id}/items`). */
export function isParameterPath(path: string) {
  return path.split('/').find(Boolean)?.includes('{') === true
}

/**
 * A name free of the ones taken: `base` itself, or `base` followed by the first number from 2
 * on that no one has. What a generated file binds for itself (`app`) is named this way, so
 * that a group of the same name keeps it.
 */
export function freeName(base: string, taken: Iterable<string>) {
  const names = new Set(taken)
  const free = (n: number): string => (names.has(`${base}${n}`) ? free(n + 1) : `${base}${n}`)
  return names.has(base) ? free(2) : base
}

/** The `index.ts` of a directory: one `export * from` per file, in the order given. */
export function makeBarrel(fileNames: readonly string[]) {
  return fileNames.map((name) => `export*from'./${name}'`).join('\n')
}

/** `books` to `Books`, and `__root` to `__Root`: the letter is what is capitalized. */
export function capitalizeFirst(name: string) {
  return name.replace(
    /^([_$]*)(.)/u,
    (_, lead: string, first: string) => `${lead}${first.toUpperCase()}`,
  )
}

/**
 * The handler of one operation, as hono-takibi names a route: the method, then the path in
 * PascalCase. `('post', '/users/:id')` → `postUsersIdHandler`, `('get', '/')` → `getHandler`,
 * and a trailing slash adds `Index`.
 */
export function toOperationVarName(method: string, path: string) {
  const index = path !== '/' && path.endsWith('/') ? 'Index' : ''
  const words = path
    .replaceAll(/[^A-Za-z0-9]+/gu, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('')
  return `${method}${words}${index}Handler`
}

/**
 * `users` → `usersHandler`, `real-time-events` → `realTimeEventsHandler`, `__root` →
 * `__rootHandler` as hono-takibi names it: what is no letter or digit is a word break, and a word keeps its case (a file
 * renamed by hand to `realTimeEvents.ts` exports `realTimeEventsHandler`), but for a leading
 * capital or acronym, which is lowercased (`APIKeys` → `apiKeysHandler`, `URLs` → `urlsHandler`).
 */
export function toHandlerVarName(fileName: string) {
  if (fileName === '__root') return '__rootHandler'
  const [first = '', ...rest] = fileName
    .replaceAll(/[^A-Za-z0-9]+/gu, ' ')
    .trim()
    .split(' ')
  const head = first.replace(/^[A-Z]+(?=s?(?:[^A-Za-z]|$))|^[A-Z]+(?=[A-Z][a-z])|^[A-Z]/u, (caps) =>
    caps.toLowerCase(),
  )
  const base = `${head}${rest.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join('')}`
  // A path segment can start with a digit (`/2010-04-01`).
  return `${/^[0-9]/u.test(base) ? '_' : ''}${base}Handler`
}

/**
 * A handler file name with its case and everything that is no letter or digit ignored:
 * `real-time-events` as `realtimeevents`, `v1.0` as `v10`, `{user_id}` as `userid`. The root
 * keeps its own name, so that it never takes `root.ts`, and so does a name with no letter or
 * digit, which would read as every other such name.
 */
export function looseName(name: string) {
  if (name === '__root') return name
  const loose = name.replaceAll(/[^\p{L}\p{N}]/gu, '').toLowerCase()
  return loose === '' ? name : loose
}

/** `name`, behind as many more `_` as it takes to be none of `used`. */
export function freeFileName(name: string, used: ReadonlySet<string>): string {
  return used.has(name) ? freeFileName(`_${name}`, used) : name
}

/** A path as a module specifier: POSIX separators, no `.ts`, no trailing `index`. */
export function toSpecifier(file: string) {
  return file
    .replaceAll('\\', '/')
    .replace(/\.ts$/u, '')
    .replace(/(?:^|\/)index$/u, '')
}

/**
 * `code` with each `[start, end, text]` range replaced, applied right-to-left so that earlier
 * indices are not invalidated.
 */
export function applyRangeOps(
  code: string,
  ops: readonly (readonly [start: number, end: number, text: string])[],
) {
  return [...ops]
    .toSorted(([a], [b]) => b - a)
    .reduce((acc, [start, end, text]) => acc.slice(0, start) + text + acc.slice(end), code)
}

/** A function that calls `callback` once, `delayMs` after the last time it was called. */
export function debounce(delayMs: number, callback: () => void) {
  const pending: { timer: ReturnType<typeof setTimeout> | undefined } = { timer: undefined }
  return () => {
    clearTimeout(pending.timer)
    pending.timer = setTimeout(callback, delayMs)
  }
}
