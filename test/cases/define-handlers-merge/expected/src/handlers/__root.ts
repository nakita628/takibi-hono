import { defineHandler } from 'hono/handler'
import * as z from 'zod'

export const getHandler = defineHandler({ response: z.object({ status: z.literal('ok') }) })(
  async (c) => ({ status: 'ok' as const }),
)
