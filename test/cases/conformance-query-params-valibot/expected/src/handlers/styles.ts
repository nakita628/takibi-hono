import { Hono } from 'hono'
import { describeRoute, validator } from 'hono-openapi'
import * as v from 'valibot'
import { FieldsResponse } from '../components'

export const stylesHandler = new Hono().get(
  '/styles',
  describeRoute({ operationId: 'queryStyles', responses: { '200': FieldsResponse } }),
  validator(
    'query',
    v.object({
      csv: v.exactOptional(
        v.pipe(
          v.unknown(),
          v.metadata({ type: 'array', items: { type: 'integer' } }),
          v.transform((input) =>
            input === undefined || globalThis.Array.isArray(input) ? input : [input],
          ),
          v.array(
            v.pipe(
              v.string(),
              v.regex(/^-?(?:0|[1-9]\d*)$/),
              v.metadata({ type: 'integer' }),
              v.transform((input) => globalThis.Number(input)),
              v.number(),
              v.safeInteger(),
            ),
          ),
        ),
      ),
      pipes: v.exactOptional(
        v.pipe(
          v.unknown(),
          v.metadata({ type: 'array', items: { type: 'integer' } }),
          v.transform((input) =>
            input === undefined || globalThis.Array.isArray(input) ? input : [input],
          ),
          v.array(
            v.pipe(
              v.string(),
              v.regex(/^-?(?:0|[1-9]\d*)$/),
              v.metadata({ type: 'integer' }),
              v.transform((input) => globalThis.Number(input)),
              v.number(),
              v.safeInteger(),
            ),
          ),
        ),
      ),
      spaces: v.exactOptional(
        v.pipe(
          v.unknown(),
          v.metadata({ type: 'array', items: { type: 'integer' } }),
          v.transform((input) =>
            input === undefined || globalThis.Array.isArray(input) ? input : [input],
          ),
          v.array(
            v.pipe(
              v.string(),
              v.regex(/^-?(?:0|[1-9]\d*)$/),
              v.metadata({ type: 'integer' }),
              v.transform((input) => globalThis.Number(input)),
              v.number(),
              v.safeInteger(),
            ),
          ),
        ),
      ),
      filter: v.exactOptional(
        v.object({
          name: v.exactOptional(v.string()),
          age: v.exactOptional(
            v.pipe(
              v.string(),
              v.regex(/^-?(?:0|[1-9]\d*)$/),
              v.metadata({ type: 'integer' }),
              v.transform((input) => globalThis.Number(input)),
              v.number(),
              v.safeInteger(),
            ),
          ),
        }),
      ),
      csv_str: v.exactOptional(
        v.pipe(
          v.unknown(),
          v.metadata({ type: 'array', items: { type: 'string' } }),
          v.transform((input) =>
            input === undefined || globalThis.Array.isArray(input) ? input : [input],
          ),
          v.array(v.string()),
        ),
      ),
    }),
  ),
  (c) => {},
)
