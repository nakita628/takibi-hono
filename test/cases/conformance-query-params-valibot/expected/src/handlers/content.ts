import { Hono } from 'hono'
import { describeRoute, validator } from 'hono-openapi'
import * as v from 'valibot'
import { FieldsResponse } from '../components'

export const contentHandler = new Hono().get(
  '/content',
  describeRoute({ operationId: 'queryContent', responses: { '200': FieldsResponse } }),
  validator(
    'query',
    v.object({
      filter: v.exactOptional(
        v.pipe(
          v.unknown(),
          v.metadata({
            type: 'object',
            required: ['page'],
            properties: { page: { type: 'integer' }, name: { type: 'string' } },
          }),
          v.transform((input) => {
            if (typeof input !== 'string') return input
            try {
              return globalThis.JSON.parse(input)
            } catch {
              return input
            }
          }),
          v.object({ page: v.pipe(v.number(), v.integer()), name: v.exactOptional(v.string()) }),
        ),
      ),
      list: v.exactOptional(
        v.pipe(
          v.unknown(),
          v.metadata({ type: 'array', items: { type: 'integer' } }),
          v.transform((input) => {
            if (typeof input !== 'string') return input
            try {
              return globalThis.JSON.parse(input)
            } catch {
              return input
            }
          }),
          v.array(v.pipe(v.number(), v.integer())),
        ),
      ),
    }),
  ),
  (c) => {},
)
