// A `#` pathAlias (cases/hash-alias: the petstore with `pathAlias: '#src/'`, and seed/package.json
// mapping `#src/*` to `src/*`). package.json `imports` is what Node resolves, and Node neither
// searches for an extension nor resolves a directory to its index.ts, so the generated files
// import one another fully specified. The case's type check (under `nodenext`) proves that tsc
// resolves them; this file checks the specifiers, and that Node runs the app straight from the
// TypeScript sources, with no bundler in between.
import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vite-plus/test'

const root = path.resolve(import.meta.dirname, '../__app__/hash-alias')

function sources(dir: string): readonly string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : sources(file)
    return entry.name.endsWith('.ts') ? [file] : []
  })
}

/** The specifiers of a module that name another generated file: relative, or under the alias. */
function localSpecifiers(file: string) {
  return [...readFileSync(file, 'utf8').matchAll(/from '([.#][^']*)'/gu)].flatMap(([, s]) =>
    s === undefined ? [] : [s],
  )
}

describe('hash-alias: fully specified imports', () => {
  it('every import of a generated file names the file, by its extension', () => {
    const specifiers = sources(path.join(root, 'src')).flatMap(localSpecifiers)
    expect(specifiers).not.toStrictEqual([])
    expect(specifiers.filter((specifier) => !specifier.endsWith('.ts'))).toStrictEqual([])
  })

  it('imports under the alias inside the app directory, the app entry too, and the barrels by index.ts', () => {
    expect(localSpecifiers(path.join(root, 'src/handlers/pets.ts'))).toStrictEqual([
      '#src/components/schemas/index.ts',
    ])
    expect(localSpecifiers(path.join(root, 'src/handlers/index.ts'))).toContain('./pets.ts')
    // As hono-takibi: the entry imports its handlers, and the client the app, under the alias.
    expect(localSpecifiers(path.join(root, 'src/index.ts'))).toStrictEqual([
      '#src/handlers/index.ts',
    ])
    expect(localSpecifiers(path.join(root, 'src/lib/client.ts'))).toStrictEqual(['#src/index.ts'])
    expect(localSpecifiers(path.join(root, 'src/lib/rpc.ts'))).toStrictEqual(['#src/lib/client.ts'])
    expect(localSpecifiers(path.join(root, 'src/lib/index.ts'))).toStrictEqual(['./client.ts'])
  })
})

describe('hash-alias: runs on Node from the sources', () => {
  // Node strips the types and resolves every `#` and relative import itself.
  it('GET /api/pets answers from the handler its file exports, registered in the entry', () => {
    const script = [
      `const { default: app } = await import(${JSON.stringify(path.join(root, 'src/index.ts'))})`,
      `const response = await app.request('/api/pets?limit=5')`,
      'console.log(JSON.stringify({ status: response.status, body: await response.json() }))',
    ].join('\n')
    const result = spawnSync(
      process.execPath,
      ['--experimental-strip-types', '--input-type=module', '--eval', script],
      { encoding: 'utf8' },
    )
    // What Node wrote is compared too, so that a failure says why.
    expect({
      status: result.status,
      error: result.status === 0 ? '' : result.stderr,
    }).toStrictEqual({ status: 0, error: '' })
    expect(JSON.parse(result.stdout)).toStrictEqual({
      status: 200,
      body: { query: { limit: 5 }, header: {}, cookie: {} },
    })
  })
})
