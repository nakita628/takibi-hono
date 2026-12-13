import { Hono } from 'hono'
import { logger } from 'hono/logger'
import { petsHandler } from './handlers'

export const app = new Hono().basePath('/api')

app.use(logger())

export const api = app
  .route('/', petsHandler)
  .notFound((c) => c.text('custom not found', 404))

export default app

export const port = 3000
