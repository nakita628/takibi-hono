import { Hono } from 'hono'
import { describeRoute, validator } from 'hono-openapi'
import * as v from 'valibot'
import { FieldsResponse } from '../components'

export const optionalHandler = new Hono().get(
  '/optional',
  describeRoute({ operationId: 'queryOptional', responses: { '200': FieldsResponse } }),
  validator(
    'query',
    v.pipe(
      v.unknown(),
      v.metadata({
        type: 'object',
        properties: {
          int_opt: { type: 'integer' },
          int64_opt: { type: 'integer', format: 'int64' },
          num_opt: { type: 'number' },
          bool_opt: { type: 'boolean' },
          str_opt: { type: 'string' },
          uuid_opt: { type: 'string', format: 'uuid' },
          arr_opt: { type: 'array', items: { type: 'integer' } },
          'page-size': { type: 'integer' },
          'filter[name]': { type: 'string' },
          $top: { type: 'integer' },
          'user.id': { type: 'integer' },
          'ids[]': { type: 'array', items: { type: 'integer' } },
          Int_Opt: { type: 'string' },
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
        num_opt: v.exactOptional(
          v.pipe(
            v.string(),
            v.regex(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/),
            v.metadata({ type: 'number' }),
            v.transform((input) => globalThis.Number(input)),
            v.number(),
            v.finite(),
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
        uuid_opt: v.exactOptional(
          v.pipe(
            v.string(),
            v.regex(
              /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/,
            ),
          ),
        ),
        arr_opt: v.exactOptional(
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
        'page-size': v.exactOptional(
          v.pipe(
            v.string(),
            v.regex(/^-?(?:0|[1-9]\d*)$/),
            v.metadata({ type: 'integer' }),
            v.transform((input) => globalThis.Number(input)),
            v.number(),
            v.safeInteger(),
          ),
        ),
        'filter[name]': v.exactOptional(v.string()),
        $top: v.exactOptional(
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
        'ids[]': v.exactOptional(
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
        Int_Opt: v.exactOptional(v.string()),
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
