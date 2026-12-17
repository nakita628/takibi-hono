import { Hono } from 'hono'
import { describeRoute, validator } from 'hono-openapi'
import { type } from 'arktype'
import { IdSchema, FieldsResponse } from '../components'

export const numbersHandler = new Hono().post(
  '/numbers',
  describeRoute({ operationId: 'numbers', responses: { '200': FieldsResponse } }),
  validator(
    'json',
    type({
      'id?': type('bigint | number.integer')
        .or(/^-?\d+$/)
        .pipe((data) => globalThis.BigInt(data))
        .narrow((data) => data >= -9223372036854775808n && data <= 9223372036854775807n),
      'unsigned?': type('bigint | number.integer')
        .or(/^-?\d+$/)
        .pipe((data) => globalThis.BigInt(data))
        .narrow((data) => data >= 0n && data <= 18446744073709551615n),
      'ranged?': type('bigint | number.integer')
        .or(/^-?\d+$/)
        .pipe((data) => globalThis.BigInt(data))
        .narrow((data) => data >= -9223372036854775808n && data <= 9223372036854775807n)
        .narrow((data, ctx) => data >= 1n || ctx.reject({ code: 'min', rule: 1 }))
        .narrow((data, ctx) => data <= 100n || ctx.reject({ code: 'max', rule: 100 })),
      'level?': type('bigint | number.integer')
        .or(/^-?\d+$/)
        .pipe((data) => globalThis.BigInt(data))
        .to('1n | 2n'),
      'version?': type('bigint | number.integer')
        .or(/^-?\d+$/)
        .pipe((data) => globalThis.BigInt(data))
        .to('5n'),
      'cursor?': type('bigint | number.integer')
        .or(/^-?\d+$/)
        .pipe((data) => globalThis.BigInt(data))
        .narrow((data) => data >= -9223372036854775808n && data <= 9223372036854775807n),
      'maybe?': type(
        type('bigint | number.integer')
          .or(/^-?\d+$/)
          .pipe((data) => globalThis.BigInt(data))
          .narrow((data) => data >= -9223372036854775808n && data <= 9223372036854775807n),
      ).or('null'),
      'ids?': type(
        type('bigint | number.integer')
          .or(/^-?\d+$/)
          .pipe((data) => globalThis.BigInt(data))
          .narrow((data) => data >= -9223372036854775808n && data <= 9223372036854775807n),
      ).array(),
      'small?': 'number.integer >= -2147483648 & number.integer <= 2147483647',
      'ref?': IdSchema,
    }).and(
      type('object').narrow(
        (data, ctx) =>
          (!globalThis.Array.isArray(data) && typeof data !== 'function') ||
          ctx.mustBe('an object'),
      ),
    ),
  ),
  (c) => {},
)
