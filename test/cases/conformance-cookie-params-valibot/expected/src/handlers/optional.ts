import { Hono } from 'hono'
import { describeRoute, validator } from 'hono-openapi'
import * as v from 'valibot'
import { FieldsResponse } from '../components'

export const optionalHandler = new Hono().get(
  '/optional',
  describeRoute({ operationId: 'cookieOptional', responses: { '200': FieldsResponse } }),
  validator(
    'cookie',
    v.pipe(
      v.unknown(),
      v.metadata({
        type: 'object',
        properties: {
          int_opt: { type: 'integer' },
          int64_opt: { type: 'integer', format: 'int64' },
          bool_opt: { type: 'boolean' },
          str_opt: { type: 'string' },
          ienum: { type: 'integer', enum: [1, 2, 3] },
          benum: { type: 'boolean', enum: [true] },
          iconst: { type: 'integer', const: 7 },
          senum: { type: 'string', enum: ['asc', 'desc'] },
          ioneof: { oneOf: [{ type: 'integer' }, { type: 'string', enum: ['all'] }] },
          range: { type: 'integer', minimum: 1, maximum: 100 },
          length: { type: 'string', minLength: 2, maxLength: 4 },
          pattern: { type: 'string', pattern: '^[a-z]+-\\d{1,3}$' },
          ref_int: { type: 'integer', minimum: 0 },
          prefs: {
            type: 'object',
            properties: { theme: { type: 'string' }, size: { type: 'integer' } },
          },
          obj: { type: 'object', properties: { a: { type: 'integer' }, b: { type: 'string' } } },
          tx_lower: { type: 'string' },
          tx_email: { type: 'string', format: 'email' },
          'session-id': { type: 'integer' },
          'user.id': { type: 'integer' },
          Int_Opt: { type: 'string' },
          inull: { type: ['integer', 'null'] },
          constructor: { type: 'integer' },
        },
      }),
      v.transform((input) =>
        typeof input === 'object' && input !== null && !globalThis.Array.isArray(input)
          ? globalThis.Object.assign(globalThis.Object.create(null), input)
          : input,
      ),
      v.object({
        int_opt: v.exactOptional(
          v.pipe(
            v.string(),
            v.regex(/^-?(?:0|[1-9]\d*)$/),
            v.metadata({ type: 'integer' }),
            v.transform((input) => globalThis.Number(input)),
            v.number(),
            v.safeInteger(),
          ),
        ),
        int64_opt: v.exactOptional(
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
        bool_opt: v.exactOptional(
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
        str_opt: v.exactOptional(v.string()),
        ienum: v.exactOptional(
          v.pipe(
            v.string(),
            v.regex(/^-?(?:0|[1-9]\d*)$/),
            v.metadata({ type: 'integer', enum: [1, 2, 3] }),
            v.transform((input) => globalThis.Number(input)),
            v.union([v.literal(1), v.literal(2), v.literal(3)]),
          ),
        ),
        benum: v.exactOptional(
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
        iconst: v.exactOptional(
          v.pipe(
            v.string(),
            v.regex(/^-?(?:0|[1-9]\d*)$/),
            v.metadata({ type: 'integer', enum: [7] }),
            v.transform((input) => globalThis.Number(input)),
            v.literal(7),
          ),
        ),
        senum: v.exactOptional(v.picklist(['asc', 'desc'])),
        ioneof: v.exactOptional(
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
        range: v.exactOptional(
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
        length: v.exactOptional(v.pipe(v.string(), v.minCodePoints(2), v.maxCodePoints(4))),
        pattern: v.exactOptional(v.pipe(v.string(), v.regex(/^[a-z]+-\d{1,3}$/))),
        ref_int: v.exactOptional(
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
        prefs: v.exactOptional(
          v.object({
            theme: v.exactOptional(v.string()),
            size: v.exactOptional(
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
        obj: v.exactOptional(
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
        tx_lower: v.exactOptional(v.pipe(v.string(), v.toLowerCase())),
        tx_email: v.exactOptional(v.pipe(v.string(), v.toLowerCase(), v.email())),
        'session-id': v.exactOptional(
          v.pipe(
            v.string(),
            v.regex(/^-?(?:0|[1-9]\d*)$/),
            v.metadata({ type: 'integer' }),
            v.transform((input) => globalThis.Number(input)),
            v.number(),
            v.safeInteger(),
          ),
        ),
        'user.id': v.exactOptional(
          v.pipe(
            v.string(),
            v.regex(/^-?(?:0|[1-9]\d*)$/),
            v.metadata({ type: 'integer' }),
            v.transform((input) => globalThis.Number(input)),
            v.number(),
            v.safeInteger(),
          ),
        ),
        Int_Opt: v.exactOptional(v.string()),
        inull: v.exactOptional(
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
