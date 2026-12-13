import { defineHandler } from 'hono/handler'
import { Schema } from 'effect'

export const getHandler = defineHandler({
  response: Schema.toStandardSchemaV1(Schema.Struct({ status: Schema.Literal('ok') })),
})(async (c) => {})
