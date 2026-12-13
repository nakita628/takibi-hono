import { Hono } from 'hono'
import { describeRoute, validator } from 'hono-openapi'
import * as z from 'zod'
import { FieldsResponse } from '../components'

export const typesHandler = new Hono().post(
  '/types',
  describeRoute({ operationId: 'types', responses: { '200': FieldsResponse } }),
  validator(
    'json',
    z.object({
      either: z.union([z.int(), z.string()]).exactOptional(),
      flagged: z.union([z.number(), z.boolean()]).nullable().exactOptional(),
      bounded: z
        .union([
          z.int().min(1),
          z.string().check((ctx) => {
            if ([...ctx.value].length < 2)
              ctx.issues.push({
                code: 'too_small',
                minimum: 2,
                origin: 'string',
                inclusive: true,
                input: ctx.value,
              })
          }),
        ])
        .exactOptional(),
      moment: z.iso.datetime({ offset: true }).exactOptional(),
      clock: z
        .string()
        .regex(
          /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)?$/,
        )
        .exactOptional(),
      inherited: z
        .object({
          constructor: z.preprocess(
            (val) => (typeof val === 'function' ? undefined : val),
            z.int().optional(),
          ),
          name: z.string().exactOptional(),
        })
        .overwrite((val) => {
          if (val['constructor'] === undefined) delete val['constructor']
          return val
        })
        .exactOptional(),
      labelled: z
        .looseObject({ name: z.string().exactOptional() })
        .refine((val) =>
          globalThis.Object.entries(val).every(
            ([key, value]) => ['name'].includes(key) || z.int().safeParse(value).success,
          ),
        )
        .exactOptional(),
    }),
  ),
  (c) => {},
)
