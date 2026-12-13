import { Hono } from 'hono'
import { describeRoute, validator } from 'hono-openapi'
import * as z from 'zod'
import { FieldsResponse } from '../components'

export const urlencodedHandler = new Hono().post(
  '/urlencoded',
  describeRoute({ operationId: 'urlencoded', responses: { '200': FieldsResponse } }),
  validator(
    'form',
    z.preprocess(
      (val) =>
        typeof val === 'object' && val !== null && !globalThis.Array.isArray(val)
          ? globalThis.Object.assign(globalThis.Object.create(null), val)
          : val,
      z.object({
        name: z.string().exactOptional(),
        age: z
          .preprocess(
            (val) =>
              typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                ? globalThis.Number(val)
                : val,
            z.number().int().min(0),
          )
          .exactOptional(),
        ratio: z
          .preprocess(
            (val) =>
              typeof val === 'string' && /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(val)
                ? globalThis.Number(val)
                : val,
            z.number(),
          )
          .exactOptional(),
        big: z.coerce.bigint().pipe(z.int64()).exactOptional(),
        active: z.stringbool().exactOptional(),
        level: z
          .preprocess(
            (val) =>
              typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                ? globalThis.Number(val)
                : val,
            z.union([z.literal(1), z.literal(2)]),
          )
          .exactOptional(),
        agreed: z.stringbool().pipe(z.literal(true)).exactOptional(),
        limit: z
          .preprocess(
            (val) =>
              typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                ? globalThis.Number(val)
                : val,
            z.number().int(),
          )
          .default(20)
          .exactOptional(),
        count: z
          .preprocess(
            (val) =>
              typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                ? globalThis.Number(val)
                : val,
            z.number().int().min(0),
          )
          .exactOptional(),
        flag: z.stringbool().exactOptional(),
        tags: z
          .preprocess(
            (val) => (val === undefined || globalThis.Array.isArray(val) ? val : [val]),
            z.array(z.string()),
          )
          .exactOptional(),
        ids: z
          .preprocess(
            (val) => (val === undefined || globalThis.Array.isArray(val) ? val : [val]),
            z.array(
              z.preprocess(
                (val) =>
                  typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                    ? globalThis.Number(val)
                    : val,
                z.number().int(),
              ),
            ),
          )
          .exactOptional(),
        moment: z.iso.datetime({ offset: true }).exactOptional(),
        clock: z
          .string()
          .regex(
            /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)?$/,
          )
          .exactOptional(),
        maybe: z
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
        label: z.string().nullable().exactOptional(),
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
