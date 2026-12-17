import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import { Effect } from 'effect'
import { afterEach, describe, expect, it } from 'vite-plus/test'

import { WriteOptions } from '../context/index.js'
import { FormatError } from '../format/index.js'
import { emit, emitMerged, specifyImport } from './index.js'

const dirs: string[] = []

function tmpDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'takibi-hono-emit-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true })
})

describe('emit', () => {
  it('formats the code and writes it, creating the directory', async () => {
    const dir = path.join(tmpDir(), 'a', 'b')
    await Effect.runPromise(
      Effect.provide(emit('const x = "1";', path.join(dir, 'out.ts')), NodeFileSystem.layer),
    )
    expect(fs.readFileSync(path.join(dir, 'out.ts'), 'utf8')).toBe("const x = '1'\n")
  })

  it('completes the specifiers of a module and records it under a fully specified style', async () => {
    const dir = tmpDir()
    fs.writeFileSync(path.join(dir, 'pets.ts'), 'export {}\n')
    const output = path.join(dir, 'index.ts')
    const written = new Set<string>()
    await Effect.runPromise(
      emit("export * from './pets'", output).pipe(
        Effect.provideService(WriteOptions, { importStyle: { fullySpecified: true, written } }),
        Effect.provide(NodeFileSystem.layer),
      ),
    )
    expect(fs.readFileSync(output, 'utf8')).toBe("export * from './pets.ts'\n")
    expect([...written]).toStrictEqual([output])
  })

  it('writes the specifiers as they are without one', async () => {
    const dir = tmpDir()
    fs.writeFileSync(path.join(dir, 'pets.ts'), 'export {}\n')
    const output = path.join(dir, 'index.ts')
    await Effect.runPromise(
      Effect.provide(emit("export * from './pets'", output), NodeFileSystem.layer),
    )
    expect(fs.readFileSync(output, 'utf8')).toBe("export * from './pets'\n")
  })

  it('fails with FormatError and writes nothing for invalid code', async () => {
    const dir = tmpDir()
    const error = await Effect.runPromise(
      Effect.flip(
        Effect.provide(emit('const = ;', path.join(dir, 'out.ts')), NodeFileSystem.layer),
      ),
    )
    expect(error).toStrictEqual(new FormatError({ message: 'Unexpected token' }))
    expect(fs.existsSync(path.join(dir, 'out.ts'))).toBe(false)
  })
})

/** A merge that adds `code` under what the file holds. */
function appended(existing: string, code: string) {
  return `${existing}${code}`
}

/** A merge that changes nothing in the file there. */
function unchanged(existing: string) {
  return existing
}

describe('emitMerged', () => {
  it('writes the code alone where there is no file yet', async () => {
    const output = path.join(tmpDir(), 'index.ts')
    await Effect.runPromise(
      Effect.provide(
        emitMerged("export * from './client'", output, unchanged),
        NodeFileSystem.layer,
      ),
    )
    expect(fs.readFileSync(output, 'utf8')).toBe("export * from './client'\n")
  })

  it('writes what the merge makes of the file there', async () => {
    const output = path.join(tmpDir(), 'index.ts')
    fs.writeFileSync(output, "export * from './format'\n")
    await Effect.runPromise(
      Effect.provide(
        emitMerged("export * from './client'", output, appended),
        NodeFileSystem.layer,
      ),
    )
    expect(fs.readFileSync(output, 'utf8')).toBe(
      "export * from './format'\nexport * from './client'\n",
    )
  })

  it('leaves a file the merge does not change as it is, unformatted', async () => {
    const output = path.join(tmpDir(), 'index.ts')
    fs.writeFileSync(output, 'export const x = "1";')
    await Effect.runPromise(
      Effect.provide(
        emitMerged("export * from './client'", output, unchanged),
        NodeFileSystem.layer,
      ),
    )
    expect(fs.readFileSync(output, 'utf8')).toBe('export const x = "1";')
  })

  it('writes a file the merge does not change under a fully specified style, completing it', async () => {
    const dir = tmpDir()
    fs.writeFileSync(path.join(dir, 'client.ts'), 'export {}\n')
    const output = path.join(dir, 'index.ts')
    fs.writeFileSync(output, "export * from './client'\n")
    const written = new Set<string>()
    await Effect.runPromise(
      emitMerged("export * from './client'", output, unchanged).pipe(
        Effect.provideService(WriteOptions, { importStyle: { fullySpecified: true, written } }),
        Effect.provide(NodeFileSystem.layer),
      ),
    )
    expect(fs.readFileSync(output, 'utf8')).toBe("export * from './client.ts'\n")
    expect([...written]).toStrictEqual([output])
  })
})

describe('specifyImport', () => {
  it('completes a specifier to the file it names under a fully specified style', async () => {
    const dir = tmpDir()
    fs.mkdirSync(path.join(dir, 'lib'))
    fs.writeFileSync(path.join(dir, 'lib', 'index.ts'), 'export {}\n')
    const specifier = await Effect.runPromise(
      specifyImport('./lib', path.join(dir, 'rpc.ts')).pipe(
        Effect.provideService(WriteOptions, {
          importStyle: { fullySpecified: true, written: new Set<string>() },
        }),
        Effect.provide(NodeFileSystem.layer),
      ),
    )
    expect(specifier).toBe('./lib/index.ts')
  })

  it('answers a specifier as it is without one', async () => {
    const dir = tmpDir()
    fs.mkdirSync(path.join(dir, 'lib'))
    fs.writeFileSync(path.join(dir, 'lib', 'index.ts'), 'export {}\n')
    const specifier = await Effect.runPromise(
      Effect.provide(specifyImport('./lib', path.join(dir, 'rpc.ts')), NodeFileSystem.layer),
    )
    expect(specifier).toBe('./lib')
  })
})
