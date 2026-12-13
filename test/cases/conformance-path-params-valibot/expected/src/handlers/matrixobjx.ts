import { Hono } from 'hono'
import { describeRoute, validator } from 'hono-openapi'
import * as v from 'valibot'
import { EchoResponse } from '../components'

export const matrixobjxHandler = new Hono().get(
  '/matrixobjx/:value',
  describeRoute({ operationId: 'matrixobjxParam', responses: { '200': EchoResponse } }),
  validator(
    'param',
    v.object({
      value: v.object({
        a: v.exactOptional(
          v.pipe(
            v.string(),
            v.regex(/^-?(?:0|[1-9]\d*)$/),
            v.metadata({ type: 'integer' }),
            v.transform((input) => globalThis.Number(input)),
            v.number(),
            v.safeInteger(),
          ),
        ),
        b: v.exactOptional(v.string()),
      }),
    }),
  ),
  (c) => {},
)
