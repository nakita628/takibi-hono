import { defineHandler } from 'hono/handler'
import * as z from 'zod'

export const get202401ReportsHandler = defineHandler({ response: z.array(z.string()) })(
  async () => ['2024-01'],
).respondWith((c, reports) => c.json(reports, 200, { 'Cache-Control': 'max-age=86400' }))
