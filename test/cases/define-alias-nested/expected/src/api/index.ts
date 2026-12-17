import { Hono } from 'hono'
import { __rootHandler, petsHandler, _202401Handler } from '@/api/handlers'

export const app = new Hono().basePath('/api')

export const api = app.route('/', __rootHandler).route('/', petsHandler).route('/', _202401Handler)

export default app
