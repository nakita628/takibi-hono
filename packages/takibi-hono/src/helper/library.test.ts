import { describe, expect, it } from 'vite-plus/test'

import { withImports } from './imports.js'
import { makeInlineAdapter, makeLibraryImports } from './library.js'

describe('makeInlineAdapter', () => {
  // The fragment passes schema-truth's denylist, so only the adapter's switch leaves it out.
  it('drops code-injection x-* keys from inline schemas', () => {
    expect(
      makeInlineAdapter('zod', { resolver: false }).toExpression({
        type: 'string',
        'x-refine': '.refine((value) => value !== "root")',
      }),
    ).toBe('z.string()')
  })

  it('unwraps Effect lazy references', () => {
    expect(
      makeInlineAdapter('effect', { resolver: false }).toExpression({
        type: 'array',
        items: { $ref: '#/components/schemas/User' },
      }),
    ).toBe('Schema.Array(UserSchema)')
  })

  it.each([
    ['zod', false, undefined],
    ['zod', true, 'resolver(X)'],
    ['typebox', true, 'resolver(toStandardSchemaV1(X))'],
    ['effect', true, 'resolver(Schema.toStandardSchemaV1(X))'],
  ] as const)('%s with resolver %s wraps schema slots as %s', (lib, resolver, expected) => {
    expect(makeInlineAdapter(lib, { resolver }).wrapSchema?.('X')).toBe(expected)
  })

  it('wraps only the requested slots when slots is set', () => {
    const adapter = makeInlineAdapter('zod', { resolver: true, slots: ['response-content'] })
    expect(adapter.wrapSchema?.('X', 'response-content')).toBe('resolver(X)')
    expect(adapter.wrapSchema?.('X', 'header')).toBe('X')
  })
})

describe('makeLibraryImports', () => {
  // schema-truth writes an `allOf` it cannot merge as a decode through `SchemaGetter` that
  // fails with a `SchemaIssue`.
  it('imports every effect module the code of a schema names', () => {
    expect(
      withImports(
        'export const CSchema=Schema.Unknown.pipe(Schema.decodeTo(Schema.Unknown,{decode:SchemaGetter.transformEffect((input)=>Effect.fail(new SchemaIssue.InvalidValue(input))),encode:SchemaGetter.passthrough()}))',
        makeLibraryImports('effect'),
      ),
    ).toBe(`import{Effect,Schema,SchemaGetter,SchemaIssue}from'effect'

export const CSchema=Schema.Unknown.pipe(Schema.decodeTo(Schema.Unknown,{decode:SchemaGetter.transformEffect((input)=>Effect.fail(new SchemaIssue.InvalidValue(input))),encode:SchemaGetter.passthrough()}))`)
  })

  it('keeps SchemaGetter and SchemaIssue from a type alias of the effect adapter', () => {
    expect(makeInlineAdapter('effect', { resolver: false }).reservedTypeNames).toStrictEqual([
      'Schema',
      'Effect',
      'SchemaTransformation',
      'SchemaGetter',
      'SchemaIssue',
    ])
  })
})
