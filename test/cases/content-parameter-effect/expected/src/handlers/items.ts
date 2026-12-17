import { Hono } from 'hono'
import { sValidator } from '@hono/standard-validator'
import { Schema, SchemaTransformation } from 'effect'

export const itemsHandler = new Hono().get(
  '/items',
  sValidator(
    'query',
    Schema.toStandardSchemaV1(
      Schema.Struct({
        filter: Schema.Unknown.pipe(
          Schema.decodeTo(
            Schema.Unknown,
            SchemaTransformation.transform<unknown, unknown>({
              decode: (input) => {
                if (typeof input !== 'string') return input
                try {
                  return globalThis.JSON.parse(input)
                } catch {
                  return input
                }
              },
              encode: (output) => output,
            }),
          ),
          Schema.decodeTo(Schema.Struct({ q: Schema.String.check(Schema.isMinCodePoints(1)) })),
        ),
      }),
    ),
  ),
  (c) => {},
)
