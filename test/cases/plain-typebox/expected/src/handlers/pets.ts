import { Hono } from 'hono'
import { tbValidator } from '@hono/typebox-validator'
import { Type, Codec } from 'typebox'
import { TagSchema, NewPetSchema } from '../components'

export const petsHandler = new Hono()
  .get(
    '/pets',
    tbValidator(
      'query',
      Type.Object({
        limit: Type.Optional(
          Codec(
            Type.Refine(
              Type.Refine(
                Type.Refine(
                  Type.String({ pattern: '^-?(?:0|[1-9]\\d*)$' }),
                  (value) => globalThis.Number.isSafeInteger(globalThis.Number(value)),
                  () => 'must be a safe integer',
                ),
                (value) => globalThis.Number(value) >= 1,
                () => 'must be >= 1',
              ),
              (value) => globalThis.Number(value) <= 100,
              () => 'must be <= 100',
            ),
          )
            .Decode((value) => globalThis.Number(value))
            .Encode((value) => globalThis.String(value)),
        ),
        tag: Type.Optional(TagSchema),
      }),
    ),
    tbValidator('header', Type.Object({ 'x-request-id': Type.Optional(Type.String()) })),
    tbValidator('cookie', Type.Object({ session: Type.Optional(Type.String()) })),
    (c) => {},
  )
  .post(
    '/pets',
    tbValidator('header', Type.Object({ 'x-request-id': Type.Optional(Type.String()) })),
    tbValidator('json', NewPetSchema),
    (c) => {},
  )
  .get(
    '/pets/:petId',
    tbValidator(
      'param',
      Type.Object({
        petId: Codec(
          Type.Refine(
            Type.Refine(
              Type.String({ pattern: '^-?(?:0|[1-9]\\d*)$' }),
              (value) => globalThis.Number.isSafeInteger(globalThis.Number(value)),
              () => 'must be a safe integer',
            ),
            (value) => globalThis.Number(value) >= 1,
            () => 'must be >= 1',
          ),
        )
          .Decode((value) => globalThis.Number(value))
          .Encode((value) => globalThis.String(value)),
      }),
    ),
    (c) => {},
  )
  .delete(
    '/pets/:petId',
    tbValidator(
      'param',
      Type.Object({
        petId: Codec(
          Type.Refine(
            Type.String({ pattern: '^-?(?:0|[1-9]\\d*)$' }),
            (value) => globalThis.Number.isSafeInteger(globalThis.Number(value)),
            () => 'must be a safe integer',
          ),
        )
          .Decode((value) => globalThis.Number(value))
          .Encode((value) => globalThis.String(value)),
      }),
    ),
    (c) => {},
  )
  .post(
    '/pets/:petId/photos',
    tbValidator(
      'param',
      Type.Object({
        petId: Codec(
          Type.Refine(
            Type.String({ pattern: '^-?(?:0|[1-9]\\d*)$' }),
            (value) => globalThis.Number.isSafeInteger(globalThis.Number(value)),
            () => 'must be a safe integer',
          ),
        )
          .Decode((value) => globalThis.Number(value))
          .Encode((value) => globalThis.String(value)),
      }),
    ),
    tbValidator(
      'form',
      Type.Object({
        caption: Type.String({ minLength: 1 }),
        featured: Type.Optional(
          Codec(
            Type.String({
              pattern:
                '^(?:[Tt][Rr][Uu][Ee]|1|[Yy][Ee][Ss]|[Oo][Nn]|[Yy]|[Ee][Nn][Aa][Bb][Ll][Ee][Dd]|[Ff][Aa][Ll][Ss][Ee]|0|[Nn][Oo]|[Oo][Ff][Ff]|[Nn]|[Dd][Ii][Ss][Aa][Bb][Ll][Ee][Dd])$',
            }),
          )
            .Decode((value) => /^(?:true|1|yes|on|y|enabled)$/i.test(value))
            .Encode((value) => (value ? 'true' : 'false')),
        ),
      }),
    ),
    (c) => {},
  )
