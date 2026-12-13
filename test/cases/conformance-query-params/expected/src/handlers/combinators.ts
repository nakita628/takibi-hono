import { Hono } from 'hono'
import { describeRoute, validator } from 'hono-openapi'
import * as z from 'zod'
import { FieldsResponse } from '../components'

export const combinatorsHandler = new Hono().get(
  '/combinators',
  describeRoute({ operationId: 'queryCombinators', responses: { '200': FieldsResponse } }),
  validator(
    'query',
    z.object({
      allof: z
        .preprocess(
          (val) =>
            typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
              ? globalThis.Number(val)
              : val,
          z.number().int().min(5),
        )
        .exactOptional(),
      allof_range: z
        .intersection(
          z.preprocess(
            (val) =>
              typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                ? globalThis.Number(val)
                : val,
            z.number().int().min(1),
          ),
          z.preprocess(
            (val) =>
              typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                ? globalThis.Number(val)
                : val,
            z.number().int().max(10),
          ),
        )
        .exactOptional(),
      oneof_is: z
        .union([
          z.preprocess(
            (val) =>
              typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                ? globalThis.Number(val)
                : val,
            z.number().int(),
          ),
          z.string(),
        ])
        .exactOptional(),
      oneof_ib: z
        .union([
          z.preprocess(
            (val) =>
              typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                ? globalThis.Number(val)
                : val,
            z.number().int(),
          ),
          z.stringbool(),
        ])
        .exactOptional(),
      anyof_ns: z
        .union([
          z.preprocess(
            (val) =>
              typeof val === 'string' && /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(val)
                ? globalThis.Number(val)
                : val,
            z.number(),
          ),
          z.string(),
        ])
        .exactOptional(),
      mixed: z
        .preprocess(
          (val) => (val === '1' ? 1 : val),
          z.union([z.literal(1), z.literal('a'), z.literal('2')]),
        )
        .exactOptional(),
      not_zero: z
        .preprocess(
          (val) =>
            typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
              ? globalThis.Number(val)
              : val,
          z.number().int(),
        )
        .refine((val) => val !== 0)
        .exactOptional(),
      not_enum: z
        .any()
        .refine((val) => ![1, 2].includes(val))
        .exactOptional(),
      not_string: z
        .any()
        .refine((val) => typeof val !== 'string')
        .exactOptional(),
      typeless_min: z
        .preprocess(
          (val) =>
            typeof val === 'string' && /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(val)
              ? globalThis.Number(val)
              : val,
          z.number().min(1),
        )
        .exactOptional(),
      typeless_len: z
        .string()
        .check((ctx) => {
          if ([...ctx.value].length < 3)
            ctx.issues.push({
              code: 'too_small',
              minimum: 3,
              origin: 'string',
              inclusive: true,
              input: ctx.value,
            })
        })
        .exactOptional(),
      nconst: z
        .preprocess(
          (val) =>
            typeof val === 'string' && /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(val)
              ? globalThis.Number(val)
              : val,
          z.literal(2),
        )
        .exactOptional(),
      multi: z
        .union([
          z.preprocess(
            (val) =>
              typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                ? globalThis.Number(val)
                : val,
            z.number().int(),
          ),
          z.string(),
        ])
        .exactOptional(),
      multi_nb: z
        .union([
          z.preprocess(
            (val) =>
              typeof val === 'string' && /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(val)
                ? globalThis.Number(val)
                : val,
            z.number(),
          ),
          z.stringbool(),
        ])
        .exactOptional(),
      tuple: z
        .preprocess(
          (val) => (val === undefined || globalThis.Array.isArray(val) ? val : [val]),
          z.tuple(
            [
              z
                .preprocess(
                  (val) =>
                    typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                      ? globalThis.Number(val)
                      : val,
                  z.number().int(),
                )
                .optional(),
              z.string().optional(),
            ],
            z.stringbool(),
          ),
        )
        .exactOptional(),
    }),
  ),
  (c) => {},
)
