import { parseSync, visitorKeys } from 'oxc-parser'
import type { Node, Program, Span, TemplateElement } from 'oxc-parser'

/**
 * Parses a TypeScript module for reading. What a caller takes from the tree is a position,
 * a name or a kind; the text of a node is sliced from `code` by its position, so that what
 * is written back is the source as it was, comments included.
 *
 * A module that does not parse comes back with an empty tree and the errors that stopped
 * it: the parser recovers nothing past a syntax error. A caller that reads a file a hand
 * edit may have broken asks for the errors, and leaves such a file alone.
 */
export function parseSource(code: string): {
  readonly program: Program
  readonly errors: readonly string[]
} {
  // oxlint-disable-next-line node/no-sync -- parses a string in memory; nothing is read or awaited
  const { program, errors } = parseSync('module.ts', code, { lang: 'ts', sourceType: 'module' })
  return { program, errors: errors.map((error) => error.message) }
}

/**
 * `code` with each run of three or more line breaks made one blank line, except a run inside a
 * comment or the text of a template literal: what the user wrote there is the value of their
 * code, and is kept as it is. A module that does not parse has every run made one: what is in
 * it cannot be told apart.
 */
export function collapseBlankLines(code: string) {
  // oxlint-disable-next-line node/no-sync -- parses a string in memory; nothing is read or awaited
  const { program, comments, errors } = parseSync('module.ts', code, {
    lang: 'ts',
    sourceType: 'module',
  })
  const texts: readonly Span[] =
    errors.length > 0
      ? []
      : [
          ...comments,
          ...descendantsWhere(
            program,
            (node): node is TemplateElement => node.type === 'TemplateElement',
          ),
        ]
  return code.replaceAll(/\n{3,}/gu, (run, offset: number) =>
    texts.some((span) => span.start <= offset && offset < span.end) ? run : '\n\n',
  )
}

/** The tree of a module known to parse, such as one the generator just wrote. */
export function parseModule(code: string): Program {
  return parseSource(code).program
}

/** The source of a node, as written. */
export function textOf(code: string, node: Span) {
  return code.slice(node.start, node.end)
}

function isNode(value: unknown): value is Node {
  return (
    typeof value === 'object' &&
    value !== null &&
    'type' in value &&
    typeof value.type === 'string' &&
    'start' in value
  )
}

/**
 * Calls `visit` on `node` and on every node under it, each child in the order the grammar
 * lists them, which is source order. A node whose children the parser does not list is
 * walked over its fields.
 */
export function walk(node: Node, visit: (node: Node) => void): void {
  // An explicit stack, not recursion: a handler file chains one call per route, so its tree
  // is as deep as it has routes, and a few thousand of them overflow the call stack.
  const pending: Node[] = [node]
  while (pending.length > 0) {
    const current = pending.pop()
    if (current === undefined) return
    visit(current)
    const keys =
      visitorKeys[current.type] ??
      Object.keys(current).filter((key) => key !== 'type' && key !== 'parent')
    // Read by name rather than through `Object.entries`: a node has many more fields than
    // children.
    const children = keys.flatMap((key): readonly unknown[] => {
      const child: unknown = Reflect.get(current, key)
      return Array.isArray(child) ? child : [child]
    })
    // Pushed last to first, so that the first child is the next one visited.
    pending.push(...children.filter(isNode).toReversed())
  }
}

/** The nodes under `node` that `is` picks out, in source order, the node itself included. */
export function descendantsWhere<T extends Node>(
  node: Node,
  is: (candidate: Node) => candidate is T,
): readonly T[] {
  const found: T[] = []
  walk(node, (candidate) => {
    if (is(candidate)) found.push(candidate)
  })
  return found
}
