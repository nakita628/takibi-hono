import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import { Effect } from 'effect'
import { afterEach, describe, expect, it } from 'vite-plus/test'

import { completeSpecifier, completeWritten, fullySpecify } from './specifier.js'

let tmpDir = ''

afterEach(() => {
  if (tmpDir !== '') fs.rmSync(tmpDir, { recursive: true, force: true })
  tmpDir = ''
})

/** A directory holding `files`, each with an empty module. */
function setup(files: readonly string[]) {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'takibi-hono-specifier-'))
  for (const file of files) {
    fs.mkdirSync(path.dirname(path.join(tmpDir, file)), { recursive: true })
    fs.writeFileSync(path.join(tmpDir, file), 'export {}\n')
  }
  return tmpDir
}

/** The alias `#/` standing for `src` of `dir`. */
function aliasOf(dir: string) {
  return { prefix: '#/', directory: path.join(dir, 'src') }
}

/** An entry written before the module it re-exports, then that module, and the pass after. */
function completeOutOfOrder(dir: string, style: Parameters<typeof completeWritten>[0]) {
  return Effect.gen(function* () {
    const entry = path.join(dir, 'src/index.ts')
    fs.writeFileSync(entry, "export * from './handlers'\n")
    fs.writeFileSync(path.join(dir, 'src/handlers/index.ts'), 'export {}\n')
    yield* completeWritten(style)
    return fs.readFileSync(entry, 'utf8')
  })
}

describe('completeSpecifier', () => {
  it.each([
    ['a file', './pets', './pets.ts'],
    ['a directory', '../lib', '../lib/index.ts'],
    ['a module under the alias', '#/components/schemas', '#/components/schemas.ts'],
    ['a directory under the alias', '#/handlers', '#/handlers/index.ts'],
    ['a package', 'hono/client', 'hono/client'],
    ['a specifier with an extension', './pets.ts', './pets.ts'],
    ['a module that is not there', './missing', './missing'],
  ])('answers %s', async (_name, specifier, expected) => {
    const dir = setup(['src/handlers/pets.ts', 'src/lib/index.ts', 'src/components/schemas.ts'])
    fs.writeFileSync(path.join(dir, 'src/handlers/index.ts'), 'export {}\n')
    const file = path.join(dir, 'src/handlers/index.ts')
    await expect(
      Effect.runPromise(
        Effect.provide(completeSpecifier(specifier, file, aliasOf(dir)), NodeFileSystem.layer),
      ),
    ).resolves.toBe(expected)
  })
})

describe('fullySpecify', () => {
  // A file gets its extension, a directory its index.ts.
  it('completes relative specifiers to the file they name', async () => {
    const dir = setup(['src/handlers/pets.ts', 'src/lib/index.ts'])
    const code = [
      "export * from './pets'",
      "import { client } from '../lib'",
      "export { a } from './pets'",
      "import type { B } from './pets'",
    ].join('\n')
    await expect(
      Effect.runPromise(
        Effect.provide(
          fullySpecify(code, path.join(dir, 'src/handlers/index.ts'), undefined),
          NodeFileSystem.layer,
        ),
      ),
    ).resolves.toBe(
      [
        "export * from './pets.ts'",
        "import { client } from '../lib/index.ts'",
        "export { a } from './pets.ts'",
        "import type { B } from './pets.ts'",
      ].join('\n'),
    )
  })

  it('completes specifiers under the alias', async () => {
    const dir = setup(['src/handlers/index.ts', 'src/components/schemas.ts', 'src/index.ts'])
    const code = [
      "import { h } from '#/handlers'",
      "import { s } from '#/components/schemas'",
      "import type { api } from '#/index'",
    ].join('\n')
    await expect(
      Effect.runPromise(
        Effect.provide(
          fullySpecify(code, path.join(dir, 'src/lib/client.ts'), aliasOf(dir)),
          NodeFileSystem.layer,
        ),
      ),
    ).resolves.toBe(
      [
        "import { h } from '#/handlers/index.ts'",
        "import { s } from '#/components/schemas.ts'",
        "import type { api } from '#/index.ts'",
      ].join('\n'),
    )
  })

  // The alias alone names the directory it stands for.
  it('completes the bare alias to the index of its directory', async () => {
    const dir = setup(['src/api/index.ts'])
    const nested = { prefix: '#/api/', directory: path.join(dir, 'src/api') }
    await expect(
      Effect.runPromise(
        Effect.provide(
          fullySpecify("import type { api } from '#/api'", path.join(dir, 'src/client.ts'), nested),
          NodeFileSystem.layer,
        ),
      ),
    ).resolves.toBe("import type { api } from '#/api/index.ts'")
  })

  it('completes . to ./index.ts', async () => {
    const dir = setup(['src/index.ts'])
    await expect(
      Effect.runPromise(
        Effect.provide(
          fullySpecify("import app from '.'", path.join(dir, 'src/x.ts'), undefined),
          NodeFileSystem.layer,
        ),
      ),
    ).resolves.toBe("import app from './index.ts'")
  })

  // Packages, specifiers with an extension and ones that name nothing on disk are not ours.
  it('leaves packages, extensions and missing targets as they are', async () => {
    const dir = setup(['src/pets.ts'])
    const code = [
      "import { Hono } from 'hono'",
      "import { a } from './pets.ts'",
      "import data from './data.json'",
      "import { m } from './missing'",
      "import { n } from '#/missing'",
    ].join('\n')
    await expect(
      Effect.runPromise(
        Effect.provide(
          fullySpecify(code, path.join(dir, 'src/x.ts'), aliasOf(dir)),
          NodeFileSystem.layer,
        ),
      ),
    ).resolves.toBe(code)
  })

  it('keeps the quote the source uses', async () => {
    const dir = setup(['src/pets.ts'])
    await expect(
      Effect.runPromise(
        Effect.provide(
          fullySpecify('export * from "./pets"', path.join(dir, 'src/x.ts'), undefined),
          NodeFileSystem.layer,
        ),
      ),
    ).resolves.toBe('export * from "./pets.ts"')
  })

  it('leaves a module that does not parse as it is', async () => {
    const dir = setup(['src/pets.ts'])
    const code = "export * from './pets'\nconst = ;"
    await expect(
      Effect.runPromise(
        Effect.provide(
          fullySpecify(code, path.join(dir, 'src/x.ts'), undefined),
          NodeFileSystem.layer,
        ),
      ),
    ).resolves.toBe(code)
  })
})

describe('completeWritten', () => {
  // A file written before the module it imports exists is completed once the run is over.
  it('completes a file written before its target', async () => {
    const dir = setup([])
    fs.mkdirSync(path.join(dir, 'src/handlers'), { recursive: true })
    await expect(
      Effect.runPromise(
        Effect.provide(
          completeOutOfOrder(dir, {
            fullySpecified: true,
            written: new Set([path.join(dir, 'src/index.ts')]),
          }),
          NodeFileSystem.layer,
        ),
      ),
    ).resolves.toBe("export * from './handlers/index.ts'\n")
  })

  it.each([
    ['no import style', undefined],
    ['a style that is not fully specified', { fullySpecified: false }],
  ])('leaves the files as written under %s', async (_name, style) => {
    const dir = setup([])
    fs.mkdirSync(path.join(dir, 'src/handlers'), { recursive: true })
    await expect(
      Effect.runPromise(Effect.provide(completeOutOfOrder(dir, style), NodeFileSystem.layer)),
    ).resolves.toBe("export * from './handlers'\n")
  })
})
