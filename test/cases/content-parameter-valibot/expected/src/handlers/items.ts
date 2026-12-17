import { Hono } from 'hono'
import { sValidator } from '@hono/standard-validator'
import * as v from 'valibot'

export const itemsHandler = new Hono().get(
  '/items',
  sValidator(
    'query',
    v.object({
      filter: v.pipe(
        v.unknown(),
        v.metadata({
          type: 'object',
          required: ['q'],
          properties: { q: { type: 'string', minLength: 1 } },
        }),
        v.transform((input) => {
          if (typeof input !== 'string') return input
          try {
            return globalThis.JSON.parse(input)
          } catch {
            return input
          }
        }),
        v.object({ q: v.pipe(v.string(), v.minCodePoints(1)) }),
      ),
    }),
  ),
  (c) => {},
)
