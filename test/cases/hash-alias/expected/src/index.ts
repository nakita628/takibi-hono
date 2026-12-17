import { Hono } from 'hono'
import { __rootHandler, petsHandler, _202401Handler } from '#src/handlers/index.ts'

export const app = new Hono().basePath('/api')

export const api = app.route('/', __rootHandler).route('/', petsHandler).route('/', _202401Handler)

export default app
