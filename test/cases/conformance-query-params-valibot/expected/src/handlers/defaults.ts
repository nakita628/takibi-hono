import { Hono } from 'hono'
import { describeRoute, validator } from 'hono-openapi'
import * as v from 'valibot'
import { FieldsResponse } from '../components'

export const defaultsHandler = new Hono().get(
  '/defaults',
  describeRoute({ operationId: 'queryDefaults', responses: { '200': FieldsResponse } }),
  validator(
    'query',
    v.object({
      int_def: v.pipe(
        v.optional(
          v.pipe(
            v.string(),
            v.regex(/^-?(?:0|[1-9]\d*)$/),
            v.metadata({ type: 'integer' }),
            v.transform((input) => globalThis.Number(input)),
            v.number(),
            v.safeInteger(),
          ),
          '20',
        ),
        v.metadata({ default: 20 }),
      ),
      int64_def: v.optional(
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
        '5',
      ),
      num_def: v.pipe(
        v.optional(
          v.pipe(
            v.string(),
            v.regex(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/),
            v.metadata({ type: 'number' }),
            v.transform((input) => globalThis.Number(input)),
            v.number(),
            v.finite(),
          ),
          '0.5',
        ),
        v.metadata({ default: 0.5 }),
      ),
      bool_def: v.pipe(
        v.optional(
          v.pipe(
            v.string(),
            v.metadata({ type: 'boolean' }),
            v.pipe(
              v.string(),
              v.regex(/^(?:true|1|yes|on|y|enabled|false|0|no|off|n|disabled)$/i),
              v.transform((input) => /^(?:true|1|yes|on|y|enabled)$/i.test(input)),
            ),
          ),
          'false',
        ),
        v.metadata({ default: false }),
      ),
      bool_def_true: v.pipe(
        v.optional(
          v.pipe(
            v.string(),
            v.metadata({ type: 'boolean' }),
            v.pipe(
              v.string(),
              v.regex(/^(?:true|1|yes|on|y|enabled|false|0|no|off|n|disabled)$/i),
              v.transform((input) => /^(?:true|1|yes|on|y|enabled)$/i.test(input)),
            ),
          ),
          'true',
        ),
        v.metadata({ default: true }),
      ),
      str_def: v.optional(v.string(), 'fallback'),
      enum_def: v.optional(v.picklist(['asc', 'desc']), 'asc'),
      arr_def: v.optional(
        v.pipe(
          v.unknown(),
          v.metadata({ type: 'array', items: { type: 'string' } }),
          v.transform((input) =>
            input === undefined || globalThis.Array.isArray(input) ? input : [input],
          ),
          v.array(v.string()),
        ),
        [],
      ),
      arr_int_def: v.pipe(
        v.optional(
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
          ['1', '2'],
        ),
        v.metadata({ default: [1, 2] }),
      ),
    }),
  ),
  (c) => {},
)
