import { Hono } from 'hono'
import { describeRoute, validator } from 'hono-openapi'
import * as v from 'valibot'
import { FieldsResponse } from '../components'

export const sharedHandler = new Hono().get(
  '/shared',
  describeRoute({ operationId: 'queryShared', responses: { '200': FieldsResponse } }),
  validator(
    'query',
    v.object({
      filter: v.exactOptional(
        v.object({
          name: v.exactOptional(v.string()),
          age: v.exactOptional(
            v.pipe(
              v.string(),
              v.regex(/^-?(?:0|[1-9]\d*)$/),
              v.metadata({ type: 'integer' }),
              v.transform((input) => globalThis.Number(input)),
              v.number(),
              v.safeInteger(),
            ),
          ),
        }),
      ),
      sort: v.exactOptional(
        v.object({
          name: v.exactOptional(v.string()),
          dir: v.exactOptional(v.picklist(['asc', 'desc'])),
        }),
      ),
    }),
  ),
  (c) => {},
)
