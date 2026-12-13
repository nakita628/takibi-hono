import { Hono } from 'hono'
import { urlencodedHandler, multipartHandler, componentHandler, jsonHandler } from './handlers'

const app = new Hono()

export const api = app
  .route('/', urlencodedHandler)
  .route('/', multipartHandler)
  .route('/', componentHandler)
  .route('/', jsonHandler)

export default app
