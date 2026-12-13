import { Hono } from 'hono'

import { healthHandler, usersHandler, postsHandler } from './handlers'

const app = new Hono().basePath('/api')

export const health = app.route('/', healthHandler)

export const users = app.route('/', usersHandler)

export const posts = app.route('/', postsHandler)

export default app
