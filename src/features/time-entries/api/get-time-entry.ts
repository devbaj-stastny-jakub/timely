import { db } from '@/lib/db'

export const getTimeEntry = async ({ id }: { id: string }) =>
  (await db.query.timeEntries.findFirst({ where: { id } })) ?? null
