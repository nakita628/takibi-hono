import { Hono } from 'hono'
import { describeRoute, validator } from 'hono-openapi'
import { type } from 'arktype'
import { EchoResponse } from '../components'

export const lengthHandler = new Hono().get(
  '/length/:value',
  describeRoute({ operationId: 'lengthParam', responses: { '200': EchoResponse } }),
  validator(
    'param',
    type({
      value: type('string')
        .narrow(
          (data, ctx) =>
            globalThis.Array.from(data).length >= 2 ||
            ctx.reject({
              code: 'minLength',
              rule: 2,
              actual: globalThis.String(globalThis.Array.from(data).length),
            }),
        )
        .narrow(
          (data, ctx) =>
            globalThis.Array.from(data).length <= 4 ||
            ctx.reject({
              code: 'maxLength',
              rule: 4,
              actual: globalThis.String(globalThis.Array.from(data).length),
            }),
        ),
    }),
  ),
  (c) => {},
)
