import * as z from 'zod'

export const PetSchema = z.object({ id: z.int() })

export type Pet = z.infer<typeof PetSchema>

export const Pet2Schema = z.object({ id: z.int(), name: z.string() })

export type Pet2 = z.infer<typeof Pet2Schema>
