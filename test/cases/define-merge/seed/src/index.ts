import { Hono } from 'hono'
import { logger } from 'hono/logger'
import { getPetsHandler, getPetsPetIdHandler, postPetsHandler } from './handlers'

export const app = new Hono().basePath('/api')

app.use(logger())

export const api = app
  .get('/pets', getPetsHandler)
  .post('/pets', postPetsHandler)
  .get('/pets/:petId', getPetsPetIdHandler)
  .notFound((c) => c.text('custom not found', 404))

export type AppType = typeof api

export default app

export const port = 3000
