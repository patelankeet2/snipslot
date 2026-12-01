import path from 'path';
import { parseArgs } from 'util';
import { database } from '../config/db';
import { env } from '../config/env';
import { checkBackup, writeBackup } from '../migrations/backup';
import { countShops, findProblems, migrateToShops, undoShops } from '../migrations/shops';

// npm run migrate:shops                          look only, changes nothing
// npm run migrate:shops -- --apply --db <name>   back up, check the backup, then move the data
// npm run migrate:shops -- --undo --db <name>    back up, then go back to one shop
// Databases that do not end in _dev also need --live.
async function main() {
  const { values } = parseArgs({
    options: {
      apply: { type: 'boolean', default: false },
      undo: { type: 'boolean', default: false },
      live: { type: 'boolean', default: false },
      db: { type: 'string' },
    },
  });
  const changes = values.apply || values.undo;
  if (values.apply && values.undo) throw new Error('Choose --apply or --undo');
  // typing the name means nobody changes a database they did not mean to
  if (changes && values.db !== env.MONGODB_DB) {
    throw new Error(
      `This would change "${env.MONGODB_DB}". Add --db ${env.MONGODB_DB} to confirm.`,
    );
  }
  if (changes && !env.MONGODB_DB.endsWith('_dev') && !values.live) {
    throw new Error(`"${env.MONGODB_DB}" is not a development database. Add --live to confirm.`);
  }

  await database.connect();
  console.log(`Database: ${env.MONGODB_DB}${changes ? '' : ' (looking only)'}`);
  console.table(await countShops());

  if (changes) {
    const file = await writeBackup(path.resolve('backups'));
    console.log(`Backup of ${await checkBackup(file)} documents restored and compared: ${file}`);
  }
  if (values.apply) {
    console.log('Moved:', (await migrateToShops()).moved);
    console.table(await countShops());
  }
  if (values.undo) {
    await undoShops();
    console.log('Undone');
  }

  const problems = values.undo ? [] : await findProblems();
  console.log(problems.length ? `To do: ${problems.join('; ')}` : 'No problems found');
  await database.disconnect();
  if (values.apply && problems.length) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
