import { Hono } from 'hono'
import { describeRoute, validator } from 'hono-openapi'
import * as v from 'valibot'
import { FieldsResponse } from '../components'

export const objectsHandler = new Hono().get(
  '/objects',
  describeRoute({ operationId: 'queryObjects', responses: { '200': FieldsResponse } }),
  validator(
    'query',
    v.object({
      deep: v.exactOptional(
        v.object({
          name: v.exactOptional(v.string()),
          age: v.exactOptional(
            v.pipe(
              v.string(),
              v.regex(/^-?(?:0|[1-9]\d*)$/),
              v.metadata({ type: 'integer', minimum: 0 }),
              v.transform((input) => globalThis.Number(input)),
              v.number(),
              v.safeInteger(),
              v.minValue(0),
            ),
          ),
          active: v.exactOptional(
            v.pipe(
              v.string(),
              v.metadata({ type: 'boolean' }),
              v.pipe(
                v.string(),
                v.regex(/^(?:true|1|yes|on|y|enabled|false|0|no|off|n|disabled)$/i),
                v.transform((input) => /^(?:true|1|yes|on|y|enabled)$/i.test(input)),
              ),
            ),
          ),
          ids: v.exactOptional(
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
          points: v.exactOptional(
            v.pipe(
              v.unknown(),
              v.metadata({
                type: 'array',
                items: {
                  type: 'object',
                  properties: { x: { type: 'integer' }, y: { type: 'integer' } },
                },
              }),
              v.transform((input) =>
                input === undefined || globalThis.Array.isArray(input) ? input : [input],
              ),
              v.array(
                v.object({
                  x: v.exactOptional(
                    v.pipe(
                      v.string(),
                      v.regex(/^-?(?:0|[1-9]\d*)$/),
                      v.metadata({ type: 'integer' }),
                      v.transform((input) => globalThis.Number(input)),
                      v.number(),
                      v.safeInteger(),
                    ),
                  ),
                  y: v.exactOptional(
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
            ),
          ),
          tags: v.exactOptional(
            v.pipe(
              v.unknown(),
              v.metadata({ type: 'array', items: { type: 'string' } }),
              v.transform((input) =>
                input === undefined || globalThis.Array.isArray(input) ? input : [input],
              ),
              v.array(v.string()),
            ),
          ),
          range: v.exactOptional(
            v.object({
              min: v.exactOptional(
                v.pipe(
                  v.string(),
                  v.regex(/^-?(?:0|[1-9]\d*)$/),
                  v.metadata({ type: 'integer' }),
                  v.transform((input) => globalThis.Number(input)),
                  v.number(),
                  v.safeInteger(),
                ),
              ),
              max: v.exactOptional(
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
        }),
      ),
      deep_ref: v.exactOptional(
        v.object({
          from: v.pipe(
            v.string(),
            v.regex(/^-?(?:0|[1-9]\d*)$/),
            v.metadata({ type: 'integer' }),
            v.transform((input) => globalThis.Number(input)),
            v.number(),
            v.safeInteger(),
          ),
          to: v.exactOptional(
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
      spread: v.exactOptional(
        v.object({
          sort: v.exactOptional(v.picklist(['asc', 'desc'])),
          size: v.exactOptional(
            v.pipe(
              v.string(),
              v.regex(/^-?(?:0|[1-9]\d*)$/),
              v.metadata({ type: 'integer' }),
              v.transform((input) => globalThis.Number(input)),
              v.number(),
              v.safeInteger(),
            ),
          ),
          page: v.exactOptional(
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
      pairs: v.exactOptional(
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
      page: v.exactOptional(v.string()),
      limit: v.exactOptional(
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
  (c) => {},
)
