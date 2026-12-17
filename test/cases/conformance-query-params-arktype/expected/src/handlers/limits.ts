import { Hono } from 'hono'
import { describeRoute, validator } from 'hono-openapi'
import { type } from 'arktype'
import { FieldsResponse } from '../components'

export const limitsHandler = new Hono().get(
  '/limits',
  describeRoute({ operationId: 'queryLimits', responses: { '200': FieldsResponse } }),
  validator(
    'query',
    type({
      'range?': type('string')
        .pipe((data, ctx) => {
          const value = /^-?(?:0|[1-9]\d*)$/.test(data)
            ? globalThis.Number(data)
            : globalThis.Number.NaN
          return globalThis.Number.isSafeInteger(value) ? value : ctx.error('an integer')
        })
        .to('number.integer >= 1 & number.integer <= 100'),
      'exclusive?': type('string')
        .pipe((data, ctx) => {
          const value = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(data)
            ? globalThis.Number(data)
            : globalThis.Number.NaN
          return globalThis.Number.isFinite(value) ? value : ctx.error('a number')
        })
        .to('number > 0 & number < 1'),
      'multiple?': type('string')
        .pipe((data, ctx) => {
          const value = /^-?(?:0|[1-9]\d*)$/.test(data)
            ? globalThis.Number(data)
            : globalThis.Number.NaN
          return globalThis.Number.isSafeInteger(value) ? value : ctx.error('an integer')
        })
        .to('number.integer % 5'),
      'int64range?': type('string')
        .pipe((data, ctx) =>
          /^-?\d+$/.test(data) ? globalThis.BigInt(data) : ctx.error('an integer'),
        )
        .narrow((data) => data >= -9223372036854775808n && data <= 9223372036854775807n)
        .narrow((data, ctx) => data >= 1n || ctx.reject({ code: 'min', rule: 1 }))
        .narrow((data, ctx) => data <= 100n || ctx.reject({ code: 'max', rule: 100 })),
      'length?': type('string')
        .narrow(
          (data, ctx) =>
            globalThis.Array.from(data).length >= 2 ||
            ctx.reject({
              code: 'minLength',
              rule: 2,
              actual: globalThis.String(globalThis.Array.from(data).length),
            }),
        )
        .narrow(
          (data, ctx) =>
            globalThis.Array.from(data).length <= 4 ||
            ctx.reject({
              code: 'maxLength',
              rule: 4,
              actual: globalThis.String(globalThis.Array.from(data).length),
            }),
        ),
      'pattern?': type('string').and(/^[a-z]+-\d{1,3}$/),
      'items?': type('unknown').pipe(
        (data) => (data === undefined || globalThis.Array.isArray(data) ? data : [data]),
        type(
          type(
            type('string').pipe((data, ctx) => {
              const value = /^-?(?:0|[1-9]\d*)$/.test(data)
                ? globalThis.Number(data)
                : globalThis.Number.NaN
              return globalThis.Number.isSafeInteger(value) ? value : ctx.error('an integer')
            }),
          ).array(),
        ).and(type('2 <= unknown[] <= 3')),
      ),
      'unique?': type('unknown').pipe(
        (data) => (data === undefined || globalThis.Array.isArray(data) ? data : [data]),
        type(
          type('string').pipe((data, ctx) => {
            const value = /^-?(?:0|[1-9]\d*)$/.test(data)
              ? globalThis.Number(data)
              : globalThis.Number.NaN
            return globalThis.Number.isSafeInteger(value) ? value : ctx.error('an integer')
          }),
        )
          .array()
          .narrow((data: unknown[]) => new globalThis.Set(data).size === data.length),
      ),
      'ranged_items?': type('unknown').pipe(
        (data) => (data === undefined || globalThis.Array.isArray(data) ? data : [data]),
        type(
          type('string')
            .pipe((data, ctx) => {
              const value = /^-?(?:0|[1-9]\d*)$/.test(data)
                ? globalThis.Number(data)
                : globalThis.Number.NaN
              return globalThis.Number.isSafeInteger(value) ? value : ctx.error('an integer')
            })
            .to('number.integer >= 1 & number.integer <= 9'),
        ).array(),
      ),
    }),
  ),
  (c) => {},
)
