import path from 'node:path'

import { Effect, FileSystem } from 'effect'

import { parseSource } from './syntax.js'

/** The alias a `#` `pathAlias` stands for: its prefix and the directory it maps. */
type Alias = { readonly prefix: string; readonly directory: string }

/** A specifier that already names a file by its extension. */
function hasExtension(specifier: string) {
  return /\.[cm]?[jt]sx?$|\.json$/u.test(specifier)
}

/** The path a specifier in `file` stands for, when it is relative or under the alias. */
function targetOf(specifier: string, file: string, alias: Alias | undefined) {
  if (specifier === '.' || specifier === '..' || /^\.\.?\//u.test(specifier)) {
    return path.resolve(path.dirname(file), specifier)
  }
  if (alias === undefined) return undefined
  // `#/` names the directory the alias stands for; `#/handlers` a path inside it.
  const bare = alias.prefix.replace(/\/$/u, '')
  if (specifier === bare) return alias.directory
  return specifier.startsWith(`${bare}/`)
    ? path.join(alias.directory, specifier.slice(bare.length + 1))
    : undefined
}

/**
 * `specifier`, as `file` writes it, completed to the file it names: `X` → `X.ts` when that file
 * exists, `X/index.ts` when that does. One of a package, one with an extension and one that
 * names nothing on disk is answered as it is.
 */
export function completeSpecifier(specifier: string, file: string, alias: Alias | undefined) {
  return Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const isFile = (candidate: string) =>
      fs.stat(candidate).pipe(
        Effect.map((info) => info.type === 'File'),
        Effect.orElseSucceed(() => false),
      )
    if (hasExtension(specifier)) return specifier
    const target = targetOf(specifier, file, alias)
    if (target === undefined) return specifier
    if (yield* isFile(`${target}.ts`)) return `${specifier}.ts`
    return (yield* isFile(path.join(target, 'index.ts')))
      ? `${specifier.replace(/\/$/u, '')}/index.ts`
      : specifier
  })
}

/**
 * `code` with every relative and alias specifier that names a TypeScript module completed to
 * its file (`completeSpecifier`). A module that does not parse is left as it is.
 */
export function fullySpecify(code: string, file: string, alias: Alias | undefined) {
  return Effect.gen(function* () {
    const { program, errors } = parseSource(code)
    if (errors.length > 0) return code
    const sources = program.body.flatMap((statement) =>
      (statement.type === 'ImportDeclaration' ||
        statement.type === 'ExportAllDeclaration' ||
        statement.type === 'ExportNamedDeclaration') &&
      statement.source !== null
        ? [statement.source]
        : [],
    )
    const edits = yield* Effect.forEach(sources, (source) =>
      Effect.map(completeSpecifier(source.value, file, alias), (completed) => {
        const quote = code[source.start] ?? "'"
        return { start: source.start, end: source.end, text: `${quote}${completed}${quote}` }
      }),
    )
    return edits
      .toSorted((a, b) => b.start - a.start)
      .reduce(
        (text, edit) => `${text.slice(0, edit.start)}${edit.text}${text.slice(edit.end)}`,
        code,
      )
  })
}

/**
 * Completes the specifiers of the files a run wrote, now that every one of them exists: a file written
 * before the module it imports was there keeps that specifier as written until this pass.
 * `style` is the import style of the run's `WriteOptions`; with none there is nothing to complete.
 */
export function completeWritten(
  style:
    | {
        readonly fullySpecified: boolean
        readonly alias?: Alias
        readonly written?: Set<string>
      }
    | undefined,
) {
  return Effect.gen(function* () {
    if (style?.fullySpecified !== true || style.written === undefined) return
    yield* Effect.forEach([...style.written], (file) => completeFile(file, style.alias), {
      discard: true,
    })
  })
}

/** Completes the specifiers of one written file; a file that is gone is left alone. */
function completeFile(file: string, alias: Alias | undefined) {
  return Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const code = yield* fs.readFileString(file).pipe(Effect.orElseSucceed(() => null))
    if (code === null) return
    const completed = yield* fullySpecify(code, file, alias)
    if (completed !== code) yield* fs.writeFileString(file, completed)
  })
}
