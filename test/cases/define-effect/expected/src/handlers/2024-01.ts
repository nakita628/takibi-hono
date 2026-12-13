import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import { Schema } from 'effect'

export const _202401Handler = new Hono().get(
  '/2024-01/reports',
  defineHandler({ response: Schema.toStandardSchemaV1(Schema.Array(Schema.String)) })(
    async (c) => {},
  ),
)
