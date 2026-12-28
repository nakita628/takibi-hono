import { Hono } from 'hono'
import { sValidator } from '@hono/standard-validator'
import * as z from 'zod'

export const petsHandler = new Hono()
  .get(
    '/pets',
    sValidator(
      'query',
      z.object({
        tenant: z.string(),
        limit: z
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
    (c) => {},
  )
  .post(
    '/pets',
    sValidator(
      'query',
      z.object({
        tenant: z.string(),
        limit: z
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
    (c) => {},
  )
