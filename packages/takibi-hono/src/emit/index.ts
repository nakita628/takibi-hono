import path from 'node:path'

import { Effect } from 'effect'

import { WriteOptions } from '../context/index.js'
import { mkdir, writeFile } from '../file/index.js'
import { fmt } from '../format/index.js'
import { fullySpecify } from '../helper/specifier.js'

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
