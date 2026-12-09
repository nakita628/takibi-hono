import { Hono } from 'hono'
import { _202401Handler, rootHandler, petsHandler } from './handlers/index.ts'

const app = new Hono().basePath('/api')

export const api = app.route('/', _202401Handler).route('/', rootHandler).route('/', petsHandler)

export type AppType = typeof api

export default app
