import { Hono } from 'hono'
import { describeRoute, validator } from 'hono-openapi'
import * as v from 'valibot'
import { FieldsResponse } from '../components'

export const inheritedHandler = new Hono().get(
  '/inherited',
  describeRoute({ operationId: 'queryInherited', responses: { '200': FieldsResponse } }),
  validator(
    'query',
    v.pipe(
      v.unknown(),
      v.metadata({
        type: 'object',
        properties: {
          toString: { type: 'string' },
          valueOf: { type: 'integer', default: 3 },
          hasOwnProperty: { type: 'boolean' },
          isPrototypeOf: { type: 'array', items: { type: 'integer' } },
          toLocaleString: { type: 'integer' },
        },
        required: ['toString'],
      }),
      v.transform((input) =>
        typeof input === 'object' && input !== null && !globalThis.Array.isArray(input)
          ? globalThis.Object.assign(globalThis.Object.create(null), input)
          : input,
      ),
      v.object({
        toString: v.string(),
        valueOf: v.pipe(
          v.optional(
            v.pipe(
              v.string(),
              v.regex(/^-?(?:0|[1-9]\d*)$/),
              v.metadata({ type: 'integer' }),
              v.transform((input) => globalThis.Number(input)),
              v.number(),
              v.safeInteger(),
            ),
            '3',
          ),
          v.metadata({ default: 3 }),
        ),
        hasOwnProperty: v.exactOptional(
          v.pipe(
            v.string(),
            v.metadata({ type: 'boolean' }),
            v.pipe(
              v.string(),
              v.regex(/^(?:true|1|yes|on|y|enabled|false|0|no|off|n|disabled)$/i),
              v.transform((input) => /^(?:true|1|yes|on|y|enabled)$/i.test(input)),
            ),
          ),
        ),
        isPrototypeOf: v.exactOptional(
          v.pipe(
            v.unknown(),
            v.metadata({ type: 'array', items: { type: 'integer' } }),
            v.transform((input) =>
              input === undefined || globalThis.Array.isArray(input) ? input : [input],
            ),
            v.array(
              v.pipe(
                v.string(),
                v.regex(/^-?(?:0|[1-9]\d*)$/),
                v.metadata({ type: 'integer' }),
                v.transform((input) => globalThis.Number(input)),
                v.number(),
                v.safeInteger(),
              ),
            ),
          ),
        ),
        toLocaleString: v.exactOptional(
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
  ),
  (c) => {},
)
