import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import { type } from 'arktype'
import { TagSchema, PetSchema, NewPetSchema } from '../components'

export const petsHandler = new Hono()
  .get(
    '/pets',
    defineHandler({
      query: {
        '~standard': type({
          'limit?': type('string')
            .pipe((data, ctx) => {
              const value = /^-?(?:0|[1-9]\d*)$/.test(data)
                ? globalThis.Number(data)
                : globalThis.Number.NaN
              return globalThis.Number.isSafeInteger(value) ? value : ctx.error('an integer')
            })
            .to('number.integer >= 1 & number.integer <= 100'),
          'tag?': TagSchema,
        })['~standard'],
      },
      header: { '~standard': type({ 'x-request-id?': 'string' })['~standard'] },
      cookie: { '~standard': type({ 'session?': 'string' })['~standard'] },
      response: { '~standard': type(PetSchema).array()['~standard'] },
    })(async (c, { query, header, cookie }) => {}),
  )
  .post(
    '/pets',
    defineHandler({
      header: { '~standard': type({ 'x-request-id?': 'string' })['~standard'] },
      json: { '~standard': NewPetSchema['~standard'] },
      response: { '~standard': PetSchema['~standard'] },
    })(async (c, { header, json }) => {}),
  )
  .get(
    '/pets/:petId',
    defineHandler({
      param: {
        '~standard': type({
          petId: type('string')
            .pipe((data, ctx) => {
              const value = /^-?(?:0|[1-9]\d*)$/.test(data)
                ? globalThis.Number(data)
                : globalThis.Number.NaN
              return globalThis.Number.isSafeInteger(value) ? value : ctx.error('an integer')
            })
            .to('number.integer >= 1'),
        })['~standard'],
      },
      response: { '~standard': PetSchema['~standard'] },
    })(async (c, { param }) => {}),
  )
  .delete(
    '/pets/:petId',
    defineHandler({
      param: {
        '~standard': type({
          petId: type('string').pipe((data, ctx) => {
            const value = /^-?(?:0|[1-9]\d*)$/.test(data)
              ? globalThis.Number(data)
              : globalThis.Number.NaN
            return globalThis.Number.isSafeInteger(value) ? value : ctx.error('an integer')
          }),
        })['~standard'],
      },
    })(async (c, { param }) => {}),
  )
  .post(
    '/pets/:petId/photos',
    defineHandler({
      param: {
        '~standard': type({
          petId: type('string').pipe((data, ctx) => {
            const value = /^-?(?:0|[1-9]\d*)$/.test(data)
              ? globalThis.Number(data)
              : globalThis.Number.NaN
            return globalThis.Number.isSafeInteger(value) ? value : ctx.error('an integer')
          }),
        })['~standard'],
      },
      form: {
        '~standard': type({
          caption: type('string').narrow(
            (data, ctx) =>
              globalThis.Array.from(data).length >= 1 ||
              ctx.reject({
                code: 'minLength',
                rule: 1,
                actual: globalThis.String(globalThis.Array.from(data).length),
              }),
          ),
          'featured?': type(/^(?:true|1|yes|on|y|enabled|false|0|no|off|n|disabled)$/i).pipe(
            (data) => /^(?:true|1|yes|on|y|enabled)$/i.test(data),
          ),
        })['~standard'],
      },
    })(async (c, { param, form }) => {}),
  )
