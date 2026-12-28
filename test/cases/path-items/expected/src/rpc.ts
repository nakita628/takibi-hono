import type { InferRequestType, ClientRequestOptions } from 'hono/client'
import { client } from './client'

export async function getPets(
  args: InferRequestType<typeof client.pets.$get>,
  options?: ClientRequestOptions,
) {
  return await client.pets.$get(args, options)
}

export async function postPets(
  args: InferRequestType<typeof client.pets.$post>,
  options?: ClientRequestOptions,
) {
  return await client.pets.$post(args, options)
}

export async function getCats(
  args: InferRequestType<typeof client.cats.$get>,
  options?: ClientRequestOptions,
) {
  return await client.cats.$get(args, options)
}

export async function getDogs(
  args: InferRequestType<typeof client.dogs.$get>,
  options?: ClientRequestOptions,
) {
  return await client.dogs.$get(args, options)
}
