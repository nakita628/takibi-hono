import { Hono } from 'hono'
import { describeRoute, validator } from 'hono-openapi'
import * as v from 'valibot'
import { FieldsResponse } from '../components'

export const headersHandler = new Hono().get(
  '/headers',
  describeRoute({ operationId: 'headerParams', responses: { '200': FieldsResponse } }),
  validator(
    'header',
    v.object({
      'x-integer': v.exactOptional(
        v.pipe(
          v.string(),
          v.regex(/^-?(?:0|[1-9]\d*)$/),
          v.metadata({ type: 'integer' }),
          v.transform((input) => globalThis.Number(input)),
          v.number(),
          v.safeInteger(),
        ),
      ),
      'x-int32': v.exactOptional(
        v.pipe(
          v.string(),
          v.regex(/^-?(?:0|[1-9]\d*)$/),
          v.metadata({
            type: 'integer',
            format: 'int32',
            minimum: -2147483648,
            maximum: 2147483647,
          }),
          v.transform((input) => globalThis.Number(input)),
          v.number(),
          v.safeInteger(),
          v.minValue(-2147483648),
          v.maxValue(2147483647),
        ),
      ),
      'x-int64': v.exactOptional(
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
      'x-bigint': v.exactOptional(
        v.pipe(
          v.string(),
          v.metadata({ type: 'integer', format: 'bigint' }),
          v.pipe(
            v.string(),
            v.regex(/^-?\d+$/),
            v.transform((input) => globalThis.BigInt(input)),
            v.bigint(),
          ),
        ),
      ),
      'x-uint32': v.exactOptional(
        v.pipe(
          v.string(),
          v.regex(/^-?(?:0|[1-9]\d*)$/),
          v.metadata({ type: 'integer', format: 'uint32', minimum: 0, maximum: 4294967295 }),
          v.transform((input) => globalThis.Number(input)),
          v.number(),
          v.safeInteger(),
          v.minValue(0),
          v.maxValue(4294967295),
        ),
      ),
      'x-uint64': v.exactOptional(
        v.pipe(
          v.string(),
          v.metadata({ type: 'integer', format: 'uint64' }),
          v.pipe(
            v.string(),
            v.regex(/^-?\d+$/),
            v.transform((input) => globalThis.BigInt(input)),
            v.minValue(0n),
            v.maxValue(18446744073709551615n),
          ),
        ),
      ),
      'x-number': v.exactOptional(
        v.pipe(
          v.string(),
          v.regex(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/),
          v.metadata({ type: 'number' }),
          v.transform((input) => globalThis.Number(input)),
          v.number(),
          v.finite(),
        ),
      ),
      'x-float': v.exactOptional(
        v.pipe(
          v.string(),
          v.regex(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/),
          v.metadata({
            type: 'number',
            format: 'float',
            minimum: -3.4028234663852886e38,
            maximum: 3.4028234663852886e38,
          }),
          v.transform((input) => globalThis.Number(input)),
          v.number(),
          v.finite(),
          v.minValue(-3.4028234663852886e38),
          v.maxValue(3.4028234663852886e38),
        ),
      ),
      'x-float32': v.exactOptional(
        v.pipe(
          v.string(),
          v.regex(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/),
          v.metadata({
            type: 'number',
            format: 'float32',
            minimum: -3.4028234663852886e38,
            maximum: 3.4028234663852886e38,
          }),
          v.transform((input) => globalThis.Number(input)),
          v.number(),
          v.finite(),
          v.minValue(-3.4028234663852886e38),
          v.maxValue(3.4028234663852886e38),
        ),
      ),
      'x-float64': v.exactOptional(
        v.pipe(
          v.string(),
          v.regex(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/),
          v.metadata({ type: 'number', format: 'float64' }),
          v.transform((input) => globalThis.Number(input)),
          v.number(),
          v.finite(),
        ),
      ),
      'x-double': v.exactOptional(
        v.pipe(
          v.string(),
          v.regex(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/),
          v.metadata({ type: 'number', format: 'double' }),
          v.transform((input) => globalThis.Number(input)),
          v.number(),
          v.finite(),
        ),
      ),
      'x-numpassword': v.exactOptional(
        v.pipe(
          v.string(),
          v.regex(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/),
          v.metadata({ type: 'number', format: 'password' }),
          v.transform((input) => globalThis.Number(input)),
          v.number(),
          v.finite(),
        ),
      ),
      'x-boolean': v.exactOptional(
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
      'x-string': v.exactOptional(v.string()),
      'x-email': v.exactOptional(v.pipe(v.string(), v.email())),
      'x-uuid': v.exactOptional(
        v.pipe(
          v.string(),
          v.regex(
            /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/,
          ),
        ),
      ),
      'x-uuidv4': v.exactOptional(
        v.pipe(
          v.string(),
          v.regex(
            /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12})$/,
          ),
        ),
      ),
      'x-uuidv7': v.exactOptional(
        v.pipe(
          v.string(),
          v.regex(
            /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-7[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12})$/,
          ),
        ),
      ),
      'x-url': v.exactOptional(v.pipe(v.string(), v.url())),
      'x-uri': v.exactOptional(v.pipe(v.string(), v.url())),
      'x-httpurl': v.exactOptional(v.pipe(v.string(), v.url(), v.regex(/^https?:\/\//))),
      'x-hostname': v.exactOptional(
        v.pipe(
          v.string(),
          v.regex(
            /^(?=.{1,253}\.?$)[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[-0-9a-zA-Z]{0,61}[0-9a-zA-Z])?)*\.?$/,
          ),
        ),
      ),
      'x-hex': v.exactOptional(v.pipe(v.string(), v.hexadecimal())),
      'x-base64': v.exactOptional(v.pipe(v.string(), v.base64())),
      'x-base64url': v.exactOptional(v.pipe(v.string(), v.regex(/^[A-Za-z0-9_-]*$/))),
      'x-nanoid': v.exactOptional(v.pipe(v.string(), v.nanoid())),
      'x-cuid2': v.exactOptional(v.pipe(v.string(), v.cuid2())),
      'x-ulid': v.exactOptional(v.pipe(v.string(), v.ulid())),
      'x-ipv4': v.exactOptional(v.pipe(v.string(), v.ipv4())),
      'x-ipv6': v.exactOptional(v.pipe(v.string(), v.ipv6())),
      'x-cidrv4': v.exactOptional(
        v.pipe(
          v.string(),
          v.regex(
            /^((25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\/([0-9]|[1-2][0-9]|3[0-2])$/,
          ),
        ),
      ),
      'x-cidrv6': v.exactOptional(
        v.pipe(
          v.string(),
          v.regex(
            /^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:))\/(12[0-8]|1[01][0-9]|[1-9]?[0-9])$/,
          ),
        ),
      ),
      'x-date': v.exactOptional(
        v.pipe(
          v.string(),
          v.regex(
            /^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))$/,
          ),
        ),
      ),
      'x-time': v.exactOptional(
        v.pipe(
          v.string(),
          v.regex(
            /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)?$/,
          ),
        ),
      ),
      'x-datetime': v.exactOptional(
        v.pipe(
          v.string(),
          v.regex(
            /^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))T(?:(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|([+-](?:[01]\d|2[0-3]):[0-5]\d)))$/,
          ),
        ),
      ),
      'x-duration': v.exactOptional(
        v.pipe(
          v.string(),
          v.regex(
            /^P(?:(\d+W)|(?!.*W)(?=\d|T\d)(\d+Y)?(\d+M)?(\d+D)?(T(?=\d)(\d+H)?(\d+M)?(\d+([.,]\d+)?S)?)?)$/,
          ),
        ),
      ),
      'x-byte': v.exactOptional(v.string()),
      'x-strpassword': v.exactOptional(v.string()),
      'x-mac': v.exactOptional(v.pipe(v.string(), v.mac())),
      'x-e164': v.exactOptional(v.pipe(v.string(), v.regex(/^\+[1-9]\d{6,14}$/))),
      'x-creditcard': v.exactOptional(v.pipe(v.string(), v.creditCard())),
      'x-iban': v.exactOptional(v.string()),
      'x-currencycode': v.exactOptional(v.string()),
      'x-ksuid': v.exactOptional(v.pipe(v.string(), v.regex(/^[A-Za-z0-9]{27}$/))),
      'x-xid': v.exactOptional(v.pipe(v.string(), v.regex(/^[0-9a-vA-V]{20}$/))),
      'x-guid': v.exactOptional(
        v.pipe(
          v.string(),
          v.regex(
            /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$/,
          ),
        ),
      ),
      'x-ids': v.exactOptional(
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
    }),
  ),
  (c) => {},
)
