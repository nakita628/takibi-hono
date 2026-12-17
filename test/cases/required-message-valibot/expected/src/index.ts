import { Hono } from 'hono'
import { surveysHandler } from './handlers'

const app = new Hono()

export const api = app.route('/', surveysHandler)

export default app
