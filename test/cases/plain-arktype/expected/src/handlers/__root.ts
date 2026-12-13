import { Hono } from 'hono'

export const __rootHandler = new Hono().get('/', (c) => {})
