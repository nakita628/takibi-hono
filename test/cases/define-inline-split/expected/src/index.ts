import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import * as z from 'zod'
import { TagSchema, PetSchema, NewPetSchema } from './components'

export const app = new Hono().basePath('/api')

const getHandler = defineHandler({ response: z.object({ status: z.literal('ok') }) })(async (
  c,
) => {})

export const __root = app.get('/', getHandler)

const getPetsHandler = defineHandler({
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

const postPetsHandler = defineHandler({
  header: z.object({ 'x-request-id': z.string().exactOptional() }),
  json: NewPetSchema,
  response: PetSchema,
})(async (c, { header, json }) => {})

const getPetsPetIdHandler = defineHandler({
  param: z.object({
    petId: z.preprocess(
      (val) =>
        typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val) ? globalThis.Number(val) : val,
      z.number().int().min(1),
    ),
  }),
  response: PetSchema,
})(async (c, { param }) => {})

const deletePetsPetIdHandler = defineHandler({
  param: z.object({
    petId: z.preprocess(
      (val) =>
        typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val) ? globalThis.Number(val) : val,
      z.number().int(),
    ),
  }),
})(async (c, { param }) => {})

const postPetsPetIdPhotosHandler = defineHandler({
  param: z.object({
    petId: z.preprocess(
      (val) =>
        typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val) ? globalThis.Number(val) : val,
      z.number().int(),
    ),
  }),
  form: z.object({ caption: z.string().min(1), featured: z.stringbool().exactOptional() }),
})(async (c, { param, form }) => {})

export const pets = app
  .get('/pets', getPetsHandler)
  .post('/pets', postPetsHandler)
  .get('/pets/:petId', getPetsPetIdHandler)
  .delete('/pets/:petId', deletePetsPetIdHandler)
  .post('/pets/:petId/photos', postPetsPetIdPhotosHandler)

const get202401ReportsHandler = defineHandler({ response: z.array(z.string()) })(async (c) => {})

export const _202401 = app.get('/2024-01/reports', get202401ReportsHandler)

export default app
