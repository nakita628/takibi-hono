import { Hono } from 'hono'
import { describeRoute, resolver, validator } from 'hono-openapi'
import * as z from 'zod'
import {
  TagSchema,
  PetSchema,
  NewPetSchema,
  NotFoundResponse,
  BadRequestResponse,
} from '../components'
import { cache } from 'hono/cache'
import { createMiddleware } from 'hono/factory'
import type { Pet } from '../components'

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
    describeRoute({
      operationId: 'listPets',
      summary: 'List pets',
      description: 'Lists the pets, newest first.',
      tags: ['pets'],
      responses: {
        '200': {
          description: 'The pets',
          headers: { 'X-Total-Count': { $ref: '#/components/headers/TotalCount' } },
          content: { 'application/json': { schema: resolver(z.array(PetSchema)) } },
        },
      },
    }),
    validator(
      'query',
      z.object({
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
    ),
    validator('header', z.object({ 'x-request-id': z.string().exactOptional() })),
    validator('cookie', z.object({ session: z.string().exactOptional() })),
    (c) => {
      const { limit = LIMIT } = c.req.valid('query')
      return c.json(pets.slice(0, limit), 200)
    },
  )
  .post(
    '/pets',
    describeRoute({
      operationId: 'createPet',
      summary: 'Create a pet',
      tags: ['pets'],
      security: [{ apiKey: [] }],
      responses: {
        '201': {
          description: 'Created',
          content: { 'application/json': { schema: resolver(PetSchema) } },
        },
        '400': BadRequestResponse,
      },
    }),
    validator('header', z.object({ 'x-request-id': z.string().exactOptional() })),
    validator('json', NewPetSchema),
    auth,
    (c) => {
      pets.push({ id: pets.length + 1, ...c.req.valid('json') })
      c.header('X-Added-By', c.var.user)
      return c.json(pets.at(-1), 201)
    },
  )
  .get(
    '/pets/:petId',
    describeRoute({
      operationId: 'getPet',
      deprecated: true,
      responses: {
        '200': {
          description: 'The pet',
          content: { 'application/json': { schema: resolver(PetSchema) } },
        },
        '404': NotFoundResponse,
      },
    }),
    validator(
      'param',
      z.object({
        petId: z.preprocess(
          (val) =>
            typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
              ? globalThis.Number(val)
              : val,
          z.number().int().min(1),
        ),
      }),
    ),
    (c) => c.json({ gone: 'this route moved to another file' }),
  )
  .delete(
    '/pets/:petId',
    describeRoute({ operationId: 'deletePet', responses: { '204': { description: 'Deleted' } } }),
    validator(
      'param',
      z.object({
        petId: z.preprocess(
          (val) =>
            typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
              ? globalThis.Number(val)
              : val,
          z.number().int(),
        ),
      }),
    ),
    (c) => {},
  )
  .post(
    '/pets/:petId/photos',
    describeRoute({
      operationId: 'uploadPhoto',
      responses: { '201': { description: 'Uploaded' } },
    }),
    validator(
      'param',
      z.object({
        petId: z.preprocess(
          (val) =>
            typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
              ? globalThis.Number(val)
              : val,
          z.number().int(),
        ),
      }),
    ),
    validator(
      'form',
      z.object({ caption: z.string().min(1), featured: z.stringbool().exactOptional() }),
    ),
    (c) => {},
  )
