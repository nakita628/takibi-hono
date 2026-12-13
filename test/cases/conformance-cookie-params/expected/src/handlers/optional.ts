import { Hono } from 'hono'
import { describeRoute, validator } from 'hono-openapi'
import * as z from 'zod'
import { FieldsResponse } from '../components'

export const optionalHandler = new Hono().get(
  '/optional',
  describeRoute({ operationId: 'cookieOptional', responses: { '200': FieldsResponse } }),
  validator(
    'cookie',
    z.preprocess(
      (val) =>
        typeof val === 'object' && val !== null && !globalThis.Array.isArray(val)
          ? globalThis.Object.assign(globalThis.Object.create(null), val)
          : val,
      z.object({
        int_opt: z
          .preprocess(
            (val) =>
              typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                ? globalThis.Number(val)
                : val,
            z.number().int(),
          )
          .exactOptional(),
        int64_opt: z.coerce.bigint().pipe(z.int64()).exactOptional(),
        bool_opt: z.stringbool().exactOptional(),
        str_opt: z.string().exactOptional(),
        ienum: z
          .preprocess(
            (val) =>
              typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                ? globalThis.Number(val)
                : val,
            z.union([z.literal(1), z.literal(2), z.literal(3)]),
          )
          .exactOptional(),
        benum: z.stringbool().pipe(z.literal(true)).exactOptional(),
        iconst: z
          .preprocess(
            (val) =>
              typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                ? globalThis.Number(val)
                : val,
            z.literal(7),
          )
          .exactOptional(),
        senum: z.enum(['asc', 'desc']).exactOptional(),
        ioneof: z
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
        range: z
          .preprocess(
            (val) =>
              typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                ? globalThis.Number(val)
                : val,
            z.number().int().min(1).max(100),
          )
          .exactOptional(),
        length: z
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
        pattern: z
          .string()
          .regex(/^[a-z]+-\d{1,3}$/)
          .exactOptional(),
        ref_int: z
          .preprocess(
            (val) =>
              typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                ? globalThis.Number(val)
                : val,
            z.number().int().min(0),
          )
          .exactOptional(),
        prefs: z
          .object({
            theme: z.string().exactOptional(),
            size: z
              .preprocess(
                (val) =>
                  typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                    ? globalThis.Number(val)
                    : val,
                z.number().int(),
              )
              .exactOptional(),
          })
          .exactOptional(),
        obj: z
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
        tx_lower: z.string().toLowerCase().exactOptional(),
        tx_email: z.string().toLowerCase().pipe(z.email()).exactOptional(),
        'session-id': z
          .preprocess(
            (val) =>
              typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                ? globalThis.Number(val)
                : val,
            z.number().int(),
          )
          .exactOptional(),
        'user.id': z
          .preprocess(
            (val) =>
              typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                ? globalThis.Number(val)
                : val,
            z.number().int(),
          )
          .exactOptional(),
        Int_Opt: z.string().exactOptional(),
        inull: z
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
