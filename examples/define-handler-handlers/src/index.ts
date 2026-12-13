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

export const api = app
  .get('/health', getHealthHandler)
  .get('/users', getUsersHandler)
  .post('/users', postUsersHandler)
  .get('/users/:userId', getUsersUserIdHandler)
  .get('/posts', getPostsHandler)
  .post('/posts', postPostsHandler)
  .notFound((c) => c.json({ message: 'no such route' }, 404))

export type AppType = typeof api

export default app
