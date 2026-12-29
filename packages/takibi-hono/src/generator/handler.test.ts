import { describe, expect, it } from 'vite-plus/test'

import {
  makeAppCode,
  makeHandlerCode,
  makeInlineAppCode,
  makeRegisteredAppCode,
  nameGroups,
  nameHandlers,
  nameOperations,
} from './handler.js'

const components = {
  parameters: { Limit: { name: 'limit', in: 'query', schema: { type: 'integer' } } },
  requestBodies: {
    NewPet: { content: { 'application/json': { schema: { $ref: '#/components/schemas/Pet' } } } },
  },
}

const petRoutes = [
  {
    method: 'get',
    path: '/pets/:id',
    parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
    operation: {
      tags: ['pets'],
      operationId: true,
      'x-internal': true,
      parameters: [{ $ref: '#/components/parameters/Limit' }],
      responses: {
        '200': {
          description: 'ok',
          headers: { 'X-Rate': { schema: { type: 'integer' } } },
          content: { 'application/json': { schema: { $ref: '#/components/schemas/Pet' } } },
        },
        '404': { $ref: '#/components/responses/NotFound' },
      },
    },
  },
  {
    method: 'post',
    path: '/pets',
    parameters: [],
    operation: {
      requestBody: { $ref: '#/components/requestBodies/NewPet' },
      responses: { '201': { description: 'created' } },
    },
  },
  { method: 'trace', path: '/pets', parameters: [], operation: { responses: {} } },
]

const petImports = [
  { name: 'PetSchema', from: '../components' },
  { name: 'NotFoundResponse', from: '../components' },
]

const itemRoute = {
  method: 'put',
  path: '/items/:id',
  parameters: [],
  operation: {
    parameters: [
      { name: 'id', in: 'path', schema: { type: 'string' } },
      { name: 'q', in: 'query', schema: { type: 'integer' } },
    ],
    requestBody: {
      content: {
        'application/xml': { schema: { type: 'string' } },
        'application/merge-patch+json': { schema: { type: 'object' } },
        'application/json': { schema: { $ref: '#/components/schemas/Item' } },
        'multipart/form-data': {
          schema: { type: 'object', properties: { file: { type: 'string' } } },
        },
      },
    },
    responses: {},
  },
}

describe('makeHandlerCode', () => {
  it('builds describeRoute from the operation and validators from its parameters and body', () => {
    expect(
      makeHandlerCode('petsHandler', petRoutes as never, {
        lib: 'zod',
        openapi: true,
        document: { components } as never,
        responseRefs: true,
        imports: petImports,
      }),
    ).toBe(`import{Hono}from'hono'
import{describeRoute,resolver,validator}from'hono-openapi'
import*as z from'zod'
import{PetSchema,NotFoundResponse}from'../components'

export const petsHandler=new Hono().get('/pets/:id',describeRoute({tags:["pets"],operationId:"true",responses:{"200":{description:"ok",headers:{"X-Rate":{schema:{type:"integer"}}},content:{"application/json":{schema:resolver(PetSchema)}}},"404":NotFoundResponse}}),validator('param',z.object({id:z.preprocess((val)=>typeof val==='string'&&/^-?(?:0|[1-9]\\d*)$/.test(val)?globalThis.Number(val):val,z.number().int())})),validator('query',z.object({limit:z.preprocess((val)=>typeof val==='string'&&/^-?(?:0|[1-9]\\d*)$/.test(val)?globalThis.Number(val):val,z.number().int()).exactOptional()})),(c)=>{}).post('/pets',describeRoute({responses:{"201":{description:"created"}}}),validator('json',PetSchema),(c)=>{}).on('TRACE','/pets',describeRoute({responses:{}}),(c)=>{})`)
  })

  it('keeps a response $ref as a Reference Object when the responses module is not generated', () => {
    expect(
      makeHandlerCode('petsHandler', petRoutes.slice(0, 1) as never, {
        lib: 'zod',
        openapi: true,
        document: { components } as never,
        responseRefs: false,
        imports: petImports,
      }),
    ).toBe(`import{Hono}from'hono'
import{describeRoute,resolver,validator}from'hono-openapi'
import*as z from'zod'
import{PetSchema}from'../components'

export const petsHandler=new Hono().get('/pets/:id',describeRoute({tags:["pets"],operationId:"true",responses:{"200":{description:"ok",headers:{"X-Rate":{schema:{type:"integer"}}},content:{"application/json":{schema:resolver(PetSchema)}}},"404":{$ref:"#/components/responses/NotFound"}}}),validator('param',z.object({id:z.preprocess((val)=>typeof val==='string'&&/^-?(?:0|[1-9]\\d*)$/.test(val)?globalThis.Number(val):val,z.number().int())})),validator('query',z.object({limit:z.preprocess((val)=>typeof val==='string'&&/^-?(?:0|[1-9]\\d*)$/.test(val)?globalThis.Number(val):val,z.number().int()).exactOptional()})),(c)=>{})`)
  })

  it.each([
    [
      'zod',
      `import{Hono}from'hono'
import{sValidator}from'@hono/standard-validator'
import*as z from'zod'
import{ItemSchema}from'../components'

export const itemsHandler=new Hono().put('/items/:id',sValidator('param',z.object({id:z.string()})),sValidator('query',z.object({q:z.preprocess((val)=>typeof val==='string'&&/^-?(?:0|[1-9]\\d*)$/.test(val)?globalThis.Number(val):val,z.number().int()).exactOptional()})),sValidator('json',ItemSchema),sValidator('form',z.object({file:z.string().exactOptional()})),(c)=>{})`,
    ],
    [
      'valibot',
      `import{Hono}from'hono'
import{sValidator}from'@hono/standard-validator'
import*as v from'valibot'
import{ItemSchema}from'../components'

export const itemsHandler=new Hono().put('/items/:id',sValidator('param',v.object({id:v.string()})),sValidator('query',v.object({q:v.exactOptional(v.pipe(v.string(),v.regex(/^-?(?:0|[1-9]\\d*)$/),v.metadata({type:'integer'}),v.transform((input)=>globalThis.Number(input)),v.number(),v.safeInteger()))})),sValidator('json',ItemSchema),sValidator('form',v.object({file:v.exactOptional(v.string())})),(c)=>{})`,
    ],
    [
      'typebox',
      `import{Hono}from'hono'
import{tbValidator}from'@hono/typebox-validator'
import{Type,Codec}from'typebox'
import{ItemSchema}from'../components'

export const itemsHandler=new Hono().put('/items/:id',tbValidator('param',Type.Object({id:Type.String()})),tbValidator('query',Type.Object({q:Type.Optional(Codec(Type.Refine(Type.String({pattern:"^-?(?:0|[1-9]\\\\d*)$"}),(value)=>globalThis.Number.isSafeInteger(globalThis.Number(value)),()=>"must be a safe integer")).Decode((value)=>globalThis.Number(value)).Encode((value)=>globalThis.String(value)))})),tbValidator('json',ItemSchema),tbValidator('form',Type.Object({file:Type.Optional(Type.String())})),(c)=>{})`,
    ],
    [
      'arktype',
      `import{Hono}from'hono'
import{sValidator}from'@hono/standard-validator'
import{type}from'arktype'
import{ItemSchema}from'../components'

export const itemsHandler=new Hono().put('/items/:id',sValidator('param',type({id:"string"})),sValidator('query',type({"q?":type("string").pipe((data, ctx) => { const value = /^-?(?:0|[1-9]\\d*)$/.test(data) ? globalThis.Number(data) : globalThis.Number.NaN; return globalThis.Number.isSafeInteger(value) ? value : ctx.error("an integer") })})),sValidator('json',ItemSchema),sValidator('form',type({"file?":"string"})),(c)=>{})`,
    ],
    [
      'effect',
      `import{Hono}from'hono'
import{sValidator}from'@hono/standard-validator'
import{Schema,SchemaTransformation}from'effect'
import{ItemSchema}from'../components'

export const itemsHandler=new Hono().put('/items/:id',sValidator('param',Schema.toStandardSchemaV1(Schema.Struct({id:Schema.String}))),sValidator('query',Schema.toStandardSchemaV1(Schema.Struct({q:Schema.optionalKey(Schema.String.check(Schema.isPattern(/^-?(?:0|[1-9]\\d*)$/)).pipe(Schema.decodeTo(Schema.Finite,SchemaTransformation.transform({decode:(input)=>globalThis.Number(input),encode:(output)=>globalThis.String(output)}))).check(Schema.isInt()))}))),sValidator('json',Schema.toStandardSchemaV1(ItemSchema)),sValidator('form',Schema.toStandardSchemaV1(Schema.Struct({file:Schema.optionalKey(Schema.String)}))),(c)=>{})`,
    ],
  ] as const)('%s without hono-openapi: plain validator middleware', (lib, expected) => {
    expect(
      makeHandlerCode('itemsHandler', [itemRoute] as never, {
        lib,
        openapi: false,
        document: {},
        responseRefs: false,
        imports: [{ name: 'ItemSchema', from: '../components' }],
      }),
    ).toBe(expected)
  })

  it('coerces header, cookie and form body values from text', () => {
    const route = {
      method: 'post',
      path: '/uploads',
      parameters: [],
      operation: {
        parameters: [
          { name: 'x-count', in: 'header', schema: { type: 'integer' } },
          { name: 'debug', in: 'cookie', schema: { type: 'boolean' } },
        ],
        requestBody: {
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                properties: {
                  size: { type: 'integer' },
                  file: { type: 'string', format: 'binary' },
                },
              },
            },
          },
        },
        responses: {},
      },
    }
    expect(
      makeHandlerCode('uploadsHandler', [route] as never, {
        lib: 'zod',
        openapi: false,
        document: {},
        responseRefs: false,
        imports: [],
      }),
    ).toBe(`import{Hono}from'hono'
import{sValidator}from'@hono/standard-validator'
import*as z from'zod'

export const uploadsHandler=new Hono().post('/uploads',sValidator('header',z.object({"x-count":z.preprocess((val)=>typeof val==='string'&&/^-?(?:0|[1-9]\\d*)$/.test(val)?globalThis.Number(val):val,z.number().int()).exactOptional()})),sValidator('cookie',z.object({debug:z.stringbool().exactOptional()})),sValidator('form',z.object({size:z.preprocess((val)=>typeof val==='string'&&/^-?(?:0|[1-9]\\d*)$/.test(val)?globalThis.Number(val):val,z.number().int()).exactOptional(),file:z.file().exactOptional()})),(c)=>{})`)
  })

  it('expands a referenced component that reads differently from text', () => {
    const schemaComponents = {
      schemas: {
        Count: { type: 'integer', minimum: 0 },
        Tag: { type: 'string', enum: ['dog', 'cat'] },
        Upload: { type: 'object', properties: { size: { $ref: '#/components/schemas/Count' } } },
        Node: { type: 'object', properties: { next: { $ref: '#/components/schemas/Node' } } },
      },
    }
    const route = {
      method: 'post',
      path: '/uploads',
      parameters: [],
      operation: {
        parameters: [
          { name: 'count', in: 'query', schema: { $ref: '#/components/schemas/Count' } },
          { name: 'tag', in: 'query', schema: { $ref: '#/components/schemas/Tag' } },
          { name: 'node', in: 'cookie', schema: { $ref: '#/components/schemas/Node' } },
        ],
        requestBody: {
          content: {
            'multipart/form-data': { schema: { $ref: '#/components/schemas/Upload' } },
          },
        },
        responses: {},
      },
    }
    expect(
      makeHandlerCode('uploadsHandler', [route] as never, {
        lib: 'zod',
        openapi: false,
        document: { components: schemaComponents } as never,
        responseRefs: false,
        imports: [
          { name: 'TagSchema', from: '../components' },
          { name: 'NodeSchema', from: '../components' },
        ],
      }),
    ).toBe(`import{Hono}from'hono'
import{sValidator}from'@hono/standard-validator'
import*as z from'zod'
import{TagSchema,NodeSchema}from'../components'

export const uploadsHandler=new Hono().post('/uploads',sValidator('query',z.object({count:z.preprocess((val)=>typeof val==='string'&&/^-?(?:0|[1-9]\\d*)$/.test(val)?globalThis.Number(val):val,z.number().int().min(0)).exactOptional(),tag:TagSchema.exactOptional()})),sValidator('cookie',z.object({node:NodeSchema.exactOptional()})),sValidator('form',z.object({size:z.preprocess((val)=>typeof val==='string'&&/^-?(?:0|[1-9]\\d*)$/.test(val)?globalThis.Number(val):val,z.number().int().min(0)).exactOptional()})),(c)=>{})`)
  })

  it('reads a header parameter under its lowercased name, as Hono hands it over', () => {
    const route = {
      method: 'get',
      path: '/limits',
      parameters: [{ name: 'X-Rate-Limit', in: 'header', schema: { type: 'integer' } }],
      operation: {
        // The operation-level parameter overrides the Path Item's, whatever the case.
        parameters: [
          { name: 'x-rate-limit', in: 'header', required: true, schema: { type: 'integer' } },
          { name: 'X-Request-Id', in: 'header', required: true, schema: { type: 'string' } },
        ],
        responses: {},
      },
    }
    expect(
      makeHandlerCode('limitsHandler', [route] as never, {
        lib: 'zod',
        openapi: false,
        document: {},
        responseRefs: false,
        imports: [],
      }),
    ).toBe(`import{Hono}from'hono'
import{sValidator}from'@hono/standard-validator'
import*as z from'zod'

export const limitsHandler=new Hono().get('/limits',sValidator('header',z.object({"x-rate-limit":z.preprocess((val)=>typeof val==='string'&&/^-?(?:0|[1-9]\\d*)$/.test(val)?globalThis.Number(val):val,z.number().int()),"x-request-id":z.string()})),(c)=>{})`)
  })

  // An operation-level parameter given by `content` overrides the Path Item's one of the same
  // name and location (#145), and its JSON text is parsed before its schema checks it.
  it('reads a JSON content parameter as the document it holds, over the Path Item one', () => {
    const route = {
      method: 'get',
      path: '/items',
      parameters: [{ name: 'filter', in: 'query', schema: { type: 'string' } }],
      operation: {
        parameters: [
          {
            name: 'filter',
            in: 'query',
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['q'],
                  properties: { q: { type: 'string', minLength: 1 } },
                },
              },
            },
          },
        ],
        responses: {},
      },
    }
    expect(
      makeHandlerCode('itemsHandler', [route] as never, {
        lib: 'zod',
        openapi: false,
        document: {},
        responseRefs: false,
        imports: [],
      }),
    ).toBe(`import{Hono}from'hono'
import{sValidator}from'@hono/standard-validator'
import*as z from'zod'

export const itemsHandler=new Hono().get('/items',sValidator('query',z.object({filter:z.preprocess((val)=>{if(typeof val!=='string')return val;try{return globalThis.JSON.parse(val)}catch{return val}},z.object({q:z.string().min(1)}))})),(c)=>{})`)
  })

  // TypeBox reads no content type, so the document's text would be checked as it is.
  it('checks no JSON content parameter in TypeBox, nor the Path Item one it overrides', () => {
    const route = {
      method: 'get',
      path: '/items',
      parameters: [{ name: 'filter', in: 'query', schema: { type: 'string' } }],
      operation: {
        parameters: [
          {
            name: 'filter',
            in: 'query',
            required: true,
            content: { 'application/json': { schema: { type: 'object' } } },
          },
        ],
        responses: {},
      },
    }
    expect(
      makeHandlerCode('itemsHandler', [route] as never, {
        lib: 'typebox',
        openapi: false,
        document: {},
        responseRefs: false,
        imports: [],
      }),
    ).toBe(`import{Hono}from'hono'

export const itemsHandler=new Hono().get('/items',(c)=>{})`)
  })

  it('checks no parameter of a media type other than JSON, nor the Path Item one it overrides', () => {
    const route = {
      method: 'get',
      path: '/items',
      parameters: [{ name: 'filter', in: 'query', schema: { type: 'integer' } }],
      operation: {
        parameters: [
          {
            name: 'filter',
            in: 'query',
            content: {
              'application/x-www-form-urlencoded': {
                schema: { type: 'object', properties: { a: { type: 'integer' } } },
              },
            },
          },
        ],
        responses: {},
      },
    }
    expect(
      makeHandlerCode('itemsHandler', [route] as never, {
        lib: 'zod',
        openapi: false,
        document: {},
        responseRefs: false,
        imports: [],
      }),
    ).toBe(`import{Hono}from'hono'

export const itemsHandler=new Hono().get('/items',(c)=>{})`)
  })

  // A component read from text is expanded in place (see above); under a JSON parameter the
  // value is the parsed document, so the component is checked as declared, by its name.
  it('keeps a component under a JSON content parameter as its reference', () => {
    const route = {
      method: 'get',
      path: '/items',
      parameters: [],
      operation: {
        parameters: [
          { name: 'page', in: 'query', schema: { $ref: '#/components/schemas/Count' } },
          {
            name: 'counts',
            in: 'query',
            content: {
              'application/json': {
                schema: { type: 'array', items: { $ref: '#/components/schemas/Count' } },
              },
            },
          },
        ],
        responses: {},
      },
    }
    expect(
      makeHandlerCode('itemsHandler', [route] as never, {
        lib: 'zod',
        openapi: false,
        document: { components: { schemas: { Count: { type: 'integer', minimum: 0 } } } } as never,
        responseRefs: false,
        imports: [{ name: 'CountSchema', from: '../components' }],
      }),
    ).toBe(`import{Hono}from'hono'
import{sValidator}from'@hono/standard-validator'
import*as z from'zod'
import{CountSchema}from'../components'

export const itemsHandler=new Hono().get('/items',sValidator('query',z.object({page:z.preprocess((val)=>typeof val==='string'&&/^-?(?:0|[1-9]\\d*)$/.test(val)?globalThis.Number(val):val,z.number().int().min(0)).exactOptional(),counts:z.preprocess((val)=>{if(typeof val!=='string')return val;try{return globalThis.JSON.parse(val)}catch{return val}},z.array(CountSchema)).exactOptional()})),(c)=>{})`)
  })

  it.each([
    [
      'typebox',
      `validator('json',toStandardSchemaV1(ItemSchema))`,
      'resolver(toStandardSchemaV1(ItemSchema))',
    ],
    [
      'effect',
      `validator('json',Schema.toStandardSchemaV1(ItemSchema))`,
      'resolver(Schema.toStandardSchemaV1(ItemSchema))',
    ],
  ] as const)(
    '%s with hono-openapi: bridges schemas to Standard Schema',
    (lib, validator, resolver) => {
      const route = {
        ...itemRoute,
        operation: {
          requestBody: {
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Item' } } },
          },
          responses: {
            '200': {
              description: 'ok',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/Item' } } },
            },
          },
        },
      }
      const code = makeHandlerCode('itemsHandler', [route] as never, {
        lib,
        openapi: true,
        document: {},
        responseRefs: false,
        imports: [],
      })
      expect(code.split('\n\n').at(-1)).toBe(
        `export const itemsHandler=new Hono().put('/items/:id',describeRoute({responses:{"200":{description:"ok",content:{"application/json":{schema:${resolver}}}}}}),${validator},(c)=>{})`,
      )
    },
  )
})

describe('makeHandlerCode: a path the document spells with a quote', () => {
  const routes = [
    {
      method: 'get',
      path: "/Packages(Id=':id')",
      parameters: [],
      operation: { responses: {} },
    },
    { method: 'trace', path: String.raw`/a\b`, parameters: [], operation: { responses: {} } },
  ]

  it('escapes the quote and the backslash inside the string of the route', () => {
    expect(
      makeHandlerCode('packagesHandler', routes as never, {
        lib: 'zod',
        openapi: false,
        document: {},
        responseRefs: false,
        imports: [],
      }),
    ).toBe(String.raw`import{Hono}from'hono'

export const packagesHandler=new Hono().get('/Packages(Id=\':id\')',(c)=>{}).on('TRACE','/a\\b',(c)=>{})`)
  })
})

describe('makeHandlerCode: what describeRoute takes of a response', () => {
  const route = {
    method: 'put',
    path: '/projects',
    parameters: [],
    operation: {
      externalDocs: { url: 'https://example.com', 'x-audience': 'partners' },
      responses: {
        'x-default-response': 'none',
        '204': {
          description: 'no content',
          'x-isEmpty': true,
          headers: {
            'x-rate-limit': {
              schema: {
                type: 'object',
                'x-go-type': 'Rate',
                properties: { 'x-id': { type: 'integer', 'x-coerce': true } },
                default: { 'x-id': 1 },
              },
              'x-s2o-warning': 'Nested collectionFormats are not supported',
            },
            ETag: { required: true, schema: { $ref: '#/components/schemas/Tag' } },
            Link: {
              schema: { type: 'array', items: { $ref: '#/components/schemas/Tag' } },
            },
          },
          content: {
            'application/json': {
              'x-codegen': { skip: true },
              schema: { $ref: '#/components/schemas/Tag' },
              example: { 'x-kept': 'data' },
            },
          },
          links: { self: { operationId: 'getProject', 'x-internal': true } },
        },
      },
    },
  }

  it.each([
    [
      'zod',
      `import{Hono}from'hono'
import{describeRoute,resolver}from'hono-openapi'
import*as z from'zod'
import{TagSchema}from'../components'

export const projectsHandler=new Hono().put('/projects',describeRoute({externalDocs:{url:"https://example.com"},responses:{"204":{description:"no content",headers:{"x-rate-limit":{schema:{type:"object",properties:{"x-id":{type:"integer"}},default:{"x-id":1}}},ETag:{required:true,schema:resolver(TagSchema)},Link:{schema:resolver(z.array(TagSchema))}},content:{"application/json":{schema:resolver(TagSchema),example:{"x-kept":"data"}}},links:{self:{operationId:"getProject"}}}}}),(c)=>{})`,
    ],
    [
      'effect',
      `import{Hono}from'hono'
import{describeRoute,resolver}from'hono-openapi'
import{Schema}from'effect'
import{TagSchema}from'../components'

export const projectsHandler=new Hono().put('/projects',describeRoute({externalDocs:{url:"https://example.com"},responses:{"204":{description:"no content",headers:{"x-rate-limit":{schema:{type:"object",properties:{"x-id":{type:"integer"}},default:{"x-id":1}}},ETag:{required:true,schema:resolver(Schema.toStandardSchemaV1(TagSchema))},Link:{schema:resolver(Schema.toStandardSchemaV1(Schema.Array(TagSchema)))}},content:{"application/json":{schema:resolver(Schema.toStandardSchemaV1(TagSchema)),example:{"x-kept":"data"}}},links:{self:{operationId:"getProject"}}}}}),(c)=>{})`,
    ],
  ] as const)(
    'leaves out the extensions of the document and resolves a header schema that refers to a component (%s)',
    (lib, expected) => {
      expect(
        makeHandlerCode('projectsHandler', [route] as never, {
          lib,
          openapi: true,
          document: { components: { schemas: { Tag: { type: 'string' } } } } as never,
          responseRefs: false,
          imports: [{ name: 'TagSchema', from: '../components' }],
        }),
      ).toBe(expected)
    },
  )
})

describe('makeHandlerCode: the TypeBox Standard Schema bridge', () => {
  it('declares toStandardSchemaV1 below the imports, typed by the encoded and decoded types', () => {
    expect(
      makeHandlerCode('itemsHandler', [itemRoute] as never, {
        lib: 'typebox',
        openapi: true,
        document: {},
        responseRefs: false,
        imports: [{ name: 'ItemSchema', from: '../components' }],
      }).split('\n\n', 2),
    ).toStrictEqual([
      `import{Hono}from'hono'
import{describeRoute,validator}from'hono-openapi'
import{Type,Codec,type StaticDecode,type StaticEncode,type TSchema}from'typebox'
import{Compile}from'typebox/compile'
import{ItemSchema}from'../components'`,
      "const toStandardSchemaV1=<T extends TSchema>(schema:T)=>{const validator=Compile(schema);return Object.assign(validator,{'~standard':{version:1 as const,vendor:'typebox',validate:(value:unknown)=>validator.Check(value)?{value:validator.Decode(value)}:{issues:validator.Errors(value).map((error)=>({message:error.message,path:error.instancePath.split('/').slice(1).map((key)=>key.replaceAll('~1','/').replaceAll('~0','~'))}))},types:undefined as {readonly input:StaticEncode<T>;readonly output:StaticDecode<T>}|undefined}})}",
    ])
  })

  it('declares nothing without hono-openapi, where tbValidator takes the schema', () => {
    expect(
      makeHandlerCode('itemsHandler', [itemRoute] as never, {
        lib: 'typebox',
        openapi: false,
        document: {},
        responseRefs: false,
        imports: [{ name: 'ItemSchema', from: '../components' }],
      }),
    ).toBe(`import{Hono}from'hono'
import{tbValidator}from'@hono/typebox-validator'
import{Type,Codec}from'typebox'
import{ItemSchema}from'../components'

export const itemsHandler=new Hono().put('/items/:id',tbValidator('param',Type.Object({id:Type.String()})),tbValidator('query',Type.Object({q:Type.Optional(Codec(Type.Refine(Type.String({pattern:"^-?(?:0|[1-9]\\\\d*)$"}),(value)=>globalThis.Number.isSafeInteger(globalThis.Number(value)),()=>"must be a safe integer")).Decode((value)=>globalThis.Number(value)).Encode((value)=>globalThis.String(value)))})),tbValidator('json',ItemSchema),tbValidator('form',Type.Object({file:Type.Optional(Type.String())})),(c)=>{})`)
  })
})

describe('makeHandlerCode: describeRoute fields', () => {
  it('leaves out an Operation field that is present but undefined, as TypeSpec output carries', () => {
    const route = {
      method: 'get',
      path: '/todos',
      parameters: [],
      operation: {
        operationId: 'Todos_list',
        summary: undefined,
        description: undefined,
        responses: { '200': { description: 'ok' } },
      },
    }
    expect(
      makeHandlerCode('todosHandler', [route] as never, {
        lib: 'zod',
        openapi: true,
        document: {},
        responseRefs: false,
        imports: [],
      }),
    ).toBe(`import{Hono}from'hono'
import{describeRoute}from'hono-openapi'

export const todosHandler=new Hono().get('/todos',describeRoute({operationId:"Todos_list",responses:{"200":{description:"ok"}}}),(c)=>{})`)
  })
})

describe('nameHandlers', () => {
  it.each([
    ['users', 'usersHandler'],
    ['__root', '__rootHandler'],
    ['user-profiles', 'userProfilesHandler'],
    ['2010-04-01', '_20100401Handler'],
    ['realTimeEvents', 'realTimeEventsHandler'],
    ['APIKeys', 'apiKeysHandler'],
    ['API', 'apiHandler'],
    ['Pets', 'petsHandler'],
    ['URLs', 'urlsHandler'],
    ['IDs', 'idsHandler'],
    ['日本語', 'Handler'],
  ])('%s → %s', (fileName, expected) => {
    expect(nameHandlers([fileName])(fileName)).toBe(expected)
  })

  it.each([
    [
      ['user_profiles', 'user-profiles'],
      ['userProfilesHandler', 'userProfilesHandler2'],
    ],
    [
      ['root', '__root'],
      ['__rootHandler', 'rootHandler'],
    ],
    [
      ['userProfiles', 'user-profiles', 'pets'],
      ['petsHandler', 'userProfilesHandler', 'userProfilesHandler2'],
    ],
    [
      ['a-b', 'a_b', 'aB'],
      ['aBHandler', 'aBHandler2', 'aBHandler3'],
    ],
    [
      ['日本語', '中文'],
      ['Handler', 'Handler2'],
    ],
  ])('%j, sorted, export %j', (fileNames, expected) => {
    expect([...fileNames].sort().map(nameHandlers(fileNames))).toStrictEqual(expected)
  })
})

describe('nameGroups', () => {
  it('names no group what the entry binds beside it', () => {
    const groupOf = nameGroups(['app', 'pets'], ['app', 'pets2'])
    expect(['app', 'pets'].map(groupOf)).toStrictEqual(['app2', 'pets'])
  })

  it.each([
    ['users', 'users'],
    ['__root', '__root'],
    ['user-profiles', 'userProfiles'],
    ['2010-04-01', '_20100401'],
    ['delete', '__delete'],
    ['日本語', '_'],
  ])('%s → %s', (fileName, expected) => {
    expect(nameGroups([fileName])(fileName)).toBe(expected)
  })

  it.each([
    [
      ['user_profiles', 'user-profiles'],
      ['userProfiles', 'userProfiles2'],
    ],
    [
      ['root', '__root'],
      ['__root', 'root'],
    ],
    // `user-profiles2.ts` keeps its group, so the file numbered beside it takes the next one.
    [
      ['user_profiles', 'user-profiles', 'user-profiles2'],
      ['userProfiles', 'userProfiles2', 'userProfiles3'],
    ],
    // The app entry imports `petsHandler`, so the group of `pets-handler.ts` is numbered.
    [
      ['pets', 'pets-handler'],
      ['pets', 'petsHandler2'],
    ],
    [
      ['日本語', '中文'],
      ['_', '_2'],
    ],
  ])('%j, sorted, are the groups %j', (fileNames, expected) => {
    expect([...fileNames].sort().map(nameGroups(fileNames))).toStrictEqual(expected)
  })
})

/** A GET route of `path`, as `collectRoutes` hands it. */
function getRoute(path: string) {
  return { method: 'get', path, parameters: [], operation: { responses: {} } } as const
}

describe('nameOperations', () => {
  it.each([
    [
      'numbers the name a route behind another takes',
      ['/a-b', '/a_b'],
      {},
      ['getABHandler', 'getABHandler2'],
    ],
    [
      'keeps the name of the route there before, which the route in front of it does not take (#199)',
      ['/a-b', '/a_b'],
      { 'get /a_b': 'getABHandler' },
      ['getABHandler2', 'getABHandler'],
    ],
    [
      'keeps a number once the route it numbered against is gone',
      ['/a_b'],
      { 'get /a_b': 'getABHandler2' },
      ['getABHandler2'],
    ],
    ["keeps no name of the user's own", ['/pets'], { 'get /pets': 'listPets' }, ['getPetsHandler']],
    [
      'keeps no name of another route',
      ['/pets', '/users'],
      { 'get /pets': 'getUsersHandler' },
      ['getPetsHandler', 'getUsersHandler'],
    ],
    [
      'keeps no number the generator never gives',
      ['/pets'],
      { 'get /pets': 'getPetsHandler1' },
      ['getPetsHandler'],
    ],
    [
      'gives a name registered for two routes to the first of them',
      ['/a-b', '/a_b'],
      { 'get /a-b': 'getABHandler', 'get /a_b': 'getABHandler' },
      ['getABHandler', 'getABHandler2'],
    ],
  ])('%s', (_, paths, registered, expected) => {
    const routes = paths.map(getRoute)
    const names = nameOperations(routes, new Map(Object.entries(registered)))
    expect(routes.map((route) => names.get(`get ${route.path}`))).toStrictEqual(expected)
  })
})

describe('makeAppCode', () => {
  it('routes every handler, in the order given, under the base path', () => {
    expect(
      makeAppCode(['__root', 'pets', 'users'], { basePath: '/api', handlersImport: './handlers' }),
    ).toBe(`import{Hono}from'hono'
import{__rootHandler,petsHandler,usersHandler}from'./handlers'

const app=new Hono().basePath("/api")

export const api=app.route('/',__rootHandler).route('/',petsHandler).route('/',usersHandler)

export default app`)
  })

  it('registers the files of a first-segment parameter after the others', () => {
    expect(
      makeAppCode(['__root', 'org-id', 'slug', 'users'], {
        basePath: undefined,
        handlersImport: './handlers',
        last: ['slug', 'org-id'],
      }),
    ).toBe(`import{Hono}from'hono'
import{__rootHandler,usersHandler,orgIdHandler,slugHandler}from'./handlers'

const app=new Hono()

export const api=app.route('/',__rootHandler).route('/',usersHandler).route('/',orgIdHandler).route('/',slugHandler)

export default app`)
    expect(
      makeAppCode(['slug', 'users'], {
        basePath: undefined,
        handlersImport: './handlers',
        split: true,
        last: ['slug'],
      }),
    ).toBe(`import{Hono}from'hono'
import{usersHandler,slugHandler}from'./handlers'

const app=new Hono()

export const users=app.route('/',usersHandler)

export const slug=app.route('/',slugHandler)

export default app`)
  })

  it('exports each handler file as a group with split, all on the one app', () => {
    expect(
      makeAppCode(['__root', 'user-profiles', 'users'], {
        basePath: '/api',
        handlersImport: './handlers',
        split: true,
      }),
    ).toBe(`import{Hono}from'hono'
import{__rootHandler,userProfilesHandler,usersHandler}from'./handlers'

const app=new Hono().basePath("/api")

export const __root=app.route('/',__rootHandler)

export const userProfiles=app.route('/',userProfilesHandler)

export const users=app.route('/',usersHandler)

export default app`)
  })

  it('gives two handler files of one name distinct exports', () => {
    expect(
      makeAppCode(['user-profiles', 'user_profiles'], {
        basePath: undefined,
        handlersImport: './handlers',
      }),
    ).toBe(`import{Hono}from'hono'
import{userProfilesHandler,userProfilesHandler2}from'./handlers'

const app=new Hono()

export const api=app.route('/',userProfilesHandler).route('/',userProfilesHandler2)

export default app`)
  })

  it('gives two handler files of one name distinct groups in a split app', () => {
    expect(
      makeAppCode(['user-profiles', 'user_profiles'], {
        basePath: undefined,
        handlersImport: './handlers',
        split: true,
      }),
    ).toBe(`import{Hono}from'hono'
import{userProfilesHandler,userProfilesHandler2}from'./handlers'

const app=new Hono()

export const userProfiles=app.route('/',userProfilesHandler)

export const userProfiles2=app.route('/',userProfilesHandler2)

export default app`)
  })

  it('exports a group for handler files with no ASCII letter or digit in a split app', () => {
    expect(
      makeAppCode(['中文', '日本語'], {
        basePath: undefined,
        handlersImport: './handlers',
        split: true,
      }),
    ).toBe(`import{Hono}from'hono'
import{Handler,Handler2}from'./handlers'

const app=new Hono()

export const _=app.route('/',Handler)

export const _2=app.route('/',Handler2)

export default app`)
  })

  it('binds the app under another name when a group is called app', () => {
    expect(
      makeAppCode(['app', 'pets'], {
        basePath: undefined,
        handlersImport: './handlers',
        split: true,
      }),
    ).toBe(`import{Hono}from'hono'
import{appHandler,petsHandler}from'./handlers'

const app2=new Hono()

export const app=app2.route('/',appHandler)

export const pets=app2.route('/',petsHandler)

export default app2`)
  })
})

describe('makeAppCode for a document with no operation', () => {
  it.each([false, true])('imports no handlers module, and exports api (split: %s)', (split) => {
    expect(makeAppCode([], { basePath: undefined, handlersImport: './handlers', split })).toBe(
      `import{Hono}from'hono'

const app=new Hono()

export const api=app

export default app`,
    )
  })
})

describe('makeInlineAppCode', () => {
  const context = { lib: 'zod', document: { components } as never } as const

  it('declares the handler of every route, and chains the routes on the one app by their names', () => {
    expect(makeInlineAppCode(petRoutes as never, context, { basePath: undefined }))
      .toBe(`export const app=new Hono()

const getPetsIdHandler=defineHandler({param:z.object({id:z.preprocess((val)=>typeof val==='string'&&/^-?(?:0|[1-9]\\d*)$/.test(val)?globalThis.Number(val):val,z.number().int())}),query:z.object({limit:z.preprocess((val)=>typeof val==='string'&&/^-?(?:0|[1-9]\\d*)$/.test(val)?globalThis.Number(val):val,z.number().int()).exactOptional()}),response:PetSchema})(async(c,{param,query})=>{})

const postPetsHandler=defineHandler({json:PetSchema})(async(c,{json})=>{})

const tracePetsHandler=defineHandler(async(c)=>{})

export const api=app.get('/pets/:id',getPetsIdHandler).post('/pets',postPetsHandler).on('TRACE','/pets',tracePetsHandler)

export default app`)
  })

  it('creates the app under basePath', () => {
    expect(makeInlineAppCode(petRoutes.slice(2) as never, context, { basePath: '/api' }))
      .toBe(`export const app=new Hono().basePath("/api")

const tracePetsHandler=defineHandler(async(c)=>{})

export const api=app.on('TRACE','/pets',tracePetsHandler)

export default app`)
  })

  /** A POST of `/pets` with `responses`, the `Pet` response among the components. */
  function answeringPost(responses: Readonly<{ [key: string]: unknown }>) {
    return makeInlineAppCode(
      [{ method: 'post', path: '/pets', parameters: [], operation: { responses } }] as never,
      {
        ...context,
        document: {
          components: {
            ...components,
            responses: {
              Pet: {
                description: 'a pet',
                content: { 'application/json': { schema: { $ref: '#/components/schemas/Pet' } } },
              },
            },
          },
        } as never,
      },
      { basePath: undefined },
    )
  }

  const pet = {
    '200': { $ref: '#/components/responses/Pet' },
    '201': {
      description: 'created',
      content: { 'application/json': { schema: { $ref: '#/components/schemas/Pet' } } },
    },
    '204': { description: 'no content' },
    '400': {
      description: 'bad request',
      content: { 'application/json': { schema: { type: 'string' } } },
    },
  }

  it('validates the response with the JSON the success responses agree on', () => {
    expect(answeringPost(pet)).toBe(`export const app=new Hono()

const postPetsHandler=defineHandler({response:PetSchema})(async(c)=>{})

export const api=app.post('/pets',postPetsHandler)

export default app`)
  })

  it('validates no response of success responses that carry two schemas, whose status the validation does not see (#203)', () => {
    const queued = {
      description: 'queued',
      content: { 'application/json': { schema: { type: 'object', required: ['job'] } } },
    }
    expect(answeringPost({ ...pet, '202': queued })).toBe(`export const app=new Hono()

const postPetsHandler=defineHandler(async(c)=>{})

export const api=app.post('/pets',postPetsHandler)

export default app`)
  })

  it.each([
    [
      'arktype',
      `export const app=new Hono()

const putItemsIdHandler=defineHandler({param:{'~standard':type({id:"string"})['~standard']},query:{'~standard':type({"q?":type("string").pipe((data, ctx) => { const value = /^-?(?:0|[1-9]\\d*)$/.test(data) ? globalThis.Number(data) : globalThis.Number.NaN; return globalThis.Number.isSafeInteger(value) ? value : ctx.error("an integer") })})['~standard']},form:{'~standard':type({"file?":"string"})['~standard']},json:{'~standard':ItemSchema['~standard']}})(async(c,{param,query,form,json})=>{})

export const api=app.put('/items/:id',putItemsIdHandler)

export default app`,
    ],
    [
      'effect',
      `export const app=new Hono()

const putItemsIdHandler=defineHandler({param:Schema.toStandardSchemaV1(Schema.Struct({id:Schema.String})),query:Schema.toStandardSchemaV1(Schema.Struct({q:Schema.optionalKey(Schema.String.check(Schema.isPattern(/^-?(?:0|[1-9]\\d*)$/)).pipe(Schema.decodeTo(Schema.Finite,SchemaTransformation.transform({decode:(input)=>globalThis.Number(input),encode:(output)=>globalThis.String(output)}))).check(Schema.isInt()))})),form:Schema.toStandardSchemaV1(Schema.Struct({file:Schema.optionalKey(Schema.String)})),json:Schema.toStandardSchemaV1(ItemSchema)})(async(c,{param,query,form,json})=>{})

export const api=app.put('/items/:id',putItemsIdHandler)

export default app`,
    ],
  ] as const)('%s: each option is handed over as a Standard Schema', (lib, expected) => {
    expect(
      makeInlineAppCode([itemRoute] as never, { lib, document: {} }, { basePath: undefined }),
    ).toBe(expected)
  })

  it('refuses typebox, which has no Standard Schema interface', () => {
    expect(() =>
      makeInlineAppCode(
        petRoutes as never,
        { ...context, lib: 'typebox' },
        { basePath: undefined },
      ),
    ).toThrow('defineHandler takes Standard Schema validators, which typebox has none of')
  })
})

describe('makeHandlerCode with defineHandler inline', () => {
  it('chains the routes on the Hono of the file, each defineHandler({...})(handler) in its route', () => {
    expect(
      makeHandlerCode('petsHandler', petRoutes.slice(1) as never, {
        lib: 'zod',
        openapi: false,
        document: { components } as never,
        responseRefs: false,
        imports: petImports,
        inline: true,
      }),
    ).toBe(`import{Hono}from'hono'
import{defineHandler}from'hono/handler'
import{PetSchema}from'../components'

export const petsHandler=new Hono().post('/pets',defineHandler({json:PetSchema})(async(c,{json})=>{})).on('TRACE','/pets',defineHandler(async(c)=>{}))`)
  })
})

describe("makeHandlerCode with defineHandler: { split: 'handlers' }", () => {
  it('exports the handler of each route under its name, and no Hono', () => {
    expect(
      makeHandlerCode('petsHandler', petRoutes.slice(1) as never, {
        lib: 'zod',
        openapi: false,
        document: { components } as never,
        responseRefs: false,
        imports: petImports,
        handlers: new Map([
          ['post /pets', 'postPetsHandler'],
          ['trace /pets', 'tracePetsHandler'],
        ]),
      }),
    ).toBe(`import{defineHandler}from'hono/handler'
import{PetSchema}from'../components'

export const postPetsHandler=defineHandler({json:PetSchema})(async(c,{json})=>{})

export const tracePetsHandler=defineHandler(async(c)=>{})`)
  })
})

describe('makeRegisteredAppCode', () => {
  const names = new Map([
    ['get /pets/:id', 'getPetsIdHandler'],
    ['post /pets', 'postPetsHandler'],
    ['trace /pets', 'tracePetsHandler'],
  ])

  it('imports the handler of every route, and registers each route on the one app by its name', () => {
    expect(
      makeRegisteredAppCode(petRoutes as never, names, {
        basePath: '/api',
        handlersImport: './handlers',
      }),
    ).toBe(`import{Hono}from'hono'
import{getPetsIdHandler,postPetsHandler,tracePetsHandler}from'./handlers'

export const app=new Hono().basePath("/api")

export const api=app.get('/pets/:id',getPetsIdHandler).post('/pets',postPetsHandler).on('TRACE','/pets',tracePetsHandler)

export default app`)
  })

  it('chains the routes of each group under the name of the group', () => {
    expect(
      makeRegisteredAppCode(petRoutes as never, names, {
        basePath: undefined,
        handlersImport: './handlers',
        groups: new Map([
          ['get /pets/:id', 'pets'],
          ['post /pets', 'pets'],
          ['trace /pets', 'trace'],
        ]),
      }),
    ).toBe(`import{Hono}from'hono'
import{getPetsIdHandler,postPetsHandler,tracePetsHandler}from'./handlers'

export const app=new Hono()

export const pets=app.get('/pets/:id',getPetsIdHandler).post('/pets',postPetsHandler)

export const trace=app.on('TRACE','/pets',tracePetsHandler)

export default app`)
  })

  it('imports nothing for a document without a route', () => {
    expect(makeRegisteredAppCode([], names, { basePath: undefined, handlersImport: './handlers' }))
      .toBe(`import{Hono}from'hono'

export const app=new Hono()

export const api=app

export default app`)
  })
})

describe('makeAppCode with the app exported', () => {
  it('declares export const app, as defineHandler writes an app', () => {
    expect(
      makeAppCode(['pets'], { basePath: '/api', handlersImport: './handlers', exportApp: true }),
    ).toBe(`import{Hono}from'hono'
import{petsHandler}from'./handlers'

export const app=new Hono().basePath("/api")

export const api=app.route('/',petsHandler)

export default app`)
  })
})

/** A POST /pets route whose body (and responses) are `content` (and `responses`). */
/** The responses of an operation whose `200` is JSON of `schema`. */
function okResponse(schema: unknown) {
  return { '200': { description: 'ok', content: { 'application/json': { schema } } } }
}

function postPets(content: { [key: string]: unknown }, responses: { [key: string]: unknown } = {}) {
  return [
    {
      method: 'post',
      path: '/pets',
      parameters: [],
      operation: { requestBody: { required: true, content }, responses },
    },
  ] as never
}

describe('makeHandlerCode: a boolean schema at the root of a media type (#253)', () => {
  const context = {
    lib: 'zod',
    openapi: false,
    document: {} as never,
    responseRefs: false,
    imports: [],
  } as const

  it.each([
    [
      'false',
      { schema: false },
      `import{Hono}from'hono'
import{sValidator}from'@hono/standard-validator'
import*as z from'zod'

export const petsHandler=new Hono().post('/pets',sValidator('json',z.never()),(c)=>{})`,
    ],
    [
      'true',
      { schema: true },
      `import{Hono}from'hono'
import{sValidator}from'@hono/standard-validator'
import*as z from'zod'

export const petsHandler=new Hono().post('/pets',sValidator('json',z.any()),(c)=>{})`,
    ],
    [
      'no schema',
      {},
      `import{Hono}from'hono'

export const petsHandler=new Hono().post('/pets',(c)=>{})`,
    ],
  ])('validates a JSON body whose schema is %s by it', (_, media, code) => {
    expect(makeHandlerCode('petsHandler', postPets({ 'application/json': media }), context)).toBe(
      code,
    )
  })

  it.each([
    [
      'false',
      false,
      `import{Hono}from'hono'
import{defineHandler}from'hono/handler'
import*as z from'zod'

export const petsHandler=new Hono().post('/pets',defineHandler({json:z.never(),response:z.never()})(async(c,{json})=>{}))`,
    ],
    [
      'true',
      true,
      `import{Hono}from'hono'
import{defineHandler}from'hono/handler'
import*as z from'zod'

export const petsHandler=new Hono().post('/pets',defineHandler({json:z.any()})(async(c,{json})=>{}))`,
    ],
  ])(
    'validates the body and the response of a defineHandler whose schemas are %s by them',
    (_, schema, code) => {
      expect(
        makeHandlerCode(
          'petsHandler',
          postPets({ 'application/json': { schema } }, okResponse(schema)),
          {
            ...context,
            inline: true,
          },
        ),
      ).toBe(code)
    },
  )

  it('validates no response of a defineHandler whose successes answer true and another schema', () => {
    expect(
      makeHandlerCode(
        'petsHandler',
        postPets(
          {},
          {
            ...okResponse(true),
            '201': {
              description: 'created',
              content: { 'application/json': { schema: { type: 'string' } } },
            },
          },
        ),
        { ...context, inline: true },
      ),
    ).toBe(`import{Hono}from'hono'
import{defineHandler}from'hono/handler'

export const petsHandler=new Hono().post('/pets',defineHandler(async(c)=>{}))`)
  })

  it('validates a form body whose schema is false by it', () => {
    expect(
      makeHandlerCode(
        'petsHandler',
        postPets({ 'application/x-www-form-urlencoded': { schema: false } }),
        context,
      ),
    ).toBe(`import{Hono}from'hono'
import{sValidator}from'@hono/standard-validator'
import*as z from'zod'

export const petsHandler=new Hono().post('/pets',sValidator('form',z.never()),(c)=>{})`)
  })
})

describe('makeHandlerCode: a media type written with parameters or in another case', () => {
  const name = { type: 'object', required: ['name'], properties: { name: { type: 'string' } } }
  const context = {
    lib: 'zod',
    openapi: false,
    document: {} as never,
    responseRefs: false,
    imports: [],
  } as const

  it.each([
    ['application/json; charset=utf-8', 'json'],
    ['Application/JSON', 'json'],
    ['application/merge-patch+json; charset=utf-8', 'json'],
    ['application/x-www-form-urlencoded; charset=utf-8', 'form'],
    ['Multipart/Form-Data', 'form'],
  ])('validates a body of %s as %s', (mediaType, target) => {
    expect(makeHandlerCode('petsHandler', postPets({ [mediaType]: { schema: name } }), context))
      .toBe(`import{Hono}from'hono'
import{sValidator}from'@hono/standard-validator'
import*as z from'zod'

export const petsHandler=new Hono().post('/pets',sValidator('${target}',z.object({name:z.string()})),(c)=>{})`)
  })

  it('prefers application/json written with a parameter over another JSON type', () => {
    expect(
      makeHandlerCode(
        'petsHandler',
        postPets({
          'application/vnd.api+json': { schema: { type: 'string' } },
          'application/json; charset=utf-8': { schema: name },
        }),
        context,
      ),
    ).toBe(`import{Hono}from'hono'
import{sValidator}from'@hono/standard-validator'
import*as z from'zod'

export const petsHandler=new Hono().post('/pets',sValidator('json',z.object({name:z.string()})),(c)=>{})`)
  })

  it('validates the body and the response of a defineHandler by JSON written with a parameter', () => {
    expect(
      makeHandlerCode(
        'petsHandler',
        postPets(
          { 'application/json; charset=utf-8': { schema: name } },
          {
            '201': {
              description: 'created',
              content: { 'application/json; charset=utf-8': { schema: name } },
            },
          },
        ),
        { ...context, inline: true },
      ),
    ).toBe(`import{Hono}from'hono'
import{defineHandler}from'hono/handler'
import*as z from'zod'

export const petsHandler=new Hono().post('/pets',defineHandler({json:z.object({name:z.string()}),response:z.object({name:z.string()})})(async(c,{json})=>{}))`)
  })
})

/** A POST /uploads route whose required form body is `schema`. */
function postUpload(schema: { readonly [key: string]: unknown }) {
  return [
    {
      method: 'post',
      path: '/uploads',
      parameters: [],
      operation: {
        requestBody: {
          required: true,
          content: { 'application/x-www-form-urlencoded': { schema } },
        },
        responses: {},
      },
    },
  ] as never
}

describe('makeHandlerCode: keywords beside the $ref of a form body that reads differently from text', () => {
  const uploadComponents = {
    schemas: {
      Upload: {
        type: 'object',
        required: ['count'],
        properties: { count: { type: 'integer', minimum: 1 }, title: { type: 'string' } },
      },
    },
  }
  const context = {
    lib: 'zod',
    openapi: false,
    document: { components: uploadComponents } as never,
    responseRefs: false,
    imports: [],
  } as const

  it('keeps what the reference requires beside what is required next to it', () => {
    expect(
      makeHandlerCode(
        'uploadsHandler',
        postUpload({ $ref: '#/components/schemas/Upload', required: ['title'] }),
        context,
      ),
    ).toBe(`import{Hono}from'hono'
import{sValidator}from'@hono/standard-validator'
import*as z from'zod'

export const uploadsHandler=new Hono().post('/uploads',sValidator('form',z.object({count:z.preprocess((val)=>typeof val==='string'&&/^-?(?:0|[1-9]\\d*)$/.test(val)?globalThis.Number(val):val,z.number().int().min(1)),title:z.string()})),(c)=>{})`)
  })

  it('keeps the properties of the reference beside those written next to it, merged by name', () => {
    expect(
      makeHandlerCode(
        'uploadsHandler',
        postUpload({
          $ref: '#/components/schemas/Upload',
          properties: { count: { maximum: 10 }, note: { type: 'string' } },
        }),
        context,
      ),
    ).toBe(`import{Hono}from'hono'
import{sValidator}from'@hono/standard-validator'
import*as z from'zod'

export const uploadsHandler=new Hono().post('/uploads',sValidator('form',z.object({count:z.preprocess((val)=>typeof val==='string'&&/^-?(?:0|[1-9]\\d*)$/.test(val)?globalThis.Number(val):val,z.number().int().min(1).max(10)),title:z.string().exactOptional(),note:z.string().exactOptional()})),(c)=>{})`)
  })
})

describe('makeHandlerCode: a boolean schema where the text of a request is read (#225)', () => {
  // OpenAPI 3.1 takes `true` and `false` wherever a schema goes: `false` takes no value.
  const context = {
    lib: 'zod',
    openapi: false,
    document: {
      components: {
        schemas: {
          Upload: {
            type: 'object',
            properties: {
              count: { type: 'integer' },
              title: { type: 'string' },
              note: true,
              legacyId: false,
            },
          },
        },
      },
    } as never,
    responseRefs: false,
    imports: [],
  } as const

  it.each([
    [
      'zod',
      `import{sValidator}from'@hono/standard-validator'
import*as z from'zod'

export const uploadsHandler=new Hono().post('/uploads',sValidator('form',z.union([z.never(),z.object({name:z.string()})])),(c)=>{})`,
    ],
    [
      'valibot',
      `import{sValidator}from'@hono/standard-validator'
import*as v from'valibot'

export const uploadsHandler=new Hono().post('/uploads',sValidator('form',v.union([v.never(),v.object({name:v.string()})])),(c)=>{})`,
    ],
    [
      'typebox',
      `import{tbValidator}from'@hono/typebox-validator'
import{Type}from'typebox'

export const uploadsHandler=new Hono().post('/uploads',tbValidator('form',Type.Union([Type.Never(),Type.Object({name:Type.String()})])),(c)=>{})`,
    ],
    [
      'arktype',
      `import{sValidator}from'@hono/standard-validator'
import{type}from'arktype'

export const uploadsHandler=new Hono().post('/uploads',sValidator('form',type("never").or(type({name:"string"}))),(c)=>{})`,
    ],
    [
      'effect',
      `import{sValidator}from'@hono/standard-validator'
import{Schema}from'effect'

export const uploadsHandler=new Hono().post('/uploads',sValidator('form',Schema.toStandardSchemaV1(Schema.Union([Schema.Never,Schema.Struct({name:Schema.String})]))),(c)=>{})`,
    ],
  ] as const)('%s: a false member of anyOf takes no form', (lib, expected) => {
    expect(
      makeHandlerCode(
        'uploadsHandler',
        postUpload({
          type: 'object',
          anyOf: [
            false,
            { type: 'object', required: ['name'], properties: { name: { type: 'string' } } },
          ],
        }),
        { ...context, lib },
      ),
    ).toBe(`import{Hono}from'hono'
${expected}`)
  })

  it('refuses a property of a form whose schema is false', () => {
    expect(
      makeHandlerCode(
        'uploadsHandler',
        postUpload({
          type: 'object',
          additionalProperties: false,
          properties: { name: { type: 'string' }, legacyId: false },
        }),
        context,
      ),
    ).toBe(`import{Hono}from'hono'
import{sValidator}from'@hono/standard-validator'
import*as z from'zod'

export const uploadsHandler=new Hono().post('/uploads',sValidator('form',z.strictObject({name:z.string().exactOptional(),legacyId:z.never().exactOptional()})),(c)=>{})`)
  })

  it('keeps false over what the other side of a $ref says of the property, and true under it', () => {
    expect(
      makeHandlerCode(
        'uploadsHandler',
        postUpload({
          $ref: '#/components/schemas/Upload',
          properties: {
            count: true,
            title: false,
            note: { type: 'string' },
            legacyId: { type: 'string' },
          },
        }),
        context,
      ),
    ).toBe(`import{Hono}from'hono'
import{sValidator}from'@hono/standard-validator'
import*as z from'zod'

export const uploadsHandler=new Hono().post('/uploads',sValidator('form',z.object({count:z.preprocess((val)=>typeof val==='string'&&/^-?(?:0|[1-9]\\d*)$/.test(val)?globalThis.Number(val):val,z.number().int()).exactOptional(),title:z.never().exactOptional(),note:z.string().exactOptional(),legacyId:z.never().exactOptional()})),(c)=>{})`)
  })

  it('a false member of the anyOf of a query parameter takes no value either', () => {
    expect(
      makeHandlerCode(
        'petsHandler',
        [
          {
            method: 'get',
            path: '/pets',
            parameters: [],
            operation: {
              parameters: [
                { name: 'page', in: 'query', schema: { anyOf: [false, { type: 'integer' }] } },
              ],
            },
          },
        ] as never,
        context,
      ),
    ).toBe(`import{Hono}from'hono'
import{sValidator}from'@hono/standard-validator'
import*as z from'zod'

export const petsHandler=new Hono().get('/pets',sValidator('query',z.object({page:z.union([z.never(),z.preprocess((val)=>typeof val==='string'&&/^-?(?:0|[1-9]\\d*)$/.test(val)?globalThis.Number(val):val,z.number().int())]).exactOptional()})),(c)=>{})`)
  })
})

/** A reference to the component schema `key`. */
function refTo(key: string) {
  return { $ref: `#/components/schemas/${key}` }
}

/** A `content` of `schema` as JSON. */
function jsonOf(schema: unknown) {
  return { content: { 'application/json': { schema } } }
}

/** `GET /pets` answering `responses`, a schema per status, and `POST /pets` taking `body`. */
function petRoutesOf(responses: Readonly<{ [status: string]: unknown }>, body: unknown) {
  return [
    {
      method: 'get',
      path: '/pets',
      parameters: [],
      operation: {
        responses: Object.fromEntries(
          Object.entries(responses).map(([status, schema]) => [status, jsonOf(schema)]),
        ),
      },
    },
    {
      method: 'post',
      path: '/pets',
      parameters: [],
      operation: { requestBody: jsonOf(body) },
    },
  ] as never
}

describe('components whose names read as one identifier (#234)', () => {
  // `pet` and `Pet` are declared apart, the second one the document has as `Pet2Schema`: a
  // reference is to the one it names.
  const pet = { type: 'object', required: ['id'], properties: { id: { type: 'integer' } } }
  const Pet = {
    type: 'object',
    required: ['id', 'name'],
    properties: { id: { type: 'integer' }, name: { type: 'string' } },
  }

  it.each([
    ['behind pet', { pet, Pet }, 'Pet2Schema'],
    ['in front of pet', { Pet, pet }, 'PetSchema'],
  ])('a body and a response of Pet, %s, name its declaration', (_, schemas, name) => {
    expect(
      makeInlineAppCode(
        petRoutesOf({ '200': refTo('Pet') }, refTo('Pet')),
        { lib: 'zod', document: { components: { schemas } } as never },
        { basePath: undefined },
      ),
    ).toBe(`export const app=new Hono()

const getPetsHandler=defineHandler({response:${name}})(async(c)=>{})

const postPetsHandler=defineHandler({json:${name}})(async(c,{json})=>{})

export const api=app.get('/pets',getPetsHandler).post('/pets',postPetsHandler)

export default app`)
  })

  // Declared as `KindSchema` and `Kind2Schema`. A string component stays a reference where text
  // is read, so a parameter and a form body hold one.
  const kind = { type: 'string', enum: ['cat'], 'x-required-message': 'Say the kind' }
  const Kind = { type: 'string', enum: ['Dog'], 'x-required-message': 'Say the breed' }
  const breedRoute = {
    method: 'put',
    path: '/breeds/:kind',
    parameters: [],
    operation: {
      parameters: [
        { name: 'kind', in: 'path', required: true, schema: refTo('Kind') },
        { name: 'like', in: 'query', schema: refTo('kind') },
        { name: 'X-Kind', in: 'header', schema: refTo('Kind') },
        { name: 'last', in: 'cookie', schema: refTo('Kind') },
      ],
      requestBody: {
        content: {
          'application/json': { schema: { type: 'array', items: refTo('Pet') } },
          'multipart/form-data': {
            schema: { type: 'object', properties: { kind: refTo('Kind') } },
          },
        },
      },
    },
  }

  it.each([
    [
      'zod',
      `import{sValidator}from'@hono/standard-validator'
import*as z from'zod'

export const breedsHandler=new Hono().put('/breeds/:kind',sValidator('param',z.object({kind:Kind2Schema})),sValidator('query',z.object({like:KindSchema.exactOptional()})),sValidator('header',z.object({"x-kind":Kind2Schema.exactOptional()})),sValidator('cookie',z.object({last:Kind2Schema.exactOptional()})),sValidator('json',z.array(Pet2Schema)),sValidator('form',z.object({kind:Kind2Schema.exactOptional()})),(c)=>{})`,
    ],
    [
      'valibot',
      `import{sValidator}from'@hono/standard-validator'
import*as v from'valibot'

export const breedsHandler=new Hono().put('/breeds/:kind',sValidator('param',v.object({kind:Kind2Schema},(issue)=>{if(issue.expected==="\\"kind\\"")return "Say the breed";const message=v.getSpecificMessage(v.object,issue.lang)??v.getSchemaMessage(issue.lang)??v.getGlobalMessage(issue.lang);return message===undefined?issue.message:typeof message==='function'?message(issue):message})),sValidator('query',v.object({like:v.exactOptional(KindSchema)})),sValidator('header',v.object({"x-kind":v.exactOptional(Kind2Schema)})),sValidator('cookie',v.object({last:v.exactOptional(Kind2Schema)})),sValidator('json',v.array(Pet2Schema)),sValidator('form',v.object({kind:v.exactOptional(Kind2Schema)})),(c)=>{})`,
    ],
    [
      'typebox',
      `import{tbValidator}from'@hono/typebox-validator'
import{Type}from'typebox'

export const breedsHandler=new Hono().put('/breeds/:kind',tbValidator('param',Type.Object({kind:Kind2Schema})),tbValidator('query',Type.Object({like:Type.Optional(KindSchema)})),tbValidator('header',Type.Object({"x-kind":Type.Optional(Kind2Schema)})),tbValidator('cookie',Type.Object({last:Type.Optional(Kind2Schema)})),tbValidator('json',Type.Array(Pet2Schema)),tbValidator('form',Type.Object({kind:Type.Optional(Kind2Schema)})),(c)=>{})`,
    ],
    [
      'arktype',
      `import{sValidator}from'@hono/standard-validator'
import{type}from'arktype'

export const breedsHandler=new Hono().put('/breeds/:kind',sValidator('param',type({kind:Kind2Schema})),sValidator('query',type({"like?":KindSchema})),sValidator('header',type({"x-kind?":Kind2Schema})),sValidator('cookie',type({"last?":Kind2Schema})),sValidator('json',type(Pet2Schema).array()),sValidator('form',type({"kind?":Kind2Schema})),(c)=>{})`,
    ],
    [
      'effect',
      `import{sValidator}from'@hono/standard-validator'
import{Schema}from'effect'

export const breedsHandler=new Hono().put('/breeds/:kind',sValidator('param',Schema.toStandardSchemaV1(Schema.Struct({kind:Kind2Schema.annotateKey({messageMissingKey:"Say the breed"})}))),sValidator('query',Schema.toStandardSchemaV1(Schema.Struct({like:Schema.optionalKey(KindSchema)}))),sValidator('header',Schema.toStandardSchemaV1(Schema.Struct({"x-kind":Schema.optionalKey(Kind2Schema)}))),sValidator('cookie',Schema.toStandardSchemaV1(Schema.Struct({last:Schema.optionalKey(Kind2Schema)}))),sValidator('json',Schema.toStandardSchemaV1(Schema.Array(Pet2Schema))),sValidator('form',Schema.toStandardSchemaV1(Schema.Struct({kind:Schema.optionalKey(Kind2Schema)}))),(c)=>{})`,
    ],
  ] as const)('%s: a validator of each target names the declaration', (lib, expected) => {
    expect(
      makeHandlerCode('breedsHandler', [breedRoute] as never, {
        lib,
        openapi: false,
        document: { components: { schemas: { pet, Pet, kind, Kind } } } as never,
        responseRefs: false,
        imports: [],
      }),
    ).toBe(`import{Hono}from'hono'
${expected}`)
  })

  it('success responses that name one each carry two schemas, and none is validated', () => {
    expect(
      makeInlineAppCode(
        petRoutesOf({ '200': refTo('pet'), '201': refTo('Pet') }, refTo('pet')),
        { lib: 'zod', document: { components: { schemas: { pet, Pet } } } as never },
        { basePath: undefined },
      ),
    ).toBe(`export const app=new Hono()

const getPetsHandler=defineHandler(async(c)=>{})

const postPetsHandler=defineHandler({json:PetSchema})(async(c,{json})=>{})

export const api=app.get('/pets',getPetsHandler).post('/pets',postPetsHandler)

export default app`)
  })
})

describe('makeHandlerCode: an inline schema is read as the declaration of a component is (#234)', () => {
  const schemas = {
    Cat: { type: 'object', required: ['kind'], properties: { kind: { const: 'cat' } } },
    Dog: { type: 'object', required: ['kind'], properties: { kind: { const: 'dog' } } },
    Pet: {
      type: 'object',
      properties: { owner: { type: 'object', properties: { name: { type: 'string' } } } },
    },
  }

  it.each([
    [
      'a discriminator without a mapping: the value each member declares, not its name',
      { oneOf: [refTo('Cat'), refTo('Dog')], discriminator: { propertyName: 'kind' } },
      'z.xor([z.intersection(CatSchema,z.object({kind:z.literal("cat")})),z.intersection(DogSchema,z.object({kind:z.literal("dog")}))])',
    ],
    [
      'a $ref into a component: the schema it points at',
      refTo('Pet/properties/owner'),
      'z.object({name:z.string().exactOptional()})',
    ],
  ])('%s', (_, schema, expression) => {
    const route = {
      method: 'post',
      path: '/pets',
      parameters: [],
      operation: {
        requestBody: jsonOf(schema),
        responses: { '200': { description: 'ok', ...jsonOf(schema) } },
      },
    }
    expect(
      makeHandlerCode('petsHandler', [route] as never, {
        lib: 'zod',
        openapi: true,
        document: { components: { schemas } } as never,
        responseRefs: false,
        imports: [],
      }),
    ).toBe(`import{Hono}from'hono'
import{describeRoute,resolver,validator}from'hono-openapi'
import*as z from'zod'

export const petsHandler=new Hono().post('/pets',describeRoute({responses:{"200":{description:"ok",content:{"application/json":{schema:resolver(${expression})}}}}}),validator('json',${expression}),(c)=>{})`)
  })
})

describe('makeHandlerCode: a component that names another, with a description of its own', () => {
  // The bundle keeps such an alias as it is written: a `$ref` with no `name`, `in` or `content`
  // beside it (nakita628/truth#620, #642, #657).
  const document = {
    components: {
      parameters: {
        Limit: { name: 'limit', in: 'query', required: true, schema: { type: 'integer' } },
        PageSize: { $ref: '#/components/parameters/Limit', description: 'Page size' },
      },
      requestBodies: {
        NewPet: {
          content: { 'application/json': { schema: { $ref: '#/components/schemas/Pet' } } },
        },
        Creation: { $ref: '#/components/requestBodies/NewPet', description: 'For creation' },
      },
      responses: {
        PetResponse: {
          description: 'a pet',
          content: { 'application/json': { schema: { $ref: '#/components/schemas/Pet' } } },
        },
        AliasResponse: { $ref: '#/components/responses/PetResponse', description: 'The pet' },
      },
    },
  }
  const routes = [
    {
      method: 'post',
      path: '/pets',
      parameters: [],
      operation: {
        parameters: [{ $ref: '#/components/parameters/PageSize' }],
        requestBody: { $ref: '#/components/requestBodies/Creation' },
        responses: { '200': { $ref: '#/components/responses/AliasResponse' } },
      },
    },
  ] as never

  it('validates the parameter and the body the aliases name', () => {
    expect(
      makeHandlerCode('petsHandler', routes, {
        lib: 'zod',
        openapi: false,
        document: document as never,
        responseRefs: false,
        imports: [{ name: 'PetSchema', from: '../components' }],
      }),
    ).toBe(`import{Hono}from'hono'
import{sValidator}from'@hono/standard-validator'
import*as z from'zod'
import{PetSchema}from'../components'

export const petsHandler=new Hono().post('/pets',sValidator('query',z.object({limit:z.preprocess((val)=>typeof val==='string'&&/^-?(?:0|[1-9]\\d*)$/.test(val)?globalThis.Number(val):val,z.number().int())})),sValidator('json',PetSchema),(c)=>{})`)
  })

  it('validates what a defineHandler returns with the content of the response the alias names', () => {
    expect(
      makeInlineAppCode(
        routes,
        { lib: 'zod', document: document as never },
        { basePath: undefined },
      ),
    ).toBe(`export const app=new Hono()

const postPetsHandler=defineHandler({query:z.object({limit:z.preprocess((val)=>typeof val==='string'&&/^-?(?:0|[1-9]\\d*)$/.test(val)?globalThis.Number(val):val,z.number().int())}),json:PetSchema,response:PetSchema})(async(c,{query,json})=>{})

export const api=app.post('/pets',postPetsHandler)

export default app`)
  })
})
