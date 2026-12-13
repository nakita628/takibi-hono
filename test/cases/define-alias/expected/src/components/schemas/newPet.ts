import * as z from 'zod'
import { TagSchema } from './tag'

export const NewPetSchema = z.object({ name: z.string().min(1), tag: TagSchema.exactOptional() })
