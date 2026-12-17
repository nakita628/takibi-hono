// The app of the pet store.
import { Hono } from 'hono'
import { logger } from 'hono/logger'
import {
  getHandler,
  getPetsHandler,
  postPetsHandler,
  getPetsPetIdHandler,
  deletePetsPetIdHandler,
  postPetsPetIdPhotosHandler,
  get202401ReportsHandler,
} from './handlers'

// No onError: the defaults answer the failures.
export const app = new Hono().basePath('/api')

app.use(logger())

// Every route of the app, registered by name.
export const api = app
  .get('/', getHandler)
  .get('/pets', getPetsHandler)
  .post('/pets', postPetsHandler)
  .get('/pets/:petId', getPetsPetIdHandler)
  .delete('/pets/:petId', deletePetsPetIdHandler)
  .post('/pets/:petId/photos', postPetsPetIdPhotosHandler)
  .get('/2024-01/reports', get202401ReportsHandler)
  .notFound((c) => c.text('custom not found', 404))

/** What the server runs. */
export default app
