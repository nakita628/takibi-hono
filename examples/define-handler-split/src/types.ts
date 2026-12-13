// What the type of `api` gives a caller: one client with every route of the app, each route's
// response typed by its `defineHandler` response schema. `tsc` (`pnpm check`) holds these lines.
import type { InferResponseType } from 'hono/client'

import { client } from './client'

export const listUsers = client.users.$get

export const getUser = client.users[':userId'].$get

export const listPosts = client.posts.$get

export const health = client.health.$get

// The response of an operation is what its `response` schema parses to.
export type User = InferResponseType<typeof getUser, 200>

export const typed: User = { id: 1, name: 'Ada' }

// @ts-expect-error -- no handler file has a `/comments` route
export const comments = client.comments
