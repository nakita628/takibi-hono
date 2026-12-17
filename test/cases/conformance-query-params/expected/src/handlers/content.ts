import { Hono } from 'hono'
import { describeRoute, validator } from 'hono-openapi'
import * as z from 'zod'
import { FieldsResponse } from '../components'

export const contentHandler = new Hono().get(
  '/content',
  describeRoute({ operationId: 'queryContent', responses: { '200': FieldsResponse } }),
  validator(
    'query',
    z.object({
      filter: z
        .preprocess(
          (val) => {
            if (typeof val !== 'string') return val
            try {
              return globalThis.JSON.parse(val)
            } catch {
              return val
            }
          },
          z.object({ page: z.int(), name: z.string().exactOptional() }),
        )
        .exactOptional(),
      list: z
        .preprocess((val) => {
          if (typeof val !== 'string') return val
          try {
            return globalThis.JSON.parse(val)
          } catch {
            return val
          }
        }, z.array(z.int()))
        .exactOptional(),
    }),
  ),
  (c) => {},
)
