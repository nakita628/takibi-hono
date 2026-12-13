import { defineHandler } from 'hono/handler'
import { type } from 'arktype'

export const getHandler = defineHandler({
  response: { '~standard': type({ status: "'ok'" })['~standard'] },
})(async (c) => {})
