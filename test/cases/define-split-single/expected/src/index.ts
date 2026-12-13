import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import * as z from 'zod'

export const TagSchema = z.enum(['dog', 'cat', 'bird'])

export type Tag = z.infer<typeof TagSchema>

export const PetSchema = z
  .object({ id: z.int(), name: z.string().min(1), tag: TagSchema.exactOptional() })
  .meta({ description: 'A pet in the store' })

export type Pet = z.infer<typeof PetSchema>

export const NewPetSchema = z.object({ name: z.string().min(1), tag: TagSchema.exactOptional() })

export type NewPet = z.infer<typeof NewPetSchema>

export const ErrorSchema = z.object({ message: z.string() })

export type Error = z.infer<typeof ErrorSchema>

export const LimitParamsSchema = z.preprocess(
  (val) =>
    typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val) ? globalThis.Number(val) : val,
  z.number().int().min(1).max(100),
)

export const RequestIdParamsSchema = z.string()

export const TotalCountHeaderSchema = z.int()

export const ApiKeySecurityScheme = { type: 'apiKey', in: 'header', name: 'X-API-Key' }

export const NewPetRequestBody = {
  required: true,
  content: { 'application/json': { schema: NewPetSchema } },
}

export const NotFoundResponse = {
  description: 'Not found',
  content: { 'application/json': { schema: ErrorSchema } },
}

export const BadRequestResponse = { description: 'Bad request' }

export const app = new Hono().basePath('/api')

export const __root = app.get(
  '/',
  defineHandler({ response: z.object({ status: z.literal('ok') }) })(async (c) => {}),
)

export const pets = app
  .get(
    '/pets',
    defineHandler({
      query: z.object({
        limit: z
          .preprocess(
            (val) =>
              typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                ? globalThis.Number(val)
                : val,
            z.number().int().min(1).max(100),
          )
          .exactOptional(),
        tag: TagSchema.exactOptional(),
      }),
      header: z.object({ 'x-request-id': z.string().exactOptional() }),
      cookie: z.object({ session: z.string().exactOptional() }),
      response: z.array(PetSchema),
    })(async (c, { query, header, cookie }) => {}),
  )
  .post(
    '/pets',
    defineHandler({
      header: z.object({ 'x-request-id': z.string().exactOptional() }),
      json: NewPetSchema,
      response: PetSchema,
    })(async (c, { header, json }) => {}),
  )
  .get(
    '/pets/:petId',
    defineHandler({
      param: z.object({
        petId: z.preprocess(
          (val) =>
            typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
              ? globalThis.Number(val)
              : val,
          z.number().int().min(1),
        ),
      }),
      response: PetSchema,
    })(async (c, { param }) => {}),
  )
  .delete(
    '/pets/:petId',
    defineHandler({
      param: z.object({
        petId: z.preprocess(
          (val) =>
            typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
              ? globalThis.Number(val)
              : val,
          z.number().int(),
        ),
      }),
    })(async (c, { param }) => {}),
  )
  .post(
    '/pets/:petId/photos',
    defineHandler({
      param: z.object({
        petId: z.preprocess(
          (val) =>
            typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
              ? globalThis.Number(val)
              : val,
          z.number().int(),
        ),
      }),
      form: z.object({ caption: z.string().min(1), featured: z.stringbool().exactOptional() }),
    })(async (c, { param, form }) => {}),
  )

export const _202401 = app.get(
  '/2024-01/reports',
  defineHandler({ response: z.array(z.string()) })(async (c) => {}),
)

export default app
