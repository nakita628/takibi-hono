import { defineHandler } from 'hono/handler'
import { Schema } from 'effect'

export const get202401ReportsHandler = defineHandler({
  response: Schema.toStandardSchemaV1(Schema.Array(Schema.String)),
})(async (c) => {})
