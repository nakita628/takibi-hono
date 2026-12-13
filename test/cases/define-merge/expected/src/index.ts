import { Hono } from 'hono'
import {
  getHandler,
  getPetsHandler,
  postPetsHandler,
  getPetsPetIdHandler,
  deletePetsPetIdHandler,
  postPetsPetIdPhotosHandler,
  get202401ReportsHandler,
} from './handlers'
import { logger } from 'hono/logger'

export const app = new Hono().basePath('/api')

app.use(logger())

export const api = app
  .get('/', getHandler)
  .get('/pets', getPetsHandler)
  .post('/pets', postPetsHandler)
  .get('/pets/:petId', getPetsPetIdHandler)
  .delete('/pets/:petId', deletePetsPetIdHandler)
  .post('/pets/:petId/photos', postPetsPetIdPhotosHandler)
  .get('/2024-01/reports', get202401ReportsHandler)
  .notFound((c) => c.text('custom not found', 404))

export type AppType = typeof api

export default app

export const port = 3000
