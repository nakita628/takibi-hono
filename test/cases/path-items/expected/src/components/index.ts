import * as z from 'zod'

export const SharedPathItem = {
  $ref: '#/components/pathItems/Pets',
  description: 'The pets, shared.',
}

export const PetsPathItem = {
  parameters: [
    {
      name: 'limit',
      in: 'query',
      schema: z.preprocess(
        (val) =>
          typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val) ? globalThis.Number(val) : val,
        z.number().int(),
      ),
    },
  ],
  get: { responses: { '200': { description: 'The pets.' } } },
}
