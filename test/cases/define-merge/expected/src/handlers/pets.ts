import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import * as z from 'zod'
import { TagSchema, PetSchema, NewPetSchema } from '../components'
import { createMiddleware } from 'hono/factory'
import type { Pet } from '../components'

const LIMIT = 10

const pets: Pet[] = []

const countRequests = createMiddleware(async (c, next) => {
  await next()
  c.res.headers.set('X-Requests-Seen', String(pets.length))
})

type Env = { Variables: { user: string } }

/** Lets through who says who they are. */
const auth = createMiddleware<Env>(async (c, next) => {
  const user = c.req.header('X-User')
  if (user === undefined) return c.text('who are you?', 401)
  c.set('user', user)
  await next()
})

export const petsHandler = new Hono<Env>()
  // The photos of a pet are not everyone's.
  .use('/pets/:petId/photos', auth)
  /** Lists the pets kept in memory, up to LIMIT. */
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
    })(countRequests, async (c, { query }) => pets.slice(0, query.limit ?? LIMIT)),
  )
  .post(
    '/pets',
    defineHandler({
      header: z.object({ 'x-request-id': z.string().exactOptional() }),
      json: NewPetSchema,
      response: PetSchema,
    })(async (c, { json }) => {
      const pet = { id: pets.length + 1, ...json }
      pets.push(pet)
      c.status(201)
      return pet
    }),
  )
  .get(
    '/pets/:petId',
    auth,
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
    })((c) => c.body(`no pet ${c.req.param('petId')}`, 404)),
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
