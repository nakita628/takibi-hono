import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import * as z from 'zod'

export const _202401Handler = new Hono().get(
  '/2024-01/reports',
  defineHandler({ response: z.array(z.string()) })(async (c) => {}),
)
