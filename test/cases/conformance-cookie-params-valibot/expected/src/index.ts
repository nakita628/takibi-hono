import { Hono } from 'hono'
import {
  cookiesHandler,
  optionalHandler,
  openHandler,
  defaultsHandler,
  requiredHandler,
} from './handlers'

const app = new Hono()

export const api = app
  .route('/', cookiesHandler)
  .route('/', optionalHandler)
  .route('/', openHandler)
  .route('/', defaultsHandler)
  .route('/', requiredHandler)

export default app
