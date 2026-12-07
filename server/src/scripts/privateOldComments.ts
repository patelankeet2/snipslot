import path from 'path';
import { parseArgs } from 'util';
import { database } from '../config/db';
import { env } from '../config/env';
import { checkBackup, writeBackup } from '../migrations/backup';
import { countReviews, keepOldCommentsPrivate } from '../migrations/reviews';

// When public reviews went live. Comments written before it were left under
// "only the shop sees your comment", so they stay that way.
const PUBLIC_REVIEWS_FROM = new Date('2026-12-07T03:30:28Z');

// npm run migrate:old-comments                          look only, changes nothing
// npm run migrate:old-comments -- --apply --db <name>   back up, check the backup, then change
// Databases that do not end in _dev also need --live.
async function main() {
  const { values } = parseArgs({
    options: {
      apply: { type: 'boolean', default: false },
      live: { type: 'boolean', default: false },
      db: { type: 'string' },
    },
  });
  if (values.apply && values.db !== env.MONGODB_DB) {
    throw new Error(
      `This would change "${env.MONGODB_DB}". Add --db ${env.MONGODB_DB} to confirm.`,
    );
  }
  if (values.apply && !env.MONGODB_DB.endsWith('_dev') && !values.live) {
    throw new Error(`"${env.MONGODB_DB}" is not a development database. Add --live to confirm.`);
  }

  await database.connect();
  console.log(`Database: ${env.MONGODB_DB}${values.apply ? '' : ' (looking only)'}`);
  console.table(await countReviews(PUBLIC_REVIEWS_FROM));

  if (values.apply) {
    const file = await writeBackup(path.resolve('backups'));
    console.log(`Backup of ${await checkBackup(file)} documents restored and compared: ${file}`);
    console.log('Made private:', await keepOldCommentsPrivate(PUBLIC_REVIEWS_FROM));
    console.table(await countReviews(PUBLIC_REVIEWS_FROM));
  }
  await database.disconnect();
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
