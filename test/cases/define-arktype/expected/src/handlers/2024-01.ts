import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import { type } from 'arktype'

export const _202401Handler = new Hono().get(
  '/2024-01/reports',
  defineHandler({ response: { '~standard': type('string[]')['~standard'] } })(async (c) => {}),
)
