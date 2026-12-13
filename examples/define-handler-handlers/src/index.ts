import { Hono } from 'hono'

import {
  getHealthHandler,
  getUsersHandler,
  postUsersHandler,
  getUsersUserIdHandler,
  getPostsHandler,
  postPostsHandler,
} from './handlers'

export const app = new Hono().basePath('/api')

export const health = app.get('/health', getHealthHandler)

export const users = app
  .get('/users', getUsersHandler)
  .post('/users', postUsersHandler)
  .get('/users/:userId', getUsersUserIdHandler)

export const posts = app
  .get('/posts', getPostsHandler)
  .post('/posts', postPostsHandler)
  .notFound((c) => c.json({ message: 'no such route' }, 404))

export default app
