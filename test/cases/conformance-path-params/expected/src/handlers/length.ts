import { Hono } from 'hono'
import { describeRoute, validator } from 'hono-openapi'
import * as z from 'zod'
import { EchoResponse } from '../components'

export const lengthHandler = new Hono().get(
  '/length/:value',
  describeRoute({ operationId: 'lengthParam', responses: { '200': EchoResponse } }),
  validator(
    'param',
    z.object({
      value: z
        .string()
        .check((ctx) => {
          if ([...ctx.value].length < 2)
            ctx.issues.push({
              code: 'too_small',
              minimum: 2,
              origin: 'string',
              inclusive: true,
              input: ctx.value,
            })
        })
        .check((ctx) => {
          if ([...ctx.value].length > 4)
            ctx.issues.push({
              code: 'too_big',
              maximum: 4,
              origin: 'string',
              inclusive: true,
              input: ctx.value,
            })
        }),
    }),
  ),
  (c) => {},
)
