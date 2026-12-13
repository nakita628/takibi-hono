import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import { type } from 'arktype'

export const __rootHandler = new Hono().get(
  '/',
  defineHandler({ response: { '~standard': type({ status: "'ok'" })['~standard'] } })(
    async (c) => {},
  ),
)
