// Checks that the TypeSpec packages in pnpm-lock.yaml come from one TypeSpec release.
//
// TypeSpec publishes every @typespec/* package together (compiler, http, openapi and openapi3 on
// 1.x, rest and versioning on 0.x) and each declares the others as peers at its own release
// (@typespec/openapi3 1.16.0 wants @typespec/compiler ^1.16.0 and @typespec/versioning ^0.86.0).
// The catalog in pnpm-workspace.yaml keeps this repository's own ranges in step, but a half-bumped
// set still installs with only a warning: a dependency (oas-truth, hono-takibi) can pull in another
// release, and Renovate's security updates bypass the "typespec" group in renovate.json and bump
// only the advisory's package. This check is what makes such a change fail.

import { readFileSync } from 'node:fs'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

import semver from 'semver'
import { parseAllDocuments } from 'yaml'

const SCOPE = '@typespec/'

type LockedPackage = { readonly peerDependencies?: Readonly<Record<string, string>> }
type Lockfile = {
  readonly importers?: Readonly<Record<string, Readonly<Record<string, unknown>>>>
  readonly packages?: Readonly<Record<string, LockedPackage>>
}

// The lockfile to check: the repository's own, or the one named on the command line (the test in
// test/typespec-lockfile/ writes its own).
const lockfilePath = process.argv[2] ?? fileURLToPath(new URL('../pnpm-lock.yaml', import.meta.url))

const fail = (reason: string, details: readonly string[] = []): never => {
  console.error(`typespec: ${reason}`)
  for (const detail of details) {
    console.error(`  ${detail}`)
  }
  process.exit(1)
}

// pnpm 11 writes the lockfile as one YAML document. pnpm 12 writes two: one that pins pnpm
// itself (`packageManagerDependencies` on its importer, and a `packages` map of pnpm's own
// binaries), and one that resolves the workspace. Only the workspace one holds the TypeSpec
// packages, so every document is parsed and that one is picked by what it holds, not by where
// it stands. `parseAllDocuments` collects syntax errors instead of throwing them.
const documents = [...parseAllDocuments(readFileSync(lockfilePath, 'utf8'))]
const syntaxErrors = documents.flatMap((document) => document.errors)
if (syntaxErrors.length > 0) {
  fail(
    `${lockfilePath} is not valid YAML`,
    syntaxErrors.map((error) => error.message),
  )
}
const workspaces = documents
  .map((document): Lockfile => document.toJS() ?? {})
  .filter(
    (candidate) =>
      !Object.values(candidate.importers ?? {}).some(
        (importer) => importer['packageManagerDependencies'] !== undefined,
      ),
  )
// Anything but exactly one is a layout this check does not know: reading none, or a guess among
// several, would pass a lockfile whose TypeSpec packages were never looked at.
if (workspaces.length !== 1) {
  fail(
    `expected one workspace document in ${lockfilePath}, found ${workspaces.length} among ${documents.length}`,
  )
}
const lockfile = workspaces[0] ?? {}

// `packages` has one key per resolved version — `@typespec/http@1.16.0` — whatever the peers it
// was installed with (those are `snapshots`), so two keys for one name are two versions.
const resolved = new Map<
  string,
  { readonly version: string; readonly peers: Readonly<Record<string, string>> }[]
>()
for (const [spec, metadata] of Object.entries(lockfile.packages ?? {})) {
  const at = spec.lastIndexOf('@')
  const name = spec.slice(0, at)
  if (name.startsWith(SCOPE)) {
    const copies = resolved.get(name) ?? []
    copies.push({ version: spec.slice(at + 1), peers: metadata.peerDependencies ?? {} })
    resolved.set(name, copies)
  }
}

const problems: string[] = []

for (const [name, copies] of resolved) {
  if (copies.length > 1) {
    problems.push(
      `${name} resolves to ${copies.length} versions: ${copies.map((copy) => copy.version).join(', ')}`,
    )
  }
}

// The 1.x packages carry the release's own version. The 0.x ones (rest, versioning, and
// asset-emitter, which is versioned on its own) are tied to it through the peer ranges below.
const stable = [...resolved].filter(([, copies]) =>
  copies.some((copy) => !copy.version.startsWith('0.')),
)
if (new Set(stable.flatMap(([, copies]) => copies.map((copy) => copy.version))).size > 1) {
  problems.push(
    `the 1.x packages resolve to more than one version: ${stable
      .map(([name, copies]) => `${name}@${copies.map((copy) => copy.version).join(',')}`)
      .join(' ')}`,
  )
}

for (const [name, copies] of resolved) {
  for (const copy of copies) {
    for (const [peer, range] of Object.entries(copy.peers)) {
      for (const installed of resolved.get(peer) ?? []) {
        if (!semver.satisfies(installed.version, range)) {
          problems.push(
            `${name}@${copy.version} wants ${peer}@${range}, pnpm-lock.yaml has ${installed.version}`,
          )
        }
      }
    }
  }
}

if (problems.length > 0) {
  console.error('typespec: the @typespec/* packages in pnpm-lock.yaml are not one TypeSpec release')
  for (const problem of problems) {
    console.error(`  ${problem}`)
  }
  console.error(
    '\nMove every @typespec/* entry in the catalog of pnpm-workspace.yaml to the same release,' +
      '\nthen re-resolve the ones pnpm keeps at their old version:' +
      `\n  pnpm install && pnpm update -r ${[...resolved.keys()].toSorted().join(' ')}`,
  )
  process.exit(1)
}
