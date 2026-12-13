import { defineHandler } from 'hono/handler'
import * as v from 'valibot'

export const getHandler = defineHandler({ response: v.object({ status: v.literal('ok') }) })(async (
  c,
) => {})
