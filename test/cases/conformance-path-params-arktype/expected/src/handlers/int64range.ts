import { Hono } from 'hono'
import { describeRoute, validator } from 'hono-openapi'
import { type } from 'arktype'
import { EchoResponse } from '../components'

export const int64rangeHandler = new Hono().get(
  '/int64range/:value',
  describeRoute({ operationId: 'int64rangeParam', responses: { '200': EchoResponse } }),
  validator(
    'param',
    type({
      value: type('string')
        .pipe((data, ctx) =>
          /^-?\d+$/.test(data) ? globalThis.BigInt(data) : ctx.error('an integer'),
        )
        .narrow((data) => data >= -9223372036854775808n && data <= 9223372036854775807n)
        .narrow((data, ctx) => data >= 1n || ctx.reject({ code: 'min', rule: 1 }))
        .narrow((data, ctx) => data <= 100n || ctx.reject({ code: 'max', rule: 100 })),
    }),
  ),
  (c) => {},
)
