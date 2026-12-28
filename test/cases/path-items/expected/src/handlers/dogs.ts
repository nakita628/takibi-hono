import { Hono } from 'hono'
import { sValidator } from '@hono/standard-validator'
import * as z from 'zod'

export const dogsHandler = new Hono().get(
  '/dogs',
  sValidator(
    'query',
    z.object({
      age: z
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
