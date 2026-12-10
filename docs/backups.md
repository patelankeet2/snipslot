# Backups

The free Atlas tier keeps no backups of its own, so a GitHub Actions workflow makes one.

## How it works

- `.github/workflows/backup.yml` runs every night (set for 14:00 UTC, which is 2 or 3 am in New Zealand).
- It exports the live `snipslot` database with `mongodump` and uploads the file to the private S3 bucket in `BACKUP_BUCKET`, under `mongo/snipslot-YYYY-MM-DD-HHMM.archive.gz`.
- A lifecycle rule on the bucket deletes copies older than 30 days.
- GitHub often starts scheduled runs a few hours late and sometimes skips one. The uptime workflow (`uptime.yml`) opens an issue labelled `backup` when no backup has worked for 48 hours, and closes it once one works again.

## Checking that backups run

Once a month, or after an alert:

1. Open the repo on GitHub, then Actions, then "Nightly database backup".
2. The newest runs should be green. Open one and check that "Export the database" shows a file size and "Upload to S3" names the uploaded file. A run where these steps were skipped means a secret or variable is missing.
3. In the AWS console, open the bucket and the `mongo/` folder. The newest file should be from the last day or two and roughly the same size as the ones before it. A much smaller file is a warning sign.
4. To make a backup now, for example before a risky change, press "Run workflow" on the same page.

## Restoring

Always restore into a separate database first and look at it, never straight over the live one.

1. Download the file you need from the bucket.
2. Restore it into a test database (the connection string stays in your terminal, never in a file in the repo):

   ```bash
   mongorestore --uri "$MONGODB_URI" --gzip --archive=snipslot-2026-12-09-0035.archive.gz \
     --nsFrom "snipslot.*" --nsTo "snipslot_restore.*"
   ```

3. Check the restored data, for example the number of bookings and the newest booking dates.
4. Only if the live data is really lost or damaged: stop the API on Render, restore with `--nsTo "snipslot.*" --drop`, start the API again and check `/api/health`.
5. Delete the `snipslot_restore` database when you are done.

## Practice restore

A backup is only useful if it restores. Every few months, do steps 1 to 3 and 5 above with the newest file, and note the date here.

| Date | File | Result |
| --- | --- | --- |
| 2026-12-10 | snipslot-2026-12-10-0458.archive.gz | 33 documents restored, 0 failures, every collection count matched live |
