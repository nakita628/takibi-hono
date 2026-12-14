// Checks that the README is there and that its two copies are one text.
//
// README.md is what GitHub shows and packages/takibi-hono/README.md is what npm shows; the second
// is a copy of the first (see "The README" in CONTRIBUTING.md). Nothing else reads either: an
// empty file is valid Markdown, passes markdownlint, textlint and cspell, and was published as
// the README of 0.14.0. This check is what makes an empty or a diverged copy fail.

import { readFileSync } from 'node:fs'
import process from 'node:process'

const ROOT = 'README.md'
const PACKAGE = 'packages/takibi-hono/README.md'

function read(path: string) {
  return readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
}

const root = read(ROOT)
const copy = read(PACKAGE)

const problems = [
  ...(root.startsWith('# Takibi Hono\n') ? [] : [`${ROOT} does not start with its title.`]),
  ...(root.includes('\n## License\n') ? [] : [`${ROOT} does not reach its License section.`]),
  ...(root === copy ? [] : [`${PACKAGE} is not a copy of ${ROOT}: cp ${ROOT} ${PACKAGE}`]),
]

if (problems.length > 0) {
  console.error(problems.join('\n'))
  process.exit(1)
}
console.log(`README: ${ROOT} and its copy are one text (${root.length} characters).`)
