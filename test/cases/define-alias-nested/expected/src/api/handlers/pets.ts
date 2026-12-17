import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import * as v from 'valibot'
import { TagSchema, PetSchema, NewPetSchema } from '../../components'

export const petsHandler = new Hono()
  .get(
    '/pets',
    defineHandler({
      query: v.object({
        limit: v.exactOptional(
          v.pipe(
            v.string(),
            v.regex(/^-?(?:0|[1-9]\d*)$/),
            v.metadata({ type: 'integer', minimum: 1, maximum: 100 }),
            v.transform((input) => globalThis.Number(input)),
            v.number(),
            v.safeInteger(),
            v.minValue(1),
            v.maxValue(100),
          ),
        ),
        tag: v.exactOptional(TagSchema),
      }),
      header: v.object({ 'x-request-id': v.exactOptional(v.string()) }),
      cookie: v.object({ session: v.exactOptional(v.string()) }),
      response: v.array(PetSchema),
    })(async (c, { query, header, cookie }) => {}),
  )
  .post(
    '/pets',
    defineHandler({
      header: v.object({ 'x-request-id': v.exactOptional(v.string()) }),
      json: NewPetSchema,
      response: PetSchema,
    })(async (c, { header, json }) => {}),
  )
  .get(
    '/pets/:petId',
    defineHandler({
      param: v.object({
        petId: v.pipe(
          v.string(),
          v.regex(/^-?(?:0|[1-9]\d*)$/),
          v.metadata({ type: 'integer', minimum: 1 }),
          v.transform((input) => globalThis.Number(input)),
          v.number(),
          v.safeInteger(),
          v.minValue(1),
        ),
      }),
      response: PetSchema,
    })(async (c, { param }) => {}),
  )
  .delete(
    '/pets/:petId',
    defineHandler({
      param: v.object({
        petId: v.pipe(
          v.string(),
          v.regex(/^-?(?:0|[1-9]\d*)$/),
          v.metadata({ type: 'integer' }),
          v.transform((input) => globalThis.Number(input)),
          v.number(),
          v.safeInteger(),
        ),
      }),
    })(async (c, { param }) => {}),
  )
  .post(
    '/pets/:petId/photos',
    defineHandler({
      param: v.object({
        petId: v.pipe(
          v.string(),
          v.regex(/^-?(?:0|[1-9]\d*)$/),
          v.metadata({ type: 'integer' }),
          v.transform((input) => globalThis.Number(input)),
          v.number(),
          v.safeInteger(),
        ),
      }),
      form: v.object({
        caption: v.pipe(v.string(), v.minCodePoints(1)),
        featured: v.exactOptional(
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
      }),
    })(async (c, { param, form }) => {}),
  )
