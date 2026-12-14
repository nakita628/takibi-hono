type DeepReadonly<T> = T extends (infer R)[]
  ? readonly DeepReadonly<R>[]
  : T extends object
    ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
    : T
type Tag = 'dog' | 'cat' | 'bird'
type Pet = { id: number; name: string; tag?: Tag }
type NewPet = { name: string; tag?: Tag }
type Error = { message: string }
declare const routes: import('@hono/zod-openapi').OpenAPIHono<
  import('hono/types').Env,
  DeepReadonly<
    {
      '/': { $get: { input: {}; output: { status: 'ok' }; outputFormat: 'json'; status: 200 } }
    } & {
      '/pets': {
        $get: {
          input: { query: { limit?: unknown; tag?: Tag } } & {
            header: { 'X-Request-Id'?: string }
          } & { cookie: { session?: string } }
          output: Pet[]
          outputFormat: 'json'
          status: 200
        }
        $post:
          | {
              input: { header: { 'X-Request-Id'?: string } } & { json: NewPet }
              output: Pet
              outputFormat: 'json'
              status: 201
            }
          | {
              input: { header: { 'X-Request-Id'?: string } } & { json: NewPet }
              output: {}
              outputFormat: string
              status: 400
            }
      }
    } & {
      '/pets/:petId': {
        $get:
          | { input: { param: { petId: unknown } }; output: Pet; outputFormat: 'json'; status: 200 }
          | {
              input: { param: { petId: unknown } }
              output: Error
              outputFormat: 'json'
              status: 404
            }
        $delete: {
          input: { param: { petId: unknown } }
          output: {}
          outputFormat: string
          status: 204
        }
      }
    } & {
      '/pets/:petId/photos': {
        $post: {
          input: { param: { petId: unknown } } & { form: { caption: string; featured?: boolean } }
          output: {}
          outputFormat: string
          status: 201
        }
      }
    } & {
      '/2024-01/reports': {
        $get: { input: {}; output: string[]; outputFormat: 'json'; status: 200 }
      }
    }
  >,
  '/'
>
export default routes
