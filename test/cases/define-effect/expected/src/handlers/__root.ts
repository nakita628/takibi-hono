import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import { Schema } from 'effect'

export const __rootHandler = new Hono().get(
  '/',
  defineHandler({
    response: Schema.toStandardSchemaV1(Schema.Struct({ status: Schema.Literal('ok') })),
  })(async (c) => {}),
)
