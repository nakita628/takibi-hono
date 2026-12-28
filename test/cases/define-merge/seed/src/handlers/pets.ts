import { Hono } from 'hono'
import { createMiddleware } from 'hono/factory'
import { defineHandler } from 'hono/handler'
import * as z from 'zod'
import type { Pet } from '../components'
import { NewPetSchema, PetSchema } from '../components'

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
      query: z.object({ limit: z.coerce.number().optional() }),
    })(countRequests, async (c, { query }) => pets.slice(0, query.limit ?? LIMIT)),
  )
  .post(
    '/pets',
    defineHandler({ json: NewPetSchema, response: PetSchema })(async (c, { json }) => {
      const pet = { id: pets.length + 1, ...json }
      pets.push(pet)
      c.status(201)
      return pet
    }),
  )
  .get(
    '/pets/:petId',
    auth,
    defineHandler((c) => c.body(`no pet ${c.req.param('petId')}`, 404)),
  )
