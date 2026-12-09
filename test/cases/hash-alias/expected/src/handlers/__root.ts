import { Hono } from 'hono'
import { getHandler } from '#/routes.ts'

export const rootHandler = new Hono().get(
  '/',
  getHandler(async (c) => {}),
)
