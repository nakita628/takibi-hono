import { Hono } from 'hono'
import { describeRoute, validator } from 'hono-openapi'
import * as z from 'zod'
import { FieldsResponse } from '../components'

export const inheritedHandler = new Hono().get(
  '/inherited',
  describeRoute({ operationId: 'queryInherited', responses: { '200': FieldsResponse } }),
  validator(
    'query',
    z.preprocess(
      (val) =>
        typeof val === 'object' && val !== null && !globalThis.Array.isArray(val)
          ? globalThis.Object.assign(globalThis.Object.create(null), val)
          : val,
      z.object({
        toString: z.string(),
        valueOf: z
          .preprocess(
            (val) =>
              typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                ? globalThis.Number(val)
                : val,
            z.number().int(),
          )
          .default(3)
          .exactOptional(),
        hasOwnProperty: z.stringbool().exactOptional(),
        isPrototypeOf: z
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
        toLocaleString: z
          .preprocess(
            (val) =>
              typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                ? globalThis.Number(val)
                : val,
            z.number().int(),
          )
          .exactOptional(),
      }),
    ),
  ),
  (c) => {},
)
