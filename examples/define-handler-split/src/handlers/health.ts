import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import * as z from 'zod'

export const healthHandler = new Hono().get(
  '/health',
  defineHandler({ response: z.object({ status: z.literal('ok') }) })(async () => ({
    status: 'ok' as const,
  })),
)
