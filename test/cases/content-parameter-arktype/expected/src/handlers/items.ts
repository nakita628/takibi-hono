import { Hono } from 'hono'
import { sValidator } from '@hono/standard-validator'
import { type } from 'arktype'

export const itemsHandler = new Hono().get(
  '/items',
  sValidator(
    'query',
    type({
      filter: type('unknown').pipe(
        (data) => {
          if (typeof data !== 'string') return data
          try {
            return globalThis.JSON.parse(data)
          } catch {
            return data
          }
        },
        type({
          q: type('string').narrow(
            (data, ctx) =>
              globalThis.Array.from(data).length >= 1 ||
              ctx.reject({
                code: 'minLength',
                rule: 1,
                actual: globalThis.String(globalThis.Array.from(data).length),
              }),
          ),
        }),
      ),
    }),
  ),
  (c) => {},
)
