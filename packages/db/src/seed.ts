import { SOURCES } from '@sentinel/core';
import { db, closeDb } from './client.js';
import { sources, companies } from './schema.js';

/** Deliberately distinct regulatory profiles for the demo. */
const COMPANY_SEED = [
  {
    name: 'Gasolinera Celaya Centro',
    permitNumber: 'PL/01234/EXP/ES/2019',
    permitType: 'expendio',
    state: 'Guanajuato',
    municipality: 'Celaya',
    monthlyVolumeLiters: 450_000,
    hasDiesel: true,
    hasOwnTransport: true, // the decisive attribute for transport-only obligations
    permitExpiresAt: '2026-09-15', // about to expire
    profile: { brand: 'propia', dispensers: 6 },
  },
  {
    name: 'Gasolinera León Norte',
    permitNumber: 'PL/05678/EXP/ES/2021',
    permitType: 'expendio',
    state: 'Guanajuato',
    municipality: 'León',
    monthlyVolumeLiters: 280_000,
    hasDiesel: false, // white-label, gasoline only, no own transport
    hasOwnTransport: false,
    permitExpiresAt: '2029-03-01',
    profile: { brand: 'marca blanca', dispensers: 4 },
  },
  {
    name: 'Gasolinera Nogales Frontera',
    permitNumber: 'PL/04321/EXP/ES/2020',
    permitType: 'expendio',
    state: 'Sonora', // border state — the target of the demo IEPS change
    municipality: 'Nogales',
    monthlyVolumeLiters: 380_000,
    hasDiesel: true,
    hasOwnTransport: false,
    permitExpiresAt: '2028-05-10',
    profile: { brand: 'franquicia', dispensers: 8 },
  },
  {
    name: 'Energéticos Querétaro',
    permitNumber: 'PL/09012/EXP/ES/2018',
    permitType: 'expendio',
    state: 'Querétaro', // different state, high volume
    municipality: 'Querétaro',
    monthlyVolumeLiters: 1_200_000,
    hasDiesel: true,
    hasOwnTransport: false,
    permitExpiresAt: '2028-11-20',
    profile: { brand: 'franquicia', dispensers: 12 },
  },
];

async function main(): Promise<void> {
  for (const source of Object.values(SOURCES)) {
    await db
      .insert(sources)
      .values({ code: source.code, name: source.name, baseUrl: source.baseUrl })
      .onConflictDoNothing({ target: sources.code });
  }
  console.log(`Seeded ${Object.keys(SOURCES).length} source(s).`);

  for (const company of COMPANY_SEED) {
    await db.insert(companies).values(company).onConflictDoNothing({ target: companies.name });
  }
  console.log(`Seeded ${COMPANY_SEED.length} companies.`);
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
