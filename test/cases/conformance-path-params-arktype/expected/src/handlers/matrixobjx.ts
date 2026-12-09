import { Hono } from 'hono'
import { describeRoute, validator } from 'hono-openapi'
import { type } from 'arktype'
import { EchoResponse } from '../components'

export const matrixobjxHandler = new Hono().get(
  '/matrixobjx/:value',
  describeRoute({ operationId: 'matrixobjxParam', responses: { '200': EchoResponse } }),
  validator(
    'param',
    type({
      value: type({
        'a?': type('string').pipe((data, ctx) => {
          const value = /^-?(?:0|[1-9]\d*)$/.test(data)
            ? globalThis.Number(data)
            : globalThis.Number.NaN
          return globalThis.Number.isSafeInteger(value) ? value : ctx.error('an integer')
        }),
        'b?': 'string',
      }),
    }),
  ),
  (c) => {},
)
