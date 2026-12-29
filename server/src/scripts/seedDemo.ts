import path from 'path';
import { parseArgs } from 'util';
import { database } from '../config/db';
import { env } from '../config/env';
import { checkBackup, writeBackup } from '../migrations/backup';
import { createDemoShop, removeDemoShop } from '../demo/demoShop';
import { UserModel } from '../models/User';

// The sample shop at /s/demo, for showing the app.
// npm run seed:demo -- --db <name>                          build it (again) from scratch
// npm run seed:demo -- --db <name> --owner a@b.nz --owner c@d.nz   and let these accounts run it
// npm run seed:demo -- --db <name> --remove                 take it away again
// Databases that do not end in _dev also need --live. A backup is made first every time.
async function main() {
  const { values } = parseArgs({
    options: {
      db: { type: 'string' },
      live: { type: 'boolean', default: false },
      remove: { type: 'boolean', default: false },
      owner: { type: 'string', multiple: true, default: [] },
    },
  });
  // typing the name means nobody changes a database they did not mean to
  if (values.db !== env.MONGODB_DB) {
    throw new Error(
      `This would change "${env.MONGODB_DB}". Add --db ${env.MONGODB_DB} to confirm.`,
    );
  }
  if (!env.MONGODB_DB.endsWith('_dev') && !values.live) {
    throw new Error(`"${env.MONGODB_DB}" is not a development database. Add --live to confirm.`);
  }

  await database.connect();
  const file = await writeBackup(path.resolve('backups'));
  console.log(`Backup of ${await checkBackup(file)} documents restored and compared: ${file}`);

  if (values.remove) {
    await removeDemoShop();
    console.log('Demo shop removed');
  } else {
    // only accounts that have signed in before can be given the shop
    const emails = values.owner.map((e) => e.trim().toLowerCase());
    const owners = await UserModel.find({ email: { $in: emails } }).select('_id email');
    const missing = emails.filter((e) => !owners.some((o) => o.email === e));
    if (missing.length) console.warn(`Not found, sign in once first: ${missing.join(', ')}`);
    const made = await createDemoShop({ owners: owners.map((o) => o._id) });
    console.log(
      `Demo shop ready at /s/demo: ${made.bookings} bookings, ${made.customers} sample customers, ${owners.length} owner(s)`,
    );
  }
  await database.disconnect();
}

main().catch(async (err) => {
  console.error(err instanceof Error ? err.message : err);
  await database.disconnect().catch(() => undefined);
  process.exit(1);
});
