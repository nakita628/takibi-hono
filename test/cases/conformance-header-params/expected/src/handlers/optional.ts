import { Hono } from 'hono'
import { describeRoute, validator } from 'hono-openapi'
import * as z from 'zod'
import { FieldsResponse } from '../components'

export const optionalHandler = new Hono().get(
  '/optional',
  describeRoute({ operationId: 'headerOptional', responses: { '200': FieldsResponse } }),
  validator(
    'header',
    z.preprocess(
      (val) =>
        typeof val === 'object' && val !== null && !globalThis.Array.isArray(val)
          ? globalThis.Object.assign(globalThis.Object.create(null), val)
          : val,
      z.object({
        'x-int-opt': z
          .preprocess(
            (val) =>
              typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                ? globalThis.Number(val)
                : val,
            z.number().int(),
          )
          .exactOptional(),
        'x-int64-opt': z.coerce.bigint().pipe(z.int64()).exactOptional(),
        'x-bool-opt': z.stringbool().exactOptional(),
        'x-str-opt': z.string().exactOptional(),
        'x-ienum': z
          .preprocess(
            (val) =>
              typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                ? globalThis.Number(val)
                : val,
            z.union([z.literal(1), z.literal(2), z.literal(3)]),
          )
          .exactOptional(),
        'x-benum': z.stringbool().pipe(z.literal(true)).exactOptional(),
        'x-iconst': z
          .preprocess(
            (val) =>
              typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                ? globalThis.Number(val)
                : val,
            z.literal(7),
          )
          .exactOptional(),
        'x-senum': z.enum(['asc', 'desc']).exactOptional(),
        'x-ioneof': z
          .union([
            z.preprocess(
              (val) =>
                typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                  ? globalThis.Number(val)
                  : val,
              z.number().int(),
            ),
            z.literal('all'),
          ])
          .exactOptional(),
        'x-range': z
          .preprocess(
            (val) =>
              typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                ? globalThis.Number(val)
                : val,
            z.number().int().min(1).max(100),
          )
          .exactOptional(),
        'x-length': z
          .string()
          .check((ctx) => {
            if ([...ctx.value].length < 2)
              ctx.issues.push({
                code: 'too_small',
                minimum: 2,
                origin: 'string',
                inclusive: true,
                input: ctx.value,
              })
          })
          .check((ctx) => {
            if ([...ctx.value].length > 4)
              ctx.issues.push({
                code: 'too_big',
                maximum: 4,
                origin: 'string',
                inclusive: true,
                input: ctx.value,
              })
          })
          .exactOptional(),
        'x-pattern': z
          .string()
          .regex(/^[a-z]+-\d{1,3}$/)
          .exactOptional(),
        'x-tx-lower': z.string().toLowerCase().exactOptional(),
        'x-tx-email': z.string().toLowerCase().pipe(z.email()).exactOptional(),
        'x-ref-int': z
          .preprocess(
            (val) =>
              typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                ? globalThis.Number(val)
                : val,
            z.number().int().min(0),
          )
          .exactOptional(),
        'x-str-arr': z
          .preprocess(
            (val) => (val === undefined || globalThis.Array.isArray(val) ? val : [val]),
            z.array(z.string()),
          )
          .exactOptional(),
        'x-obj': z
          .object({
            a: z
              .preprocess(
                (val) =>
                  typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                    ? globalThis.Number(val)
                    : val,
                z.number().int(),
              )
              .exactOptional(),
            b: z.string().exactOptional(),
          })
          .exactOptional(),
        'x-objx': z
          .object({
            a: z
              .preprocess(
                (val) =>
                  typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                    ? globalThis.Number(val)
                    : val,
                z.number().int(),
              )
              .exactOptional(),
            b: z.string().exactOptional(),
          })
          .exactOptional(),
        'x-request-id': z.uuid().exactOptional(),
        'x-rate-limit': z
          .preprocess(
            (val) =>
              typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                ? globalThis.Number(val)
                : val,
            z.number().int(),
          )
          .exactOptional(),
        'accept-version': z
          .preprocess(
            (val) =>
              typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                ? globalThis.Number(val)
                : val,
            z.number().int(),
          )
          .exactOptional(),
        x_underscore: z
          .preprocess(
            (val) =>
              typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                ? globalThis.Number(val)
                : val,
            z.number().int(),
          )
          .exactOptional(),
        'x-inull': z
          .preprocess(
            (val) => (val === 'null' ? null : val),
            z
              .preprocess(
                (val) =>
                  typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                    ? globalThis.Number(val)
                    : val,
                z.number().int(),
              )
              .nullable(),
          )
          .exactOptional(),
        constructor: z
          .preprocess(
            (val) =>
              typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                ? globalThis.Number(val)
                : val,
            z.number().int(),
          )
          .exactOptional(),
      }),
    ),
  ),
  (c) => {},
)
