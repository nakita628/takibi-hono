// The client has the body of each status the handler answers by `c.json()`: the 201 carries the
// name of the pet, and the 200 does not.
import { client } from './client'

export async function created() {
  const res = await client.pets.$post()
  if (res.status === 201) {
    const { name }: { readonly name: string } = await res.json()
    return name
  }
  const updated = await res.json()
  // @ts-expect-error -- the 200 carries no name
  return updated.name
}
