# Define Handler, one file

An API in one file, as takibi-hono's one-shot mode writes it: `takibi-hono openapi.yaml -o src/app.ts`, no config file.

## What the one-shot mode writes

[`src/app.ts`](./src/app.ts) holds everything the generator takes from [`openapi.yaml`](./openapi.yaml):

- The `components.schemas`, as zod schemas with their types (`UserSchema`, `User`).
- The app: `export const app = new Hono()`, then `export const api = app.get(...)` with every operation a route, its [`defineHandler`](https://hono.dev/docs/helpers/factory#definehandler) written in place: `.get('/users/:userId', defineHandler({ param, response })(handler))`. The options validate the request targets the operation declares (`param`, `query`, `json`) and, under `response`, the JSON of its success response.
- `export type AppType = typeof api` and the default export.

## What you write

The handlers. Each stub, `async (c, { query }) => {}`, takes the validated values as its second argument; fill it in and return the value, here with the data in [`src/store.ts`](./src/store.ts). The status is set with `c.status(201)`, and a miss is thrown as an `HTTPException` with the response to send. Middleware goes before the handler: `defineHandler({...})(auth, async (c, { query }) => ...)`.

`pnpm generate` keeps all of it: your handlers, the `.basePath('/api')` on `app`, the `.notFound(...)` at the end of the chain. Only the options of each `defineHandler` are written again from the document.

The one-shot mode is `defineHandler: { output: 'src/app.ts' }` without a config file. For handler files, see [`define-handler-inline`](../define-handler-inline) (a Hono per file, each handler in its route) and [`define-handler-handlers`](../define-handler-handlers) (one Hono instance, the handlers exported from their files).

## Try it

```bash
pnpm generate  # regenerate src/app.ts from openapi.yaml, keeping the handlers
pnpm dev       # serve the app at http://localhost:5173/api
pnpm check     # type-check
pnpm test      # request every operation through the app
```

```bash
curl http://localhost:5173/api/health
curl http://localhost:5173/api/users/1
curl http://localhost:5173/api/users/0   # 400 from defineHandler, with the issues
```
