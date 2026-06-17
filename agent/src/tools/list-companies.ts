import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db, companies } from '@sentinel/db';
import { defineTool } from '../harness/types.js';

export const listCompanies = defineTool({
  name: 'list_companies',
  description: 'Lists the active companies with their regulatory profiles.',
  input: z.object({}),
  output: z.object({
    companies: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        state: z.string(),
        municipality: z.string(),
        monthlyVolumeLiters: z.number(),
        hasDiesel: z.boolean(),
        hasOwnTransport: z.boolean(),
        permitExpiresAt: z.string().nullable(),
      }),
    ),
  }),
  async handler() {
    const rows = await db.query.companies.findMany({ where: eq(companies.active, true) });
    return {
      companies: rows.map((c) => ({
        id: c.id,
        name: c.name,
        state: c.state,
        municipality: c.municipality,
        monthlyVolumeLiters: c.monthlyVolumeLiters,
        hasDiesel: c.hasDiesel,
        hasOwnTransport: c.hasOwnTransport,
        permitExpiresAt: c.permitExpiresAt,
      })),
    };
  },
});
