// What `split` gives a caller: a client per group, each typed by the routes of its group alone,
// and each route's response typed by its `defineHandler` response schema. `tsc` (`pnpm check`)
// holds these lines.
import type { InferResponseType } from 'hono/client'

import { healthClient, postsClient, usersClient } from './client'

export const listUsers = usersClient.users.$get

export const getUser = usersClient.users[':userId'].$get

export const listPosts = postsClient.posts.$get

export const health = healthClient.health.$get

// The response of an operation is what its `response` schema parses to.
export type User = InferResponseType<typeof getUser, 200>

export const typed: User = { id: 1, name: 'Ada' }

// @ts-expect-error -- the posts routes belong to the `posts` group: `usersClient` does not hold them
export const notInUsers = usersClient.posts

// @ts-expect-error -- no group registers `/comments`
export const comments = usersClient.comments
