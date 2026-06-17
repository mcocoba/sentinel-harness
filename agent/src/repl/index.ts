import { createInterface } from 'node:readline/promises';
import { loadEnv } from '@sentinel/core';
import { closeDb } from '@sentinel/db';
import { closeSharedBrowser } from '../crawlers/fetch.js';
import { commands as baseCommands, type ReplCommand } from './commands.js';
import { analyzeCommands } from './commands-analyze.js';

const commands: ReplCommand[] = [...baseCommands, ...analyzeCommands];

loadEnv();

function findCommand(line: string): { command: ReplCommand; args: string[] } | undefined {
  // Longest-prefix match so 'show documents' and 'show sources' coexist.
  const sorted = [...commands].sort((a, b) => b.name.length - a.name.length);
  for (const command of sorted) {
    if (line === command.name || line.startsWith(`${command.name} `)) {
      const rest = line.slice(command.name.length).trim();
      return { command, args: rest.length > 0 ? rest.split(/\s+/) : [] };
    }
  }
  return undefined;
}

function printHelp(): void {
  console.log('\nAvailable commands:');
  for (const c of commands) console.log(`  ${c.name.padEnd(24)} ${c.description}`);
  console.log(`  ${'help'.padEnd(24)} Show this help`);
  console.log(`  ${'exit'.padEnd(24)} Quit\n`);
}

async function execute(line: string): Promise<void> {
  const found = findCommand(line);
  if (!found) {
    console.log(`Unknown command: ${line}`);
    printHelp();
    return;
  }
  await found.command.run(found.args);
}

async function main(): Promise<void> {
  // One-shot mode: pnpm repl -- "run daily-scan"
  const oneShot = process.argv
    .slice(2)
    .filter((arg) => arg !== '--')
    .join(' ')
    .trim();
  if (oneShot.length > 0) {
    try {
      await execute(oneShot);
    } finally {
      await closeSharedBrowser();
      await closeDb();
    }
    return;
  }

  console.log('Sentinel REPL — type "help" for commands.');
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  while (true) {
    const line = (await rl.question('sentinel> ')).trim();
    if (line === '') continue;
    if (line === 'exit' || line === 'quit') break;
    if (line === 'help') {
      printHelp();
      continue;
    }
    try {
      await execute(line);
    } catch (err) {
      console.error('Error:', err instanceof Error ? err.message : err);
    }
  }
  rl.close();
  await closeSharedBrowser();
  await closeDb();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
