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

| Option          | Default        | What it does                                                                                                                         |
| --------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `input`         |                | The OpenAPI or TypeSpec document                                                                                                     |
| `schema`        |                | `zod`, `valibot`, `typebox`, `arktype` or `effect`                                                                                   |
| `output`        | `src/handlers` | The handlers directory; the app is `index.ts` beside it                                                                              |
| `basePath`      |                | A prefix for every route (`/api`)                                                                                                    |
| `openapi`       | `false`        | hono-openapi output: `describeRoute` in front of each handler                                                                        |
| `defineHandler` |                | Hono 5's `defineHandler`: see [defineHandler](#definehandler)                                                                        |
| `split`         | `false`        | A group and a client per first path segment: see [split](#split)                                                                     |
| `readonly`      | `false`        | Adds `.readonly()` to the schemas                                                                                                    |
| `pathAlias`     |                | The import prefix of generated files: `@/` (tsconfig `paths`) or `#/` (`imports`)                                                    |
| `components`    |                | Where each kind of component goes: one `output`, or a block per kind                                                                 |
| `client`        |                | The typed Hono client: `{ output, baseUrl, credentials }`                                                                            |
| `rpc`           |                | RPC functions over the client: `{ output, parseResponse, docs }`                                                                     |
| `swr`, ...      |                | Query hooks, each `{ output }`: `swr`, `tanstack-query`, `svelte-query`, `vue-query`, `preact-query`, `solid-query`, `angular-query` |
| `type`          |                | A self-contained type of the app: `{ output, readonly }`                                                                             |
| `docs`          |                | API reference in Markdown: `{ output, curl, baseUrl }`                                                                               |
| `format`        |                | oxfmt options for the generated code                                                                                                 |

`components` takes one file for everything, or a block per kind (`schemas`, `parameters`,
`headers`, `responses`, `requestBodies`, `examples`, `securitySchemes`, `links`, `callbacks`,
`pathItems`, `mediaTypes`):

```ts
components: {
  schemas: { output: 'src/schemas', split: true, exportTypes: true }, // a file per schema
  responses: { output: 'src/responses.ts' },
}
```

`client.baseUrl` is `'/'` (the default) for the same origin, or `{ env: 'VITE_API_URL' }` for an
environment variable. `rpc` and the hooks need `client`.

## defineHandler

Every handler is a `defineHandler({...})(handler)` from `hono/handler`, which validates the
request and the response. It needs Hono 5 and does not combine with `openapi` or
`schema: 'typebox'`.

| `defineHandler`   | Handlers                           | `src/index.ts`                                            |
| ----------------- | ---------------------------------- | --------------------------------------------------------- |
| `{}` or `true`    | Inline, declared in `src/index.ts` | Registers every route: `app.get('/pets', getPetsHandler)` |
| `{ split: true }` | A file per first path segment      | Mounts the files: `app.route('/', petsHandler)`           |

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

Up to 0.13, `defineHandler: {}` wrote handler files: that is `{ split: true }` now, and
`defineHandler.layout` is gone. A project that has handler files is not regenerated inline;
takibi-hono stops and says so.

## split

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

## Regeneration

Running takibi-hono again keeps what you wrote:

- handler bodies, and the middleware in front of them
- your imports, helpers and constants
- in `src/index.ts`: what you made of `app`, your statements between `app` and the routes
  (`app.use(logger())`), and what you chained beside the generated routes
- JSDoc comments on routes

Validators, `describeRoute` and the options of a `defineHandler` are written again from the
spec. A new route gets a stub, and a route that is gone from the spec is removed.

## License

Distributed under the MIT License. See [LICENSE](https://github.com/nakita628/takibi-hono?tab=MIT-1-ov-file) for more information.
