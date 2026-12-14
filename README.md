# Takibi Hono

![Takibi Hono demo](https://github.com/nakita628/takibi-hono/blob/main/assets/takibi-hono.gif)

## OpenAPI to Hono Code Generator

**[Takibi Hono](https://www.npmjs.com/package/takibi-hono)** generates type-safe [Hono](https://hono.dev/) code from [OpenAPI](https://www.openapis.org/) / [TypeSpec](https://typespec.io/) specifications.

- OpenAPI schemas to validation schemas (`zod` | `valibot` | `typebox` | `arktype` | `effect`)
- [hono-openapi](https://hono.dev/examples/hono-openapi) route definitions with `describeRoute`
- Hono's [`defineHandler`](https://hono.dev/docs/guides/best-practices#use-definehandler) (Hono 5): every handler validates the request and the response, written inline in the app entry or, with `defineHandler: { split: true }`, in a handler file per first path segment
- App entry point + handler stubs, regenerated without losing what you wrote ([handler merge](#handler-merge))
- Component splitting into separate files (schemas, parameters, headers, etc.)
- A typed [Hono client](https://hono.dev/docs/guides/rpc), with RPC functions and query hooks over it
- Vite plugin for automatic regeneration on spec changes

## Install

```bash
npm install -D takibi-hono
```

## Setup

Create `takibi-hono.config.ts`:

### Minimal Config

```ts
// takibi-hono.config.ts
import { defineConfig } from 'takibi-hono/config'

export default defineConfig({
  input: 'main.tsp',
  schema: 'zod',
})
```

### Full Config

```ts
// takibi-hono.config.ts
import { defineConfig } from 'takibi-hono/config'

export default defineConfig({
  // OpenAPI spec file (.yaml, .yml, .json, or .tsp), or the http(s) URL of an OpenAPI document
  input: 'openapi.yaml',

  // Handler stub output directory (any directory you like; default 'src/handlers'). A
  // handler file is named by the first segment of its paths, in kebab case: `/realTimeEvents`
  // → `real-time-events.ts`, `/user_profiles` → `user-profiles.ts`, as hono-takibi does.
  output: 'src/handlers',

  // Base path prefix for all routes
  basePath: '/api',

  // Schema library for validation
  schema: 'zod', // 'zod' | 'valibot' | 'typebox' | 'arktype' | 'effect'

  // Enable hono-openapi style output (@see https://hono.dev/examples/hono-openapi)
  openapi: true,

  // Hono's `defineHandler` (hono/handler, Hono 5) in place of the validator middleware, as
  // Hono's best practices write an app. See [defineHandler](#definehandler).
  //   {}               — the handlers inline: index.ts declares the handler of every route
  //                      (`const getPetsHandler = defineHandler({...})(handler)`) and
  //                      registers it by name: `app.get('/pets', getPetsHandler)`. No handler
  //                      file is written. `true` is the same.
  //   { split: true }  — a handler file per first path segment: each is a Hono with its
  //                      routes, each handler written in its route, and index.ts mounts them:
  //                      `app.route('/', petsHandler)`.
  // The app is always `index.ts` beside the handlers directory (`output`).
  // Not combined with `openapi` (hono-openapi reads validators in front of a handler) nor
  // with `schema: 'typebox'` (no Standard Schema interface).
  // defineHandler: {},

  // oxfmt FormatConfig for generated code output
  // format: {},

  // Add `.readonly()` to generated schemas
  readonly: true,

  // `true` divides the routes into groups, one per first path segment. The app entry exports
  // each group under its name (`pets`, `__root`) instead of `api`, and `client` writes one
  // client per group (`petsClient`), typed by that group's routes alone, so the type a caller
  // works out stays small. Every group is still registered on the one app. It divides the
  // type and the client, not the files: `defineHandler.split` is what writes handler files.
  // See [split](#split-a-client-per-group).
  split: false,

  // Generated files import one another relatively, under `pathAlias` when the target is in
  // the directory of the app entry, and by the target's `package` from another package: the
  // nearest package.json above an output delimits its package. `@/` matches the `paths` of
  // your tsconfig ("@/*": ["src/*"]); `#/` matches the `imports` of your package.json
  // ("#/*": "./src/*"), which Node resolves itself. See [Path alias](#path-alias).
  pathAlias: '@/',

  // Components (OpenAPI Components Object). `output` (single file) and the per-type
  // fields below are mutually exclusive — pick one mode.
  //
  // Single-file mode (the default, at `src/components/index.ts`): schemas and every
  // other component kind in one `.ts` module, schema types exported.
  // components: { output: 'src/components/index.ts' },
  //
  // Per-type mode: only the configured kinds are generated (schemas always, at
  // `src/components/index.ts` unless configured). `split: true` makes `output` a
  // directory (one file per entry + an index.ts barrel); omit it for a single `.ts`
  // file. `exportTypes: true` adds inferred type aliases on schemas / parameters /
  // headers / mediaTypes. `package` names the package an output is written into, for
  // the files of other packages that import it; leave it out while everything is in
  // one package.
  components: {
    // package: '@packages/components', // with `output`, when it is a package of its own
    schemas: {
      output: 'src/components/schemas',
      split: true,
      exportTypes: true,
      // package: '@packages/schemas',
    },
    responses: {
      output: 'src/components/responses',
      split: true,
      // package: '@packages/responses',
    },
    parameters: {
      output: 'src/components/parameters',
      split: true,
      exportTypes: true,
      // package: '@packages/parameters',
    },
    examples: {
      output: 'src/components/examples',
      split: true,
      // package: '@packages/examples',
    },
    requestBodies: {
      output: 'src/components/requestBodies',
      split: true,
      // package: '@packages/requestBodies',
    },
    headers: {
      output: 'src/components/headers',
      split: true,
      exportTypes: true,
      // package: '@packages/headers',
    },
    securitySchemes: {
      output: 'src/components/securitySchemes',
      split: true,
      // package: '@packages/securitySchemes',
    },
    links: {
      output: 'src/components/links',
      split: true,
      // package: '@packages/links',
    },
    callbacks: {
      output: 'src/components/callbacks',
      split: true,
      // package: '@packages/callbacks',
    },
    pathItems: {
      output: 'src/components/pathItems',
      split: true,
      // package: '@packages/pathItems',
    },
    mediaTypes: {
      output: 'src/components/mediaTypes',
      split: true,
      exportTypes: true,
      // package: '@packages/mediaTypes',
    },
  },

  // The typed Hono client of the generated app, exported as `client`. Its type is declared
  // once (the `hcWithType` of the Hono guide), so it is worked out when this file is compiled
  // and not again by every file that calls the client. With `basePath` it is handed out from
  // below the base path, so `client.pets.$get` addresses `/api/pets`. `baseUrl` is '/' (the
  // default) for the same origin, `{ env }` for an environment variable read when the client
  // is created (`import.meta.env`, or `source: 'process.env'`), or `{ env, import, name }`
  // for a property of the environment object a module of yours exports. A fixed URL is not
  // taken: it differs between environments.
  client: {
    output: 'src/client.ts',
    baseUrl: { env: 'VITE_API_URL' },
    credentials: 'include', // 'include' | 'same-origin' | 'omit'
    // import: '@packages/server', // the app's package, when the client is written into another
    // package: '@packages/client', // the name other packages import the client by
  },

  // RPC functions and framework query hooks over the client. Each writes one file: `output`
  // (a directory is normalized to `<dir>/index.ts`). They need `client`.
  rpc: {
    output: 'src/rpc.ts',
    parseResponse: true,
    docs: false, // operation summary/description as JSDoc
  },
  swr: { output: 'src/swr.ts' },
  'tanstack-query': { output: 'src/tanstack-query.ts' },
  'svelte-query': { output: 'src/svelte-query.ts' },
  'vue-query': { output: 'src/vue-query.ts' },
  'preact-query': { output: 'src/preact-query.ts' },
  'solid-query': { output: 'src/solid-query.ts' },
  'angular-query': { output: 'src/angular-query.ts' },

  // Self-contained `App` type for RPC client distribution
  type: {
    output: 'src/types.ts',
    readonly: true,
  },

  // API reference docs (Markdown). `curl: true` writes curl commands against `baseUrl`;
  // otherwise Hono request examples importing `entry`.
  docs: {
    output: 'docs/api.md',
    curl: true,
    baseUrl: 'http://localhost:3000',
  },
})
```

## Usage

### CLI

```bash
npx takibi-hono                               # runs ./takibi-hono.config.ts
npx takibi-hono --config config/api.config.ts # runs another config file (-c)
npx takibi-hono openapi.yaml -o src/index.ts  # one-shot: one file, no config
npx takibi-hono -o src/index.ts --schema valibot
```

`--help`, `--version` and `--completions <bash|zsh|fish|sh>` are also available.

The one-shot mode needs no config file: it writes a single file with the document's components
and the app, the handler of every operation declared with [`defineHandler`](#definehandler) and
its route registered by name. The input defaults to the one of
`openapi.yaml`, `openapi.json` or `main.tsp` in the current directory, and the library (`-s`)
to `zod`. The handlers in the file are yours: running it again keeps them, as a config does.
To have handler files, move to a config with `defineHandler: { split: true }`.

### Vite Plugin

```ts
// vite.config.ts
import { takibiHonoVite } from 'takibi-hono/vite-plugin'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [takibiHonoVite()],
})
```

The plugin watches your OpenAPI/TypeSpec files and config, automatically regenerating code on changes.

## defineHandler

`defineHandler` generates Hono 5's
[`defineHandler`](https://hono.dev/docs/guides/best-practices#use-definehandler) from
`hono/handler`, the first of Hono's [best practices](#hono-best-practices), in place of the
validator middleware. Every handler is `defineHandler({...})(handler)`: each request target
the operation declares (`param`, `query`, `header`, `cookie`, `form`, `json`) is a Standard
Schema option, and `response` is the JSON schema of its success responses (`anyOf` them when
they differ), so the value the handler returns is validated too. The stub takes the validated
targets apart; fill it in, set the status with `c.status()`, and return the value. An
operation that validates nothing is `defineHandler(handler)`.

It writes the handlers in one of two places:

| `defineHandler`   | Handlers                                               | `src/index.ts`                                            |
| ----------------- | ------------------------------------------------------ | --------------------------------------------------------- |
| `{}` or `true`    | [Inline](#inline-handlers), declared in `src/index.ts` | Registers every route: `app.get('/pets', getPetsHandler)` |
| `{ split: true }` | [A file](#handler-files) per first path segment        | Mounts the files: `app.route('/', petsHandler)`           |

Either way the app is `src/index.ts`, beside the handlers directory (`output`), written as the
Hono guide writes one: `export const app = new Hono()`, then the routes chained as
`export const api = app...`, so the middleware of the app goes between `app` and `api`. The
components are a module of their own (`src/components`).

`defineHandler.split` divides the files. It is not the top-level
[`split`](#split-a-client-per-group), which divides the type of the app for the client and
goes with either.

### Inline handlers

`defineHandler: {}` is all it takes.

```ts
// takibi-hono.config.ts
import { defineConfig } from 'takibi-hono/config'

export default defineConfig({
  input: 'openapi.yaml',
  schema: 'zod',
  defineHandler: {},
})
```

`src/index.ts` declares the handler of every route, named by method and path, in front of the
routes, and `api` chains the routes on `app` by those names. No handler file is written.

```ts
// src/index.ts
import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import * as z from 'zod'

import { NewPetSchema, PetSchema } from './components'

export const app = new Hono()

const postPetsHandler = defineHandler({ json: NewPetSchema, response: PetSchema })(async (
  c,
  { json },
) => {})

const getPetsPetIdHandler = defineHandler({
  param: z.object({
    petId: z.preprocess(
      (val) =>
        typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val) ? globalThis.Number(val) : val,
      z.number().int().min(1),
    ),
  }),
  response: PetSchema,
})(async (c, { param }) => {})

const getUsersHandler = defineHandler({ response: z.array(z.string()) })(async (c) => {})

export const api = app
  .post('/pets', postPetsHandler)
  .get('/pets/:petId', getPetsPetIdHandler)
  .get('/users', getUsersHandler)

export default app
```

A handler declared apart is typed once, where it stands; written in its route, it would be
worked out inside the type of the whole chain. A route whose first segment is a path parameter
(`/{slug}`) is registered after the others, so that it does not answer for them.

### Handler files

`defineHandler: { split: true }` writes a handler file per first path segment into `output`:
a Hono with the routes of the segment, each handler written in its route. `src/index.ts` mounts
the files on `app`, as the guide builds a
[larger application](https://hono.dev/docs/guides/best-practices#building-a-larger-application).

```ts
// src/handlers/pets.ts — defineHandler: { split: true }
import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import * as z from 'zod'

import { NewPetSchema, PetSchema } from '../components'

export const petsHandler = new Hono()
  .post(
    '/pets',
    defineHandler({ json: NewPetSchema, response: PetSchema })(async (c, { json }) => {}),
  )
  .get(
    '/pets/:petId',
    defineHandler({
      param: z.object({
        petId: z.preprocess(
          (val) =>
            typeof val === 'string' && /^-?(?:0|[1-9]\d*)$/.test(val)
              ? globalThis.Number(val)
              : val,
          z.number().int().min(1),
        ),
      }),
      response: PetSchema,
    })(async (c, { param }) => {}),
  )
```

```ts
// src/index.ts
import { Hono } from 'hono'

import { petsHandler, usersHandler } from './handlers'

export const app = new Hono()

export const api = app.route('/', petsHandler).route('/', usersHandler)

export default app
```

A handler file whose routes start at a path parameter (`/{slug}`) is mounted after the others,
so that it does not answer for them.

### The client

With [`client`](#full-config), the client is created once with the type of `api`, so that its
type is worked out when this file is compiled and not again by every file that calls it:

```ts
// src/client.ts — client: { output: 'src/client.ts' }
import { hc } from 'hono/client'

import type { api } from '.'

type Client = ReturnType<typeof hc<typeof api>>

const hcWithType = (...args: Parameters<typeof hc>): Client => hc<typeof api>(...args)

export const client = hcWithType('/')
```

`rpc` and the query hooks (`swr`, `tanstack-query`, ...) are written over this client.

### `split`: a client per group

The type of an app with every route chained on it grows with the app, and a client created
with it (`hc<typeof api>`) makes TypeScript work that whole type out. `split: true` divides the
routes into groups, one per first path segment, as hono-takibi does: the entry exports each
group under its name in place of `api`, and [`client`](#full-config) writes one client per
group, each typed by the routes of its group alone.

With handler files (`defineHandler: { split: true }`, or no `defineHandler`), each file is
mounted as its group:

```ts
// src/index.ts — defineHandler: { split: true }, split: true
import { Hono } from 'hono'

import { petsHandler, usersHandler } from './handlers'

export const app = new Hono()

export const pets = app.route('/', petsHandler)

export const users = app.route('/', usersHandler)

export default app
```

With the handlers inline (`defineHandler: {}`), the routes of each group are chained on `app`
itself, its handlers in front of them:

```ts
// src/index.ts — defineHandler: {}, split: true
export const app = new Hono()

const postPetsHandler = defineHandler({ json: NewPetSchema, response: PetSchema })(async (
  c,
  { json },
) => {})

// ...and `getPetsPetIdHandler`

export const pets = app.post('/pets', postPetsHandler).get('/pets/:petId', getPetsPetIdHandler)

const getUsersHandler = defineHandler({ response: z.array(z.string()) })(async (c) => {})

export const users = app.get('/users', getUsersHandler)

export default app
```

The client is the same for both:

```ts
// src/client.ts
import { hc } from 'hono/client'

import type { pets, users } from '.'

type PetsClient = ReturnType<typeof hc<typeof pets>>

const hcPetsWithType = (...args: Parameters<typeof hc>): PetsClient => hc<typeof pets>(...args)

export const petsClient = hcPetsWithType('/')

// ...and `usersClient` the same way
```

`rpc` and the query hooks call the client of the group an operation belongs to
(`petsClient.pets.$post(...)`), so a caller of one group does not make TypeScript work out the
others.

Every route is still registered on the one `app`, which is what a runtime serves: what is
divided is the type. The groups are exported in the order of the document, the root (`/`) as
`__root`, and a group never takes a name the entry binds itself (`/app` is `app2`).

Turning `split` on or off keeps what is yours: the handlers move with their routes, a
middleware stays in front of the routes it was in front of, and one behind the last route
stays last.

### Regeneration

The handlers are yours in every form. A regeneration keeps what each `defineHandler` is
called with — the middleware and the handler, `defineHandler({...})(auth, async (c, { json })
=> ...)` — and writes its options again from the document; a handler that is still the stub is
written again, so that it takes apart the targets the operation has now.

In `src/index.ts`, these stay where they were:

- what you made of `app` (`new Hono<Env>()`),
- your statements between `app` and the routes (`app.use(logger())`),
- what you chained on `api` beside the generated routes (`.notFound(...)`, a sub-app of your
  own: `.route('/admin', admin)`).

In a handler file, and in the entry that holds the handlers inline, so do the middleware you
put in front of a route and the calls that register no route (`.use(...)`). With the handlers
inline, a route you registered with a handler of your own keeps it.

### Requirements

- **Hono 5**, where `defineHandler` is marked experimental.
- **A Standard Schema library**: `schema` is `zod`, `valibot`, `arktype` or `effect`, not
  `typebox`. An arktype `Type` is handed over as its `~standard` object, which keeps Hono's
  types from overflowing on it.
- **Not with `openapi`**: hono-openapi's `describeRoute` reads validators in front of a
  handler, so the two do not combine.

### Coming from 0.13

Up to 0.13, `defineHandler: {}` wrote handler files, and `defineHandler.layout` chose between
two forms of them. Since 0.14:

| 0.13                                  | 0.14                                                         |
| ------------------------------------- | ------------------------------------------------------------ |
| `defineHandler: {}` or `true`         | `defineHandler: { split: true }`                             |
| `defineHandler: { layout: 'split' }`  | `defineHandler: { split: true }`                             |
| `defineHandler: { layout: 'single' }` | No longer generated; `defineHandler: {}` is the nearest form |

A config that still has `layout` is refused with the reason. A project that has handler files
in `output` and no `defineHandler.split` is not regenerated: takibi-hono stops and names the
files, rather than start an inline app from stubs beside the handlers you wrote. Set
`defineHandler: { split: true }` to keep them, or move the handlers into `src/index.ts` and
delete the files to have them inline.

## Hono best practices

The generated app follows Hono's
[best practices](https://hono.dev/docs/guides/best-practices):

- **`defineHandler`** — with [`defineHandler`](#definehandler), every handler is a
  `defineHandler({...})(handler)` from `hono/handler` that validates the request targets and
  the response, and takes the validated values as its second argument.
- **Middleware next to the handler** — middleware you give a `defineHandler` before the
  handler (`defineHandler({...})(auth, async (c, { json }) => ...)`) stays there on
  regeneration.
- **A larger application** — with `defineHandler: { split: true }`, and without
  `defineHandler`, each first path segment is a file with its own `new Hono()`, and the app
  entry mounts it with `app.route()`.
- **RPC** — the routes are chained as `api`, so its type holds every one of them, and the
  generated client is created with it (`hc<typeof api>`), as hono-takibi's is.
  A [`split`](#split-a-client-per-group) app exports one group per first path segment instead,
  with a client each.
- **HEAD** — Hono answers a HEAD request with the GET route of its path, the body left out,
  before any route is matched, so a handler registered for HEAD is never called. No route is
  written for a `head` operation of the document, and the client has no `$head`: give the
  path a `get` operation, which serves both.

`defineHandler` is Hono 5's. hono-openapi 1.6.0 takes Hono 4, so `openapi: true` is for an
app on Hono 4 until hono-openapi follows.

## Path alias

`pathAlias` is the import prefix the generated files use for one another, inside the directory
of the app entry, instead of a relative path.

An alias of the tsconfig, `@/` with `"paths": { "@/*": ["./src/*"] }`, is resolved by tsc and
the bundler, which complete an extension and a directory:

```ts
import { PetSchema } from '@/components'
```

A `#` alias, `#/` with `"imports": { "#/*": "./src/*" }` in package.json, is resolved by Node
itself, which completes neither. Under one, every import of a generated file is fully
specified, the relative ones included, so the app runs on Node straight from its sources
(`node src/index.ts`) as well as under tsc and a bundler:

```ts
import { PetSchema } from '#/components/index.ts'
export * from './pets.ts'
```

Node 22 takes no specifier that starts with `#/` (`ERR_INVALID_MODULE_SPECIFIER`); for an app
that runs there, name the alias (`#src/` with `"imports": { "#src/*": "./src/*" }`).

tsc takes the extensions with `"allowImportingTsExtensions": true` (and `"module": "nodenext"`
to resolve `imports`). An import of yours in a handler file or the app entry that names a
TypeScript module without its extension is completed the same way.

## Handler Merge

When regenerating, takibi-hono **preserves your hand-written code**:

- Handler bodies `(c) => { ... }` — your implementation logic is kept
- What you call a `defineHandler` with, your handler and the middleware before it — its options are written again from the spec, and one still holding the stub is written again whole
- User-added imports — only generator-managed imports are updated; of one the generator also writes (`hono`, `hono/handler`), the names it does not import are kept
- Non-handler code (helpers, constants, middleware) — left untouched
- JSDoc comments on routes — restored after regeneration

Route metadata (describeRoute, validators) is updated from the spec. New routes are added with a stub `(c) => {}`. Deleted routes are removed.

A handler file is found by its name with case and everything that is no letter or digit ignored, so a file renamed from `realtimeevents.ts` to `real-time-events.ts` or `realTimeEvents.ts` keeps its handlers; its export, `split` group and client take the new name (`realTimeEventsHandler`). No existing file is renamed for the kebab-case name of its group: `v1.0.ts`, `{org_id}.ts` and `.well-known.ts` stay where they are, where a new project gets `v1-0.ts`, `org-id.ts` and `well-known.ts`. Two handler files whose names read as the same export (`user-profiles.ts` and `user_profiles.ts`) get distinct ones: the first by filename keeps the name and the next is numbered (`userProfilesHandler` and `userProfilesHandler2`), as are its `split` group and client (`userProfiles2`, `userProfiles2Client`). The numbers follow the filenames, so adding a path whose file sorts first (`/user-profiles` beside an existing `/{user_profiles}`) moves the unnumbered names to the new file: code importing `userProfilesHandler` or `userProfilesClient` then gets the other file's. A route that moves to another handler file takes its handler with it, along with the imports and helpers that handler uses: a project whose files were written before kebab-case naming can have its paths regrouped (`/user_profiles` and `/user-profiles` become one group, so the numbered export and `split` client of the second go away). A handler file no route maps to any more is deleted only when nothing of it would be lost; one that still holds a helper that was not carried is kept for you to remove.

A group never takes the name of a file of the handlers directory that is no group's: `/index` (and `/_index` or `/{index}`) is written to `__index.ts`, not over the barrel, and still exports `indexHandler`; `webhooks.ts` is kept the same way. The root (`/`) is `__root.ts`, which exports `__rootHandler`, as hono-takibi names it. The app entry registers the handler files in the order of the document, those with a route that starts at a path parameter (`/{slug}`) after the others, so that such a route does not answer for the static ones. For the same reason a first segment that is a parameter does not share the file of a static segment of its name: `/{user}` beside `/user` keeps `{user}.ts`.

## Example

Given a TypeSpec input:

```tsp
// main.tsp
import "@typespec/http";

using Http;

@service(#{ title: "Takibi Hono API" })
namespace TakibiHonoAPI;

@route("/hono")
interface Hono {
  @summary("Welcome")
  @doc("Returns a welcome message from Takibi Hono.")
  @get welcome(): { message: string };
}
```

With config:

```ts
import { defineConfig } from 'takibi-hono/config'

export default defineConfig({
  input: 'main.tsp',
  schema: 'valibot',
  openapi: true,
})
```

takibi-hono generates:

```ts
// src/handlers/hono.ts
import { Hono } from 'hono'
import { describeRoute, resolver } from 'hono-openapi'
import * as v from 'valibot'

export const honoHandler = new Hono().get(
  '/hono',
  describeRoute({
    operationId: 'Hono_welcome',
    summary: 'Welcome',
    description: 'Returns a welcome message from Takibi Hono.',
    responses: {
      '200': {
        description: 'The request has succeeded.',
        content: { 'application/json': { schema: resolver(v.object({ message: v.string() })) } },
      },
    },
  }),
  (c) => {},
)
```

```ts
// src/index.ts
import { Hono } from 'hono'

import { honoHandler } from './handlers'

const app = new Hono()

export const api = app.route('/', honoHandler)

export default app
```

You write your logic in the handler body. On the next regeneration `describeRoute` is written
again from the document and your code is kept:

```ts
// src/handlers/hono.ts
export const honoHandler = new Hono().get(
  '/hono',
  describeRoute({
    // ...
  }),
  (c) => c.json({ message: 'Takibi Hono🔥' }),
)
```

`describeRoute` describes each response as the document does, without its specification
extensions (`x-*`), which hono-openapi's types have no place for. The schema of a response body
is the validator, through `resolver`, and so is a response header schema that refers to a
component; a header schema that refers to none is written as the JSON Schema it is.

### `schema: 'typebox'`

TypeBox has no Standard Schema interface, which hono-openapi's `resolver` and `validator`
take. With `schema: 'typebox'`, a module that uses them declares `toStandardSchemaV1`: it
compiles the schema, gives the validator the `~standard` that checks and decodes a value, and
types it by the schema's encoded and decoded types, so the handler keeps the request types.

## License

Distributed under the MIT License. See [LICENSE](https://github.com/nakita628/takibi-hono?tab=MIT-1-ov-file) for more information.
