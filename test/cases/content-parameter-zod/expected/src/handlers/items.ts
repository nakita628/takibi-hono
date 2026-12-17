import { Hono } from 'hono'
import { sValidator } from '@hono/standard-validator'
import * as z from 'zod'

export const itemsHandler = new Hono().get(
  '/items',
  sValidator(
    'query',
    z.object({
      filter: z.preprocess(
        (val) => {
          if (typeof val !== 'string') return val
          try {
            return globalThis.JSON.parse(val)
          } catch {
            return val
          }
        },
        z.object({ q: z.string().min(1) }),
      ),
    }),
  ),
  (c) => {},
)
