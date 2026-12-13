import { Hono } from 'hono'
import {
  getHandler,
  getPetsHandler,
  postPetsHandler,
  getPetsPetIdHandler,
  deletePetsPetIdHandler,
  postPetsPetIdPhotosHandler,
  get202401ReportsHandler,
} from './handlers/index.ts'

export const app = new Hono().basePath('/api')

export const api = app
  .get('/', getHandler)
  .get('/pets', getPetsHandler)
  .post('/pets', postPetsHandler)
  .get('/pets/:petId', getPetsPetIdHandler)
  .delete('/pets/:petId', deletePetsPetIdHandler)
  .post('/pets/:petId/photos', postPetsPetIdPhotosHandler)
  .get('/2024-01/reports', get202401ReportsHandler)

export type AppType = typeof api

export default app
