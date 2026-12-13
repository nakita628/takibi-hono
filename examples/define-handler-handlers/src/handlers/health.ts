import { defineHandler } from 'hono/handler'
import * as z from 'zod'

export const getHealthHandler = defineHandler({ response: z.object({ status: z.literal('ok') }) })(
  async () => ({ status: 'ok' as const }),
)
