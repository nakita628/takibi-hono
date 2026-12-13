import { defineHandler } from 'hono/handler'
import * as v from 'valibot'

export const get202401ReportsHandler = defineHandler({ response: v.array(v.string()) })(async (
  c,
) => {})
