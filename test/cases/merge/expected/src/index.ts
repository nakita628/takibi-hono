import { Hono } from 'hono'
import { __rootHandler, petsHandler, _202401Handler } from './handlers'
import { logger } from 'hono/logger'

const app = new Hono().basePath('/api')

app.use(logger())

export const api = app.route('/', __rootHandler).route('/', petsHandler).route('/', _202401Handler)

app.notFound((c) => c.text('custom not found', 404))

export default app
