import { defineHandler } from 'hono/handler'
import { type } from 'arktype'

export const get202401ReportsHandler = defineHandler({
  response: { '~standard': type('string[]')['~standard'] },
})(async (c) => {})
