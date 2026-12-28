import { describe, expect, it } from 'vite-plus/test'

import { collapseBlankLines, descendantsWhere, parseModule, textOf, walk } from './syntax.js'

describe('walk', () => {
  it('visits a node and every node under it in source order', () => {
    const code = "const a = f(b, 'c')"
    const visited: string[] = []
    walk(parseModule(code), (node) => {
      visited.push(`${node.type} ${textOf(code, node)}`)
    })
    expect(visited).toStrictEqual([
      "Program const a = f(b, 'c')",
      "VariableDeclaration const a = f(b, 'c')",
      "VariableDeclarator a = f(b, 'c')",
      'Identifier a',
      "CallExpression f(b, 'c')",
      'Identifier f',
      'Identifier b',
      "Literal 'c'",
    ])
  })

  // A handler file chains one call per route, so its tree is as deep as it has routes: a
  // walk that called itself for every child overflowed the call stack of Node.js at about
  // 1900 of them.
  it('walks a chain of thousands of calls', () => {
    const routes = 5000
    const calls = Array.from({ length: routes }, (_, i) => `.get('/api/r${i}',(c)=>{})`)
    const program = parseModule(`export const apiHandler=new Hono()${calls.join('')}`)
    expect(
      descendantsWhere(program, (node): node is typeof node => node.type === 'CallExpression'),
    ).toHaveLength(routes)
  })
})

describe('collapseBlankLines', () => {
  it('makes a run of line breaks between statements one blank line', () => {
    expect(collapseBlankLines('const a = 1\n\n\n\nconst b = 2\n')).toBe(
      'const a = 1\n\nconst b = 2\n',
    )
  })

  it('keeps a run in a template literal or a comment, after text that is not ASCII', () => {
    const code = "const 名前 = 'ねこ'\n\n\nconst note = `a\n\n\nb${名前}c\n\n\nd`\n/* e\n\n\nf */\n"
    expect(collapseBlankLines(code)).toBe(code.replace("'ねこ'\n\n\n", "'ねこ'\n\n"))
  })

  it('makes every run one in a module that does not parse', () => {
    expect(collapseBlankLines('const a = `\n\n\n')).toBe('const a = `\n\n')
  })
})
