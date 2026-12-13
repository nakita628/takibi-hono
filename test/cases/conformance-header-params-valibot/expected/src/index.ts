import { Hono } from 'hono'
import { headersHandler, optionalHandler, defaultsHandler, requiredHandler } from './handlers'

const app = new Hono()

export const api = app
  .route('/', headersHandler)
  .route('/', optionalHandler)
  .route('/', defaultsHandler)
  .route('/', requiredHandler)

export default app
