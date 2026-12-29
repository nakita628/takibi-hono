# Takibi Hono

![Takibi Hono demo](https://github.com/nakita628/takibi-hono/blob/main/assets/takibi-hono.gif)

**[Takibi Hono](https://www.npmjs.com/package/takibi-hono)** generates type-safe [Hono](https://hono.dev/) code from [OpenAPI](https://www.openapis.org/) / [TypeSpec](https://typespec.io/) specifications.

- Validation schemas (`zod` | `valibot` | `typebox` | `arktype` | `effect`)
- Handlers with the validator middleware, [hono-openapi](https://hono.dev/examples/hono-openapi)'s `describeRoute`, or Hono 5's [`defineHandler`](https://hono.dev/docs/guides/best-practices#use-definehandler)
- A typed [Hono client](https://hono.dev/docs/guides/rpc), with RPC functions and query hooks over it
- Regeneration that keeps the code you wrote
- A Vite plugin that regenerates when the spec changes

## Install

```bash
npm install -D takibi-hono
```

The generated code imports the schema library the config names. A Zod schema counts a string's
`minLength` / `maxLength` in code points, as JSON Schema does, from zod 4.5 on; an earlier zod
counts UTF-16 code units.

## Setup

```ts
// takibi-hono.config.ts
import { defineConfig } from 'takibi-hono/config'

export default defineConfig({
  input: 'openapi.yaml', // .yaml, .yml, .json, .tsp, or the http(s) URL of an OpenAPI document
  schema: 'zod',
})
```

```bash
npx takibi-hono                               # runs ./takibi-hono.config.ts
npx takibi-hono --config config/api.config.ts # another config file (-c)
npx takibi-hono openapi.yaml -o src/index.ts  # one file, no config
```

This writes the components to `src/components/index.ts`, a handler file per first path segment
to `src/handlers`, and the app to `src/index.ts`.

Or regenerate on every change of the spec or the config:

```ts
// vite.config.ts
import { takibiHonoVite } from 'takibi-hono/vite-plugin'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [takibiHonoVite()],
})
```

## Config

```ts
// takibi-hono.config.ts
import { defineConfig } from 'takibi-hono/config'

export default defineConfig({
  // .yaml, .yml, .json, .tsp, or the http(s) URL of an OpenAPI document
  input: 'openapi.yaml',

  // 'zod' | 'valibot' | 'typebox' | 'arktype' | 'effect'
  schema: 'zod',

  // The handlers directory (default 'src/handlers'). The app is index.ts beside it.
  output: 'src/handlers',

  // A prefix for every route
  basePath: '/api',

  // hono-openapi output: describeRoute in front of each handler. With schema: 'valibot',
  // hono-openapi documents a schema through @valibot/to-json-schema: install it beside valibot.
  openapi: true,

  // Hono 5's defineHandler in place of the validator middleware. See defineHandler below.
  // defineHandler: {},

  // A group and a client per first path segment. See split below.
  split: false,

  // Adds .readonly() to the schemas
  readonly: true,

  // Import prefix the generated files of this package use for a file in the directory of the
  // app entry, `@/handlers` instead of `./handlers`; the client imports the app as `@/index`. It
  // is the alias of that directory: with `"@/*": ["./src/*"]` in tsconfig, `@/` for an entry in
  // src, `@/api/` for one in src/api (the client then imports `@/api`). A file outside the
  // directory is imported relatively, as in hono-takibi. A prefix starting with `#` is
  // package.json "imports": the imports are then fully specified (`#/handlers/index.ts`).
  pathAlias: '@/',

  // Components in one file (the default, src/components/index.ts) ...
  // components: { output: 'src/components/index.ts' },
  // ... or a block per kind: schemas, parameters, headers, responses, requestBodies, examples,
  // securitySchemes, links, callbacks, pathItems, mediaTypes. `split: true` writes a file per
  // component into the directory. No output is the app entry (src/index.ts): takibi-hono stops
  // before it writes anything rather than write the components over your handlers.
  components: {
    schemas: { output: 'src/components/schemas', split: true, exportTypes: true },
    responses: { output: 'src/components/responses.ts' },
  },

  // The typed Hono client. baseUrl is '/' (the default) or an environment variable.
  // A client that is not an index.ts is re-exported by the index.ts beside it, as in hono-takibi
  // (src/lib/index.ts for src/lib/client.ts; one you wrote keeps what it exports), and rpc and
  // the hooks import it from there. Beside the app entry, as here, that index.ts is the app.
  client: {
    output: 'src/client.ts',
    baseUrl: { env: 'VITE_API_URL' },
    credentials: 'include', // 'include' | 'same-origin' | 'omit'
  },

  // RPC functions and query hooks over the client
  rpc: { output: 'src/rpc.ts', parseResponse: true, docs: false },
  swr: { output: 'src/swr.ts' },
  'tanstack-query': { output: 'src/tanstack-query.ts' },
  'svelte-query': { output: 'src/svelte-query.ts' },
  'vue-query': { output: 'src/vue-query.ts' },
  'preact-query': { output: 'src/preact-query.ts' },
  'solid-query': { output: 'src/solid-query.ts' },
  'angular-query': { output: 'src/angular-query.ts' },

  // A self-contained type of the app
  type: { output: 'src/types.ts', readonly: true },

  // API reference in Markdown
  docs: { output: 'docs/api.md', curl: true, baseUrl: 'http://localhost:3000' },

  // oxfmt options for the generated code
  // format: {},
})
```

## defineHandler

Every handler is a `defineHandler({...})(handler)` from `hono/handler`, which validates the
request and the response. It needs Hono 5 and does not combine with `openapi` or
`schema: 'typebox'`.

```ts
// takibi-hono.config.ts
export default defineConfig({
  input: 'openapi.yaml',
  schema: 'zod',
  // The handlers inline in src/index.ts, registered by name. `true` is the same.
  defineHandler: {},
  // Or a handler file per first path segment, mounted by src/index.ts:
  // defineHandler: { split: true },
  // Or a handler file per first path segment that exports its handlers, which src/index.ts
  // registers by name:
  // defineHandler: { split: 'handlers' },
})
```

```ts
// src/index.ts — defineHandler: {}
import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'

import { NewPetSchema, PetSchema } from './components'

export const app = new Hono()

const postPetsHandler = defineHandler({ json: NewPetSchema, response: PetSchema })(async (
  c,
  { json },
) => {})

export const api = app.post('/pets', postPetsHandler)

export default app
```

```ts
// src/handlers/pets.ts — defineHandler: { split: true }
import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'

import { NewPetSchema, PetSchema } from '../components'

export const petsHandler = new Hono().post(
  '/pets',
  defineHandler({ json: NewPetSchema, response: PetSchema })(async (c, { json }) => {}),
)
```

```ts
// src/handlers/pets.ts — defineHandler: { split: 'handlers' }
import { defineHandler } from 'hono/handler'

import { NewPetSchema, PetSchema } from '../components'

export const postPetsHandler = defineHandler({ json: NewPetSchema, response: PetSchema })(async (
  c,
  { json },
) => {})
```

```ts
// src/index.ts — defineHandler: { split: 'handlers' }
import { Hono } from 'hono'

import { postPetsHandler } from './handlers'

export const app = new Hono()

export const api = app.post('/pets', postPetsHandler)

export default app
```

With `{ split: 'handlers' }`, every route of the app stands in `src/index.ts`, and each handler
is declared in its file, where it is typed once rather than inside the type of the whole chain.

A handler registered by name is named after its method and path, `postPetsHandler`. Two routes
whose names would be one, `/reports/daily-stats` and `/reports/daily_stats`, are numbered:
`getReportsDailyStatsHandler2`. A route keeps the name it is registered by, so one that comes in
front of it in the spec takes the next number, not its handler.

`response` is the JSON schema of the operation's success responses. A handler returns the value
of its success, which Hono validates against `response` and answers as JSON; `c.json()` would skip
that check, so a handler with `response` cannot return it. A success status other than 200 is set
by `c.status()`. A failure is thrown as an `HTTPException`, the way `defineHandler` throws its own
400 and 500: its `res` is the response, and `app.onError()` can shape every failure at once.

```ts
// src/handlers/pets.ts — the body of the handler is yours
import { defineHandler } from 'hono/handler'
import { HTTPException } from 'hono/http-exception'

import { NewPetSchema, PetSchema } from '../components'

export const postPetsHandler = defineHandler({ json: NewPetSchema, response: PetSchema })(async (
  c,
  { json },
) => {
  if (await hasPet(json.name)) {
    throw new HTTPException(409, { res: c.json({ message: 'already exists' }, 409) })
  }
  c.status(201)
  return addPet(json)
})
```

The client (`hc`) types every response as the success, whatever its status: Hono's types carry
neither the status of a returned value nor a thrown failure. Check `res.ok` before reading the
body.

An operation whose success responses answer different JSON schemas, a `200` of `{ id }` and a
`201` of `{ id, name }`, has no `response`. Hono validates the returned value without the status
`c.status()` set, so either schema would be checked in place of the other: a `201` short of
`name` would pass as a `200`, and the `name` of a `201` would be stripped. Its handler returns
`c.json()` with the status instead, unvalidated, and the client has the body of each status in
its types.

```ts
// src/handlers/pets.ts — the 200 and the 201 answer different schemas
export const putPetsHandler = defineHandler({ json: NewPetSchema })(async (c, { json }) => {
  const pet = await findPet(json.name)
  if (pet !== undefined) return c.json(await updatePet(pet, json), 200)
  return c.json(await addPet(json), 201)
})
```

Up to 0.13, `defineHandler: {}` wrote handler files: that is `{ split: true }` now, and
`defineHandler.layout` is gone: `layout: 'single'`, handler files that export each handler for
`src/index.ts` to register by name, is `{ split: 'handlers' }`. A project's handlers move between
the two forms of handler files with what each was given. A project that has handler files is
not regenerated inline, and one whose `src/index.ts` holds inline handlers you wrote is not
regenerated with handler files: takibi-hono stops and says so. It does too where `'handlers'`
would leave no Hono for the middleware you chained on the one of a handler file.

## split

```ts
// takibi-hono.config.ts
export default defineConfig({
  input: 'openapi.yaml',
  schema: 'zod',
  split: true,
  client: { output: 'src/client.ts' },
})
```

`split: true` exports a group per first path segment in place of `api`, and `client` writes a
client per group, typed by the routes of its group alone, so the type a caller works out stays
small. `rpc` and the hooks call the client of their group. Every route is still registered on
the one app.

```ts
// src/index.ts — split: true
export const pets = app.route('/', petsHandler)

export const users = app.route('/', usersHandler)
```

```ts
// src/client.ts
export const petsClient = hcPetsWithType('/')

export const usersClient = hcUsersWithType('/')
```

## Request bodies

A request body is validated per format the spec gives it: `json` for `application/json` and the
`+json` types, `form` for `application/x-www-form-urlencoded` and `multipart/form-data`, each
read without its parameters (`application/json; charset=utf-8` is JSON). Give a request body one
format: a body that offers JSON and a form as alternatives gets a validator for each, and Hono
validates a format the request does not carry as `{}`, so a request in either format is answered
with 400.

Every JSON body of an operation is validated by one schema, and every form body by one schema,
whatever its media type. When `application/json` is among the JSON types, its schema validates
them all. Otherwise the media types of one format must share a schema: two with different
schemas (`application/vnd.text+json` a string, `application/vnd.count+json` an integer) stop the
run before anything is written, as a request of one would be checked by the schema of the other.

Every JSON body of an operation is validated by one schema, and every form body by one schema,
whatever its media type. When `application/json` is among the JSON types, its schema validates
them all. Otherwise the media types of one format must share a schema: two with different
schemas (`application/vnd.text+json` a string, `application/vnd.count+json` an integer) stop the
run before anything is written, as a request of one would be checked by the schema of the other.

## Parameters

The parameters of one location (path, query, header, cookie) are validated together, an
operation's parameter in place of the Path Item's one of the same name and location. A
parameter given by `content` with a JSON media type is parsed as the document it holds, then
checked: `?filter={"q":"ok"}` reaches the handler as `{ q: 'ok' }`. A parameter given by another
media type is not validated, and with `typebox` neither is one given by `content`.

## References

A parameter, a request body or a response written as a `$ref` is validated as the Object it
names, through an alias with a description of its own
(`PageSize: { $ref: '#/components/parameters/Limit', description: 'Page size' }`). A path
written as a `$ref` has the operations of the Path Item it names in the same way, with what
stands beside the `$ref`: an operation of its own, or a parameter, in place of the named one of
the same method, or of the same name and location.

A `$ref` that names an Object of another kind, or leads back to itself, stops takibi-hono before
it writes anything, since the route would not check what it names, or would be gone with its
handler. So does a TypeSpec program the OpenAPI emitter reports an error for, such as a `@route`
with a query string, which the emitter leaves out of the document.

## Regeneration

Running takibi-hono again keeps what you wrote:

- handler bodies, the middleware in front of them, and what you made of a handler: the
  `.respondWith(...)` behind it, a function of yours around it, or a handler of your own in its
  place
- in a handler file: what its Hono starts from (`new Hono<Env>()`, `createApp()`) and what you
  chained on it beside the routes: middleware (`.use(auth)`, `.on('GET', '/pets/*', auth)`),
  `.onError(...)`, a sub-app. A middleware stays in front of the routes it was in front of, and
  goes in front of a new one between them
- your imports, helpers and constants, with the comments you wrote on them; a helper or a constant
  you wrote among the imports goes below them, and an import for its side effects
  (`import './instrument'`) stays above the imports it was above
- in `src/index.ts`: what you made of `app`, your statements between `app` and the routes
  (`app.use(logger())`), and what you chained beside the generated routes
- a type check around a chain of routes or `app`: `... satisfies Pick<Hono, 'fetch'>`,
  `... as Hono`
- the comments you wrote above what takibi-hono writes: above the imports, a handler (its JSDoc
  and any other comment), a route, `app`, `api` and the default export

Validators, `describeRoute` and the options of a `defineHandler` are written again from the
spec. A new route gets a stub, and a route the spec does not have is removed. Keep a route of
your own on a Hono of its own, and mount that: `.route('/', extra)`.

## License

Distributed under the MIT License. See [LICENSE](https://github.com/nakita628/takibi-hono?tab=MIT-1-ov-file) for more information.
