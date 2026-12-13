import { Hono } from 'hono'
import { describeRoute, validator } from 'hono-openapi'
import * as v from 'valibot'
import { FieldsResponse } from '../components'

export const urlencodedHandler = new Hono().post(
  '/urlencoded',
  describeRoute({ operationId: 'urlencoded', responses: { '200': FieldsResponse } }),
  validator(
    'form',
    v.pipe(
      v.unknown(),
      v.metadata({
        type: 'object',
        properties: {
          name: { type: 'string' },
          age: { type: 'integer', minimum: 0 },
          ratio: { type: 'number' },
          big: { type: 'integer', format: 'int64' },
          active: { type: 'boolean' },
          level: { type: 'integer', enum: [1, 2] },
          agreed: { type: 'boolean', const: true },
          limit: { type: 'integer', default: 20 },
          count: { type: 'integer', minimum: 0 },
          flag: { type: 'boolean' },
          tags: { type: 'array', items: { type: 'string' } },
          ids: { type: 'array', items: { type: 'integer' } },
          moment: { type: 'string', format: 'date-time' },
          clock: { type: 'string', format: 'time' },
          maybe: { type: ['integer', 'null'] },
          label: { type: ['string', 'null'] },
          constructor: { type: 'integer' },
        },
      }),
      v.transform((input) =>
        typeof input === 'object' && input !== null && !globalThis.Array.isArray(input)
          ? globalThis.Object.assign(globalThis.Object.create(null), input)
          : input,
      ),
      v.object({
        name: v.exactOptional(v.string()),
        age: v.exactOptional(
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
        ratio: v.exactOptional(
          v.pipe(
            v.string(),
            v.regex(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/),
            v.metadata({ type: 'number' }),
            v.transform((input) => globalThis.Number(input)),
            v.number(),
            v.finite(),
          ),
        ),
        big: v.exactOptional(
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
        active: v.exactOptional(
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
        level: v.exactOptional(
          v.pipe(
            v.string(),
            v.regex(/^-?(?:0|[1-9]\d*)$/),
            v.metadata({ type: 'integer', enum: [1, 2] }),
            v.transform((input) => globalThis.Number(input)),
            v.union([v.literal(1), v.literal(2)]),
          ),
        ),
        agreed: v.exactOptional(
          v.pipe(
            v.string(),
            v.metadata({ type: 'boolean', const: true }),
            v.pipe(
              v.string(),
              v.regex(/^(?:true|1|yes|on|y|enabled|false|0|no|off|n|disabled)$/i),
              v.transform((input) => /^(?:true|1|yes|on|y|enabled)$/i.test(input)),
              v.literal(true),
            ),
          ),
        ),
        limit: v.pipe(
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
        count: v.exactOptional(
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
        flag: v.exactOptional(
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
        tags: v.exactOptional(
          v.pipe(
            v.unknown(),
            v.metadata({ type: 'array', items: { type: 'string' } }),
            v.transform((input) =>
              input === undefined || globalThis.Array.isArray(input) ? input : [input],
            ),
            v.array(v.string()),
          ),
        ),
        ids: v.exactOptional(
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
        moment: v.exactOptional(
          v.pipe(
            v.string(),
            v.regex(
              /^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))T(?:(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|([+-](?:[01]\d|2[0-3]):[0-5]\d)))$/,
            ),
          ),
        ),
        clock: v.exactOptional(
          v.pipe(
            v.string(),
            v.regex(
              /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)?$/,
            ),
          ),
        ),
        maybe: v.exactOptional(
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
        label: v.exactOptional(v.nullable(v.string())),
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
