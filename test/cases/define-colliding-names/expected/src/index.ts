import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import { Pet2Schema } from './components'

export const app = new Hono()

const getPetsHandler = defineHandler({ response: Pet2Schema })(async (c) => {})

const postPetsHandler = defineHandler({ json: Pet2Schema })(async (c, { json }) => {})

export const api = app.get('/pets', getPetsHandler).post('/pets', postPetsHandler)

export default app
