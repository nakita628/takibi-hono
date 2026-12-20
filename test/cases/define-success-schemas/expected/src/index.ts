import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'

export const app = new Hono()

const postPetsHandler = defineHandler(async (c) => {})

export const api = app.post('/pets', postPetsHandler)

export default app
