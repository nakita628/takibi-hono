import { Hono } from 'hono'
import { itemsHandler } from './handlers'

const app = new Hono()

export const api = app.route('/', itemsHandler)

export default app
