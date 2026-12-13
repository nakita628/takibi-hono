import { Hono } from 'hono'
import { __rootHandler, petsHandler, _202401Handler } from './handlers'

export const app = new Hono().basePath('/api')

export const __root = app.route('/', __rootHandler)

export const pets = app.route('/', petsHandler)

export const _202401 = app.route('/', _202401Handler)

export default app
