import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import { Schema, SchemaTransformation } from 'effect'
import { TagSchema, PetSchema, NewPetSchema } from '../components'

export const petsHandler = new Hono()
  .get(
    '/pets',
    defineHandler({
      query: Schema.toStandardSchemaV1(
        Schema.Struct({
          limit: Schema.optionalKey(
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
              .check(
                Schema.isInt(),
                Schema.isGreaterThanOrEqualTo(1),
                Schema.isLessThanOrEqualTo(100),
              ),
          ),
          tag: Schema.optionalKey(TagSchema),
        }),
      ),
      header: Schema.toStandardSchemaV1(
        Schema.Struct({ 'x-request-id': Schema.optionalKey(Schema.String) }),
      ),
      cookie: Schema.toStandardSchemaV1(
        Schema.Struct({ session: Schema.optionalKey(Schema.String) }),
      ),
      response: Schema.toStandardSchemaV1(Schema.Array(PetSchema)),
    })(async (c, { query, header, cookie }) => {}),
  )
  .post(
    '/pets',
    defineHandler({
      header: Schema.toStandardSchemaV1(
        Schema.Struct({ 'x-request-id': Schema.optionalKey(Schema.String) }),
      ),
      json: Schema.toStandardSchemaV1(NewPetSchema),
      response: Schema.toStandardSchemaV1(PetSchema),
    })(async (c, { header, json }) => {}),
  )
  .get(
    '/pets/:petId',
    defineHandler({
      param: Schema.toStandardSchemaV1(
        Schema.Struct({
          petId: Schema.String.check(Schema.isPattern(/^-?(?:0|[1-9]\d*)$/))
            .pipe(
              Schema.decodeTo(
                Schema.Finite,
                SchemaTransformation.transform({
                  decode: (input) => globalThis.Number(input),
                  encode: (output) => globalThis.String(output),
                }),
              ),
            )
            .check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(1)),
        }),
      ),
      response: Schema.toStandardSchemaV1(PetSchema),
    })(async (c, { param }) => {}),
  )
  .delete(
    '/pets/:petId',
    defineHandler({
      param: Schema.toStandardSchemaV1(
        Schema.Struct({
          petId: Schema.String.check(Schema.isPattern(/^-?(?:0|[1-9]\d*)$/))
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
        }),
      ),
    })(async (c, { param }) => {}),
  )
  .post(
    '/pets/:petId/photos',
    defineHandler({
      param: Schema.toStandardSchemaV1(
        Schema.Struct({
          petId: Schema.String.check(Schema.isPattern(/^-?(?:0|[1-9]\d*)$/))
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
        }),
      ),
      form: Schema.toStandardSchemaV1(
        Schema.Struct({
          caption: Schema.String.check(
            Schema.makeFilter((input) => [...input].length >= 1, {
              expected: 'a string of at least 1 character',
            }),
          ),
          featured: Schema.optionalKey(
            Schema.String.check(
              Schema.isPattern(/^(?:true|1|yes|on|y|enabled|false|0|no|off|n|disabled)$/i),
            ).pipe(
              Schema.decodeTo(
                Schema.Boolean,
                SchemaTransformation.transform({
                  decode: (input) => /^(?:true|1|yes|on|y|enabled)$/i.test(input),
                  encode: (output) => (output ? 'true' : 'false'),
                }),
              ),
            ),
          ),
        }),
      ),
    })(async (c, { param, form }) => {}),
  )
