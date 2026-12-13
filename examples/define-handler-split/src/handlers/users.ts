import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import { HTTPException } from 'hono/http-exception'
import * as z from 'zod'

import { UserSchema, NewUserSchema } from '../components'
import { store } from '../store'

export const usersHandler = new Hono()
  .get(
    '/users',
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
          .default(20)
          .exactOptional(),
      }),
      response: z.array(UserSchema),
    })(async (c, { query }) => store.users().slice(0, query.limit ?? 20)),
  )
  .post(
    '/users',
    defineHandler({ json: NewUserSchema, response: UserSchema })(async (c, { json }) => {
      c.status(201)
      return store.addUser(json.name)
    }),
  )
  .get(
    '/users/:userId',
    defineHandler({
      param: z.object({
        userId: z.preprocess(
          (val) =>
            typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
              ? globalThis.Number(val)
              : val,
          z.number().int().min(1),
        ),
      }),
      response: UserSchema,
    })(async (c, { param }) => {
      const user = store.user(param.userId)
      if (!user) throw new HTTPException(404, { res: c.json({ message: 'user not found' }, 404) })
      return user
    }),
  )
