import { Hono } from 'hono'
import { describeRoute, validator } from 'hono-openapi'
import { Schema, SchemaTransformation } from 'effect'
import { FieldsResponse } from '../components'

export const contentHandler = new Hono().get(
  '/content',
  describeRoute({ operationId: 'queryContent', responses: { '200': FieldsResponse } }),
  validator(
    'query',
    Schema.toStandardSchemaV1(
      Schema.Struct({
        filter: Schema.optionalKey(
          Schema.Unknown.pipe(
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
            Schema.decodeTo(
              Schema.Struct({
                page: Schema.Number.check(Schema.isInt()),
                name: Schema.optionalKey(Schema.String),
              }),
            ),
          ),
        ),
        list: Schema.optionalKey(
          Schema.Unknown.pipe(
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
            Schema.decodeTo(Schema.Array(Schema.Number.check(Schema.isInt()))),
          ),
        ),
      }),
    ),
  ),
  (c) => {},
)
