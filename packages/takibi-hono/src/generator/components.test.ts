import { describe, expect, it } from 'vite-plus/test'

import { makeInlineAdapter } from '../helper/library.js'
import { makeComponentCode } from './components.js'

const components = {
  responses: {
    NotFound: {
      description: 'not found',
      content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
    },
    Empty: { description: 'empty' },
  },
  parameters: { PageSize: { name: 'page-size', in: 'query', schema: { type: 'integer' } } },
  mediaTypes: {
    'text-plain': { schema: { type: 'string' } },
    Ref: { $ref: '#/components/mediaTypes/text-plain' },
  },
} as never

const zodResolver = makeInlineAdapter('zod', { resolver: true })

describe('makeComponentCode', () => {
  it('delegates to oas-truth declarations, a blank line between them', () => {
    expect(
      makeComponentCode('responses', components, zodResolver, {
        exportTypes: false,
        readonly: true,
        split: false,
      }),
    ).toStrictEqual([
      {
        fileName: 'index',
        code: 'export const NotFoundResponse={description:"not found",content:{"application/json":{schema:resolver(ErrorSchema)}}} as const\n\nexport const EmptyResponse={description:"empty"} as const',
      },
    ])
  })

  // A document may hold both `Id` and `id` under `components.parameters`: one name for the
  // two was a module that redeclares it (TS2451).
  it('keeps apart two components whose keys read as one identifier', () => {
    expect(
      makeComponentCode(
        'parameters',
        {
          parameters: {
            id: { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
            Id: { name: 'id', in: 'path', required: true, schema: { type: 'integer' } },
          },
        } as never,
        makeInlineAdapter('zod', { resolver: false }),
        { exportTypes: false, readonly: false, split: true },
      ),
    ).toStrictEqual([
      { fileName: 'id', code: 'export const IdParamsSchema=z.string()' },
      {
        fileName: 'id2',
        code: "export const Id2ParamsSchema=z.preprocess((val)=>typeof val==='string'&&/^-?(?:0|[1-9]\\d*)$/.test(val)?globalThis.Number(val):val,z.number().int())",
      },
    ])
  })

  it('yields one entry per component when split', () => {
    expect(
      makeComponentCode('responses', components, zodResolver, {
        exportTypes: false,
        readonly: false,
        split: true,
      }),
    ).toStrictEqual([
      {
        fileName: 'notFound',
        code: 'export const NotFoundResponse={description:"not found",content:{"application/json":{schema:resolver(ErrorSchema)}}}',
      },
      { fileName: 'empty', code: 'export const EmptyResponse={description:"empty"}' },
    ])
  })

  it('applies query coercion and type exports to parameters', () => {
    expect(
      makeComponentCode(
        'parameters',
        components,
        makeInlineAdapter('valibot', { resolver: false }),
        {
          exportTypes: true,
          readonly: false,
          split: false,
        },
      ),
    ).toStrictEqual([
      {
        fileName: 'index',
        code: "export const PageSizeParamsSchema=v.pipe(v.string(),v.regex(/^-?(?:0|[1-9]\\d*)$/),v.metadata({type:'integer'}),v.transform((input)=>globalThis.Number(input)),v.number(),v.safeInteger())\n\nexport type PageSizeParamsSchema=v.InferOutput<typeof PageSizeParamsSchema>",
      },
    ])
  })

  it('builds mediaTypes, skipping references', () => {
    expect(
      makeComponentCode(
        'mediaTypes',
        components,
        makeInlineAdapter('effect', { resolver: false }),
        {
          exportTypes: true,
          readonly: false,
          split: false,
        },
      ),
    ).toStrictEqual([
      {
        fileName: 'index',
        code: 'export const TextPlainMediaTypeSchema=Schema.String\n\nexport type TextPlainMediaTypeSchema=Schema.Schema.Type<typeof TextPlainMediaTypeSchema>',
      },
    ])
  })

  it.each([false, true])('returns nothing for a missing kind (split: %s)', (split) => {
    expect(
      makeComponentCode('links', components, zodResolver, {
        exportTypes: false,
        readonly: false,
        split,
      }),
    ).toStrictEqual([])
  })
})
