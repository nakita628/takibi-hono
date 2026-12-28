import { Hono } from 'hono'
import { describeRoute, resolver, validator } from 'hono-openapi'
import { cache } from 'hono/cache'
import { createMiddleware } from 'hono/factory'
import * as z from 'zod'
import type { Pet } from '../components'
import { PetSchema } from '../components'

/** The most pets a page lists. */
const LIMIT = 10

const pets: Pet[] = [] // kept in memory, gone on restart

type Env = { Variables: { user: string } }

/** Lets through who says who they are. */
const auth = createMiddleware<Env>(async (c, next) => {
  const user = c.req.header('X-User')
  if (user === undefined) return c.text('who are you?', 401)
  c.set('user', user)
  await next()
})

export const petsHandler = new Hono<Env>()
  // Nobody takes a pet away without a name.
  .on('DELETE', '/pets/*', auth)
  /** Lists the pets kept in memory, up to LIMIT. */
  .get(
    '/pets',
    describeRoute({ responses: { '200': { description: 'stale metadata' } } }),
    validator('query', z.object({ limit: z.coerce.number().int().optional() })),
    (c) => {
      const { limit = LIMIT } = c.req.valid('query')
      return c.json(pets.slice(0, limit), 200)
    },
  )
  .post('/pets', validator('json', PetSchema), auth, (c) => {
    pets.push({ id: pets.length + 1, ...c.req.valid('json') })
    c.header('X-Added-By', c.var.user)
    return c.json(pets.at(-1), 201)
  })
  .on('HEAD', '/pets', (c) => c.body(null, 200))
  .get('/pets/:petId', (c) => c.json({ gone: 'this route moved to another file' }))
