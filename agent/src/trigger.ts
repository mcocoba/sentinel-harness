/** Enqueues an immediate daily-scan and exits. Usage: pnpm trigger */
import PgBoss from 'pg-boss';
import { QUEUES, loadEnv } from '@sentinel/core';

loadEnv();

async function main(): Promise<void> {
  const boss = new PgBoss(process.env.DATABASE_URL!);
  await boss.start();
  await boss.createQueue(QUEUES.DAILY_SCAN);
  const jobId = await boss.send(QUEUES.DAILY_SCAN, {});
  console.log(`Enqueued ${QUEUES.DAILY_SCAN} job: ${jobId}`);
  await boss.stop({ graceful: false });
}

main().catch((err) => {
  console.error('Trigger failed:', err);
  process.exit(1);
});
