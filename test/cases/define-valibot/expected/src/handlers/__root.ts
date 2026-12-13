import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import * as v from 'valibot'

export const __rootHandler = new Hono().get(
  '/',
  defineHandler({ response: v.object({ status: v.literal('ok') }) })(async (c) => {}),
)
