// `scripts/typespec.ts` at the repository root, against a lockfile written for each test.
//
// The check reads `packages` in pnpm-lock.yaml. pnpm 11 writes that file as one YAML document;
// pnpm 12 writes two, the first pinning pnpm itself and the second resolving the workspace. A
// reader that takes one document stops on the second layout, and one that takes the first
// document passes it without having seen a single TypeSpec package. Each test writes a lockfile
// in one of the layouts and runs the script on it, as `pnpm lint` does on the repository's own.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { afterAll, expect, it } from 'vite-plus/test'

const rootDir = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))))
const script = path.join(rootDir, 'scripts', 'typespec.ts')
const directory = mkdtempSync(path.join(tmpdir(), 'takibi-hono-typespec-lockfile-'))
const lockfilePath = path.join(directory, 'pnpm-lock.yaml')

afterAll(() => {
  rmSync(directory, { recursive: true, force: true })
})

// The document pnpm 12 puts first: pnpm's own version and binaries, no workspace package.
const packageManager = `---
lockfileVersion: '9.0'

importers:

  .:
    configDependencies: {}
    packageManagerDependencies:
      pnpm:
        specifier: 12.28.0
        version: 12.28.0

packages:

  '@pnpm/exe.linux-x64@12.28.0':
    resolution: {integrity: sha512-pnpm}
    cpu: [x64]
    os: [linux]

  pnpm@12.28.0:
    resolution: {integrity: sha512-pnpm}

snapshots:

  '@pnpm/exe.linux-x64@12.28.0':
    optional: true

  pnpm@12.28.0:
    optionalDependencies:
      '@pnpm/exe.linux-x64': 12.28.0
`

// The document that resolves the workspace, the only one of a pnpm 11 lockfile:
// `@typespec/http`, which wants the compiler of its own release, beside the compiler given.
const workspace = (compiler: string): string => `lockfileVersion: '9.0'

settings:
  autoInstallPeers: true
  excludeLinksFromLockfile: false

importers:

  .:
    devDependencies:
      '@typespec/http':
        specifier: ^1.18.0
        version: 1.18.0(@typespec/compiler@${compiler})

packages:

  '@typespec/compiler@${compiler}':
    resolution: {integrity: sha512-compiler}
    engines: {node: '>=20.0.0'}

  '@typespec/http@1.18.0':
    resolution: {integrity: sha512-http}
    peerDependencies:
      '@typespec/compiler': ^1.18.0

snapshots:

  '@typespec/compiler@${compiler}': {}

  '@typespec/http@1.18.0(@typespec/compiler@${compiler})':
    dependencies:
      '@typespec/compiler': ${compiler}
`

// The script's exit status and what it wrote to stderr, run by this node on `lockfile`.
const check = (lockfile: string): { readonly status: number | null; readonly stderr: string } => {
  writeFileSync(lockfilePath, lockfile)
  const { status, stderr } = spawnSync(process.execPath, [script, lockfilePath], {
    encoding: 'utf8',
  })
  return { status, stderr }
}

const mixedReleases = `typespec: the @typespec/* packages in pnpm-lock.yaml are not one TypeSpec release
  the 1.x packages resolve to more than one version: @typespec/compiler@1.17.0 @typespec/http@1.18.0
  @typespec/http@1.18.0 wants @typespec/compiler@^1.18.0, pnpm-lock.yaml has 1.17.0

Move every @typespec/* entry in the catalog of pnpm-workspace.yaml to the same release,
then re-resolve the ones pnpm keeps at their old version:
  pnpm install && pnpm update -r @typespec/compiler @typespec/http
`

it('passes a single-document lockfile whose TypeSpec packages are one release', () => {
  expect(check(workspace('1.18.0'))).toStrictEqual({ status: 0, stderr: '' })
})

it('fails a single-document lockfile whose TypeSpec packages mix releases', () => {
  expect(check(workspace('1.17.0'))).toStrictEqual({ status: 1, stderr: mixedReleases })
})

it('passes a two-document lockfile whose TypeSpec packages are one release', () => {
  expect(check(`${packageManager}\n---\n${workspace('1.18.0')}`)).toStrictEqual({
    status: 0,
    stderr: '',
  })
})

// The mismatch is in the second document only: a reader that stopped at the first would pass.
it('fails a two-document lockfile whose workspace document mixes releases', () => {
  expect(check(`${packageManager}\n---\n${workspace('1.17.0')}`)).toStrictEqual({
    status: 1,
    stderr: mixedReleases,
  })
})

it('finds the workspace document wherever it stands', () => {
  expect(check(`---\n${workspace('1.17.0')}\n${packageManager}`)).toStrictEqual({
    status: 1,
    stderr: mixedReleases,
  })
})

it('fails a lockfile that is not valid YAML, with the parse error', () => {
  expect(check(`${packageManager}\n---\npackages: [`)).toStrictEqual({
    status: 1,
    stderr: `typespec: ${lockfilePath} is not valid YAML
  Flow sequence in block collection must be sufficiently indented and end with a ] at line 33, column 12:

packages: [
           ^

`,
  })
})

it('fails a lockfile with no workspace document', () => {
  expect(check(packageManager)).toStrictEqual({
    status: 1,
    stderr: `typespec: expected one workspace document in ${lockfilePath}, found 0 among 1\n`,
  })
})
