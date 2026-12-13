import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import * as z from 'zod'

import { PostSchema, NewPostSchema } from '../components'
import { store } from '../store'

export const postsHandler = new Hono()
  .get(
    '/posts',
    defineHandler({
      query: z.object({
        authorId: z
          .preprocess(
            (val) =>
              typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
                ? globalThis.Number(val)
                : val,
            z.number().int().min(1),
          )
          .exactOptional(),
      }),
      response: z.array(PostSchema),
    })(async (c, { query }) => store.posts(query.authorId)),
  )
  .post(
    '/posts',
    defineHandler({ json: NewPostSchema, response: PostSchema })(async (c, { json }) => {
      c.status(201)
      return store.addPost(json.authorId, json.title)
    }),
  )
