import { Hono } from 'hono'
import { describeRoute, validator } from 'hono-openapi'
import { Schema, SchemaTransformation } from 'effect'
import { EchoResponse } from '../components'

export const matrixobjxHandler = new Hono().get(
  '/matrixobjx/:value',
  describeRoute({ operationId: 'matrixobjxParam', responses: { '200': EchoResponse } }),
  validator(
    'param',
    Schema.toStandardSchemaV1(
      Schema.Struct({
        value: Schema.Struct({
          a: Schema.optionalKey(
            Schema.String.check(Schema.isPattern(/^-?(?:0|[1-9]\d*)$/))
              .pipe(
                Schema.decodeTo(
                  Schema.Finite,
                  SchemaTransformation.transform({
                    decode: (input) => globalThis.Number(input),
                    encode: (output) => globalThis.String(output),
                  }),
                ),
              )
              .check(Schema.isInt()),
          ),
          b: Schema.optionalKey(Schema.String),
        }),
      }),
    ),
  ),
  (c) => {},
)
