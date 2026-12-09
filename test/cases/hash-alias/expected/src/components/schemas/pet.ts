import * as z from 'zod'
import { TagSchema } from './tag.ts'

export const PetSchema = z
  .object({ id: z.int(), name: z.string().min(1), tag: TagSchema.exactOptional() })
  .meta({ description: 'A pet in the store' })
