import { Hono } from 'hono'
import { describeRoute, validator } from 'hono-openapi'
import { type } from 'arktype'
import { FieldsResponse } from '../components'

export const contentHandler = new Hono().get(
  '/content',
  describeRoute({ operationId: 'queryContent', responses: { '200': FieldsResponse } }),
  validator(
    'query',
    type({
      'filter?': type('unknown').pipe(
        (data) => {
          if (typeof data !== 'string') return data
          try {
            return globalThis.JSON.parse(data)
          } catch {
            return data
          }
        },
        type({ page: 'number.integer', 'name?': 'string' }),
      ),
      'list?': type('unknown')
        .pipe((data) => {
          if (typeof data !== 'string') return data
          try {
            return globalThis.JSON.parse(data)
          } catch {
            return data
          }
        })
        .to('number.integer[]'),
    }),
  ),
  (c) => {},
)
