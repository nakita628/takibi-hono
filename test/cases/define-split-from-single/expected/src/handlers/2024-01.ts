import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import * as z from 'zod'

export const _202401Handler = new Hono().get(
  '/2024-01/reports',
  defineHandler({ response: z.array(z.string()) })(async () => ['2024-01']).respondWith(
    (c, reports) => c.json(reports, 200, { 'Cache-Control': 'max-age=86400' }),
  ),
)
