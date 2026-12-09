import { defineHandler } from 'hono/handler'
import * as v from 'valibot'
import { TagSchema, PetSchema, NewPetSchema } from './components'

export const getHandler = defineHandler({ response: v.object({ status: v.literal('ok') }) })

export const getPetsHandler = defineHandler({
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
})

export const postPetsHandler = defineHandler({
  header: v.object({ 'x-request-id': v.exactOptional(v.string()) }),
  json: NewPetSchema,
  response: PetSchema,
})

export const getPetsPetIdHandler = defineHandler({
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
})

export const deletePetsPetIdHandler = defineHandler({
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
})

export const postPetsPetIdPhotosHandler = defineHandler({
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
})

export const get202401ReportsHandler = defineHandler({ response: v.array(v.string()) })
