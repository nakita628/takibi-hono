import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import * as z from 'zod'

export const __rootHandler = new Hono().get(
  '/',
  defineHandler({ response: z.object({ status: z.literal('ok') }) })(async (c) => ({
    status: 'ok' as const,
  })),
)
