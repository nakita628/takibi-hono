import { Hono } from 'hono'
import { describeRoute, validator } from 'hono-openapi'
import * as v from 'valibot'
import { FieldsResponse } from '../components'

export const optionalHandler = new Hono().get(
  '/optional',
  describeRoute({ operationId: 'headerOptional', responses: { '200': FieldsResponse } }),
  validator(
    'header',
    v.pipe(
      v.unknown(),
      v.metadata({
        type: 'object',
        properties: {
          'x-int-opt': { type: 'integer' },
          'x-int64-opt': { type: 'integer', format: 'int64' },
          'x-bool-opt': { type: 'boolean' },
          'x-str-opt': { type: 'string' },
          'x-ienum': { type: 'integer', enum: [1, 2, 3] },
          'x-benum': { type: 'boolean', enum: [true] },
          'x-iconst': { type: 'integer', const: 7 },
          'x-senum': { type: 'string', enum: ['asc', 'desc'] },
          'x-ioneof': { oneOf: [{ type: 'integer' }, { type: 'string', enum: ['all'] }] },
          'x-range': { type: 'integer', minimum: 1, maximum: 100 },
          'x-length': { type: 'string', minLength: 2, maxLength: 4 },
          'x-pattern': { type: 'string', pattern: '^[a-z]+-\\d{1,3}$' },
          'x-tx-lower': { type: 'string' },
          'x-tx-email': { type: 'string', format: 'email' },
          'x-ref-int': { type: 'integer', minimum: 0 },
          'x-str-arr': { type: 'array', items: { type: 'string' } },
          'x-obj': {
            type: 'object',
            properties: { a: { type: 'integer' }, b: { type: 'string' } },
          },
          'x-objx': {
            type: 'object',
            properties: { a: { type: 'integer' }, b: { type: 'string' } },
          },
          'x-request-id': { type: 'string', format: 'uuid' },
          'x-rate-limit': { type: 'integer' },
          'accept-version': { type: 'integer' },
          x_underscore: { type: 'integer' },
          'x-inull': { type: ['integer', 'null'] },
          constructor: { type: 'integer' },
        },
      }),
      v.transform((input) =>
        typeof input === 'object' && input !== null && !globalThis.Array.isArray(input)
          ? globalThis.Object.assign(globalThis.Object.create(null), input)
          : input,
      ),
      v.object({
        'x-int-opt': v.exactOptional(
          v.pipe(
            v.string(),
            v.regex(/^-?(?:0|[1-9]\d*)$/),
            v.metadata({ type: 'integer' }),
            v.transform((input) => globalThis.Number(input)),
            v.number(),
            v.safeInteger(),
          ),
        ),
        'x-int64-opt': v.exactOptional(
          v.pipe(
            v.string(),
            v.metadata({ type: 'integer', format: 'int64' }),
            v.pipe(
              v.string(),
              v.regex(/^-?\d+$/),
              v.transform((input) => globalThis.BigInt(input)),
              v.minValue(-9223372036854775808n),
              v.maxValue(9223372036854775807n),
            ),
          ),
        ),
        'x-bool-opt': v.exactOptional(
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
        'x-str-opt': v.exactOptional(v.string()),
        'x-ienum': v.exactOptional(
          v.pipe(
            v.string(),
            v.regex(/^-?(?:0|[1-9]\d*)$/),
            v.metadata({ type: 'integer', enum: [1, 2, 3] }),
            v.transform((input) => globalThis.Number(input)),
            v.union([v.literal(1), v.literal(2), v.literal(3)]),
          ),
        ),
        'x-benum': v.exactOptional(
          v.pipe(
            v.string(),
            v.metadata({ type: 'boolean', enum: [true] }),
            v.pipe(
              v.string(),
              v.regex(/^(?:true|1|yes|on|y|enabled|false|0|no|off|n|disabled)$/i),
              v.transform((input) => /^(?:true|1|yes|on|y|enabled)$/i.test(input)),
              v.literal(true),
            ),
          ),
        ),
        'x-iconst': v.exactOptional(
          v.pipe(
            v.string(),
            v.regex(/^-?(?:0|[1-9]\d*)$/),
            v.metadata({ type: 'integer', enum: [7] }),
            v.transform((input) => globalThis.Number(input)),
            v.literal(7),
          ),
        ),
        'x-senum': v.exactOptional(v.picklist(['asc', 'desc'])),
        'x-ioneof': v.exactOptional(
          v.pipe(
            v.unknown(),
            v.metadata({ oneOf: [{ type: 'integer' }, { type: 'string', enum: ['all'] }] }),
            v.union([
              v.pipe(
                v.string(),
                v.regex(/^-?(?:0|[1-9]\d*)$/),
                v.metadata({ type: 'integer' }),
                v.transform((input) => globalThis.Number(input)),
                v.number(),
                v.safeInteger(),
              ),
              v.literal('all'),
            ]),
          ),
        ),
        'x-range': v.exactOptional(
          v.pipe(
            v.string(),
            v.regex(/^-?(?:0|[1-9]\d*)$/),
            v.metadata({ type: 'integer', minimum: 1, maximum: 100 }),
            v.transform((input) => globalThis.Number(input)),
            v.number(),
            v.safeInteger(),
            v.minValue(1),
            v.maxValue(100),
          ),
        ),
        'x-length': v.exactOptional(v.pipe(v.string(), v.minCodePoints(2), v.maxCodePoints(4))),
        'x-pattern': v.exactOptional(v.pipe(v.string(), v.regex(/^[a-z]+-\d{1,3}$/))),
        'x-tx-lower': v.exactOptional(v.pipe(v.string(), v.toLowerCase())),
        'x-tx-email': v.exactOptional(v.pipe(v.string(), v.toLowerCase(), v.email())),
        'x-ref-int': v.exactOptional(
          v.pipe(
            v.string(),
            v.regex(/^-?(?:0|[1-9]\d*)$/),
            v.metadata({ type: 'integer', minimum: 0 }),
            v.transform((input) => globalThis.Number(input)),
            v.number(),
            v.safeInteger(),
            v.minValue(0),
          ),
        ),
        'x-str-arr': v.exactOptional(
          v.pipe(
            v.unknown(),
            v.metadata({ type: 'array', items: { type: 'string' } }),
            v.transform((input) =>
              input === undefined || globalThis.Array.isArray(input) ? input : [input],
            ),
            v.array(v.string()),
          ),
        ),
        'x-obj': v.exactOptional(
          v.object({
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
        ),
        'x-objx': v.exactOptional(
          v.object({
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
        ),
        'x-request-id': v.exactOptional(
          v.pipe(
            v.string(),
            v.regex(
              /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/,
            ),
          ),
        ),
        'x-rate-limit': v.exactOptional(
          v.pipe(
            v.string(),
            v.regex(/^-?(?:0|[1-9]\d*)$/),
            v.metadata({ type: 'integer' }),
            v.transform((input) => globalThis.Number(input)),
            v.number(),
            v.safeInteger(),
          ),
        ),
        'accept-version': v.exactOptional(
          v.pipe(
            v.string(),
            v.regex(/^-?(?:0|[1-9]\d*)$/),
            v.metadata({ type: 'integer' }),
            v.transform((input) => globalThis.Number(input)),
            v.number(),
            v.safeInteger(),
          ),
        ),
        x_underscore: v.exactOptional(
          v.pipe(
            v.string(),
            v.regex(/^-?(?:0|[1-9]\d*)$/),
            v.metadata({ type: 'integer' }),
            v.transform((input) => globalThis.Number(input)),
            v.number(),
            v.safeInteger(),
          ),
        ),
        'x-inull': v.exactOptional(
          v.pipe(
            v.unknown(),
            v.metadata({ type: ['integer', 'null'] }),
            v.transform((input) => (input === 'null' ? null : input)),
            v.nullable(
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
        constructor: v.exactOptional(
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
