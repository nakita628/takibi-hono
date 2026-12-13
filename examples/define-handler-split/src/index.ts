import { Hono } from 'hono'

import { healthHandler, postsHandler, usersHandler } from './handlers'

export const app = new Hono().basePath('/api')

app.notFound((c) => c.json({ message: 'no such route' }, 404))

export const api = app.route('/', healthHandler).route('/', postsHandler).route('/', usersHandler)

export type AppType = typeof api

export default app
