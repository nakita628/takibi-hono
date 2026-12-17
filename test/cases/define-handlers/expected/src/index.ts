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

export const app = new Hono().basePath('/api')

export const __root = app.get('/', getHandler)

export const pets = app
  .get('/pets', getPetsHandler)
  .post('/pets', postPetsHandler)
  .get('/pets/:petId', getPetsPetIdHandler)
  .delete('/pets/:petId', deletePetsPetIdHandler)
  .post('/pets/:petId/photos', postPetsPetIdPhotosHandler)

export const _202401 = app.get('/2024-01/reports', get202401ReportsHandler)

export default app
