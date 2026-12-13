import { describe, expect, it } from 'vite-plus/test'

import { descendantsWhere, parseModule, textOf, walk } from './index.js'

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
      descendantsWhere(program, (node): node is typeof node => node.type === 'CallExpression')
        .length,
    ).toBe(routes)
  })
})
