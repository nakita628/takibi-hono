import { defineHandler } from 'hono/handler'
import * as z from 'zod'
import { TagSchema, PetSchema, NewPetSchema } from '#src/components/schemas/index.ts'

export const getPetsHandler = defineHandler({
  query: z.object({
    limit: z
      .preprocess(
        (val) =>
          typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val) ? globalThis.Number(val) : val,
        z.number().int().min(1).max(100),
      )
      .exactOptional(),
    tag: TagSchema.exactOptional(),
  }),
  header: z.object({ 'x-request-id': z.string().exactOptional() }),
  cookie: z.object({ session: z.string().exactOptional() }),
  response: z.array(PetSchema),
})(async (c, { query, header, cookie }) => {})

export const postPetsHandler = defineHandler({
  header: z.object({ 'x-request-id': z.string().exactOptional() }),
  json: NewPetSchema,
  response: PetSchema,
})(async (c, { header, json }) => {})

export const getPetsPetIdHandler = defineHandler({
  param: z.object({
    petId: z.preprocess(
      (val) =>
        typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val) ? globalThis.Number(val) : val,
      z.number().int().min(1),
    ),
  }),
  response: PetSchema,
})(async (c, { param }) => {})

export const deletePetsPetIdHandler = defineHandler({
  param: z.object({
    petId: z.preprocess(
      (val) =>
        typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val) ? globalThis.Number(val) : val,
      z.number().int(),
    ),
  }),
})(async (c, { param }) => {})

export const postPetsPetIdPhotosHandler = defineHandler({
  param: z.object({
    petId: z.preprocess(
      (val) =>
        typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val) ? globalThis.Number(val) : val,
      z.number().int(),
    ),
  }),
  form: z.object({ caption: z.string().min(1), featured: z.stringbool().exactOptional() }),
})(async (c, { param, form }) => {})
