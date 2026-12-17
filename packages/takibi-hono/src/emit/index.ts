import path from 'node:path'

import { Effect } from 'effect'

import { WriteOptions } from '../context/index.js'
import { mkdir, readFile, writeFile } from '../file/index.js'
import { fmt } from '../format/index.js'
import { completeSpecifier, fullySpecify } from '../helper/specifier.js'

/**
 * Formats generated source and writes it to `output`, creating its directory on the way, as the
 * `WriteOptions` of the run ask.
 *
 * Under a fully specified import style (a `#` `pathAlias`) the specifiers of a module are
 * completed to their files first, and the file is recorded for the pass that completes the
 * ones whose target is written later.
 */
export function emit(code: string, output: string) {
  return Effect.gen(function* () {
    const write = yield* WriteOptions
    const [formatted] = yield* Effect.all([fmt(code, write.format), mkdir(path.dirname(output))], {
      concurrency: 'unbounded',
    })
    const style = write.importStyle
    const isModule = style?.fullySpecified === true && output.endsWith('.ts')
    if (isModule) style.written?.add(output)
    yield* writeFile(
      output,
      isModule ? yield* fullySpecify(formatted, output, style.alias) : formatted,
    )
  })
}

/**
 * Writes `code` into a file that may hold the user's code too: one there takes it as `merge`
 * merges them, and is written only when that changes it — or under a fully specified import
 * style, where writing is what completes its specifiers. A new file is `code` alone.
 */
export function emitMerged(
  code: string,
  output: string,
  merge: (existing: string, code: string) => string,
) {
  return Effect.gen(function* () {
    const existing = yield* readFile(output)
    const merged = existing === null ? code : merge(existing, code)
    if (merged !== existing || (yield* WriteOptions).importStyle?.fullySpecified === true) {
      yield* emit(merged, output)
    }
  })
}

/**
 * The specifier a module written to `output` imports `specifier` with, as the run writes its
 * modules: completed to the file it names under a fully specified import style (a `#`
 * `pathAlias`), as `emit` completes the module's own, and as it is otherwise.
 */
export function specifyImport(specifier: string, output: string) {
  return Effect.gen(function* () {
    const style = (yield* WriteOptions).importStyle
    return style?.fullySpecified === true
      ? yield* completeSpecifier(specifier, output, style.alias)
      : specifier
  })
}
