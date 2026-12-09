import { Hono } from 'hono'
import { describeRoute, validator } from 'hono-openapi'
import * as z from 'zod'
import { FieldsResponse } from '../components'

export const stylesHandler = new Hono().get(
  '/styles',
  describeRoute({ operationId: 'queryStyles', responses: { '200': FieldsResponse } }),
  validator(
    'query',
    z.object({
      csv: z
        .preprocess(
          (val) => (val === undefined || globalThis.Array.isArray(val) ? val : [val]),
          z.array(
            z.preprocess(
              (val) =>
                typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                  ? globalThis.Number(val)
                  : val,
              z.number().int(),
            ),
          ),
        )
        .exactOptional(),
      pipes: z
        .preprocess(
          (val) => (val === undefined || globalThis.Array.isArray(val) ? val : [val]),
          z.array(
            z.preprocess(
              (val) =>
                typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                  ? globalThis.Number(val)
                  : val,
              z.number().int(),
            ),
          ),
        )
        .exactOptional(),
      spaces: z
        .preprocess(
          (val) => (val === undefined || globalThis.Array.isArray(val) ? val : [val]),
          z.array(
            z.preprocess(
              (val) =>
                typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                  ? globalThis.Number(val)
                  : val,
              z.number().int(),
            ),
          ),
        )
        .exactOptional(),
      filter: z
        .object({
          name: z.string().exactOptional(),
          age: z
            .preprocess(
              (val) =>
                typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                  ? globalThis.Number(val)
                  : val,
              z.number().int(),
            )
            .exactOptional(),
        })
        .exactOptional(),
      csv_str: z
        .preprocess(
          (val) => (val === undefined || globalThis.Array.isArray(val) ? val : [val]),
          z.array(z.string()),
        )
        .exactOptional(),
    }),
  ),
  (c) => {},
)
