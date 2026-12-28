import { Hono } from 'hono'
import { petsHandler, catsHandler, dogsHandler } from './handlers'

const app = new Hono()

export const api = app.route('/', petsHandler).route('/', catsHandler).route('/', dogsHandler)

export default app
