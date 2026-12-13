import { Hono } from 'hono'

import { healthHandler, usersHandler, postsHandler } from './handlers'

export const app = new Hono().basePath('/api')

app.notFound((c) => c.json({ message: 'no such route' }, 404))

export const api = app.route('/', healthHandler).route('/', usersHandler).route('/', postsHandler)

export default app
