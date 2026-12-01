import fs from 'fs';
import path from 'path';
import { createHash } from 'crypto';
import { gunzipSync, gzipSync } from 'zlib';
import mongoose from 'mongoose';

const { EJSON } = mongoose.mongo.BSON;

type Doc = Record<string, unknown>;
type Dump = Record<string, Doc[]>;

async function readAll(db: mongoose.mongo.Db): Promise<Dump> {
  const dump: Dump = {};
  for (const { name } of await db.listCollections({}, { nameOnly: true }).toArray()) {
    if (name.startsWith('system.')) continue;
    dump[name] = await db.collection(name).find().sort({ _id: 1 }).toArray();
  }
  return dump;
}

// keeps every type exactly (ObjectId, Date, numbers), unlike plain JSON
const write = (dump: Dump) => EJSON.stringify(dump, { relaxed: false });
const hash = (dump: Dump) =>
  createHash('sha256')
    .update(write(Object.fromEntries(Object.entries(dump).sort(([a], [b]) => a.localeCompare(b)))))
    .digest('hex');

export function readBackup(file: string): Dump {
  return EJSON.parse(gunzipSync(fs.readFileSync(file)).toString(), { relaxed: false }) as Dump;
}

// The file holds customer data. It stays on this computer: backups/ is ignored by git.
export async function writeBackup(dir: string) {
  const db = mongoose.connection.db!;
  const dump = await readAll(db);
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const file = path.join(dir, `${db.databaseName}-${stamp}.json.gz`);
  fs.writeFileSync(file, gzipSync(write(dump)), { mode: 0o600 });
  return file;
}

// A backup is only worth something if it can be restored, so restore it into a spare
// database, compare every document, and remove the spare database again.
export async function checkBackup(file: string) {
  const dump = readBackup(file);
  const spare = mongoose.connection.useDb(`${mongoose.connection.db!.databaseName}_restorecheck`);
  const db = spare.db!;
  await db.dropDatabase();
  try {
    for (const [name, docs] of Object.entries(dump)) {
      if (docs.length > 0) await db.collection(name).insertMany(docs as mongoose.mongo.Document[]);
    }
    const restored = await readAll(db);
    // empty collections are not created again, which is fine
    for (const [name, docs] of Object.entries(dump)) if (docs.length === 0) restored[name] = [];
    if (hash(restored) !== hash(dump)) throw new Error('The restored data is different');
  } finally {
    await db.dropDatabase();
  }
  return Object.values(dump).reduce((sum, docs) => sum + docs.length, 0);
}
