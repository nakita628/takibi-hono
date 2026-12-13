import { Hono } from 'hono'
import { describeRoute, validator } from 'hono-openapi'
import * as v from 'valibot'
import { EchoResponse } from '../components'

export const ienumHandler = new Hono().get(
  '/ienum/:value',
  describeRoute({ operationId: 'ienumParam', responses: { '200': EchoResponse } }),
  validator(
    'param',
    v.object({
      value: v.pipe(
        v.string(),
        v.regex(/^-?(?:0|[1-9]\d*)$/),
        v.metadata({ type: 'integer', enum: [1, 2] }),
        v.transform((input) => globalThis.Number(input)),
        v.union([v.literal(1), v.literal(2)]),
      ),
    }),
  ),
  (c) => {},
)
