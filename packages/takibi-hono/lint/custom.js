// Repository conventions a glob cannot express (an oxlint JS plugin, on the ESLint-compatible
// API), as nakita628/hono-takibi's lint/custom.js holds its own.
//
//   custom/utils-self-contained   a module of `src/utils` holds functions that stand alone:
//                                 it imports nothing, it declares nothing at its top level
//                                 but exported functions (no constant, no private function),
//                                 and no function of it reads another. A function that needs
//                                 a constant or another function belongs in `src/helper`.
//
// Tests are exempt: a test imports what it tests.
const TEST_FILE = /\.test\.tsx?$/u
const UTILS_FILE = /(^|\/)src\/utils\//u

/** The function a top-level statement declares, when it is `export function name() {}`. */
function exportedFunctionOf(statement) {
  return statement.type === 'ExportNamedDeclaration' &&
    statement.declaration?.type === 'FunctionDeclaration' &&
    statement.declaration.id !== null
    ? statement.declaration
    : undefined
}

/**
 * The identifiers under `node` that read a binding: the name of a property (`value.name`,
 * `{ name: 1 }`) is no reference to a function of that name.
 */
function referencesIn(node) {
  if (node === null || typeof node !== 'object') return []
  if (Array.isArray(node)) return node.flatMap(referencesIn)
  if (node.type === 'Identifier') return [node]
  return Object.entries(node).flatMap(([key, child]) =>
    key === 'parent' ||
    (key === 'property' && node.type === 'MemberExpression' && !node.computed) ||
    (key === 'key' && node.type === 'Property' && !node.computed && !node.shorthand)
      ? []
      : referencesIn(child),
  )
}

const utilsSelfContained = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'A module of src/utils holds functions that depend on no import, no constant and no other function',
    },
    messages: {
      noImport:
        'utils imports nothing, a constant included: a function that needs `{{source}}` belongs in src/helper.',
      onlyFunctions:
        'utils declares exported functions only: a constant or a private function is a dependency, so what needs it belongs in src/helper.',
      noSibling:
        '`{{caller}}` reads `{{callee}}`: a function of utils depends on no other function. Move `{{caller}}` to src/helper.',
    },
    schema: [],
  },
  create(context) {
    const filename = context.filename ?? ''
    if (!UTILS_FILE.test(filename.replaceAll('\\', '/')) || TEST_FILE.test(filename)) return {}
    return {
      Program(program) {
        const functions = program.body.flatMap((statement) => exportedFunctionOf(statement) ?? [])
        const names = new Set(functions.map((declaration) => declaration.id.name))
        for (const statement of program.body) {
          if (statement.type === 'ImportDeclaration') {
            context.report({
              node: statement,
              messageId: 'noImport',
              data: { source: statement.source.value },
            })
          } else if (exportedFunctionOf(statement) === undefined) {
            context.report({ node: statement, messageId: 'onlyFunctions' })
          }
        }
        for (const declaration of functions) {
          const caller = declaration.id.name
          for (const reference of referencesIn([declaration.params, declaration.body])) {
            if (reference.name !== caller && names.has(reference.name)) {
              context.report({
                node: reference,
                messageId: 'noSibling',
                data: { caller, callee: reference.name },
              })
            }
          }
        }
      },
    }
  },
}

const plugin = {
  meta: { name: 'custom' },
  rules: { 'utils-self-contained': utilsSelfContained },
}

// oxlint-disable-next-line import/no-default-export -- oxlint loads a plugin through its default export
export default plugin
