# Define Handler, single

An API in one file, as takibi-hono's one-shot mode writes it: `takibi-hono openapi.yaml -o src/index.ts`, no config file.

## What the one-shot mode writes

[`src/index.ts`](./src/index.ts) holds everything the generator takes from [`openapi.yaml`](./openapi.yaml):

- The `components.schemas`, as zod schemas with their types (`UserSchema`, `User`).
- The app: `export const app = new Hono()`, the handler of every operation declared with [`defineHandler`](https://hono.dev/docs/helpers/factory#definehandler) (`const getUsersUserIdHandler = defineHandler({ param, response })(handler)`), then `export const api = app.get(...)` with every route registered by the name of its handler: `.get('/users/:userId', getUsersUserIdHandler)`. The options validate the request targets the operation declares (`param`, `query`, `json`) and, under `response`, the JSON of its success response.
- The default export, `app`, which a runtime serves.

## What you write

The handlers. Each stub, `async (c, { query }) => {}`, takes the validated values as its second argument; fill it in and return the value, here with the data in [`src/store.ts`](./src/store.ts). The status is set with `c.status(201)`, and a miss is thrown as an `HTTPException` with the response to send. Middleware goes before the handler: `defineHandler({...})(auth, async (c, { query }) => ...)`.

`pnpm generate` keeps all of it: your handlers, the `.basePath('/api')` on `app`, the `.notFound(...)` at the end of the chain. Only the options of each `defineHandler` are written again from the document.

The one-shot mode is `defineHandler: { layout: 'single' }` without a config file. For handler files, see [`define-handler-split`](../define-handler-split): a Hono per file, each handler in its route, which is the default.

## Try it

```bash
pnpm generate  # regenerate src/index.ts from openapi.yaml, keeping the handlers
pnpm dev       # serve the app at http://localhost:5173/api
pnpm check     # type-check
pnpm test      # request every operation through the app
```

```bash
curl http://localhost:5173/api/health
curl http://localhost:5173/api/users/1
curl http://localhost:5173/api/users/0   # 400 from defineHandler, with the issues
```
