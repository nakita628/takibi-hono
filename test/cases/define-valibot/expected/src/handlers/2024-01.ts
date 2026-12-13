import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import * as v from 'valibot'

export const _202401Handler = new Hono().get(
  '/2024-01/reports',
  defineHandler({ response: v.array(v.string()) })(async (c) => {}),
)
